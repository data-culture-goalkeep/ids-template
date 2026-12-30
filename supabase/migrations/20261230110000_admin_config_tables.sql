-- Admin settings for every module (Dec 2026).
-- The tables that set a client up (schools, classes, years, subjects, assessment tools and questions, outcomes, indicators,
-- targets, programs, stock items, grants, budget lines and organisations) are now edited from the Admin screens. Only a client's admins may
-- add or change them; before, any staff member could. Day-to-day records (attendance, scores, cases, stock movements,
-- transactions) are untouched and stay open to staff.

do $$
declare t text;
begin
  foreach t in array array['site', 'cohort', 'time_period', 'subject', 'assessment_tool', 'assessment_question', 'outcome',
                           'indicator', 'target', 'program', 'inventory_item', 'grant_award', 'grant_budget_line', 'organisation'] loop
    execute format('drop policy if exists "add" on ids.%I', t);
    execute format('drop policy if exists "change" on ids.%I', t);
    execute format('create policy "add" on ids.%I for insert to authenticated with check (client_id in (select ids_private.admin_client_ids()))', t);
    execute format('create policy "change" on ids.%I for update to authenticated using (client_id in (select ids_private.admin_client_ids())) with check (client_id in (select ids_private.admin_client_ids()))', t);
  end loop;
end $$;
