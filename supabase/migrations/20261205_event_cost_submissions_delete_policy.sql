-- Rechazar un gasto reportado lo borra (PUT /api/eventos/[id]/cost-submissions/[subId],
-- decision "reject"), pero la tabla solo tenia policies de SELECT, INSERT y
-- UPDATE. Sin policy de DELETE, RLS deja el borrado en 0 filas sin error y
-- el gasto seguia en "Gastos reportados pendientes de aprobar".
create policy "org access cost submissions delete"
on public.event_cost_submissions
for delete
using (
  show_id in (
    select shows.id from shows
    where shows.organization_id in (
      select organization_members.organization_id
      from organization_members
      where organization_members.user_id = auth.uid()
    )
  )
);
