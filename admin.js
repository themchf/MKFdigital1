'use strict';
const app = document.getElementById('app');
const STATUSES = ['new', 'reviewing', 'quoted', 'approved', 'in_progress', 'completed', 'delivered', 'cancelled'];
const PAYMENTS = ['unpaid', 'partial', 'paid', 'refunded'];
const filters = { q: '', status: '', category: '', page: 1 };
let user = null;
let view = null;
let renderId = 0;

const iqd = (n) => h('span', { dir: 'ltr' }, `${Number(n || 0).toLocaleString('en-US')} IQD`);
const when = (utc) => h('span', { dir: 'ltr' }, new Date(utc.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { timeZone: 'Asia/Baghdad', dateStyle: 'medium', timeStyle: 'short' }));
const badge = (s) => h('span', { class: 'badge s-' + s }, t('status.' + s));
const button = (label, onclick, kind = '') => h('button', { type: 'button', class: 'btn ' + kind, onclick }, label);

/** Runs an action once, shows errors, and logs out on an expired session. */
async function run(el, action) {
  if (el) { if (el.disabled) return; el.disabled = true; }
  try { await action(); }
  catch (e) {
    if (e.code === 'unauthorized') return boot();
    toast((e.field ? e.field + ': ' : '') + errorText(e), 'error');
  } finally { if (el) el.disabled = false; }
}

/* ---------- authentication ---------- */
async function stretch(username, password) {
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt: enc.encode('mkf-digital:' + username.trim().toLowerCase()) }, material, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function authScreen(setup, enabled) {
  const submit = h('button', { class: 'btn big', type: 'submit' }, t(setup ? 'admin.setup' : 'admin.login'));
  const form = h('form', { class: 'card pad form auth' },
    brand(), h('h1', {}, t(setup ? 'admin.setup' : 'admin.login')),
    setup && !enabled ? h('p', { class: 'field-error' }, t('error.setup_disabled')) : null,
    setup ? field(t('admin.setup_code'), h('input', { name: 'token', type: 'password', required: true, autocomplete: 'off' })) : null,
    field(t('admin.username'), h('input', { name: 'username', required: true, minlength: 3, maxlength: 60, dir: 'ltr', autocomplete: 'username', autocapitalize: 'none' })),
    field(t('admin.password'), h('input', { name: 'password', type: 'password', required: true, dir: 'ltr', autocomplete: setup ? 'new-password' : 'current-password' })),
    setup ? field(t('admin.password2'), h('input', { name: 'password2', type: 'password', required: true, dir: 'ltr', autocomplete: 'new-password' })) : null,
    submit, languageSelect(() => authScreen(setup, enabled)));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearErrors(form);
    const d = Object.fromEntries(new FormData(form));
    if (setup && d.password.length < 12) return showFieldError(form, 'password', t('error.password_short'));
    if (setup && d.password !== d.password2) return showFieldError(form, 'password2', t('error.password_match'));
    run(submit, async () => {
      const key = await stretch(d.username, d.password);
      const result = await api(setup ? '/api/auth/setup' : '/api/auth/login', { method: 'POST', data: { username: d.username, key, token: d.token } });
      csrfToken = result.csrf;
      await boot();
    });
  });
  app.replaceChildren(h('main', { class: 'wrap' }, form));
}

/* ---------- shell and routing ---------- */
const SECTIONS = ['overview', 'projects', 'categories', 'content', 'portfolio', 'messages'];
function shell() {
  view = h('main', { class: 'wrap admin-main', id: 'main' });
  const current = location.hash.slice(1).split('/')[0] || 'overview';
  app.replaceChildren(
    h('header', { class: 'top' }, h('div', { class: 'wrap bar' }, brand(), languageSelect(route),
      button(t('admin.logout'), (e) => run(e.currentTarget, async () => { await api('/api/auth/logout', { method: 'POST' }); csrfToken = ''; await boot(); }), 'ghost')),
    h('nav', { class: 'wrap tabs', 'aria-label': t('admin.title') },
      SECTIONS.map((s) => h('a', { href: '#' + s, 'aria-current': s === current ? 'page' : null }, t('admin.' + s))),
      h('a', { href: '/', target: '_blank' }, t('admin.view_site')))),
    view);
}

