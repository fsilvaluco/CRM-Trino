-- ============================================================
-- Migration 114: Totales del evento automaticos (egresos e ingreso por
-- entradas los calcula la base, no un boton "aplicar")
-- ============================================================
-- Antes: shows.expenses y shows.ticket_income solo cambiaban cuando alguien
-- apretaba "Usar como Egresos / Entradas del evento". Cualquier cambio
-- posterior en la planilla o en los tramos dejaba la utilidad descuadrada.
--
-- Ahora:
-- - shows.expenses = suma de event_cost_items.amount del evento.
-- - shows.ticket_income = lo que devuelve event_ticket_income_calc() (la
--   UNICA copia de la formula), o ticket_income_override si esta fijado.
-- - Los recalculan triggers en event_cost_items, event_ticket_tiers y shows.
-- - Con la caja cerrada (cost_sheet_closed_at no null) NADA se recalcula.
--   Al reabrir, el trigger de shows recalcula.
-- - Sin items de costo / sin tramos, el campo queda libre (eventos antiguos
--   o importados que solo tienen el total escrito a mano).
--
-- OJO: expenses y ticket_income son integer en centavos (tope ~$21,4
-- millones de pesos). Si un evento supera eso, el trigger falla al guardar.

alter table public.event_ticket_tiers
  add column if not exists sin_descuentos boolean not null default false;

comment on column public.event_ticket_tiers.sin_descuentos is
  'true = el tramo suma su bruto completo al ingreso del proyecto, sin IVA, comision, SCD ni reparto con el venue (ej. ventas internas).';

alter table public.shows
  add column if not exists ticket_income_override integer,
  add column if not exists ticket_income_override_note text,
  add column if not exists ticket_scd_base text not null default 'bruto';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shows_ticket_scd_base_check') then
    alter table public.shows
      add constraint shows_ticket_scd_base_check check (ticket_scd_base in ('bruto', 'neto'));
  end if;
end $$;

comment on column public.shows.ticket_income_override is
  'Ingreso por entradas fijado a mano (centavos). Si no es null, manda sobre el calculo automatico.';
comment on column public.shows.ticket_scd_base is
  'Sobre que se cobra el % de SCD: bruto (precio con IVA) o neto (bruto sin IVA).';

-- ------------------------------------------------------------
-- La formula. Unica fuente de verdad: la usan los triggers y la API.
-- Recibe los % por parametro para poder llamarla desde el trigger BEFORE
-- de shows con los valores NUEVOS (que todavia no estan guardados).
--
--   afecto  = suma de tramos normales (precio x vendidas)
--   libre   = suma de tramos sin_descuentos
--   IVA     = afecto - afecto / (1 + iva%)      (el precio ya lo incluye)
--   comision= afecto x comision%
--   SCD     = (afecto, o afecto sin IVA si la base es 'neto') x scd%
--   neto    = afecto - redondeo(IVA + comision + SCD)
--   ingreso = redondeo(neto x split%) + libre   (split vacio = 100%)
-- ------------------------------------------------------------
create or replace function public.event_ticket_income_calc(
  p_show_id uuid,
  p_iva_pct numeric,
  p_comision_pct numeric,
  p_scd_pct numeric,
  p_scd_base text,
  p_split_pct numeric
)
returns table (
  tramos integer,
  bruto bigint,
  bruto_afecto bigint,
  bruto_sin_descuentos bigint,
  iva bigint,
  comision bigint,
  scd bigint,
  descuentos bigint,
  neto bigint,
  split_pct numeric,
  monto_proyecto_afecto bigint,
  ingreso_calculado bigint
)
language sql
stable
set search_path = public
as $$
  with t as (
    select
      count(*)::integer as n,
      coalesce(sum(unit_price::bigint * quantity_sold) filter (where not sin_descuentos), 0)::numeric as afecto,
      coalesce(sum(unit_price::bigint * quantity_sold) filter (where sin_descuentos), 0)::numeric as libre
    from public.event_ticket_tiers
    where show_id = p_show_id
  ),
  a as (
    select n, afecto, libre,
      afecto / (1 + coalesce(p_iva_pct, 0) / 100) as sin_iva
    from t
  ),
  b as (
    select n, afecto, libre,
      afecto - sin_iva as iva,
      afecto * coalesce(p_comision_pct, 0) / 100 as comision,
      (case when p_scd_base = 'neto' then sin_iva else afecto end) * coalesce(p_scd_pct, 0) / 100 as scd
    from a
  ),
  c as (
    select *, round(iva + comision + scd) as descuentos from b
  )
  select
    n,
    (afecto + libre)::bigint,
    afecto::bigint,
    libre::bigint,
    round(iva)::bigint,
    round(comision)::bigint,
    round(scd)::bigint,
    descuentos::bigint,
    (afecto - descuentos)::bigint,
    coalesce(p_split_pct, 100),
    round((afecto - descuentos) * coalesce(p_split_pct, 100) / 100)::bigint,
    (round((afecto - descuentos) * coalesce(p_split_pct, 100) / 100) + libre)::bigint
  from c;
