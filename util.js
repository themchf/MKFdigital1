export class HttpError extends Error {
  constructor(status, code, field) { super(code); this.status = status; this.code = code; this.field = field; }
}
export const fail = (status, code, field) => { throw new HttpError(status, code, field); };

export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
});

const enc = new TextEncoder();
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomHex = (bytes = 24) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Trimmed, length-checked text with control characters removed. */
export function text(value, field, { max = 200, min = 0, required = false } = {}) {
  const v = String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!v) { if (required) fail(400, 'required', field); return ''; }
  if (v.length > max) fail(400, 'too_long', field);
  if (v.length < min) fail(400, 'too_short', field);
  return v;
}
export function date(value, field, required = false) {
  const v = text(value, field, { max: 10, required });
  if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v)) fail(400, 'invalid', field);
  return v;
}
export function money(value, field) {
  const n = Number(value || 0);
  if (!Number.isInteger(n) || n < 0 || n > 1e12) fail(400, 'invalid', field);
  return n;
}
export async function body(request, limit = 100_000) {
  const raw = await request.text();
  if (raw.length > limit) fail(413, 'too_large');
  try {
    const data = JSON.parse(raw);
    if (data && typeof data === 'object') return data;
  } catch { /* handled below */ }
  return fail(400, 'invalid');
}

export const clientIp = (request) => request.headers.get('cf-connecting-ip') || 'local';

/** Fixed-window rate limit stored in D1. */
export async function rateLimit(db, key, max, seconds) {
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END,
       reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END
     RETURNING count`
  ).bind(await sha256(key), now + seconds, now).first();
  if (row.count > max) fail(429, 'rate_limited');
}
