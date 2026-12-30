// Which tables are mirrored to Google Sheets (one tab each) and how each column is typed.
// Column ORDER is the sheet's column order. Same tabs/columns as the previous (React Native) version,
// so the existing production sheet keeps working unchanged.
const c = (name, type = "text") => ({ name, type });
const common = [c("updated_at"), c("deleted", "int")];

export const SYNC_TABLES = [
  { name: "saints", pk: "id", cols: [c("id"), c("no", "int"), c("name"), c("notes"), c("ext_burgundy", "int"), c("ext_white", "int"), c("ext_low_threshold", "intnull"), c("needs_purchase", "int"), c("active", "int"), ...common] },
  { name: "feasts", pk: "id", cols: [c("id"), c("saint_id"), c("calendar"), c("month", "int"), c("day", "int"), c("label"), ...common] },
  { name: "people", pk: "id", cols: [c("id"), c("name"), c("phone"), c("notes"), ...common] },
  { name: "reservations", pk: "id", cols: [c("id"), c("saint_id"), c("person_id"), c("qty", "int"), c("created_at"), c("status"), c("note"), ...common] },
  { name: "payments", pk: "id", cols: [c("id"), c("reservation_id"), c("person_id"), c("amount", "int"), c("paid_at"), c("note"), ...common] },
  { name: "events", pk: "id", cols: [c("id"), c("saint_id"), c("date"), c("note"), c("deduct_stock", "int"), ...common] },
  { name: "allocations", pk: "id", cols: [c("id"), c("event_id"), c("reservation_id"), c("person_id"), c("saint_id"), c("color"), c("qty", "int"), ...common] },
  { name: "inventory_log", pk: "id", cols: [c("id"), c("ts"), c("scope"), c("saint_id"), c("color"), c("delta", "int"), c("reason"), c("event_id"), ...common] },
  { name: "shopping_list", pk: "id", cols: [c("id"), c("kind"), c("saint_id"), c("reason"), c("created_at"), c("resolved", "int"), ...common] },
  { name: "settings", pk: "key", cols: [c("key"), c("value"), c("updated_at")] },
];

/** Default values for columns that a freshly created row may omit. */
export function blankRow(table) {
  const t = SYNC_TABLES.find((x) => x.name === table);
  const o = {};
  for (const col of t.cols) o[col.name] = col.type === "text" ? "" : col.type === "intnull" ? null : 0;
  return o;
}

/** Sheet cell -> typed value. */
export function fromSheet(v, type) {
  const empty = v === undefined || v === null || v === "";
  if (type === "text") return empty ? "" : String(v);
  if (empty) return type === "intnull" ? null : 0;
  const n = Number(v);
  return Number.isNaN(n) ? (type === "intnull" ? null : 0) : Math.trunc(n);
}

/** Database value -> sheet cell. */
export function toSheet(v) {
  if (v === undefined || v === null) return "";
  return typeof v === "number" ? v : String(v);
}
