import { h, toast, confirmBox } from "../ui.js";
import { confirmDistribution, getSaint, getSettings, listQueueByTurn } from "../ops.js";
import { go, pageHead, seg, empty, daysSinceLabel } from "./common.js";

// One suit per distribution. The first person in turn (fewest suits received so far) is proposed; the person can pick another.
// State lives outside the render so a sync that re-renders the page does not reset it.
let plan = null;

export default function distribute({ store, params, rerender }) {
  const s = getSaint(store, params.id);
  if (!s) return h("div", pageHead("توزيع", "#/saints"), empty("القديس ده مش موجود"));
  const queue = listQueueByTurn(store, s.id);
  const st = getSettings(store);
  const extTotal = s.ext_burgundy + s.ext_white;
  const intTotal = st.internal_burgundy + st.internal_white;
  if (!plan || plan.saintId !== s.id) plan = { saintId: s.id, pick: null, color: "burgundy", deductExternal: extTotal > 0, deductInternal: extTotal === 0 && intTotal > 0 };
  const back = `#/saint/${s.id}`;
  if (!queue.length) return h("div", pageHead(`توزيع · ${s.name}`, back), empty("مفيش حجوزات منتظرة للقديس ده"));

  const chosen = queue.find((r) => r.id === plan.pick) ?? queue[0];
  const isFirst = chosen.id === queue[0].id;
  const color = plan.color;
  const warn = [];
  if (plan.deductExternal && (color === "burgundy" ? s.ext_burgundy : s.ext_white) < 1) warn.push("مفيش من اللون ده في المخزون الخارجي (هيفضل صفر).");
  if (plan.deductInternal && (color === "burgundy" ? st.internal_burgundy : st.internal_white) < 1) warn.push("مفيش من اللون ده في المخزون الداخلي (هيفضل صفر).");
  const lastText = (r) => (r.received ? `استلم قبل كده ${r.received}${r.lastDate ? ` · آخر مرة ${daysSinceLabel(r.lastDate)}` : ""}` : "لم يستلم من قبل");

  return h(
    "div",
    pageHead(`توزيع · ${s.name}`, back),
    h("div.section-title", h("span", "الدور على")),
    h(
      "div.card.turn",
      h("div.turn-name", chosen.person_name),
      h("div.s", `${lastText(chosen)} · محجوز ${chosen.qty} كسوة`),
      !isFirst && h("div.row.between", { style: { marginTop: "8px" } }, h("span.badge.warn", "اختيار يدوي"), h("button.btn.sm.ghost", { onclick: () => { plan.pick = null; rerender(); } }, "رجوع للترتيب")),
    ),
    h("div.card", h("div.row.between", h("div.t", "لون الكسوة"), seg([["burgundy", "نبيتي"], ["white", "أبيض"]], color, (c) => { plan.color = c; rerender(); }))),
    queue.length > 1 &&
      h(
        "div",
        h("div.section-title", h("span", "باقي الدور (اضغط على اسم لتوزع له بدل الأول)")),
        h(
          "div.card.scroll",
          h("div.list", queue.map((r, i) => r.id === chosen.id ? null : h("button.row-item", { onclick: () => { plan.pick = r.id === queue[0].id ? null : r.id; rerender(); } }, h("div.num", i + 1), h("div.grow", h("div.t", r.person_name), h("div.s", `${lastText(r)} · ${r.qty} كسوة`)), h("span.chev", "‹")))),
        ),
      ),
    h(
      "div.card",
      h("h2", "خصم من المخزون"),
      h("label.toggle", h("span", `من مخزون ${s.name} الخارجي`), h("input", { type: "checkbox", checked: plan.deductExternal, onchange: (e) => { plan.deductExternal = e.target.checked; rerender(); } })),
      h("label.toggle", h("span", "من المخزون الداخلي"), h("input", { type: "checkbox", checked: plan.deductInternal, onchange: (e) => { plan.deductInternal = e.target.checked; rerender(); } })),
      warn.map((w) => h("div.error", w)),
    ),
    h("div", { style: { height: "76px" } }),
    h(
      "div.confirm-bar",
      h("button.btn.block", { onclick: async () => {
        const ok = await confirmBox(`تسجيل كسوة ${color === "burgundy" ? "نبيتي" : "بيضاء"} لـ ${chosen.person_name}؟`, { yes: "تأكيد التوزيع" });
        if (!ok) return;
        confirmDistribution(store, { saintId: s.id, picks: [{ reservationId: chosen.id, personId: chosen.person_id, color }], deductExternal: plan.deductExternal, deductInternal: plan.deductInternal });
        plan = null;
        toast(`تم تسجيل كسوة لـ ${chosen.person_name}`, "ok");
        rerender();
      } }, `تأكيد: كسوة لـ ${chosen.person_name}`),
    ),
  );
}
