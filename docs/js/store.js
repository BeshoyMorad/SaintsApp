// In-memory tables mirrored to IndexedDB. Every synced table is a Map(pk -> row); rows carry the sheet columns
// plus a local-only `dirty` flag (1 = changed here and not yet pushed to Google Sheets).
import { SYNC_TABLES, blankRow } from "./mapping.js";

/** Random id (crypto.randomUUID when available). */
export const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 3) | 8).toString(16);
  });

export class Store {
  /** @param persist {get(key), set(key, value)} async key/value storage (IndexedDB in the browser, a Map in tests). */
  constructor(persist = null) {
    this.persist = persist;
    this.t = Object.fromEntries(SYNC_TABLES.map((x) => [x.name, new Map()]));
    this.version = 0; // goes up on every change; screens re-render when it moves
    this.listeners = new Set();
    this.now = () => new Date().toISOString(); // replaceable in tests
    this._timer = null;
    this._quiet = 0;
  }

  /** Loads the saved snapshot (if any). */
  async load() {
    const snap = await this.persist?.get("data");
    if (snap) for (const name of Object.keys(this.t)) this.t[name] = new Map((snap[name] ?? []).map((r) => [String(r[pkOf(name)]), r]));
    this.version++;
  }

  /** Plain-JSON snapshot of all tables. */
  snapshot() {
    return Object.fromEntries(Object.entries(this.t).map(([n, m]) => [n, [...m.values()]]));
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Marks the data as changed: notifies screens and schedules a save. */
  emit() {
    if (this._quiet > 0) return;
    this.version++;
    for (const fn of this.listeners) fn();
    if (this.persist) {
      clearTimeout(this._timer);
      this._timer = setTimeout(() => this.flush(), 300);
    }
  }

  /** Writes the snapshot now. */
  async flush() {
    clearTimeout(this._timer);
    await this.persist?.set("data", this.snapshot());
  }

  /** Runs `fn` and emits once at the end (so a multi-row operation re-renders once). */
  batch(fn) {
    this._quiet++;
    try {
      return fn();
    } finally {
      this._quiet--;
      if (this._quiet === 0) this.emit();
    }
  }

  /** All rows of a table, including soft-deleted ones. */
  all(table) {
    return [...this.t[table].values()];
  }
  /** Live (not soft-deleted) rows. */
  live(table) {
    return this.all(table).filter((r) => !r.deleted);
  }
  get(table, id) {
    return this.t[table].get(String(id)) ?? null;
  }

  /** Creates a row with defaults, stamps it and marks it dirty. */
  insert(table, fields) {
    const pk = pkOf(table);
    const row = { ...blankRow(table), [pk]: fields[pk] ?? newId(), ...fields, updated_at: this.now(), dirty: 1 };
    this.t[table].set(String(row[pk]), row);
    this.emit();
    return row;
  }

  /** Changes fields of a row, stamps it and marks it dirty. Returns the row (or null if missing). */
  update(table, id, patch) {
    const row = this.get(table, id);
    if (!row) return null;
    Object.assign(row, patch, { updated_at: this.now(), dirty: 1 });
    this.emit();
    return row;
  }

  /** Soft delete (so the deletion reaches the sheet). */
  remove(table, id) {
    return this.update(table, id, { deleted: 1 });
  }

  /** Number of rows waiting to be pushed. */
  countDirty() {
    let n = 0;
    for (const t of SYNC_TABLES) for (const r of this.t[t.name].values()) if (r.dirty) n++;
    return n;
  }
}

/** Primary-key column of a table. */
export function pkOf(table) {
  return SYNC_TABLES.find((x) => x.name === table).pk;
}

/** IndexedDB-backed key/value persistence for the browser. */
export function idbPersist(dbName = "saintsapp") {
  let dbp = null;
  const open = () =>
    (dbp ??= new Promise((res, rej) => {
      const rq = indexedDB.open(dbName, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("kv");
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction("kv", mode);
      const r = fn(t.objectStore("kv"));
      t.oncomplete = () => res(r?.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    get: (k) => tx("readonly", (s) => s.get(k)),
    set: (k, v) => tx("readwrite", (s) => s.put(v, k)),
    del: (k) => tx("readwrite", (s) => s.delete(k)),
  };
}
