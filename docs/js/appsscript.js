// Client for the Apps Script web app (apps-script/Code.gs). The sheet is the database; the script reads and writes it.
// Same interface the sync engine already used: ensureTabs / readAll / updateRows / appendRows.

/** A failed call: `code` is "AUTH" (wrong access code), "LOCKED", "NETWORK", "HTTP" or "SERVER". */
export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export class AppsScriptApi {
  /**
   * @param url   the /exec address of the deployed web app
   * @param getCode async () => access code
   */
  constructor(url, getCode, fetchFn = (...a) => fetch(...a), timeoutMs = 45000) {
    this.url = url;
    this.getCode = getCode;
    // wrapped: window.fetch throws "Illegal invocation" when called as a method of another object
    this.fetch = (...a) => fetchFn(...a);
    this.timeoutMs = timeoutMs;
  }

  async call(body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    let res;
    try {
      // text/plain: Apps Script does not answer CORS preflight requests, and this keeps the request "simple".
      res = await this.fetch(this.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, code: await this.getCode() }), signal: ctl.signal });
    } catch (e) {
      throw new ApiError("NETWORK", e?.name === "AbortError" ? "السيرفر اتأخر في الرد" : "تعذّر الوصول للسيرفر");
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new ApiError("HTTP", `HTTP ${res.status}`, res.status);
    let j;
    try {
      j = await res.json();
    } catch {
      // Google sends an HTML page when the deployment is private or the URL is wrong
      throw new ApiError("SERVER", "الرد مش من السكريبت. اتأكد إن النشر Anyone وإن اللينك صحيح وبينتهي بـ /exec");
    }
    if (!j.ok) throw new ApiError(j.code ?? "SERVER", j.error ?? "خطأ في السيرفر");
    return j;
  }

  /** Checks the address and the access code. Resolves with the server's API version. */
  async ping() {
    return (await this.call({ action: "ping" })).api;
  }
  async ensureTabs() {
    await this.call({ action: "ensure" });
  }
  async readAll(tabs) {
    const j = await this.call({ action: "read", tabs });
    return Object.fromEntries(tabs.map((t) => [t, j.rows?.[t] ?? []]));
  }
  async updateRows(updates) {
    for (let i = 0; i < updates.length; i += 200) await this.call({ action: "update", updates: updates.slice(i, i + 200) });
  }
  async appendRows(tab, rows) {
    for (let i = 0; i < rows.length; i += 300) await this.call({ action: "append", tab, rows: rows.slice(i, i + 300) });
  }
}

/** Arabic explanation of a sync failure. */
export function explainSyncError(e) {
  if (e instanceof ApiError) {
    if (e.code === "AUTH") return "كود الدخول غلط (أو اتغيّر). اكتبه تاني من الإعدادات.";
    if (e.code === "LOCKED") return "محاولات كتير غلط. استنى ربع ساعة وجرّب تاني.";
    if (e.code === "NETWORK") return `${e.message}. تأكد من الإنترنت.`;
    return e.message;
  }
  return String(e?.message ?? e);
}
