// A small in-memory imitation of the Google Apps Script runtime, enough to run apps-script/Code.gs unchanged.
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createHash, createHmac, randomUUID } from "node:crypto";

/** Cell behaviour of Sheets' setValues (USER_ENTERED): a leading ' marks text; numeric-looking text becomes a number. */
function parseEntered(v) {
  if (typeof v !== "string") return v;
  if (v.startsWith("'")) return v.slice(1);
  if (v.startsWith("=")) return `#FORMULA(${v})`; // would have been executed: tests fail loudly if this ever shows up
  if (v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return v;
}

class Sheet {
  constructor(name) {
    this.name = name;
    this.rows = []; // array of arrays
    this.rtl = false;
    this.frozen = 0;
    this.formats = new Map(); // column (1-based) -> "@"
  }
  setRightToLeft(v) { this.rtl = v; }
  setFrozenRows(n) { this.frozen = n; }
  getLastRow() { let n = this.rows.length; while (n > 0 && this.rows[n - 1].every((c) => c === "" || c === undefined)) n--; return n; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return Math.max(1000, this.rows.length); }
  getRange(row, col, nr = 1, nc = 1) {
    const sh = this;
    return {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => sh.rows[row - 1 + i]?.[col - 1 + j] ?? "")),
      setValues: (vals) => {
        if (vals.length !== nr || vals.some((r) => r.length !== nc)) throw new Error(`setValues: expected ${nr}x${nc}`);
        vals.forEach((r, i) => r.forEach((v, j) => {
          const rr = (sh.rows[row - 1 + i] ??= []);
          while (rr.length < col - 1 + j) rr.push("");
          rr[col - 1 + j] = sh.formats.has(col + j) && typeof v === "string" ? v.replace(/^'/, "") : parseEntered(v);
        }));
      },
      setNumberFormat: (f) => { for (let j = 0; j < nc; j++) sh.formats.set(col + j, f); },
    };
  }
}

/** Loads Code.gs into an isolated context with the mocked services. */
export function createGas({ email = "owner@example.com", sheets = {} } = {}) {
  const book = new Map(Object.entries(sheets));
  const props = new Map();
  const cache = new Map();
  const triggers = [];
  const mails = [];
  const fetches = [];
  const logs = [];
  const bytesOf = (s) => Array.from(Buffer.from(s, "utf8"), (b) => (b > 127 ? b - 256 : b));

  const ctx = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => book.get(n) ?? null,
        insertSheet: (n) => { const s = new Sheet(n); book.set(n, s); return s; },
        getSpreadsheetTimeZone: () => "Africa/Cairo",
      }),
      flush: () => {},
    },
    ContentService: { createTextOutput: (text) => ({ text, setMimeType() { return this; } }), MimeType: { JSON: "json" } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k) }) },
    Utilities: {
      getUuid: () => randomUUID(),
      Charset: { UTF_8: "utf8" },
      DigestAlgorithm: { SHA_256: "sha256" },
      computeHmacSha256Signature: (value, key) => Array.from(createHmac("sha256", String(key)).update(String(value)).digest(), (b) => (b > 127 ? b - 256 : b)),
      computeDigest: (alg, s) => Array.from(createHash("sha256").update(String(s)).digest(), (b) => (b > 127 ? b - 256 : b)),
      formatDate: (d, tz, fmt) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
        if (fmt !== "yyyy-MM-dd") throw new Error("mock supports yyyy-MM-dd only");
        return `${p.year}-${p.month}-${p.day}`;
      },
      newBlob: (s) => ({ getBytes: () => bytesOf(s) }),
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString("base64"),
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (fn) => {
        const t = { getHandlerFunction: () => fn, spec: [] };
        const chain = { timeBased: () => chain, everyDays: (n) => (t.spec.push(["everyDays", n]), chain), atHour: (h) => (t.spec.push(["atHour", h]), chain), create: () => (triggers.push(t), t) };
        return chain;
      },
    },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }) },
    UrlFetchApp: { fetch: (url, opts) => (fetches.push({ url, ...opts }), { getResponseCode: () => 200 }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => email }) },
    Logger: { log: (m) => logs.push(String(m)) },
    JSON, Math, Object, Array, String, Number, Date, Error, isNaN, parseInt,
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8"), ctx, { filename: "Code.gs" });

  /** Sends a POST like the web app receives it. Returns the parsed JSON answer. */
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: typeof body === "string" ? body : JSON.stringify(body) } }).text);
  /** fetch() replacement that calls doPost (what the browser would reach through script.google.com). */
  const fetchFn = async (_url, init) => {
    const text = ctx.doPost({ postData: { contents: init.body } }).text;
    return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
  };
  /** Logs in with the default (or given) credentials and returns the session token. */
  const login = (username = "admin", password = "12345678") => post({ action: "login", username, password }).token;
  return { ctx, book, props, cache, triggers, mails, fetches, logs, post, fetchFn, login };
}
