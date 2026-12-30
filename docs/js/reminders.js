// Reminders without native notifications. Three delivery routes share this logic:
//  1. in-app list + browser notifications while the app is open / periodic sync (agenda for the service worker),
//  2. an .ics calendar file with alarms (the phone's calendar app does the notifying, even offline),
//  3. a daily digest sent by the Apps Script trigger (email + optional ntfy): works with the app closed. Its port is
//     apps-script/Code.gs buildDigest_ (a test keeps both in agreement).
import { addDays, isoDay, occurrencesBetween, startOfDay, daysBetween } from "./dates.js";
import { COLOR_AR, getSettings, listFeastsWithSaint, listShopping, listSaints, queueCounts } from "./ops.js";
import { formatCoptic, rdFromYMD } from "./coptic.js";

/** "7,1" -> [7, 1] (unique, 0..60, largest first). */
export function parseLeadDays(s) {
  return [...new Set(String(s).split(",").map((x) => parseInt(x.trim(), 10)).filter((n) => !Number.isNaN(n) && n >= 0 && n <= 60))].sort((a, b) => b - a);
}

/** Splits "09:30" into {hour, minute}. */
export function parseTime(s) {
  const [h, m] = String(s).split(":").map((x) => parseInt(x, 10));
  return { hour: Number.isNaN(h) ? 9 : Math.min(23, Math.max(0, h)), minute: Number.isNaN(m) ? 0 : Math.min(59, Math.max(0, m)) };
}

/** Everything the reminder logic needs, read from a Store. */
export function reminderInput(store, now = new Date()) {
  const st = getSettings(store);
  const stock = new Map(listSaints(store).map((s) => [s.id, { burgundy: s.ext_burgundy, white: s.ext_white }]));
  return { now, feasts: listFeastsWithSaint(store), leadDays: parseLeadDays(st.feast_lead_days), ...parseTime(st.notify_time), queue: queueCounts(store), stock, shopping: listShopping(store) };
}

const leadTitle = (lead, n) => {
  const what = n > 1 ? "أعياد" : "عيد";
  return lead === 0 ? `اليوم ${what}` : lead === 1 ? `غدًا ${what}` : `بعد ${lead} ${lead <= 10 ? "أيام" : "يومًا"}: ${what}`;
};

function feastLines(list, input) {
  return list.map((o) => {
    const q = input.queue.get(o.feast.saint_id) ?? 0;
    const s = input.stock.get(o.feast.saint_id);
    return `${o.feast.saint_name}${o.feast.label ? ` (${o.feast.label})` : ""}\nالحجوزات: ${q}${s ? ` · الخارجي: ${s.burgundy} نبيتي، ${s.white} أبيض` : ""}`;
  });
}

const shoppingLabel = (q) => (q.kind === "saint_external" ? `${q.saint_name ?? "قديس"} (خارجي)` : `داخلي ${COLOR_AR[q.kind.replace("internal_", "")]}`);

/**
 * Notifications to deliver over the next `horizonDays`: one per feast day per lead time, at the chosen hour, plus a
 * shopping reminder every 3 days while the list is not empty. Past times are skipped, sorted by time.
 * @returns [{id, at: Date, title, body}]
 */
