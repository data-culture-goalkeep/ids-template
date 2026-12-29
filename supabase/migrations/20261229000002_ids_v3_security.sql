
-- helpers (not exposed through the API)
create or replace function ids_private.current_app_user_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from ids.app_user where auth_user_id = (select auth.uid()) and status = 'active';
$$;
create or replace function ids_private.user_client_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select client_id from ids.app_user where auth_user_id = (select auth.uid()) and status = 'active';
$$;
-- clients where the user holds a staff role (any role except funder_viewer)
create or replace function ids_private.staff_client_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct u.client_id from ids.app_user u
  join ids.user_role ur on ur.app_user_id = u.id
  join ids.app_role r on r.id = ur.role_id
  where u.auth_user_id = (select auth.uid()) and u.status = 'active' and r.name <> 'funder_viewer';
$$;
create or replace function ids_private.admin_client_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct u.client_id from ids.app_user u
  join ids.user_role ur on ur.app_user_id = u.id
  join ids.app_role r on r.id = ur.role_id
  where u.auth_user_id = (select auth.uid()) and u.status = 'active' and r.name = 'admin';
$$;

-- created_by / last_updated_by / updated_at
create or replace function ids_private.stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid; cid uuid;
begin
  if tg_table_name = 'client' then cid := new.id; else cid := new.client_id; end if;
  select id into me from ids.app_user
   where auth_user_id = (select auth.uid()) and status = 'active'
     and (cid is null or client_id = cid)
   limit 1;
  if tg_op = 'INSERT' then
    new.created_by := coalesce(me, new.created_by);
    new.last_updated_by := coalesce(me, new.last_updated_by, new.created_by);
    new.created_at := coalesce(new.created_at, now());
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.last_updated_by := coalesce(me, new.last_updated_by);
  end if;
  new.updated_at := now();
  return new;
end $$;

-- first Google sign-in: link an invited app_user (matched by email) to the auth user
create or replace function ids.claim_app_user() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update ids.app_user set auth_user_id = (select auth.uid()), updated_at = now(), last_updated_by = id
   where auth_user_id is null and status = 'active'
     and lower(email) = lower((select auth.jwt()) ->> 'email');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function ids.claim_app_user() from public, anon;
grant execute on function ids.claim_app_user() to authenticated;

-- attachment.record_table must name an ids table, and the row must exist
create or replace function ids_private.check_attachment() returns trigger
language plpgsql set search_path = '' as $$
declare ok boolean;
begin
  if not exists (select 1 from pg_tables where schemaname = 'ids' and tablename = new.record_table) then
    raise exception 'attachment.record_table % is not an ids table', new.record_table;
  end if;
  execute format('select exists (select 1 from ids.%I where id = $1)', new.record_table) into ok using new.record_id;
  if not ok then raise exception 'attachment: no % row with id %', new.record_table, new.record_id; end if;
  return new;
end $$;
create trigger check_attachment before insert or update on ids.attachment for each row execute function ids_private.check_attachment();

grant usage on schema ids to authenticated;
grant usage on schema ids_private to authenticated;
grant execute on all functions in schema ids_private to authenticated;
revoke all on schema ids from anon;

do $m$
declare t text; tn text; rd text; wr text;
begin
  for t in select tablename from pg_tables where schemaname='ids' loop
    tn := format('ids.%I', t);
    execute format('create trigger stamp before insert or update on %s for each row execute function ids_private.stamp()', tn);
    execute format('alter table %s enable row level security', tn);
    execute format('grant select, insert, update on %s to authenticated', tn);
    if t='client' then
      execute format('create policy read on %s for select to authenticated using (id in (select ids_private.user_client_ids()))', tn);
      execute format('create policy write on %s for update to authenticated using (id in (select ids_private.admin_client_ids())) with check (id in (select ids_private.admin_client_ids()))', tn);
      continue;
    end if;
    if t in ('geographic_unit','allowed_value') then
      rd := 'client_id is null or client_id in (select ids_private.user_client_ids())'; wr := 'client_id in (select ids_private.admin_client_ids())';
    elsif t = any('{person,person_pii,household,person_relationship,enrollment,enrollment_status_change,attendance,attachment,assessment,assessment_response,interaction,follow_up,feedback,case,service_delivery,content_delivery,placement}'::text[]) then
      rd := 'client_id in (select ids_private.staff_client_ids())'; wr := rd;
    elsif t = any('{client_config,app_user,app_role,role_module_access,user_role}'::text[]) then
      rd := 'client_id in (select ids_private.user_client_ids())'; wr := 'client_id in (select ids_private.admin_client_ids())';
    else
      rd := 'client_id in (select ids_private.user_client_ids())'; wr := 'client_id in (select ids_private.staff_client_ids())';
    end if;
    execute format('create policy read on %s for select to authenticated using (%s)', tn, rd);
    execute format('create policy add on %s for insert to authenticated with check (%s)', tn, wr);
    execute format('create policy change on %s for update to authenticated using (%s) with check (%s)', tn, wr, wr);
  end loop;
end $m$;
