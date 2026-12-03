// Private file storage. Uses R2 when a FILES binding exists, otherwise D1 (free, no card).
import { fail, randomHex } from './util.js';

const CHUNK = 256 * 1024;
export const MAX_FILES = 3;
export const maxBytes = (env) => (env.FILES ? 10 : 5) * 1024 * 1024; // per request

const TYPES = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', zip: 'application/zip',
};

function matches(ext, b) {
  const starts = (...sig) => sig.every((v, i) => b[i] === v);
  const ascii = (from, to) => String.fromCharCode(...b.subarray(from, to));
  if (ext === 'pdf') return ascii(0, 5) === '%PDF-';
  if (ext === 'jpg' || ext === 'jpeg') return starts(0xff, 0xd8, 0xff);
  if (ext === 'png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (ext === 'webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (!starts(0x50, 0x4b, 0x03, 0x04)) return false;
  // A DOCX is a ZIP that lists a word/ folder in its directory (at the end of the file).
  return ext !== 'docx' || ascii(Math.max(0, b.length - 8192), b.length).includes('word/');
}

/** Validates all uploads before anything is saved. */
export async function readUploads(env, list, { imagesOnly = false, limit } = {}) {
  const files = list.filter((f) => f && typeof f === 'object' && f.name && f.size);
  if (files.length > MAX_FILES) fail(400, 'too_many_files', 'files');
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total > (limit || maxBytes(env))) fail(413, 'file_too_large', 'files');
  const out = [];
  for (const file of files) {
    const name = file.name.replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(-120);
    const ext = name.split('.').pop().toLowerCase();
    if (!Object.hasOwn(TYPES, ext) || (imagesOnly && !TYPES[ext].startsWith('image/'))) fail(400, 'file_type', 'files');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!matches(ext, bytes)) fail(400, 'file_type', 'files');
    out.push({ id: randomHex(24), name, mime: TYPES[ext], bytes });
  }
  return out;
}

/** Returns D1 statements (so callers can save them atomically with other rows). */
export async function storeStatements(env, files, kind, projectSql, projectValue) {
  const db = env.DB;
  const statements = [];
  for (const f of files) {
    const storage = env.FILES ? 'r2' : 'd1';
    const parts = env.FILES ? 1 : Math.ceil(f.bytes.length / CHUNK);
    if (env.FILES) await env.FILES.put(f.id, f.bytes);
    statements.push(db.prepare(`INSERT INTO files (id, project_id, kind, name, mime, size, storage, parts) VALUES (?1, ${projectSql}, ?3, ?4, ?5, ?6, ?7, ?8)`)
      .bind(f.id, projectValue, kind, f.name, f.mime, f.bytes.length, storage, parts));
    if (!env.FILES) {
      for (let i = 0; i < parts; i++) {
        statements.push(db.prepare('INSERT INTO file_chunks (file_id, seq, data) VALUES (?, ?, ?)')
          .bind(f.id, i, f.bytes.slice(i * CHUNK, (i + 1) * CHUNK)));
      }
    }
  }
  return statements;
}

async function chunk(db, id, seq) {
  const row = await db.prepare('SELECT data FROM file_chunks WHERE file_id = ? AND seq = ?').bind(id, seq).first();
  if (!row) fail(404, 'not_found');
  return new Uint8Array(row.data);
}

/** Admin download. D1 files are sent one part per request to stay within CPU limits. */
export async function download(env, id, part) {
  const file = await env.DB.prepare("SELECT * FROM files WHERE id = ? AND kind != 'media'").bind(id).first();
  if (!file || part < 0 || part >= file.parts) fail(404, 'not_found');
  let data;
  if (file.storage === 'r2') {
    const object = await env.FILES?.get(id);
    if (!object) fail(404, 'not_found');
    data = object.body;
  } else data = await chunk(env.DB, id, part);
  return new Response(data, { headers: {
    'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()]/g, escape)}`,
  } });
}

/** Public website images only (kind = media). */
export async function media(env, id) {
  const file = await env.DB.prepare("SELECT * FROM files WHERE id = ? AND kind = 'media'").bind(id).first();
  if (!file) fail(404, 'not_found');
  let data;
  if (file.storage === 'r2') data = (await env.FILES?.get(id))?.body;
  else {
    data = new Uint8Array(file.size);
    for (let i = 0; i < file.parts; i++) data.set(await chunk(env.DB, id, i), i * CHUNK);
  }
  if (!data) fail(404, 'not_found');
  return new Response(data, { headers: { 'content-type': file.mime, 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' } });
}

export async function removeFiles(env, where, value) {
  const { results } = await env.DB.prepare(`SELECT id, storage FROM files WHERE ${where}`).bind(value).all();
  const r2 = results.filter((f) => f.storage === 'r2').map((f) => f.id);
  if (r2.length && env.FILES) await env.FILES.delete(r2);
  await env.DB.prepare(`DELETE FROM files WHERE ${where}`).bind(value).run();
}
