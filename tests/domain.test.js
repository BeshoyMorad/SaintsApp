import test from "node:test";
import assert from "node:assert/strict";
import { gregorianToCoptic, copticToGregorian, formatCoptic } from "../docs/js/coptic.js";
import { occurrencesBetween, nextFeastBySaint, relativeDays } from "../docs/js/dates.js";
import { rankQueue } from "../docs/js/allocation.js";
import { suitsOrdered, amountDue, balance, paymentState } from "../docs/js/payments.js";
import { normalizeArabic } from "../docs/js/arabic.js";
import { validateFeastDay, validateName } from "../docs/js/validate.js";

test("coptic: known dates", () => {
  assert.deepEqual(gregorianToCoptic(new Date(2026, 8, 11)), { year: 1743, month: 1, day: 1 }); // Nayrouz 2026
  assert.deepEqual(gregorianToCoptic(new Date(2027, 0, 7)), { year: 1743, month: 4, day: 29 }); // Christmas eve
  assert.deepEqual(gregorianToCoptic(new Date(2027, 0, 8)), { year: 1743, month: 4, day: 29 + 1 });
});
test("coptic: roundtrip over 4 years", () => {
  for (let d = new Date(2024, 0, 1); d < new Date(2028, 0, 1); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const c = gregorianToCoptic(d);
    const back = copticToGregorian(c.year, c.month, c.day);
    assert.equal(back.getTime(), d.getTime());
  }
});
test("coptic: format", () => assert.equal(formatCoptic({ month: 2, day: 7 }), "7 بابه"));

test("feasts: coptic and gregorian feasts are found", () => {
  const feasts = [
    { id: "1", saint_id: "a", saint_name: "أ", calendar: "coptic", month: 1, day: 1, label: "" },
    { id: "2", saint_id: "b", saint_name: "ب", calendar: "gregorian", month: 9, day: 12, label: "x" },
  ];
  const occ = occurrencesBetween(feasts, new Date(2026, 8, 10), new Date(2026, 8, 13));
  assert.deepEqual(occ.map((o) => [o.date.getDate(), o.feast.id]), [[11, "1"], [12, "2"]]);
  const next = nextFeastBySaint(feasts, new Date(2026, 8, 1));
  assert.equal(next.get("a").days, 10);
});
test("relativeDays", () => {
  assert.equal(relativeDays(0), "اليوم");
  assert.equal(relativeDays(2), "بعد يومين");
  assert.equal(relativeDays(12), "بعد 12 يومًا");
});

const cand = (id, person, at) => ({ reservationId: id, personId: person, createdAt: at });
test("turn: never received first, then the one who received longest ago", () => {
  const last = new Map([["p1", "2026-11-20|a"], ["p2", "2026-01-05|a"]]);
  const out = rankQueue([cand("r1", "p1", "1"), cand("r2", "p2", "2"), cand("r3", "p3", "3")], last);
  assert.deepEqual(out.map((x) => x.personId), ["p3", "p2", "p1"]);
});
test("turn: ties go to the earliest reservation, then the given order", () => {
  const out = rankQueue([cand("r1", "p1", "2"), cand("r2", "p2", "1"), cand("r3", "p3", "1")], new Map());
  assert.deepEqual(out.map((x) => x.personId), ["p2", "p3", "p1"]);
});
test("turn: same day, the later recorded one waits longer", () => {
  const out = rankQueue([cand("r1", "p1", "1"), cand("r2", "p2", "2")], new Map([["p1", "2026-05-01|z"], ["p2", "2026-05-01|a"]]));
  assert.deepEqual(out.map((x) => x.personId), ["p2", "p1"]);
});

test("payments", () => {
  assert.equal(suitsOrdered({ qty: 1, taken: 1, status: "waiting" }), 2);
  assert.equal(suitsOrdered({ qty: 1, taken: 1, status: "cancelled" }), 1);
  assert.equal(amountDue(2, 250), 500);
  assert.deepEqual(balance(500, 200), { remaining: 300, overpaid: 0 });
  assert.equal(paymentState(500, 0), "unpaid");
  assert.equal(paymentState(500, 100), "partial");
  assert.equal(paymentState(500, 500), "paid");
});
test("arabic search normalisation", () => assert.equal(normalizeArabic("أنطونيوس"), normalizeArabic("انطونيوس")));
test("validators", () => {
  assert.ok(validateName("  "));
  assert.equal(validateName("بيتر"), "");
  assert.ok(validateFeastDay("coptic", 13, 7));
  assert.equal(validateFeastDay("coptic", 13, 6), "");
  assert.ok(validateFeastDay("gregorian", 2, 30));
});
