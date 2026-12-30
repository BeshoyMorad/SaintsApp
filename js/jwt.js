// Google service-account sign-in with WebCrypto (works in browsers, service workers and Node 20+).

const enc = new TextEncoder();

/** bytes -> base64url */
export function b64url(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** PEM (PKCS#8) -> DER bytes */
export function pemToDer(pem) {
  const body = pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

/** Builds and signs the JWT Google exchanges for an access token. */
export async function makeJwt(account, nowSec = Math.floor(Date.now() / 1000), scope = "https://www.googleapis.com/auth/spreadsheets") {
  const header = b64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc.encode(JSON.stringify({ iss: account.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: nowSec, exp: nowSec + 3600 })));
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(account.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${header}.${claims}`));
  return `${header}.${claims}.${b64url(sig)}`;
}

/** Access-token provider with caching (tokens last an hour). */
export function createTokenProvider(account, fetchFn = (...a) => fetch(...a)) {
  let token = null;
  let expiresAt = 0;
  return async () => {
    if (token && Date.now() < expiresAt - 60000) return token;
    const jwt = await makeJwt(account);
    const res = await fetchFn("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${jwt}`,
    });
    const text = await res.text();
    if (!res.ok) throw new TokenError(res.status, text);
    const j = JSON.parse(text);
    token = j.access_token;
    expiresAt = Date.now() + (j.expires_in ?? 3600) * 1000;
    return token;
  };
}

export class TokenError extends Error {
  constructor(status, body) {
    super(`Token ${status}: ${String(body).slice(0, 200)}`);
    this.status = status;
    this.body = body;
  }
}

/** Parses the pasted JSON key file; throws an Arabic message when it is not a service-account key. */
export function parseServiceAccount(text) {
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("الملف مش JSON صحيح. افتح ملف المفتاح اللي نزّلته من Google وانسخ محتواه كله.");
  }
  if (!j.client_email || !j.private_key || !String(j.private_key).includes("BEGIN PRIVATE KEY")) throw new Error("ده مش مفتاح Service Account (لازم يحتوي client_email و private_key).");
  return { client_email: j.client_email, private_key: j.private_key };
}

/** Accepts a full Google Sheets link or a bare id; returns the id ("" if none). */
export function extractSpreadsheetId(input) {
  const s = String(input ?? "").trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : "";
}
