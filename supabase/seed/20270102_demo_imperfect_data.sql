-- Makes the demo client's synthetic data behave like real program data: absences that vary by class, student and week,
-- cancelled and unlogged sessions, varied dropout reasons, missing details, closed cases, and classes with no teacher.
-- Demo Foundation (synthetic data) only. Touches only rows last saved by the system account, so anything a person
-- entered or edited by hand stays as it is. Nothing is deleted. Runs once: a second run does nothing.
do $s$
declare
  cid constant uuid := '2b683a26-59f3-4c47-b702-4470dbfce416';
  sys uuid; ay uuid; r record; k uuid; n int := 0; d date;
  summaries text[] := array['Missed most sessions after the holidays; parent says the child was unwell.','Reading well below grade level; asked for extra support.',
    'Family planned to move for seasonal work; worried about a school change.','Often stayed home to look after a younger sibling.'];
  kinds text[] := array['attendance','learning','dropout_risk','family'];
  ends text[] := array['resolved','resolved','resolved','referred','moved_away','resolved','no_longer_needed','dropped_out'];
begin
  if exists (select 1 from ids.client_config where client_id = cid and setting_key = 'demo.imperfect_data') then return; end if;
  select id into strict sys from ids.app_user where client_id = cid and (attributes->>'system')::boolean;
  select id into strict ay from ids.time_period where client_id = cid and name = 'AY 2026-27';

  -- 1. Attendance. Every draw comes from a hash, so the result is the same on any copy of the data.
  with m as (
    select a.id, a.person_id, a.session_id, s.held_on, co.name as class,
      row_number() over (partition by a.person_id order by s.held_on desc) as back,
      (abs(hashtext(a.id::text || 'a')) % 1000) / 1000.0 as u1, (abs(hashtext(a.id::text || 'b')) % 1000) / 1000.0 as u2,
      (abs(hashtext(a.person_id::text || 'risk')) % 1000) / 1000.0 as risk, abs(hashtext(a.person_id::text || 'run')) % 1000 as run
    from ids.attendance a join ids.session s on s.id = a.session_id join ids.cohort co on co.id = s.cohort_id
    where a.client_id = cid and a.source_system = 'system' and a.last_updated_by = sys and s.last_updated_by = sys and s.status = 'held'
  ), p as (
    select m.*, (case when class like 'Paud Grade 3%' then 0.07 when class like 'Paud Grade 4%' then 0.10 when class like 'Paud Grade 5%' then 0.13
        when class like 'Talegaon Grade 3%' then 0.09 when class like 'Talegaon Grade 4%' then 0.24 when class like 'Talegaon Grade 5%' then 0.12
        when class like 'Wagholi Grade 3%' then 0.15 when class like 'Wagholi Grade 4%' then 0.08 else 0.19 end) * case when risk < 0.12 then 1 else 0.75 end
      + case when risk < 0.12 then 0.28 else 0 end
      + case when held_on between '2026-11-09' and '2026-11-14' then 0.14 when held_on >= '2026-12-28' then 0.06 else 0 end as p_abs,
      run < 25 and back <= 3 + run % 3 as on_a_run
    from m
  ), st as (
    select id, u2, case when on_a_run or u1 < p_abs * 0.9 then 'absent' when u1 < p_abs then 'excused' when u1 > 0.965 then 'late' when u1 > 0.95 then 'partial' else 'present' end as status from p
  )
  update ids.attendance a set status = st.status, reason = case
      when st.status = 'absent' and st.u2 < 0.25 then 'Unwell' when st.status = 'absent' and st.u2 < 0.4 then 'Helping at home' when st.status = 'absent' and st.u2 < 0.5 then 'Traveling'
      when st.status = 'excused' then case when st.u2 < 0.5 then 'Medical leave' else 'Family event' end end
  from st where st.id = a.id and st.status <> a.status;

  update ids.session s set headcount = x.there
  from (select session_id, count(*) filter (where status in ('present', 'late', 'partial')) as there from ids.attendance where client_id = cid group by 1) x
  where x.session_id = s.id and s.client_id = cid and s.last_updated_by = sys and s.headcount is distinct from x.there;

  -- 2. Extra sessions that didn't go to plan: nine cancelled, and three whose date passed with nothing logged.
  for r in select * from (values
      ('Paud Grade 3', date '2026-11-13', 'cancelled', 'School holiday'), ('Paud Grade 5', '2026-11-13', 'cancelled', 'School holiday'), ('Talegaon Grade 4', '2026-11-13', 'cancelled', 'School holiday'),
      ('Talegaon Grade 4', '2026-11-27', 'cancelled', 'Teacher absent'), ('Talegaon Grade 4', '2026-12-11', 'cancelled', 'Teacher absent'), ('Wagholi Grade 5', '2026-11-27', 'cancelled', 'School event'),
      ('Wagholi Grade 3', '2026-12-04', 'cancelled', 'Heavy rain'), ('Wagholi Grade 5', '2026-12-18', 'cancelled', 'Room not available'), ('Talegaon Grade 5', '2026-12-18', 'cancelled', 'Teacher absent'),
      ('Paud Grade 4', '2026-12-18', 'planned', null), ('Wagholi Grade 3', '2026-12-18', 'planned', null), ('Talegaon Grade 4', '2026-12-25', 'planned', null)) v(class, on_date, status, why)
  loop
    insert into ids.session (client_id, program_id, cohort_id, site_id, session_type, topic, subject_id, planned_on, status, cancel_reason, duration_minutes, mode, attributes, source_system, created_by, last_updated_by)
    select cid, s.program_id, s.cohort_id, s.site_id, s.session_type, s.topic, s.subject_id, r.on_date, r.status, r.why, s.duration_minutes, s.mode, '{"synthetic": true}', 'system', sys, sys
    from ids.session s join ids.cohort co on co.id = s.cohort_id
    where s.client_id = cid and co.name = r.class || ' 2026-27' and s.status = 'held' order by s.held_on limit 1;
  end loop;

  -- 3. Participants: dropouts leave for different reasons; some records have details missing.
  with e as (select id, (array['Family migrated','Family migrated','Started working','Changed school','School too far','Needed at home'])[1 + abs(hashtext(id::text)) % 6] as why
    from ids.enrollment where client_id = cid and status = 'dropped_out' and exit_reason = 'Family migrated' and last_updated_by = sys),
  u as (update ids.enrollment x set exit_reason = e.why from e where e.id = x.id returning x.id)
  update ids.enrollment_status_change c set reason = e.why from e where c.enrollment_id = e.id and c.reason = 'Family migrated';
  update ids.person p set birth_year = null from ids.enrollment e
  where e.person_id = p.id and e.client_id = cid and e.role = 'beneficiary' and p.last_updated_by = sys and abs(hashtext(p.id::text || 'dob')) % 100 < 4;
  update ids.person_pii i set date_of_birth = null from ids.person p where p.id = i.person_id and p.client_id = cid and p.birth_year is null and i.date_of_birth is not null and i.last_updated_by = sys;
  update ids.person_pii i set phone = null from ids.person_relationship rel
  where rel.related_person_id = i.person_id and rel.client_id = cid and i.last_updated_by = sys and abs(hashtext(i.person_id::text || 'phone')) % 100 < 6;

  -- 4. Cases: eight already closed after different lengths of time, and two open with no follow-up booked.
  for r in select e.person_id, e.cohort_id, co.site_id from ids.enrollment e join ids.cohort co on co.id = e.cohort_id
    where e.client_id = cid and e.time_period_id = ay and e.role = 'beneficiary' and e.status = 'active' and e.last_updated_by = sys
      and not exists (select 1 from ids."case" c where c.person_id = e.person_id)
    order by abs(hashtext(e.person_id::text || 'case')) limit 10
  loop
    n := n + 1; k := gen_random_uuid(); d := date '2026-07-06' + n * 14;
    insert into ids."case" (id, client_id, person_id, cohort_id, site_id, case_type, risk_level, opened_on, status, closed_on, resolution_type, closure_reason, owner_user_id, attributes, source_system, created_by, last_updated_by)
    values (k, cid, r.person_id, r.cohort_id, r.site_id, kinds[1 + n % 4], (array['low','medium','high'])[1 + n % 3], d, case when n <= 8 then 'closed' else 'open' end,
      case when n <= 8 then d + 9 + n * 5 end, case when n <= 8 then ends[n] end, case when n <= 8 then 'Closed after the last follow-up.' end,
      (select id from ids.app_user where client_id = cid and status = 'active' and id <> sys order by abs(hashtext(id::text || n::text)) limit 1),
      jsonb_build_object('summary', summaries[1 + n % 4], 'synthetic', true), 'system', sys, sys);
    insert into ids.follow_up (client_id, person_id, case_id, follow_up_type, due_on, done_on, contact_status, outcome, source_system, created_by, last_updated_by)
    values (cid, r.person_id, k, 'case', d + 5, d + 5 + n % 3, case when n % 3 = 0 then 'not_reached' else 'reached' end,
      case when n % 3 = 0 then 'Called twice; no answer.' else 'Spoke with the parent and agreed on next steps.' end, 'system', sys, sys);
  end loop;

  -- 5. Staff: two teachers' assignments have ended, so 7 of this year's 10 classes have a teacher.
  update ids.assignment a set end_date = case co.name when 'Talegaon Grade 4 2026-27' then date '2026-12-11' else date '2026-11-30' end
  from ids.cohort co where co.id = a.cohort_id and a.client_id = cid and a.last_updated_by = sys and a.end_date is null
    and co.name in ('Talegaon Grade 4 2026-27', 'Wagholi Grade 3 2026-27');

  insert into ids.client_config (client_id, setting_key, setting_value, created_by, last_updated_by, source_system) values (cid, 'demo.imperfect_data', '"2027-01-02"', sys, sys, 'system');
end $s$;