async function route() {
  if (!user) return;
  const [name, id] = (location.hash.slice(1) || 'overview').split('/');
  shell();
  const target = view;
  const mine = ++renderId;
  target.append(h('p', { class: 'loading' }, t('common.loading')));
  await run(null, async () => {
    const screens = { overview: overviewScreen, projects: id ? () => projectScreen(Number(id)) : projectsScreen, categories: categoriesScreen, content: contentScreen, portfolio: portfolioScreen, messages: messagesScreen };
    const nodes = await (screens[name] || overviewScreen)();
    if (mine === renderId) target.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
  });
}

async function boot() {
  try {
    const status = await api('/api/auth/status');
    user = status.user;
    csrfToken = status.csrf || '';
    if (!user) return authScreen(status.setupNeeded, status.setupEnabled);
    await route();
  } catch (e) {
    app.replaceChildren(h('div', { class: 'empty' }, h('p', {}, errorText(e)), button(t('common.retry'), boot)));
  }
}

/* ---------- overview ---------- */
const projectCard = (p, extra) => h('a', { class: 'card row', href: '#projects/' + p.id },
  h('div', {}, h('strong', {}, p.company), h('small', { class: 'muted' }, h('span', { dir: 'ltr' }, p.reference), ' · ', when(p.created_at)), extra), badge(p.status));

async function overviewScreen() {
  const d = await api('/api/admin/overview');
  const stat = (label, value, key) => h('a', { class: 'card stat s-' + key, href: '#projects', onclick: () => Object.assign(filters, { status: key === 'total' ? '' : key, q: '', category: '', page: 1 }) },
    h('b', {}, value), h('span', {}, label));
  return [
    h('h1', {}, t('admin.overview')),
    h('div', { class: 'stats' }, stat(t('stat.total'), d.total, 'total'), STATUSES.map((s) => stat(t('status.' + s), d.byStatus[s], s))),
    h('h2', {}, t('fin.title')),
    h('div', { class: 'stats money' }, [['revenue', d.finance.revenue], ['freelancer', d.finance.freelancer], ['expenses', d.finance.expenses], ['margin', d.finance.margin]]
      .map(([k, v]) => h('div', { class: 'card stat' }, h('b', {}, iqd(v)), h('span', {}, t('fin.' + k))))),
    h('h2', {}, t('stat.recent')),
    d.recent.length ? h('div', { class: 'list' }, d.recent.map((p) => projectCard(p))) : h('p', { class: 'empty' }, t('common.empty')),
  ];
}

/* ---------- project list ---------- */
async function projectsScreen() {
  const { categories } = await api('/api/admin/categories');
  const results = h('div', {});
  let sequence = 0;
  const load = () => run(null, async () => {
    const mine = ++sequence;
    const d = await api('/api/admin/projects?' + new URLSearchParams(filters));
    if (mine !== sequence) return;
    const catName = (id) => tr(categories.find((c) => c.id === id), 'name');
    const go = (n) => { filters.page = n; load(); };
    results.replaceChildren(...[
      d.projects.length ? h('div', { class: 'list' }, d.projects.map((p) => projectCard(p,
        h('small', {}, p.contact_name, ' · ', h('span', { dir: 'ltr' }, p.phone), ' · ', catName(p.category_id))))) : h('p', { class: 'empty' }, t('common.empty')),
      h('div', { class: 'actions pager' },
        h('button', { type: 'button', class: 'btn ghost', disabled: d.page <= 1, onclick: () => go(d.page - 1) }, t('common.prev')),
        h('span', { dir: 'ltr' }, `${d.page} / ${d.pages}`),
        h('button', { type: 'button', class: 'btn ghost', disabled: d.page >= d.pages, onclick: () => go(d.page + 1) }, t('common.next')))].filter(Boolean));
  });
  let timer;
  const set = (k, v) => { filters[k] = v; filters.page = 1; };
  const bar = h('div', { class: 'filters' },
    h('input', { type: 'search', value: filters.q, placeholder: t('common.search'), 'aria-label': t('common.search'), oninput: (e) => { set('q', e.target.value); clearTimeout(timer); timer = setTimeout(load, 300); } }),
    h('select', { 'aria-label': t('project.status'), value: filters.status, onchange: (e) => { set('status', e.target.value); load(); } },
      h('option', { value: '' }, `${t('project.status')}: ${t('common.all')}`), STATUSES.map((s) => h('option', { value: s }, t('status.' + s)))),
    h('select', { 'aria-label': t('form.category'), value: filters.category, onchange: (e) => { set('category', e.target.value); load(); } },
      h('option', { value: '' }, `${t('form.category')}: ${t('common.all')}`), categories.map((c) => h('option', { value: c.id }, tr(c, 'name')))));
  await load();
  return [h('h1', {}, t('admin.projects')), bar, results];
}

