import schema from './0001_init.sql';
import { json, fail, HttpError } from './util.js';
import { authRoutes, requireAdmin } from './auth.js';
import { publicRoutes } from './public-api.js';
import { adminRoutes } from './admin-api.js';

let ready = false;
async function ensureSchema(db) {
  if (ready) return;
  try {
    ready = Boolean(await db.prepare("SELECT 1 FROM settings WHERE key = 'schema_version'").first());
  } catch { /* tables do not exist yet */ }
  if (ready) return;
  const statements = schema.replace(/^--.*$/gm, '').split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);
  await db.batch(statements.map((s) => db.prepare(s)));
  ready = true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) fail(405, 'invalid');
      // Cross-site protection: state-changing requests must come from this website.
      if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) fail(403, 'csrf');
      await ensureSchema(env.DB);
      if (url.pathname.startsWith('/api/auth/')) return await authRoutes(request, env, url.pathname);
      if (url.pathname.startsWith('/api/admin/')) {
        await requireAdmin(request, env.DB);
        return await adminRoutes(request, env, url);
      }
      return await publicRoutes(request, env, url.pathname);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.code, field: error.field }, error.status);
      console.error(error);
      return json({ error: 'server' }, 500);
    }
  },
};
