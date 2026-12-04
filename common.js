'use strict';
const LANGUAGES = { en: 'English', ckb: 'کوردی', ar: 'العربية' };
let lang = 'en';
try { const saved = localStorage.getItem('mkf_lang'); if (LANGUAGES[saved]) lang = saved; } catch { /* private mode */ }

const t = (key, vars) => {
  let s = window.I18N[lang][key] ?? window.I18N.en[key] ?? key;
  for (const [k, v] of Object.entries(vars || {})) s = s.replace(`{${k}}`, v);
  return s;
};
/** Database content in the current language, falling back to English. */
const tr = (item, field) => item?.t?.[lang]?.[field] || item?.t?.en?.[field] || '';

/** Safe DOM builder: text is always inserted as text, never as HTML. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.dataset.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  if (attrs && 'value' in attrs && attrs.value !== null && attrs.value !== undefined) el.value = attrs.value;
  return el;
}

function applyLanguage() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
}
function languageSelect(onChange) {
  return h('select', { class: 'lang', 'aria-label': t('nav.language'), value: undefined, onchange: (e) => {
    lang = e.target.value;
    try { localStorage.setItem('mkf_lang', lang); } catch { /* ignore */ }
    applyLanguage();
    onChange();
  } }, Object.entries(LANGUAGES).map(([code, name]) => h('option', { value: code, selected: code === lang }, name)));
}

let csrfToken = '';
async function api(path, { method = 'GET', data, form } = {}) {
  const headers = {};
  if (data !== undefined) headers['content-type'] = 'application/json';
  if (csrfToken && method !== 'GET') headers['x-csrf-token'] = csrfToken;
  let response;
  try {
    response = await fetch(path, { method, headers, body: form || (data !== undefined ? JSON.stringify(data) : undefined), credentials: 'same-origin' });
  } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || 'server'), { code: result.error || 'server', field: result.field, status: response.status });
  return result;
}
const errorText = (e) => t('error.' + (window.I18N.en['error.' + e.code] ? e.code : 'server'));

function toast(message, type = 'success') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const item = h('div', { class: 'toast ' + type, role: type === 'error' ? 'alert' : 'status' }, message);
  box.append(item);
  setTimeout(() => item.remove(), 5000);
}

function confirmDialog(message) {
  return new Promise((resolve) => {
    const done = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    const dialog = h('dialog', { oncancel: (e) => { e.preventDefault(); done(false); } },
      h('p', {}, message),
      h('div', { class: 'actions' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => done(false) }, t('common.cancel')),
        h('button', { class: 'btn danger', type: 'button', onclick: () => done(true) }, t('common.confirm'))));
    document.body.append(dialog);
    dialog.showModal();
  });
}

function field(label, control, { optional, hint } = {}) {
  const id = 'f-' + control.name;
  control.id = id;
  return h('div', { class: 'field' },
    h('label', { for: id }, label, optional ? h('small', {}, ` (${t('form.optional')})`) : null),
    hint ? h('p', { class: 'hint' }, hint) : null, control,
    h('p', { class: 'field-error', 'data-for': control.name, 'aria-live': 'polite' }));
}
function showFieldError(form, name, message) {
  const slot = form.querySelector(`[data-for="${name}"]`);
  if (!slot) return false;
  slot.textContent = message;
  const control = form.elements[name];
  control?.setAttribute?.('aria-invalid', 'true');
  control?.focus?.();
  return true;
}
function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach((e) => { e.textContent = ''; });
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
}
const brand = () => h('a', { class: 'brand', href: '/', dir: 'ltr' }, h('img', { src: '/favicon.svg', alt: '', width: 34, height: 34 }), h('span', {}, 'MYTHICAL ', h('b', {}, 'DIGITAL')));
applyLanguage();
