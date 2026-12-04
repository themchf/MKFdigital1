'use strict';
const app = document.getElementById('app');
const page = document.body.dataset.page;
let site = null;
let draft = {}; // keeps typed values when the language changes

const mediaUrl = (id) => '/api/media/' + id;
const content = (field, fallback) => site.content[lang]?.[field] || t(fallback);
const serviceUrl = (c, form) => `/service?slug=${encodeURIComponent(c.slug)}${form ? '#request' : ''}`;

function header() {
  const links = [['/', 'nav.home'], ['/services', 'nav.services'], ['/#work', 'nav.work'], ['/#how', 'nav.how'], ['/contact', 'nav.contact']];
  const nav = h('nav', { id: 'menu', 'aria-label': t('nav.menu') }, links.map(([href, key]) =>
    h('a', { href, onclick: () => nav.classList.remove('open'), 'aria-current': location.pathname === href ? 'page' : null }, t(key))));
  const toggle = h('button', { class: 'menu-btn', type: 'button', 'aria-controls': 'menu', 'aria-expanded': 'false', 'aria-label': t('nav.menu'),
    onclick: () => toggle.setAttribute('aria-expanded', String(nav.classList.toggle('open'))) }, '☰');
  return h('header', { class: 'top' }, h('div', { class: 'wrap bar' }, brand(), nav, languageSelect(render), toggle));
}

