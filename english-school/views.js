const config = require('./config');
const { t, defaults: textDefaults } = require('./i18n');

// Тривалість заняття підставляється в усі тексти як {min}.
textDefaults.min = config.lessonDuration;

// ---------- Утиліти ----------

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const h = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const LOCALES = { uk: 'uk-UA', en: 'en-GB' };
const money = (amount, lang) => `${Number(amount).toLocaleString(LOCALES[lang], { maximumFractionDigits: 0 })} ${config.currency}`;

const date = (value, lang) =>
  value ? new Date(value.replace(' ', 'T') + 'Z').toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric' }) : '';

const dateTime = (value, lang) =>
  value ? new Date(value.replace(' ', 'T') + 'Z').toLocaleString(LOCALES[lang], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' }) : '';

// Календарна дата 'YYYY-MM-DD' (останній день абонемента тощо).
const day = (value, lang) =>
  value ? new Date(`${value}T12:00:00Z`).toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';

const LEVEL_CODES = ['unknown', 'A1', 'A2', 'B1', 'B2', 'C1'];

const MESSAGE_TYPES = {
  'progress.badScore': 'error', 'progress.empty': 'error', 'progress.parentAdded': 'success',
  'admin.teacherHidden': 'info', 'admin.photoError': 'error',
  'admin.backupMade': 'success',
  registered: 'success', loggedout: 'info', login_required: 'info', profile_saved: 'success',
  password_changed: 'success', paid: 'success', payment_pending: 'success', too_many: 'error', teacher_chosen: 'success',
  booked: 'success', booking_short: 'error', booking_paid: 'info', booked_trial: 'success', booked_trial_more: 'success', booked_pay: 'success', booked_trial_pay: 'success', booked_unpaid: 'info', booked_many: 'success', booked_partly: 'info', booking_too_many: 'error', order_cancelled: 'info', booking_cancelled: 'info', booking_taken: 'error', booking_no_lessons: 'error', booking_too_late: 'error',
  review_sent: 'success', review_short: 'error', review_wait: 'info', receipt_bad: 'error',
  'teacher.scheduleSaved': 'success', 'teacher.bookingCancelled': 'info', 'admin.bookingCancelled': 'info',
  'admin.saved': 'success', 'admin.deleted': 'info', 'admin.held': 'success', 'admin.undone': 'info',
  'admin.subSaved': 'success', 'admin.trialSaved': 'success', 'admin.subs.adjusted': 'success', 'admin.subs.transferred': 'success', 'admin.subs.adjustBad': 'error', 'admin.subs.adjustUsed': 'error', 'admin.subs.transferNoUser': 'error', 'admin.subs.transferBad': 'error', 'admin.subs.granted': 'success', 'admin.subs.grantPhone': 'error', 'admin.subs.grantName': 'error', 'admin.subs.grantBad': 'error', booking_after_sub: 'error',
  'admin.marked': 'success', 'teacher.marked': 'success', 'admin.lessonAdded': 'success', 'admin.lessonHeld': 'success', 'admin.lessonTaken': 'error',
  'admin.lessonError': 'error', 'teacher.lessonSaved': 'success', 'teacher.lessonBooked': 'success', 'teacher.lessonTaken': 'error', 'teacher.lessonError': 'error',
  'admin.confirmed': 'success', 'admin.cancelled': 'info', 'admin.settings.tgTestSent': 'success',
  'admin.teacherAssigned': 'success', 'admin.roleSaved': 'success', 'teacher.held': 'success',
};

// Дати графіка: «пт, 27 лист.» і назви днів тижня (1 — понеділок).
const dayLabel = (date, lang) => new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALES[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekdayName = (n, lang, style = 'long') => new Date(Date.UTC(2024, 0, n, 12)).toLocaleDateString(LOCALES[lang], { weekday: style, timeZone: 'UTC' });
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const levelLabel = (code, lang) => t(lang, `level.${LEVEL_CODES.includes(code) ? code : 'unknown'}`);

function levelOptions(lang, selected) {
  return LEVEL_CODES.map((k) => `<option value="${k}"${selected === k ? ' selected' : ''}>${h(t(lang, `level.${k}`))}</option>`).join('');
}

// «4 заняття», «8 занять», «22 заняття», «12 занять».
const lessonsLabel = (n, lang) => {
  if (n === 1) return t(lang, 'product.lesson1');
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return t(lang, few ? 'product.lessonsFew' : 'product.lessons', { n });
};
const productName = (productId, lang) => {
  const product = config.product(productId) || config.subjectProduct(productId, { evenHidden: true });
  if (product && product.subject) {
    const s = require('./db').subjects.get(product.subject);
    const name = s ? (lang === 'en' ? s.name_en : s.name_uk) : product.subject;
    return `${name}: ${product.base === 'single' ? t(lang, 'product.single') : t(lang, 'product.pack', { lessons: lessonsLabel(product.lessons, lang) })}`;
  }
  const format = product ? product.format : 'individual';
  const lessons = lessonsLabel(product ? product.lessons : 8, lang);
  const single = (product ? product.base : productId) === 'single';
  if (format === 'individual') return single ? t(lang, 'product.single') : t(lang, 'product.pack', { lessons });
  return t(lang, `product.${format}.${single ? 'single' : 'pack'}`, { lessons });
};

// Формати занять: індивідуально, у парі, у групі.
const FORMAT_ICON = { individual: '👤', pair: '👫', group: '👥' };
const formatLabel = (format, lang) => t(lang, `format.${format || 'individual'}`);
// Склад: «з напарником (Оля)», «підберемо пару», «вас 3», «додамо в групу».
function partyText(o, lang) {
  const format = o.format || 'individual';
  const names = o.party_names ? ` (${o.party_names})` : '';
  if (format === 'pair') return o.party_mode === 'with' ? t(lang, 'party.pairWith') + names : t(lang, 'party.pairFind');
  if (format === 'group') return (o.people || 1) > 1 ? t(lang, 'party.groupWith', { n: o.people }) + names : t(lang, 'party.groupFind');
  return '';
}
const formatParty = (o, lang) => [formatLabel(o.format, lang), partyText(o, lang)].filter(Boolean).join(' · ');
const orderName = (o, lang) => {
  const p = config.product(o.product);
  const qty = p && p.base === 'single' && o.lessons > 1 ? ` × ${o.lessons}` : '';
  return [productName(o.product, lang) + qty, partyText(o, lang)].filter(Boolean).join(' · ');
};
const formatBadge = (o, lang) => (o.format && o.format !== 'individual'
  ? `<span class="tag tag-format">${FORMAT_ICON[o.format]} ${h(formatParty(o, lang))}</span>` : '');
const perLabel = (format, lang) => t(lang, format === 'individual' ? 'format.perLesson' : 'format.perPerson');

// Перемикач форматів без JavaScript: радіокнопки + вкладки + панелі (див. .fmt у styles.css).
function formatSwitch(name, lang, content) {
  return `
    <div class="fmt">
      ${config.FORMATS.map((f, i) => `<input type="radio" class="fmt-in fmt-in-${f}" name="${name}" id="${name}-${f}"${i ? '' : ' checked'}>`).join('')}
      <div class="fmt-tabs">
        ${config.FORMATS.map((f) => `
        <label class="fmt-tab fmt-tab-${f}" for="${name}-${f}">
          <span class="fmt-ico" aria-hidden="true">${FORMAT_ICON[f]}</span>
          <b>${formatLabel(f, lang)}</b>
          <small>${money(config.formatPrice(f), lang)} ${perLabel(f, lang)}</small>
        </label>`).join('')}
      </div>
      ${config.FORMATS.map((f) => `<div class="fmt-panel fmt-panel-${f}">${content(f)}</div>`).join('')}
    </div>`;
}
const paymentStatus = (status, lang) => (['paid', 'pending', 'cancelled'].includes(status) ? t(lang, `pay.${status}`) : status);

// Telegram та Instagram можна вказати як @ім'я, ім'я або посилання.
function socialUrl(value, base) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  return `${base}${v.replace(/^@/, '').replace(/^(t\.me|instagram\.com)\//i, '')}`;
}

const handle = (value) => {
  const v = String(value || '').trim().replace(/\/+$/, '');
  return v.startsWith('@') ? v : `@${v.split('/').pop()}`;
};

const icon = {
  check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  cross: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  quote: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5H4.5z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  globe: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>',
  user: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/></svg>',
  telegram: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M21 4.5L3 11.5l6 2 2 6 3.5-4 4.5 3.5z"/><path d="M9 13.5l8-6"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".8" fill="currentColor"/></svg>',
};

// Контакти школи, які заповнено в налаштуваннях.
function contacts() {
  const list = [];
  if (config.telegram) list.push({ href: socialUrl(config.telegram, 'https://t.me/'), label: handle(config.telegram), icon: icon.telegram, external: true });
  if (config.phone) list.push({ href: `tel:${config.phone.replace(/[^+\d]/g, '')}`, label: config.phone, icon: icon.phone });
  if (config.email) list.push({ href: `mailto:${config.email}`, label: config.email, icon: icon.mail });
  if (config.instagram) list.push({ href: socialUrl(config.instagram, 'https://instagram.com/'), label: handle(config.instagram), icon: icon.instagram, external: true });
  return list;
}

const contactLinks = (cls = 'contact-links') => {
  const list = contacts();
  return list.length
    ? `<div class="${cls}">${list.map((c) => `<a href="${h(c.href)}"${c.external ? ' target="_blank" rel="noopener"' : ''}>${c.icon}<span>${h(c.label)}</span></a>`).join('')}</div>`
    : '';
};

// ---------- Аналітика (Meta Pixel і Google Analytics) ----------

const GA_EVENTS = { Lead: 'generate_lead', CompleteRegistration: 'sign_up', InitiateCheckout: 'begin_checkout', Purchase: 'purchase', ViewContent: 'view_teacher' };

// Які теги налаштовано (порожньо — банер згоди не потрібен).
function trackingIds() {
  const pixel = /^\d{6,20}$/.test(config.metaPixelId) ? config.metaPixelId : '';
  const ga = /^G-[A-Z0-9]{4,20}$/i.test(config.gaId) ? config.gaId : '';
  // Тег Google (Google Ads): GTM-… вантажиться через gtm.js, AW-/GT-/G- — через gtag/js.
  const tag = /^(GTM|GT|AW|G)-[A-Z0-9]{4,20}$/i.test(config.googleTagId) ? config.googleTagId : '';
  // Конверсії Google Ads (send_to з тегу події): тег AW-… вантажиться сам, навіть якщо в GTM його немає.
  const sendTo = (v) => (/^AW-\d{6,15}\/[\w-]{4,40}$/.test(v) ? v : '');
  const adsTo = { Purchase: sendTo(config.adsPurchase), Lead: sendTo(config.adsLead) };
  const aw = Object.values(adsTo).filter(Boolean).map((v) => v.split('/')[0]);
  return { pixel, ga, tag, adsTo, aw, any: Boolean(pixel || ga || tag || aw.length) };
}

// Аналітика зі згодою: Google Consent Mode v2 (до згоди — без cookie й рекламних ідентифікаторів),
// Meta Pixel вантажиться лише після «Прийняти все». Події мають event_id — для зведення з Conversions API.
function analytics(events = [], consent = '') {
  const { pixel, ga, tag, adsTo, aw, any } = trackingIds();
  if (!any) return '';
  const granted = consent === 'all';
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const state = granted ? 'granted' : 'denied';
  let out = `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',${json({ ad_storage: state, ad_user_data: state, ad_personalization: state, analytics_storage: state, wait_for_update: 500 })});gtag('set','ads_data_redaction',${granted ? 'false' : 'true'});</script>\n`;
  const ids = [...new Set([tag, ga, ...aw].filter(Boolean))];
  if (ids.length) {
    out += ids.map((id) => (/^GTM-/i.test(id)
      ? `<script async src="https://www.googletagmanager.com/gtm.js?id=${id}"></script>`
      : `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>`)).join('\n');
    out += `
<script>${/^GTM-/i.test(tag) ? "dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});" : ''}gtag('js',new Date());${
  ids.filter((id) => !/^GTM-/i.test(id)).map((id) => `gtag('config',${json(id)});`).join('')
}${
  events.map((e) => `gtag('event',${json(GA_EVENTS[e.name] || e.name)},${json({ ...(e.value ? { value: e.value, currency: 'UAH' } : {}), ...(e.transaction ? { transaction_id: String(e.transaction) } : {}) })});`).join('')
}${
  events.filter((e) => adsTo[e.name]).map((e) => `gtag('event','conversion',${json({ send_to: adsTo[e.name], ...(e.value ? { value: e.value, currency: 'UAH' } : {}), ...(e.transaction ? { transaction_id: String(e.transaction) } : {}) })});`).join('')
}</script>`;
  }
  if (pixel) {
    const track = events.map((e) => `fbq('track',${json(e.name)},${json(e.value ? { value: e.value, currency: 'UAH' } : {})}${e.id ? `,${json({ eventID: String(e.id) })}` : ''});`).join('');
    out += `<script>window.inkPixel=function(){if(window.fbq)return;!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${json(pixel)});fbq('track','PageView');${track}};${granted ? 'inkPixel();' : ''}</script>`;
  }
  return out;
}

// Банер згоди на cookie (показуємо, лише якщо на сайті є рекламні/аналітичні теги).
function consentBanner(lang, consent) {
  if (!trackingIds().any) return '';
  const L2 = (uk, en) => (lang === 'en' ? en : uk);
  return `
<div class="consent" data-consent${consent ? ' hidden' : ''} role="dialog" aria-live="polite" aria-label="${h(L2('Налаштування cookie', 'Cookie settings'))}">
  <p>${L2('Ми використовуємо необхідні cookie для роботи сайту, а з вашої згоди — аналітичні й рекламні (Google, Meta), щоб розуміти, яка реклама працює. Ваші ім’я, вік і пошту рекламним сервісам не передаємо.', 'We use essential cookies to run the site and, with your consent, analytics and advertising cookies (Google, Meta) to see which ads work. We never pass your name, age or email to ad platforms.')} <a href="/privacy">${L2('Докладніше', 'Learn more')}</a></p>
  <div class="consent-actions">
    <button type="button" class="btn btn-small btn-ghost" data-consent-set="necessary">${L2('Лише необхідні', 'Essential only')}</button>
    <button type="button" class="btn btn-small btn-dark" data-consent-set="all">${L2('Прийняти все', 'Accept all')}</button>
  </div>
</div>`;
}

// ---------- Каркас сторінки ----------

function langSwitch(lang) {
  return `
    <div class="lang-switch" role="group" aria-label="${h(t(lang, 'lang.switch'))}">
      ${icon.globe}
      <a href="/lang/uk" hreflang="uk" lang="uk"${lang === 'uk' ? ' aria-current="true"' : ''}>UA</a>
      <a href="/lang/en" hreflang="en" lang="en"${lang === 'en' ? ' aria-current="true"' : ''}>EN</a>
    </div>`;
}

function layout(ctx, { title, description: pageDescription, body, bodyClass = '', events = [], noindex = false, notice, error, jsonld = null }) {
  const { lang, user, msg, origin, path, hasTeachers, hasReviews } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const name = config.schoolName;
  const flashType = MESSAGE_TYPES[msg];
  const flashText = flashType && (/^(admin|teacher|progress)\./.test(msg) ? T(msg) : T(`msg.${msg}`));
  const pageTitle = title ? `${title} — ${name}` : `${name} — ${T('meta.title')}`;
  const description = pageDescription || T('meta.description', { price: money(config.lessonPrice, lang) });
  const base = config.siteUrl || origin;
  const onHome = path === '/';
  const anchor = (id) => (onHome ? `#${id}` : `/#${id}`);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(pageTitle)}</title>
<meta name="description" content="${h(description)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${h(base + path + (lang === 'en' ? '?lang=en' : ''))}">
<link rel="alternate" hreflang="uk" href="${h(base + path)}">
<link rel="alternate" hreflang="en" href="${h(`${base + path}?lang=en`)}">
<link rel="alternate" hreflang="x-default" href="${h(base + path)}">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${h(name)}">
<meta property="og:title" content="${h(pageTitle)}">
<meta property="og:description" content="${h(description)}">
<meta property="og:url" content="${h(base + path + (lang === 'en' ? '?lang=en' : ''))}">
<meta property="og:image" content="${h(base)}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${lang === 'uk' ? 'uk_UA' : 'en_GB'}">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#3a2840">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css?v=51">
${analytics(events, ctx.consent)}
</head>
<body class="${h(bodyClass)}">
<a class="skip-link" href="#main">${lang === 'uk' ? 'Перейти до вмісту' : 'Skip to content'}</a>
<header class="site-header">
  <div class="container header-inner">
    <a class="logo" href="/">
      <span class="logo-mark">${h(name[0])}</span>
      <span>${h(name)}<small>${h(config.tagline)}</small></span>
    </a>
    <div class="header-tools">
      ${langSwitch(lang)}
      <button class="nav-toggle" aria-label="${h(T('nav.menu'))}" aria-expanded="false"><span></span><span></span></button>
    </div>
    <nav class="nav">
      <a href="${anchor('pricing')}">${T('nav.pricing')}</a>
      ${hasTeachers ? `<a href="/teachers">${T('nav.teachers')}</a>` : ''}
      <a href="${anchor('lessons')}">${lang === 'en' ? 'Lessons' : 'Як навчаємо'}</a>
      ${hasReviews ? `<a href="${anchor('reviews')}">${T('nav.reviews')}</a>` : ''}
      <a href="${anchor('faq')}">${T('nav.faq')}</a>
      ${adventLive() ? `<a href="/advent">${T('nav.advent')}</a>` : ''}
      ${user
        ? `${user.is_admin ? `<a href="/admin">${T('nav.admin')}</a>` : ''}
           <a class="btn btn-small btn-dark" href="${user.is_teacher ? '/teacher' : '/dashboard'}">${icon.user} ${T(user.is_teacher ? 'nav.teacher' : 'nav.cabinet')}</a>`
        : `<a href="/login">${T('nav.login')}</a>
           <a class="btn btn-small btn-dark" href="/trial">${T('nav.consult')}</a>`}
    </nav>
  </div>
</header>
${flashType ? `<div class="container"><div class="flash flash-${flashType}" role="status">${h(flashText)}</div></div>` : ''}
${notice ? `<div class="container"><div class="flash flash-success" role="status">${h(notice)}</div></div>` : ''}
${error ? `<div class="container"><div class="flash flash-error" role="alert">${h(error)}</div></div>` : ''}
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="container footer-inner">
    <div>
      <a class="logo logo-light" href="/"><span class="logo-mark">${h(name[0])}</span><span>${h(name)}<small>${h(config.tagline)}</small></span></a>
      <p class="muted">${T('footer.slogan')}</p>
    </div>
    <div class="footer-links">
      <a href="/#pricing">${T('nav.pricing')}</a>
      <a href="/trial">${T('nav.consult')}</a>
      <a href="/dashboard">${T('nav.cabinet')}</a>
      <a href="/offer">${T('footer.offer')}</a>
      <a href="/privacy">${T('footer.privacy')}</a>
      ${trackingIds().any ? `<button type="button" class="link-button" data-consent-open>${lang === 'en' ? 'Cookie settings' : 'Налаштування cookie'}</button>` : ''}
    </div>
    ${contactLinks('footer-contacts')}
  </div>
  <div class="container footer-bottom">© ${new Date().getFullYear()} ${h(name)}. ${T('footer.rights')}</div>
</footer>
${consentBanner(lang, ctx.consent)}
${['page-app', 'page-booking', 'page-auth', 'page-teachers'].includes(bodyClass) ? '' : require('./pages').stickyCta(lang)}
<script src="/app.js?v=21" defer></script>
</body>
</html>`;
}

// ---------- Головна ----------

function home(ctx, { teachers, reviews, photos = [] }) {
  const { lang, user } = ctx;
  const P = require('./pages');
  const T = (key, vars) => t(lang, key, vars);
  const { single, monthly } = config.products;
  const price = money(single.price, lang);
  const goals = T('goals.list').split('|');
  const faqVars = {
    price, n: monthly.lessons, pkg: money(monthly.price, lang), full: money(monthly.fullPrice, lang), each: money(monthly.each, lang),
  };

  const body = `
<section class="hero">
  <div class="container hero-inner">
    <div class="hero-text">
      <p class="eyebrow">${T('hero.eyebrow')}</p>
      <h1>${T('hero.title')}</h1>
      <p class="lead">${T('hero.lead')}</p>
      <div class="hero-actions">
        ${user && !user.is_admin && !user.is_teacher
          ? `<a class="btn btn-dark" href="/dashboard">${T('hero.cabinet')} ${icon.arrow}</a>`
          : `<a class="btn btn-dark" href="/trial">${T('hero.cta')} ${icon.arrow}</a>`}
        <a class="btn btn-ghost" href="${teachers.length ? '/teachers' : '#pricing'}">${T(teachers.length ? 'hero.teachers' : 'hero.pricing')}</a>
      </div>
      <ul class="hero-points">
        <li>${icon.check} ${T('hero.point1')}</li>
        <li>${icon.check} ${T('hero.point3')}</li>
      </ul>
    </div>
    ${P.heroOffer(lang)}
  </div>
</section>

<section class="stats">
  <div class="container stats-inner">
    <div><b>1:1</b><span>${T('stats.format')}</span></div>
    <div><b>${config.lessonDuration}</b><span>${T('stats.minutes')}</span></div>
    <div><b>${price}</b><span>${T('stats.price')}</span></div>
    <div><b>${money(monthly.price, lang)}</b><span>${T('stats.discount', { n: monthly.lessons })}</span></div>
  </div>
</section>

${P.benefitsBlock(lang)}

<section class="section" id="goals">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${T('goals.eyebrow')}</p>
      <h2>${T('goals.title')}</h2>
      <p class="muted">${T('goals.lead')}</p>
    </div>
    <ul class="goals">
      ${goals.map((g) => `<li>${icon.check} ${h(g)}</li>`).join('')}
    </ul>
    <p class="goals-note">${T('goals.note', { price: h(price) })}</p>
  </div>
</section>

${P.lessonsBlock(lang)}

${photos.length ? `
<section class="section" id="lesson-photos">
  <div class="container">
    <div class="section-head"><p class="eyebrow">${lang === 'en' ? 'From our lessons' : 'З наших уроків'}</p><h2>${lang === 'en' ? 'Lesson moments' : 'Моменти з уроків'}</h2>
    <p class="muted small">${lang === 'en' ? 'Published with the consent of students or parents.' : 'Опубліковано зі згоди учнів або батьків.'}</p></div>
    <div class="photo-grid">${photos.slice(0, 8).map((r) => P.reviewCard(r, lang)).join('')}</div>
  </div>
</section>` : ''}

<section class="section" id="how">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${T('how.eyebrow')}</p>
      <h2>${T('how.title')}</h2>
    </div>
    <ol class="steps">
      ${[1, 2, 3, 4].map((n) => `<li><span>${n}</span><h3>${T(`how.s${n}.title`)}</h3><p>${T(`how.s${n}.text`)}</p></li>`).join('')}
    </ol>
  </div>
</section>

<section class="section section-tint" id="pricing">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${T('pricing.eyebrow')}</p>
      <h2>${T('pricing.title')}</h2>
      <p class="muted">${T('pricing.lead')}</p>
    </div>
    ${formatSwitch('pf', lang, (f) => {
      const one = config.singleOf(f);
      const month = config.packagesOf(f).find((p) => p.base === 'monthly');
      const per = f === 'individual' ? '' : ` ${T('format.perPerson')}`;
      return `
      <p class="fmt-lead">${T(`format.${f}.lead`, { max: config.groupMax })}</p>
      <div class="pricing">
        <article class="price-card">
          <h3>${T('pricing.trial.title')}</h3>
          <p class="price">${money(0, lang)}<small> ${T('pricing.trial.per', { min: config.trialMinutes })}</small></p>
          <p class="muted small">${T('trial.about', { min: config.trialMinutes })}</p>
          <ul>
            <li>${icon.check} ${T('pricing.trial.f1')}</li>
            <li>${icon.check} ${T('pricing.trial.f2')}</li>
            <li>${icon.check} ${T('pricing.trial.f3')}</li>
          </ul>
          <a class="btn btn-ghost" href="${user ? '/trial' : '#trial'}">${T('pricing.trial.cta')}</a>
        </article>
        <article class="price-card">
          <h3>${h(productName(one.id, lang))}</h3>
          <p class="price">${money(one.price, lang)}<small> ${f === 'individual' ? T('pricing.single.per', { min: config.lessonDuration }) : T('format.perPerson')}</small></p>
          <ul>
            ${[1, 2, 3].map((n) => `<li>${icon.check} ${T(`pricing.${f === 'individual' ? 'single' : f}.f${n}`, { min: config.lessonDuration, max: config.groupMax })}</li>`).join('')}
          </ul>
          <a class="btn btn-ghost" href="/pay/${one.id}">${T('pricing.single.cta')}</a>
        </article>
        <article class="price-card price-card-accent">
          ${month.save ? `<span class="price-badge">${T('pricing.monthly.badge', { save: money(month.save, lang) })}</span>` : ''}
          <h3>${h(productName(month.id, lang))}</h3>
          ${month.save ? `<p class="price-old">${money(month.fullPrice, lang)}</p>` : ''}
          <p class="price">${money(month.price, lang)}<small> ${T('pricing.monthly.per', { n: month.lessons })}${per}</small></p>
          <ul>
            <li>${icon.check} ${T('pricing.monthly.f1', { n: month.lessons, min: config.lessonDuration })}</li>
            <li>${icon.check} ${T('pricing.monthly.f2', { n: month.lessons, full: money(month.fullPrice, lang) })}</li>
            ${month.save ? `<li>${icon.check} ${T('pricing.monthly.f3', { save: money(month.save, lang) })}</li>` : ''}
            <li>${icon.check} ${T(f === 'individual' ? 'pricing.monthly.f4' : `pricing.${f}.f3`)}</li>
          </ul>
          <a class="btn btn-light" href="/pay/${month.id}">${T('pricing.monthly.cta')}</a>
        </article>
      </div>
      <h3 class="packs-title">${T('pricing.packs.title')}</h3>
      <div class="packs">
        ${config.packagesOf(f).filter((p) => p.base !== 'monthly').map((p) => `
        <article class="pack-card">
          <div class="pack-head"><b>${h(productName(p.id, lang))}</b>${p.save ? `<span class="tag tag-accent">−${money(p.save, lang)}</span>` : ''}</div>
          <p class="pack-price">${money(p.price, lang)}${p.save ? ` <s>${money(p.fullPrice, lang)}</s>` : ''}${per ? `<small>${per}</small>` : ''}</p>
          <p class="muted small">${T('pricing.packs.perWeek', { n: p.perWeek, min: config.lessonDuration })}</p>
          <a class="btn btn-small btn-ghost" href="/pay/${p.id}">${T('btn.pay')}</a>
        </article>`).join('')}
      </div>`;
    })}
    <p class="legal-note">${T('pricing.legal')}</p>
  </div>
</section>

${adventLive() ? `
<section class="advent-banner">
  <div class="container advent-banner-inner">
    <div><p class="eyebrow">🎄 ${T('advent.eyebrow')}</p><h2>${T('advent.title')}</h2><p class="muted">${T('advent.text', { price: config.adventPrice })}</p></div>
    <a class="btn btn-accent" href="/advent">${T('advent.cta')} ${icon.arrow}</a>
  </div>
</section>` : ''}

${teachers.length ? `
<section class="section" id="teachers">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${T('teachers.eyebrow')}</p>
      <h2>${T('teachers.title')}</h2>
    </div>
    <div class="tcards">${teachers.slice(0, 6).map((c) => P.teacherCard(c, lang)).join('')}</div>
    <div class="center teachers-cta"><a class="btn btn-ghost" href="/teachers">${lang === 'en' ? 'All teachers' : 'Усі викладачі'} ${icon.arrow}</a></div>
  </div>
</section>` : ''}

${reviews.length ? `
<section class="section ${teachers.length ? 'section-tint' : ''}" id="reviews">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${T('reviews.eyebrow')}</p>
      <h2>${T('reviews.title')}</h2>
    </div>
    <div class="reviews">
      ${reviews.filter((r) => r.kind !== 'photo').map((r) => P.reviewCard(r, lang)).join('')}
    </div>
  </div>
</section>` : ''}

<section class="section ${(teachers.length ? 1 : 0) + (reviews.length ? 1 : 0) === 1 ? 'section-tint' : ''}" id="faq">
  <div class="container container-narrow">
    <div class="section-head">
      <p class="eyebrow">${T('faq.eyebrow')}</p>
      <h2>${T('faq.title')}</h2>
    </div>
    <div class="faq">
      ${[1, 2, 3, 4, 5, 6, 7].map((n) => `<details><summary>${T(`faq.q${n}`)}</summary><p>${T(`faq.a${n}`, faqVars)}</p></details>`).join('')}
    </div>
  </div>
</section>

<section class="cta" id="trial">
  <div class="container cta-inner">
    <div>
      <p class="eyebrow eyebrow-light">${T('cta.eyebrow')}</p>
      <h2>${T('cta.title')}</h2>
      <p>${T('cta.text')}</p>
      ${contactLinks('cta-contacts')}
    </div>
    <div class="cta-form cta-steps">
      <p class="cta-form-title">${T('cta.howTitle')}</p>
      <ol>
        ${[1, 2, 3].map((n) => `<li><span class="cta-step-num">${n}</span><span>${T(`cta.step${n}`, { min: config.trialMinutes })}</span></li>`).join('')}
      </ol>
      <a class="btn btn-light btn-block" href="/trial">${T(user ? 'cta.submitUser' : 'cta.submit')} ${icon.arrow}</a>
      <p class="form-note">${T('cta.stepsNote', { min: config.trialMinutes })}</p>
    </div>
  </div>
</section>`;
  const site = config.siteUrl || ctx.origin;
  // Структуровані дані для пошуковиків: лише факти (назва, адреса сайту, ціни, соцмережі) — без вигаданих рейтингів.
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: config.schoolName,
    url: site,
    logo: `${site}/favicon.svg`,
    description: T('hero.lead').replace(/<[^>]+>/g, ''),
    sameAs: contacts().filter((l) => l.external).map((l) => l.href),
    makesOffer: [
      { '@type': 'Offer', name: lang === 'en' ? 'Free trial lesson' : 'Безкоштовний пробний урок', price: 0, priceCurrency: 'UAH' },
      { '@type': 'Offer', name: lang === 'en' ? 'One-to-one English lesson' : 'Індивідуальне заняття англійською', price: config.lessonPrice, priceCurrency: 'UAH' },
    ],
  };
  return layout(ctx, { body, jsonld });
}

function thanks(ctx) {
  const { lang, user } = ctx;
  const T = (key) => t(lang, key);
  const links = contactLinks();
  const body = `
<section class="auth">
  <div class="auth-card center">
    <div class="success-icon">${icon.check}</div>
    <h1>${T('thanks.title')}</h1>
    <p class="muted">${T('thanks.text')}</p>
    ${links ? `<p class="small">${T('thanks.contact')}</p>${links}` : ''}
    ${user ? '' : `<p class="muted small">${T('thanks.next')}</p><a class="btn btn-dark btn-block" href="/register">${T('thanks.register')}</a>`}
    <p class="auth-switch"><a href="/">${T('thanks.home')}</a></p>
  </div>
</section>`;
  return layout(ctx, { title: T('thanks.title'), body, bodyClass: 'page-auth', noindex: true });
}

// ---------- Вхід і реєстрація ----------

function authPage(ctx, { mode, error, values = {}, next }) {
  const { lang } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const isRegister = mode === 'register';
  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';
  const body = `
<section class="auth">
  <div class="auth-card">
    <h1>${T(isRegister ? 'auth.register.title' : 'auth.login.title')}</h1>
    <p class="muted">${T(isRegister ? 'auth.register.lead' : 'auth.login.lead')}</p>
    ${isRegister && /^\/trial/.test(String(next || '')) ? `<p class="flash flash-info">${T('auth.trialNote')}</p>` : ''}
    ${error ? `<div class="flash flash-error" role="alert">${h(error)}</div>` : ''}
    <form method="post" action="/${mode}" class="form">
      ${next ? `<input type="hidden" name="next" value="${h(next)}">` : ''}
      ${isRegister ? `<label>${T('auth.name')}<input name="name" required maxlength="80" value="${h(values.name)}" autocomplete="name"></label>` : ''}
      <label>${T('auth.email')}<input type="email" name="email" required maxlength="120" value="${h(values.email)}" autocomplete="email" autocapitalize="none" spellcheck="false"></label>
      ${isRegister ? `<label>${T('auth.phone')} <span class="optional">— ${T('auth.phoneHint')}</span><input type="tel" name="phone" required maxlength="30" value="${h(values.phone)}" autocomplete="tel" placeholder="+380"></label>` : ''}
      <label>${T('auth.password')}${isRegister ? ` <span class="optional">— ${T('auth.passwordHint')}</span>` : ''}<input type="password" name="password" required minlength="${isRegister ? 8 : 1}" autocomplete="${isRegister ? 'new-password' : 'current-password'}"></label>
      ${isRegister ? `<label>${T('auth.level')}<select name="level">${levelOptions(lang, values.level || 'unknown')}</select></label>` : ''}
      ${isRegister ? `<label class="check"><input type="checkbox" name="agree" value="1" required${values.agree ? ' checked' : ''}> <span>${T('auth.agree')}</span></label>` : ''}
      <button class="btn btn-dark btn-block" type="submit">${T(isRegister ? 'auth.register.submit' : 'auth.login.submit')}</button>
    </form>
    ${isRegister ? '' : `<p class="auth-forgot"><a href="/forgot">${T('auth.forgot')}</a></p>`}
    <p class="auth-switch">${isRegister
      ? `${T('auth.haveAccount')} <a href="/login${nextQuery}">${T('auth.toLogin')}</a>`
      : `${T('auth.noAccount')} <a href="/register${nextQuery}">${T('auth.toRegister')}</a>`}</p>
  </div>
</section>`;
  return layout(ctx, { title: T(isRegister ? 'auth.register.title' : 'auth.login.title'), body, bodyClass: 'page-auth', noindex: true });
}

function forgot(ctx) {
  const T = (key) => t(ctx.lang, key);
  const links = contactLinks();
  const body = `
<section class="auth">
  <div class="auth-card">
    <h1>${T('forgot.title')}</h1>
    <p class="muted">${links ? T('forgot.text') : T('forgot.noContacts')}</p>
    ${links}
    <p class="auth-switch"><a href="/login">${T('auth.toLogin')}</a></p>
  </div>
</section>`;
  return layout(ctx, { title: T('forgot.title'), body, bodyClass: 'page-auth', noindex: true });
}

// ---------- Особистий кабінет ----------

// Якщо оплачено заняття кількох форматів — учень обирає, на яке саме записується.
// Без оплати (бронь) можна обрати будь-який формат; інакше — лише ті, де є оплачені заняття.
function formatPick(formats, lang, any = false, trial = false) {
  const paid = config.FORMATS.filter((f) => formats && formats[f] > 0);
  const avail = any ? config.FORMATS : paid;
  if (avail.length === 1) return `<input type="hidden" name="format" value="${avail[0]}">`;
  if (avail.length < 2) return '';
  const first = paid[0] || avail[0];
  return `
      <div class="fmt-pick">
        <span class="small"><b>${t(lang, trial ? 'book.formatPickTrial' : 'book.formatPick')}</b></span>
        <div class="fmt-pick-opts">
        ${avail.map((f) => `<label class="fmt-chip"><input type="radio" name="format" value="${f}"${f === first ? ' checked' : ''}><span><span class="fmt-chip-ico" aria-hidden="true">${FORMAT_ICON[f]}</span><b>${formatLabel(f, lang)}</b>${formats && formats[f] > 0 ? `<small>${t(lang, 'book.paidLeft', { n: formats[f] })}</small>` : ''}</span></label>`).join('')}
        </div>
      </div>`;
}

// Графік годин: вільні — кнопки запису (або просто перегляд), зайняті — червоні, свій запис — лавандовий.
function slotGrid(days, lang, { bookable, teacherId, trial = false, max = 1, formats = null, anyFormat = false }) {
  // Можна відмітити кілька годин і записатися одним натисканням (у нового учня перша — пробний урок).
  const multi = bookable && max > 1;
  const T = (key) => t(lang, key);
  const chip = (date, s) => {
    if (s.status === 'taken') return `<span class="slot slot-taken" title="${h(T('slot.taken'))}">${s.time} <small>${T('slot.taken')}${s.short ? ` · ${config.trialMinutes} ${t(lang, 'unit.min')}` : ''}</small></span>`;
    if (s.status === 'mine') return `<span class="slot slot-mine">${s.time} <small>${T('slot.mine')}${s.short ? ` · ${config.trialMinutes} ${t(lang, 'unit.min')}` : ''}</small></span>`;
    // Лише 30 хв — підходить тільки для пробного уроку.
    if (s.status === 'short') {
      // Не пробний — показуємо, що тут лише 30 хв (для пробного), але записатися не можна.
      if (!(bookable && trial)) return `<span class="slot slot-view slot-short" title="${h(T('slot.shortHint'))}">${s.time} <small>${config.trialMinutes} ${t(lang, 'unit.min')} · ${T('slot.forTrial')}</small></span>`;
      const label = `${s.time} <small>${config.trialMinutes} ${t(lang, 'unit.min')}</small>`;
      if (multi) return `<label class="slot slot-pick slot-short" title="${h(T('slot.shortHint'))}"><input type="checkbox" name="slot" value="${date}|${s.time}" data-when="${h(`${capital(dayLabel(date, lang))}, ${s.time}`)}"> ${label}</label>`;
      return `<button class="slot slot-trial slot-short" name="slot" value="${date}|${s.time}" title="${h(T('slot.shortHint'))}">${label}</button>`;
    }
    // Перед записом — підтвердження з датою й часом, щоб було зрозуміло, на що саме записуєтеся.
    const when = `${capital(dayLabel(date, lang))} · ${s.time}`;
    const ask = trial ? `${when} · ${config.trialMinutes} ${t(lang, 'unit.min')}` : `${when} · ${config.lessonDuration} ${t(lang, 'unit.min')}`;
    const askAttrs = `data-confirm="${h(ask)}" data-confirm-title="${h(t(lang, trial ? 'confirm.trialTitle' : 'confirm.lessonTitle'))}" data-confirm-ok="${h(t(lang, 'confirm.book'))}" data-confirm-icon="${trial ? 'gift' : 'calendar'}"`;
    if (multi) return `<label class="slot slot-pick"><input type="checkbox" name="slot" value="${date}|${s.time}" data-when="${h(`${capital(dayLabel(date, lang))}, ${s.time}`)}"> ${s.time}</label>`;
    return bookable ? `<button class="slot${trial ? ' slot-trial' : ''}" name="slot" value="${date}|${s.time}" ${askAttrs}>${s.time}</button>` : `<span class="slot slot-view">${s.time}</span>`;
  };
  return `
    <form method="post" action="/book" class="slots"${multi ? ` data-multi="${max}" data-confirm-many="${h(t(lang, 'book.confirmMany'))}"${trial ? ` data-confirm-text="${h(t(lang, 'book.confirmTrialFirst', { min: config.trialMinutes }))}"` : ''} data-confirm-ok="${h(t(lang, 'confirm.book'))}"` : ''}>
      ${multi ? `<p class="small slots-hint">${t(lang, trial ? 'book.multiHintTrial' : 'book.multiHint', { n: max, min: config.trialMinutes })}</p>` : ''}
      ${teacherId ? `<input type="hidden" name="teacher_id" value="${teacherId}">` : ''}
      ${bookable && (!trial || multi) ? formatPick(formats, lang, anyFormat, trial) : ''}
      ${days.map((d) => `
        <div class="slot-day">
          <span class="slot-date">${h(capital(dayLabel(d.date, lang)))}</span>
          <div class="slot-times">${d.times.map((s) => chip(d.date, s)).join('')}</div>
        </div>`).join('')}
    ${multi ? `
      <div class="slots-submit">
        <span class="slots-count" data-template="${h(t(lang, 'book.picked', { n: '{n}', max }))}">${t(lang, 'book.picked', { n: 0, max })}</span>
        <button class="btn btn-accent" type="submit">${t(lang, 'book.submitMany')}</button>
      </div>` : ''}
    </form>
    <p class="slot-legend"><span class="slot slot-view">10:00</span> ${T('slot.legendFree')} <span class="slot slot-taken">10:00</span> ${T('slot.legendTaken')}</p>`;
}

const hasFree = (days) => days.some((d) => d.times.some((s) => s.status === 'free'));

// Пробний урок уже заброньовано — пояснюємо, що платити за нього не треба.
const trialBookedNote = (b, lang) => `
  <div class="booking-note booking-trial">
    <p><b>🎁 ${t(lang, 'trial.bookedTitle', { when: `${capital(dayLabel(b.date, lang))} · ${b.time}` })}</b></p>
    <p class="small">${t(lang, 'trial.bookedText')}</p>
  </div>`;

// «Скасувати» для неоплаченого замовлення.
const cancelOrderButton = (order, lang) => `
  <form method="post" action="/orders/${order.id}/cancel" data-confirm="${h(t(lang, 'order.cancelConfirm', { id: order.id }))}" data-confirm-danger>
    <button class="btn btn-small btn-ghost" type="submit">${t(lang, 'order.cancel')}</button>
  </form>`;

// Підказка про безкоштовний пробний урок у блоці запису.
const trialNote = (lang) => `
  <div class="booking-note booking-trial">
    <p><b>${t(lang, 'trial.noteTitle', { min: config.trialMinutes })}</b></p>
    <p class="small">${t(lang, 'trial.about', { min: config.trialMinutes })}</p>
    <p class="small">${t(lang, 'trial.pick', { n: config.bookingMax })}</p>
  </div>`;

const unpaidTag = (lang) => `<span class="tag tag-warn">⏳ ${t(lang, 'book.unpaid')}</span>`;

// Що учень може зробити зараз: пробний, оплачені заняття, бронь без оплати.
function bookingNote(lang, { canBook = 0, maxPick = 0, trial, trialBooked, unpaidCount = 0 }) {
  if (trial) return trialNote(lang);
  let out = trialBooked && !canBook ? trialBookedNote(trialBooked, lang) : '';
  if (canBook > 0) out += `<p class="small"><b>${t(lang, 'book.left', { n: canBook })}</b></p>`;
  if (maxPick > canBook) out += `<p class="small">${t(lang, 'book.holdHint', { n: maxPick - canBook })}</p>`;
  if (!maxPick) out += `<p class="booking-note">${t(lang, unpaidCount ? 'book.holdFull' : 'book.payFirst', { max: config.bookingMax })}</p>`;
  return out;
}

// Заброньовані, але ще не оплачені заняття: заявку на оплату сайт уже надіслав адміністратору.
function payRequest(upcoming, lang) {
  const list = upcoming.filter((b) => b.unpaid);
  if (!list.length) return '';
  return `
      <div class="pay-request">
        <p><b>⏳ ${t(lang, 'payreq.title', { n: list.length })}</b></p>
        <p class="small muted">${list.map((b) => `${h(capital(dayLabel(b.date, lang)))} ${h(b.time)}`).join(' · ')}</p>
        <p class="small">${t(lang, 'payreq.text')}</p>
      </div>`;
}

function dashboard(ctx, { balance, orders, teacher, teachers = [], upcoming = [], canBook = 0, canByFormat = {}, maxPick = 0, unpaidCount = 0, trial = false, trialBooked = null, hasSchedule = false, freeSlots = [], purchases = [] }) {
  const { lang, user, msg } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const { single, monthly } = config.products;
  const pending = orders.filter((o) => o.status === 'pending');
  const pendingLessons = pending.reduce((s, o) => s + o.lessons, 0);
  const links = contactLinks();
  const events = [];
  if (msg === 'registered') events.push({ name: 'CompleteRegistration' });
  if (['booked_trial', 'booked_trial_more'].includes(msg)) events.push({ name: 'Lead' });
  purchases.forEach((o) => events.push({ name: 'Purchase', value: o.amount, id: `order-${o.id}`, transaction: o.id }));

  const body = `
<section class="dash">
  <div class="container">
    <div class="dash-head">
      <div>
        <p class="eyebrow">${T('dash.eyebrow')}</p>
        <h1>${h(T('dash.hello', { name: user.name.split(' ')[0] }))}</h1>
        <p class="muted">${T('dash.level')}: ${h(levelLabel(user.level, lang))} · <a href="/account">${T('dash.settings')}</a></p>
        <p><a class="btn btn-small btn-accent" href="/progress/me">Inkwell Progress — ${lang === 'en' ? 'my progress' : 'мій прогрес'} ${icon.arrow}</a></p>
      </div>
      <form method="post" action="/logout"><button class="btn btn-ghost btn-small" type="submit">${T('dash.logout')}</button></form>
    </div>

    ${teacher ? `
    <div class="panel teacher-card">
      ${teacher.photo ? `<img class="avatar avatar-photo avatar-sm" src="${h(teacher.photo)}" alt="">` : `<div class="avatar avatar-sm">${h(teacher.name[0])}</div>`}
      <div>
        <span class="panel-label">${T('choose.yours')}</span>
        <b>${h(teacher.name)}</b>
        ${teacher.role ? `<span class="muted small">${h(teacher.role)}</span>` : ''}
      </div>
    </div>` : ''}

    ${adventLive() ? `
    <a class="panel advent-dash" href="/advent"><span aria-hidden="true">🎄</span><span><b>${T('advent.dashTitle')}</b><br><span class="muted small">${T('advent.dashText')}</span></span></a>` : ''}
    ${trial && !upcoming.length && (!teacher || !hasSchedule) ? `
    <div class="panel booking booking-trial-panel" id="trial-book">
      <h2 class="panel-title">🎁 ${T('trial.panelTitle', { min: config.trialMinutes })}</h2>
      <p class="muted small">${T('trial.about', { min: config.trialMinutes })}</p>
      <p class="small"><b>${T('trial.panelStep')}</b></p>
      <div class="trial-teachers">
        ${teachers.filter((tch) => tch.days && tch.days.length).map((tch) => `
        <a class="btn btn-accent" href="/schedule/${tch.id}">${T('trial.pickTeacher', { name: tch.name })}</a>`).join('') || `<p class="muted small">${T('trial.noTeachers')}</p>`}
      </div>
    </div>` : ''}

    ${teacher ? `
    <div class="panel booking" id="book">
      <h2 class="panel-title">${T('book.title')}</h2>
      <p class="muted small">${T('book.lead')}</p>
      ${upcoming.length ? `
        <div class="booking-mine">
          <span class="panel-label">${T('book.mine')}</span>
          ${upcoming.map((b) => `
            <div class="booking-row">
              <b>${h(capital(dayLabel(b.date, lang)))} · ${h(b.time)}</b>
              ${b.kind === 'trial' ? `<span class="tag tag-accent">${T('trial.badge', { min: config.trialMinutes })}</span>` : formatBadge(b, lang)}
              ${b.unpaid ? unpaidTag(lang) : ''}
              <span class="muted small">${h(b.teacher_name)}</span>
              ${b.canCancel
                ? `<form method="post" action="/bookings/${b.id}/cancel" data-confirm="${h(T('book.confirmCancel'))}" data-confirm-danger><button class="btn btn-small btn-ghost">${T('book.cancel')}</button></form>`
                : `<span class="muted small">${T(b.paid ? 'book.paidMove' : 'book.cancelLate')}</span>`}
            </div>`).join('')}
        </div>` : ''}
      ${payRequest(upcoming, lang)}
      ${!hasSchedule ? `<p class="booking-note">${T('book.noSchedule')}</p>` : `
        ${bookingNote(lang, { canBook, maxPick, trial, trialBooked, unpaidCount })}
        ${!hasFree(freeSlots) ? `<p class="booking-note">${T('book.noFree')}</p>` : ''}
        ${freeSlots.length ? slotGrid(freeSlots, lang, { bookable: maxPick > 0, trial, max: maxPick, formats: canByFormat, anyFormat: maxPick > canBook }) : ''}`}
    </div>` : ''}

    ${teachers.length ? `
    <details class="choose-teacher"${teacher ? '' : ' open'}>
      <summary>${T(teacher ? 'choose.change' : 'choose.title')}</summary>
      ${teacher ? '' : `<p class="muted">${T('choose.lead')}</p>`}
      <div class="choose-grid">
        ${teachers.map((tch) => `
          <form method="post" action="/choose-teacher" class="panel choose-card${teacher && teacher.id === tch.id ? ' is-current' : ''}">
            <input type="hidden" name="teacher_id" value="${tch.id}">
            ${tch.photo ? `<img class="avatar avatar-photo" src="${h(tch.photo)}" alt="${h(tch.name)}" loading="lazy">` : `<div class="avatar">${h(tch.name[0])}</div>`}
            <h3>${h(tch.name)}</h3>
            ${tch.role ? `<p class="teacher-role">${h(tch.role)}</p>` : ''}
            ${tch.about ? `<p class="muted small">${h(tch.about)}</p>` : ''}
            ${tch.days && tch.days.length ? `<p class="choose-days">${h(T('choose.days', { days: tch.days.sort((a, b) => a - b).map((d) => weekdayName(d, lang, 'short')).join(', ') }))}</p>` : ''}
            <div class="choose-actions">
              ${tch.days && tch.days.length ? `<a class="btn btn-small btn-ghost" href="/schedule/${tch.id}">${icon.clock} ${T('schedule.button')}</a>` : ''}
              ${teacher && teacher.id === tch.id
                ? `<span class="pill pill-paid">${T('choose.current')}</span>`
                : `<button class="btn btn-small btn-dark" type="submit">${T('choose.button')}</button>`}
            </div>
          </form>`).join('')}
      </div>
    </details>` : ''}

    <div class="dash-grid">
      <div class="panel balance-panel">
        <span class="panel-label">${T('dash.balance')}</span>
        ${balance.bought ? `
          <div class="balance-num">${balance.left}</div>
          <p class="balance-caption">${T('dash.left')}</p>
          <p class="muted small">${T('dash.stats', { bought: balance.bought, held: balance.held })}</p>
          ${(balance.active || []).map((c) => `<p class="sub-until">📅 ${t(lang, 'dash.subUntil', { name: h(orderName(c.order, lang)), date: day(c.until, lang), n: c.left })}</p>`).join('')}
          ${(balance.packages || []).filter((c) => c.expired && c.burned > 0 && !(balance.active || []).length).slice(-1).map((c) => `<p class="sub-ended">${t(lang, 'dash.subEnded', { date: day(c.until, lang), n: c.burned })}</p>`).join('')}
          ${(balance.active || []).length ? '' : (balance.packages || []).filter((c) => c.usedUp && !c.expired).slice(-1).map((c) => `<p class="sub-ended">${t(lang, 'dash.subUsed', { n: c.bought })}</p>`).join('')}
          ${Object.entries(balance.byFormat || {}).some(([f, b]) => f !== 'individual' && b.bought) ? `
          <ul class="balance-formats">
            ${Object.entries(balance.byFormat).filter(([, b]) => b.bought).map(([f, b]) => `<li>${FORMAT_ICON[f]} ${formatLabel(f, lang)}: <b>${b.left}</b></li>`).join('')}
          </ul>` : ''}`
        : `<p class="balance-empty">${T('dash.empty')}</p><p class="muted small">${T('dash.emptyHint')}</p>`}
        ${pendingLessons ? `
          <p class="pending-note">${h(T('dash.pendingNote', { n: lessonsLabel(pendingLessons, lang) }))}</p>
          <div class="pending-actions">
            <a class="btn btn-small btn-accent" href="/checkout/${pending[0].id}">${T('dash.payPending')}</a>
            ${cancelOrderButton(pending[0], lang)}
          </div>` : ''}
      </div>

      <div class="panel buy-panel">
        <span class="panel-label">${T('dash.buy')}</span>
        ${trialBooked && !balance.bought ? `<p class="small trial-free-hint">🎁 ${T('trial.noPay')}</p>` : ''}
        ${formatSwitch('bf', lang, (f) => {
          const one = config.singleOf(f);
          const per = f === 'individual' ? '' : `<small>${T('format.perPerson')}</small>`;
          return `
          <p class="fmt-lead small">${T(`format.${f}.lead`, { max: config.groupMax })}</p>
          <div class="buy-option">
            <div>
              <b>${h(productName(one.id, lang))}</b>
              <span>${lessonsLabel(1, lang)} · ${config.lessonDuration} ${T('unit.min')}</span>
            </div>
            <div class="buy-price"><b>${money(one.price, lang)}</b>${per}</div>
            <a class="btn btn-small btn-ghost" href="/pay/${one.id}">${T('btn.pay')}</a>
          </div>
          ${config.packagesOf(f).map((p) => `
          <div class="buy-option${p.base === 'monthly' ? ' buy-option-accent' : ''}">
            <div>
              <b>${h(productName(p.id, lang))} ${p.save ? `<span class="tag tag-accent">−${money(p.save, lang)}</span>` : ''}</b>
              <span>${T('pricing.packs.perWeek', { n: p.perWeek, min: config.lessonDuration })}${p.base === 'monthly' ? ` · ${T('pricing.packs.best')}` : ''}</span>
            </div>
            <div class="buy-price">${p.save ? `<s>${money(p.fullPrice, lang)}</s>` : ''}<b>${money(p.price, lang)}</b>${per}</div>
            <a class="btn btn-small ${p.base === 'monthly' ? 'btn-accent' : 'btn-ghost'}" href="/pay/${p.id}">${T('btn.pay')}</a>
          </div>`).join('')}`;
        })}
        <p class="muted small">${h(T('dash.buyLead', { phone: user.phone || T('dash.noPhone') }))}</p>
        <p class="muted small">${T('dash.consult')}</p>
        <p class="muted small">${T('checkout.legal')}</p>
      </div>
    </div>

    ${links ? `<div class="dash-contacts"><span>${T('dash.contact')}</span>${links}</div>` : ''}

    ${orders.length ? `
    <h2 class="dash-title">${T('dash.orders')}</h2>
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${T('table.product')}</th><th>${T('table.amount')}</th><th>${T('table.date')}</th><th>${T('table.status')}</th><th></th></tr></thead>
        <tbody>
          ${orders.map((o) => `
          <tr>
            <td>${h(orderName(o, lang))}<br><span class="muted small">№ ${o.id} · ${h(lessonsLabel(o.lessons, lang))}</span></td>
            <td>${money(o.amount, lang)}</td>
            <td>${date(o.created_at, lang)}</td>
            <td><span class="pill pill-${h(o.status)}">${h(paymentStatus(o.status, lang))}</span>${o.status === 'pending' && o.receipt ? `<br><span class="tag tag-paid">🧾 ${T('receipt.pending')}</span>` : ''}</td>
            <td class="actions">${o.status === 'pending' ? `<a class="btn btn-small btn-ghost" href="/checkout/${o.id}">${T('btn.pay')}</a>${cancelOrderButton(o, lang)}` : ''}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>` : ''}
  </div>
</section>`;
  return layout(ctx, { title: T('nav.cabinet'), body, bodyClass: 'page-app', events, noindex: true });
}

// ---------- Оплата ----------

// Підтвердження номера: кнопка Telegram (безкоштовно) і/або код з SMS.
function verifyPhone(ctx, { next = '/dashboard', error, notice, tgUrl = null, smsOn = false }) {
  const { lang, user } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const q = `?next=${encodeURIComponent(next)}`;
  const smsBlock = smsOn ? `
    ${tgUrl ? `<p class="verify-or"><span>${T('verify.orSms')}</span></p>` : `<p class="muted">${T('verify.lead', { phone: user.phone || '' })}</p>`}
    <form method="post" action="/verify-phone${q}" class="form">
      <label>${T('verify.code')}<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required${tgUrl ? '' : ' autofocus'} placeholder="000000" class="code-input"></label>
      <button class="btn ${tgUrl ? 'btn-ghost' : 'btn-accent'} btn-block" type="submit">${T('verify.submit')}</button>
    </form>
    <form method="post" action="/verify-phone/resend${q}" class="verify-resend">
      <button class="btn btn-ghost btn-small" type="submit">${T('verify.resend')}</button>
    </form>
    <details class="verify-change">
      <summary>${T('verify.changeTitle')}</summary>
      <form method="post" action="/verify-phone/change${q}" class="form">
        <label>${T('auth.phone')}<input name="phone" type="tel" required placeholder="+380 67 000 00 00" autocomplete="tel"></label>
        <button class="btn btn-dark btn-small" type="submit">${T('verify.changeSubmit')}</button>
      </form>
    </details>` : '';
  const body = `
<section class="auth">
  <div class="auth-card">
    <p class="eyebrow">${T('verify.eyebrow')}</p>
    <h1>${T('verify.title')}</h1>
    ${notice ? `<div class="flash flash-success">${h(notice)}</div>` : ''}
    ${error ? `<div class="flash flash-error">${h(error)}</div>` : ''}
    ${tgUrl ? `
    <p class="muted">${T('verify.tgLead')}</p>
    <ol class="verify-steps">
      <li>${T('verify.tgStep1')}</li>
      <li>${T('verify.tgStep2')}</li>
      <li>${T('verify.tgStep3')}</li>
    </ol>
    <a class="btn btn-accent btn-block btn-tg" href="${h(tgUrl)}" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M21.9 4.6 18.7 19.7c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13.4l-4.8-1.5c-1-.3-1.1-1 .2-1.5L20.5 3.1c.9-.3 1.6.2 1.4 1.5z"/></svg>
      ${T('verify.tgButton')}
    </a>
    <p class="verify-wait" data-verify-status="/verify-phone/status" data-next="${h(next)}">${T('verify.tgWaiting')}</p>` : ''}
    ${smsBlock}
    <form method="post" action="/logout" class="auth-switch"><button class="link-button" type="submit">${T('dash.logout')}</button></form>
  </div>
</section>`;
  return layout(ctx, { title: T('verify.title'), body, bodyClass: 'page-auth', noindex: true });
}

// Вибір месенджера й нік/номер — перед оплатою й перед пробним уроком.
function messengerFields(lang, { messengers, method, value, error, lead }) {
  const T = (key) => t(lang, key);
  return `
      <p class="checkout-label">${T('pay.contactTitle')}</p>
      <p class="muted small">${lead}</p>
      ${error ? `<div class="flash flash-error">${h(error)}</div>` : ''}
      <div class="messenger-options">
        ${messengers.map((m) => `
        <label class="messenger"><input type="radio" name="contact_method" value="${m}"${m === method ? ' checked' : ''} required> <span>${T(`messenger.${m}`)}</span></label>`).join('')}
      </div>
      <label>${T('pay.contactValue')}<input name="contact_value" value="${h(value)}" maxlength="100" required placeholder="${h(T('pay.contactPlaceholder'))}" autocomplete="tel"></label>`;
}

// Пробний урок: перед записом уточнюємо, де з учнем зв'язатися.
function trialContact(ctx, { slots: picked, format = 'individual', trial = true, unpaidNew = 0, teacherId, teacherName, messengers, values = {}, error, back }) {
  const { lang, user } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const all = picked.map((s) => s.split('|'));
  const [date, time] = all[0];
  const rest = trial ? all.slice(1) : all;
  const method = values.method || user.contact_method || 'telegram';
  const value = values.value ?? user.contact_value ?? '';
  const when = ([d, tm]) => `${h(capital(dayLabel(d, lang)))} · ${h(tm)}`;
  const one = config.singleOf(format);
  const body = `
<section class="auth">
  <div class="auth-card checkout">
    ${trial ? `
    <p class="eyebrow">🎁 ${T('confirm.trialTitle')}</p>
    <h1>${when([date, time])}</h1>
    <div class="checkout-row"><span>${T('trial.with')}</span><b>${h(teacherName)}</b></div>
    <div class="checkout-row"><span>${T('trial.duration')}</span><b>${config.trialMinutes} ${T('unit.min')} · ${money(0, lang)}</b></div>` : `
    <p class="eyebrow">📅 ${T(unpaidNew ? 'hold.eyebrow' : 'hold.eyebrowPaid')}</p>
    <h1>${T(unpaidNew ? 'hold.title' : 'hold.titlePaid', { n: all.length })}</h1>
    <div class="checkout-row"><span>${T('trial.with')}</span><b>${h(teacherName)}</b></div>`}
    ${rest.length ? `
    <div class="checkout-row"><span>${trial ? T('trial.more', { n: rest.length }) : T('hold.times')}</span><b>${rest.map((x, i) => `${when(x)} ${i < rest.length - unpaidNew ? `<span class="tag tag-paid">✓ ${T('hold.paid')}</span>` : `<span class="tag tag-warn">⏳ ${T('trial.moreUnpaid')}</span>`}`).join('<br>')}</b></div>` : ''}
    ${unpaidNew ? `<div class="checkout-row checkout-total"><span>${T('hold.toPay', { n: unpaidNew })}</span><b>${money(one.price * unpaidNew, lang)}</b></div>` : ''}
    <form method="post" action="/book" class="form">
      ${picked.map((s) => `<input type="hidden" name="slot" value="${h(s)}">`).join('')}
      <input type="hidden" name="format" value="${h(format)}">
      ${teacherId ? `<input type="hidden" name="teacher_id" value="${h(teacherId)}">` : ''}
      ${messengerFields(lang, { messengers, method, value, error, lead: T(trial ? 'trial.contactLead' : 'pay.contactLead') })}
      <button class="btn btn-accent btn-block" type="submit">${T(trial ? 'trial.contactSubmit' : unpaidNew ? 'hold.submit' : 'hold.submitPaid')}</button>
    </form>
    <p class="auth-switch"><a class="btn btn-ghost btn-small" href="${h(back)}">${T('order.cancel')}</a></p>
  </div>
</section>`;
  return layout(ctx, { title: T(trial ? 'confirm.trialTitle' : 'hold.eyebrow'), body, bodyClass: 'page-auth', noindex: true });
}

// Той самий пакет в інших форматах — щоб можна було перемкнутися просто на сторінці оплати.
function formatTabs(product, lang) {
  return `
    <nav class="fmt-links" aria-label="${h(t(lang, 'format.title'))}">
      ${config.FORMATS.map((f) => {
        const p = config.product(f === 'individual' ? product.base : `${f}_${product.base}`);
        if (!p) return '';
        return `<a class="fmt-link${f === product.format ? ' is-active' : ''}" href="/pay/${p.id}"${f === product.format ? ' aria-current="page"' : ''}>
          <span aria-hidden="true">${FORMAT_ICON[f]}</span> <b>${formatLabel(f, lang)}</b> <small>${money(p.price, lang)}${f === 'individual' ? '' : ` ${t(lang, 'format.perPerson')}`}</small></a>`;
      }).join('')}
    </nav>`;
}

// Склад заняття: у парі — з напарником чи підібрати; у групі — скільки вас.
function partyFields(product, lang, party = {}) {
  const T = (key, vars) => t(lang, key, vars);
  const names = `
      <label class="party-names">${T('party.names')} <span class="optional">${T('form.optional')}</span>
        <input name="party_names" maxlength="120" value="${h((party && party.names) || '')}" placeholder="${h(T('party.namesPh'))}" autocomplete="off">
      </label>`;
  const opt = (name, value, checked, title, text, people) => `
        <label class="party-opt">
          <input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''} data-people="${people}">
          <span><b>${title}</b><small>${text}</small></span>
        </label>`;
  if (product.format === 'pair') {
    const mode = (party && party.mode) || 'with';
    return `
    <fieldset class="party">
      <legend>${T('party.pairTitle')}</legend>
      <div class="party-opts">
        ${opt('party_mode', 'with', mode === 'with', `👫 ${T('party.pairWithOpt')}`, T('party.pairWithHint', { price: money(product.price * 2, lang) }), 2)}
        ${opt('party_mode', 'find', mode !== 'with', `🔎 ${T('party.pairFindOpt')}`, T('party.pairFindHint'), 1)}
      </div>
      ${names}
    </fieldset>`;
  }
  if (product.format === 'group') {
    const people = (party && party.people) || 1;
    return `
    <fieldset class="party">
      <legend>${T('party.groupTitle')}</legend>
      <div class="people-pick">
        ${Array.from({ length: config.groupMax }, (_, i) => i + 1).map((n) => `
        <label class="people-opt"><input type="radio" name="people" value="${n}"${n === people ? ' checked' : ''} data-people="${n}"><span>${n === 1 ? T('party.onlyMe') : n}</span></label>`).join('')}
      </div>
      <p class="muted small party-hint">${T('party.groupHint', { max: config.groupMax })}</p>
      ${names}
    </fieldset>`;
  }
  return '';
}

// Перед оплатою: куди з учнем зв'язуватися.
function payContact(ctx, { product, messengers, values = {}, error, qty = 1 }) {
  const { lang, user } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const method = values.method || user.contact_method || 'telegram';
  const value = values.value ?? user.contact_value ?? '';
  const body = `
<section class="auth">
  <div class="auth-card checkout">
    <p class="eyebrow">${T('checkout.eyebrow')}</p>
    <h1>${h(productName(product.id, lang))}${qty > 1 ? ` × ${qty}` : ''}</h1>
    ${qty > 1 ? `<p class="muted small">${T('payreq.lead', { n: qty })}</p>` : formatTabs(product, lang)}
    <form method="post" action="/pay/${product.id}" class="form" data-party data-each="${product.price * qty}">
      ${qty > 1 ? `<input type="hidden" name="qty" value="${qty}">` : ''}
      ${partyFields(product, lang, values.party)}
      <div class="checkout-row checkout-total"><span>${T('checkout.total')}</span><b><span data-total>${money(product.price * qty * ((values.party && values.party.people) || (product.format === 'pair' ? 2 : 1)), lang)}</span></b></div>
      ${messengerFields(lang, { messengers, method, value, error, lead: T('pay.contactLead') })}
      <button class="btn btn-accent btn-block" type="submit">${T('pay.continue')}</button>
    </form>
    <p class="auth-switch"><a class="btn btn-ghost btn-small" href="/dashboard">${T('order.cancel')}</a></p>
  </div>
</section>`;
  return layout(ctx, { title: T('checkout.eyebrow'), body, bodyClass: 'page-auth', noindex: true });
}

// Форма «Завантажити квитанцію»: велика кнопка-зона, назва обраного файлу, надсилання.
function receiptForm(order, lang, replace = false) {
  const T = (key) => t(lang, key);
  return `
    <form method="post" action="/checkout/${order.id}/receipt" enctype="multipart/form-data" class="receipt-form" data-receipt>
      <label class="receipt-drop">
        <input type="file" name="receipt" accept="image/*,application/pdf" required>
        <span class="receipt-drop-ico" aria-hidden="true">📎</span>
        <span class="receipt-drop-text"><b data-receipt-name>${T(replace ? 'receipt.pickNew' : 'receipt.pick')}</b><small>${T('receipt.types')}</small></span>
      </label>
      <button class="btn btn-accent btn-block" type="submit">${T('receipt.send')}</button>
    </form>`;
}

function checkout(ctx, { product, order, mode, night = false, lessons = [] }) {
  const { lang, user } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  let action;
  if (mode === 'demo') {
    action = `
    <div class="flash flash-info">${T('checkout.demo')}</div>
    <form method="post" action="/pay/demo/${order.id}">
      <button class="btn btn-accent btn-block" type="submit">${T('checkout.demoSubmit', { amount: money(order.amount, lang) })}</button>
    </form>`;
  } else if (mode === 'details') {
    action = `
    <p class="checkout-label">${T('checkout.details')}</p>
    <div class="pay-details">${h(config.paymentDetails)}</div>
    <p class="small">${T('checkout.purpose', { id: order.id })}</p>
    ${order.receipt ? `
    <div class="receipt-ok" role="status">
      <span class="receipt-ok-ico" aria-hidden="true">${night ? '🌙' : '✅'}</span>
      <div>
        <b>${T('receipt.thanks')}</b>
        <p class="small">${T(night ? 'receipt.night' : 'receipt.day')}</p>
      </div>
    </div>
    <a class="btn btn-accent btn-block" href="/dashboard">${T('checkout.done')}</a>
    <details class="receipt-replace">
      <summary>${T('receipt.replace')}</summary>
      ${receiptForm(order, lang, true)}
    </details>` : `
    <p class="checkout-label">${T('receipt.step')}</p>
    ${receiptForm(order, lang)}
    <p class="muted small">${T('receipt.why')}</p>`}`;
  } else {
    action = `
    <div class="flash flash-success">${T('checkout.manual')}</div>
    ${contactLinks()}
    <a class="btn btn-accent btn-block" href="/dashboard">${T('checkout.done')}</a>`;
  }
  const body = `
<section class="auth">
  <div class="auth-card checkout">
    <p class="eyebrow">${T('checkout.eyebrow')}</p>
    <h1>${h(productName(order.product, lang))}</h1>
    <div class="checkout-row"><span>${T('checkout.student')}</span><b>${h(user.name)}<br><span class="muted small">${h(user.email)}</span></b></div>
    <div class="checkout-row"><span>${T('checkout.number')}</span><b>№ ${order.id}</b></div>
    ${order.contact ? `<div class="checkout-row"><span>${T('pay.contactShort')}</span><b>${h(order.contact)}</b></div>` : ''}
    <div class="checkout-row"><span>${T('checkout.lessons')}</span><b>${h(lessonsLabel(order.lessons, lang))} · ${config.lessonDuration} ${T('unit.min')}</b></div>
    ${lessons.length ? `<div class="checkout-row"><span>${T('checkout.when')}</span><b>${lessons.map((b) => `${h(capital(dayLabel(b.date, lang)))} · ${h(b.time)}`).join('<br>')}${lessons[0].teacher_name ? `<br><span class="muted small">${h(lessons[0].teacher_name)}</span>` : ''}</b></div>` : ''}
    ${order.format && order.format !== 'individual' ? `
    <div class="checkout-row"><span>${T('checkout.format')}</span><b>${FORMAT_ICON[order.format]} ${h(formatParty(order, lang))}</b></div>
    ${(order.people || 1) > 1 ? `<div class="checkout-row"><span>${T('checkout.perPerson')}</span><b>${money(order.amount / order.people, lang)} × ${order.people}</b></div>` : ''}` : ''}
    ${product && product.save ? `<div class="checkout-row"><span>${T('checkout.discount')}</span><b>${money(product.save, lang)} (<s>${money(product.fullPrice, lang)}</s>)</b></div>` : ''}
    <div class="checkout-row checkout-total"><span>${T('checkout.total')}</span><b>${money(order.amount, lang)}</b></div>
    ${action}
    <p class="legal-note">${T('checkout.legal')}</p>
    <div class="checkout-cancel">${cancelOrderButton(order, lang)}<a href="/dashboard">${T('checkout.back')}</a></div>
  </div>
</section>`;
  return layout(ctx, {
    title: T('checkout.eyebrow'), body, bodyClass: 'page-auth', noindex: true,
    events: [{ name: 'InitiateCheckout', value: order.amount }],
  });
}

// ---------- Профіль ----------

function account(ctx, { error }) {
  const { lang, user } = ctx;
  const T = (key) => t(lang, key);
  const body = `
<section class="dash">
  <div class="container container-narrow">
    <a class="back-link" href="/dashboard">${icon.back} ${T('account.back')}</a>
    <h1>${T('account.title')}</h1>
    ${error ? `<div class="flash flash-error" role="alert">${h(error)}</div>` : ''}
    <div class="panel">
      <h2 class="panel-title">${T('account.personal')}</h2>
      <form method="post" action="/account" class="form">
        <label>${T('auth.name')}<input name="name" required maxlength="80" value="${h(user.name)}"></label>
        <label>${T('auth.email')}<input value="${h(user.email)}" disabled></label>
        <label>${T('auth.phone')}<input type="tel" name="phone" maxlength="30" value="${h(user.phone)}" placeholder="+380"></label>
        <label>${T('auth.level')}<select name="level">${levelOptions(lang, user.level)}</select></label>
        <button class="btn btn-dark" type="submit">${T('account.save')}</button>
      </form>
    </div>
    <div class="panel">
      <h2 class="panel-title">${T('account.passwordTitle')}</h2>
      <form method="post" action="/account/password" class="form">
        <label>${T('account.current')}<input type="password" name="current" required autocomplete="current-password"></label>
        <label>${T('account.new')}<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
        <button class="btn btn-dark" type="submit">${T('account.update')}</button>
      </form>
    </div>
  </div>
</section>`;
  return layout(ctx, { title: T('account.title'), body, bodyClass: 'page-app', noindex: true });
}

// ---------- Оферта й політика конфіденційності ----------

// ---------- Відгуки про викладача ----------

function teacherReviews(ctx, { teacher, reviews, pending }) {
  const T = (key, vars) => t(ctx.lang, key, vars);
  const book = teacher.accountId ? (ctx.user ? `/schedule/${teacher.accountId}` : `/register?next=${encodeURIComponent(`/schedule/${teacher.accountId}`)}`) : '/#pricing';
  const body = `
<section class="dash">
  <div class="container container-narrow">
    <p><a class="back-link" href="/#teachers">${icon.back} ${T('teacherReviews.back')}</a></p>
    <div class="teacher-head">
      ${teacher.photo
        ? `<img class="avatar avatar-photo" src="${h(teacher.photo)}" alt="${h(teacher.name)}" width="96" height="96">`
        : `<div class="avatar">${h(teacher.name[0])}</div>`}
      <div>
        <p class="eyebrow">${T('reviews.eyebrow')}</p>
        <h1>${h(teacher.name)}</h1>
        ${teacher.role ? `<p class="teacher-role">${h(teacher.role)}</p>` : ''}
      </div>
    </div>
    ${reviews.length ? `
    <div class="reviews reviews-list">
      ${reviews.map((r) => `
        <figure class="review">
          <blockquote>${h(r.text)}</blockquote>
          <figcaption>— ${h(r.name)}</figcaption>
        </figure>`).join('')}
    </div>` : `<div class="panel center"><p class="muted">${T('teacherReviews.empty')}</p></div>`}
    <div class="panel review-write" id="write">
      <h2 class="panel-title">${T('teacherReviews.writeTitle', { name: teacher.name })}</h2>
      ${!ctx.user
        ? `<p class="muted small">${T('teacherReviews.loginFirst')}</p>
           <div class="hero-actions"><a class="btn btn-dark btn-small" href="/login?next=${encodeURIComponent(`/teachers/${teacher.id}/reviews#write`)}">${T('nav.login')}</a><a class="btn btn-ghost btn-small" href="/register?next=${encodeURIComponent(`/teachers/${teacher.id}/reviews#write`)}">${T('auth.toRegister')}</a></div>`
        : pending
          ? `<p class="muted small">${T('teacherReviews.pending')}</p><blockquote class="review-text">${h(pending.text)}</blockquote>`
          : `<form method="post" action="/teachers/${teacher.id}/reviews" class="form">
              <label>${T('teacherReviews.yourName')}<input name="name" required maxlength="80" value="${h(ctx.user.name)}"></label>
              <label>${T('teacherReviews.yourText')}<textarea name="text" required minlength="10" rows="4" maxlength="800" placeholder="${h(T('teacherReviews.textHint'))}"></textarea></label>
              <button class="btn btn-dark">${T('teacherReviews.send')}</button>
              <p class="muted small">${T('teacherReviews.moderation')}</p>
            </form>`}
    </div>
    <div class="teacher-actions">
      <a class="btn btn-accent" href="${book}">${T(teacher.accountId ? 'trial.button' : 'teacherReviews.prices')}</a>
    </div>
  </div>
</section>`;
  return layout(ctx, { title: T('teacherReviews.title', { name: teacher.name }), body, bodyClass: 'page-app' });
}

// ---------- Адвент-календар (сезонна сторінка) ----------

const ADVENT = {
  adults: 'https://claude.ai/artifact/SjSbRtcYChRKM8kxZiHd1a',
  kids: 'https://claude.ai/artifact/Nab622fLGZw3uYBJspmU2V',
};
// Банер і посилання в меню видно до кінця акції (31 грудня 2026 за Києвом).
const adventLive = () => new Date() < new Date('2027-01-01T00:00:00+02:00');

function advent(ctx) {
  const tg = String(config.telegram || '@Inkwell_sch').replace(/^@/, '');
  const ig = String(config.instagram || 'inkwell.school').replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '');
  const price = config.adventPrice;
  const tgHref = `https://t.me/${encodeURIComponent(tg)}?text=${encodeURIComponent('АДВЕНТ')}`;
  const igHref = `https://instagram.com/${encodeURIComponent(ig)}`;
  const games = [
    ['☃️', 'Врятуй сніговика', 'вгадай слово по літерах'],
    ['❄️', 'Лови сніжинки', 'гра на швидкість'],
    ['🔐', 'Сейф Санти', 'розгадай код і відкрий сейф'],
    ['🎄', 'Прикрась ялинку', 'за кожну правильну відповідь — нова іграшка'],
    ['🧠', 'Гра на пам’ять', 'знайди пари'],
    ['🎡', 'Колесо питань', 'крути й відповідай'],
    ['🎧', 'Послухай і обери', 'тренуємо слух'],
    ['🧩', 'Склади слово чи речення', 'з розсипаних частин'],
    ['✅', 'True or False', 'правда чи ні?'],
    ['🎬', 'Вгадай фільм', 'за емодзі'],
  ];
  const steps = [
    ['Отримай код доступу', 'Учням Inkwell його дає викладач, інші отримують особистий код після оплати.'],
    ['Відкрий календар з телефона чи ноутбука', 'Нічого встановлювати чи реєструватися не треба. Код вводиться один раз.'],
    ['Щоранку о 8:00 — новий подарунок', 'За Києвом. Пропустив(-ла) день? Він нікуди не зникне — можна наздогнати.'],
    ['Грай і виконуй завдання', 'Один день займає 5–10 хвилин.'],
    ['Надсилай відповідь викладачу', 'Однією кнопкою в Telegram або Viber — разом із результатами ігор.'],
    ['Збирай прогрес', 'Шкала заповнюється автоматично, а 31 грудня тебе чекає фінальний подарунок і розіграш.'],
  ];
  const faq = [
    ['Для якого рівня календар?', 'Дорослий — для A2–B2, дитячий — для початківців: там картинки й озвучені слова.'],
    ['Скільки часу це займає?', '5–10 хвилин на день.'],
    ['Що буде, якщо я пропущу день?', 'Нічого страшного: відкриті віконця нікуди не зникають, їх можна пройти пізніше.'],
    ['Треба щось встановлювати?', 'Ні. Календар відкривається за посиланням у браузері телефона чи ноутбука.'],
    ['Я відкрив(-ла) календар на іншому телефоні, і прогрес зник. Чому?', 'Прогрес зберігається в браузері на пристрої. Проходь календар з одного телефона чи ноутбука.'],
    ['Я не вчуся в Inkwell. Можна взяти участь?', `Так! Доступ коштує ${price} грн — напиши нам у Telegram @${tg} або Instagram ${ig}. Участь у розіграші також відкрита для всіх, хто пройде календар.`],
    ['Чи можна приєднатися після 3 грудня?', 'Так, у будь-який день до 31 грудня. Усі вже відкриті віконця будуть доступні одразу.'],
    ['Кому надсилаються мої відповіді?', 'Викладачу Inkwell Academy в Telegram або Viber — ти сам(-а) обираєш зручний месенджер.'],
  ];
  const buy = `<a class="btn btn-accent" href="${tgHref}" target="_blank" rel="noopener">Отримати доступ ${icon.arrow}</a>`;
  const body = `
<article lang="uk">
<section class="advent-hero">
  <div class="container advent-hero-inner">
    <p class="eyebrow">🎄 3–31 грудня</p>
    <h1>Новорічний адвент-календар англійської</h1>
    <p class="lead">29 подарунків з 3 по 31 грудня. Щоранку о 8:00 відкривається нове віконце з грою, квізом чи аудіо — 5–10 хвилин на день, щоб англійська росла, поки всі готуються до свят.</p>
    <ul class="advent-points">
      <li>🎁 29 інтерактивних завдань: ігри, квізи, аудіо, розмовна практика</li>
      <li>👨‍👩‍👧 Окремий календар для дорослих і для дітей</li>
      <li>🍬 Розіграш 3 боксів солодощів серед тих, хто пройде всі віконця</li>
    </ul>
    <div class="advent-buy">
      ${buy}
      <p class="advent-price"><b>${price} грн</b> · для учнів Inkwell Academy — <b>безкоштовно</b></p>
    </div>
  </div>
</section>

<section class="section">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">Що всередині</p>
      <h2>Кожен день — новий подарунок</h2>
      <p class="muted">Гра й коротке завдання, а в кожному віконці ще й цікавий факт про те, як святкують в англомовних країнах.</p>
    </div>
    <div class="advent-games">
      ${games.map(([e, n, d]) => `<div class="advent-game"><span class="advent-emoji" aria-hidden="true">${e}</span><b>${n}</b><span class="muted small">${d}</span></div>`).join('')}
    </div>
  </div>
</section>

<section class="section section-tint">
  <div class="container">
    <div class="section-head"><p class="eyebrow">Два календарі</p><h2>Для дорослих і для дітей</h2></div>
    <div class="advent-two">
      <div class="panel advent-card">
        <h3>Для дорослих</h3>
        <dl>
          <dt>Рівень</dt><dd>A2–B2</dd>
          <dt>Теми</dt><dd>ідіоми, фразові дієслова, вимова, small talk, типові помилки, лист собі в 2027 рік</dd>
          <dt>Формат</dt><dd>ігри + коротке письмове завдання</dd>
          <dt>В кінці</dt><dd>сертифікат з ім’ям</dd>
        </dl>
        <a class="btn btn-ghost btn-small" href="${ADVENT.adults}" target="_blank" rel="noopener">Відкрити календар (є код)</a>
      </div>
      <div class="panel advent-card">
        <h3>Для дітей</h3>
        <dl>
          <dt>Рівень</dt><dd>початковий</dd>
          <dt>Теми</dt><dd>кольори, числа, тварини, їжа, родина, лист Санті</dd>
          <dt>Формат</dt><dd>картинки, озвучені слова, прості ігри; писати необов’язково</dd>
          <dt>В кінці</dt><dd>диплом з ім’ям дитини</dd>
        </dl>
        <a class="btn btn-ghost btn-small" href="${ADVENT.kids}" target="_blank" rel="noopener">Відкрити календар (є код)</a>
      </div>
    </div>
  </div>
</section>

<section class="section">
  <div class="container">
    <div class="section-head"><p class="eyebrow">Як це працює</p><h2>6 простих кроків</h2></div>
    <ol class="advent-steps">
      ${steps.map(([b, d], i) => `<li><span class="cta-step-num">${i + 1}</span><div><b>${b}</b><p class="muted small">${d}</p></div></li>`).join('')}
    </ol>
    <p class="advent-note">💡 Прогрес зберігається в браузері, тому відкривай календар щоразу на тому самому пристрої.</p>
  </div>
</section>

<section class="section section-tint" id="price">
  <div class="container">
    <div class="section-head"><p class="eyebrow">Ціна й доступ</p><h2>Як отримати код</h2></div>
    <div class="advent-two">
      <div class="panel advent-card">
        <h3>Учні Inkwell Academy</h3>
        <p class="price">безкоштовно</p>
        <p class="muted">Код дає ваш викладач — просто попросіть на уроці або в месенджері.</p>
      </div>
      <div class="panel advent-card">
        <h3>Усі інші</h3>
        <p class="price">${price} грн <small>за один календар</small></p>
        <p class="muted">Напиши нам у Telegram <b>@${h(tg)}</b> або в Instagram <b>${h(ig)}</b> слово <b>«АДВЕНТ»</b> і вкажи, який календар потрібен — для дорослих чи для дитини. Ми надішлемо реквізити, а після оплати — посилання й особистий код.</p>
        <div class="hero-actions">
          <a class="btn btn-accent btn-small" href="${tgHref}" target="_blank" rel="noopener">Написати в Telegram</a>
          <a class="btn btn-ghost btn-small" href="${igHref}" target="_blank" rel="noopener">Instagram</a>
        </div>
      </div>
    </div>
    <p class="advent-note">Один код — для однієї людини. Хочеш обидва календарі (для себе і для дитини) — напиши, надішлемо два коди.</p>
  </div>
</section>

<section class="section">
  <div class="container container-narrow">
    <div class="section-head"><p class="eyebrow">Розіграш і подарунки</p><h2>3 бокси солодощів 🍬</h2>
      <p class="muted">Серед усіх, хто пройде календар, оберемо 3 переможців і надішлемо їм бокси солодощів. Доставка по всій Україні.</p></div>
    <div class="advent-two">
      <div class="panel advent-card">
        <h3>Умови участі</h3>
        <ol class="advent-list">
          <li>Пройди всі віконця з 3 по 30 грудня (пропущені можна наздогнати).</li>
          <li>31 грудня відкрий останній подарунок, впиши місто для доставки і натисни «Забрати приз».</li>
          <li>Переможців оберемо випадково й опублікуємо результати в Instagram ${h(ig)}.</li>
        </ol>
      </div>
      <div class="panel advent-card">
        <h3>Кожен, хто дійшов до кінця, отримує</h3>
        <ul class="advent-list">
          <li>🎓 сертифікат (для дітей — диплом) з ім’ям</li>
          <li>🔮 новорічне передбачення на 2027 рік</li>
          <li>🎁 безкоштовний урок англійської в Inkwell Academy у січні 2027</li>
        </ul>
      </div>
    </div>
  </div>
</section>

<section class="section section-tint">
  <div class="container container-narrow">
    <div class="section-head"><p class="eyebrow">Питання</p><h2>Часті запитання</h2></div>
    <div class="faq">
      ${faq.map(([q, a]) => `<details><summary>${h(q)}</summary><p>${h(a)}</p></details>`).join('')}
    </div>
    <div class="advent-buy center">${buy}</div>
  </div>
</section>
</article>`;
  return layout(ctx, { title: 'Новорічний адвент-календар англійської', body });
}

