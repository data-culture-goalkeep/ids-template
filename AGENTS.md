# Rules for coding agents

- Read `README.md` first. The data model is the `ids` schema; its source of truth is `supabase/migrations/`.
- Table and field names are singular snake_case with Goalkeep spellings: `organisation`, `program`, `enrollment`, `centre`. UI text uses American spelling ("organization", "center", "program").
- Keep backend logic light. Put data-entry validation in the zod schemas next to the form. Change the database only through a new migration file; never edit an applied one.
- Never delete rows from the app. Status changes on an enrollment also write a row to `enrollment_status_change`.
- Never commit secrets. Only the Supabase URL and publishable key go in the frontend.
- Dropdown choices come from `ids.allowed_value`; don't hard-code them.
- Every screen must work on a 360 px wide Android phone, with visible focus and labels on every field.
- New UI text goes in `src/lib/i18n*.ts` in all four languages (en, hi, ta, as). Machine-drafted translations are drafts; flag new dropdown choices with `attributes.translation_review = true`.
- Lists use the shared `ListTools` (`usePaged`, `FilterSummary`) and detail pages end with `<AuditInfo row={…} />`. Use the components in `src/components/ui.tsx` and `src/components/shadcn/` rather than new ones.
- Check your work with `npx tsc -b`, `npm run build` and the four e2e suites in `tests/e2e/` (see README > Tests). Add tests for every new screen. Offline mode (PowerSync) needs every new table in `src/lib/powersync.ts` and `powersync/sync-config.yaml`; pushing a change to that file on `main` deploys it through GitHub Actions.
- `main` deploys to production and `staging` to the staging site with offline mode on. Push both: `git push origin main && git push origin main:staging`.
- Rupee fields: pass the typed value to `<Field amount={…}>` (or `currency: true` in a `ConfigEditor` field) so the amount shows in words below it.
- Database changes: apply through a migration file. Changes to access (RLS policies, grants, role_module_access) need a person's explicit go-ahead first. Dropdown choices and seed data can go in `supabase/seed/`.
- Personal data: never copy real participant names, phone numbers, IDs or credentials into code, tests, commits or chat. Test data is synthetic.
