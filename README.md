# Goalkeep IDS template

The standard integrated data system (IDS) that Goalkeep sets up for NGO clients: one app where program staff enroll participants, take attendance, record assessments, visits and feedback, follow up on cases, and track stock, grants, jobs and progress against targets. Each client turns on the modules it needs (see **Modules and the left menu**). Live: https://ids-template.goalkeep.org (also https://ids-template.vercel.app; staging with offline mode: https://ids-template-git-staging-team-2955.vercel.app).

## Stack

| Layer | Choice |
| --- | --- |
| App | React + TypeScript single-page app (Vite), Tailwind CSS |
| Data | `@supabase/supabase-js` against the `ids` schema; TanStack Query for loading and caching |
| Forms | react-hook-form + zod. **Data-entry rules live in the form** (`src/lib/enrollment.ts`), not in the database |
| Sign-in | Supabase Auth with Google |
| Hosting | Vercel (static build; `vercel.json` sends every path to `index.html`) |

Offline mode uses PowerSync (see **Offline mode**). Usage analytics use PostHog with personal data masked.

## Run it locally

```bash
cp .env.example .env.local   # fill in the project URL and publishable key
npm install
npm run dev
```

## Database

- `supabase/migrations/` holds the `ids` schema as applied: 48 tables from the data dictionary, access rules and triggers.
- `supabase/seed/20261231_visits_feedback_content_leadership.sql` adds the dropdown choices for Visits, Feedback and Content and the Leadership role. It was applied to Goalkeep WM by direct SQL; run it on any new project after the migrations.
- `supabase/seed/demo_client.sql` loads one synthetic demo client (3 schools, 500 children and their guardians, two academic years). Every name and number in it is invented.

How access works:

- Every table has row-level security. A signed-in user sees only rows of the clients they belong to (`ids.app_user`).
- Staff roles see and edit person-level data. The `funder_viewer` role sees no person-level tables. Only `admin` manages users, roles and setup.
- Nobody can delete rows through the app; records are corrected, not deleted.
- `created_by`, `last_updated_by` and `updated_at` are set by a trigger from the signed-in user.
- Dropdown choices come from `ids.allowed_value`, with labels in English, Hindi, Tamil and Assamese (English is shown when a label is missing).

### Adding a user

An admin adds a row to `ids.app_user` with the person's Google email and gives them a role in `ids.user_role`. On their first sign-in the app calls `ids.claim_app_user()`, which links the login to that row.

```sql
insert into ids.app_user (client_id, display_name, email, created_by, last_updated_by)
values ('<client id>', 'Asha', 'asha@example.org', '<system user id>', '<system user id>') returning id;
insert into ids.user_role (client_id, app_user_id, role_id, created_by, last_updated_by)
values ('<client id>', '<new app_user id>', (select id from ids.app_role where client_id = '<client id>' and name = 'field_staff'), '<system user id>', '<system user id>');
```

## Modules and the left menu

Every module's setup tables are editable under Admin (grouped by module), including stock items, grants, budget lines and organizations. Nothing is deleted there: items are retired and organizations closed.

The app has three modules, listed in the left menu (a drawer on phones). Each person sees only the modules their role can open:
`client_config` key `modules.enabled` switches a module on for a client, and `role_module_access` sets each role to editable,
read-only or hidden. The database's row-level security still decides what can actually be read or written.

