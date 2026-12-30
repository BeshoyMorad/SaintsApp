// Feast lookup over a date range, plus small date helpers (week = Sunday..Saturday).
import { gregorianToCoptic, rdFromYMD } from "./coptic.js";

export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfWeek = (d) => addDays(startOfDay(d), -d.getDay());
export const endOfWeek = (d) => addDays(startOfWeek(d), 6);
export const endOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
/** Whole calendar days from a to b (negative if b is earlier); immune to DST shifts. */
export const daysBetween = (a, b) =>
  rdFromYMD(b.getFullYear(), b.getMonth() + 1, b.getDate()) - rdFromYMD(a.getFullYear(), a.getMonth() + 1, a.getDate());
const pad = (n) => String(n).padStart(2, "0");
/** Local date as YYYY-MM-DD. */
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Index feasts by calendar+month+day: key "c-<m>-<d>" (Coptic) or "g-<m>-<d>" (Gregorian). */
function buildIndex(feasts) {
  const m = new Map();
  for (const f of feasts) {
    const key = `${f.calendar === "coptic" ? "c" : "g"}-${f.month}-${f.day}`;
    if (m.has(key)) m.get(key).push(f);
    else m.set(key, [f]);
  }
  return m;
}

function feastsOn(index, d) {
  const c = gregorianToCoptic(d);
  return { coptic: c, list: [...(index.get(`c-${c.month}-${c.day}`) ?? []), ...(index.get(`g-${d.getMonth() + 1}-${d.getDate()}`) ?? [])] };
}

/**
 * All feast occurrences with start <= day <= end, in date order.
 * @param feasts rows with {saint_id, saint_name, calendar, month, day, label}
 * @returns [{date, coptic, feast}]
 */
export function occurrencesBetween(feasts, start, end) {
  const index = buildIndex(feasts);
  const out = [];
  for (let d = startOfDay(start); d <= end; d = addDays(d, 1)) {
    const { coptic, list } = feastsOn(index, d);
    for (const feast of list) out.push({ date: d, coptic, feast });
  }
  return out;
}

/** Per saint, its nearest upcoming feast (today included) within `horizon` days: Map(saintId -> {days, date, label}). */
export function nextFeastBySaint(feasts, from, horizon = 366) {
  const index = buildIndex(feasts);
  const out = new Map();
  const start = startOfDay(from);
  for (let i = 0; i <= horizon; i++) {
    const d = addDays(start, i);
    for (const f of feastsOn(index, d).list) if (!out.has(f.saint_id)) out.set(f.saint_id, { days: i, date: d, label: f.label });
  }
  return out;
}

/** Arabic wording of a day offset: "اليوم", "غدًا", "بعد 3 أيام"... */
export function relativeDays(days) {
  if (days === 0) return "اليوم";
  if (days === 1) return "غدًا";
  if (days === -1) return "أمس";
  if (days > 0) return days === 2 ? "بعد يومين" : days <= 10 ? `بعد ${days} أيام` : `بعد ${days} يومًا`;
  const n = -days;
  return n === 2 ? "من يومين" : n <= 10 ? `من ${n} أيام` : `من ${n} يومًا`;
}
