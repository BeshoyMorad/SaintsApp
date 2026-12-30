// Google Sheets v4 REST client (the only thing the sync engine needs from Google).
export class SheetsHttpError extends Error {
  constructor(status, body) {
    super(`Sheets API ${status}: ${String(body).slice(0, 300)}`);
    this.status = status;
    this.body = body;
  }
}

const BASE = "https://sheets.googleapis.com/v4/spreadsheets";
const q = (tab) => `'${tab.replace(/'/g, "''")}'`;
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export class GoogleSheetsApi {
  constructor(spreadsheetId, token, fetchFn = (...a) => fetch(...a)) {
    this.id = spreadsheetId;
    this.token = token;
    // wrapped: window.fetch throws "Illegal invocation" when called as a method of another object
    this.fetch = (...a) => fetchFn(...a);
  }

  async call(path, init = {}) {
    const res = await this.fetch(`${BASE}/${this.id}${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    if (!res.ok) throw new SheetsHttpError(res.status, text);
    return text ? JSON.parse(text) : {};
  }

  /** Creates missing tabs (right-to-left, frozen header) and writes their header row. */
  async ensureTabs(tabs) {
    const meta = await this.call("?fields=sheets.properties.title");
    const have = new Set((meta.sheets ?? []).map((s) => s.properties.title));
    const missing = tabs.filter((t) => !have.has(t.name));
    if (!missing.length) return;
    await this.call(":batchUpdate", { method: "POST", body: { requests: missing.map((t) => ({ addSheet: { properties: { title: t.name, rightToLeft: true, gridProperties: { frozenRowCount: 1 } } } })) } });
    await this.call("/values:batchUpdate", { method: "POST", body: { valueInputOption: "RAW", data: missing.map((t) => ({ range: `${q(t.name)}!A1`, values: [t.headers] })) } });
  }

  /** Rows (header included) of every tab, A:Z. */
  async readAll(tabs) {
    const ranges = tabs.map((t) => `ranges=${encodeURIComponent(`${q(t)}!A:Z`)}`).join("&");
    const res = await this.call(`/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS`);
    const out = {};
    tabs.forEach((t, i) => (out[t] = res.valueRanges?.[i]?.values ?? []));
    return out;
  }

  /** Overwrites whole rows; `row` is the 1-based sheet row. */
  async updateRows(updates) {
    for (const part of chunk(updates, 300))
      await this.call("/values:batchUpdate", { method: "POST", body: { valueInputOption: "RAW", data: part.map((u) => ({ range: `${q(u.tab)}!A${u.row}`, values: [u.values] })) } });
  }

  async appendRows(tab, rows) {
    for (const part of chunk(rows, 400)) await this.call(`/values/${encodeURIComponent(`${q(tab)}!A1`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: "POST", body: { values: part } });
  }
}

/** Arabic explanation of a sync failure. */
export function explainSyncError(e) {
  const msg = String(e?.message ?? e);
  if (e instanceof SheetsHttpError) {
    if (e.status === 403) return "الشيت مش مشارَك مع إيميل الـ Service Account (أو Sheets API مش مفعّل). شارك الشيت مع الإيميل كـ Editor.";
    if (e.status === 404) return "مش لاقي الشيت. اتأكد من الرابط.";
    if (e.status === 429) return "Google طلب الانتظار شوية (كتير من الطلبات). جرّب بعد دقيقة.";
    return `Google رجّع خطأ ${e.status}.`;
  }
  if (e?.name === "TokenError") {
    if (/invalid_grant/.test(String(e.body))) return "المفتاح مش مقبول (ممكن يكون اتحذف أو ساعة الجهاز غلط).";
    return "فشل تسجيل الدخول لـ Google. اتأكد من ملف المفتاح.";
  }
  if (e instanceof TypeError || /Failed to fetch|NetworkError|Load failed/i.test(msg)) return "مفيش اتصال بالإنترنت (أو المتصفح منع الطلب). تأكد من النت وجرّب تاني.";
  return msg;
}
