# Goalkeep IDS template

The standard integrated data system (IDS) that Goalkeep sets up for NGO clients. This first version covers **enrollment of individuals**: a list of participants, a form to enroll someone, and a page to edit their details and enrollment.

## Stack

| Layer | Choice |
| --- | --- |
| App | React + TypeScript single-page app (Vite), Tailwind CSS |
| Data | `@supabase/supabase-js` against the `ids` schema; TanStack Query for loading and caching |
| Forms | react-hook-form + zod. **Data-entry rules live in the form** (`src/lib/enrollment.ts`), not in the database |
| Sign-in | Supabase Auth with Google |
| Hosting | Vercel (static build; `vercel.json` sends every path to `index.html`) |

Offline sync (PowerSync) is planned for version 1 and is not in this prototype yet.

## Run it locally

```bash
cp .env.example .env.local   # fill in the project URL and publishable key
npm install
npm run dev
```

## Database

- `supabase/migrations/` holds the `ids` schema as applied: 48 tables from the data dictionary, access rules and triggers.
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

## Branches

`main` is production and `staging` is never deleted. Name work branches `type/short-description`, for example `fix/enrollment-validations` or `feature/attendance-daily`.
