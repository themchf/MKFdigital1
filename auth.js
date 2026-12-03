// The browser stretches the password (PBKDF2, 310,000 rounds) before sending it, so the
// server only needs a salted SHA-256. This keeps logins inside the free plan's CPU limit.
import { fail, json, body, text, sha256, randomHex, safeEqual, rateLimit, clientIp } from './util.js';

const COOKIE = '__Host-mkf_session';
const LIFETIME = 8 * 60 * 60;

const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
const readCookie = (request) => (request.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-mkf_session=([a-f0-9]{64})/)?.[1];

function credentials(data) {
  const username = text(data.username, 'username', { required: true, min: 3, max: 60 }).toLowerCase();
  const key = String(data.key || '');
  if (!/^[a-f0-9]{64}$/.test(key)) fail(400, 'invalid', 'password');
  return { username, key };
}

async function startSession(db) {
  const token = randomHex(32);
  const csrf = randomHex(24);
  const now = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO admin_sessions (token_hash, user_id, csrf, expires_at) VALUES (?, 1, ?, ?)').bind(await sha256(token), csrf, now + LIFETIME),
  ]);
  return json({ ok: true, csrf }, 200, { 'set-cookie': cookie(token, LIFETIME) });
}

export async function getSession(request, db) {
  const token = readCookie(request);
  if (!token) return null;
  return db.prepare('SELECT s.token_hash, s.csrf, u.username FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await sha256(token), Math.floor(Date.now() / 1000)).first();
}

/** Every /api/admin/* request passes through here. */
export async function requireAdmin(request, db) {
  const session = await getSession(request, db);
  if (!session) fail(401, 'unauthorized');
  if (request.method !== 'GET' && !safeEqual(request.headers.get('x-csrf-token') || '', session.csrf)) fail(403, 'csrf');
  return session;
}

export async function authRoutes(request, env, path) {
  const db = env.DB;
  if (path === '/api/auth/status' && request.method === 'GET') {
    const [admin, session] = await Promise.all([db.prepare('SELECT id FROM admin_users').first(), getSession(request, db)]);
    return json({ setupNeeded: !admin, setupEnabled: Boolean(env.SETUP_TOKEN), user: session?.username || null, csrf: session?.csrf || null });
  }
  if (request.method !== 'POST') fail(404, 'not_found');

  if (path === '/api/auth/setup') {
    await rateLimit(db, 'setup:' + clientIp(request), 5, 900);
    if (await db.prepare('SELECT id FROM admin_users').first()) fail(403, 'setup_done');
    if (!env.SETUP_TOKEN || String(env.SETUP_TOKEN).length < 12) fail(403, 'setup_disabled');
    const data = await body(request);
    if (!safeEqual(await sha256(String(data.token || '')), await sha256(String(env.SETUP_TOKEN)))) fail(403, 'bad_token');
    const { username, key } = credentials(data);
    const salt = randomHex(16);
    await db.prepare('INSERT INTO admin_users (id, username, password_salt, password_hash) VALUES (1, ?, ?, ?)')
      .bind(username, salt, await sha256(salt + key)).run();
    return startSession(db);
  }
  if (path === '/api/auth/login') {
    await rateLimit(db, 'login:' + clientIp(request), 8, 900);
    const { username, key } = credentials(await body(request));
    const user = await db.prepare('SELECT * FROM admin_users WHERE username = ?').bind(username).first();
    const hash = await sha256((user?.password_salt || 'x') + key);
    if (!user || !safeEqual(hash, user.password_hash)) fail(401, 'bad_login');
    return startSession(db);
  }
  if (path === '/api/auth/logout') {
    const session = await requireAdmin(request, db);
    await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(session.token_hash).run();
    return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  }
  return fail(404, 'not_found');
}
