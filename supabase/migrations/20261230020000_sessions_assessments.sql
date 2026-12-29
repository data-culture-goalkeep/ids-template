-- Sessions & attendance and Assessments modules (Dec 2026).
-- 1. One attendance mark per person per session, one assessment per person per round (and subject),
--    one answer per question: makes saves safe to repeat, which offline uploads rely on.
-- 2. Lookup indexes for the screens (class's sessions by date, a person's attendance).
-- 3. Offline sync: adds the new modules' tables and the role-to-module access table to the PowerSync publication.

create unique index if not exists attendance_session_person_key on ids.attendance (session_id, person_id);
create index if not exists attendance_person_idx on ids.attendance (person_id);
create index if not exists session_cohort_held_idx on ids.session (cohort_id, held_on desc);

alter table ids.assessment
  add constraint assessment_round_person_subject_key unique nulls not distinct (assessment_round_id, person_id, subject_id);
create index if not exists assessment_person_idx on ids.assessment (person_id);
create unique index if not exists assessment_response_assessment_question_key on ids.assessment_response (assessment_id, question_id);
create index if not exists assessment_question_tool_idx on ids.assessment_question (assessment_tool_id);

alter publication powersync add table
  ids.role_module_access, ids.subject, ids.session, ids.attendance,
  ids.assessment_tool, ids.assessment_question, ids.assessment_round, ids.assessment, ids.assessment_response;
