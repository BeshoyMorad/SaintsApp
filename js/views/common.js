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
