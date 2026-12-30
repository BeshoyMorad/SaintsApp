// All business operations over the Store: saints, feasts, stock, shopping alerts, queues, payments, distribution.
import { rankQueue } from "./allocation.js";
import { DEFAULT_SUIT_PRICE, suitsOrdered, amountDue, balance } from "./payments.js";

export const COLOR_AR = { burgundy: "نبيتي", white: "أبيض" };
export const COLORS = ["burgundy", "white"];
const pad = (n) => String(n).padStart(2, "0");
export const localDateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ---------------------------------------------------------------- settings
/** Settings with defaults (a fresh install has no rows yet). */
export function getSettings(s) {
  const m = new Map(s.live("settings").map((r) => [r.key, r.value]));
  const num = (k, d) => {
    const n = parseInt(m.get(k) ?? "", 10);
    return Number.isNaN(n) ? d : n;
  };
  return {
    feast_lead_days: m.get("feast_lead_days") ?? "7,1",
    notify_time: m.get("notify_time") ?? "09:00",
    internal_burgundy: num("internal_burgundy", 0),
    internal_white: num("internal_white", 0),
    internal_low_burgundy: num("internal_low_burgundy", 5),
    internal_low_white: num("internal_low_white", 5),
    ext_low_default: num("ext_low_default", 2),
    suit_price: num("suit_price", DEFAULT_SUIT_PRICE),
  };
}

export function setSetting(s, key, value) {
  const v = String(value);
  if (s.get("settings", key)) s.update("settings", key, { value: v });
  else s.insert("settings", { key, value: v });
}

// ---------------------------------------------------------------- saints & feasts
/** Live saints in church order. */
export const listSaints = (s) => s.live("saints").sort((a, b) => a.no - b.no);
export const getSaint = (s, id) => {
  const r = s.get("saints", id);
  return r && !r.deleted ? r : null;
};

export function createSaint(s, { name, notes = "" }) {
  const no = Math.max(0, ...s.all("saints").map((x) => x.no)) + 1;
  return s.insert("saints", { name: name.trim(), notes: notes.trim(), no, active: 1 });
}

export const updateSaint = (s, id, { name, notes }) => s.update("saints", id, { name: name.trim(), notes: notes.trim() });

/** Soft-deletes a saint with its feasts, cancels its waiting reservations and closes its shopping items. */
export function deleteSaint(s, id) {
  s.batch(() => {
    s.remove("saints", id);
    for (const f of s.live("feasts").filter((x) => x.saint_id === id)) s.remove("feasts", f.id);
    for (const r of s.live("reservations").filter((x) => x.saint_id === id && x.status === "waiting")) s.update("reservations", r.id, { status: "cancelled" });
    for (const q of s.live("shopping_list").filter((x) => x.saint_id === id && !x.resolved)) s.update("shopping_list", q.id, { resolved: 1 });
  });
}

export const listFeasts = (s, saintId) => s.live("feasts").filter((f) => f.saint_id === saintId).sort((a, b) => a.calendar.localeCompare(b.calendar) || a.month - b.month || a.day - b.day);

/** All feasts of live saints, with the saint's name. */
export function listFeastsWithSaint(s) {
  const names = new Map(s.live("saints").map((x) => [x.id, x.name]));
  return s.live("feasts").filter((f) => names.has(f.saint_id)).map((f) => ({ ...f, saint_name: names.get(f.saint_id) }));
}

export function saveFeast(s, { id, saintId, calendar, month, day, label = "" }) {
  const f = { calendar, month, day, label: label.trim() };
  return id ? s.update("feasts", id, f) : s.insert("feasts", { saint_id: saintId, ...f });
}
export const deleteFeast = (s, id) => s.remove("feasts", id);

// ---------------------------------------------------------------- stock (append-only log + cached counts)
function applyExternal(s, saintId, color, delta, reason, eventId) {
  const saint = getSaint(s, saintId);
  if (!saint) return;
  const col = color === "burgundy" ? "ext_burgundy" : "ext_white";
  const next = Math.max(0, saint[col] + delta);
  const applied = next - saint[col];
  if (applied === 0) return;
  s.update("saints", saintId, { [col]: next });
  s.insert("inventory_log", { ts: s.now(), scope: "external", saint_id: saintId, color, delta: applied, reason, event_id: eventId ?? "" });
}

function applyInternal(s, color, delta, reason, eventId) {
  const key = `internal_${color}`;
  const cur = getSettings(s)[key];
  const next = Math.max(0, cur + delta);
  const applied = next - cur;
  if (applied === 0) return;
  setSetting(s, key, next);
  s.insert("inventory_log", { ts: s.now(), scope: "internal", saint_id: "", color, delta: applied, reason, event_id: eventId ?? "" });
}

