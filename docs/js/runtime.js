// Browser runtime: storage, credentials, automatic sync, and the notification glue.
import { Store, idbPersist } from "./store.js";
import { AppsScriptApi, explainSyncError } from "./appsscript.js";
import { runSync } from "./sync.js";
import { planAgenda, reminderInput } from "./reminders.js";

export const kv = idbPersist();
export const store = new Store(kv);

// ------------------------------------------------------------------ sync status (observable)
export const sync = { configured: false, user: "", mustChange: false, state: "idle", error: null, lastSync: null, listeners: new Set() };
const setSync = (p) => {
  Object.assign(sync, p);
  for (const fn of sync.listeners) fn();
};
export const onSync = (fn) => (sync.listeners.add(fn), () => sync.listeners.delete(fn));

let api = null;
let tabsEnsured = false;
let lastAttempt = 0;

/** The web-app address (docs/config.js). */
export const serverUrl = () => (globalThis.APP_CONFIG?.API_URL ?? "").trim();

/** Saved session {token, user, mustChange} or null. */
export async function getCreds() {
  const c = (await kv.get("creds")) ?? null;
  return c?.token ? c : null;
}

const newApi = () => new AppsScriptApi(serverUrl(), async () => (await getCreds())?.token ?? "");

/** Signs in with the server. Saves the session. Throws an Arabic message. */
export async function login(username, password) {
  if (!serverUrl()) throw new Error("لينك السيرفر مش متحدد. حطه في docs/config.js.");
  if (!String(username).trim() || !password) throw new Error("اكتب اسم الدخول والباسورد.");
  let r;
  try {
    r = await new AppsScriptApi(serverUrl(), async () => "").login(String(username).trim(), String(password));
  } catch (e) {
    throw new Error(explainSyncError(e));
  }
  await kv.set("creds", r);
  api = null;
  tabsEnsured = false;
  setSync({ configured: true, user: r.user, mustChange: r.mustChange, error: null });
}

/** Signs out of this device. The data stays on the device. */
export async function logout() {
  await kv.del("creds");
  api = null;
  tabsEnsured = false;
  setSync({ configured: false, user: "", mustChange: false, error: null });
}

/** Changes the username and password on the server; the session is renewed. Throws an Arabic message. */
export async function changeCredentials({ old, username, password }) {
  try {
    const r = await newApi().changePassword({ old, username, password });
    await kv.set("creds", r);
    setSync({ mustChange: false, user: r.user });
    return r.user;
  } catch (e) {
    throw new Error(explainSyncError(e));
  }
}

/** Runs one sync. Never throws: the outcome is reflected in `sync`. Skipped while busy or within `minGapMs` unless forced. */
export async function syncNow({ force = false, minGapMs = 15000 } = {}) {
  if (sync.state === "syncing") return null;
  if (!force && Date.now() - lastAttempt < minGapMs) return null;
  const creds = await getCreds();
  if (!creds || !serverUrl()) return setSync({ configured: false }), null;
  lastAttempt = Date.now();
  setSync({ configured: true, state: "syncing", error: null });
  try {
    api ??= newApi();
    const r = await runSync(store, api, { ensureTabs: !tabsEnsured });
    tabsEnsured = true;
    const at = new Date().toISOString();
    await kv.set("last_sync", at);
    setSync({ state: "idle", lastSync: at, error: null });
    return r;
  } catch (e) {
    if (e?.code === "AUTH") {
      // session expired or the password was changed on another device: back to the login page (data stays)
      await kv.del("creds");
      api = null;
      setSync({ configured: false, state: "idle", error: explainSyncError(e) });
      return null;
    }
    setSync({ state: "error", error: explainSyncError(e) });
    return null;
  }
}

