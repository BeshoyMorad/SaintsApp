import { h, formBox, toast } from "../ui.js";
import { normalizeArabic } from "../arabic.js";
import { listSaints, queueCounts, listFeastsWithSaint, createSaint } from "../ops.js";
import { nextFeastBySaint, relativeDays } from "../dates.js";
import { validateName } from "../validate.js";
import { go, empty, pageHead } from "./common.js";

const state = { q: "", filter: "all" };
const FILTERS = [["all", "الكل"], ["queue", "عليها حجوزات"], ["buy", "محتاج شراء"], ["soon", "عيدها خلال 30 يوم"]];

export default function saints({ store, rerender }) {
  const queue = queueCounts(store);
  const next = nextFeastBySaint(listFeastsWithSaint(store), new Date(), 60);
  const all = listSaints(store);

  const list = h("div.card");
  const draw = () => {
    const q = normalizeArabic(state.q);
    const rows = all.filter((s) => {
      if (q && !normalizeArabic(s.name).includes(q) && String(s.no) !== q) return false;
      if (state.filter === "queue") return (queue.get(s.id) ?? 0) > 0;
      if (state.filter === "buy") return s.needs_purchase === 1;
      if (state.filter === "soon") return (next.get(s.id)?.days ?? 999) <= 30;
      return true;
    });
    list.replaceChildren(
      rows.length
        ? h(
            "div.list",
            rows.map((s) => {
              const n = next.get(s.id);
              const w = queue.get(s.id) ?? 0;
              return h(
                "a.row-item",
                { href: `#/saint/${s.id}` },
                h("div.num", s.no),
                h("div.grow", h("div.t", s.name), h("div.s", n ? `العيد ${relativeDays(n.days)}` : "لا عيد قريب"), h("div.s", `خارجي: ${s.ext_burgundy} نبيتي · ${s.ext_white} أبيض`)),
                s.needs_purchase ? h("span.badge.warn", "شراء") : null,
                w ? h("span.badge", `${w} حجز`) : null,
                h("span.chev", "‹"),
              );
            }),
          )
        : empty(all.length ? "مفيش نتايج" : "لسه مفيش قديسين. اربط الشيت أو أضف قديس."),
    );
  };
  const chips = h("div.chips", FILTERS.map(([k, label]) => h("button.chip" + (state.filter === k ? ".on" : ""), { type: "button", onclick: (e) => { state.filter = k; chips.querySelectorAll(".chip").forEach((c) => c.classList.remove("on")); e.currentTarget.classList.add("on"); draw(); } }, label)));
  draw();

  return h(
    "div",
    pageHead("القديسين", null),
    h("input.search", { type: "search", placeholder: "ابحث بالاسم أو الرقم", value: state.q, oninput: (e) => { state.q = e.target.value; draw(); } }),
    chips,
    list,
    h("button.fab", { "aria-label": "إضافة قديس", onclick: async () => {
      const v = await formBox({ title: "قديس جديد", fields: [{ name: "name", label: "الاسم" }, { name: "notes", label: "ملاحظات", type: "textarea" }], validate: (v) => validateName(v.name) });
      if (v) {
        const s = createSaint(store, v);
        toast("تمت الإضافة", "ok");
        go(`#/saint/${s.id}`);
      }
    } }, "+"),
  );
}
void 0;
