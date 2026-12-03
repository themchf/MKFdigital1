// All routes here are only reachable after requireAdmin() in worker.js.
import { fail, json, body, text, date, money } from './util.js';
import { readUploads, storeStatements, download, removeFiles, maxBytes } from './files.js';
import { LANGS, SETTING_KEYS, withTranslations } from './public-api.js';

const STATUSES = ['new', 'reviewing', 'quoted', 'approved', 'in_progress', 'completed', 'delivered', 'cancelled'];
const PAYMENTS = ['unpaid', 'partial', 'paid', 'refunded'];
const SITE_FIELDS = ['secondary_tagline', 'hero_title', 'hero_text', 'about_title', 'about_text', 'footer_text'];
const flag = (v) => (v ? 1 : 0);
const order = (v) => Math.max(-9999, Math.min(9999, Math.trunc(Number(v) || 0)));

function translationStatements(db, entity, id, t, fields) {
  const out = [];
  for (const lang of LANGS) for (const field of fields) {
    const value = text(t?.[lang]?.[field], field, { max: 4000 });
    out.push(value
      ? db.prepare('INSERT INTO translations (entity, entity_id, lang, field, value) VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET value = excluded.value').bind(entity, id, lang, field, value)
      : db.prepare('DELETE FROM translations WHERE entity = ? AND entity_id = ? AND lang = ? AND field = ?').bind(entity, id, lang, field));
  }
  return out;
}

async function mediaId(db, value) {
  if (!value) return null;
  const row = await db.prepare("SELECT id FROM files WHERE id = ? AND kind = 'media'").bind(String(value)).first();
  if (!row) fail(400, 'invalid', 'image');
  return row.id;
}

/** Deletes a replaced image once nothing refers to it. */
async function dropMedia(env, id) {
  if (!id) return;
  const used = await env.DB.prepare('SELECT 1 FROM categories WHERE image_id = ?1 UNION SELECT 1 FROM portfolio WHERE image_id = ?1 UNION SELECT 1 FROM settings WHERE value = ?1').bind(id).first();
  if (!used) await removeFiles(env, "kind = 'media' AND id = ?", id);
}

async function overview(db) {
  const [counts, recent, finance] = await db.batch([
    db.prepare('SELECT status, COUNT(*) AS n FROM projects GROUP BY status'),
    db.prepare('SELECT id, reference, company, status, created_at FROM projects ORDER BY id DESC LIMIT 6'),
    db.prepare('SELECT COALESCE(SUM(final_payment),0) AS revenue, COALESCE(SUM(freelancer_cost),0) AS freelancer, COALESCE(SUM(expenses),0) AS expenses, COALESCE(SUM(final_payment - freelancer_cost - expenses),0) AS margin FROM financials'),
  ]);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of counts.results) byStatus[r.status] = r.n;
  return json({ byStatus, total: Object.values(byStatus).reduce((a, b) => a + b, 0), recent: recent.results, finance: finance.results[0] });
}

async function listProjects(db, url) {
  const where = [];
  const args = [];
  const status = url.searchParams.get('status');
  const category = Number(url.searchParams.get('category'));
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  if (STATUSES.includes(status)) { where.push('p.status = ?'); args.push(status); }
  if (category) { where.push('p.category_id = ?'); args.push(category); }
  if (q) {
    where.push("(p.reference || ' ' || p.company || ' ' || p.contact_name || ' ' || p.phone || ' ' || p.whatsapp || ' ' || COALESCE(p.email,'')) LIKE ? ESCAPE '\\'");
    args.push('%' + q.replace(/[\\%_]/g, '\\$&') + '%');
  }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const page = Math.max(1, Math.trunc(Number(url.searchParams.get('page')) || 1));
  const [count, rows] = await db.batch([
    db.prepare(`SELECT COUNT(*) AS n FROM projects p ${clause}`).bind(...args),
    db.prepare(`SELECT p.id, p.reference, p.company, p.contact_name, p.phone, p.status, p.category_id, p.created_at, p.project_deadline FROM projects p ${clause} ORDER BY p.id DESC LIMIT 15 OFFSET ?`).bind(...args, (page - 1) * 15),
  ]);
  return json({ projects: rows.results, page, pages: Math.max(1, Math.ceil(count.results[0].n / 15)) });
}

