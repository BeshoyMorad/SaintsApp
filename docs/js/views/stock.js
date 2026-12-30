import { h, formBox, toast } from "../ui.js";
import { COLOR_AR, adjustInternal, getSettings, listLog, listShopping, resolveShopping, setSetting, refreshAlerts } from "../ops.js";
import { validateQty } from "../validate.js";
import { colorDot, empty, pageHead, stepper } from "./common.js";

const REASON = { purchase: "شراء", use: "توزيع", adjust: "تعديل" };

export default function stock({ store }) {
  const st = getSettings(store);
  const shopping = listShopping(store);
  const log = listLog(store, 15);

  const row = (color) =>
    h("div.stock-row", colorDot(color), h("span.grow", COLOR_AR[color]), stepper(st[`internal_${color}`], { onChange: (n) => adjustInternal(store, color, n - st[`internal_${color}`], "adjust") }), h("button.btn.sm.ghost", { onclick: async () => {
      const v = await formBox({ title: `شراء كسوات داخلية ${COLOR_AR[color]}`, fields: [{ name: "n", label: "العدد", type: "number", value: 1, min: 1 }], validate: (v) => validateQty(v.n) });
      if (v) {
        adjustInternal(store, color, v.n, "purchase");
        toast(`اتضاف ${v.n} للمخزون الداخلي`, "ok");
      }
    } }, "+ شراء"));

  const threshold = (label, key) =>
    h("div.row.between", h("span", label), stepper(st[key], { onChange: (n) => { setSetting(store, key, n); refreshAlerts(store); } }));

  return h(
    "div",
    pageHead("المخزون", null),
    h("div.card", h("h2", "المخزون الداخلي (مشترك لكل القديسين)"), row("burgundy"), row("white")),
    h("div.section-title", h("span", `قائمة الشراء (${shopping.length})`)),
    h(
      "div.card",
      shopping.length
        ? h("div.list", shopping.map((q) => h("div.row-item", { style: { cursor: "default" } }, h("div.grow", h("div.t", q.kind === "saint_external" ? `${q.saint_name ?? "قديس"} (خارجي)` : `داخلي ${q.kind.endsWith("burgundy") ? "نبيتي" : "أبيض"}`), h("div.s", q.reason === "auto" ? "تلقائي: المخزون قليل" : "أضفته يدويًا")), h("button.btn.sm", { onclick: () => { resolveShopping(store, q.id); toast("تم الشراء", "ok"); } }, "تم الشراء"))))
        : empty("مفيش حاجة محتاجة شراء"),
    ),
    h("div.section-title", h("span", "حدود التنبيه")),
    h("div.card", threshold("داخلي نبيتي: نبّهني عند", "internal_low_burgundy"), h("div.divider"), threshold("داخلي أبيض: نبّهني عند", "internal_low_white"), h("div.divider"), threshold("خارجي (الافتراضي لكل قديس): عند", "ext_low_default"), h("small.s", { style: { color: "var(--muted)" } }, "التنبيه بيشتغل لما المخزون يقل عن الرقم ده أو يساويه، وللمخزون اللي اتسجل له حركة قبل كده بس.")),
    h("div.section-title", h("span", "آخر الحركات")),
    h("div.card", log.length ? h("div.list", log.map((l) => h("div.row-item", { style: { cursor: "default" } }, colorDot(l.color), h("div.grow", h("div.t", `${l.scope === "internal" ? "داخلي" : l.saint_name ?? "خارجي"} · ${REASON[l.reason] ?? l.reason}`), h("div.s", l.ts.slice(0, 16).replace("T", " "))), h("span.badge" + (l.delta > 0 ? ".ok" : ".warn"), `${l.delta > 0 ? "+" : ""}${l.delta}`)))) : empty("لسه مفيش حركات")),
  );
}