export function planAgenda(input, horizonDays = 75) {
  const today = startOfDay(input.now);
  const out = [];
  const occ = occurrencesBetween(input.feasts, today, addDays(today, horizonDays + Math.max(0, ...input.leadDays)));
  const byDay = new Map();
  for (const o of occ) {
    const k = isoDay(o.date);
    byDay.set(k, [...(byDay.get(k) ?? []), o]);
  }
  for (const [day, list] of byDay) {
    for (const lead of input.leadDays) {
      const at = addDays(list[0].date, -lead);
      at.setHours(input.hour, input.minute, 0, 0);
      if (at.getTime() <= input.now.getTime()) continue;
      out.push({ id: `feast-${day}-${lead}`, at, title: leadTitle(lead, list.length), body: feastLines(list, input).join("\n") });
    }
  }
  if (input.shopping.length > 0)
    for (let i = 1; i <= 4; i++) {
      const at = addDays(today, i * 3);
      at.setHours(input.hour, input.minute, 0, 0);
      if (at.getTime() <= input.now.getTime()) continue;
      out.push({ id: `shop-${isoDay(at)}`, at, title: "قائمة الشراء", body: `عندك ${input.shopping.length} عناصر محتاجة شراء: ${input.shopping.slice(0, 4).map(shoppingLabel).join("، ")}` });
    }
  return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

/**
 * What to tell the person TODAY (the in-app list and the daily ntfy digest):
 * feasts whose distance from today is one of the lead days, plus the shopping list every 3rd day.
 * @returns {title, body, items} or null when there is nothing to say
 */
export function todayDigest(input) {
  const today = startOfDay(input.now);
  const maxLead = Math.max(0, ...input.leadDays);
  const occ = occurrencesBetween(input.feasts, today, addDays(today, maxLead));
  const parts = [];
  const groups = new Map();
  for (const o of occ) {
    const days = daysBetween(today, o.date);
    if (!input.leadDays.includes(days)) continue;
    groups.set(days, [...(groups.get(days) ?? []), o]);
  }
  for (const [days, list] of [...groups].sort((a, b) => a[0] - b[0])) parts.push({ title: leadTitle(days, list.length), body: feastLines(list, input).join("\n") });
  const everyThird = rdFromYMD(today.getFullYear(), today.getMonth() + 1, today.getDate()) % 3 === 0;
  if (input.shopping.length > 0 && everyThird) parts.push({ title: "قائمة الشراء", body: input.shopping.map(shoppingLabel).join("، ") });
  if (!parts.length) return null;
  return { title: parts.length === 1 ? parts[0].title : "تذكيرات الكنيسة", body: parts.map((p) => (parts.length === 1 ? p.body : `${p.title}\n${p.body}`)).join("\n\n"), items: parts };
}

/** Reminders that apply right now, for the home screen: feasts within the largest lead time, and the shopping list. */
export function upcomingReminders(input) {
  const today = startOfDay(input.now);
  const maxLead = Math.max(0, ...input.leadDays);
  return occurrencesBetween(input.feasts, today, addDays(today, maxLead)).map((o) => ({
    days: daysBetween(today, o.date),
    saintId: o.feast.saint_id,
    name: o.feast.saint_name,
    label: o.feast.label,
    waiting: input.queue.get(o.feast.saint_id) ?? 0,
    coptic: formatCoptic(o.coptic),
  }));
}

// ------------------------------------------------------------------ calendar (.ics)
const icsEscape = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const compact = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

/** Folds a content line to 75 bytes per RFC 5545 without splitting a UTF-8 character. */
function fold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** iCalendar TRIGGER for "lead days before the feast at hour:minute" relative to the all-day event's midnight start. */
export function alarmTrigger(lead, hour, minute) {
  const minsAfterMidnight = hour * 60 + minute;
  if (lead === 0) return `PT${minsAfterMidnight}M`;
  const total = lead * 1440 - minsAfterMidnight; // minutes before midnight of the feast day
  if (total <= 0) return `PT0M`;
  return `-PT${total}M`;
}

/**
 * Builds an iCalendar file with every feast of the next `months` months as an all-day event with one alarm per lead time.
 * Import it once into the phone's calendar: it keeps reminding offline.
 */
export function buildIcs(input, months = 12) {
  const today = startOfDay(input.now);
  const end = addDays(today, Math.round(months * 30.5));
  const occ = occurrencesBetween(input.feasts, today, end);
  const stamp = input.now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SaintsApp//AR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:أعياد القديسين", "X-WR-TIMEZONE:Africa/Cairo"];
  for (const o of occ) {
    const q = input.queue.get(o.feast.saint_id) ?? 0;
    L.push("BEGIN:VEVENT", `UID:${o.feast.id}-${compact(o.date)}@saintsapp`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(o.date)}`, `DTEND;VALUE=DATE:${compact(addDays(o.date, 1))}`, `SUMMARY:${icsEscape(`عيد ${o.feast.saint_name}`)}`, `DESCRIPTION:${icsEscape(`${o.feast.label ? o.feast.label + "\n" : ""}${formatCoptic(o.coptic)} · الحجوزات وقت التصدير: ${q}`)}`, "TRANSP:TRANSPARENT");
    for (const lead of input.leadDays) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(`${leadTitle(lead, 1)} ${o.feast.saint_name}`)}`, `TRIGGER:${alarmTrigger(lead, input.hour, input.minute)}`, "END:VALARM");
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