async function getProject(db, id) {
  const [project, fin, files, history, notes] = await db.batch([
    db.prepare('SELECT * FROM projects WHERE id = ?').bind(id),
    db.prepare('SELECT * FROM financials WHERE project_id = ?').bind(id),
    db.prepare('SELECT id, kind, name, size, parts, created_at FROM files WHERE project_id = ? ORDER BY created_at').bind(id),
    db.prepare('SELECT status, created_at FROM status_history WHERE project_id = ? ORDER BY id DESC').bind(id),
    db.prepare('SELECT id, body, created_at FROM notes WHERE project_id = ? ORDER BY id DESC').bind(id),
  ]);
  if (!project.results[0]) fail(404, 'not_found');
  return json({ project: project.results[0], financials: fin.results[0], files: files.results, history: history.results, notes: notes.results });
}

function statusStatements(db, id, status) {
  return [
    db.prepare('INSERT INTO status_history (project_id, status) SELECT id, ?2 FROM projects WHERE id = ?1 AND status != ?2').bind(id, status),
    db.prepare("UPDATE projects SET status = ?2, delivery_date = CASE WHEN ?2 = 'delivered' AND COALESCE(delivery_date,'') = '' THEN date('now','+3 hours') ELSE delivery_date END, updated_at = datetime('now') WHERE id = ?1").bind(id, status),
  ];
}

async function updateProject(db, id, data) {
  const category = await db.prepare('SELECT id FROM categories WHERE id = ?').bind(Number(data.category_id)).first();
  if (!category) fail(400, 'invalid', 'category');
  const budget = String(data.budget || '');
  if (!['', 'lt50', '50_150', '150_500', 'gt500', 'open'].includes(budget)) fail(400, 'invalid', 'budget');
  if (!PAYMENTS.includes(data.payment_status)) fail(400, 'invalid', 'payment_status');
  if (!STATUSES.includes(data.status)) fail(400, 'invalid', 'status');
  const required = (f, max = 120) => text(data[f], f, { required: true, max });
  await db.batch([
    db.prepare("UPDATE projects SET category_id=?, company=?, contact_name=?, phone=?, whatsapp=?, email=?, description=?, budget=?, preferred_deadline=?, project_deadline=?, delivery_date=?, freelancer=?, updated_at=datetime('now') WHERE id=?")
      .bind(category.id, required('company'), required('contact_name'), required('phone', 25), required('whatsapp', 25), text(data.email, 'email'),
        required('description', 5000), budget, date(data.preferred_deadline, 'preferred_deadline'), date(data.project_deadline, 'project_deadline'),
        date(data.delivery_date, 'delivery_date'), text(data.freelancer, 'freelancer'), id),
    db.prepare('INSERT INTO financials (project_id, quotation, agreed_price, final_payment, freelancer_cost, expenses, payment_status) VALUES (?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(project_id) DO UPDATE SET quotation=?2, agreed_price=?3, final_payment=?4, freelancer_cost=?5, expenses=?6, payment_status=?7')
      .bind(id, money(data.quotation, 'quotation'), money(data.agreed_price, 'agreed_price'), money(data.final_payment, 'final_payment'),
        money(data.freelancer_cost, 'freelancer_cost'), money(data.expenses, 'expenses'), data.payment_status),
    ...statusStatements(db, id, data.status),
  ]);
  return json({ ok: true });
}

async function saveCategory(env, request, id) {
  const db = env.DB;
  const data = await body(request);
  const slug = text(data.slug, 'slug', { required: true, max: 60 }).toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(400, 'invalid_slug', 'slug');
  text(data.t?.en?.name, 'name', { required: true, max: 120 });
  if (await db.prepare('SELECT 1 FROM categories WHERE slug = ? AND id != ?').bind(slug, id || 0).first()) fail(409, 'slug_taken', 'slug');
  const image = await mediaId(db, data.image_id);
  const args = [slug, image, order(data.sort_order), flag(data.active), flag(data.featured)];
  let old = null;
  if (id) {
    old = await db.prepare('SELECT image_id FROM categories WHERE id = ?').bind(id).first();
    if (!old) fail(404, 'not_found');
    await db.prepare("UPDATE categories SET slug=?, image_id=?, sort_order=?, active=?, featured=?, archived=0, updated_at=datetime('now') WHERE id=?").bind(...args, id).run();
  } else {
    id = (await db.prepare('INSERT INTO categories (slug, image_id, sort_order, active, featured) VALUES (?,?,?,?,?) RETURNING id').bind(...args).first()).id;
  }
  await db.batch(translationStatements(db, 'category', id, data.t, ['name', 'description', 'services']));
  if (old && old.image_id !== image) await dropMedia(env, old.image_id);
  return json({ ok: true, id });
}