/**
 * Keeps the shopping list in step with stock. Only "tracked" items (those that ever had a stock entry) are checked,
 * so a fresh install with all-zero stock does not flood the list. Auto rows resolve themselves when restocked.
 */
export function syncAlerts(s) {
  const st = getSettings(s);
  const open = s.live("shopping_list").filter((r) => !r.resolved);
  const key = (kind, sid) => `${kind}:${sid ?? ""}`;
  const openKeys = new Set(open.map((r) => key(r.kind, r.saint_id)));
  const want = new Set();
  const ensure = (kind, sid) => {
    const k = key(kind, sid);
    want.add(k);
    if (!openKeys.has(k)) {
      s.insert("shopping_list", { kind, saint_id: sid ?? "", reason: "auto", created_at: s.now() });
      openKeys.add(k);
    }
  };
  const log = s.live("inventory_log");
  for (const color of COLORS) {
    const tracked = log.some((l) => l.scope === "internal" && l.color === color);
    if (tracked && st[`internal_${color}`] <= st[`internal_low_${color}`]) ensure(`internal_${color}`, "");
  }
  const withLog = new Set(log.filter((l) => l.saint_id).map((l) => l.saint_id));
  for (const sa of listSaints(s)) {
    if (!sa.active || !withLog.has(sa.id)) continue;
    const threshold = sa.ext_low_threshold ?? st.ext_low_default;
    if (sa.ext_burgundy + sa.ext_white <= threshold) ensure("saint_external", sa.id);
  }
  for (const r of open) if (r.reason === "auto" && !want.has(key(r.kind, r.saint_id))) s.update("shopping_list", r.id, { resolved: 1 });
  const needs = new Set(s.live("shopping_list").filter((q) => q.kind === "saint_external" && !q.resolved).map((q) => q.saint_id));
  for (const sa of listSaints(s)) if ((needs.has(sa.id) ? 1 : 0) !== sa.needs_purchase) s.update("saints", sa.id, { needs_purchase: needs.has(sa.id) ? 1 : 0 });
}

export const refreshAlerts = (s) => s.batch(() => syncAlerts(s));

export function adjustExternal(s, saintId, color, delta, reason = "adjust") {
  s.batch(() => {
    applyExternal(s, saintId, color, delta, reason, null);
    syncAlerts(s);
  });
}
export function adjustInternal(s, color, delta, reason = "adjust") {
  s.batch(() => {
    applyInternal(s, color, delta, reason, null);
    syncAlerts(s);
  });
}

// ---------------------------------------------------------------- people
/** Live people sorted by name. */
export const listPeople = (s) => s.live("people").sort((a, b) => a.name.localeCompare(b.name, "ar"));
export const createPerson = (s, { name, phone = "", notes = "" }) => s.insert("people", { name: name.trim(), phone: phone.trim(), notes: notes.trim() });
export const updatePerson = (s, id, { name, phone = "", notes = "" }) => s.update("people", id, { name: name.trim(), phone: phone.trim(), notes: notes.trim() });

/** Soft-deletes a person and cancels their waiting reservations (payments stay in the ledger). */
export function deletePerson(s, id) {
  s.batch(() => {
    s.remove("people", id);
    for (const r of s.live("reservations").filter((x) => x.person_id === id && x.status === "waiting")) s.update("reservations", r.id, { status: "cancelled" });
  });
}

// ---------------------------------------------------------------- reservations
/** Indexes of suits taken and money paid per reservation. */
function sums(s) {
  const taken = new Map();
  for (const a of s.live("allocations")) taken.set(a.reservation_id, (taken.get(a.reservation_id) ?? 0) + a.qty);
  const paid = new Map();
  for (const p of s.live("payments")) paid.set(p.reservation_id, (paid.get(p.reservation_id) ?? 0) + p.amount);
  return { taken, paid };
}

/** Waiting queue of a saint in reservation order, with suits taken so far and money paid. */
export function listQueue(s, saintId) {
  const { taken, paid } = sums(s);
  const people = new Map(s.live("people").map((p) => [p.id, p]));
  return s
    .live("reservations")
    .filter((r) => r.saint_id === saintId && r.status === "waiting" && people.has(r.person_id))
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
    .map((r) => ({ ...r, person_name: people.get(r.person_id).name, taken: taken.get(r.id) ?? 0, paid: paid.get(r.id) ?? 0 }));
}

