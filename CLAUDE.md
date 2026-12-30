# SaintsApp (PWA) — notes for Claude sessions

User writes Arabic (Egyptian). Reply in Arabic; keep identifiers in English.
Church app for dressing the saints' relics. Plain static PWA: no build step, no dependencies. See README.md.

- Data: `js/store.js` (Map per table + IndexedDB), operations in `js/ops.js`. Sheet columns in `js/mapping.js` MUST stay compatible with the production sheet (append new columns at the end).
- Sync: `js/sync.js` (row-level LWW on `updated_at`; read its comments before touching). Google client in `js/sheets.js`, service-account JWT via WebCrypto in `js/jwt.js`.
- Never put the service-account key, `.env` or the sheet id in the repo (public). The key lives in the user's browser (IndexedDB `creds`) and in GitHub secrets for `scripts/notify.mjs`.
- Notifications: no native push. See `js/reminders.js` (agenda, ICS, daily digest) + `sw.js` + `.github/workflows/notify.yml` (ntfy).
- When you add a JS module or asset, add it to `SHELL` in `sw.js` (tests/shell.test.js enforces it) and bump `CACHE`.
- `window.fetch` must not be called as a method of another object ("Illegal invocation"): wrap it.
- Verify: `npm test`. UI was smoke-tested with Playwright against a mocked Sheets API.
- Old React Native version: local git branch `rn-archive`.
