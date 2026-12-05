-- ============================================================
-- Migration 117: event_cost_submissions.amount pasa a bigint
-- ============================================================
-- Ultimo monto de eventos que seguia como integer en centavos (tope de
-- ~$21,4 millones de pesos). Un gasto reportado sobre el tope fallaba al
-- reportarse, antes de llegar a la planilla (event_cost_items.amount ya es
-- bigint desde la migracion 116). La columna no tiene vistas, triggers ni
-- columnas generadas que dependan de ella.

alter table public.event_cost_submissions alter column amount type bigint;
