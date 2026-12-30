// Client for the Apps Script web app (apps-script/Code.gs). The sheet is the database; the script reads and writes it.
// Same interface the sync engine already used: ensureTabs / readAll / updateRows / appendRows.

/** A failed call: `code` is "AUTH" (session expired), "LOGIN" (wrong credentials), "LOCKED", "SETUP", "NETWORK", "HTTP" or "SERVER". */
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
   * @param getToken async () => the session token ("" before login)
   */
  constructor(url, getToken, fetchFn = (...a) => fetch(...a), timeoutMs = 45000) {
    this.url = url;
    this.getToken = getToken;
    // wrapped: window.fetch throws "Illegal invocation" when called as a method of another object
    this.fetch = (...a) => fetchFn(...a);
    this.timeoutMs = timeoutMs;
  }

  async call(body, { auth = true } = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    let res;
    try {
      // text/plain: Apps Script does not answer CORS preflight requests, and this keeps the request "simple".
      res = await this.fetch(this.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(auth ? { ...body, token: await this.getToken() } : body), signal: ctl.signal });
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

  /** Signs in. Resolves with {token, user, mustChange}. */
  async login(username, password) {
    const j = await this.call({ action: "login", username, password }, { auth: false });
    return { token: j.token, user: j.user, mustChange: !!j.mustChange };
  }
  /** Changes the username/password. Resolves with a fresh {token, user, mustChange: false} (other devices must sign in again). */
  async changePassword({ old, username, password }) {
    const j = await this.call({ action: "password.change", old, username, password });
    return { token: j.token, user: j.user, mustChange: false };
  }
  /** Checks that the session is valid. Resolves with {api, mustChange}. */
  async ping() {
    const j = await this.call({ action: "ping" });
    return { api: j.api, mustChange: !!j.mustChange };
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
    if (e.code === "AUTH") return "انتهت الجلسة. سجّل دخول تاني.";
    if (e.code === "LOGIN" || e.code === "SETUP") return e.message;
    if (e.code === "LOCKED") return "محاولات كتير غلط. استنى ربع ساعة وجرّب تاني.";
    if (e.code === "NETWORK") return `${e.message}. تأكد من الإنترنت.`;
    return e.message;
  }
  return String(e?.message ?? e);
}
