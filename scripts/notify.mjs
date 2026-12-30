// Daily job (run by GitHub Actions): reads the Google Sheet and pushes a digest to the church phones through ntfy.
// Environment: SHEET_ID, SA_JSON (service-account key JSON), NTFY_TOPIC. Optional: NTFY_SERVER (default https://ntfy.sh).
// Pass --dry to print instead of sending.
import { Store } from "../js/store.js";
import { GoogleSheetsApi } from "../js/sheets.js";
import { createTokenProvider, extractSpreadsheetId, parseServiceAccount } from "../js/jwt.js";
import { pullOnly } from "../js/sync.js";
import { reminderInput, todayDigest } from "../js/reminders.js";

const dry = process.argv.includes("--dry");
const { SHEET_ID, SA_JSON, NTFY_TOPIC } = process.env;
if (!SHEET_ID || !SA_JSON || (!NTFY_TOPIC && !dry)) {
  console.error("Missing SHEET_ID / SA_JSON / NTFY_TOPIC");
  process.exit(1);
}
const store = new Store();
await pullOnly(store, new GoogleSheetsApi(extractSpreadsheetId(SHEET_ID), createTokenProvider(parseServiceAccount(SA_JSON))));
// The job runs on UTC; the church is in Egypt, so "today" is computed in Africa/Cairo.
const cairo = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
const digest = todayDigest(reminderInput(store, cairo));
if (!digest) {
  console.log("Nothing to send today.");
  process.exit(0);
}
if (dry) {
  console.log(digest.title + "\n" + digest.body);
  process.exit(0);
}
const server = process.env.NTFY_SERVER || "https://ntfy.sh";
// Header values must be ASCII-safe: send the title RFC 2047 encoded (ntfy supports it) and the body as UTF-8.
const title = `=?UTF-8?B?${Buffer.from(digest.title).toString("base64")}?=`;
const res = await fetch(`${server}/${encodeURIComponent(NTFY_TOPIC)}`, { method: "POST", headers: { Title: title, Tags: "church", Priority: "default" }, body: digest.body });
if (!res.ok) {
  console.error("ntfy failed", res.status, await res.text());
  process.exit(1);
}
console.log("Sent:", digest.title);
