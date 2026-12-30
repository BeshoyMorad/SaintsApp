import test from "node:test";
import assert from "node:assert/strict";
import { seeded } from "./helpers.js";
import * as ops from "../docs/js/ops.js";
import { reminderInput, planAgenda, todayDigest, buildIcs, alarmTrigger, parseLeadDays, upcomingReminders } from "../docs/js/reminders.js";
import { copticToGregorian } from "../docs/js/coptic.js";

/** Store where saint a has a feast exactly `days` after `now`. */
function withFeastIn(days, now) {
  const x = seeded();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  for (const f of ops.listFeasts(x.s, x.a.id)) ops.deleteFeast(x.s, f.id);
  ops.saveFeast(x.s, { saintId: x.a.id, calendar: "gregorian", month: d.getMonth() + 1, day: d.getDate(), label: "تذكار" });
  return x;
}

test("parseLeadDays", () => assert.deepEqual(parseLeadDays("1, 7,x,7,99,0"), [7, 1, 0]));

test("agenda: one notification per lead time, at the chosen hour, with queue count", () => {
  const now = new Date(2026, 5, 1, 8, 0);
  const { s } = withFeastIn(10, now);
  const plan = planAgenda(reminderInput(s, now), 30);
  const feast = plan.filter((p) => p.id.startsWith("feast"));
  assert.deepEqual(feast.map((p) => p.title), ["بعد 7 أيام: عيد", "غدًا عيد"]);
  assert.equal(feast[0].at.getHours(), 9);
  assert.match(feast[0].body, /الحجوزات: 4/);
});

test("agenda skips past times", () => {
  const now = new Date(2026, 5, 1, 8, 0);
  const { s } = withFeastIn(4, now); // 7-day reminder already passed
  const feast = planAgenda(reminderInput(s, now), 30).filter((p) => p.id.startsWith("feast"));
  assert.deepEqual(feast.map((p) => p.title), ["غدًا عيد"]);
});

test("daily digest: feast on a lead day, nothing otherwise", () => {
  const now = new Date(2026, 5, 1, 8, 0);
  const x = withFeastIn(7, now);
  const d = todayDigest(reminderInput(x.s, now));
  assert.equal(d.title, "بعد 7 أيام: عيد");
  const y = withFeastIn(5, now); // 5 is not a lead day
  assert.equal(todayDigest(reminderInput(y.s, now)), null);
});

test("digest includes the shopping list on every third day", () => {
  const { s, a } = seeded();
  ops.setSaintInShopping(s, a.id, true);
  let found = 0;
  for (let i = 0; i < 3; i++) {
    const d = todayDigest(reminderInput(s, new Date(2026, 5, 1 + i, 8)));
    if (d && /قائمة الشراء/.test(d.title + d.body)) found++;
  }
  assert.equal(found, 1);
});

test("upcomingReminders lists feasts inside the largest lead time", () => {
  const now = new Date(2026, 5, 1, 8, 0);
  const { s, a } = withFeastIn(3, now);
  const u = upcomingReminders(reminderInput(s, now));
  assert.deepEqual(u.map((x) => [x.saintId, x.days, x.waiting]), [[a.id, 3, 4]]);
});

test("ics: valid structure, alarms, folding with Arabic text", () => {
  const now = new Date(2026, 5, 1, 8, 0);
  const { s } = withFeastIn(10, now);
  const ics = buildIcs(reminderInput(s, now), 1);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, (ics.match(/END:VEVENT/g) ?? []).length);
  assert.equal((ics.match(/BEGIN:VALARM/g) ?? []).length, 2 * (ics.match(/BEGIN:VEVENT/g) ?? []).length);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, "line too long: " + line);
  // unfolded text still contains the Arabic summary
  assert.match(ics.replace(/\r\n /g, ""), /SUMMARY:عيد مارجرجس/);
});

test("alarm triggers", () => {
  assert.equal(alarmTrigger(0, 9, 0), "PT540M");
  assert.equal(alarmTrigger(1, 9, 0), "-PT900M"); // 15h before midnight = 09:00 the day before
  assert.equal(alarmTrigger(7, 9, 30), `-PT${7 * 1440 - 570}M`);
});

test("coptic feast with leap handling still resolves a date", () => {
  assert.ok(copticToGregorian(1742, 1, 1) instanceof Date);
});