$$;

-- Desglose completo de un evento, para la API/UI. Corre con los permisos
-- de quien la llama (RLS de shows y de event_ticket_tiers).
create or replace function public.event_ticket_income_breakdown(p_show_id uuid)
returns table (
  tramos integer,
  bruto bigint,
  bruto_afecto bigint,
  bruto_sin_descuentos bigint,
  iva bigint,
  comision bigint,
  scd bigint,
  descuentos bigint,
  neto bigint,
  split_pct numeric,
  monto_proyecto_afecto bigint,
  ingreso_calculado bigint,
  iva_pct numeric,
  comision_pct numeric,
  scd_pct numeric,
  scd_base text,
  override integer,
  override_note text,
  ingreso_final bigint,
  ingreso_guardado integer,
  gastos_calculados bigint,
  gastos_guardados integer,
  caja_cerrada boolean
)
language sql
stable
set search_path = public
as $$
  select
    c.tramos, c.bruto, c.bruto_afecto, c.bruto_sin_descuentos, c.iva, c.comision, c.scd,
    c.descuentos, c.neto, c.split_pct, c.monto_proyecto_afecto, c.ingreso_calculado,
    coalesce(s.ticket_iva_pct, 0), coalesce(s.ticket_comision_pct, 0), coalesce(s.ticket_scd_pct, 0),
    s.ticket_scd_base,
    s.ticket_income_override, s.ticket_income_override_note,
    coalesce(s.ticket_income_override::bigint, c.ingreso_calculado),
    s.ticket_income,
    (select coalesce(sum(i.amount), 0)::bigint from public.event_cost_items i where i.show_id = s.id),
    s.expenses,
    s.cost_sheet_closed_at is not null
  from public.shows s
  cross join lateral public.event_ticket_income_calc(
    s.id, s.ticket_iva_pct, s.ticket_comision_pct, s.ticket_scd_pct, s.ticket_scd_base, s.ticket_split_project_pct
  ) c
  where s.id = p_show_id;
$$;

