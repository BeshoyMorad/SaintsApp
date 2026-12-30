import { Store } from "../docs/js/store.js";
import { createSaint, saveFeast, createPerson, addReservation } from "../docs/js/ops.js";
import { SYNC_TABLES, toSheet } from "../docs/js/mapping.js";

/** In-memory Google Sheet implementing the SheetsApi interface. */
export class FakeSheets {
  constructor() {
    this.tabs = new Map();
    this.calls = [];
  }
  async ensureTabs(tabs) {
    this.calls.push("ensureTabs");
    for (const t of tabs) if (!this.tabs.has(t.name)) this.tabs.set(t.name, [t.headers]);
  }
  async readAll(names) {
    this.calls.push("readAll");
    return Object.fromEntries(names.map((n) => [n, structuredClone(this.tabs.get(n) ?? [])]));
  }
  async updateRows(u) {
    this.calls.push("updateRows");
    for (const x of u) {
      const rows = this.tabs.get(x.tab);
      rows[x.row - 1] = x.values;
    }
  }
  async appendRows(tab, rows) {
    this.calls.push("appendRows");
    this.tabs.get(tab).push(...rows);
  }
  /** Rows of a tab as objects keyed by header. */
  objects(tab) {
    const [h, ...rest] = this.tabs.get(tab);
    return rest.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
  }
}

let tick = 0;
/** A store with a deterministic clock (each call advances one second) and a small data set. */
export function freshStore() {
  const s = new Store();
  const base = Date.UTC(2026, 0, 1);
  s.now = () => new Date(base + ++tick * 1000).toISOString();
  return s;
}

export function seeded() {
  const s = freshStore();
  const a = createSaint(s, { name: "مارجرجس" });
  const b = createSaint(s, { name: "مارمينا" });
  const c = createSaint(s, { name: "الأنبا أنطونيوس" });
  saveFeast(s, { saintId: a.id, calendar: "coptic", month: 8, day: 23, label: "تذكار" });
  saveFeast(s, { saintId: b.id, calendar: "gregorian", month: 11, day: 24, label: "" });
  const p1 = createPerson(s, { name: "بيتر", phone: "0100" });
  const p2 = createPerson(s, { name: "مريم" });
  const p3 = createPerson(s, { name: "يوسف" });
  addReservation(s, a.id, p1.id, 2);
  addReservation(s, a.id, p2.id, 1);
  addReservation(s, a.id, p3.id, 1);
  return { s, a, b, c, p1, p2, p3 };
}
export { SYNC_TABLES, toSheet };
