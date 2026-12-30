-- Admin module (Dec 2026): admins change assessment rounds and the client's dropdown lists from the app.
-- 1. Assessment rounds: only a client's admins may add or change them (before, any staff member could).
-- 2. "admin" becomes a module in role_module_access: editable for admins, hidden for every other role.
--    Dropdown lists already allow writes only to admins (allowed_value policies use admin_client_ids()).

drop policy if exists "add" on ids.assessment_round;
drop policy if exists "change" on ids.assessment_round;
create policy "add" on ids.assessment_round for insert to authenticated
  with check (client_id in (select ids_private.admin_client_ids()));
create policy "change" on ids.assessment_round for update to authenticated
  using (client_id in (select ids_private.admin_client_ids()))
  with check (client_id in (select ids_private.admin_client_ids()));

insert into ids.allowed_value (client_id, list_name, value, label_en, label_hi, label_ta, label_as, sort_order, is_active, attributes, source_system, created_by)
select null, 'module', 'admin', 'Admin', 'एडमिन', 'நிர்வாகம்', 'এডমিন', 8, true, '{"translation_review": true}', 'system',
  (select id from ids.app_user where display_name = 'System' order by created_at limit 1)
on conflict do nothing;

insert into ids.role_module_access (client_id, role_id, module, access, can_see_personal_data, source_system, created_by)
select r.client_id, r.id, 'admin', case when r.name = 'admin' then 'editable' else 'hidden' end, r.name = 'admin', 'system',
  (select u.id from ids.app_user u where u.client_id = r.client_id and u.display_name = 'System' order by u.created_at limit 1)
from ids.app_role r
where not exists (select 1 from ids.role_module_access m where m.role_id = r.id and m.module = 'admin');