function legalPage(ctx, { html, title }) {
  const note = t(ctx.lang, 'legal.enNote');
  const body = `
<section class="dash">
  <div class="container container-narrow">
    ${note ? `<div class="flash flash-info" lang="en">${note}</div>` : ''}
    <article class="legal" lang="${ctx.lang}">${html}</article>
  </div>
</section>`;
  return layout(ctx, { title, body, bodyClass: 'page-app' });
}

function adminOnly(ctx) {
  const T = (key, vars) => t(ctx.lang, key, vars);
  const body = `
<section class="auth">
  <div class="auth-card center">
    <p class="eyebrow">${T('admin.eyebrow')}</p>
    <h1>${T('adminOnly.title')}</h1>
    <p class="muted">${h(T('adminOnly.text', { email: ctx.user.email }))}</p>
    <form method="post" action="/logout"><input type="hidden" name="next" value="/login?next=%2Fadmin"><button class="btn btn-dark btn-block" type="submit">${T('adminOnly.relogin')}</button></form>
    <p class="auth-switch"><a href="/">${T('notfound.home')}</a></p>
  </div>
</section>`;
  return layout(ctx, { title: T('adminOnly.title'), body, bodyClass: 'page-auth', noindex: true });
}

function notFound(ctx) {
  const T = (key) => t(ctx.lang, key);
  const body = `
<section class="auth">
  <div class="auth-card center">
    <p class="eyebrow">404</p>
    <h1>${T('notfound.title')}</h1>
    <p class="muted">${T('notfound.text')}</p>
    <a class="btn btn-dark" href="/">${T('notfound.home')}</a>
  </div>
</section>`;
  return layout(ctx, { title: T('notfound.title'), body, bodyClass: 'page-auth', noindex: true });
}

