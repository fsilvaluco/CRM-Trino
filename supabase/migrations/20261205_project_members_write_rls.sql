-- Cierra la escritura directa (API REST de Supabase) sobre las membresias de
-- proyecto y la matriz de permisos.
--
-- Antes: `project_members_org_access` y `project_member_permissions_org_access`
-- eran FOR ALL con USING = "es miembro de la organizacion" y sin WITH CHECK.
-- Cualquier persona autenticada de la organizacion podia, con su token y la
-- anon key (publica), insertarse en un proyecto ajeno, subirse permisos o
-- borrar a otros, sin pasar por las rutas de la app.
--
-- Ahora:
--   * LECTURA: igual que antes (cualquier miembro de la organizacion; las
--     politicas `*_self_read` no se tocan).
--   * ESCRITURA (INSERT/UPDATE/DELETE): solo quien puede gestionar el equipo de
--     ESE proyecto, con la misma regla que aplica la app:
--       - `puede_gestionar_equipo = true` en su fila del proyecto o, si no
--         tiene fila directa, en la del proyecto madre (igual que
--         getProjectPermissions en src/lib/project-roles.ts), o
--       - owner/admin de la organizacion (lo usan /api/admin/project-members,
--         /api/admin/project-members/permissions y el alta del creador en
--         POST /api/projects). Reemplaza a `project_members_admin_full`, que
--         tampoco tenia WITH CHECK.
--   * El service role (createAdminClient) no pasa por RLS: sin cambios.
--
-- Las funciones son SECURITY DEFINER para no caer en recursion de RLS (las
-- politicas de project_members no pueden consultar project_members con los
-- permisos de quien llama).

begin;

-- 1. Funciones de apoyo ------------------------------------------------------

create or replace function public.can_manage_project_team(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.organization_members om
      on om.organization_id = p.organization_id
     and om.user_id = (select auth.uid())
    where p.id = p_project_id
      and coalesce(om.status, 'active') = 'active'
      and (
        om.role in ('owner', 'admin')
        or coalesce(
          -- Fila directa en el proyecto: manda siempre, aunque sea "no".
          (select pm.puede_gestionar_equipo
             from public.project_members pm
            where pm.project_id = p.id
              and pm.user_id = (select auth.uid())),
          -- Sin fila directa: se hereda la del proyecto madre.
          (select pm.puede_gestionar_equipo
             from public.project_members pm
            where pm.project_id = p.parent_project_id
              and pm.user_id = (select auth.uid())),
          false
        )
      )
  );
$$;

comment on function public.can_manage_project_team(uuid) is
  'true si quien llama puede gestionar el equipo del proyecto: puede_gestionar_equipo en su fila (o en la del proyecto madre si no tiene fila directa), o owner/admin de la organizacion del proyecto.';

create or replace function public.can_manage_project_member(p_project_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select public.can_manage_project_team(pm.project_id)
       from public.project_members pm
      where pm.id = p_project_member_id),
    false
  );
$$;

comment on function public.can_manage_project_member(uuid) is
  'true si quien llama puede gestionar el equipo del proyecto al que pertenece esa fila de project_members.';

revoke all on function public.can_manage_project_team(uuid) from public, anon;
revoke all on function public.can_manage_project_member(uuid) from public, anon;
grant execute on function public.can_manage_project_team(uuid) to authenticated, service_role;
grant execute on function public.can_manage_project_member(uuid) to authenticated, service_role;

-- 2. project_members ---------------------------------------------------------

drop policy if exists project_members_org_access on public.project_members;
drop policy if exists project_members_admin_full on public.project_members;
drop policy if exists project_members_org_read on public.project_members;
drop policy if exists project_members_manager_insert on public.project_members;
drop policy if exists project_members_manager_update on public.project_members;
drop policy if exists project_members_manager_delete on public.project_members;

