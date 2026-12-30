// Form validators: each returns an Arabic error message, or "" when the value is fine.
export const validateName = (s, what = "الاسم") => {
  const v = String(s ?? "").trim();
  return v ? (v.length > 80 ? `${what} طويل (أقصاه 80 حرفًا)` : "") : `اكتب ${what}`;
};
export const validatePhone = (s) => {
  const v = String(s ?? "").trim();
  return v === "" || /^[+0-9٠-٩ ]{6,20}$/.test(v) ? "" : "رقم التليفون غير صحيح";
};
export const validateQty = (n) => (Number.isInteger(n) && n >= 1 && n <= 99 ? "" : "العدد من 1 إلى 99");
export const validateAmount = (n) => (Number.isInteger(n) && n >= 1 && n <= 1000000 ? "" : "اكتب مبلغًا صحيحًا");
export const validatePrice = (n) => (Number.isInteger(n) && n >= 0 && n <= 100000 ? "" : "السعر غير صحيح");
/** Day/month of a feast; Coptic month 13 only has 5-6 days. */
export const validateFeastDay = (calendar, month, day) => {
  if (!Number.isInteger(month) || !Number.isInteger(day)) return "اكتب اليوم والشهر";
  if (calendar === "coptic") {
    if (month < 1 || month > 13) return "الشهر القبطي من 1 إلى 13";
    if (day < 1 || day > (month === 13 ? 6 : 30)) return month === 13 ? "النسيء من 1 إلى 6" : "اليوم من 1 إلى 30";
    return "";
  }
  if (month < 1 || month > 12) return "الشهر من 1 إلى 12";
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day < 1 || day > max ? `اليوم من 1 إلى ${max}` : "";
};
export const firstError = (...errs) => errs.find(Boolean) ?? "";
