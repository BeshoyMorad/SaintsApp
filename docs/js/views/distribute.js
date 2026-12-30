import { h, toast, confirmBox } from "../ui.js";
import { proposeAllocation } from "../allocation.js";
import { confirmDistribution, getSaint, getSettings, listQueue, receivedByPerson } from "../ops.js";
import { go, pageHead, seg, stepper, empty } from "./common.js";

// Distribution plan state lives outside the render so a sync that re-renders the page does not reset it.
let plan = null;

export default function distribute({ store, params, rerender }) {
  const s = getSaint(store, params.id);
  if (!s) return h("div", pageHead("توزيع", "#/saints"), empty("القديس ده مش موجود"));
  const queue = listQueue(store, s.id);
  const total = queue.reduce((n, r) => n + r.qty, 0);
  const st = getSettings(store);
  const extTotal = s.ext_burgundy + s.ext_white;
  if (!plan || plan.saintId !== s.id) {
    const k = Math.max(1, Math.min(total, extTotal || st.internal_burgundy + st.internal_white || 1));
    plan = { saintId: s.id, k, excluded: new Set(), colors: new Map(), deductExternal: extTotal > 0, deductInternal: extTotal === 0 && st.internal_burgundy + st.internal_white > 0 };
  }
  const back = `#/saint/${s.id}`;
  if (!total) return h("div", pageHead(`توزيع · ${s.name}`, back), empty("مفيش حجوزات منتظرة للقديس ده"));

  const received = receivedByPerson(store);
  const candidates = queue.filter((r) => !plan.excluded.has(r.person_id)).map((r) => ({ reservationId: r.id, personId: r.person_id, createdAt: r.created_at, qty: r.qty }));
  const slots = proposeAllocation(candidates, received, plan.k);
  const names = new Map(queue.map((r) => [r.id, r.person_name]));
  const colorOf = (i) => plan.colors.get(i) ?? "burgundy";
  const counts = { burgundy: 0, white: 0 };
  slots.forEach((_, i) => counts[colorOf(i)]++);

  const warn = [];
  if (plan.deductExternal && (counts.burgundy > s.ext_burgundy || counts.white > s.ext_white)) warn.push("العدد المطلوب أكبر من المخزون الخارجي (هيتخصم لحد الصفر).");
  if (plan.deductInternal && (counts.burgundy > st.internal_burgundy || counts.white > st.internal_white)) warn.push("العدد المطلوب أكبر من المخزون الداخلي (هيتخصم لحد الصفر).");

  return h(
    "div",
    pageHead(`توزيع · ${s.name}`, back),
    h("div.card", h("div.row.between", h("div", h("div.t", "عدد الكسوات المتاحة اليوم"), h("div.s", `${total} محجوزة · خارجي ${extTotal} · داخلي ${st.internal_burgundy + st.internal_white}`)), stepper(plan.k, { min: 1, max: Math.max(1, total), onChange: (n) => { plan.k = n; plan.colors.clear(); rerender(); } }))),
    h("div.section-title", h("span", "الترتيب المقترح (الأقل استلامًا أولًا)")),
    h(
      "div.card",
      slots.length
        ? slots.map((slot, i) =>
            h("div.slot", h("div.num", i + 1), h("div.grow", h("div.t", names.get(slot.reservationId)), h("div.s", `استلم قبل كده: ${received.get(slot.personId) ?? 0}`)), seg([["burgundy", "نبيتي"], ["white", "أبيض"]], colorOf(i), (c) => { plan.colors.set(i, c); rerender(); }), h("button.icon-btn", { "aria-label": "استبعاد", title: "استبعاد من الدور ده", onclick: () => { plan.excluded.add(slot.personId); plan.colors.clear(); rerender(); } }, "✕")),
          )
        : empty("مفيش حد في الدور"),
    ),
    plan.excluded.size > 0 &&
      h("div.card.flat", h("div.row.between", h("span.s", `${plan.excluded.size} مستبعد من الدور ده`), h("button.btn.sm.ghost", { onclick: () => { plan.excluded.clear(); rerender(); } }, "إرجاعهم"))),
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
      h("button.btn.block", { disabled: !slots.length, onclick: async () => {
        const ok = await confirmBox(`تأكيد توزيع ${slots.length} كسوة (${counts.burgundy} نبيتي، ${counts.white} أبيض) على ${new Set(slots.map((x) => x.personId)).size} شخص؟`, { yes: "تأكيد التوزيع" });
        if (!ok) return;
        confirmDistribution(store, { saintId: s.id, picks: slots.map((x, i) => ({ ...x, color: colorOf(i) })), deductExternal: plan.deductExternal, deductInternal: plan.deductInternal });
        plan = null;
        toast("تم تسجيل التوزيع", "ok");
        go(back);
      } }, `تأكيد التوزيع (${slots.length})`),
    ),
  );
}