// ---------- Адмін-панель ----------

const ADMIN_SECTIONS = ['overview', 'requests', 'marketing', 'students', 'schedule', 'orders', 'subscriptions', 'teachers', 'subjects', 'reviews', 'settings'];

function adminLayout(ctx, active, { title, content, counts = {}, notice, error }) {
  const T = (key, vars) => t(ctx.lang, key, vars);
  const body = `
<section class="dash admin">
  <div class="container">
    <p class="eyebrow">${T('admin.eyebrow')}</p>
    <h1>${h(title)}</h1>
    <nav class="admin-nav">
      ${ADMIN_SECTIONS.map((s) => `<a href="/admin${s === 'overview' ? '' : `/${s}`}"${s === active ? ' aria-current="page"' : ''}>${T(`admin.nav.${s}`)}${counts[s] ? ` <span class="count">${counts[s]}</span>` : ''}</a>`).join('')}
    </nav>
    ${content}
  </div>
</section>`;
  return layout(ctx, { title, body, bodyClass: 'page-app', noindex: true, notice, error });
}

const del = (action, lang) => `<form method="post" action="${action}" data-confirm="${h(t(lang, 'admin.confirmDelete'))}" data-confirm-danger><button class="btn btn-small btn-ghost">${t(lang, 'admin.delete')}</button></form>`;