async function deleteCategory(env, id) {
  const db = env.DB;
  const row = await db.prepare('SELECT image_id, (SELECT COUNT(*) FROM projects WHERE category_id = c.id) AS used FROM categories c WHERE id = ?').bind(id).first();
  if (!row) fail(404, 'not_found');
  if (row.used) { // keep history: archive instead of deleting
    await db.prepare('UPDATE categories SET active = 0, archived = 1 WHERE id = ?').bind(id).run();
    return json({ ok: true, archived: true });
  }
  await db.batch([
    db.prepare("DELETE FROM translations WHERE entity = 'category' AND entity_id = ?").bind(id),
    db.prepare('DELETE FROM categories WHERE id = ?').bind(id),
  ]);
  await dropMedia(env, row.image_id);
  return json({ ok: true, archived: false });
}

async function savePortfolio(env, request, id) {
  const db = env.DB;
  const data = await body(request);
  text(data.t?.en?.title, 'title', { required: true, max: 160 });
  const image = await mediaId(db, data.image_id);
  const category = data.category_id ? (await db.prepare('SELECT id FROM categories WHERE id = ?').bind(Number(data.category_id)).first())?.id ?? null : null;
  const args = [category, image, order(data.sort_order), flag(data.active), flag(data.featured)];
  let old = null;
  if (id) {
    old = await db.prepare('SELECT image_id FROM portfolio WHERE id = ?').bind(id).first();
    if (!old) fail(404, 'not_found');
    await db.prepare('UPDATE portfolio SET category_id=?, image_id=?, sort_order=?, active=?, featured=? WHERE id=?').bind(...args, id).run();
  } else {
    id = (await db.prepare('INSERT INTO portfolio (category_id, image_id, sort_order, active, featured) VALUES (?,?,?,?,?) RETURNING id').bind(...args).first()).id;
  }
  await db.batch(translationStatements(db, 'portfolio', id, data.t, ['title', 'description']));
  if (old && old.image_id !== image) await dropMedia(env, old.image_id);
  return json({ ok: true, id });
}

async function saveContent(env, request) {
  const db = env.DB;
  const data = await body(request);
  const { results } = await db.prepare("SELECT value FROM settings WHERE key IN ('hero_image','about_image')").all();
  const statements = [];
  for (const key of SETTING_KEYS) {
    let value = text(data.settings?.[key], key, { max: 300 });
    if (key.endsWith('_image')) value = (await mediaId(db, value)) || '';
    else if (['facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x'].includes(key) && value && !/^https:\/\/[^\s]+$/i.test(value)) fail(400, 'invalid_url', key);
    statements.push(db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value));
  }
  await db.batch([...statements, ...translationStatements(db, 'site', 1, data.content, SITE_FIELDS)]);
  for (const old of results) await dropMedia(env, old.value);
  return json({ ok: true });
}

async function upload(env, request, kind, projectId) {
  if (Number(request.headers.get('content-length') || 0) > maxBytes(env) + 100_000) fail(413, 'file_too_large', 'files');
  let form;
  try { form = await request.formData(); } catch { fail(400, 'invalid'); }
  const files = await readUploads(env, form.getAll('files'), kind === 'media' ? { imagesOnly: true, limit: 1024 * 1024 } : {});
  if (!files.length) fail(400, 'required', 'files');
  if (projectId && !await env.DB.prepare('SELECT 1 FROM projects WHERE id = ?').bind(projectId).first()) fail(404, 'not_found');
  await env.DB.batch(await storeStatements(env, files, kind, '?2', projectId));
  return json({ ok: true, ids: files.map((f) => f.id) }, 201);
}

