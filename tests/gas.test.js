import test from "node:test";
import assert from "node:assert/strict";
import { createGas } from "./gas-mock.js";
import { seeded, freshStore } from "./helpers.js";
import * as ops from "../docs/js/ops.js";
import { SYNC_TABLES } from "../docs/js/mapping.js";
import { runSync } from "../docs/js/sync.js";
import { AppsScriptApi, ApiError, explainSyncError } from "../docs/js/appsscript.js";
import { reminderInput, todayDigest } from "../docs/js/reminders.js";
import { rdFromYMD } from "../docs/js/coptic.js";
import { Store } from "../docs/js/store.js";

/** A ready server (setup run) and a client wired to it. */
function server() {
  const gas = createGas();
  gas.ctx.setup();
  const api = (code = gas.code()) => new AppsScriptApi("https://script.google.com/macros/s/x/exec", async () => code, gas.fetchFn);
  return { gas, api };
}

test("Code.gs tabs and columns are identical to js/mapping.js", () => {
  const { gas } = server();
  const gasTabs = JSON.parse(JSON.stringify(gas.ctx.TABS));
  const js = Object.fromEntries(SYNC_TABLES.map((t) => [t.name, t.cols.map((c) => c.name)]));
  assert.deepEqual(gasTabs, js);
});

test("setup: creates tabs with headers, RTL, a code, a daily trigger; second run keeps the code", () => {
  const { gas } = server();
  assert.equal(gas.book.size, 10);
  const saints = gas.book.get("saints");
  assert.deepEqual(saints.rows[0], [...gas.ctx.TABS.saints]);
  assert.equal(saints.rtl, true);
  assert.equal(saints.frozen, 1);
  const code = gas.code();
  assert.match(code, /^[a-z2-9]{8}$/);
  assert.ok(gas.logs.some((l) => l.includes(code)));
  gas.ctx.setup();
  assert.equal(gas.code(), code);
  assert.equal(gas.triggers.length, 1);
  assert.deepEqual(gas.triggers[0].spec, [["everyDays", 1], ["atHour", 9]]);
  gas.ctx.resetAccessCode();
  assert.notEqual(gas.code(), code);
});

test("setup does not touch an existing tab that already has data", () => {
  const gas = createGas();
  gas.ctx.setup();
  gas.book.get("saints").rows.push(["s1", 1, "مارجرجس"]);
  const before = JSON.stringify(gas.book.get("saints").rows);
  gas.ctx.setup();
  assert.equal(JSON.stringify(gas.book.get("saints").rows), before);
});

test("access code: wrong, missing, and lock-out after 10 failures", () => {
  const { gas } = server();
  assert.deepEqual(gas.post({ action: "ping", code: "nope" }), { ok: false, code: "AUTH", error: "كود الدخول غلط" });
  assert.equal(gas.post({ action: "ping" }).code, "AUTH");
  assert.equal(gas.post({ action: "ping", code: gas.code() }).ok, true);
  for (let i = 0; i < 12; i++) gas.post({ action: "ping", code: "bad" });
  assert.equal(gas.post({ action: "ping", code: gas.code() }).code, "LOCKED"); // even the right code, until the cache expires
  assert.equal(gas.post("not json").ok, false);
});

test("no code set yet (setup never ran): everything is refused", () => {
  const gas = createGas();
  assert.equal(gas.post({ action: "read", code: "" }).code, "AUTH");
});

test("full sync through the Apps Script protocol: push, pull on another device, edits both ways", async () => {
  const { gas, api } = server();
  const { s, a, p1 } = seeded();
  const r = await runSync(s, api());
  assert.ok(r.added > 0);
  assert.equal(s.countDirty(), 0);
  const sheet = gas.book.get("saints");
  assert.equal(sheet.rows.length, 4); // header + 3 saints
  const dev2 = freshStore();
  await runSync(dev2, api());
  assert.equal(ops.listQueue(dev2, a.id).length, 3);
  ops.adjustExternal(dev2, a.id, "white", 4, "purchase");
  await runSync(dev2, api());
  await runSync(s, api());
  assert.equal(ops.getSaint(s, a.id).ext_white, 4);
  // a quiet sync changes nothing
  const calls = [];
  const spy = api();
  const orig = spy.call.bind(spy);
  spy.call = (b) => (calls.push(b.action), orig(b));
  assert.deepEqual(await runSync(s, spy, { ensureTabs: false }), { pulled: 0, updated: 0, added: 0 });
  assert.deepEqual(calls, ["read"]);
  void p1;
});

