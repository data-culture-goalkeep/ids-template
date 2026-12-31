@AGENTS.md

The rules above are shared by every coding agent (Claude, ChatGPT/Codex and others read `AGENTS.md`). Add anything Claude-specific below; keep shared rules in `AGENTS.md`.

## Claude-specific

- Before building or changing a screen, load the `ids-ui-builder` skill and follow its 16 principles. To review screens, use `ids-ui-auditor`. Both are Goalkeep's own skills; if they aren't listed in this session, ask the user to add them (see `docs/NEW_ACCOUNT.md`).
- Connectors used here: GitHub (this repo), Supabase (project "Goalkeep WM", id `tbkozmfbuntttjotpslr`, schema `ids`), Vercel (team `team-2955`, project `ids-template`), PostHog (optional). Check what's connected before starting.
- The PowerSync admin token is the repo secret `POWERSYNC_ADMIN_TOKEN`, used only by GitHub Actions. Never ask for it, print it or handle it; check deploys with `gh run list --workflow powersync-sync-config.yml`.
- Demo data: client "Demo Foundation (synthetic data)", id `2b683a26-59f3-4c47-b702-4470dbfce416`. Write demo rows only for this client.
- Take screenshots of new screens at 1280 px and 360 px and look at them before saying a screen is done.
