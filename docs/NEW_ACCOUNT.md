# Picking up the IDS template on a new Claude account

Everything the work needs lives in this repo, Supabase and Vercel. A new Claude account doesn't carry over chat history,
memory or skills, so set up the following once.

## 1. Connections (in Claude's settings, then attach to the session)

| What | Why | Notes |
| --- | --- | --- |
| GitHub, with access to `data-culture-goalkeep/ids-template` | read and push code | the account's GitHub user must be a member of the `data-culture-goalkeep` org with write access |
| Supabase | migrations, SQL, checking access rules | sign in with an account that is a member of the Supabase org owning project **Goalkeep WM** (`tbkozmfbuntttjotpslr`) |
| Vercel | checking deploys | needs membership of team `team-2955`; deploys happen automatically from GitHub, so this is for checking only |
| PostHog (optional) | usage analytics | project used by the IDS app |

Nothing else is needed: the PowerSync token is a GitHub repo secret, and the Supabase URL and publishable key are already in Vercel's environment variables.

## 2. Skills

Add Goalkeep's two skills to the new account wherever Claude lets you upload skills: **ids-ui-builder** and **ids-ui-auditor**. Export them from the old account first if you don't have the files.

## 3. Starting prompt

Paste this into a new session with the repo attached:

> I'm continuing work on Goalkeep's IDS template (repo data-culture-goalkeep/ids-template). Read CLAUDE.md, AGENTS.md and README.md first, then check which connectors are attached (GitHub, Supabase, Vercel) and tell me anything missing. Build the app and run the four e2e suites in tests/e2e to confirm everything passes before changing anything. Use the ids-ui-builder skill for any screen work. Then: [describe the next task].

## Where things stand (31 Dec 2026)

- 12 modules plus Admin: Participants, Sessions & attendance, Assessments, Cases & follow-ups, Indicators & targets, Stock & distribution, Grants & spending, Staff & assignments, Jobs & placements, Visits & meetings, Feedback & complaints, Content & resources.
- Tables in the `ids` schema that don't have screens yet: `household`, `service_delivery`, `task`, `attachment`, `geographic_unit` (and the funder reports page is still a placeholder).
- Open questions: whether non-finance editors should only add employer organizations; enforcing a role's "can see personal data" setting; making the Leadership role read-only in the database as well as the app.
