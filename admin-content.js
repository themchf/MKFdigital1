'use strict';
// Categories, portfolio, website content and messages.
const LANG_CODES = ['en', 'ckb', 'ar'];

/** Resizes an image in the browser and uploads it (keeps storage small). */
async function uploadImage(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw Object.assign(new Error(), { code: 'file_type' }); });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = h('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let blob;
  for (const quality of [0.84, 0.7, 0.55, 0.4]) {
    blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', quality));
    if (blob.type !== 'image/webp') blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality)); // older Safari
    if (blob.size <= 500 * 1024) break;
  }
  const data = new FormData();
  data.append('files', blob, 'image.' + (blob.type === 'image/webp' ? 'webp' : 'jpg'));
  return (await api('/api/admin/media', { method: 'POST', form: data })).ids[0];
}

function imageField(label, initial) {
  let id = initial || '';
  const preview = h('div', { class: 'preview' });
  const show = () => preview.replaceChildren(...(id ? [h('img', { src: '/api/media/' + id, alt: '' }), button(t('cat.remove_image'), () => { id = ''; show(); }, 'ghost')] : []));
  const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': label,
    onchange: () => run(input, async () => { if (input.files[0]) { id = await uploadImage(input.files[0]); show(); } }) });
  show();
  return { node: h('div', { class: 'field' }, h('label', {}, label), preview, input), get value() { return id; } };
}

/** One block of inputs per language. */
function languageFields(fields, values) {
  const controls = {};
  const node = LANG_CODES.map((code) => h('fieldset', { dir: code === 'en' ? 'ltr' : 'rtl', lang: code },
    h('legend', {}, t('lang.' + code)),
    fields.map(([name, label, rows]) => {
      const el = rows ? h('textarea', { name: `${code}_${name}`, rows, value: values?.[code]?.[name] || '' }) : h('input', { name: `${code}_${name}`, value: values?.[code]?.[name] || '' });
      (controls[code] ||= {})[name] = el;
      return field(label, el);
    })));
  return { node, read: () => Object.fromEntries(LANG_CODES.map((c) => [c, Object.fromEntries(Object.entries(controls[c]).map(([k, el]) => [k, el.value]))])) };
}

const check = (name, label, on) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name, checked: Boolean(on) }), label);

function editor(host, title, nodes, onSave) {
  const save = h('button', { type: 'submit', class: 'btn big' }, t('common.save'));
  const form = h('form', { class: 'card pad form', novalidate: true }, h('h2', {}, title), nodes,
    h('div', { class: 'actions' }, save, button(t('common.cancel'), () => host.replaceChildren(), 'ghost')));
  form.addEventListener('submit', (e) => { e.preventDefault(); run(save, async () => { await onSave(form); toast(t('common.saved')); await route(); }); });
  host.replaceChildren(form);
  form.scrollIntoView({ behavior: 'smooth' });
}

const removeButton = (url, question) => button(t('common.delete'), async (e) => {
  const el = e.currentTarget;
  if (await confirmDialog(question)) run(el, async () => {
    const r = await api(url, { method: 'DELETE' });
    toast(t(r.archived ? 'cat.was_archived' : 'common.deleted'));
    await route();
  });
}, 'danger');

const row = (title, sub, ...actions) => h('div', { class: 'card row' }, h('div', {}, h('strong', {}, title), h('small', { class: 'muted' }, sub)), h('div', { class: 'actions' }, actions));

async function categoriesScreen() {
  const { categories } = await api('/api/admin/categories');
  const host = h('div', {});
  const open = (c) => {
    const image = imageField(t('cat.image'), c?.image_id);
    const texts = languageFields([['name', t('cat.name')], ['description', t('cat.description'), 3], ['services', t('cat.services'), 4]], c?.t);
    editor(host, c ? t('common.edit') : t('cat.add'), [
      field(t('cat.slug'), h('input', { name: 'slug', dir: 'ltr', value: c?.slug || '', placeholder: 'ai-solutions', maxlength: 60 })),
      field(t('cat.order'), h('input', { name: 'sort_order', type: 'number', dir: 'ltr', value: c ? c.sort_order : categories.length + 1 })),
      check('active', t('cat.active'), c ? c.active : true), check('featured', t('cat.featured'), c ? c.featured : true),
      image.node, texts.node,
    ], (form) => api('/api/admin/categories' + (c ? '/' + c.id : ''), { method: c ? 'PUT' : 'POST', data: {
      slug: form.elements.slug.value, sort_order: Number(form.elements.sort_order.value), active: form.elements.active.checked,
      featured: form.elements.featured.checked, image_id: image.value, t: texts.read() } }));
  };
  return [
    h('h1', {}, t('admin.categories')), button(t('cat.add'), () => open(null)), host,
    h('div', { class: 'list' }, categories.map((c) => row(tr(c, 'name'),
      [h('span', { dir: 'ltr' }, c.slug), ' · ', t(c.archived ? 'cat.archived' : c.active ? 'cat.active' : 'cat.inactive'), ' · ', t('admin.projects'), ': ', c.projects],
      button(t('common.edit'), () => open(c), 'ghost'), removeButton('/api/admin/categories/' + c.id, t('cat.delete_confirm'))))),
  ];
}