/** saintId -> suits waiting. */
export function queueCounts(s) {
  const m = new Map();
  for (const r of s.live("reservations")) if (r.status === "waiting") m.set(r.saint_id, (m.get(r.saint_id) ?? 0) + r.qty);
  return m;
}

/** personId -> sortable key of the last suit they received (event date, then the time it was recorded). Missing = never. */
export function lastReceivedByPerson(s) {
  const day = new Map(s.live("events").map((e) => [e.id, e.date ?? ""]));
  const m = new Map();
  for (const a of s.live("allocations")) {
    const k = `${day.get(a.event_id) ?? ""}|${a.updated_at ?? ""}`;
    if (k > (m.get(a.person_id) ?? "")) m.set(a.person_id, k);
  }
  return m;
}

/** The date part ("YYYY-MM-DD") of a lastReceived key, or "". */
export const lastReceivedDate = (key) => (key ? key.split("|")[0] : "");

/** A saint's waiting reservations in turn order (fewest suits received first; first = next), each with `lastDate` (for display). */
export function listQueueByTurn(s, saintId) {
  const last = lastReceivedByPerson(s);
  const received = receivedByPerson(s);
  const q = listQueue(s, saintId);
  const byId = new Map(q.map((r) => [r.id, r]));
  return rankQueue(q.map((r) => ({ reservationId: r.id, personId: r.person_id, createdAt: r.created_at })), received).map((c) => ({ ...byId.get(c.reservationId), lastDate: lastReceivedDate(last.get(c.personId)), received: received.get(c.personId) ?? 0 }));
}

/** personId -> suits received in the past. */
export function receivedByPerson(s) {
  const m = new Map();
  for (const a of s.live("allocations")) m.set(a.person_id, (m.get(a.person_id) ?? 0) + a.qty);
  return m;
}

/** Adds to the person's existing waiting reservation for this saint, or creates one. */
export function addReservation(s, saintId, personId, qty = 1) {
  const ex = s.live("reservations").find((r) => r.saint_id === saintId && r.person_id === personId && r.status === "waiting");
  if (ex) s.update("reservations", ex.id, { qty: ex.qty + qty });
  else s.insert("reservations", { saint_id: saintId, person_id: personId, qty, created_at: s.now(), status: "waiting" });
}

/** Changes the number of suits of a waiting reservation (1..99). */
export function setReservationQty(s, id, qty) {
  const r = s.get("reservations", id);
  if (!r || r.status !== "waiting") return;
  s.update("reservations", id, { qty: Math.max(1, Math.min(99, Math.trunc(qty))) });
}

/** Moves a waiting reservation to another person; if they already wait for this saint the suits are added to theirs. */
export function changeReservationPerson(s, id, personId) {
  const r = s.get("reservations", id);
  if (!r || r.status !== "waiting" || r.person_id === personId) return;
  s.batch(() => {
    const ex = s.live("reservations").find((x) => x.id !== id && x.saint_id === r.saint_id && x.person_id === personId && x.status === "waiting");
    if (ex) {
      s.update("reservations", ex.id, { qty: ex.qty + r.qty });
      s.update("reservations", id, { status: "cancelled", qty: 0 });
    } else s.update("reservations", id, { person_id: personId });
  });
}

export const cancelReservation = (s, id) => s.update("reservations", id, { status: "cancelled" });