/* ---------- single project ---------- */
async function downloadFile(file) {
  const parts = [];
  for (let i = 0; i < file.parts; i++) {
    const response = await fetch(`/api/admin/files/${file.id}?part=${i}`, { credentials: 'same-origin' });
    if (!response.ok) throw Object.assign(new Error(), { code: response.status === 401 ? 'unauthorized' : 'server' });
    parts.push(await response.blob());
  }
  const url = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' }));
  const link = h('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function projectScreen(id) {
  const [d, { categories }] = await Promise.all([api('/api/admin/projects/' + id), api('/api/admin/categories')]);
  const p = d.project;
  const f = d.financials || {};
  const base = '/api/admin/projects/' + id;
  const input = (name, value, attrs = {}) => h('input', { name, value: value ?? '', ...attrs });
  const select = (name, value, options) => h('select', { name, value }, options.map(([v, label]) => h('option', { value: v }, label)));
  const margin = h('strong', { class: 'margin' });
  const amount = (name) => input(name, f[name] || 0, { type: 'number', min: 0, step: 1, inputmode: 'numeric', dir: 'ltr', oninput: () => updateMargin() });
  const save = h('button', { type: 'submit', class: 'btn big' }, t('common.save'));
  const statusSelect = select('status', p.status, STATUSES.map((s) => [s, t('status.' + s)]));

  const form = h('form', { class: 'form' },
    h('div', { class: 'card pad' }, h('h2', {}, t('project.details')), h('div', { class: 'two' },
      field(t('project.status'), statusSelect),
      field(t('form.category'), select('category_id', p.category_id, categories.map((c) => [c.id, tr(c, 'name')]))),
      field(t('form.company'), input('company', p.company)),
      field(t('form.contact_name'), input('contact_name', p.contact_name)),
      field(t('form.phone'), input('phone', p.phone, { dir: 'ltr' })),
      field(t('form.whatsapp'), input('whatsapp', p.whatsapp, { dir: 'ltr' })),
      field(t('form.email'), input('email', p.email, { dir: 'ltr' })),
      field(t('form.budget'), select('budget', p.budget || '', ['', 'lt50', '50_150', '150_500', 'gt500', 'open'].map((b) => [b, t('budget.' + (b || 'none'))]))),
      field(t('form.deadline'), input('preferred_deadline', p.preferred_deadline, { type: 'date' })),
      field(t('project.deadline'), input('project_deadline', p.project_deadline, { type: 'date' })),
      field(t('project.delivery'), input('delivery_date', p.delivery_date, { type: 'date' })),
      field(t('project.freelancer'), input('freelancer', p.freelancer))),
    field(t('project.description'), h('textarea', { name: 'description', rows: 7, value: p.description }))),
    h('div', { class: 'card pad' }, h('h2', {}, t('fin.title')), h('div', { class: 'two' },
      field(t('fin.quotation'), amount('quotation')), field(t('fin.agreed'), amount('agreed_price')),
      field(t('fin.final'), amount('final_payment')), field(t('fin.freelancer_cost'), amount('freelancer_cost')),
      field(t('fin.extra'), amount('expenses')),
      field(t('fin.status'), select('payment_status', f.payment_status || 'unpaid', PAYMENTS.map((s) => [s, t('payment.' + s)])))),
    h('p', {}, t('fin.gross'), ': ', margin, h('br'), h('small', { class: 'muted' }, t('fin.formula')))),
    save);
  function updateMargin() {
    const n = (name) => Number(form.elements[name].value || 0);
    margin.replaceChildren(iqd(n('final_payment') - n('freelancer_cost') - n('expenses')));
  }
  updateMargin();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(save, async () => { await api(base, { method: 'PUT', data: Object.fromEntries(new FormData(form)) }); toast(t('common.saved')); await route(); });
  });

  const setStatus = (el, status) => run(el, async () => { await api(base + '/status', { method: 'POST', data: { status } }); toast(t('common.saved')); await route(); });

  const fileList = (kind) => {
    const list = d.files.filter((x) => x.kind === kind);
    if (!list.length) return h('p', { class: 'muted' }, t('common.none'));
    return h('ul', { class: 'files' }, list.map((x) => h('li', {},
      h('span', { dir: 'auto' }, x.name, ' ', h('small', { class: 'muted', dir: 'ltr' }, `${Math.ceil(x.size / 1024)} KB`)),
      h('span', { class: 'actions' },
        button(t('project.download'), (e) => run(e.currentTarget, () => downloadFile(x)), 'ghost'),
        button(t('common.delete'), async (e) => {
          const el = e.currentTarget;
          if (await confirmDialog(`${t('common.delete')}: ${x.name}?`)) run(el, async () => { await api('/api/admin/files/' + x.id, { method: 'DELETE' }); await route(); });
        }, 'danger')))));
  };
  const picker = h('input', { type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.webp,.docx,.zip', 'aria-label': t('project.deliverables') });
  const note = h('textarea', { rows: 3, maxlength: 3000, 'aria-label': t('project.notes') });
  const wa = p.whatsapp.replace(/\D/g, '').replace(/^0/, '964');

  return [
    h('a', { href: '#projects' }, t('common.back')),
    h('h1', {}, p.company),
    h('p', { class: 'actions' }, h('span', { class: 'reference', dir: 'ltr' }, p.reference), badge(p.status), h('span', { class: 'muted' }, t('project.submitted'), ': ', when(p.created_at))),
    h('div', { class: 'actions' },
      h('a', { class: 'btn ghost', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener noreferrer' }, t('contact.whatsapp')),
      h('a', { class: 'btn ghost', href: 'tel:' + p.phone.replace(/[^\d+]/g, '') }, t('contact.phone')),
      p.status !== 'delivered' ? button(t('project.mark_delivered'), (e) => setStatus(e.currentTarget, 'delivered')) : null),
    form,
    h('div', { class: 'card pad' }, h('h2', {}, t('project.attachments')), fileList('reference'),
      h('h2', {}, t('project.deliverables')), fileList('deliverable'), picker,
      button(t('project.upload'), (e) => run(e.currentTarget, async () => {
        if (!picker.files.length) throw Object.assign(new Error(), { code: 'required' });
        const data = new FormData();
        for (const file of picker.files) data.append('files', file);
        await api(base + '/files', { method: 'POST', form: data });
        toast(t('common.saved'));
        await route();
      }))),
    h('div', { class: 'card pad' }, h('h2', {}, t('project.notes')), note,
      button(t('project.add_note'), (e) => run(e.currentTarget, async () => { await api(base + '/notes', { method: 'POST', data: { body: note.value } }); await route(); })),
      d.notes.map((n) => h('div', { class: 'note' }, h('p', { class: 'pre', dir: 'auto' }, n.body), h('small', { class: 'muted' }, when(n.created_at))))),
    h('div', { class: 'card pad' }, h('h2', {}, t('project.history')), h('ul', { class: 'files' }, d.history.map((x) => h('li', {}, badge(x.status), when(x.created_at))))),
    button(t('common.delete'), async (e) => {
      const el = e.currentTarget;
      if (await confirmDialog(t('project.delete_confirm'))) run(el, async () => { await api(base, { method: 'DELETE' }); toast(t('common.deleted')); location.hash = 'projects'; });
    }, 'danger'),
  ];
}

window.addEventListener('hashchange', route);
document.addEventListener('DOMContentLoaded', boot);
