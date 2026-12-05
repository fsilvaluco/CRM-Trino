-- ============================================================
-- Migration 115: expenses, ticket_income y profit de shows pasan a bigint
-- ============================================================
-- Eran integer en centavos: tope de ~$21,4 millones de pesos por evento.
-- Desde la migracion 114 esos totales los escribe un trigger, asi que un
-- evento sobre el tope hacia fallar el guardado de un tramo o de un gasto.
--
-- El trigger shows_totals_guard nombra estas columnas (UPDATE OF ...) y
-- profit es una columna generada a partir de ellas: Postgres no deja
-- cambiarles el tipo mientras existan. Se quitan, se cambia el tipo y se
-- recrean identicos. ALTER TABLE no dispara triggers de fila, asi que
-- ningun evento (abierto o cerrado) se recalcula con esto.
--
-- fee paso a bigint en la migracion 116.

drop trigger if exists shows_totals_guard on public.shows;
alter table public.shows drop column profit;

alter table public.shows
  alter column expenses type bigint,
  alter column ticket_income type bigint,
  alter column ticket_income_override type bigint;

alter table public.shows
  add column profit bigint generated always as ((fee + ticket_income) - expenses) stored;

create trigger shows_totals_guard
  before update of expenses, ticket_income, ticket_iva_pct, ticket_comision_pct, ticket_scd_pct,
    ticket_scd_base, ticket_split_project_pct, ticket_income_override, cost_sheet_closed_at
  on public.shows
  for each row execute function public.tg_shows_totals_guard();

-- El desglose devolvia estas columnas como integer: cambia el tipo de
-- retorno, asi que hay que recrear la funcion.
drop function if exists public.event_ticket_income_breakdown(uuid);
create function public.event_ticket_income_breakdown(p_show_id uuid)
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
  override bigint,
  override_note text,
  ingreso_final bigint,
  ingreso_guardado bigint,
  gastos_calculados bigint,
  gastos_guardados bigint,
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
    coalesce(s.ticket_income_override, c.ingreso_calculado),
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

revoke all on function public.event_ticket_income_breakdown(uuid) from public, anon;
grant execute on function public.event_ticket_income_breakdown(uuid) to authenticated, service_role;
