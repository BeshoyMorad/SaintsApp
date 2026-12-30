// App shell: router, tab bar, re-render on data changes, service worker registration.
import { h, mount } from "./ui.js";
import { store, startAutoSync, watchAgenda, onSync, sync, getCreds, kv } from "./runtime.js";
import { listShopping } from "./ops.js";
import home from "./views/home.js";
import saints from "./views/saints.js";
import saint from "./views/saint.js";
import distribute from "./views/distribute.js";
import plan from "./views/plan.js";
import stock from "./views/stock.js";
import { peopleList, personPage } from "./views/people.js";
import settings from "./views/settings.js";

const ROUTES = [
  [/^#?\/?$/, home, "home"],
  [/^#\/saints$/, saints, "saints"],
  [/^#\/saint\/([^/]+)$/, saint, "saints"],
  [/^#\/distribute\/([^/]+)$/, distribute, "plan"],
  [/^#\/plan$/, plan, "plan"],
  [/^#\/people$/, peopleList, "plan"],
  [/^#\/person\/([^/]+)$/, personPage, "plan"],
  [/^#\/stock$/, stock, "stock"],
  [/^#\/settings$/, settings, "settings"],
];
const TABS = [["home", "#/", "🏠", "الرئيسية"], ["saints", "#/saints", "⛪", "القديسين"], ["plan", "#/plan", "🗓", "الخطة"], ["stock", "#/stock", "📦", "المخزون"], ["settings", "#/settings", "⚙️", "الإعدادات"]];

const viewEl = document.getElementById("view");
const tabsEl = document.getElementById("tabs");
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

function render() {
  pending = false;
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
  sync.configured = !!(await getCreds());
  sync.lastSync = (await kv.get("last_sync")) ?? null;
  render();
  startAutoSync();
  watchAgenda();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("SW", e));
  navigator.storage?.persist?.().catch(() => {});
}
boot();
