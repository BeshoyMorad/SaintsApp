import test from "node:test";
import assert from "node:assert/strict";
import { seeded, freshStore, FakeSheets } from "./helpers.js";
import * as ops from "../docs/js/ops.js";
import { runSync, pullOnly } from "../docs/js/sync.js";
import { Store } from "../docs/js/store.js";

test("first sync pushes everything and clears dirty; second sync is quiet", async () => {
  const { s } = seeded();
  const sheet = new FakeSheets();
  const r = await runSync(s, sheet);
  assert.ok(r.added > 0);
  assert.equal(s.countDirty(), 0);
  assert.equal(sheet.objects("saints").length, 3);
  assert.equal(sheet.objects("reservations").length, 3);
  sheet.calls.length = 0;
  const r2 = await runSync(s, sheet, { ensureTabs: false });
  assert.deepEqual(r2, { pulled: 0, updated: 0, added: 0 });
  assert.deepEqual(sheet.calls, ["readAll"]);
});

test("a second device pulls everything and edits flow both ways", async () => {
  const { s, a } = seeded();
  const sheet = new FakeSheets();
  await runSync(s, sheet);
  const s2 = freshStore();
  const r = await runSync(s2, sheet);
  assert.ok(r.pulled > 0);
  assert.equal(s2.countDirty(), 0);
  assert.equal(ops.listQueue(s2, a.id).length, 3);
  // device 2 edits, device 1 receives
  ops.adjustExternal(s2, a.id, "white", 4, "purchase");
  await runSync(s2, sheet);
  await runSync(s, sheet);
  assert.equal(ops.getSaint(s, a.id).ext_white, 4);
  assert.equal(ops.listLog(s).length, 1);
});

test("last writer wins; the newer local edit is pushed", async () => {
  const { s, a } = seeded();
  const sheet = new FakeSheets();
  await runSync(s, sheet);
  const s2 = freshStore();
  await runSync(s2, sheet);
  ops.updateSaint(s, a.id, { name: "اسم قديم", notes: "" });
  await runSync(s, sheet);
  ops.updateSaint(s2, a.id, { name: "اسم أحدث", notes: "" }); // later clock tick => newer
  await runSync(s2, sheet);
  await runSync(s, sheet);
  assert.equal(ops.getSaint(s, a.id).name, "اسم أحدث");
  assert.equal(sheet.objects("saints").find((x) => x.id === a.id).name, "اسم أحدث");
});

test("soft deletes propagate", async () => {
  const { s, p1 } = seeded();
  const sheet = new FakeSheets();
  await runSync(s, sheet);
  const s2 = freshStore();
  await runSync(s2, sheet);
  ops.deletePerson(s, p1.id);
  await runSync(s, sheet);
  await runSync(s2, sheet);
  assert.equal(ops.listPeople(s2).some((p) => p.id === p1.id), false);
});

test("hand edits in the sheet are accepted and blank-id rows completed", async () => {
  const { s, a } = seeded();
  const sheet = new FakeSheets();
  await runSync(s, sheet);
  const header = sheet.tabs.get("saints")[0];
  // edit a cell without touching updated_at
  const row = sheet.tabs.get("saints").find((r) => r[0] === a.id);
  row[header.indexOf("name")] = "اسم بخط اليد";
  // a brand new row typed by hand: only the name filled in
  const typed = header.map(() => "");
  typed[header.indexOf("name")] = "قديس جديد";
  typed[header.indexOf("no")] = 9;
  sheet.tabs.get("saints").push(typed);
  const r = await runSync(s, sheet);
  assert.equal(ops.getSaint(s, a.id).name, "اسم بخط اليد");
  assert.ok(ops.listSaints(s).some((x) => x.name === "قديس جديد"));
  assert.ok(r.pulled >= 2);
  const filled = sheet.objects("saints").find((x) => x.name === "قديس جديد");
  assert.ok(filled.id && filled.updated_at, "id and updated_at were written back");
  assert.equal(s.countDirty(), 0);
});

test("fresh install joining an existing sheet does not re-push identical rows", async () => {
  const { s } = seeded();
  const sheet = new FakeSheets();
  await runSync(s, sheet);
  const s2 = new Store();
  s2.now = s.now;
  for (const name of Object.keys(s.t)) for (const [k, v] of s.t[name]) s2.t[name].set(k, { ...v, dirty: 1 }); // same content, all dirty
  const r = await runSync(s2, sheet);
  assert.equal(r.updated + r.added, 0);
  assert.equal(s2.countDirty(), 0);
});

test("edit made while syncing stays dirty", async () => {
  const { s, a } = seeded();
  const sheet = new FakeSheets();
  const orig = sheet.updateRows.bind(sheet);
  await runSync(s, sheet);
  ops.updateSaint(s, a.id, { name: "نسخة 1", notes: "" });
  sheet.updateRows = async (u) => {
    await orig(u);
    ops.updateSaint(s, a.id, { name: "نسخة 2", notes: "" }); // user edits during the request
  };
  await runSync(s, sheet);
  assert.equal(s.get("saints", a.id).dirty, 1);
  sheet.updateRows = orig;
  await runSync(s, sheet);
  assert.equal(sheet.objects("saints").find((x) => x.id === a.id).name, "نسخة 2");
});

test("pullOnly loads a sheet read-only", async () => {
  const { s } = seeded();
  const sheet = new FakeSheets();
  await runSync(s, sheet);
  const ro = new Store();
  await pullOnly(ro, sheet);
  assert.equal(ops.listSaints(ro).length, 3);
  assert.equal(ro.countDirty(), 0);
});