// ---------------------------------------------------------------- payments
/** Every reservation of a person that has suits or money attached, newest first (with amounts). */
export function listPersonReservations(s, personId) {
  const { taken, paid } = sums(s);
  const price = getSettings(s).suit_price;
  const saints = new Map(s.live("saints").map((x) => [x.id, x.name]));
  return s
    .live("reservations")
    .filter((r) => r.person_id === personId && saints.has(r.saint_id))
    .map((r) => {
      const t = taken.get(r.id) ?? 0;
      const p = paid.get(r.id) ?? 0;
      const due = amountDue(suitsOrdered({ qty: r.qty, taken: t, status: r.status }), price);
      return { ...r, saint_name: saints.get(r.saint_id), taken: t, paid: p, due, ...balance(due, p) };
    })
    .filter((r) => r.status !== "cancelled" || r.taken > 0 || r.paid > 0)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

/** Per person: waiting suits and money owed (for the people list). */
export function personTotals(s) {
  const out = new Map();
  for (const p of s.live("people")) {
    const rs = listPersonReservations(s, p.id);
    out.set(p.id, {
      waiting: rs.filter((r) => r.status === "waiting").reduce((n, r) => n + r.qty, 0),
      due: rs.reduce((n, r) => n + r.due, 0),
      paid: rs.reduce((n, r) => n + r.paid, 0),
      remaining: rs.reduce((n, r) => n + r.remaining, 0),
    });
  }
  return out;
}

export const listPayments = (s, reservationId) => s.live("payments").filter((p) => p.reservation_id === reservationId).sort((a, b) => (a.paid_at + a.updated_at < b.paid_at + b.updated_at ? -1 : 1));

export function addPayment(s, { reservationId, personId, amount, note = "" }) {
  return s.insert("payments", { reservation_id: reservationId, person_id: personId, amount: Math.trunc(amount), paid_at: localDateStr(), note: note.trim() });
}
export const deletePayment = (s, id) => s.remove("payments", id);

// ---------------------------------------------------------------- distribution
/**
 * Records a distribution: an event, one allocation per suit, reservation qty -1 (fulfilled at 0), optional
 * stock deduction (external of this saint and/or internal), then refreshes the shopping alerts.
 * @param p {saintId, picks:[{reservationId, personId, color}], deductExternal, deductInternal}
 */
export function confirmDistribution(s, p) {
  s.batch(() => {
    const ev = s.insert("events", { saint_id: p.saintId, date: localDateStr(), deduct_stock: p.deductExternal || p.deductInternal ? 1 : 0 });
    const counts = { burgundy: 0, white: 0 };
    for (const pick of p.picks) {
      s.insert("allocations", { event_id: ev.id, reservation_id: pick.reservationId, person_id: pick.personId, saint_id: p.saintId, color: pick.color, qty: 1 });
      const r = s.get("reservations", pick.reservationId);
      const qty = r.qty - 1;
      s.update("reservations", r.id, { qty, status: qty <= 0 ? "fulfilled" : r.status });
      counts[pick.color]++;
    }
    for (const color of COLORS) {
      if (!counts[color]) continue;
      if (p.deductExternal) applyExternal(s, p.saintId, color, -counts[color], "use", ev.id);
      if (p.deductInternal) applyInternal(s, color, -counts[color], "use", ev.id);
    }
    syncAlerts(s);
  });
}

/** Recent distributions, newest first, with the number of suits given. */
export function listEvents(s, limit = 10) {
  const names = new Map(s.live("saints").map((x) => [x.id, x.name]));
  const n = new Map();
  for (const a of s.live("allocations")) n.set(a.event_id, (n.get(a.event_id) ?? 0) + a.qty);
  return s
    .live("events")
    .sort((a, b) => (a.date + a.updated_at < b.date + b.updated_at ? 1 : -1))
    .slice(0, limit)
    .map((e) => ({ ...e, saint_name: names.get(e.saint_id) ?? "", n: n.get(e.id) ?? 0 }));
}

// ---------------------------------------------------------------- shopping & log
/** Open shopping items, oldest first. */
export function listShopping(s) {
  const names = new Map(s.live("saints").map((x) => [x.id, x.name]));
  return s.live("shopping_list").filter((q) => !q.resolved).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((q) => ({ ...q, saint_name: names.get(q.saint_id) ?? null }));
}

export function resolveShopping(s, id) {
  s.batch(() => {
    s.update("shopping_list", id, { resolved: 1 });
    syncAlertsFlagsOnly(s);
  });
}

/** Clears needs_purchase on saints that have no open external item. */
function syncAlertsFlagsOnly(s) {
  const needs = new Set(s.live("shopping_list").filter((q) => q.kind === "saint_external" && !q.resolved).map((q) => q.saint_id));
  for (const sa of listSaints(s)) if (sa.needs_purchase && !needs.has(sa.id)) s.update("saints", sa.id, { needs_purchase: 0 });
}

/** Manually adds a saint to the shopping list or removes them. */
export function setSaintInShopping(s, saintId, on) {
  s.batch(() => {
    const open = s.live("shopping_list").filter((q) => q.kind === "saint_external" && q.saint_id === saintId && !q.resolved);
    if (on && open.length === 0) s.insert("shopping_list", { kind: "saint_external", saint_id: saintId, reason: "manual", created_at: s.now() });
    if (!on) for (const q of open) s.update("shopping_list", q.id, { resolved: 1 });
    s.update("saints", saintId, { needs_purchase: on ? 1 : 0 });
  });
}

/** Most recent stock movements, newest first. */
export function listLog(s, limit = 15) {
  const names = new Map(s.live("saints").map((x) => [x.id, x.name]));
  return s.live("inventory_log").sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, limit).map((l) => ({ ...l, saint_name: names.get(l.saint_id) ?? null }));
}
