/** Normalise Arabic text for forgiving search (hamza forms, ya, ta marbuta, diacritics). */
export function normalizeArabic(s) {
  return String(s)
    .replace(/[\u064B-\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