revoke all on function public.event_ticket_income_calc(uuid, numeric, numeric, numeric, text, numeric) from public, anon;
revoke all on function public.event_ticket_income_breakdown(uuid) from public, anon;
grant execute on function public.event_ticket_income_calc(uuid, numeric, numeric, numeric, text, numeric) to authenticated, service_role;
grant execute on function public.event_ticket_income_breakdown(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- Trigger en shows: cada vez que se toca un total, un %, la base del SCD,
-- el override o el cierre, deja expenses / ticket_income como corresponde.
-- SECURITY DEFINER para que la suma no dependa de lo que el RLS le deje
-- ver a quien edita.
-- ------------------------------------------------------------
create or replace function public.tg_shows_totals_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_items integer;
  v_gastos bigint;
  v_tramos integer;
  v_ingreso bigint;
begin
  -- Caja cerrada: lo firmado no se mueve.
  if new.cost_sheet_closed_at is not null then
    return new;
  end if;

  select count(*), coalesce(sum(amount), 0) into v_items, v_gastos
  from public.event_cost_items where show_id = new.id;
  if v_items > 0 then
    new.expenses := v_gastos;
  end if;

  if new.ticket_income_override is not null then
    new.ticket_income := new.ticket_income_override;
  else
    select c.tramos, c.ingreso_calculado into v_tramos, v_ingreso
    from public.event_ticket_income_calc(
      new.id, new.ticket_iva_pct, new.ticket_comision_pct, new.ticket_scd_pct,
      new.ticket_scd_base, new.ticket_split_project_pct
    ) c;
    if v_tramos > 0 then
      new.ticket_income := v_ingreso;
    elsif old.ticket_income_override is not null then
      -- Se quito el override y no hay tramos: no queda nada que sumar.
      new.ticket_income := 0;
    end if;
  end if;

  return new;
end $$;

drop trigger if exists shows_totals_guard on public.shows;
create trigger shows_totals_guard
  before update of expenses, ticket_income, ticket_iva_pct, ticket_comision_pct, ticket_scd_pct,
    ticket_scd_base, ticket_split_project_pct, ticket_income_override, cost_sheet_closed_at
  on public.shows
  for each row execute function public.tg_shows_totals_guard();

-- ------------------------------------------------------------
-- Trigger en las tablas hijas: cualquier alta, cambio o baja de un item de
-- costo o de un tramo recalcula el evento (si la caja esta abierta).
-- Escribe el valor calculado; el trigger de shows aplica el override.
-- ------------------------------------------------------------
create or replace function public.tg_event_children_recalc_show()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
begin
  if tg_op = 'DELETE' then
    v_ids := array[old.show_id];
  elsif tg_op = 'UPDATE' and old.show_id is distinct from new.show_id then
    v_ids := array[old.show_id, new.show_id];
  else
    v_ids := array[new.show_id];
  end if;

  if tg_table_name = 'event_cost_items' then
    update public.shows s
    set expenses = (select coalesce(sum(i.amount), 0) from public.event_cost_items i where i.show_id = s.id)
    where s.id = any(v_ids) and s.cost_sheet_closed_at is null;
  else
    update public.shows s
    set ticket_income = (
      select c.ingreso_calculado
      from public.event_ticket_income_calc(
        s.id, s.ticket_iva_pct, s.ticket_comision_pct, s.ticket_scd_pct, s.ticket_scd_base, s.ticket_split_project_pct
      ) c
    )
    where s.id = any(v_ids) and s.cost_sheet_closed_at is null;
  end if;

  return null;
end $$;

drop trigger if exists event_cost_items_recalc_show on public.event_cost_items;
create trigger event_cost_items_recalc_show
  after insert or delete or update of amount, show_id
  on public.event_cost_items
  for each row execute function public.tg_event_children_recalc_show();

drop trigger if exists event_ticket_tiers_recalc_show on public.event_ticket_tiers;
create trigger event_ticket_tiers_recalc_show
  after insert or delete or update of unit_price, quantity_sold, sin_descuentos, show_id
  on public.event_ticket_tiers
  for each row execute function public.tg_event_children_recalc_show();

revoke all on function public.tg_shows_totals_guard() from public, anon, authenticated;
revoke all on function public.tg_event_children_recalc_show() from public, anon, authenticated;

-- ------------------------------------------------------------
-- Datos (se corrio una vez, despues de crear los triggers):
--   1. Chocolate: el tramo VENTAS INTERNAS no lleva descuentos. El evento
--      esta cerrado, asi que sus totales no cambian.
--   2. Recalculo de todos los eventos con caja abierta (el UPDATE "vacio"
--      dispara shows_totals_guard). Los cerrados no se tocan.
-- ------------------------------------------------------------
update public.event_ticket_tiers
set sin_descuentos = true
where show_id = 'da83b92b-f74f-4f28-bf78-f956f70db64e' and upper(trim(label)) = 'VENTAS INTERNAS';

update public.shows set expenses = expenses where cost_sheet_closed_at is null;
