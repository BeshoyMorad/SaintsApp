// Coptic calendar utilities (no dependencies). Algorithm: Calendrical Calculations (RD day numbers).

export const COPTIC_MONTHS = ["توت", "بابه", "هاتور", "كيهك", "طوبة", "أمشير", "برمهات", "برمودة", "بشنس", "بؤونة", "أبيب", "مسرى", "النسيء"];
export const GREGORIAN_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
/** Weekday names, Sunday first (matches Date.getDay()). */
export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const COPTIC_EPOCH_RD = 103605; // 1 Thout 1 AM
const UNIX_EPOCH_RD = 719163; // RD of 1970-01-01

/** RD number (days since 0001-01-01) of a calendar day, ignoring time and timezone. */
export function rdFromYMD(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000) + UNIX_EPOCH_RD;
}

function copticToRd(y, m, d) {
  return COPTIC_EPOCH_RD - 1 + 365 * (y - 1) + Math.floor(y / 4) + 30 * (m - 1) + d;
}

/** RD number -> {year, month, day} in the Coptic calendar. */
export function rdToCoptic(rd) {
  const year = Math.floor((4 * (rd - COPTIC_EPOCH_RD) + 1463) / 1461);
  const month = Math.floor((rd - copticToRd(year, 1, 1)) / 30) + 1;
  const day = rd + 1 - copticToRd(year, month, 1);
  return { year, month, day };
}

/** Coptic date of the LOCAL calendar day of `date`. */
export function gregorianToCoptic(date) {
  return rdToCoptic(rdFromYMD(date.getFullYear(), date.getMonth() + 1, date.getDate()));
}

/** Local Date (midnight) of a Coptic date. */
export function copticToGregorian(year, month, day) {
  const u = new Date((copticToRd(year, month, day) - UNIX_EPOCH_RD) * 86400000);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
}

/** Largest valid day of a Coptic month (month 13 has 5 days, 6 in a leap year). */
export function maxCopticDay(month, leap = true) {
  return month === 13 ? (leap ? 6 : 5) : 30;
}

/** "7 بابه" */
export const formatCoptic = (c) => `${c.day} ${COPTIC_MONTHS[c.month - 1]}`;
/** "7 يناير" */
export const formatGregorian = (d) => `${d.getDate()} ${GREGORIAN_MONTHS[d.getMonth()]}`;