test("types survive the sheet: phone keeps its leading zero, numbers stay numbers, Arabic text intact", async () => {
  const { gas, api } = server();
  const { s, p1 } = seeded(); // phone "0100"
  ops.updatePerson(s, p1.id, { name: "بيتر اسامة", phone: "01001234567", notes: "ملاحظة، فيها ; و \" و '" });
  await runSync(s, api());
  const row = gas.book.get("people").rows.find((r) => r[0] === p1.id);
  assert.equal(row[2], "01001234567");
  assert.equal(typeof row[2], "string");
  assert.equal(row[3], "ملاحظة، فيها ; و \" و '");
  const saintRow = gas.book.get("saints").rows[1];
  assert.equal(typeof saintRow[1], "number"); // no
  assert.equal(typeof saintRow[4], "number"); // ext_burgundy
  const dev2 = freshStore();
  await runSync(dev2, api());
  assert.equal(dev2.get("people", p1.id).phone, "01001234567");
});

test("formulas and numeric-looking text typed by users are stored as plain text", async () => {
  const { gas, api } = server();
  const s = freshStore();
  ops.createSaint(s, { name: "=1+1" });
  const p = ops.createPerson(s, { name: "007", phone: "+201001234567" });
  await runSync(s, api());
  assert.equal(gas.book.get("saints").rows[1][2], "=1+1");
  const person = gas.book.get("people").rows.find((r) => r[0] === p.id);
  assert.equal(person[1], "007");
  assert.equal(person[2], "+201001234567");
  const dev2 = freshStore();
  await runSync(dev2, api());
  assert.equal(ops.listSaints(dev2)[0].name, "=1+1");
});

test("hand edit in the sheet and a hand-typed row are accepted", async () => {
  const { gas, api } = server();
  const { s, a } = seeded();
  await runSync(s, api());
  const sh = gas.book.get("saints");
  const head = sh.rows[0];
  sh.rows.find((r) => r[0] === a.id)[head.indexOf("name")] = "اسم بخط اليد";
  const typed = head.map(() => "");
  typed[head.indexOf("name")] = "قديس جديد";
  typed[head.indexOf("no")] = 9;
  sh.rows.push(typed);
  const r = await runSync(s, api());
  assert.ok(r.pulled >= 2);
  assert.equal(ops.getSaint(s, a.id).name, "اسم بخط اليد");
  const filled = sh.rows.find((x) => x[head.indexOf("name")] === "قديس جديد");
  assert.ok(filled[0] && filled[head.indexOf("updated_at")], "id and updated_at written back");
  assert.equal(s.countDirty(), 0);
});

test("scattered and consecutive row updates land on the right rows", async () => {
  const { gas, api } = server();
  const s = freshStore();
  const saints = Array.from({ length: 8 }, (_, i) => ops.createSaint(s, { name: `قديس ${i + 1}` }));
  await runSync(s, api());
  for (const i of [0, 1, 2, 5, 7]) ops.updateSaint(s, saints[i].id, { name: `معدّل ${i + 1}`, notes: "" });
  const r = await runSync(s, api());
  assert.equal(r.updated, 5);
  const names = gas.book.get("saints").rows.slice(1).map((x) => x[2]);
  assert.deepEqual(names, ["معدّل 1", "معدّل 2", "معدّل 3", "قديس 4", "قديس 5", "معدّل 6", "قديس 7", "معدّل 8"]);
});

test("server refuses unknown tabs, the header row, and rows with the wrong shape", () => {
  const { gas } = server();
  const code = gas.code();
  assert.match(gas.post({ action: "read", tabs: ["Users"], code }).error, /تبويب غير معروف/);
  assert.match(gas.post({ action: "read", tabs: ["constructor"], code }).error, /تبويب غير معروف/);
  assert.match(gas.post({ action: "update", updates: [{ tab: "saints", row: 1, values: ["x"] }], code }).error, /رقم صف/);
  assert.match(gas.post({ action: "append", tab: "saints", rows: ["x"], code }).error, /صف غير صحيح/);
  assert.equal(gas.post({ action: "dance", code }).ok, false);
});

test("client: errors are classified and explained in Arabic", async () => {
  const { gas, api } = server();
  await assert.rejects(api("wrong").ping(), (e) => e instanceof ApiError && e.code === "AUTH");
  assert.match(explainSyncError(new ApiError("AUTH", "x")), /كود الدخول/);
  const notJson = new AppsScriptApi("u", async () => "c", async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("<html>"); } }));
  await assert.rejects(notJson.ping(), (e) => e.code === "SERVER" && /\/exec/.test(e.message));
  const offline = new AppsScriptApi("u", async () => "c", async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(offline.ping(), (e) => e.code === "NETWORK");
  const http500 = new AppsScriptApi("u", async () => "c", async () => ({ ok: false, status: 500 }));
  await assert.rejects(http500.ping(), (e) => e.code === "HTTP");
  const slow = new AppsScriptApi("u", async () => "c", (u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(Object.assign(new Error("x"), { name: "AbortError" })))), 20);
  await assert.rejects(slow.ping(), (e) => e.code === "NETWORK" && /اتأخر/.test(e.message));
  void gas;
});