function socials() {
  const names = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube', x: 'X' };
  return Object.entries(names).filter(([k]) => /^https:\/\//i.test(site.settings[k] || ''))
    .map(([k, name]) => h('a', { href: site.settings[k], target: '_blank', rel: 'noopener noreferrer' }, name));
}

function footer() {
  return h('footer', {}, h('div', { class: 'wrap foot' },
    h('div', {}, brand(), h('p', {}, content('footer_text', 'footer.text')), h('p', { class: 'muted' }, t('by'))),
    h('div', { class: 'foot-links' }, h('a', { href: '/services' }, t('nav.services')), h('a', { href: '/contact' }, t('nav.contact')), socials())),
  h('p', { class: 'wrap muted' }, `© ${new Date().getFullYear()} MYTHICAL DIGITAL. ${t('footer.rights')}`));
}

function categoryCard(c, index) {
  return h('article', { class: 'card service' },
    c.image_id ? h('img', { src: mediaUrl(c.image_id), alt: '', loading: 'lazy' })
      : h('div', { class: 'visual v' + (index % 4), 'aria-hidden': 'true' }, h('span', { dir: 'ltr' }, String(index + 1).padStart(2, '0'))),
    h('div', { class: 'card-body' },
      h('h3', {}, tr(c, 'name')), h('p', {}, tr(c, 'description')),
      h('div', { class: 'actions' },
        h('a', { class: 'btn ghost', href: serviceUrl(c) }, t('services.explore')),
        h('a', { class: 'btn', href: serviceUrl(c, true) }, t('services.request')))));
}
const grid = (items) => (items.length ? h('div', { class: 'grid' }, items) : h('p', { class: 'empty' }, t('services.empty')));

function portfolioCards(items) {
  return h('div', { class: 'grid' }, items.map((p) => h('article', { class: 'card' },
    p.image_id ? h('img', { src: mediaUrl(p.image_id), alt: tr(p, 'title'), loading: 'lazy' }) : null,
    h('div', { class: 'card-body' }, h('h3', {}, tr(p, 'title')), h('p', {}, tr(p, 'description'))))));
}

const section = (id, title, ...body) => h('section', { id }, h('div', { class: 'wrap' }, h('h2', {}, title), body));

function home() {
  const featured = site.categories.filter((c) => c.featured);
  const heroImage = site.settings.hero_image;
  return [
    h('section', { class: 'hero' }, h('div', { class: 'wrap hero-grid' },
      h('div', {},
        h('p', { class: 'eyebrow' }, content('secondary_tagline', 'home.secondary')),
        h('h1', {}, content('hero_title', 'home.tagline')),
        h('p', { class: 'lead' }, content('hero_text', 'home.hero_text')),
        h('div', { class: 'actions' },
          h('a', { class: 'btn big', href: '/services' }, t('home.explore')),
          h('a', { class: 'btn ghost big', href: '/services#choose' }, t('home.request')))),
      heroImage ? h('img', { class: 'hero-img', src: mediaUrl(heroImage), alt: '' })
        : h('div', { class: 'orbit', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('img', { src: '/favicon.svg', alt: '' })))),
    section('services', t('home.services_title'),
      grid((featured.length ? featured : site.categories).map(categoryCard)),
      h('p', { class: 'center' }, h('a', { class: 'btn ghost', href: '/services' }, t('home.explore')))),
    section('how', t('home.how_title'), h('ol', { class: 'steps' }, [1, 2, 3, 4].map((n) =>
      h('li', { class: 'card pad' }, h('span', { class: 'num' }, n), h('h3', {}, t('home.step' + n)), h('p', {}, t(`home.step${n}d`)))))),
    section('work', t('home.work_title'), site.portfolio.length ? portfolioCards(site.portfolio.slice(0, 6)) : h('p', { class: 'empty' }, t('home.work_empty'))),
    section('why', t('home.why_title'), h('div', { class: 'grid four' }, [1, 2, 3, 4].map((n) =>
      h('div', { class: 'card pad' }, h('h3', {}, t('home.why' + n)), h('p', {}, t(`home.why${n}d`)))))),
    section('about', content('about_title', 'home.about_title'),
      h('p', { class: 'lead pre' }, content('about_text', 'home.about_text')),
      site.settings.about_image ? h('img', { class: 'about-img', src: mediaUrl(site.settings.about_image), alt: '', loading: 'lazy' }) : null),
    section('contact', t('contact.title'), contactBlock()),
  ];
}

function services() {
  return section('choose', t('services.title'), h('p', { class: 'lead' }, t('services.sub')), grid(site.categories.map(categoryCard)));
}

function newKey() { return crypto.randomUUID(); }

function requestForm(category) {
  const keep = (el) => { if (draft[el.name] !== undefined) el.value = draft[el.name]; el.addEventListener('input', () => { draft[el.name] = el.value; }); return el; };
  const input = (name, attrs = {}) => keep(h('input', { name, ...attrs }));
  const { maxBytes, maxFiles } = site.upload;
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  draft.key ||= newKey();
  const button = h('button', { class: 'btn big', type: 'submit' }, t('form.submit'));
  const form = h('form', { class: 'card pad form', novalidate: true },
    h('h2', {}, t('form.title')),
    h('p', { class: 'muted' }, t('form.no_payment')),
    field(t('form.category'), h('input', { name: 'category_name', value: tr(category, 'name'), readonly: true })),
    h('div', { class: 'two' },
      field(t('form.company'), input('company', { required: true, maxlength: 120, autocomplete: 'organization' })),
      field(t('form.contact_name'), input('contact_name', { required: true, maxlength: 120, autocomplete: 'name' })),
      field(t('form.phone'), input('phone', { required: true, type: 'tel', dir: 'ltr', maxlength: 25, autocomplete: 'tel' })),
      field(t('form.whatsapp'), input('whatsapp', { required: true, type: 'tel', dir: 'ltr', maxlength: 25 }))),
    field(t('form.email'), input('email', { type: 'email', dir: 'ltr', maxlength: 120, autocomplete: 'email' }), { optional: true }),
    field(t('form.description'), keep(h('textarea', { name: 'description', required: true, rows: 7, minlength: 10, maxlength: 5000 })), { hint: t('form.description_hint') }),
    h('div', { class: 'two' },
      field(t('form.budget'), keep(h('select', { name: 'budget' }, ['', 'lt50', '50_150', '150_500', 'gt500', 'open'].map((b) => h('option', { value: b }, t('budget.' + (b || 'none')))))), { optional: true }),
      field(t('form.deadline'), input('deadline', { type: 'date', required: true, min: today }))),
    field(t('form.files'), h('input', { name: 'files', type: 'file', multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.webp,.docx,.zip' }),
      { optional: true, hint: t('form.files_hint', { n: maxFiles, mb: maxBytes / 1048576 }) }),
    h('input', { name: 'website', class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }),
    button);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    clearErrors(form);
    const el = form.elements;
    for (const name of ['company', 'contact_name', 'phone', 'whatsapp', 'description', 'deadline']) {
      if (!el[name].value.trim()) return showFieldError(form, name, t('error.required'));
    }
    for (const name of ['company', 'contact_name']) if (el[name].value.trim().length < 2) return showFieldError(form, name, t('error.too_short'));
    for (const name of ['phone', 'whatsapp']) if (!/^\+?[\d٠-٩۰-۹ ()-]{7,25}$/.test(el[name].value.trim())) return showFieldError(form, name, t('error.invalid_phone'));
    if (el.email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.email.value.trim())) return showFieldError(form, 'email', t('error.invalid_email'));
    if (el.description.value.trim().length < 10) return showFieldError(form, 'description', t('error.too_short'));
    if (el.deadline.value < today) return showFieldError(form, 'deadline', t('error.past_date'));
    const files = [...el.files.files];
    if (files.length > maxFiles) return showFieldError(form, 'files', t('error.too_many_files'));
    if (files.reduce((n, f) => n + f.size, 0) > maxBytes) return showFieldError(form, 'files', t('error.file_too_large'));

    const data = new FormData(form);
    data.delete('category_name');
    data.set('category', category.slug);
    data.set('language', lang);
    data.set('submission_key', draft.key);
    button.disabled = true;
    button.textContent = t('form.sending');
    try {
      const { reference } = await api('/api/projects', { method: 'POST', form: data });
      draft = {};
      const done = h('div', { class: 'card pad success', role: 'status', tabindex: '-1' },
        h('div', { class: 'tick', 'aria-hidden': 'true' }, '✓'), h('h2', {}, t('form.success_title')), h('p', {}, t('form.success_text')),
        h('p', { class: 'reference', dir: 'ltr' }, reference),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => render() }, t('form.another')));
      form.replaceWith(done);
      done.focus();
    } catch (e) {
      if (!(e.field && showFieldError(form, e.field, errorText(e)))) toast(errorText(e), 'error');
      button.disabled = false;
      button.textContent = t('form.submit');
    }
  });
  return form;
}

