import { h } from "../ui.js";
import { addDays, occurrencesBetween, startOfDay } from "../dates.js";
import { listEvents, listFeastsWithSaint, listSaints, queueCounts } from "../ops.js";
import { nextFeastBySaint, relativeDays } from "../dates.js";
import { feastRow, empty, pageHead } from "./common.js";

export default function plan({ store }) {
  const feasts = listFeastsWithSaint(store);
  const queue = queueCounts(store);
  const today = startOfDay(new Date());
  const upcoming = occurrencesBetween(feasts, today, addDays(today, 30));
  const next = nextFeastBySaint(feasts, today);
  const withQueue = listSaints(store).filter((s) => (queue.get(s.id) ?? 0) > 0).sort((a, b) => (next.get(a.id)?.days ?? 999) - (next.get(b.id)?.days ?? 999));
  const events = listEvents(store, 8);

  return h(
    "div",
    pageHead("الخطة", null, h("a.btn.sm.ghost", { href: "#/people" }, "👥 الأشخاص")),
    h("div.section-title", h("span", "أعياد الـ 30 يوم الجاية")),
    h("div.card", upcoming.length ? h("div.list", upcoming.map((o) => feastRow(o, queue))) : empty("مفيش أعياد خلال 30 يوم")),
    h("div.section-title", h("span", "قديسون عليهم حجوزات (الأقرب عيدًا أولًا)")),
    h(
      "div.card",
      withQueue.length
        ? h("div.list", withQueue.map((s) => { const n = next.get(s.id); return h("a.row-item", { href: `#/distribute/${s.id}` }, h("div.num", s.no), h("div.grow", h("div.t", s.name), h("div.s", n ? `العيد ${relativeDays(n.days)}` : "بدون عيد قريب")), h("span.badge", `${queue.get(s.id)} حجز`), h("span.chev", "‹")); }))
        : empty("مفيش حجوزات"),
    ),
    h("div.section-title", h("span", "آخر التوزيعات")),
    h("div.card", events.length ? h("div.list", events.map((e) => h("div.row-item", { style: { cursor: "default" } }, h("div.grow", h("div.t", e.saint_name), h("div.s", e.date)), h("span.badge.gold", `${e.n} كسوة`)))) : empty("لسه مفيش توزيعات")),
  );
}
