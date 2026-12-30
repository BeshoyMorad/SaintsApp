import test from "node:test";
import assert from "node:assert/strict";
import { seeded, freshStore } from "./helpers.js";
import * as ops from "../docs/js/ops.js";

test("queue order and counts", () => {
  const { s, a, p1, p2 } = seeded();
  const q = ops.listQueue(s, a.id);
  assert.deepEqual(q.map((r) => r.person_name), ["بيتر", "مريم", "يوسف"]);
  assert.equal(ops.queueCounts(s).get(a.id), 4);
  ops.addReservation(s, a.id, p2.id, 2); // merges into the waiting reservation
  assert.equal(ops.listQueue(s, a.id).find((r) => r.person_id === p2.id).qty, 3);
  assert.equal(ops.listQueue(s, a.id).length, 3);
  ops.cancelReservation(s, ops.listQueue(s, a.id)[0].id);
  assert.equal(ops.listQueue(s, a.id).length, 2);
  void p1;
});

test("external stock: purchase, use, never below 0, log, alerts", () => {
  const { s, a } = seeded();
  assert.equal(ops.listShopping(s).length, 0, "fresh data is not flooded with alerts");
  ops.adjustExternal(s, a.id, "burgundy", 5, "purchase");
  assert.equal(ops.getSaint(s, a.id).ext_burgundy, 5);
  assert.equal(ops.listShopping(s).length, 0);
  ops.adjustExternal(s, a.id, "burgundy", -4, "use"); // 1 left <= default threshold 2
  assert.equal(ops.listShopping(s).length, 1);
  assert.equal(ops.getSaint(s, a.id).needs_purchase, 1);
  ops.adjustExternal(s, a.id, "burgundy", 10, "purchase"); // restocked: auto row resolves itself
  assert.equal(ops.listShopping(s).length, 0);
  assert.equal(ops.getSaint(s, a.id).needs_purchase, 0);
  ops.adjustExternal(s, a.id, "white", -3, "use"); // nothing to remove
  assert.equal(ops.getSaint(s, a.id).ext_white, 0);
  assert.equal(ops.listLog(s).length, 3);
});

test("internal stock is global with thresholds", () => {
  const { s } = seeded();
  ops.adjustInternal(s, "burgundy", 10, "purchase");
  ops.adjustInternal(s, "burgundy", -6, "use"); // 4 <= 5
  assert.deepEqual(ops.listShopping(s).map((q) => q.kind), ["internal_burgundy"]);
  assert.equal(ops.getSettings(s).internal_burgundy, 4);
});

test("manual shopping toggle and resolve", () => {
  const { s, a } = seeded();
  ops.setSaintInShopping(s, a.id, true);
  assert.equal(ops.listShopping(s).length, 1);
  assert.equal(ops.getSaint(s, a.id).needs_purchase, 1);
  ops.resolveShopping(s, ops.listShopping(s)[0].id);
  assert.equal(ops.listShopping(s).length, 0);
  assert.equal(ops.getSaint(s, a.id).needs_purchase, 0);
});

test("distribution: one suit at a time, fewest received first; qty, status, stock deduction", () => {
  const { s, a, p1, p2, p3 } = seeded();
  ops.adjustExternal(s, a.id, "burgundy", 3, "purchase");
  ops.adjustInternal(s, "burgundy", 20, "purchase");
  const give = (opts = {}) => {
    const next = ops.listQueueByTurn(s, a.id)[0];
    ops.confirmDistribution(s, { saintId: a.id, picks: [{ reservationId: next.id, personId: next.person_id, color: "burgundy" }], deductExternal: true, deductInternal: true, ...opts });
    return next.person_id;
  };
  assert.deepEqual(ops.listQueueByTurn(s, a.id).map((r) => r.person_id), [p1.id, p2.id, p3.id]); // nobody received yet: earliest reservation first
  assert.equal(give(), p1.id);
  assert.deepEqual(ops.listQueue(s, a.id).map((r) => [r.person_id, r.qty]), [[p1.id, 1], [p2.id, 1], [p3.id, 1]]);
  assert.equal(ops.getSaint(s, a.id).ext_burgundy, 2);
  assert.equal(ops.getSettings(s).internal_burgundy, 19);
  assert.equal(ops.listEvents(s)[0].n, 1);
  // p1 has just received one, so the ones with none go first
  assert.deepEqual(ops.listQueueByTurn(s, a.id).map((r) => r.person_id), [p2.id, p3.id, p1.id]);
  assert.equal(give(), p2.id);
  assert.equal(give(), p3.id);
  assert.equal(ops.getSaint(s, a.id).ext_burgundy, 0);
  assert.equal(ops.listShopping(s).some((q) => q.kind === "saint_external"), true); // ext stock hit 0
  // the last waiting suit is p1's second one
  const left = ops.listQueueByTurn(s, a.id);
  assert.deepEqual(left.map((r) => [r.person_id, r.qty]), [[p1.id, 1]]);
  assert.ok(left[0].lastDate);
  assert.equal(give({ deductExternal: false, deductInternal: false }), p1.id);
  assert.equal(ops.listQueue(s, a.id).length, 0);
  assert.equal(s.get("reservations", left[0].id).status, "fulfilled");
  assert.equal(ops.receivedByPerson(s).get(p1.id), 2);
});