| Module | Menu entry | Screens | Tables |
| --- | --- | --- | --- |
| core | Participants | list, enroll, edit | person, person_pii, person_relationship, enrollment |
| delivery | Sessions & attendance | session list; log or edit a session with a roster of the class (everyone starts Present) | session, attendance |
| education | Assessments | rounds with progress; one class per round with scores and levels; per-student scoring with baseline comparison, "Save and next", and partial entries | assessment_round, assessment_tool, assessment_question, assessment, assessment_response |
| case | Cases & follow-ups | open cases with overdue follow-ups first; open a case (student lookup, concern, risk, summary, first follow-up); case page with follow-up timeline, risk and status, close and reopen | case (summary in `attributes.summary`), follow_up (`follow_up_type = 'case'`) |
| mel_framework | Indicators & targets | month overview: every indicator by school against its target; monthly entry per school: draft → submitted → verified (by someone other than the submitter) or sent back with a note | outcome, indicator, target, indicator_value |
| inventory | Stock & distribution | stock on hand per item and school (low stock flagged against each item's reorder level); give an item to a whole class (students who already got it this year start unticked; can't give more than the school holds); record deliveries, transfers between schools (writes an out and an in row), returns, damage, losses and stock counts | inventory_item, stock_movement |
| finance | Grants & spending | each grant's approved, received, spent and in-hand amounts, spending pace against time elapsed, and each budget line against its budget; record money received, expenses and refunds (date must fall within the grant; going over a budget line needs a reason); transactions list with search and review by someone other than the person who entered it | organisation, grant_award, grant_budget_line, finance_transaction |
| staff | Staff & assignments | staff list with where each person works now (classes without a teacher flagged); add a staff member; staff page with assignments (role, school, class or whole school, subject, dates; ended with a last day, never deleted) and details (leaving ends current assignments) | person (`attributes.staff`), person_pii, enrollment (`role = 'staff'`), assignment, app_user.person_id |
| livelihood | Jobs & placements | job openings with places filled and closing dates; add or change an opening; opening page with candidates by stage (applied → shortlisted → interviewed → offered → joined, or rejected, withdrawn, left); joining books retention checks at the months set in Admin; placements page with checks due and everyone placed ; Employers tab lists organizations that work with us as employers | organisation (`roles` includes employer; one organization can hold several roles), job_opening, placement, follow_up (`follow_up_type = 'employment'`) |
| visits | Visits & meetings | visits, calls and meetings for the last 90 days with this month vs last; schools or centers with no visit for the days set in Admin; log or change one beside the list (home visits and calls ask who, meetings ask how many came) | interaction |
| feedback | Feedback & complaints | open feedback first, high priority and oldest wait shown; record a complaint, suggestion, survey answer or praise; closing asks when and what was done (required for complaints); overdue after the days set in Admin | feedback |
| content | Content & resources | library with how often each item was shared and used; item page shares with a whole class or one person (skipping those who have it) and marks received or used in bulk | content_item, content_delivery |
| admin | Admin | modules and access; dropdown lists (labels in four languages, order, shown or hidden, translation checked); users and roles (add a sign-in, change role, suspend, link to a staff record; you can't lock yourself out or remove the last admin); module settings, including employers and the retention check schedule | client_config, role_module_access, allowed_value, app_user, user_role, organisation |

Sessions, Assessments, Cases, Indicators and Admin read and write through `src/lib/store.ts`, which works the same online and offline.

UI components: [shadcn/ui](https://ui.shadcn.com) (settings in `components.json`, components in `src/components/shadcn/`), with its colour tokens mapped onto the Goalkeep palette in `src/index.css`. The left menu is its Sidebar (collapsible to icons). Fields that point to another record (school, class, subject, student, year, month) use `src/components/Lookup.tsx`, the Combobox pattern (Popover + Command); fixed lists from `allowed_value` stay native dropdowns.

Dropdown lists: Goalkeep's defaults (`client_id` null) are never changed from the app. An admin's edit saves a row for their client with the same list and value, which the app uses instead (`src/lib/allowed.ts`).
A level (Beginner, Developing, Proficient) is set only when every question has a score; the cut-offs live on the tool (`attributes.levels`).

## Branches

`main` is production and `staging` is never deleted. Name work branches `type/short-description`, for example `fix/enrollment-validations` or `feature/attendance-daily`.

## Languages

Screen text is in `src/lib/i18n.ts` (English, Hindi, Tamil, Assamese); dropdown choices come from the
`label_*` columns of `ids.allowed_value`. The Hindi, Tamil and Assamese text is a draft from December 2026: rows changed
then carry `attributes.translation_review` in the database. Have a native speaker check each language before rollout.
A missing translation falls back to English.

## Offline mode (PowerSync)

Set `VITE_POWERSYNC_URL` to switch it on. The phone then keeps a copy of the client's data in SQLite, reads from it,
saves changes there first, and uploads them through Supabase (same row-level security) when online. Signing out wipes
the copy. A service worker keeps the app itself on the phone so it opens with no connection.

- What syncs: `powersync/sync-config.yaml` (Sync Streams). Funder viewers get no person-level data.
- Database side: the `powersync` publication in `supabase/migrations/20261230000001_powersync_publication.sql`.
- PowerSync dashboard: Client Auth → "Use Supabase Auth"; paste `powersync/sync-config.yaml` into Sync Streams and deploy.
- Currently on for the `staging` branch only (Vercel preview variable).

To sync another table: add it to the publication (new migration), the sync config, and `AppSchema` in `src/lib/powersync.ts`.

## Analytics (PostHog)

`src/lib/analytics.ts`. Page text, attributes and inputs are masked, session recording is off, and staff are identified
by their IDS user ID (with client and roles), never by email. Page addresses keep only the path, so "who opened which
record" can be answered from page views without names. Events: page views, `enrollment_created`, `enrollment_updated`,
`language_changed`, and exceptions (error tracking).

## Tests

`tests/e2e/` has two Playwright suites that run the built app against a mocked Supabase (no real data or sign-in needed):

```bash
pip install playwright && python -m playwright install chromium
VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=x npm run build -- --outDir /tmp/dist-on
VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=x VITE_POWERSYNC_URL=https://ps.invalid npm run build -- --outDir /tmp/dist-off
python tests/e2e/test_modules.py online /tmp/dist-on 4310
python tests/e2e/test_modules.py offline /tmp/dist-off 4311
python tests/e2e/test_ids.py online /tmp/dist-on 4312
python tests/e2e/test_ids.py offline /tmp/dist-off 4313
```

Each prints PASS/FAIL lines and exits non-zero on a failure. Set `CHROME=/path/to/chrome` to use an installed Chrome. Screenshots go to `/tmp`. Mock rows live in `tests/e2e/fixtures.json` (synthetic) and in the `NEW` dict at the top of `test_modules.py`; add rows and a route there when a module reads a new table.

## Picking this up on a new Claude account

See `docs/NEW_ACCOUNT.md` for the connections needed and a starting prompt.

## Read mode and module order (January 2027, on staging)

- Saved records open for reading (participants, sessions, visits, feedback, organizations, content, staff, case status).
  Edit turns the fields into the form with Save; Cancel puts back what was saved. New records start in the form.
  Use `useReadMode` and `EditButton` from `src/components/ReadMode.tsx`; read-mode styling is `[data-readmode]` in `src/index.css`.
- The menu follows a theory of change: Reach (Participants); Inputs and activities (Staff, Grants, Resources, Sessions,
  Case work); Outcomes and impact (Assessments, Jobs, Indicators); Feedback. Case work joins Cases and Visits, and Resources
  joins Content and Stock. Each part keeps its own module access (`key` on a tab in `src/pages/modules.ts`).
