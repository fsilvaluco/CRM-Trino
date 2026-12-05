-- ============================================================
-- Migration 116: fee, amount y unit_price pasan a bigint
-- ============================================================
-- Completa la 115. Seguian siendo integer en centavos (tope de ~$21,4
-- millones de pesos): shows.fee, event_cost_items.amount (y su par
-- liquido_amount, el liquido de una boleta de honorarios) y
-- event_ticket_tiers.unit_price.
--
-- Postgres no deja cambiar el tipo de una columna que usan una vista, un
-- trigger "UPDATE OF" o una columna generada. Por eso se quitan y se
-- recrean identicos:
--   - vistas de Giras: v_tour_show_sales, v_tour_budget, v_tour_alerts
--     (se guarda su definicion y se recrean con security_invoker)
--   - triggers: event_cost_items_recalc_show, event_ticket_tiers_recalc_show,
--     event_ticket_tiers_goal_snapshot
--   - shows.profit (columna generada)
-- ALTER TABLE no dispara triggers de fila: ningun evento se recalcula.

do $$
declare
  v_sales text := pg_get_viewdef('public.v_tour_show_sales'::regclass, true);
  v_budget text := pg_get_viewdef('public.v_tour_budget'::regclass, true);
  v_alerts text := pg_get_viewdef('public.v_tour_alerts'::regclass, true);
begin
  drop view public.v_tour_alerts;
  drop view public.v_tour_budget;
  drop view public.v_tour_show_sales;

  drop trigger event_cost_items_recalc_show on public.event_cost_items;
  drop trigger event_ticket_tiers_recalc_show on public.event_ticket_tiers;
  drop trigger event_ticket_tiers_goal_snapshot on public.event_ticket_tiers;

  alter table public.shows drop column profit;
  alter table public.shows alter column fee type bigint;
  alter table public.shows
    add column profit bigint generated always as ((fee + ticket_income) - expenses) stored;

  alter table public.event_cost_items
    alter column amount type bigint,
    alter column liquido_amount type bigint;

  alter table public.event_ticket_tiers alter column unit_price type bigint;

  create trigger event_cost_items_recalc_show
    after insert or delete or update of amount, show_id
    on public.event_cost_items
    for each row execute function public.tg_event_children_recalc_show();

  create trigger event_ticket_tiers_recalc_show
    after insert or delete or update of unit_price, quantity_sold, sin_descuentos, show_id
    on public.event_ticket_tiers
    for each row execute function public.tg_event_children_recalc_show();

  create trigger event_ticket_tiers_goal_snapshot
    after insert or delete or update of quantity_sold, unit_price
    on public.event_ticket_tiers
    for each row execute function public.tg_ticket_tiers_goal_snapshot();

  execute 'create view public.v_tour_show_sales with (security_invoker = true) as ' || v_sales;
  execute 'create view public.v_tour_budget with (security_invoker = true) as ' || v_budget;
  execute 'create view public.v_tour_alerts with (security_invoker = true) as ' || v_alerts;
end $$;