async function portfolioScreen() {
  const [{ portfolio }, { categories }] = await Promise.all([api('/api/admin/portfolio'), api('/api/admin/categories')]);
  const host = h('div', {});
  const open = (p) => {
    const image = imageField(t('cat.image'), p?.image_id);
    const texts = languageFields([['title', t('port.title')], ['description', t('cat.description'), 3]], p?.t);
    editor(host, p ? t('common.edit') : t('port.add'), [
      field(t('form.category'), h('select', { name: 'category_id', value: p?.category_id || '' }, h('option', { value: '' }, t('common.none')), categories.map((c) => h('option', { value: c.id }, tr(c, 'name'))))),
      field(t('cat.order'), h('input', { name: 'sort_order', type: 'number', dir: 'ltr', value: p?.sort_order ?? 0 })),
      check('active', t('cat.active'), p ? p.active : true), check('featured', t('cat.featured'), p?.featured),
      image.node, texts.node,
    ], (form) => api('/api/admin/portfolio' + (p ? '/' + p.id : ''), { method: p ? 'PUT' : 'POST', data: {
      category_id: form.elements.category_id.value, sort_order: Number(form.elements.sort_order.value), active: form.elements.active.checked,
      featured: form.elements.featured.checked, image_id: image.value, t: texts.read() } }));
  };
  return [
    h('h1', {}, t('admin.portfolio')), button(t('port.add'), () => open(null)), host,
    portfolio.length ? h('div', { class: 'list' }, portfolio.map((p) => row(tr(p, 'title'), t(p.active ? 'cat.active' : 'cat.inactive'),
      button(t('common.edit'), () => open(p), 'ghost'), removeButton('/api/admin/portfolio/' + p.id, t('port.delete_confirm')))))
      : h('p', { class: 'empty' }, t('common.empty')),
  ];
}

async function contentScreen() {
  const d = await api('/api/admin/content');
  const texts = languageFields(['secondary_tagline', 'hero_title', 'hero_text', 'about_title', 'about_text', 'footer_text']
    .map((f) => [f, t('content.' + f), f.endsWith('_text') ? 3 : 0]), d.content);
  const labels = { email: t('contact.email'), phone: t('contact.phone'), whatsapp: t('contact.whatsapp') + ' (+964…)', address: t('contact.address'),
    facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', x: 'X' };
  const contacts = Object.entries(labels).map(([k, label]) => field(label, h('input', { name: k, value: d.settings[k] || '', dir: k === 'address' ? 'auto' : 'ltr', maxlength: 300 })));
  const hero = imageField(t('content.hero_image'), d.settings.hero_image);
  const about = imageField(t('content.about_image'), d.settings.about_image);
  const save = h('button', { type: 'submit', class: 'btn big' }, t('common.save'));
  const form = h('form', { class: 'form' },
    h('div', { class: 'card pad' }, h('h2', {}, t('admin.content')), h('p', { class: 'muted' }, t('content.hint')), texts.node, hero.node, about.node),
    h('div', { class: 'card pad' }, h('h2', {}, t('content.contacts')), h('div', { class: 'two' }, contacts)),
    save);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(save, async () => {
      const settings = Object.fromEntries(Object.keys(labels).map((k) => [k, form.elements[k].value]));
      Object.assign(settings, { hero_image: hero.value, about_image: about.value });
      await api('/api/admin/content', { method: 'PUT', data: { settings, content: texts.read() } });
      toast(t('common.saved'));
    });
  });
  return [h('h1', {}, t('admin.content')), form];
}

async function messagesScreen() {
  const { messages } = await api('/api/admin/messages');
  return [h('h1', {}, t('admin.messages')),
    messages.length ? h('div', { class: 'list' }, messages.map((m) => h('div', { class: 'card pad' },
      h('strong', { dir: 'auto' }, m.name), h('p', { dir: 'ltr' }, m.contact), h('p', { class: 'pre', dir: 'auto' }, m.message),
      h('p', {}, h('small', { class: 'muted' }, when(m.created_at))),
      removeButton('/api/admin/messages/' + m.id, t('common.delete') + '?'))))
      : h('p', { class: 'empty' }, t('common.empty'))];
}