const tel = (phone) => (phone ? `<a href="tel:${h(phone.replace(/[^+\d]/g, ''))}">${h(phone)}</a>` : '—');

// Контакт із заявки: телефон → дзвінок, @нік → Telegram, email → лист.
function contactCell(value) {
  const v = String(value || '').trim();
  if (/^@?[a-z0-9_]{5,32}$/i.test(v) && /[a-z]/i.test(v)) return `<a href="https://t.me/${h(v.replace(/^@/, ''))}" target="_blank" rel="noopener">${h(v)}</a>`;
  if (/@/.test(v) && /\./.test(v)) return `<a href="mailto:${h(v)}">${h(v)}</a>`;
  if (/^[+\d][\d\s()-]{6,}$/.test(v)) return tel(v);
  return h(v);
}

function requestsTable(requests) {
  return require('./admin-pages').leadsTable(requests, { compact: true });
}

function ordersTable(orders, lang) {
  const T = (key) => t(lang, key);
  if (!orders.length) return `<p class="muted">${T('admin.none')}</p>`;
  return `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>№</th><th>${T('admin.col.student')}</th><th>${T('admin.col.phone')}</th><th>${T('admin.col.product')}</th><th>${T('admin.col.amount')}</th><th>${T('admin.col.date')}</th><th>${T('admin.col.status')}</th><th></th></tr></thead>
        <tbody>
          ${orders.map((o) => `
          <tr class="${o.status === 'pending' ? 'row-new' : ''}${o.status === 'pending' && o.receipt ? ' row-receipt' : ''}">
            <td>${o.id}</td>
            <td>${h(o.user_name)}<br><span class="muted small">${h(o.user_email)}</span></td>
            <td class="nowrap">${tel(o.user_phone)}${o.contact ? `<br><span class="small">${h(o.contact)}</span>` : ''}</td>
            <td>${h(orderName(o, lang))}<br><span class="muted small">${h(lessonsLabel(o.lessons, lang))}</span></td>
            <td class="nowrap"><b>${money(o.amount, lang)}</b></td>
            <td class="nowrap">${dateTime(o.created_at, lang)}</td>
            <td><span class="pill pill-${h(o.status)}">${h(paymentStatus(o.status, lang))}</span>${o.receipt ? `
              <a class="receipt-link" href="/admin/receipts/${o.id}" target="_blank" rel="noopener">${/\.pdf$/i.test(o.receipt) ? '<span class="receipt-pdf">PDF</span>' : `<img src="/admin/receipts/${o.id}" alt="" loading="lazy">`}<span>🧾 ${T('receipt.open')}<br><small class="muted">${dateTime(o.receipt_at, lang)}</small></span></a>` : ''}</td>
            <td class="actions">${o.status === 'pending' ? `
              <form method="post" action="/admin/orders/${o.id}/confirm"><button class="btn btn-small btn-dark">${T('admin.confirm')}</button></form>
              <form method="post" action="/admin/orders/${o.id}/cancel"><button class="btn btn-small btn-ghost">${T('admin.cancel')}</button></form>` : ''}
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function adminOverview(ctx, { checklist, stats, requests, orders, counts, storageWarning }) {
  const { lang } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const done = checklist.every((c) => c.ok);
  const content = `
    ${storageWarning ? `<div class="flash flash-error" role="alert">${T('admin.storageWarning')}</div>` : ''}
    <div class="admin-stats">
      <a class="panel" href="/admin/requests"><span class="panel-label">${T('admin.stats.newRequests')}</span><b>${stats.newRequests}</b></a>
      <a class="panel" href="/admin/students"><span class="panel-label">${T('admin.stats.students')}</span><b>${stats.students}</b></a>
      <a class="panel" href="/admin/orders"><span class="panel-label">${T('admin.stats.pending')}</span><b>${stats.pending}</b></a>
      <a class="panel" href="/admin/orders"><span class="panel-label">${T('admin.stats.revenue')}</span><b>${money(stats.revenue, lang)}</b></a>
    </div>

    <div class="panel checklist">
      <h2 class="panel-title">${T('admin.checklist')}</h2>
      ${done ? `<p class="checklist-done">${icon.check} ${T('admin.checklistDone')}</p>` : ''}
      <ul>
        ${checklist.map((c) => `
          <li class="${c.ok ? 'ok' : 'todo'}">
            <span class="check-icon">${c.ok ? icon.check : icon.cross}</span>
            <span>${T(`admin.check.${c.key}`)}</span>
            ${c.ok || !c.href ? '' : `<a href="${c.href}">${T('admin.check.fix')}</a>`}
          </li>`).join('')}
      </ul>
    </div>

    <div class="admin-block-head"><h2 class="dash-title">${T('admin.latestRequests')}</h2><a href="/admin/requests">${T('admin.all')}</a></div>
    ${requestsTable(requests, lang)}

    <div class="admin-block-head"><h2 class="dash-title">${T('admin.pendingOrders')}</h2><a href="/admin/orders">${T('admin.all')}</a></div>
    ${ordersTable(orders, lang)}`;
  return adminLayout(ctx, 'overview', { title: T('admin.title'), content, counts });
}

function adminRequests(ctx, { requests, counts }) {
  const T = (key) => t(ctx.lang, key);
  const content = `<p class="admin-hint">${T('admin.requests.hint')}</p>${requestsTable(requests, ctx.lang)}`;
  return adminLayout(ctx, 'requests', { title: T('admin.requests.title'), content, counts });
}

function adminOrders(ctx, { orders, counts }) {
  const T = (key) => t(ctx.lang, key);
  const withReceipt = orders.filter((o) => o.status === 'pending' && o.receipt).length;
  const content = `<p class="admin-hint">${T('admin.orders.hint')}</p>${withReceipt ? `<div class="flash flash-info">🧾 ${t(ctx.lang, 'receipt.adminWaiting', { n: withReceipt })}</div>` : ''}${ordersTable(orders, ctx.lang)}`;
  return adminLayout(ctx, 'orders', { title: T('admin.orders.title'), content, counts });
}

function adminSubscriptions(ctx, { rows, counts, products = [], today = '' }) {
  const { lang } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const pill = { active: 'pill-paid', ending: 'pill-pending', used: 'pill-cancelled', expired: 'pill-cancelled' };
  const fmtName = { individual: 'Індивідуально', pair: 'У парі', group: 'У групі' };
  const content = `
    <p class="admin-hint">${T('admin.subs.hint')}</p>
    <details class="panel sub-grant" id="grant"${rows.length ? '' : ' open'}>
      <summary><b>+ Видати абонемент за номером телефону</b></summary>
      <p class="muted small">Якщо учня з таким номером ще немає — його буде створено (вкажіть ім'я). Потім на сторінці «Учні» можна дати йому «Посилання для входу».</p>
      <form method="post" action="/admin/subscriptions/new" class="form form-2">
        <label>Телефон<input type="tel" name="phone" required maxlength="30" placeholder="+380 67 000 00 00" autocomplete="off"></label>
        <label>Ім'я <span class="optional">— для нового учня</span><input name="name" maxlength="80" autocomplete="off"></label>
        <label>Абонемент<select name="product" required>
          ${config.FORMATS.map((f) => `<optgroup label="${fmtName[f]}">${products.filter((p) => p.format === f).map((p) => `<option value="${h(p.id)}"${p.id === 'monthly' ? ' selected' : ''}>${p.lessons} ${p.lessons % 10 >= 2 && p.lessons % 10 <= 4 && (p.lessons < 12 || p.lessons > 14) ? "заняття" : "занять"} · ${money(p.price, lang)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>
        <label>Сума оплати, ₴ <span class="optional">— порожньо = ціна абонемента, 0 = подарунок</span><input type="number" name="amount" min="0" step="1"></label>
        <label>Діє з<input type="date" name="start" value="${h(today)}" required></label>
        <label>Примітка <span class="optional">${T('form.optional')}</span><input name="note" maxlength="200" placeholder="напр. оплатила на картку"></label>
        <button class="btn btn-dark" type="submit">Видати абонемент</button>
      </form>
    </details>
    ${rows.length ? `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${T('admin.col.name')}</th><th>${T('admin.subs.package')}</th><th>${T('admin.subs.bought')}</th><th>${T('admin.subs.until')}</th><th>${T('admin.subs.lessons')}</th><th>${T('admin.col.status')}</th></tr></thead>
        <tbody>
          ${rows.map((r) => `
          <tr class="${r.state === 'ending' ? 'row-new' : ''}" id="sub-${r.id}">
            <td><b>${h(r.user_name)}</b><br><span class="muted small">${tel(r.user_phone)} · ${h(r.user_email)}</span></td>
            <td>${h(orderName(r, lang))}<br><span class="muted small">${money(r.amount, lang)}</span></td>
            <td class="nowrap">${day(r.start, lang)}</td>
            <td class="nowrap">
              <b>${day(r.until, lang)}</b>
              <form method="post" action="/admin/subscriptions/${r.id}/until" class="assign-form">
                <input type="date" name="until" value="${h(r.until)}" aria-label="${h(T('admin.subs.until'))}" required>
                <button class="btn btn-small btn-ghost">${T('admin.subs.save')}</button>
              </form>
            </td>
            <td>${T('admin.subs.count', { total: r.total, used: r.used, left: r.left })}${r.burned ? `<br><span class="muted small">${T('admin.subs.burned', { n: r.burned })}</span>` : ''}
              ${r.total !== r.lessons ? `<br><span class="muted small">куплено ${r.lessons}, змінено вручну: ${r.total - r.lessons > 0 ? '+' : ''}${r.total - r.lessons}</span>` : ''}
              <details class="sub-edit">
                <summary>Змінити заняття</summary>
                <form method="post" action="/admin/subscriptions/${r.id}/lessons" class="sub-form">
                  <span class="bk-label">Додати або зняти</span>
                  <div class="sub-row">
                    <select name="op" aria-label="Дія"><option value="plus">+ додати</option><option value="minus">− зняти</option></select>
                    <input type="number" name="count" min="1" max="100" value="1" required aria-label="Скільки занять">
                  </div>
                  <input name="reason" maxlength="200" placeholder="Причина, напр. «хворів, заняття не згоряє»" aria-label="Причина">
                  <button class="btn btn-small btn-dark">Зберегти</button>
                </form>
                ${r.left > 0 ? `
                <form method="post" action="/admin/subscriptions/${r.id}/transfer" class="sub-form" data-confirm="Перенести заняття на інший акаунт?">
                  <span class="bk-label">Перенести на інший акаунт</span>
                  <input name="to" required maxlength="120" placeholder="Email або телефон акаунта" aria-label="Email або телефон акаунта">
                  <input type="number" name="count" min="1" max="${r.left}" value="${r.left}" required aria-label="Скільки занять">
                  <input name="reason" maxlength="200" placeholder="Причина, напр. «записався з іншого номера»" aria-label="Причина">
                  <button class="btn btn-small btn-ghost">Перенести</button>
                </form>` : ''}
                ${r.history.length ? `<ul class="sub-log">${r.history.map((a) => `<li><b>${a.delta > 0 ? '+' : ''}${a.delta}</b> · ${date(a.created_at, lang)}${a.kind === 'transfer_out' ? ` · перенесено → ${h(a.other_name || '')}` : a.kind === 'transfer_in' ? ` · перенесено від ${h(a.other_name || '')}` : ''}${a.reason ? ` · ${h(a.reason)}` : ''}</li>`).join('')}</ul>` : ''}
              </details>
            </td>
            <td><span class="pill ${pill[r.state]}">${T(`admin.subs.state.${r.state}`)}</span></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>` : `<p class="muted">${T('admin.none')}</p>`}`;
  return adminLayout(ctx, 'subscriptions', { title: T('admin.subs.title'), content, counts });
}

function adminStudents(ctx, { users, teachers, counts, notice }) {
  const { lang } = ctx;
  const T = (key) => t(lang, key);
  const content = `
    <p class="admin-hint">${T('admin.students.hint')}</p>
    <p class="admin-hint">${T('admin.students.teachersHint')}</p>
    ${users.length ? `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${T('admin.col.name')}</th><th>${T('admin.col.phone')}</th><th>${T('admin.col.level')}</th><th>${T('admin.col.teacher')}</th><th>${T('admin.col.left')}</th><th>${T('admin.col.held')}</th><th>${T('admin.col.paid')}</th><th>${T('admin.col.source')}</th><th>${T('admin.col.date')}</th><th></th></tr></thead>
        <tbody>
          ${users.map((u) => {
            const left = u.lessons_left;
            return `
          <tr id="u-${u.id}">
            <td><b>${h(u.name)}</b>${u.is_admin ? ` <span class="pill pill-paid">${T('admin.adminTag')}</span>` : ''}${u.is_teacher ? ` <span class="pill pill-teacher">${T('admin.teacherTag')}</span>` : ''}<br><span class="muted small">${h(u.email)}</span></td>
            <td class="nowrap">${tel(u.phone)}</td>
            <td>${h(LEVEL_CODES.includes(u.level) && u.level !== 'unknown' ? u.level : '—')}</td>
            <td>${u.is_admin || u.is_teacher ? '—' : `
              <form method="post" action="/admin/users/${u.id}/teacher" class="assign-form">
                <select name="teacher_id" aria-label="${h(T('admin.col.teacher'))}">
                  <option value="">${h(T('admin.noTeacher'))}</option>
                  ${teachers.map((tch) => `<option value="${tch.id}"${tch.id === u.teacher_id ? ' selected' : ''}>${h(tch.name)}</option>`).join('')}
                </select>
                <button class="btn btn-small btn-ghost">${T('admin.assign')}</button>
              </form>
`}
            </td>
            <td><b class="big-num">${left}</b>
              ${u.is_admin || u.is_teacher ? '' : (() => {
                const used = u.trial_override ? u.trial_override === 'used' : u.trial_auto_used;
                return `<form method="post" action="/admin/users/${u.id}/trial" class="trial-form">
                <span class="pill ${used ? 'pill-cancelled' : 'pill-paid'}">${used ? 'Пробний був' : 'Пробний доступний'}</span>
                <select name="trial" aria-label="Пробний урок" onchange="this.form.submit()">
                  <option value=""${!u.trial_override ? ' selected' : ''}>Авто${!u.trial_override ? '' : ` (${u.trial_auto_used ? 'був' : 'не був'})`}</option>
                  <option value="used"${u.trial_override === 'used' ? ' selected' : ''}>Вже був</option>
                  <option value="available"${u.trial_override === 'available' ? ' selected' : ''}>Не був — дозволити</option>
                </select><noscript><button class="btn btn-small btn-ghost">OK</button></noscript>
              </form>`; })()}
            </td>
            <td>${u.lessons_held}</td>
            <td class="nowrap">${money(u.paid_total, lang)}</td>
            <td class="muted small">${h(u.source || '—')}</td>
            <td class="nowrap">${date(u.created_at, lang)}</td>
            <td class="actions">
              ${left > 0 ? `<form method="post" action="/admin/users/${u.id}/held"><button class="btn btn-small btn-dark">${T('admin.markHeld')}</button></form>` : ''}
              ${u.lessons_held > 0 ? `<form method="post" action="/admin/users/${u.id}/undo"><button class="btn btn-small btn-ghost" title="${h(T('admin.undo'))}" aria-label="${h(T('admin.undo'))}">↶</button></form>` : ''}
              ${u.is_admin || u.is_teacher ? '' : `<a class="btn btn-small btn-ghost" href="/progress/s/${u.id}">Прогрес</a>`}
              ${u.is_admin ? '' : `<form method="post" action="/admin/users/${u.id}/role"><input type="hidden" name="teacher" value="${u.is_teacher ? '0' : '1'}"><button class="btn btn-small btn-ghost">${T(u.is_teacher ? 'admin.unmakeTeacher' : 'admin.makeTeacher')}</button></form>`}
              ${!u.is_admin && /@inkwell\.local$/.test(String(u.email)) ? `<form method="post" action="/admin/users/${u.id}/claim-link"><button class="btn btn-small btn-accent" title="${h(T('admin.claimLinkHint'))}">${T('admin.claimLink')}</button></form>` : ''}
              ${u.is_admin ? '' : `<form method="post" action="/admin/users/${u.id}/reset" data-confirm="${h(T('admin.confirmReset'))}"><button class="btn btn-small btn-ghost">${T('admin.resetPassword')}</button></form>`}
            </td>
          </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : `<p class="muted">${T('admin.none')}</p>`}`;
  return adminLayout(ctx, 'students', { title: T('admin.students.title'), content, counts, notice });
}

function teacherFields(lang, teacher = {}, accounts = []) {
  const T = (key) => t(lang, key);
  return `
    <label>${T('admin.teachers.account')} <span class="optional">— ${T('admin.teachers.accountHint')}</span>
      <select name="user_id">
        <option value="">${h(T('admin.teachers.noAccount'))}</option>
        ${accounts.map((a) => `<option value="${a.id}"${a.id === teacher.user_id ? ' selected' : ''}>${h(a.name)} · ${h(a.email)}</option>`).join('')}
      </select>
    </label>
    <label>${T('admin.teachers.name')}<input name="name" required maxlength="80" value="${h(teacher.name)}"></label>
    <label>${T('admin.teachers.role')} <span class="optional">${T('form.optional')}</span><input name="role" maxlength="120" value="${h(teacher.role)}" placeholder="${h(T('admin.teachers.roleHint'))}"></label>
    <label>${T('admin.teachers.about')} <span class="optional">${T('form.optional')}</span><textarea name="about" rows="2" maxlength="400" placeholder="${h(T('admin.teachers.aboutHint'))}">${h(teacher.about)}</textarea></label>
    <label>${T('admin.teachers.photo')} <span class="optional">— ${T('admin.teachers.photoHint')}</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>`;
}

function adminTeachers(ctx, { teachers, accounts = [], counts, error }) {
  const { lang } = ctx;
  const T = (key) => t(lang, key);
  const content = `
    <p class="admin-hint">${T('admin.teachers.hint')}</p>
    <div class="admin-cards">
      ${teachers.map((teacher) => `
        <div class="panel admin-card">
          <div class="admin-card-head">
            ${teacher.photo ? `<img class="avatar avatar-photo avatar-sm" src="${h(teacher.photo)}" alt="">` : `<div class="avatar avatar-sm">${h(teacher.name[0])}</div>`}
            <b>${h(teacher.name)}</b>
          </div>
          <form method="post" action="/admin/teachers/${teacher.id}" enctype="multipart/form-data" class="form">
            ${teacherFields(lang, teacher, accounts)}
            <div class="form-actions"><button class="btn btn-small btn-dark">${T('admin.teachers.save')}</button></div>
          </form>
          ${del(`/admin/teachers/${teacher.id}/delete`, lang)}
        </div>`).join('')}
      <div class="panel admin-card admin-card-new">
        <h2 class="panel-title">${T('admin.teachers.add')}</h2>
        <form method="post" action="/admin/teachers" enctype="multipart/form-data" class="form">
          ${teacherFields(lang, {}, accounts)}
          <button class="btn btn-dark">${T('admin.teachers.add')}</button>
        </form>
      </div>
    </div>`;
  return adminLayout(ctx, 'teachers', { title: T('admin.teachers.title'), content, counts, error });
}

function adminReviews(ctx, { reviews, teachers, counts }) {
  const { lang } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const content = `
    <p class="admin-hint">${T('admin.reviews.hint')}</p>
    <div class="admin-cards">
      ${reviews.map((r) => `
        <div class="panel admin-card${r.status === 'pending' ? ' admin-card-pending' : ''}">
          ${r.status === 'pending' ? `<p><span class="tag tag-accent">${T('admin.reviews.pending')}</span></p>` : ''}
          <blockquote class="review-text">${h(r.text)}</blockquote>
          <p><b>— ${h(r.name)}</b>${r.user_email ? ` <span class="muted small">· ${h(r.user_email)}</span>` : ''}</p>
          <p class="muted">${r.teacher_name ? h(T('teacherReviews.about', { name: r.teacher_name })) : T('admin.reviews.school')}</p>
          <div class="admin-card-actions">
            ${r.status === 'pending' ? `<form method="post" action="/admin/reviews/${r.id}/publish"><button class="btn btn-small btn-dark">${T('admin.reviews.publish')}</button></form>` : ''}
            ${del(`/admin/reviews/${r.id}/delete`, lang)}
          </div>
        </div>`).join('')}
      <div class="panel admin-card admin-card-new">
        <h2 class="panel-title">${T('admin.reviews.add')}</h2>
        <form method="post" action="/admin/reviews" class="form">
          <label>${T('admin.reviews.name')}<input name="name" required maxlength="80" placeholder="${h(T('admin.reviews.nameHint'))}"></label>
          <label>${T('admin.reviews.teacher')}<select name="teacher">
            ${teachers.map((tc) => `<option value="${tc.id}">${h(tc.name)}</option>`).join('')}
            <option value="">${T('admin.reviews.school')}</option>
          </select></label>
          <label>${T('admin.reviews.text')}<textarea name="text" required rows="4" maxlength="800"></textarea></label>
          <button class="btn btn-dark">${T('admin.reviews.add')}</button>
        </form>
      </div>
    </div>`;
  return adminLayout(ctx, 'reviews', { title: T('admin.reviews.title'), content, counts });
}

function adminSettings(ctx, { values, counts, notice, error, backups = [] }) {
  const { lang } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const { single, monthly } = config.products;
  const tg = config.telegramBot;
  const field = (key, { type = 'text', hint, placeholder, textarea } = {}) => `
    <label>${T(`admin.settings.${key}`)}${hint ? ` <span class="optional">— ${h(T(hint))}</span>` : ''}
      ${textarea
        ? `<textarea name="${key}" rows="3" maxlength="600" placeholder="${h(placeholder || '')}">${h(values[key])}</textarea>`
        : `<input type="${type}" name="${key}" value="${h(values[key])}" maxlength="600" placeholder="${h(placeholder || '')}" autocomplete="off" spellcheck="false" data-1p-ignore data-lpignore="true"${type === 'number' ? ' min="0" step="1"' : ''}>`}
    </label>`;
  const content = `
    <p class="admin-hint">${T('admin.settings.hint')}</p>
    <form method="post" action="/admin/settings" class="settings">
      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.contacts')}</h2>
        <div class="form form-2">
          ${field('phone', { type: 'tel', placeholder: '+380 67 000 00 00' })}
          ${field('email', { type: 'email', placeholder: 'hello@inkwell.academy' })}
          ${field('telegram', { hint: 'admin.settings.telegramHint', placeholder: '@inkwell_academy' })}
          ${field('instagram', { hint: 'admin.settings.instagramHint', placeholder: '@inkwell.academy' })}
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.prices')}</h2>
        <div class="form form-3">
          ${field('lessonPrice', { type: 'number' })}
          ${field('packageLessons', { type: 'number' })}
          ${field('packagePrice', { type: 'number' })}
          ${field('pack4Price', { type: 'number' })}
          ${field('pack12Price', { type: 'number' })}
          ${field('pack16Price', { type: 'number' })}
          ${field('pairPrice', { type: 'number', hint: 'admin.settings.perPersonHint' })}
          ${field('groupPrice', { type: 'number', hint: 'admin.settings.perPersonHint' })}
        </div>
        <p class="muted small">${T('admin.settings.pricePreview', { single: money(single.price, lang), packs: config.packages.map((p) => `${lessonsLabel(p.lessons, lang)} — ${money(p.price, lang)}`).join('; ') })}</p>
      </div>

      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.payment')}</h2>
        <p class="muted small">${T('admin.settings.paymentHint')}</p>
        <div class="form">
          ${field('paymentUrl', { type: 'url', hint: 'admin.settings.paymentUrlHint', placeholder: 'https://secure.wayforpay.com/…' })}
          ${field('paymentDetails', { textarea: true, placeholder: T('admin.settings.paymentDetailsHint') })}
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.legal')}</h2>
        <div class="form">
          ${field('legalSeller', { placeholder: 'ФОП Петренко Олена Іванівна' })}
          <div class="form-2">
            ${field('legalTaxId', { placeholder: '0000000000' })}
            ${field('legalAddress')}
          </div>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.ads')}</h2>
        <div class="form">
          ${field('siteUrl', { type: 'url', hint: 'admin.settings.siteUrlHint', placeholder: 'https://inkwell.academy' })}
          <div class="form-2">
            ${field('metaPixelId', { hint: 'admin.settings.metaPixelIdHint', placeholder: '123456789012345' })}
            ${field('gaId', { hint: 'admin.settings.gaIdHint', placeholder: 'G-XXXXXXXXXX' })}
            ${field('googleTagId', { hint: 'admin.settings.googleTagIdHint', placeholder: 'GTM-XXXXXXX' })}
          </div>
          <div class="form-2">
            <label>Meta Conversions API — токен доступу <span class="optional">— Events Manager → Налаштування → Conversions API → «Створити маркер доступу». Зберігається лише на сервері й тут не показується</span>
              <input type="password" name="metaCapiToken" autocomplete="off" maxlength="600" placeholder="${config.get('metaCapiToken') ? '•••••• збережено — залиште порожнім, щоб не змінювати' : 'EAAB…'}">
              ${config.get('metaCapiToken') ? '<span class="checkbox"><input type="checkbox" name="metaCapiTokenClear" value="1"> видалити токен</span>' : ''}
            </label>
            ${field('metaTestCode', { hint: 'admin.settings.metaTestCodeHint', placeholder: 'TEST12345' })}
          </div>
          <div class="form-2">
            ${field('adventPrice', { hint: 'admin.settings.adventPriceHint', placeholder: '99' })}
          </div>
          <div class="form-2">
            ${field('adsPurchase', { hint: 'admin.settings.adsPurchaseHint', placeholder: 'AW-123456789/AbCdEfGhIj' })}
            ${field('adsLead', { hint: 'admin.settings.adsLeadHint', placeholder: 'AW-123456789/KlMnOpQrSt' })}
          </div>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.notifications')}</h2>
        ${tg.token && tg.chatId
          ? `<p class="checklist-done">${icon.check} ${h(T('admin.settings.tgConnected', { chat: tg.chatId }))}</p>`
          : `<p class="muted small">${T('admin.settings.tgSteps')}</p>`}
        <div class="form">
          ${field('tgBotToken', { placeholder: '123456789:AA…' })}
        </div>
        <div class="tg-actions">
          <button class="btn btn-dark" type="submit" formaction="/admin/telegram/connect">${T('admin.settings.tgConnect')}</button>
          ${tg.token && tg.chatId ? `<button class="btn btn-ghost" type="submit" formaction="/admin/telegram/test">${T('admin.settings.tgTest')}</button>` : ''}
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">${T('admin.settings.sms')}</h2>
        <p class="muted small">${config.sms.enabled ? `${icon.check} ${T('admin.settings.smsOn')}` : T('admin.settings.smsSteps')}</p>
        <div class="form form-2">
          ${field('smsToken', { placeholder: 'токен з кабінету TurboSMS' })}
          ${field('smsSender', { hint: 'admin.settings.smsSenderHint', placeholder: 'Inkwell' })}
        </div>
      </div>

      <div class="settings-actions">
        <button class="btn btn-dark" type="submit">${T('admin.settings.save')}</button>
      </div>
    </form>
    <div class="panel" id="backups">
      <h2 class="panel-title">Резервні копії бази</h2>
      <p class="muted small">Копія створюється автоматично під час кожного оновлення сайту (до змін у базі) і щодня. Зберігаються останні 20. Щоб відновити: зупиніть сервіс у Railway, замініть файл <code>school.db</code> на Volume завантаженою копією (перейменувавши її на <code>school.db</code>) і запустіть сервіс знову.</p>
      <form method="post" action="/admin/backups"><button class="btn btn-small btn-dark">Створити копію зараз</button></form>
      ${backups.length ? `<ul class="backup-list">${backups.map((b) => `<li><a href="/admin/backups/${h(b.name)}" download>${h(b.name)}</a> <span class="muted small">${(b.size / 1024).toFixed(0)} КБ</span></li>`).join('')}</ul>` : '<p class="muted small">Копій ще немає.</p>'}
    </div>`;
  return adminLayout(ctx, 'settings', { title: T('admin.settings.title'), content, counts, notice, error });
}

// ---------- Кабінет викладача ----------

function studentsList(students, lang) {
  const T = (key, vars) => t(lang, key, vars);
  return `
    <div class="student-list">
      ${students.map((s) => `
        <div class="panel student-row">
          <div class="student-main">
            <b>${h(s.name)}</b>
            <span class="muted small">${[s.phone, s.email].filter(Boolean).map(h).join(' · ')}</span>
          </div>
          <div class="student-stat"><span class="muted small">${T('teacher.lessonsLeft')}</span><b>${Math.max(s.lessons_left, 0)}</b></div>
          <div class="student-actions">
            ${s.phone ? `<a class="btn btn-small btn-ghost" href="tel:${h(s.phone.replace(/[^+\d]/g, ''))}">${icon.phone} ${h(s.phone)}</a>` : ''}
            <a class="btn btn-small btn-ghost" href="/progress/s/${s.id}">Прогрес</a>
            ${s.lessons_left > 0 ? `<form method="post" action="/teacher/students/${s.id}/held"><button class="btn btn-small btn-dark">${T('teacher.markHeld')}</button></form>` : ''}
          </div>
        </div>`).join('')}
    </div>`;
}

// Сторінка «Вільний час» викладача.
function schedulePage(ctx, { teacher, hasSchedule, freeSlots, student, canBook = 0, canByFormat = {}, maxPick = 0, unpaidCount = 0, trial, trialBooked, isMine }) {
  const { lang, user } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const { single, monthly } = config.products;
  const next = encodeURIComponent(`/schedule/${teacher.id}`);
  let note = '';
  if (!user) {
    note = `
      <div class="booking-note">
        <p><b>${T('trial.noteTitle', { min: config.trialMinutes })}</b></p>
        <p class="small">${T('trial.about', { min: config.trialMinutes })}</p>
        <p>${T('schedule.loginFirst')}</p>
        <div class="hero-actions"><a class="btn btn-dark btn-small" href="/register?next=${next}">${T('trial.register')}</a><a class="btn btn-ghost btn-small" href="/login?next=${next}">${T('auth.toLogin')}</a></div>
      </div>`;
  } else if (student) {
    note = `${bookingNote(lang, { canBook, maxPick, trial, trialBooked, unpaidCount })}${isMine ? '' : `<p class="small">${h(T('schedule.willChoose', { name: teacher.name }))}</p>`}`;
    if (!maxPick && !unpaidCount) note += `
        <div class="hero-actions">
          <a class="btn btn-ghost btn-small" href="/pay/single">${h(productName('single', lang))} · ${money(single.price, lang)}</a>
          <a class="btn btn-dark btn-small" href="/pay/monthly">${h(productName('monthly', lang))} · ${money(monthly.price, lang)}</a>
        </div>`;
  }
  const bookable = student && maxPick > 0;
  const body = `
<section class="dash">
  <div class="container container-narrow">
    <a class="back-link" href="${user && !user.is_teacher && !user.is_admin ? '/dashboard' : '/#teachers'}">${icon.back} ${T(user ? 'account.back' : 'thanks.home')}</a>
    <div class="panel teacher-card">
      ${teacher.photo ? `<img class="avatar avatar-photo" src="${h(teacher.photo)}" alt="${h(teacher.name)}">` : `<div class="avatar">${h(teacher.name[0])}</div>`}
      <div>
        <span class="panel-label">${T('schedule.eyebrow')}</span>
        <h1 class="teacher-card-name">${h(teacher.name)}</h1>
        ${teacher.role ? `<span class="teacher-role">${h(teacher.role)}</span>` : ''}
        ${teacher.about ? `<span class="muted small">${h(teacher.about)}</span>` : ''}
      </div>
    </div>
    <div class="panel booking">
      <h2 class="panel-title">${student && trial ? `🎁 ${T('trial.scheduleTitle')}` : T('schedule.title')}</h2>
      <p class="muted small">${T('book.lead')}</p>
      ${note}
      ${!hasSchedule ? `<p class="booking-note">${T('schedule.empty')}</p>` : `
        ${!hasFree(freeSlots) ? `<p class="booking-note">${T('book.noFree')}</p>` : ''}
        ${freeSlots.length ? slotGrid(freeSlots, lang, { bookable, teacherId: teacher.id, trial: student && trial, max: maxPick, formats: canByFormat, anyFormat: maxPick > canBook }) : ''}`}
    </div>
  </div>
</section>`;
  return layout(ctx, { title: `${T('schedule.title')} — ${teacher.name}`, body, bodyClass: 'page-app', events: ['booked_trial', 'booked_trial_more'].includes(ctx.msg) ? [{ name: 'Lead' }] : ctx.msg === 'registered' ? [{ name: 'CompleteRegistration' }] : [] });
}

function bookingsTable(list, lang, { showTeacher }) {
  const T = (key) => t(lang, key);
  return `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${T('admin.col.when')}</th><th>${T('admin.col.student')}</th><th>${T('admin.col.phone')}</th>${showTeacher ? `<th>${T('admin.col.teacher')}</th>` : ''}<th></th></tr></thead>
        <tbody>
          ${list.map((b) => `
          <tr>
            <td class="nowrap"><b>${h(capital(dayLabel(b.date, lang)))}</b> · ${h(b.time)}${b.kind === 'trial' ? `<br><span class="tag tag-accent">${t(lang, 'trial.badge', { min: config.trialMinutes })}</span>` : b.format && b.format !== 'individual' ? `<br>${formatBadge(b, lang)}` : ''}${b.unpaid ? `<br>${unpaidTag(lang)}` : ''}</td>
            <td>${h(b.student_name)}<br><span class="muted small">${h(b.student_email)}</span></td>
            <td class="nowrap">${tel(b.student_phone)}${b.contact ? `<br><span class="small">${h(b.contact)}</span>` : ''}</td>
            ${showTeacher ? `<td>${h(b.teacher_name)}</td>` : ''}
            <td class="actions"><form method="post" action="/bookings/${b.id}/cancel" data-confirm="${h(T('book.confirmCancel'))}" data-confirm-danger><button class="btn btn-small btn-ghost">${T('book.cancel')}</button></form></td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function scheduleEditor(availability, hours, lang) {
  const T = (key) => t(lang, key);
  return `
    <form method="post" action="/teacher/schedule" class="schedule">
      ${[1, 2, 3, 4, 5, 6, 7].map((day) => `
        <div class="schedule-day">
          <span class="schedule-name">${h(capital(weekdayName(day, lang)))}</span>
          <div class="slot-times">
            ${hours.map((time) => `<label class="slot slot-check"><input type="checkbox" name="d${day}" value="${time}"${(availability[day] || []).includes(time) ? ' checked' : ''}><span>${time}</span></label>`).join('')}
          </div>
        </div>`).join('')}
      <div class="settings-actions"><button class="btn btn-dark" type="submit">${T('teacher.saveSchedule')}</button></div>
    </form>`;
}

// Окремий блок «Пробні уроки» — щоб нових учнів було видно одразу.
function trialsBlock(upcoming, lang, { showTeacher }) {
  const trials = upcoming.filter((b) => b.kind === 'trial');
  return `
    <h2 class="dash-title">🎁 ${t(lang, 'trial.listTitle', { n: trials.length })}</h2>
    ${trials.length ? bookingsTable(trials, lang, { showTeacher }) : `<p class="muted">${t(lang, 'trial.listEmpty')}</p>`}`;
}

function teacherHome(ctx, { students, upcoming = [], availability = {}, hours = [], unmarked = [], today = '' }) {
  const { lang } = ctx;
  const T = (key, vars) => t(lang, key, vars);
  const body = `
<section class="dash">
  <div class="container">
    <div class="dash-head">
      <div>
        <p class="eyebrow">${T('teacher.eyebrow')}</p>
        <h1>${T('teacher.title')}</h1>
      </div>
      <form method="post" action="/logout"><button class="btn btn-ghost btn-small" type="submit">${T('dash.logout')}</button></form>
    </div>

    ${unmarkedBlock(unmarked, lang, { showTeacher: false, cashLabel: T('log.cashTeacher') })}
    <details class="panel log-panel" id="log"${['teacher.lessonError', 'teacher.lessonTaken'].includes(ctx.msg) ? ' open' : ''}>
      <summary><b>📝 ${T('log.teacherTitle')}</b></summary>
      <p class="admin-hint">${T('log.teacherHint')}</p>
      <form method="post" action="/teacher/lessons" class="log-form">
        ${studentPicker(students, lang)}
        <div class="log-new">
          <label class="field"><span>${T('report.date')}</span><input type="date" name="date" value="${h(today)}" required></label>
          <label class="field"><span>${T('log.time')}</span><input type="time" name="time" step="1800" value="10:00" required></label>
        </div>
        <div class="log-new">
          <label class="field"><span>${T('report.kind')}</span><select name="format">${fmtOptions(lang)}</select></label>
          <label class="field"><span>${T('log.kindLabel')}</span><select name="kind"><option value="lesson">${T('log.kindLesson')}</option><option value="trial">${T('report.trial')}</option></select></label>
        </div>
        <label class="field"><span>${T('log.cashTeacher')}</span><input type="number" name="paid" min="0" step="1" placeholder="0"></label>
        <label class="field"><span>${T('report.note')}</span><input name="note" maxlength="200"></label>
        <button class="btn btn-dark">${T('log.saveBtn')}</button>
      </form>
    </details>

    ${trialsBlock(upcoming, lang, { showTeacher: false })}
    <h2 class="dash-title">${T('teacher.upcoming')}</h2>
    ${upcoming.some((b) => b.kind !== 'trial') ? bookingsTable(upcoming.filter((b) => b.kind !== 'trial'), lang, { showTeacher: false }) : `<p class="muted">${T('teacher.noUpcoming')}</p>`}

    <h2 class="dash-title">${T('teacher.students')}</h2>
    <p class="admin-hint">${T('teacher.hint')}</p>
    ${students.length ? studentsList(students, lang) : `<div class="panel"><p class="muted">${T('teacher.none')}</p></div>`}

    <h2 class="dash-title" id="schedule">${T('teacher.schedule')}</h2>
    <p class="admin-hint">${T('teacher.scheduleHint')}</p>
    ${scheduleEditor(availability, hours, lang)}
  </div>
</section>`;
  return layout(ctx, { title: T('teacher.title'), body, bodyClass: 'page-app', noindex: true });
}


// ---------- Облік занять: спільні блоки ----------

const fmtOptions = (lang, selected = 'individual') => config.FORMATS.map((f) => `<option value="${f}"${f === selected ? ' selected' : ''}>${h(formatLabel(f, lang))}</option>`).join('');

// Минулі записи без позначки: «Проведено» (з можливою оплатою напряму) або «Не відбулося».
function unmarkedBlock(list, lang, { showTeacher, cashLabel }) {
  const T = (key, vars) => t(lang, key, vars);
  return `
    <h2 class="dash-title" id="unmarked">✅ ${T('log.unmarkedTitle', { n: list.length })}</h2>
    <p class="admin-hint">${T('log.unmarkedHint')}</p>
    ${list.length ? `
    <div class="table-wrap">
      <table class="table">
        <thead><tr><th>${T('admin.col.when')}</th><th>${T('admin.col.student')}</th>${showTeacher ? `<th>${T('admin.col.teacher')}</th>` : ''}<th></th></tr></thead>
        <tbody>
          ${list.map((b) => `
          <tr>
            <td class="nowrap"><b>${h(capital(dayLabel(b.date, lang)))}</b> · ${h(b.time)}${b.kind === 'trial' ? `<br><span class="tag tag-accent">${t(lang, 'trial.badge', { min: config.trialMinutes })}</span>` : b.format && b.format !== 'individual' ? `<br>${formatBadge(b, lang)}` : ''}</td>
            <td>${h(b.student_name)}<br><span class="muted small">${tel(b.student_phone)}</span></td>
            ${showTeacher ? `<td>${h(b.teacher_name)}</td>` : ''}
            <td class="actions">
              <form method="post" action="/bookings/${b.id}/held" class="mark-form">
                ${b.kind === 'trial' ? '' : `<input type="number" name="paid" min="0" step="1" placeholder="${h(cashLabel)}" aria-label="${h(cashLabel)}">`}
                <button class="btn btn-small btn-dark">${T('log.held')}</button>
              </form>
              <form method="post" action="/bookings/${b.id}/missed" data-confirm="${h(T('log.missedConfirm'))}"><button class="btn btn-small btn-ghost">${T('log.missed')}</button></form>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>` : `<p class="muted">${T('log.unmarkedNone')}</p>`}`;
}

// Вибір учня: зі списку або новий (ім'я + телефон) — для тих, хто домовився напряму.
function studentPicker(students, lang) {
  const T = (key) => t(lang, key);
  return `
    <label class="field"><span>${T('log.student')}</span>
      <select name="student_id">
        <option value="">${h(T('log.newStudent'))}</option>
        ${students.map((u) => `<option value="${u.id}">${h(u.name)}${u.phone ? ` · ${h(u.phone)}` : ''}</option>`).join('')}
      </select>
    </label>
    <div class="log-new">
      <label class="field"><span>${T('log.newName')}</span><input name="new_name" maxlength="80"></label>
      <label class="field"><span>${T('log.newPhone')}</span><input name="new_phone" type="tel" maxlength="30" placeholder="+380"></label>
    </div>`;
}

function adminSchedule(ctx, { upcoming, teachers, counts, unmarked = [], students = [], today = '' }) {
  const { lang } = ctx;
  const T = (key) => t(lang, key);
  const content = `
    <p class="admin-hint">${T('admin.schedule.hint')}</p>
    <details class="panel log-panel" id="add"${['admin.lessonError', 'admin.lessonTaken'].includes(ctx.msg) ? ' open' : ''}>
      <summary><b>➕ ${T('log.addTitle')}</b></summary>
      <p class="admin-hint">${T('log.addHint')}</p>
      <form method="post" action="/admin/lessons" class="log-form">
        ${studentPicker(students, lang)}
        <label class="field"><span>${T('admin.col.teacher')}</span><select name="teacher_id" required>${teachers.map((tch) => `<option value="${tch.id}">${h(tch.name)}</option>`).join('')}</select></label>
        <div class="log-new">
          <label class="field"><span>${T('report.date')}</span><input type="date" name="date" value="${h(today)}" required></label>
          <label class="field"><span>${T('log.time')}</span><input type="time" name="time" step="1800" value="10:00" required></label>
        </div>
        <div class="log-new">
          <label class="field"><span>${T('report.kind')}</span><select name="format">${fmtOptions(lang)}</select></label>
          <label class="field"><span>${T('log.kindLabel')}</span><select name="kind"><option value="lesson">${T('log.kindLesson')}</option><option value="trial">${T('report.trial')}</option></select></label>
        </div>
        <fieldset class="field log-pay"><span>${T('log.payment')}</span>
          <label><input type="radio" name="payment" value="balance" checked> ${T('log.payBalance')}</label>
          <label><input type="radio" name="payment" value="direct"> ${T('log.payDirect')} <input type="number" name="paid" min="0" step="1" placeholder="₴"></label>
        </fieldset>
        <label class="field"><span>${T('report.note')}</span><input name="note" maxlength="200"></label>
        <button class="btn btn-dark">${T('log.addBtn')}</button>
      </form>
    </details>
    ${unmarkedBlock(unmarked, lang, { showTeacher: true, cashLabel: T('log.cashAdmin') })}
    ${trialsBlock(upcoming, lang, { showTeacher: true })}
    <h2 class="dash-title">${T('teacher.upcoming')}</h2>
    ${upcoming.some((b) => b.kind !== 'trial') ? bookingsTable(upcoming.filter((b) => b.kind !== 'trial'), lang, { showTeacher: true }) : `<p class="muted">${T('admin.none')}</p>`}
    <h2 class="dash-title">${T('admin.schedule.teachers')}</h2>
    ${teachers.length ? `
    <div class="table-wrap">
      <table class="table">
        <tbody>
          ${teachers.map((tch) => {
            const days = Object.keys(tch.availability).map(Number).sort((a, b) => a - b);
            return `
          <tr>
            <td><b>${h(tch.name)}</b><br><span class="muted small">${h(tch.email)}</span></td>
            <td>${days.length ? days.map((d) => `<b>${h(weekdayName(d, lang, 'short'))}</b> ${h(tch.availability[d].join(', '))}`).join('<br>') : `<span class="muted">${T('admin.schedule.empty')}</span>`}</td>
          </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : `<p class="muted">${T('admin.none')}</p>`}`;
  return adminLayout(ctx, 'schedule', { title: T('admin.schedule.title'), content, counts });
}

module.exports = {
  layout, adminLayout, h, icon, money, day, dateTime, dayLabel, contactLinks, analytics, MESSAGE_TYPES, ADMIN_SECTIONS, levelLabel,
  adminSubscriptions,
  orderName, formatParty, formatBadge,
  home, thanks, authPage, teacherReviews, advent, adventLive, forgot, dashboard, checkout, account, legalPage, notFound, adminOnly,
  adminOverview, adminRequests, adminOrders, adminStudents, adminTeachers, adminReviews, adminSettings,
  teacherHome, adminSchedule, schedulePage, payContact, verifyPhone, trialContact,
  LEVEL_CODES, productName,
};
