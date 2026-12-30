// Two-way sync, row level, last-writer-wins on updated_at.
//  1. make sure every tab exists  2. pull + merge  3. push rows still marked dirty.
// Rows typed by hand in the sheet are accepted: a blank id / updated_at is filled in and written back.
import { SYNC_TABLES, fromSheet, toSheet } from "./mapping.js";
import { newId } from "./store.js";
import { refreshAlerts } from "./ops.js";

const norm = (v) => (v === null || v === undefined ? "" : String(v));
const isBlank = (r) => r.every((v) => v === undefined || v === null || v === "");

function parseRow(t, header, raw) {
  const o = {};
  for (const col of t.cols) {
    const i = header.indexOf(col.name);
    o[col.name] = fromSheet(i >= 0 ? raw[i] : undefined, col.type);
  }
  return o;
}

/**
 * @param store Store
 * @param api   {ensureTabs, readAll, updateRows, appendRows}
 * @returns {pulled, updated, added}
 */
export async function runSync(store, api, opts = {}) {
  const result = { pulled: 0, updated: 0, added: 0 };
  if (opts.ensureTabs !== false) await api.ensureTabs(SYNC_TABLES.map((t) => ({ name: t.name, headers: t.cols.map((c) => c.name) })));
  const remote = await api.readAll(SYNC_TABLES.map((t) => t.name));
  const rowIndex = new Map();
  const headerFix = [];
  let changed = false;

  // ---------- pull ----------
  for (const t of SYNC_TABLES) {
    const rows = remote[t.name] ?? [];
    const header = (rows[0] ?? []).map(String);
    const idx = new Map();
    rowIndex.set(t.name, idx);
    if (!header.includes(t.pk)) {
      headerFix.push({ tab: t.name, row: 1, values: t.cols.map((c) => c.name) });
      continue;
    }
    const local = store.t[t.name];
    const names = t.cols.map((c) => c.name);
    const sets = names.filter((n) => n !== t.pk);

    for (let r = 1; r < rows.length; r++) {
      if (isBlank(rows[r])) continue;
      const row = parseRow(t, header, rows[r]);
      let forceDirty = false;
      if (String(row[t.pk]) === "") {
        if (t.pk === "key") continue;
        row[t.pk] = newId();
        forceDirty = true;
      }
      if (row.updated_at === "") {
        row.updated_at = store.now();
        forceDirty = true;
      }
      const pk = String(row[t.pk]);
      idx.set(pk, r + 1);
      const cur = local.get(pk);
      if (!cur) {
        local.set(pk, { ...row, dirty: forceDirty ? 1 : 0 });
        result.pulled++;
        changed = true;
      } else if (String(row.updated_at) > String(cur.updated_at)) {
        Object.assign(cur, row, { dirty: forceDirty ? 1 : 0 });
        result.pulled++;
        changed = true;
      } else if (String(row.updated_at) < String(cur.updated_at)) {
        if (!cur.dirty) cur.dirty = 1;
      } else {
        // Same timestamp: identical = in sync; different = a hand edit in the sheet, accept and stamp it.
        const same = sets.every((n) => norm(row[n]) === norm(cur[n]));
        if (same) {
          if (cur.dirty) cur.dirty = 0;
        } else {
          row.updated_at = store.now();
          Object.assign(cur, row, { dirty: 1 });
          result.pulled++;
          changed = true;
        }
      }
    }
  }

  // ---------- push ----------
  const updates = [...headerFix];
  const appends = new Map();
  const pushed = [];
  for (const t of SYNC_TABLES) {
    const idx = rowIndex.get(t.name);
    for (const row of store.all(t.name).filter((r) => r.dirty)) {
      const pk = String(row[t.pk]);
      const values = t.cols.map((c) => toSheet(row[c.name]));
      const at = idx.get(pk);
      if (at !== undefined) {
        updates.push({ tab: t.name, row: at, values });
        result.updated++;
      } else {
        if (!appends.has(t.name)) appends.set(t.name, []);
        appends.get(t.name).push(values);
        result.added++;
      }
      pushed.push({ table: t.name, pk, updatedAt: String(row.updated_at) });
    }
  }
  if (updates.length) await api.updateRows(updates);
  for (const [tab, rows] of appends) await api.appendRows(tab, rows);

  // Mark clean only if the row was not edited again while we were talking to Google.
  for (const p of pushed) {
    const cur = store.get(p.table, p.pk);
    if (cur && String(cur.updated_at) === p.updatedAt) cur.dirty = 0;
  }
  if (result.pulled > 0 || pushed.length > 0) refreshAlerts(store);
  if (changed || pushed.length) store.emit();
  return result;
}

/** Read-only load of the sheet into an (empty) store: used by the scheduled notification job. */
export async function pullOnly(store, api) {
  const remote = await api.readAll(SYNC_TABLES.map((t) => t.name));
  for (const t of SYNC_TABLES) {
    const rows = remote[t.name] ?? [];
    const header = (rows[0] ?? []).map(String);
    if (!header.includes(t.pk)) continue;
    for (let r = 1; r < rows.length; r++) {
      if (isBlank(rows[r])) continue;
      const row = parseRow(t, header, rows[r]);
      if (String(row[t.pk]) !== "") store.t[t.name].set(String(row[t.pk]), { ...row, dirty: 0 });
    }
  }
}
