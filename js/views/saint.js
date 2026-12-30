import { h, formBox, confirmBox, modal, toast } from "../ui.js";
import { COLOR_AR, addReservation, adjustExternal, cancelReservation, deleteFeast, deleteSaint, getSaint, listFeasts, listPeople, listPayments, listQueue, addPayment, deletePayment, createPerson, saveFeast, setSaintInShopping, updateSaint, getSettings } from "../ops.js";
import { COPTIC_MONTHS, GREGORIAN_MONTHS } from "../coptic.js";
import { amountDue, balance, paymentState, suitsOrdered } from "../payments.js";
import { validateAmount, validateFeastDay, validateName, validateQty, firstError } from "../validate.js";
import { go, pageHead, stepper, colorDot, empty, money } from "./common.js";

const PAY_BADGE = { unpaid: ["bad", "لم يدفع"], partial: ["warn", "دفع جزء"], paid: ["ok", "دفع"] };

export default function saint({ store, params, rerender }) {
  const s = getSaint(store, params.id);
  if (!s) return h("div", pageHead("القديس", "#/saints"), empty("القديس ده مش موجود"));
  const st = getSettings(store);
  const queue = listQueue(store, s.id);
  const feasts = listFeasts(store, s.id);

  // ---------- stock ----------
  const stockRow = (color, key) =>
    h("div.stock-row", colorDot(color), h("span.grow", `${COLOR_AR[color]}`), stepper(s[key], { onChange: (n) => adjustExternal(store, s.id, color, n - s[key], "adjust") }), h("button.btn.sm.ghost", { onclick: async () => {
      const v = await formBox({ title: `شراء كسوات ${COLOR_AR[color]}`, fields: [{ name: "n", label: "العدد المشتري", type: "number", value: 1, min: 1 }], validate: (v) => validateQty(v.n) });
      if (v) {
        adjustExternal(store, s.id, color, v.n, "purchase");
        toast(`اتضاف ${v.n} للمخزون`, "ok");
      }
    } }, "+ شراء"));

  const stockCard = h(
    "div.card",
    h("h2", "المخزون الخارجي"),
    stockRow("burgundy", "ext_burgundy"),
    stockRow("white", "ext_white"),
    h("div.divider"),
    h("div.toggle", h("span", "في قائمة الشراء"), h("input", { type: "checkbox", checked: !!s.needs_purchase, onchange: (e) => setSaintInShopping(store, s.id, e.target.checked) })),
    h("div.row.between", h("span.s", `التنبيه عند ${s.ext_low_threshold ?? st.ext_low_default} كسوة أو أقل`), h("button.btn.sm.ghost", { onclick: async () => {
      const v = await formBox({ title: "حد التنبيه", fields: [{ name: "n", label: "نبّهني لما المجموع الخارجي يوصل لـ", type: "number", value: s.ext_low_threshold ?? st.ext_low_default, min: 0, hint: "اتركه كما هو لاستخدام الحد العام. الأصفار تعني التنبيه عند النفاد فقط." }], validate: (v) => (Number.isInteger(v.n) && v.n >= 0 && v.n <= 99 ? "" : "اكتب رقم من 0 إلى 99") });
      if (v) {
        store.update("saints", s.id, { ext_low_threshold: v.n });
        adjustExternal(store, s.id, "burgundy", 0);
      }
    } }, "تعديل")),
  );

  // ---------- queue ----------
  async function addToQueue() {
    const people = listPeople(store);
    const v = await formBox({
      title: "حجز كسوة",
      fields: [
        { name: "name", label: "اسم الشخص", placeholder: "اكتب الاسم أو اختر", list: "people-list" },
        { name: "qty", label: "عدد الكسوات", type: "number", value: 1, min: 1 },
      ],
      extra: h("datalist", { id: "people-list" }, people.map((p) => h("option", { value: p.name }))),
      validate: (v) => firstError(validateName(v.name), validateQty(v.qty)),
    });
    if (!v) return;
    const name = v.name.trim();
    let person = people.find((p) => p.name === name);
    if (!person) person = createPerson(store, { name });
    addReservation(store, s.id, person.id, v.qty);
    toast("تم الحجز", "ok");
  }

  async function openReservation(r) {
    const price = st.suit_price;
    const draw = () => {
      const fresh = listQueue(store, s.id).find((x) => x.id === r.id) ?? { ...r, qty: 0 };
      const due = amountDue(suitsOrdered({ qty: fresh.qty, taken: fresh.taken, status: "waiting" }), price);
      const pays = listPayments(store, r.id);
      const paid = pays.reduce((n, p) => n + p.amount, 0);
      return { due, paid, pays, qty: fresh.qty };
    };
    await modal(
      (close) => {
        const box = h("div");
        const paint = () => {
          const { due, paid, pays } = draw();
          const b = balance(due, paid);
          box.replaceChildren(
            h("div.kv", h("span", "المطلوب"), h("b", `${money(due)} (${due / price} × ${money(price)})`)),
            h("div.kv", h("span", "المدفوع"), h("b", money(paid))),
            h("div.kv", h("span", "المتبقي"), h("b", money(b.remaining))),
            pays.length ? h("div.list", pays.map((p) => h("div.row-item", { style: { cursor: "default" } }, h("div.grow", h("div.t", money(p.amount)), h("div.s", p.paid_at + (p.note ? ` · ${p.note}` : ""))), h("button.icon-btn", { "aria-label": "حذف الدفعة", onclick: async () => { if (await confirmBox("حذف الدفعة دي؟", { danger: true, yes: "حذف" })) { deletePayment(store, p.id); paint(); } } }, "🗑")))) : h("div.empty", "لا توجد دفعات"),
            h("div.row.end", h("button.btn", { onclick: async () => {
              const v = await formBox({ title: "تسجيل دفعة", fields: [{ name: "amount", label: "المبلغ (جنيه)", type: "number", value: b.remaining || price }, { name: "note", label: "ملاحظة" }], validate: (v) => validateAmount(v.amount) });
              if (v) {
                addPayment(store, { reservationId: r.id, personId: r.person_id, amount: v.amount, note: v.note });
                paint();
              }
            } }, "+ دفعة")),
          );
        };
        paint();
        return [box, h("div.divider"), h("div.row", h("button.btn.ghost.grow", { onclick: async () => {
          if (await confirmBox(`إلغاء حجز ${r.person_name}؟`, { danger: true, yes: "إلغاء الحجز" })) {
            cancelReservation(store, r.id);
            close();
          }
        } }, "إلغاء الحجز"), h("button.btn.ghost.grow", { onclick: () => { close(); go(`#/person/${r.person_id}`); } }, "صفحة الشخص"))];
      },
      { title: `${r.person_name} · ${r.qty} كسوة` },
    );
  }

  const queueCard = h(
    "div.card",
    h("div.row.between", h("h2", `الحجوزات (${queue.reduce((n, r) => n + r.qty, 0)})`), h("div.row", h("button.btn.sm.ghost", { onclick: addToQueue }, "+ حجز"), queue.length > 0 && h("a.btn.sm", { href: `#/distribute/${s.id}` }, "توزيع"))),
    queue.length
      ? h(
          "div.list",
          queue.map((r, i) => {
            const due = amountDue(suitsOrdered({ qty: r.qty, taken: r.taken, status: "waiting" }), st.suit_price);
            const [cls, label] = PAY_BADGE[paymentState(due, r.paid)];
            return h("button.row-item", { onclick: () => openReservation(r) }, h("div.num", i + 1), h("div.grow", h("div.t", r.person_name), h("div.s", `${r.qty} كسوة${r.taken ? ` · استلم ${r.taken}` : ""}`)), h("span.badge." + cls, label), h("span.chev", "‹"));
          }),
        )
      : empty("مفيش حجوزات"),
  );

  // ---------- feasts ----------
  async function editFeast(f) {
    const v = await formBox({
      title: f ? "تعديل العيد" : "عيد جديد",
      fields: [
        { name: "calendar", label: "التقويم", type: "select", value: f?.calendar ?? "coptic", options: [{ value: "coptic", label: "قبطي" }, { value: "gregorian", label: "ميلادي" }] },
        { name: "day", label: "اليوم", type: "number", value: f?.day ?? "", min: 1, max: 31 },
        { name: "month", label: "الشهر (رقم)", type: "number", value: f?.month ?? "", min: 1, max: 13, hint: "قبطي: 1 توت، 2 بابه، 3 هاتور، 4 كيهك، 5 طوبة، 6 أمشير، 7 برمهات، 8 برمودة، 9 بشنس، 10 بؤونة، 11 أبيب، 12 مسرى، 13 النسيء. ميلادي: 1 يناير … 12 ديسمبر." },
        { name: "label", label: "وصف (اختياري)", value: f?.label ?? "", placeholder: "مثلًا: استشهاد" },
      ],
      validate: (v) => validateFeastDay(v.calendar, v.month, v.day),
    });
    if (v) {
      saveFeast(store, { id: f?.id, saintId: s.id, ...v });
      toast("تم الحفظ", "ok");
    }
  }
  const feastsCard = h(
    "div.card",
    h("div.row.between", h("h2", "الأعياد"), h("button.btn.sm.ghost", { onclick: () => editFeast(null) }, "+ عيد")),
    feasts.length
      ? h("div.list", feasts.map((f) => {
          const next = f.calendar === "coptic" ? `${f.day} ${COPTIC_MONTHS[f.month - 1]} (قبطي)` : `${f.day} ${GREGORIAN_MONTHS[f.month - 1]} (ميلادي)`;
          return h("div.row-item", { style: { cursor: "default" } }, h("div.grow", h("div.t", next), f.label && h("div.s", f.label)), h("button.icon-btn", { "aria-label": "تعديل", onclick: () => editFeast(f) }, "✎"), h("button.icon-btn", { "aria-label": "حذف", onclick: async () => { if (await confirmBox("حذف العيد ده؟", { danger: true, yes: "حذف" })) deleteFeast(store, f.id); } }, "🗑"));
        }))
      : empty("لا يوجد عيد لهذا القديس"),
  );

  return h(
    "div",
    pageHead(s.name, "#/saints", h("button.icon-btn", { "aria-label": "تعديل الاسم", onclick: async () => {
      const v = await formBox({ title: "بيانات القديس", fields: [{ name: "name", label: "الاسم", value: s.name }, { name: "notes", label: "ملاحظات", type: "textarea", value: s.notes }], validate: (v) => validateName(v.name) });
      if (v) updateSaint(store, s.id, v);
    } }, "✎")),
    s.notes && h("div.card.flat", s.notes),
    queueCard,
    stockCard,
    feastsCard,
    h("button.btn.ghost.block", { style: { color: "var(--danger)" }, onclick: async () => {
      if (await confirmBox(`حذف ${s.name} بكل أعياده وحجوزاته؟`, { danger: true, yes: "حذف" })) {
        deleteSaint(store, s.id);
        go("#/saints");
      }
    } }, "حذف القديس"),
  );
}