test("client sends text/plain (no CORS preflight) with the code in the body", async () => {
  let seen;
  const c = new AppsScriptApi("https://x", async () => "abc", async (url, init) => ((seen = { url, init }), { ok: true, status: 200, json: async () => ({ ok: true, api: 1 }) }));
  await c.ping();
  assert.equal(seen.init.method, "POST");
  assert.match(seen.init.headers["Content-Type"], /^text\/plain/);
  assert.deepEqual(JSON.parse(seen.init.body), { action: "ping", code: "abc" });
});

// ------------------------------------------------------------------ reminders: Apps Script port == tested JS logic
test("daily digest in Code.gs matches js/reminders.js for 45 consecutive days", async () => {
  const { gas, api } = server();
  const { s, a, b, c } = seeded();
  const base = new Date(2026, 5, 1);
  const at = (days) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  // feasts on lead days (7, 1) and today, in both calendars, two saints on the same day
  for (const f of ops.listFeasts(s, a.id)) ops.deleteFeast(s, f.id);
  for (const f of ops.listFeasts(s, b.id)) ops.deleteFeast(s, f.id);
  const g = (d) => ({ calendar: "gregorian", month: at(d).getMonth() + 1, day: at(d).getDate() });
  ops.saveFeast(s, { saintId: a.id, ...g(7), label: "تذكار" });
  ops.saveFeast(s, { saintId: b.id, ...g(7), label: "" });
  ops.saveFeast(s, { saintId: c.id, ...g(1), label: "" });
  ops.saveFeast(s, { saintId: a.id, ...g(20) });
  ops.saveFeast(s, { saintId: b.id, calendar: "coptic", month: 10, day: 5, label: "قبطي" });
  ops.adjustExternal(s, b.id, "burgundy", 3, "purchase");
  ops.setSaintInShopping(s, c.id, true);
  ops.adjustInternal(s, "white", 2, "purchase"); // low internal white -> auto shopping item
  await runSync(s, api());
  let nonNull = 0;
  let withShopping = 0;
  for (let k = 0; k < 45; k++) {
    const day = at(k);
    const rd = rdFromYMD(day.getFullYear(), day.getMonth() + 1, day.getDate());
    const fromGas = gas.ctx.buildDigest_(gas.ctx.loadData_(), rd);
    const fromJs = todayDigest(reminderInput(s, new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8)));
    assert.equal(fromGas === null, fromJs === null, `day +${k}`);
    if (fromJs) {
      nonNull++;
      assert.equal(fromGas.title, fromJs.title, `title day +${k}`);
      assert.equal(fromGas.body, fromJs.body, `body day +${k}`);
      if (/قائمة الشراء/.test(fromJs.body + fromJs.title)) withShopping++;
    }
  }
  assert.ok(nonNull >= 4, `only ${nonNull} digests compared`);
  assert.ok(withShopping >= 5, "shopping reminders were compared too");
});

test("dailyReminders sends one email (and ntfy when configured), nothing on quiet days", async () => {
  const { gas, api } = server();
  const { s, a } = seeded();
  for (const f of ops.listFeasts(s, a.id)) ops.deleteFeast(s, f.id);
  const day = new Date(2026, 5, 8);
  ops.saveFeast(s, { saintId: a.id, calendar: "gregorian", month: day.getMonth() + 1, day: day.getDate(), label: "" });
  await runSync(s, api());
  const rd = rdFromYMD(2026, 6, 1); // feast is 7 days away
  gas.ctx.todayRd_ = () => rd;
  gas.ctx.dailyReminders();
  assert.equal(gas.mails.length, 1);
  assert.equal(gas.mails[0].to, "owner@example.com");
  assert.match(gas.mails[0].subject, /بعد 7 أيام/);
  assert.equal(gas.fetches.length, 0);
  gas.ctx.NTFY_TOPIC = "my-topic";
  gas.ctx.REMINDER_EMAILS = "a@x.com, b@x.com";
  gas.ctx.dailyReminders();
  assert.equal(gas.mails[1].to, "a@x.com,b@x.com");
  assert.equal(gas.fetches.length, 1);
  assert.equal(gas.fetches[0].url, "https://ntfy.sh/my-topic");
  assert.match(gas.fetches[0].headers.Title, /^=\?UTF-8\?B\?/);
  gas.ctx.todayRd_ = () => rdFromYMD(2026, 6, 3); // 5 days before: not a lead day
  gas.ctx.dailyReminders();
  assert.equal(gas.mails.length, 2);
});

test("previewReminders logs without sending; sendTestReminder sends", () => {
  const { gas } = server();
  gas.ctx.previewReminders();
  assert.equal(gas.mails.length, 0);
  gas.ctx.sendTestReminder();
  assert.equal(gas.mails.length, 1);
});

test("an empty store pushes nothing and Store import still works", async () => {
  const { api } = server();
  const r = await runSync(new Store(), api());
  assert.deepEqual(r, { pulled: 0, updated: 0, added: 0 });
});
