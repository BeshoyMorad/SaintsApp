import { h, formBox, toast, download, confirmBox } from "../ui.js";
import { getSettings, setSetting } from "../ops.js";
import { buildIcs, parseLeadDays, parseTime, reminderInput } from "../reminders.js";
import { clearCreds, enableNotifications, exportBackup, getCreds, importBackup, kv, notificationsAllowed, notificationsSupported, saveCreds, showNotification, sync, syncNow } from "../runtime.js";
import { validatePrice } from "../validate.js";
import { pageHead, money } from "./common.js";

const LEADS = [30, 14, 7, 3, 2, 1, 0];
const leadLabel = (n) => (n === 0 ? "يوم العيد" : n === 1 ? "قبله بيوم" : `قبله بـ ${n} أيام`);
const VERSION = "2.0.0";

/** Random topic name nobody can guess (ntfy topics are public by name). */
const randomTopic = () => "saints-" + Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");

export default function settings({ store, rerender }) {
  const st = getSettings(store);
  const leads = parseLeadDays(st.feast_lead_days);
  const { hour } = parseTime(st.notify_time);
  const dirty = store.countDirty();

  // ---------- Google Sheets ----------
  const sheetInput = h("input", { placeholder: "https://docs.google.com/spreadsheets/d/…", dir: "ltr" });
  const keyArea = h("textarea", { rows: 4, placeholder: "الصق محتوى ملف المفتاح (JSON) هنا", dir: "ltr" });
  const fileInput = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (f) keyArea.value = await f.text(); } });
  const msg = h("div.error");
  const connected = sync.configured;

  const sheetCard = h(
    "div.card",
    h("h2", "🔗 الربط مع Google Sheets"),
    h("div.kv", h("span", "الحالة"), h("b", sync.state === "syncing" ? "جاري المزامنة…" : sync.state === "error" ? "فيه مشكلة" : connected ? "متصل" : "غير متصل")),
    connected && h("div.kv", h("span", "آخر مزامنة"), h("span", sync.lastSync ? new Date(sync.lastSync).toLocaleString("en-GB") : "—")),
    connected && h("div.kv", h("span", "تعديلات لم تُرسل"), h("b", dirty)),
    sync.error && h("div.error", sync.error),
    connected
      ? h("div.row.end", h("button.btn.ghost", { onclick: async () => { if (await confirmBox("فصل الربط؟ بياناتك المحلية هتفضل زي ما هي، والمفتاح هيتمسح من الجهاز ده.", { yes: "فصل", danger: true })) { await clearCreds(); rerender(); } } }, "فصل"), h("button.btn", { disabled: sync.state === "syncing", onclick: async () => { const r = await syncNow({ force: true }); toast(r ? `تمت المزامنة (${r.pulled} جديد، ${r.updated + r.added} مرسل)` : "المزامنة لم تكتمل", r ? "ok" : "bad"); rerender(); } }, "زامن الآن"))
      : [
          h("ol.steps", h("li", "في Google Cloud: أنشئ مشروعًا وفعّل Google Sheets API."), h("li", "أنشئ Service Account ونزّل مفتاح JSON."), h("li", "افتح الشيت وشاركه (Editor) مع إيميل الـ Service Account (client_email في الملف)."), h("li", "الصق رابط الشيت والمفتاح هنا. المفتاح بيتحفظ على جهازك فقط ولا يُرفع لأي مكان.")),
          h("label.field", h("span", "رابط الشيت"), sheetInput),
          h("label.field", h("span", "مفتاح Service Account"), keyArea, h("div.row", h("button.btn.sm.ghost", { type: "button", onclick: () => fileInput.click() }, "اختيار الملف"), fileInput)),
          msg,
          h("div.row.end", h("button.btn", { onclick: async () => { try { await saveCreds(sheetInput.value, keyArea.value); keyArea.value = ""; toast("تم الحفظ، جاري أول مزامنة", "ok"); const r = await syncNow({ force: true }); toast(r ? `تمت المزامنة: ${r.pulled} جديد` : "فشلت المزامنة، راجع الرسالة", r ? "ok" : "bad"); rerender(); } catch (e) { msg.textContent = e.message; } } }, "حفظ وزامن")),
        ],
  );

  // ---------- price ----------
  const priceCard = h("div.card", h("h2", "💰 سعر الكسوة"), h("div.row.between", h("span", `السعر الحالي: ${money(st.suit_price)}`), h("button.btn.sm.ghost", { onclick: async () => {
    const v = await formBox({ title: "سعر الكسوة الواحدة", fields: [{ name: "n", label: "بالجنيه", type: "number", value: st.suit_price, min: 0 }], validate: (v) => validatePrice(v.n) });
    if (v) setSetting(store, "suit_price", v.n);
  } }, "تعديل")));

  // ---------- notifications ----------
  const perm = !notificationsSupported() ? "unsupported" : Notification.permission;
  const toggleLead = (n) => setSetting(store, "feast_lead_days", (leads.includes(n) ? leads.filter((x) => x !== n) : [...leads, n]).sort((a, b) => b - a).join(","));
  const input = () => reminderInput(store);

  const ntfyCard = h("div.card", h("h2", "📲 إشعارات حتى والتطبيق مقفول (ntfy)"), h("p.s", { style: { color: "var(--muted)" } }, "الـ PWA مينفعش يوصله إشعار وهو مقفول من غير سيرفر. الحل المجاني: GitHub Actions بيقرأ الشيت كل صباح ويبعت التذكير لتطبيق ntfy على تليفونك."), h("ol.steps", h("li", "نزّل تطبيق ntfy (iOS / Android) واشترك في الـ topic اللي تحت."), h("li", "في GitHub: Settings › Secrets › Actions: أضف SHEET_ID و SA_JSON (محتوى المفتاح) و NTFY_TOPIC."), h("li", "افتح Actions › Daily reminders › Run workflow للتجربة.")), h("div.row", h("code", { id: "topic" }, "اضغط توليد"), h("button.btn.sm.ghost", { onclick: async (e) => { let t = await kv.get("ntfy_topic"); if (!t) { t = randomTopic(); await kv.set("ntfy_topic", t); } document.getElementById("topic").textContent = t; try { await navigator.clipboard.writeText(t); toast("اتنسخ الـ topic", "ok"); } catch { /* the code is visible anyway */ } void e; } }, "توليد / نسخ topic")));
  kv.get("ntfy_topic").then((t) => { const el = document.getElementById("topic"); if (t && el) el.textContent = t; });

  const notifCard = h(
    "div.card",
    h("h2", "🔔 التذكيرات"),
    h("div.s", { style: { color: "var(--muted)", marginBottom: "6px" } }, "التذكير بيتحسب بالأيام قبل العيد (اختار أكتر من واحد):"),
    h("div.chips", { style: { flexWrap: "wrap" } }, LEADS.map((n) => h("button.chip" + (leads.includes(n) ? ".on" : ""), { onclick: () => toggleLead(n) }, leadLabel(n)))),
    h("div.row.between", h("span", "ساعة التذكير"), h("select", { style: { width: "auto" }, onchange: (e) => setSetting(store, "notify_time", `${String(e.target.value).padStart(2, "0")}:00`) }, Array.from({ length: 24 }, (_, i) => h("option", { value: i, selected: i === hour }, `${i}:00`)))),
    h("div.divider"),
    h("div.t", "1) داخل التطبيق"),
    h("div.s", { style: { color: "var(--muted)" } }, "التذكيرات القريبة بتظهر في الصفحة الرئيسية دايمًا، من غير أي إعداد."),
    h("div.divider"),
    h("div.t", "2) إشعارات المتصفح"),
    h("div.s", { style: { color: "var(--muted)" } }, perm === "unsupported" ? "المتصفح ده مش بيدعم الإشعارات. على iPhone لازم تضيف التطبيق للشاشة الرئيسية الأول." : "بتظهر لما تفتح التطبيق، وفي الخلفية على Android (Chrome) لو التطبيق متثبّت. على iPhone بتظهر لما تفتح التطبيق فقط."),
    h("div.row.end", perm === "granted" ? h("button.btn.sm.ghost", { onclick: async () => { await showNotification("تجربة", "ده إشعار تجريبي من التطبيق ✓", "test"); } }, "إشعار تجريبي") : perm === "unsupported" ? null : h("button.btn.sm", { onclick: async () => { const p = await enableNotifications(); toast(p === "granted" ? "تم تفعيل الإشعارات" : "الإشعارات غير مفعّلة", p === "granted" ? "ok" : "bad"); rerender(); } }, "تفعيل الإشعارات")),
    h("div.divider"),
    h("div.t", "3) تقويم الموبايل"),
    h("div.s", { style: { color: "var(--muted)" } }, "نزّل ملف أعياد السنة الجاية، افتحه فيتضاف في تقويم تليفونك بتنبيهات حقيقية تشتغل من غير إنترنت."),
    h("div.row.end", h("button.btn.sm", { onclick: () => { download("saints-feasts.ics", buildIcs(input(), 12), "text/calendar;charset=utf-8"); toast("تم تجهيز ملف التقويم"); } }, "تنزيل ملف التقويم (.ics)")),
  );

  // ---------- backup ----------
  const restore = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      if (!(await confirmBox("هيتم استبدال بيانات الجهاز بمحتوى النسخة. متأكد؟", { yes: "استرجاع", danger: true }))) return;
      importBackup(await f.text());
      toast("تم الاسترجاع", "ok");
    } catch (err) {
      toast(err.message, "bad");
    }
  } });
  const backupCard = h("div.card", h("h2", "💾 نسخة احتياطية"), h("div.s", { style: { color: "var(--muted)" } }, "الشيت هو النسخة الأساسية. دي نسخة إضافية على جهازك."), h("div.row.end", h("button.btn.sm.ghost", { onclick: () => restore.click() }, "استرجاع"), restore, h("button.btn.sm", { onclick: () => { download(`saints-backup-${new Date().toISOString().slice(0, 10)}.json`, exportBackup(), "application/json"); toast("تم تنزيل النسخة"); } }, "تنزيل نسخة")));

  const about = h("div.card.flat", h("div.kv", h("span", "الإصدار"), h("span", VERSION)), h("div.row.end", h("button.btn.sm.ghost", { onclick: async () => { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); toast("لو فيه تحديث هيتفعّل عند فتح التطبيق مرة تانية"); } }, "بحث عن تحديث")));

  return h("div", pageHead("الإعدادات", null), sheetCard, priceCard, notifCard, ntfyCard, backupCard, about);
}
