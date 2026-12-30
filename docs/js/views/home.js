import { h } from "../ui.js";
import { addDays, endOfMonth, endOfWeek, occurrencesBetween, startOfDay } from "../dates.js";
import { formatCoptic, formatGregorian, gregorianToCoptic, WEEKDAYS } from "../coptic.js";
import { listFeastsWithSaint, listShopping, queueCounts, personTotals } from "../ops.js";
import { reminderInput, upcomingReminders } from "../reminders.js";
import { sync } from "../runtime.js";
import { feastRow, empty, money } from "./common.js";
import { relativeDays } from "../dates.js";

const syncText = () => (sync.state === "syncing" ? "جاري المزامنة…" : sync.state === "error" ? "فشلت المزامنة" : sync.configured ? (sync.lastSync ? "متزامن" : "لم تتم المزامنة بعد") : "غير متصل بالشيت");

export default function home({ store }) {
  const now = new Date();
  const today = startOfDay(now);
  const feasts = listFeastsWithSaint(store);
  const queue = queueCounts(store);
  const weekEnd = endOfWeek(now);
  const week = occurrencesBetween(feasts, today, weekEnd);
  const monthEnd = endOfMonth(now);
  const rest = weekEnd < monthEnd ? occurrencesBetween(feasts, addDays(weekEnd, 1), monthEnd) : [];
  const shopping = listShopping(store);
  const totalWaiting = [...queue.values()].reduce((a, b) => a + b, 0);
  const owed = [...personTotals(store).values()].reduce((a, t) => a + t.remaining, 0);
  const soon = upcomingReminders(reminderInput(store, now));
  const saintsCount = store.live("saints").length;

  return h(
    "div",
    h("section.hero", h("h1", "تطييب أجساد القديسين"), h("div.sub", `${WEEKDAYS[now.getDay()]} ${formatGregorian(now)} · ${formatCoptic(gregorianToCoptic(now))}`), h("div.row", { style: { marginTop: "10px" } }, h("a.sync-pill", { href: "#/settings", style: { color: "#fff", textDecoration: "none" } }, `● ${syncText()}`))),
    h(
      "div.stats",
      h("a.stat", { href: "#/plan" }, h("b", week.length), h("span", "أعياد هذا الأسبوع")),
      h("a.stat", { href: "#/saints" }, h("b", totalWaiting), h("span", "كسوة محجوزة")),
      h("a.stat", { href: "#/stock" }, h("b", shopping.length), h("span", "في قائمة الشراء")),
      h("a.stat", { href: "#/people" }, h("b", money(owed)), h("span", "مستحق من المدفوعات")),
    ),
    saintsCount === 0 &&
      h("div.card.alert", h("h2", "ابدأ من هنا"), h("p", sync.configured ? "جاري تحميل البيانات من الشيت…" : "التطبيق فاضي. اربطه بالشيت من الإعدادات فتظهر بيانات القديسين والحجوزات."), h("div.row.end", h("a.btn", { href: "#/settings" }, "ربط الشيت"))),
    soon.length > 0 &&
      h("div.card.alert", h("h2", "🔔 تذكيرات قريبة"), h("div.list", soon.map((r) => h("a.row-item", { href: `#/saint/${r.saintId}` }, h("div.grow", h("div.t", `${relativeDays(r.days)}: عيد ${r.name}`), h("div.s", `${r.coptic}${r.waiting ? ` · ${r.waiting} حجز` : ""}`)), h("span.chev", "‹"))))),
    shopping.length > 0 &&
      h("a.card.danger", { href: "#/stock", style: { display: "block", textDecoration: "none", color: "inherit" } }, h("h2", "🛒 محتاج شراء"), h("div.s", shopping.slice(0, 4).map((q) => (q.kind === "saint_external" ? `${q.saint_name} (خارجي)` : `داخلي ${q.kind.endsWith("burgundy") ? "نبيتي" : "أبيض"}`)).join("، ") + (shopping.length > 4 ? ` و${shopping.length - 4} آخرين` : ""))),
    h("div.section-title", h("span", "أعياد هذا الأسبوع")),
    h("div.card", week.length ? h("div.list", week.map((o) => feastRow(o, queue))) : empty("مفيش أعياد لباقي الأسبوع")),
    h("div.section-title", h("span", "باقي الشهر")),
    h("div.card", rest.length ? h("div.list", rest.map((o) => feastRow(o, queue))) : empty("مفيش أعياد لباقي الشهر")),
  );
}