/** Starts the automatic triggers: launch, return to the app, network back, every 5 minutes, 8 s after local edits. */
export function startAutoSync() {
  let editTimer;
  store.subscribe(() => {
    if (!sync.configured || sync.state === "syncing") return;
    clearTimeout(editTimer);
    if (store.countDirty() > 0) editTimer = setTimeout(() => syncNow({ minGapMs: 5000 }), 8000);
  });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && syncNow({ minGapMs: 30000 }));
  window.addEventListener("online", () => syncNow({ minGapMs: 5000 }));
  setInterval(() => document.visibilityState === "visible" && syncNow({ minGapMs: 120000 }), 5 * 60 * 1000);
  syncNow({ force: true });
}

// ------------------------------------------------------------------ notifications (no native push)
export const notificationsSupported = () => "Notification" in window;
export const notificationsAllowed = () => notificationsSupported() && Notification.permission === "granted";

/** Asks the browser for permission. Returns "granted" | "denied" | "default" | "unsupported". */
export async function enableNotifications() {
  if (!notificationsSupported()) return "unsupported";
  const p = await Notification.requestPermission();
  if (p === "granted") await refreshAgenda();
  return p;
}

/** Shows one notification through the service worker (works on Android and iOS home-screen apps). */
export async function showNotification(title, body, tag) {
  const reg = await navigator.serviceWorker?.ready;
  if (reg) return reg.showNotification(title, { body, tag, icon: "./icons/icon-192.png", badge: "./icons/icon-192.png", dir: "rtl", lang: "ar" });
  return new Notification(title, { body, tag, dir: "rtl", lang: "ar" });
}

/**
 * Rebuilds the agenda (what to notify and when), hands it to the service worker through IndexedDB so periodic
 * background sync can use it, and shows anything that came due while the app was closed (once).
 */
export async function refreshAgenda() {
  const now = Date.now();
  const WINDOW = 36 * 3600 * 1000;
  const fresh = planAgenda(reminderInput(store)).map((a) => ({ ...a, at: a.at.getTime() }));
  // Keep items that came due recently: the service worker (and the next app launch) shows them if not shown yet.
  const old = (await kv.get("agenda")) ?? [];
  const keep = old.filter((a) => a.at <= now && a.at > now - WINDOW && !fresh.some((f) => f.id === a.id));
  const agenda = [...keep, ...fresh];
  await kv.set("agenda", agenda);
  if (!notificationsAllowed()) return;
  const shown = new Set((await kv.get("shown")) ?? []);
  for (const a of agenda) {
    if (a.at <= now && a.at > now - WINDOW && !shown.has(a.id)) {
      shown.add(a.id);
      await showNotification(a.title, a.body, a.id).catch(() => {});
    }
  }
  await kv.set("shown", [...shown].slice(-300));
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.periodicSync) await reg.periodicSync.register("reminders", { minInterval: 12 * 3600 * 1000 });
  } catch {
    /* not supported / not allowed: the other routes still work */
  }
}

/** Debounced agenda refresh after data changes. */
export function watchAgenda() {
  let t;
  store.subscribe(() => {
    clearTimeout(t);
    t = setTimeout(() => refreshAgenda().catch(() => {}), 2500);
  });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refreshAgenda().catch(() => {}));
  refreshAgenda().catch(() => {});
}

// ------------------------------------------------------------------ backup
/** Whole local database as JSON text (a safety copy the person can keep). */
export const exportBackup = () => JSON.stringify({ app: "saintsapp", version: 2, exportedAt: new Date().toISOString(), data: store.snapshot() });

/** Replaces the local data with a backup; everything is marked dirty so the next sync pushes it. */
export function importBackup(text) {
  const j = JSON.parse(text);
  if (j.app !== "saintsapp" || !j.data) throw new Error("ده مش ملف نسخة احتياطية من التطبيق.");
  store.batch(() => {
    for (const name of Object.keys(store.t)) {
      store.t[name].clear();
      for (const r of j.data[name] ?? []) store.t[name].set(String(r[name === "settings" ? "key" : "id"]), { ...r, dirty: 1 });
    }
  });
}
