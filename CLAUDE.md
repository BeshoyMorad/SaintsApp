# SaintsApp (PWA) — notes for Claude sessions

User writes Arabic (Egyptian). Reply in Arabic; keep identifiers in English.
Church app for dressing the saints' relics. Static PWA in `docs/` (GitHub Pages from main:/docs), server = Google Apps Script (`apps-script/Code.gs`), database = the Google Sheet. Modeled on the user's YouthServiceApp repo. No build step, no dependencies.

- Data: `docs/js/store.js` (Map per table + IndexedDB), operations in `docs/js/ops.js`. Column lists live in BOTH `docs/js/mapping.js` and `TABS` in `Code.gs` (a test enforces equality) and MUST stay compatible with the production sheet (append new columns at the end only).
- Sync: `docs/js/sync.js` (row-level LWW on `updated_at`; read its comments before touching) over `docs/js/appsscript.js` (POST text/plain, no CORS preflight). Server actions: login, password.change, ping, ensure, read, update, append. Login is a single admin account (default `admin` / `12345678`, changeable in the app; the default is forced-change via the `mustChange` banner). Only salt + iterated HMAC hash are kept in Script Properties; no secret lives in the repo. `login` returns a signed token (90 days, tied to `ADMIN_VER` so a password change logs out other devices) that is sent as `token` in every other request and stored in the browser (IndexedDB `creds`). `resetAdmin()` restores the default. The UI shows a login page until a session exists (`js/app.js` gate); an AUTH error on sync returns to it. One sync button lives in the top bar.
- The repo is public: never commit a key, the sheet id or `.env`. `docs/config.js` only holds the public `/exec` URL.
- Reminders: no native push. `docs/js/reminders.js` (in-app list, agenda for the service worker, `.ics`) and `Code.gs` `dailyReminders` (email + optional ntfy). `buildDigest_` in Code.gs is a port of `todayDigest`; `tests/gas.test.js` compares them over 45 days: change both together.
- Strings written to the sheet are prefixed with `'` (see `write_`) so they stay text (phones, formulas). The GAS mock in `tests/gas-mock.js` emulates this; keep it honest.
- When you add a JS module or asset under `docs/`, add it to `SHELL` in `docs/sw.js` (tests/shell.test.js enforces it) and bump `CACHE`.
- `window.fetch` must not be called as a method of another object ("Illegal invocation"): wrap it.
- Verify: `npm test`. UI was smoke-tested with Playwright against `tests/fake-server.mjs`. The real Google deployment has NOT been tested by Claude (network blocked).
- Old React Native version: local git branch `rn-archive`.
