import { normalizeArabic } from "../arabic.js";
// Shared view helpers.
import { h } from "../ui.js";
import { WEEKDAYS, formatCoptic, formatGregorian } from "../coptic.js";
import { relativeDays, daysBetween, startOfDay } from "../dates.js";
import { COLOR_AR } from "../ops.js";

export const go = (hash) => {
  location.hash = hash;
};

/** Page header with a back button. */
export function pageHead(title, back = "#/", ...actions) {
  return h("header.page-head", back && h("button.back", { "aria-label": "رجوع", onclick: () => (history.length > 1 && back === "history" ? history.back() : go(back === "history" ? "#/" : back)) }, "›"), h("h1", title), ...actions);
}

/** "الخميس 12 سبتمبر · 1 توت" */
export function dateLabel(date, coptic) {
  return `${WEEKDAYS[date.getDay()]} ${formatGregorian(date)}${coptic ? ` · ${formatCoptic(coptic)}` : ""}`;
}

/** One feast occurrence as a tappable row. */
export function feastRow(o, queue) {
  const days = daysBetween(startOfDay(new Date()), o.date);
  const q = queue.get(o.feast.saint_id) ?? 0;
  return h(
    "a.row-item",
    { href: `#/saint/${o.feast.saint_id}` },
    h("div.num.gold", o.date.getDate()),
    h("div.grow", h("div.t", o.feast.saint_name + (o.feast.label ? ` · ${o.feast.label}` : "")), h("div.s", `${dateLabel(o.date, o.coptic)} · ${relativeDays(days)}`)),
    q > 0 ? h("span.badge", `${q} حجز`) : h("span.badge.gray", "بدون حجوزات"),
    h("span.chev", "‹"),
  );
}

export const colorDot = (c) => h("span.swatch." + c);
export const colorName = (c) => COLOR_AR[c];

/** Stepper with − and + around a number. */
export function stepper(value, { onChange, min = 0, max = 999 }) {
  const out = h("output", String(value));
  return h("div.stepper", h("button", { type: "button", "aria-label": "زيادة", onclick: () => value < max && onChange(value + 1) }, "+"), out, h("button", { type: "button", "aria-label": "نقصان", onclick: () => value > min && onChange(value - 1) }, "−"));
}

/** Segmented control. */
export function seg(options, current, onPick) {
  return h("div.seg", options.map(([val, label]) => h("button" + (val === current ? ".on" : ""), { type: "button", onclick: () => onPick(val) }, label)));
}

export const money = (n) => `${n.toLocaleString("en-US")} ج`;
export const empty = (msg) => h("div.empty", msg);

/** "اليوم" / "من 12 يوم" for a YYYY-MM-DD date (local days). */
export function daysSinceLabel(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  if (!y) return "—";
  const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(y, m - 1, d).getTime()) / 864e5);
  if (n <= 0) return "النهارده";
  if (n === 1) return "من يوم";
  if (n < 31) return `من ${n} يوم`;
  if (n < 365) return `من ${Math.round(n / 30)} شهر`;
  return `من ${(n / 365).toFixed(1).replace(".0", "")} سنة`;
}

/**
 * Person chooser for small screens: a search box and a scrollable list of names (tap to choose), plus
 * "add new" when the typed name is not in the list. onPick(person | {name}) gets an existing person or {name} for a new one.
 */
export function personPicker(people, { onPick, selectedId = null, exclude = [] }) {
  const q = h("input.search", { type: "search", placeholder: "ابحث بالاسم أو التليفون", autocomplete: "off" });
  const list = h("div.picker-list", { role: "listbox" });
  const draw = () => {
    const t = normalizeArabic(q.value.trim());
    const rows = people.filter((p) => !exclude.includes(p.id) && (!t || normalizeArabic(p.name).includes(t) || (p.phone ?? "").includes(q.value.trim())));
    const exact = people.some((p) => normalizeArabic(p.name) === t);
    list.replaceChildren(
      ...(q.value.trim() && !exact ? [h("button.row-item.new", { type: "button", onclick: () => onPick({ name: q.value.trim() }) }, h("div.num.gold", "+"), h("div.grow", h("div.t", `إضافة «${q.value.trim()}» كشخص جديد`)))] : []),
      ...rows.map((p) => h("button.row-item" + (p.id === selectedId ? ".sel" : ""), { type: "button", role: "option", onclick: () => onPick(p) }, h("div.num", p.name.trim().charAt(0)), h("div.grow", h("div.t", p.name), p.phone ? h("div.s", { dir: "ltr", style: { textAlign: "start" } }, p.phone) : null), p.id === selectedId ? h("span", "✓") : null)),
      ...(rows.length || q.value.trim() ? [] : [h("div.empty", "مفيش أشخاص لسه. اكتب اسم لإضافته.")]),
    );
  };
  q.addEventListener("input", draw);
  draw();
  return h("div.picker", q, list);
}