test("distribution: fewest received first, not by date", () => {
  const { s, a, p1, p2, p3 } = seeded();
  const ev = (person, date) => {
    const e = s.insert("events", { saint_id: a.id, date, deduct_stock: 0 });
    s.insert("allocations", { event_id: e.id, reservation_id: "x", person_id: person.id, saint_id: a.id, color: "white", qty: 1 });
  };
  ev(p1, "2026-01-01"); // p1 received twice (long ago), p2 once (recently), p3 never
  ev(p1, "2026-01-02");
  ev(p2, "2026-06-01");
  assert.deepEqual(ops.listQueueByTurn(s, a.id).map((r) => r.person_id), [p3.id, p2.id, p1.id]);
});

test("reservations can be edited: quantity and person (merging into an existing waiting reservation)", () => {
  const { s, a, p1, p2 } = seeded();
  const r1 = ops.listQueue(s, a.id).find((r) => r.person_id === p1.id);
  ops.setReservationQty(s, r1.id, 5);
  assert.equal(ops.listQueue(s, a.id).find((r) => r.id === r1.id).qty, 5);
  ops.setReservationQty(s, r1.id, 0);
  assert.equal(s.get("reservations", r1.id).qty, 1); // never below 1 (use cancel instead)
  ops.setReservationQty(s, r1.id, 5);
  const p4 = ops.createPerson(s, { name: "جديد" });
  ops.changeReservationPerson(s, r1.id, p4.id);
  assert.equal(ops.listQueue(s, a.id).find((r) => r.id === r1.id).person_name, "جديد");
  ops.changeReservationPerson(s, r1.id, p2.id); // p2 already waits: suits are merged, this one is cancelled
  const q = ops.listQueue(s, a.id);
  assert.equal(q.find((r) => r.person_id === p2.id).qty, 6);
  assert.equal(q.some((r) => r.id === r1.id), false);
});

test("payments: due, partial, paid, remove", () => {
  const { s, a, p1 } = seeded();
  const r = ops.listQueue(s, a.id)[0]; // p1, qty 2 -> 500
  let pr = ops.listPersonReservations(s, p1.id)[0];
  assert.equal(pr.due, 500);
  const pay = ops.addPayment(s, { reservationId: r.id, personId: p1.id, amount: 200 });
  pr = ops.listPersonReservations(s, p1.id)[0];
  assert.deepEqual([pr.paid, pr.remaining], [200, 300]);
  // taking a suit lowers qty but the amount due stays 500
  ops.confirmDistribution(s, { saintId: a.id, picks: [{ reservationId: r.id, personId: p1.id, color: "burgundy" }], deductExternal: false, deductInternal: false });
  pr = ops.listPersonReservations(s, p1.id)[0];
  assert.equal(pr.due, 500);
  ops.deletePayment(s, pay.id);
  assert.equal(ops.listPersonReservations(s, p1.id)[0].paid, 0);
  assert.equal(ops.personTotals(s).get(p1.id).remaining, 500);
  ops.setSetting(s, "suit_price", 300);
  assert.equal(ops.listPersonReservations(s, p1.id)[0].due, 600);
});

test("delete saint and person cascade", () => {
  const { s, a, p1 } = seeded();
  ops.deletePerson(s, p1.id);
  assert.equal(ops.listQueue(s, a.id).length, 2);
  ops.deleteSaint(s, a.id);
  assert.equal(ops.getSaint(s, a.id), null);
  assert.equal(ops.listFeasts(s, a.id).length, 0);
  assert.equal(ops.queueCounts(s).get(a.id) ?? 0, 0);
});

test("change events and batch emit once", () => {
  const s = freshStore();
  let n = 0;
  s.subscribe(() => n++);
  s.batch(() => {
    ops.createSaint(s, { name: "x" });
    ops.createSaint(s, { name: "y" });
  });
  assert.equal(n, 1);
});

test("persistence roundtrip", async () => {
  const mem = new Map();
  const persist = { get: async (k) => mem.get(k), set: async (k, v) => mem.set(k, structuredClone(v)) };
  const { Store } = await import("../docs/js/store.js");
  const s1 = new Store(persist);
  ops.createSaint(s1, { name: "حفظ" });
  await s1.flush();
  const s2 = new Store(persist);
  await s2.load();
  assert.equal(ops.listSaints(s2)[0].name, "حفظ");
});
