-- Mismo problema que event_cost_submissions: la tabla tenia policies de
-- SELECT, INSERT y UPDATE pero no de DELETE. Los dos "reenviar" borran el
-- link nuevo si falla el correo; sin policy, RLS borraba 0 filas sin error
-- y quedaban dos links vivos. Misma regla que las otras policies (evento o
-- liquidacion de la organizacion). Las firmas ya registradas siguen
-- protegidas por el trigger trg_event_external_signers_lock_signed.
create policy "org access external signers delete"
on public.event_external_signers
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
  or settlement_id in (
    select settlements.id from settlements
    where settlements.organization_id in (
      select organization_members.organization_id
      from organization_members
      where organization_members.user_id = auth.uid()
    )
  )
);