function service() {
  const category = site.categories.find((c) => c.slug === new URLSearchParams(location.search).get('slug'));
  if (!category) return section('missing', t('services.missing'), h('a', { class: 'btn', href: '/services' }, t('nav.services')));
  document.title = `${tr(category, 'name')} | MYTHICAL DIGITAL`;
  const list = tr(category, 'services').split('\n').map((s) => s.trim()).filter(Boolean);
  const work = site.portfolio.filter((p) => p.category_id === category.id);
  return [
    h('section', {}, h('div', { class: 'wrap' },
      h('a', { href: '/services' }, t('common.back')),
      h('h1', {}, tr(category, 'name')),
      h('p', { class: 'lead pre' }, tr(category, 'description')),
      category.image_id ? h('img', { class: 'about-img', src: mediaUrl(category.image_id), alt: '' }) : null,
      list.length ? [h('h2', {}, t('services.available')), h('ul', { class: 'chips' }, list.map((s) => h('li', {}, s)))] : null)),
    work.length ? section('examples', t('services.examples'), portfolioCards(work)) : null,
    h('section', { id: 'request' }, h('div', { class: 'wrap narrow' }, requestForm(category))),
  ];
}

function contactBlock() {
  const s = site.settings;
  const digits = (s.whatsapp || '').replace(/\D/g, '');
  const rows = [
    s.whatsapp && ['contact.whatsapp', h('a', { href: 'https://wa.me/' + digits, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr' }, s.whatsapp)],
    s.email && ['contact.email', h('a', { href: 'mailto:' + s.email, dir: 'ltr' }, s.email)],
    s.phone && ['contact.phone', h('a', { href: 'tel:' + s.phone.replace(/[^\d+]/g, ''), dir: 'ltr' }, s.phone)],
    s.address && ['contact.address', h('span', {}, s.address)],
  ].filter(Boolean);
  const links = socials();
  const button = h('button', { class: 'btn', type: 'submit' }, t('contact.send'));
  const form = h('form', { class: 'card pad form', novalidate: true },
    field(t('contact.name'), h('input', { name: 'name', maxlength: 120, autocomplete: 'name' })),
    field(t('contact.how'), h('input', { name: 'contact', maxlength: 120 })),
    field(t('contact.message'), h('textarea', { name: 'message', rows: 5, maxlength: 3000 })),
    h('input', { name: 'website', class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }),
    button);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    clearErrors(form);
    const data = Object.fromEntries(new FormData(form));
    for (const [name, min] of [['name', 2], ['contact', 5], ['message', 10]]) {
      if (!data[name].trim()) return showFieldError(form, name, t('error.required'));
      if (data[name].trim().length < min) return showFieldError(form, name, t('error.too_short'));
    }
    button.disabled = true;
    try { await api('/api/contact', { method: 'POST', data }); form.reset(); toast(t('contact.sent')); }
    catch (e) { toast(errorText(e), 'error'); }
    button.disabled = false;
  });
  return h('div', { class: 'contact-grid' },
    h('div', { class: 'card pad' },
      rows.length ? rows.map(([key, value]) => h('p', {}, h('span', { class: 'muted' }, t(key)), h('br'), value)) : h('p', { class: 'muted' }, t('contact.pending')),
      links.length ? [h('h3', {}, t('contact.social')), h('div', { class: 'foot-links' }, links)] : null),
    form);
}

const views = {
  home, services, service,
  contact: () => section('contact', t('contact.title'), h('p', { class: 'lead' }, t('contact.sub')), contactBlock()),
  missing: () => section('missing', t('common.notfound'), h('a', { class: 'btn', href: '/' }, t('nav.home'))),
};

function render() {
  document.title = 'MYTHICAL DIGITAL';
  app.replaceChildren(h('a', { class: 'skip', href: '#main' }, t('nav.skip')), header(), h('main', { id: 'main' }, views[page]()), footer());
}

let scrolled = false;
async function load() {
  app.replaceChildren(h('p', { class: 'loading', role: 'status' }, t('common.loading')));
  try {
    site = await api('/api/site');
    render();
    if (!scrolled && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    scrolled = true;
  } catch (e) {
    app.replaceChildren(h('div', { class: 'empty' }, h('p', {}, errorText(e)), h('button', { class: 'btn', type: 'button', onclick: load }, t('common.retry'))));
  }
}
load();