export async function adminRoutes(request, env, url) {
  const db = env.DB;
  const method = request.method;
  const [resource, rawId, sub] = url.pathname.slice('/api/admin/'.length).split('/');
  const id = /^\d+$/.test(rawId || '') ? Number(rawId) : null;

  if (resource === 'overview' && method === 'GET') return overview(db);

  if (resource === 'projects') {
    if (!rawId && method === 'GET') return listProjects(db, url);
    if (!id) fail(404, 'not_found');
    if (!sub) {
      if (method === 'GET') return getProject(db, id);
      if (method === 'PUT') {
        if (!await db.prepare('SELECT 1 FROM projects WHERE id = ?').bind(id).first()) fail(404, 'not_found');
        return updateProject(db, id, await body(request));
      }
      if (method === 'DELETE') {
        await removeFiles(env, 'project_id = ?', id);
        await db.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
        return json({ ok: true });
      }
    }
    if (sub === 'status' && method === 'POST') {
      const { status } = await body(request);
      if (!STATUSES.includes(status)) fail(400, 'invalid', 'status');
      await db.batch(statusStatements(db, id, status));
      return json({ ok: true });
    }
    if (sub === 'notes' && method === 'POST') {
      const note = text((await body(request)).body, 'note', { required: true, max: 3000 });
      if (!await db.prepare('SELECT 1 FROM projects WHERE id = ?').bind(id).first()) fail(404, 'not_found');
      await db.prepare('INSERT INTO notes (project_id, body) VALUES (?, ?)').bind(id, note).run();
      return json({ ok: true }, 201);
    }
    if (sub === 'files' && method === 'POST') return upload(env, request, 'deliverable', id);
  }

  if (resource === 'files' && /^[a-f0-9]{48}$/.test(rawId || '')) {
    if (method === 'GET') return download(env, rawId, Number(url.searchParams.get('part') || 0));
    if (method === 'DELETE') { await removeFiles(env, "kind != 'media' AND id = ?", rawId); return json({ ok: true }); }
  }
  if (resource === 'media' && method === 'POST') return upload(env, request, 'media', null);

  if (resource === 'categories') {
    if (!rawId && method === 'GET') {
      const { results } = await db.prepare('SELECT c.*, (SELECT COUNT(*) FROM projects WHERE category_id = c.id) AS projects FROM categories c ORDER BY archived, sort_order, id').all();
      return json({ categories: await withTranslations(db, 'category', results) });
    }
    if (!rawId && method === 'POST') return saveCategory(env, request, null);
    if (id && method === 'PUT') return saveCategory(env, request, id);
    if (id && method === 'DELETE') return deleteCategory(env, id);
  }
  if (resource === 'portfolio') {
    if (!rawId && method === 'GET') {
      const { results } = await db.prepare('SELECT * FROM portfolio ORDER BY sort_order, id DESC').all();
      return json({ portfolio: await withTranslations(db, 'portfolio', results) });
    }
    if (!rawId && method === 'POST') return savePortfolio(env, request, null);
    if (id && method === 'PUT') return savePortfolio(env, request, id);
    if (id && method === 'DELETE') {
      const row = await db.prepare('SELECT image_id FROM portfolio WHERE id = ?').bind(id).first();
      await db.batch([
        db.prepare("DELETE FROM translations WHERE entity = 'portfolio' AND entity_id = ?").bind(id),
        db.prepare('DELETE FROM portfolio WHERE id = ?').bind(id),
      ]);
      await dropMedia(env, row?.image_id);
      return json({ ok: true });
    }
  }
  if (resource === 'content') {
    if (method === 'GET') {
      const { results } = await db.prepare('SELECT key, value FROM settings').all();
      const [site] = await withTranslations(db, 'site', [{ id: 1 }]);
      return json({ settings: Object.fromEntries(results.map((r) => [r.key, r.value])), content: site.t });
    }
    if (method === 'PUT') return saveContent(env, request);
  }
  if (resource === 'messages') {
    if (method === 'GET') return json({ messages: (await db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 100').all()).results });
    if (id && method === 'DELETE') { await db.prepare('DELETE FROM messages WHERE id = ?').bind(id).run(); return json({ ok: true }); }
  }
  return fail(404, 'not_found');
}