-- Lectura: misma condicion que tenia `project_members_org_access`.
create policy project_members_org_read on public.project_members
  for select to authenticated
  using (
    exists (
      select 1
      from public.organization_members om
      join public.projects p on p.id = project_members.project_id
      where om.user_id = (select auth.uid())
        and om.organization_id = p.organization_id
    )
  );

-- La fila nueva debe quedar en un proyecto que quien llama gestiona, y con el
-- organization_id del propio proyecto (no se puede "mover" a otra organizacion
-- ni a un proyecto ajeno).
create policy project_members_manager_insert on public.project_members
  for insert to authenticated
  with check (
    public.can_manage_project_team(project_id)
    and exists (
      select 1 from public.projects p
      where p.id = project_members.project_id
        and p.organization_id = project_members.organization_id
    )
  );

create policy project_members_manager_update on public.project_members
  for update to authenticated
  using (public.can_manage_project_team(project_id))
  with check (
    public.can_manage_project_team(project_id)
    and exists (
      select 1 from public.projects p
      where p.id = project_members.project_id
        and p.organization_id = project_members.organization_id
    )
  );

create policy project_members_manager_delete on public.project_members
  for delete to authenticated
  using (public.can_manage_project_team(project_id));

-- 3. project_member_permissions ----------------------------------------------

drop policy if exists project_member_permissions_org_access on public.project_member_permissions;
drop policy if exists project_member_permissions_org_read on public.project_member_permissions;
drop policy if exists project_member_permissions_manager_insert on public.project_member_permissions;
drop policy if exists project_member_permissions_manager_update on public.project_member_permissions;
drop policy if exists project_member_permissions_manager_delete on public.project_member_permissions;

-- Lectura: misma condicion que tenia `project_member_permissions_org_access`.
create policy project_member_permissions_org_read on public.project_member_permissions
  for select to authenticated
  using (
    exists (
      select 1
      from public.project_members pm
      join public.projects p on p.id = pm.project_id
      join public.organization_members om on om.organization_id = p.organization_id
      where pm.id = project_member_permissions.project_member_id
        and om.user_id = (select auth.uid())
    )
  );

create policy project_member_permissions_manager_insert on public.project_member_permissions
  for insert to authenticated
  with check (public.can_manage_project_member(project_member_id));

create policy project_member_permissions_manager_update on public.project_member_permissions
  for update to authenticated
  using (public.can_manage_project_member(project_member_id))
  with check (public.can_manage_project_member(project_member_id));

create policy project_member_permissions_manager_delete on public.project_member_permissions
  for delete to authenticated
  using (public.can_manage_project_member(project_member_id));

commit;

-- Reversa (vuelve al estado anterior, CON el hueco de seguridad):
--   begin;
--   drop policy project_members_org_read on public.project_members;
--   drop policy project_members_manager_insert on public.project_members;
--   drop policy project_members_manager_update on public.project_members;
--   drop policy project_members_manager_delete on public.project_members;
--   drop policy project_member_permissions_org_read on public.project_member_permissions;
--   drop policy project_member_permissions_manager_insert on public.project_member_permissions;
--   drop policy project_member_permissions_manager_update on public.project_member_permissions;
--   drop policy project_member_permissions_manager_delete on public.project_member_permissions;
--   create policy project_members_org_access on public.project_members for all using (
--     exists (select 1 from organization_members om join projects p on p.id = project_members.project_id
--             where om.user_id = auth.uid() and om.organization_id = p.organization_id));
--   create policy project_members_admin_full on public.project_members for all using (
--     exists (select 1 from organization_members om join projects p on p.id = project_members.project_id
--             where om.user_id = auth.uid() and om.organization_id = p.organization_id
--               and om.role = any (array['owner','admin'])));
--   create policy project_member_permissions_org_access on public.project_member_permissions for all using (
--     exists (select 1 from project_members pm join projects p on p.id = pm.project_id
--             join organization_members om on om.organization_id = p.organization_id
--             where pm.id = project_member_permissions.project_member_id and om.user_id = auth.uid()));
--   commit;
