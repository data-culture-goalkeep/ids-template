-- Let people who can edit a module add the records that module depends on, instead of only admins:
--   employers (organisation) from Jobs & placements; funders, vendors (organisation) and grants from Grants & spending.
-- "Can edit" means an active user whose role is admin, or whose role has access = 'editable' for that module.

create or replace function ids_private.module_editor_client_ids(p_module text)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct u.client_id from ids.app_user u
  join ids.user_role ur on ur.app_user_id = u.id
  join ids.app_role r on r.id = ur.role_id
  left join ids.role_module_access m on m.role_id = ur.role_id and m.client_id = u.client_id and m.module = p_module
  where u.auth_user_id = (select auth.uid()) and u.status = 'active' and (r.name = 'admin' or m.access = 'editable');
$$;
revoke all on function ids_private.module_editor_client_ids(text) from public;
grant execute on function ids_private.module_editor_client_ids(text) to authenticated;

drop policy if exists "add" on ids.organisation;
drop policy if exists "change" on ids.organisation;
create policy "add" on ids.organisation for insert to authenticated with check (
  client_id in (select ids_private.module_editor_client_ids('livelihood')) or client_id in (select ids_private.module_editor_client_ids('finance')));
create policy "change" on ids.organisation for update to authenticated
  using (client_id in (select ids_private.module_editor_client_ids('livelihood')) or client_id in (select ids_private.module_editor_client_ids('finance')))
  with check (client_id in (select ids_private.module_editor_client_ids('livelihood')) or client_id in (select ids_private.module_editor_client_ids('finance')));

drop policy if exists "add" on ids.grant_award;
drop policy if exists "change" on ids.grant_award;
create policy "add" on ids.grant_award for insert to authenticated with check (client_id in (select ids_private.module_editor_client_ids('finance')));
create policy "change" on ids.grant_award for update to authenticated
  using (client_id in (select ids_private.module_editor_client_ids('finance'))) with check (client_id in (select ids_private.module_editor_client_ids('finance')));

drop policy if exists "add" on ids.grant_budget_line;
drop policy if exists "change" on ids.grant_budget_line;
create policy "add" on ids.grant_budget_line for insert to authenticated with check (client_id in (select ids_private.module_editor_client_ids('finance')));
create policy "change" on ids.grant_budget_line for update to authenticated
  using (client_id in (select ids_private.module_editor_client_ids('finance'))) with check (client_id in (select ids_private.module_editor_client_ids('finance')));
