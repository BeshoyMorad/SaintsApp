import { h, formBox, confirmBox, toast } from "../ui.js";
import { normalizeArabic } from "../arabic.js";
import { addPayment, createPerson, deletePayment, deletePerson, getSettings, listPayments, listPeople, listPersonReservations, personTotals, updatePerson } from "../ops.js";
import { paymentState } from "../payments.js";
import { validateAmount, validateName, validatePhone, firstError } from "../validate.js";
import { empty, go, money, pageHead } from "./common.js";

const state = { q: "", owes: false };
const PAY = { unpaid: ["bad", "لم يدفع"], partial: ["warn", "دفع جزء"], paid: ["ok", "دفع"] };

export function peopleList({ store }) {
  const totals = personTotals(store);
  const all = listPeople(store);
  const list = h("div.card");
  const draw = () => {
    const q = normalizeArabic(state.q);
    const rows = all.filter((p) => (!q || normalizeArabic(p.name).includes(q) || p.phone.includes(state.q)) && (!state.owes || totals.get(p.id).remaining > 0));
    list.replaceChildren(
      rows.length
        ? h("div.list", rows.map((p) => { const t = totals.get(p.id); return h("a.row-item", { href: `#/person/${p.id}` }, h("div.num", p.name.trim().charAt(0)), h("div.grow", h("div.t", p.name), h("div.s", t.waiting ? `${t.waiting} كسوة منتظرة` : "لا حجوزات منتظرة")), t.remaining > 0 ? h("span.badge.warn", `عليه ${money(t.remaining)}`) : t.due > 0 ? h("span.badge.ok", "مسدّد") : null, h("span.chev", "‹")); }))
        : empty("مفيش نتايج"),
    );
  };
  draw();
  const totalOwed = [...totals.values()].reduce((n, t) => n + t.remaining, 0);
  return h(
    "div",
    pageHead("الأشخاص", "#/plan"),
    h("div.card.flat", h("div.kv", h("span", "إجمالي المتبقي من المدفوعات"), h("b", money(totalOwed)))),
    h("input.search", { type: "search", placeholder: "ابحث بالاسم أو التليفون", value: state.q, oninput: (e) => { state.q = e.target.value; draw(); } }),
    h("div.chips", h("button.chip" + (state.owes ? ".on" : ""), { onclick: (e) => { state.owes = !state.owes; e.currentTarget.classList.toggle("on", state.owes); draw(); } }, "عليهم مبالغ فقط")),
    list,
    h("button.fab", { "aria-label": "إضافة شخص", onclick: async () => {
      const v = await formBox({ title: "شخص جديد", fields: [{ name: "name", label: "الاسم" }, { name: "phone", label: "التليفون", type: "tel" }, { name: "notes", label: "ملاحظات", type: "textarea" }], validate: (v) => firstError(validateName(v.name), validatePhone(v.phone)) });
      if (v) { const p = createPerson(store, v); toast("تمت الإضافة", "ok"); go(`#/person/${p.id}`); }
    } }, "+"),
  );
}

export function personPage({ store, params }) {
  const p = store.get("people", params.id);
  if (!p || p.deleted) return h("div", pageHead("شخص", "#/people"), empty("الشخص ده مش موجود"));
  const rs = listPersonReservations(store, p.id);
  const price = getSettings(store).suit_price;
  const t = personTotals(store).get(p.id);

  return h(
    "div",
    pageHead(p.name, "#/people", h("button.icon-btn", { "aria-label": "تعديل", onclick: async () => {
      const v = await formBox({ title: "بيانات الشخص", fields: [{ name: "name", label: "الاسم", value: p.name }, { name: "phone", label: "التليفون", type: "tel", value: p.phone }, { name: "notes", label: "ملاحظات", type: "textarea", value: p.notes }], validate: (v) => firstError(validateName(v.name), validatePhone(v.phone)) });
      if (v) updatePerson(store, p.id, v);
    } }, "✎")),
    h("div.card", p.phone && h("div.kv", h("span", "التليفون"), h("a", { href: `tel:${p.phone}`, dir: "ltr" }, p.phone)), p.notes && h("div.kv", h("span", "ملاحظات"), h("span", p.notes)), h("div.kv", h("span", "سعر الكسوة"), h("b", money(price))), h("div.kv", h("span", "إجمالي المطلوب"), h("b", money(t.due))), h("div.kv", h("span", "المدفوع"), h("b", money(t.paid))), h("div.kv", h("span", "المتبقي"), h("b", { style: { color: t.remaining ? "var(--danger)" : "var(--ok)" } }, money(t.remaining)))),
    h("div.section-title", h("span", "الحجوزات")),
    rs.length ? rs.map((r) => reservationCard(store, r, p)) : h("div.card", empty("لا توجد حجوزات")),
    h("button.btn.ghost.block", { style: { color: "var(--danger)" }, onclick: async () => {
      if (await confirmBox(`حذف ${p.name}؟ هتتلغي حجوزاته المنتظرة.`, { danger: true, yes: "حذف" })) { deletePerson(store, p.id); go("#/people"); }
    } }, "حذف الشخص"),
  );
}

function reservationCard(store, r, p) {
  const [cls, label] = PAY[paymentState(r.due, r.paid)];
  const pays = listPayments(store, r.id);
  return h(
    "div.card",
    h("div.row.between", h("div", h("div.t", r.saint_name), h("div.s", `${r.status === "waiting" ? `منتظر ${r.qty}` : r.status === "fulfilled" ? "تم التسليم" : "ملغي"}${r.taken ? ` · استلم ${r.taken}` : ""}`)), h("span.badge." + cls, label)),
    h("div.kv", h("span", "المطلوب / المدفوع"), h("b", `${money(r.due)} / ${money(r.paid)}`)),
    pays.map((y) => h("div.row-item", { style: { cursor: "default", padding: "6px 4px" } }, h("div.grow", h("span.t", money(y.amount)), " ", h("span.s", y.paid_at + (y.note ? ` · ${y.note}` : ""))), h("button.icon-btn", { "aria-label": "حذف الدفعة", onclick: async () => { if (await confirmBox("حذف الدفعة دي؟", { danger: true, yes: "حذف" })) deletePayment(store, y.id); } }, "🗑"))),
    h("div.row.end", h("button.btn.sm", { onclick: async () => {
      const v = await formBox({ title: "تسجيل دفعة", fields: [{ name: "amount", label: "المبلغ (جنيه)", type: "number", value: r.remaining || "" }, { name: "note", label: "ملاحظة" }], validate: (v) => validateAmount(v.amount) });
      if (v) { addPayment(store, { reservationId: r.id, personId: p.id, amount: v.amount, note: v.note }); toast("تم تسجيل الدفعة", "ok"); }
    } }, "+ دفعة")),
  );
}
