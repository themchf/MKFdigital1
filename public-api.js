import { fail, json, body, text, date, randomHex, rateLimit, clientIp } from './util.js';
import { readUploads, storeStatements, maxBytes, media, MAX_FILES } from './files.js';

export const LANGS = ['en', 'ckb', 'ar'];

/** Adds t = { en: {...}, ckb: {...}, ar: {...} } to rows. */
export async function withTranslations(db, entity, rows) {
  const { results } = await db.prepare('SELECT entity_id, lang, field, value FROM translations WHERE entity = ?').bind(entity).all();
  const map = {};
  for (const r of results) ((map[r.entity_id] ||= {})[r.lang] ||= {})[r.field] = r.value;
  return rows.map((row) => ({ ...row, t: map[row.id] || {} }));
}

export const SETTING_KEYS = ['email', 'phone', 'whatsapp', 'address', 'facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x', 'hero_image', 'about_image'];

async function site(env) {
  const db = env.DB;
  const [settings, cats, items, content] = await Promise.all([
    db.prepare('SELECT key, value FROM settings').all(),
    db.prepare('SELECT id, slug, image_id, featured FROM categories WHERE active = 1 AND archived = 0 ORDER BY sort_order, id').all(),
    db.prepare('SELECT p.id, p.image_id, p.featured, p.category_id FROM portfolio p LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 AND (p.category_id IS NULL OR (c.active = 1 AND c.archived = 0)) ORDER BY p.featured DESC, p.sort_order, p.id DESC').all(),
    withTranslations(db, 'site', [{ id: 1 }]),
  ]);
  return json({
    settings: Object.fromEntries(settings.results.filter((s) => SETTING_KEYS.includes(s.key)).map((s) => [s.key, s.value])),
    content: content[0].t,
    categories: await withTranslations(db, 'category', cats.results),
    portfolio: await withTranslations(db, 'portfolio', items.results),
    upload: { maxBytes: maxBytes(env), maxFiles: MAX_FILES },
  });
}

const BUDGETS = ['', 'lt50', '50_150', '150_500', 'gt500', 'open'];
const phone = (value, field) => {
  const v = text(value, field, { required: true, max: 25 })
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
  if (!/^\+?[\d ()-]{7,25}$/.test(v) || v.replace(/\D/g, '').length < 7) fail(400, 'invalid_phone', field);
  return v;
};

async function submitProject(request, env) {
  const db = env.DB;
  if (Number(request.headers.get('content-length') || 0) > maxBytes(env) + 100_000) fail(413, 'file_too_large', 'files');
  let form;
  try { form = await request.formData(); } catch { fail(400, 'invalid'); }
  if (form.get('website')) fail(400, 'invalid'); // honeypot
  const key = String(form.get('submission_key') || '');
  if (!/^[a-f0-9-]{32,40}$/.test(key)) fail(400, 'invalid');
  const existing = await db.prepare('SELECT reference FROM projects WHERE submission_key = ?').bind(key).first();
  if (existing) return json({ reference: existing.reference });

  const email = text(form.get('email'), 'email', { max: 120 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'invalid_email', 'email');
  const budget = String(form.get('budget') || '');
  if (!BUDGETS.includes(budget)) fail(400, 'invalid', 'budget');
  const deadline = date(form.get('deadline'), 'deadline', true);
  if (deadline < new Date(Date.now() - 86400000).toISOString().slice(0, 10)) fail(400, 'past_date', 'deadline');
  const values = [
    text(form.get('company'), 'company', { required: true, min: 2, max: 120 }),
    text(form.get('contact_name'), 'contact_name', { required: true, min: 2, max: 120 }),
    phone(form.get('phone'), 'phone'),
    phone(form.get('whatsapp'), 'whatsapp'),
    email,
    text(form.get('description'), 'description', { required: true, min: 10, max: 5000 }),
    budget,
    deadline,
    LANGS.includes(form.get('language')) ? form.get('language') : 'en',
  ];
  const category = await db.prepare('SELECT id FROM categories WHERE slug = ? AND active = 1 AND archived = 0').bind(String(form.get('category') || '')).first();
  if (!category) fail(400, 'category_unavailable', 'category');
  const uploads = await readUploads(env, form.getAll('files'));
  await rateLimit(db, 'submit:' + clientIp(request), 6, 3600);

  const reference = `MKF-${new Date().toISOString().slice(2, 7).replace('-', '')}-${randomHex(4).toUpperCase()}`;
  const mine = '(SELECT id FROM projects WHERE reference = ?2)';
  try {
    await db.batch([
      db.prepare('INSERT INTO projects (reference, submission_key, category_id, company, contact_name, phone, whatsapp, email, description, budget, preferred_deadline, language, project_deadline) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?11)')
        .bind(reference, key, category.id, ...values),
      db.prepare("INSERT INTO status_history (project_id, status) SELECT id, 'new' FROM projects WHERE reference = ?").bind(reference),
      db.prepare('INSERT INTO financials (project_id) SELECT id FROM projects WHERE reference = ?').bind(reference),
      ...await storeStatements(env, uploads, 'reference', mine, reference),
    ]);
  } catch (error) {
    const twin = await db.prepare('SELECT reference FROM projects WHERE submission_key = ?').bind(key).first();
    if (twin) return json({ reference: twin.reference });
    if (env.FILES && uploads.length) await env.FILES.delete(uploads.map((f) => f.id));
    throw error;
  }
  return json({ reference }, 201);
}

async function contact(request, env) {
  const data = await body(request);
  if (data.website) fail(400, 'invalid');
  const values = [
    text(data.name, 'name', { required: true, min: 2, max: 120 }),
    text(data.contact, 'contact', { required: true, min: 5, max: 120 }),
    text(data.message, 'message', { required: true, min: 10, max: 3000 }),
  ];
  await rateLimit(env.DB, 'contact:' + clientIp(request), 5, 3600);
  await env.DB.prepare('INSERT INTO messages (name, contact, message) VALUES (?, ?, ?)').bind(...values).run();
  return json({ ok: true }, 201);
}

export async function publicRoutes(request, env, path) {
  if (request.method === 'GET' && path === '/api/site') return site(env);
  if (request.method === 'GET' && /^\/api\/media\/[a-f0-9]{48}$/.test(path)) return media(env, path.split('/').pop());
  if (request.method === 'POST' && path === '/api/projects') return submitProject(request, env);
  if (request.method === 'POST' && path === '/api/contact') return contact(request, env);
  return fail(404, 'not_found');
}
