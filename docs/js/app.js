// App shell: router, tab bar, re-render on data changes, service worker registration.
import { h, mount, toast } from "./ui.js";
import { store, startAutoSync, watchAgenda, onSync, sync, getCreds, kv, syncNow } from "./runtime.js";
import { listShopping } from "./ops.js";
import home from "./views/home.js";
import saints from "./views/saints.js";
import saint from "./views/saint.js";
import distribute from "./views/distribute.js";
import plan from "./views/plan.js";
import stock from "./views/stock.js";
import { peopleList, personPage } from "./views/people.js";
import settings from "./views/settings.js";
import loginView from "./views/login.js";

const ROUTES = [
  [/^#?\/?$/, home, "home"],
  [/^#\/saints$/, saints, "saints"],
  [/^#\/saint\/([^/]+)$/, saint, "saints"],
  [/^#\/distribute\/([^/]+)$/, distribute, "plan"],
  [/^#\/plan$/, plan, "plan"],
  [/^#\/people$/, peopleList, "people"],
  [/^#\/person\/([^/]+)$/, personPage, "people"],
  [/^#\/stock$/, stock, "stock"],
  [/^#\/settings$/, settings, "settings"],
];
const TABS = [["home", "#/", "🏠", "الرئيسية"], ["saints", "#/saints", "⛪", "القديسين"], ["people", "#/people", "👥", "الأشخاص"], ["plan", "#/plan", "🗓", "الخطة"], ["stock", "#/stock", "📦", "المخزون"], ["settings", "#/settings", "⚙️", "الإعدادات"]];

const viewEl = document.getElementById("view");
const tabsEl = document.getElementById("tabs");
const topEl = document.getElementById("top");
const appEl = document.getElementById("app");
const loginEl = document.getElementById("login");
let authed = null;
let lastPath = null;
let pending = false;

function resolve() {
  const hash = location.hash || "#/";
  for (const [re, fn, tab] of ROUTES) {
    const m = hash.match(re);
    if (m) return { fn, tab, params: { id: m[1] ? decodeURIComponent(m[1]) : undefined }, hash };
  }
  return { fn: home, tab: "home", params: {}, hash };
}

/** The one sync button in the header: shows the state and the number of unsent edits. */
function renderTop() {
  const dirty = store.countDirty();
  const syncing = sync.state === "syncing";
  const label = syncing ? "جاري المزامنة…" : sync.error ? "فشلت المزامنة" : dirty ? `${dirty} تعديل لم يُرسل` : "تمت المزامنة";
  const btn = h(
    "button.sync-btn" + (syncing ? ".busy" : "") + (sync.error ? ".err" : ""),
    {
      type: "button",
      disabled: syncing,
      title: sync.lastSync ? `${label} · آخر مزامنة ${new Date(sync.lastSync).toLocaleString("en-GB")}` : label,
      "aria-label": "مزامنة مع الشيت",
      onclick: async () => {
        const ok = await syncNow({ force: true });
        toast(ok ? "تمت المزامنة" : sync.error || "تعذرت المزامنة", ok ? "ok" : "bad");
      },
    },
    h("span.spin", { "aria-hidden": "true" }, "↻"),
    h("span.lbl", label),
    !syncing && dirty > 0 ? h("span.badge", dirty) : null,
  );
  mount(topEl, h("img", { src: "icons/icon-192.png", alt: "", width: 32, height: 32 }), h("b.brand", "تطييب أجساد القديسين"), h("span.grow"), btn);
}

/** Shows the login page until there is a saved session; the data stays on the device either way. */
function gate() {
  const ok = !!sync.configured;
  if (ok === authed) return ok;
  authed = ok;
  appEl.hidden = !ok;
  loginEl.hidden = ok;
  if (!ok) {
    mount(loginEl, loginView({ onDone: () => { lastPath = null; scheduleRender(); } }));
  }
  return ok;
}

function render() {
  pending = false;
  if (!gate()) return;
  renderTop();
  const r = resolve();
  const sameRoute = lastPath === r.hash;
  const y = sameRoute ? window.scrollY : 0;
  let node;
  try {
    node = r.fn({ store, params: r.params, rerender: scheduleRender });
  } catch (e) {
    console.error(e);
    node = h("div.card.danger", h("h2", "حصلت مشكلة في عرض الصفحة"), h("p", String(e.message ?? e)), h("a.btn", { href: "#/" }, "الرئيسية"));
  }
  mount(viewEl, node);
  const shopping = listShopping(store).length;
  mount(tabsEl, TABS.map(([k, href, ic, label]) => h("a" + (r.tab === k ? ".on" : ""), { href, "aria-current": r.tab === k ? "page" : undefined }, h("span.ic", ic), h("span", label), k === "stock" && shopping > 0 ? h("span.dot") : null)));
  lastPath = r.hash;
  window.scrollTo(0, y);
}

/** Re-render soon, but never under a text field the person is typing in. */
function scheduleRender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    const a = document.activeElement;
    if (a && viewEl.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== "checkbox") {
      pending = false;
      a.addEventListener("blur", scheduleRender, { once: true });
      return;
    }
    render();
  });
}

window.addEventListener("hashchange", () => {
  lastPath = null;
  scheduleRender();
});
store.subscribe(scheduleRender);
onSync(scheduleRender);

async function boot() {
  await store.load();
  const c = await getCreds();
  sync.configured = !!c;
  sync.user = c?.user ?? "";
  sync.mustChange = !!c?.mustChange;
  sync.lastSync = (await kv.get("last_sync")) ?? null;
  render();
  startAutoSync();
  watchAgenda();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("SW", e));
  navigator.storage?.persist?.().catch(() => {});
}
boot();
