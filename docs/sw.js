/* Service worker: offline app shell + reminders (periodic sync and notification taps). */
const CACHE = "saintsapp-v2.3.0"; // bump with every change to the app files so phones fetch the new version
const SHELL = [
  "./", "./index.html", "./manifest.webmanifest", "./css/app.css", "./config.js",
  "./js/app.js", "./js/ui.js", "./js/runtime.js", "./js/store.js", "./js/ops.js", "./js/sync.js", "./js/appsscript.js",
  "./js/mapping.js", "./js/coptic.js", "./js/dates.js", "./js/allocation.js", "./js/payments.js", "./js/arabic.js", "./js/validate.js", "./js/reminders.js",
  "./js/views/common.js", "./js/views/home.js", "./js/views/saints.js", "./js/views/saint.js", "./js/views/distribute.js", "./js/views/plan.js", "./js/views/stock.js", "./js/views/people.js", "./js/views/settings.js", "./js/views/login.js", "./js/views/account.js",
  "./fonts/cairo-arabic-400-normal.woff2", "./fonts/cairo-arabic-600-normal.woff2", "./fonts/cairo-arabic-700-normal.woff2", "./fonts/cairo-latin-400-normal.woff2", "./fonts/cairo-latin-600-normal.woff2", "./fonts/cairo-latin-700-normal.woff2",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "./icons/favicon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Same-origin GET: answer from the cache at once, refresh the cache in the background (stale-while-revalidate).
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) {
        e.waitUntil(net);
        return hit;
      }
      return (await net) || (req.mode === "navigate" ? cache.match("./index.html") : Response.error());
    }),
  );
});

// ---- reminders -------------------------------------------------------------------------------------------------
function idb() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open("saintsapp", 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore("kv");
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
const idbGet = (db, k) => new Promise((res) => { const r = db.transaction("kv").objectStore("kv").get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
const idbSet = (db, k, v) => new Promise((res) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => res(); });

/** Shows every agenda item that is due (within the last 36 h) and not shown before. */
async function showDue() {
  const db = await idb();
  const agenda = (await idbGet(db, "agenda")) ?? [];
  const shown = new Set((await idbGet(db, "shown")) ?? []);
  const now = Date.now();
  for (const a of agenda) {
    if (a.at <= now && a.at > now - 36 * 3600 * 1000 && !shown.has(a.id)) {
      shown.add(a.id);
      await self.registration.showNotification(a.title, { body: a.body, tag: a.id, icon: "./icons/icon-192.png", badge: "./icons/icon-192.png", dir: "rtl", lang: "ar" });
    }
  }
  await idbSet(db, "shown", [...shown].slice(-300));
}

self.addEventListener("periodicsync", (e) => {
  if (e.tag === "reminders") e.waitUntil(showDue());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) return c.focus();
      return self.clients.openWindow("./");
    }),
  );
});
