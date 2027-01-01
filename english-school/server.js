// Вбудована база SQLite є лише в Node.js 22.13+. На старій версії одразу кажемо, що робити.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\n  Потрібен Node.js 22.13 або новіший, зараз встановлено ${process.version}.\n  Завантажте актуальну LTS-версію: https://nodejs.org\n`);
  process.exit(1);
}

// Приховуємо попередження «SQLite is an experimental feature» — на роботу сайту воно не впливає.
const emitWarning = process.emitWarning;
process.emitWarning = (warning, ...args) => {
  const type = typeof args[0] === 'string' ? args[0] : args[0]?.type;
  if (type === 'ExperimentalWarning' && String(warning).includes('SQLite')) return;
  return emitWarning.call(process, warning, ...args);
};

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const config = require('./config');
const db = require('./db');
const views = require('./views');
const legal = require('./legal');
const notify = require('./notify');
const slots = require('./slots');
const sms = require('./sms');
const tgbot = require('./tgbot');
const pages = require('./pages');
const track = require('./track');
const adminPages = require('./admin-pages');
const { t, LANGS, DEFAULT_LANG } = require('./i18n');

db.ensureAdmin();
db.sessions.cleanup();

// Одноразове оновлення збережених цін: заняття 400 ₴ (було 450 ₴), абонемент — 350 ₴ за заняття.
{
  const saved = db.settings.all();
  if (!saved['migration.prices-2026-11']) {
    const update = { 'migration.prices-2026-11': '1' };
    if (saved.lessonPrice === '450') update.lessonPrice = '400';
    db.settings.save(update);
  }
  // Нові ціни: заняття 350 ₴, абонемент — 8 занять за 2 550 ₴.
  if (!saved['migration.prices-350']) {
    db.settings.save({ 'migration.prices-350': '1', lessonPrice: '350', packagePrice: '2550', packageLessons: '8' });
  }
  // Підтвердження номера з'явилося пізніше: наявні акаунти вважаємо підтвердженими.
  if (!saved['migration.phone-verified']) {
    db.db.prepare('UPDATE users SET phone_verified = 1').run();
    db.settings.save({ 'migration.phone-verified': '1' });
  }
  // Картка викладачки: ім'я без прізвища (збігається з акаунтом — фото підтягується) і текст українською.
  if (!saved['migration.teacher-card-uk']) {
    db.db.prepare("UPDATE teachers SET name = 'Олександра', role = '2 роки досвіду · B2', about = 'Працюю лише з дітьми.' WHERE name = 'Олександра Ленгер'").run();
    db.settings.save({ 'migration.teacher-card-uk': '1' });
  }
  // Профілі Івана й Олександри (дані від школи, грудень 2026) — один раз; далі редагуються в адмінці.
  if (!saved['migration.teacher-profiles-2026-12']) {
    require('./teacher-profiles-2026-12')(db);
    db.settings.save({ 'migration.teacher-profiles-2026-12': '1' });
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.use('/uploads', express.static(db.UPLOADS_DIR, { maxAge: '7d', fallthrough: false }));

const COOKIE = 'sid';
const LANG_COOKIE = 'lang';
const SOURCE_COOKIE = 'src';
const DAY = 24 * 60 * 60 * 1000;

// ---------- Сесії, мова, джерело відвідувача ----------

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try { return decodeURIComponent(rest.join('=')); } catch { return null; }
    }
  }
  return null;
}

const cookieOptions = (maxAge, httpOnly = true) => ({ httpOnly, sameSite: 'lax', secure: config.secureCookies, maxAge });

function startSession(res, userId) {
  res.cookie(COOKIE, db.sessions.create(userId), cookieOptions(30 * DAY));
}

// Звідки прийшов відвідувач: utm-мітки реклами або сайт, з якого перейшли. Пишеться в заявку й акаунт.
function trackSource(req, res) {
  const utm = ['utm_source', 'utm_medium', 'utm_campaign']
    .map((k) => String(req.query[k] || '').trim().slice(0, 40))
    .filter(Boolean)
    .join(' / ');
  if (utm) {
    res.cookie(SOURCE_COOKIE, utm, cookieOptions(30 * DAY));
    return utm;
  }
  const saved = readCookie(req, SOURCE_COOKIE);
  if (saved) return saved;
  if (req.query.fbclid) {
    res.cookie(SOURCE_COOKIE, 'facebook / instagram', cookieOptions(30 * DAY));
    return 'facebook / instagram';
  }
  try {
    const ref = new URL(req.get('referer') || '');
    if (ref.host && ref.host !== req.get('host')) {
      const host = ref.host.replace(/^www\./, '').slice(0, 60);
      res.cookie(SOURCE_COOKIE, host, cookieOptions(30 * DAY));
      return host;
    }
  } catch {}
  return '';
}

// Повні UTM-мітки (source, medium, campaign, content, term) і сторінка входу — для звіту по рекламі.
const UTM_COOKIE = 'utm';
const UTM_KEYS = ['source', 'medium', 'campaign', 'content', 'term'];
function readUtm(req) {
  try { const v = JSON.parse(readCookie(req, UTM_COOKIE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function trackUtm(req, res) {
  const fresh = {};
  for (const k of UTM_KEYS) { const v = String(req.query[`utm_${k}`] || '').trim().slice(0, 80); if (v) fresh[k] = v; }
  if (!fresh.source && (req.query.fbclid || req.query.gclid)) fresh.source = req.query.gclid ? 'google' : 'facebook';
  if (fresh.source) {
    fresh.landing = req.path.slice(0, 80);
    res.cookie(UTM_COOKIE, JSON.stringify(fresh), cookieOptions(30 * DAY));
    // Ідентифікатор кліку Meta: _fbc (формат fb.1.<час>.<fbclid>) — для зіставлення конверсій після згоди.
    if (req.query.fbclid && readCookie(req, 'consent') === 'all') res.cookie('_fbc', `fb.1.${Date.now()}.${String(req.query.fbclid).slice(0, 200)}`, cookieOptions(90 * DAY, false));
    return fresh;
  }
  return readUtm(req);
}

app.use((req, res, next) => {
  req.user = db.sessions.user(readCookie(req, COOKIE));
  // Мова: ?lang=en|uk у посиланні (для пошуковиків і реклами) має перевагу й запам'ятовується; далі — cookie.
  const fromQuery = typeof req.query.lang === 'string' && LANGS.includes(req.query.lang) ? req.query.lang : null;
  if (fromQuery && req.method === 'GET' && readCookie(req, LANG_COOKIE) !== fromQuery) res.cookie(LANG_COOKIE, fromQuery, cookieOptions(365 * DAY, false));
  const lang = fromQuery || readCookie(req, LANG_COOKIE);
  req.lang = LANGS.includes(lang) ? lang : DEFAULT_LANG;
  req.source = req.method === 'GET' ? trackSource(req, res) : readCookie(req, SOURCE_COOKIE) || '';
  req.utm = req.method === 'GET' ? trackUtm(req, res) : readUtm(req);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (req.secure || req.get('x-forwarded-proto') === 'https') res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});

// Усе, що потрібно сторінці: мова, користувач, повідомлення, адреса.
function ctx(req) {
  return {
    lang: req.lang,
    user: req.user,
    msg: typeof req.query.msg === 'string' ? req.query.msg : '',
    origin: `${req.protocol}://${req.get('host')}`,
    path: req.path,
    hasTeachers: db.teachers.all().some((x) => !x.hidden),
    consent: ['all', 'necessary'].includes(readCookie(req, 'consent')) ? readCookie(req, 'consent') : '',
    hasReviews: db.reviews.published().length > 0,
  };
}

const notFound = (req, res) => res.status(404).send(views.notFound(ctx(req)));

// Пускаємо далі лише за посиланнями всередині сайту, щоб ?next= не можна було вести на чужий домен.
const safeNext = (value) => (typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : '/dashboard');

// Учень із непідтвердженим номером (коли SMS налаштовано) спершу підтверджує його.
// Підтвердження номера вмикається, коли підключено бота Telegram (безкоштовно) або SMS (TurboSMS).
// PHONE_VERIFY=off вимикає перевірку повністю (використовують старі тести).
const phoneCheckOn = () => process.env.PHONE_VERIFY !== 'off' && (Boolean(tgbot.username()) || config.sms.enabled);
const needsPhone = (user) => phoneCheckOn() && !user.is_admin && !user.is_teacher && !user.phone_verified;

function requireLogin(req, res, next) {
  if (req.user) return next();
  res.redirect(`/login?msg=login_required&next=${encodeURIComponent(req.originalUrl)}`);
}

function requireUser(req, res, next) {
  if (!req.user) return requireLogin(req, res, next);
  if (needsPhone(req.user)) return res.redirect(`/verify-phone?next=${encodeURIComponent(req.method === 'GET' ? req.originalUrl : '/dashboard')}`);
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.is_admin) return next();
  // Сторінки адмінки відкриваються лише адміністратору; іншим пояснюємо, як увійти.
  if (req.method === 'GET' && req.path === '/') return res.status(403).send(views.adminOnly(ctx(req)));
  notFound(req, res);
}

const field = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// Обмеження частоти: захист від підбору паролів і спаму з одного IP.
function rateLimit(name, max, windowMs) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [key, v] of hits) if (v.reset < now) hits.delete(key);
  }, windowMs).unref();
  return (req) => {
    const key = `${name}:${req.ip}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      return false;
    }
    entry.count += 1;
    return entry.count > max;
  };
}

const limitLogin = rateLimit('login', 10, 10 * 60 * 1000);
const limitRegister = rateLimit('register', 5, 60 * 60 * 1000);
const limitRequest = rateLimit('request', 5, 10 * 60 * 1000);
const limitSms = rateLimit('sms', 10, 60 * 60 * 1000);

// ---------- Службові адреси ----------

app.get('/health', (req, res) => {
  try {
    res.json({ ok: db.ping(), persistentStorage: !db.storageWarning });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

const siteBase = (req) => config.siteUrl || `${req.protocol}://${req.get('host')}`;

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /dashboard\nDisallow: /account\nDisallow: /pay/\nDisallow: /checkout/\nDisallow: /progress/s/\nDisallow: /progress/invite/\nDisallow: /trial/done/\nDisallow: /trial/ics/\nDisallow: /teacher\nSitemap: ${siteBase(req)}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req, res) => {
  const pagesList = ['/', '/trial', '/teachers', '/progress', '/offer', '/privacy',
    ...db.subjects.visible().filter((x) => x.slug !== 'english').map((x) => `/${x.slug}`),
    ...teacherCards().map((c) => `/teachers/${c.id}`)];
  // Кожна сторінка — українською й англійською (?lang=en), з xhtml:link hreflang.
  const alt = (p) => `<xhtml:link rel="alternate" hreflang="uk" href="${siteBase(req)}${p}"/><xhtml:link rel="alternate" hreflang="en" href="${siteBase(req)}${p}?lang=en"/>`;
  const urls = pagesList.map((p) => `<url><loc>${siteBase(req)}${p}</loc>${alt(p)}</url><url><loc>${siteBase(req)}${p}?lang=en</loc>${alt(p)}</url>`).join('');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`);
});

// Перемикач мови: запам'ятовуємо вибір у cookie й повертаємо на ту саму сторінку.
app.get('/lang/:code', (req, res) => {
  const lang = LANGS.includes(req.params.code) ? req.params.code : DEFAULT_LANG;
  res.cookie(LANG_COOKIE, lang, cookieOptions(365 * DAY, false));
  let back = '/';
  try {
    const referer = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
    if (referer.host === req.get('host')) {
      referer.searchParams.delete('msg');
      back = referer.pathname + referer.search;
    }
  } catch {}
  res.redirect(back);
});

// ---------- Публічні сторінки ----------

// Спільне для модулів у routes/.
const deps = { db, config, slots, notify, views, pages, ctx, field, rateLimit, notFound, startSession, t, track, readCookie, cookieOptions, isEmail };
require('./routes/trial')(app, deps);
require('./routes/progress')(app, { ...deps, requireUser });

// Картки викладачів на головній: до кожної — акаунт (якщо є) і чи заповнено графік, щоб показати кнопку «Вільний час».
function teacherCards(all = false) {
  const accounts = db.teachers.forChoice();
  const norm = (x) => String(x || '').trim().toLowerCase();
  const reviewCounts = db.reviews.counts();
  return db.teachers.all().filter((card) => all || !card.hidden).map((card) => {
    const account = accounts.find((a) => a.id === card.user_id) || (!card.user_id && accounts.find((a) => norm(a.name) === norm(card.name)));
    const hasSchedule = account ? Object.keys(db.schedule.get(account.id)).length > 0 : false;
    const accountId = hasSchedule ? account.id : null;
    return {
      ...card, account: account || null, hasSchedule, accountId, reviewCount: reviewCounts.get(card.id) || 0,
      subjectList: account ? db.subjects.ofTeacher(account.id).map((x) => db.subjects.get(x)).filter((x) => x && x.active) : [],
      nextSlots: accountId ? slots.free(accountId, 30).flatMap((d) => d.times.map((time) => ({ date: d.date, time }))).slice(0, 3) : [],
      certList: db.teachers.certs(card),
    };
  });
}

app.get('/', (req, res) => {
  const published = db.reviews.published();
  res.send(views.home(ctx(req), {
    teachers: teacherCards(),
    reviews: published.filter((r) => r.kind !== 'photo'),
    photos: published.filter((r) => r.kind === 'photo' && r.consent && r.image),
  }));
});

app.get('/advent', (req, res) => res.send(views.advent(ctx(req))));

// Окремих сторінок напрямів більше немає — старі посилання ведуть на головну.
app.get(['/kids', '/teens', '/adults', '/nmt'], (req, res) => res.redirect(301, '/'));

// Сторінка предмета (не англійська): /math тощо. Прихований предмет бачить лише адміністратор.
app.get('/:slug([a-z][a-z0-9-]{1,19})', (req, res, next) => {
  const s = db.subjects.get(req.params.slug);
  if (!s || s.slug === 'english') return next();
  const preview = !s.active;
  if (preview && !req.user?.is_admin) return notFound(req, res);
  const list = teacherCards().filter((c) => c.account && db.subjects.teaches(c.account.id, s.slug));
  res.send(pages.subjectPage(ctx(req), { subject: s, teachers: list, preview }));
});

// Список викладачів: усі одразу, без фільтрів.
app.get('/teachers', (req, res) => {
  // Викладач, який веде лише приховані предмети (напр. математику до активації), не показується.
  res.send(pages.teachersPage(ctx(req), { teachers: teacherCards().filter((c) => !c.account || c.subjectList.length) }));
});

// Профіль викладача. Прихований — лише для адміністратора (попередній перегляд).
app.get('/teachers/:id(\\d+)', (req, res) => {
  const card = teacherCards(true).find((c) => c.id === Number(req.params.id));
  if (!card || (card.hidden && !req.user?.is_admin)) return notFound(req, res);
  res.send(pages.teacherProfile(ctx(req), {
    card, reviews: db.reviews.ofTeacher(card.id), slots: card.accountId ? slots.free(card.accountId, 30) : [],
  }));
});

// Відгуки про конкретного викладача.
app.get('/teachers/:id/reviews', (req, res) => {
  const card = teacherCards().find((c) => c.id === Number(req.params.id));
  if (!card) return notFound(req, res);
  const pending = req.user ? db.reviews.pendingOf(req.user.id, card.id) : null;
  res.send(views.teacherReviews(ctx(req), { teacher: card, reviews: db.reviews.ofTeacher(card.id), pending }));
});

// Учень сам пише відгук; на сайті він з'явиться після перевірки адміністратором.
app.post('/teachers/:id/reviews', requireUser, (req, res) => {
  const card = db.teachers.get(Number(req.params.id));
  if (!card) return notFound(req, res);
  const back = (msg) => res.redirect(`/teachers/${card.id}/reviews?msg=${msg}#write`);
  const name = field(req.body.name, 80) || req.user.name;
  const text = field(req.body.text, 800);
  if (!text || text.length < 10) return back('review_short');
  if (db.reviews.pendingOf(req.user.id, card.id) || db.reviews.recentBy(req.user.id) >= 3) return back('review_wait');
  db.reviews.create({ name, text, teacherId: card.id, userId: req.user.id, status: 'pending' });
  const esc = (x) => String(x).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  notify.send([`📝 <b>Новий відгук про ${esc(card.name)}</b> — чекає перевірки`, `${esc(name)}: «${esc(text.slice(0, 300))}»`, 'Опублікувати: адмін-панель → Відгуки']);
  back('review_sent');
});

// Вільний час викладача: видно всім; записатися може учень з оплаченими заняттями.
app.get('/schedule/:id', (req, res) => {
  const teacher = db.teachers.forChoice().find((x) => x.id === Number(req.params.id));
  if (!teacher) return notFound(req, res);
  const user = req.user;
  const student = user && !user.is_teacher && !user.is_admin;
  const info = student ? bookingInfo(user) : null;
  res.send(views.schedulePage(ctx(req), {
    teacher,
    hasSchedule: Object.keys(db.schedule.get(teacher.id)).length > 0,
    freeSlots: cutSlots(slots.grid(teacher.id, user && user.id), info && info.bookUntil),
    student,
    ...(info ? (({ canBook, canByFormat, maxPick, unpaidCount, trial, trialBooked, bookUntil: until }) => ({ canBook, canByFormat, maxPick, unpaidCount, trial, trialBooked, bookUntil: until }))(info) : { canBook: 0, trial: false, trialBooked: null }),
    isMine: student && user.teacher_id === teacher.id,
  }));
});

app.post('/request', (req, res) => {
  // Приховане поле «website» заповнюють лише боти.
  if (field(req.body.website)) return res.redirect('/thanks');
  if (limitRequest(req)) return res.redirect('/?msg=too_many#trial');
  const level = ['A1', 'A2', 'B1', 'B2', 'C1'].includes(req.body.level) ? req.body.level : null;
  const goal = field(req.body.message, 1000);
  const request = {
    name: field(req.body.name, 80),
    contact: field(req.body.contact, 120),
    // Рівень з короткої форми на головній — одразу в тексті заявки, щоб викладач бачив його в Telegram.
    message: [level && `${t('uk', 'quick.level')}: ${level}`, goal].filter(Boolean).join('\n') || null,
    source: req.source,
  };
  if (!request.name || !request.contact) return res.redirect('/#trial');
  db.requests.create(request);
  notify.events.request(request);
  res.redirect('/thanks');
});

app.get('/thanks', (req, res) => res.send(views.thanks(ctx(req))));

app.get('/offer', (req, res) => {
  res.send(views.legalPage(ctx(req), { html: legal.offer(req.lang), title: t(req.lang, 'footer.offer') }));
});

app.get('/privacy', (req, res) => {
  res.send(views.legalPage(ctx(req), { html: legal.privacy(req.lang), title: t(req.lang, 'footer.privacy') }));
});

// ---------- Реєстрація та вхід ----------

app.get('/register', (req, res) => {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.send(views.authPage(ctx(req), { mode: 'register', next: req.query.next }));
});

app.post('/register', (req, res) => {
  const values = {
    name: field(req.body.name, 80),
    email: field(req.body.email, 120).toLowerCase(),
    phone: field(req.body.phone, 30),
    level: views.LEVEL_CODES.includes(req.body.level) ? req.body.level : 'unknown',
    agree: req.body.agree === '1',
  };
  const password = String(req.body.password || '');
  const fail = (key, status = 400) => res.status(status).send(views.authPage(ctx(req), {
    mode: 'register', error: t(req.lang, key), values, next: req.body.next,
  }));

  if (!values.name) return fail('err.name');
  if (!isEmail(values.email)) return fail('err.email');
  if (values.phone.replace(/\D/g, '').length < 9) return fail('err.phone');
  if (phoneCheckOn()) {
    const digits = sms.normalize(values.phone);
    if (!digits) return fail('err.phone');
    if (db.users.phoneTaken(digits)) return fail('err.phoneTaken');
    values.phone = `+${digits}`;
  }
  if (password.length < 8) return fail('err.password');
  if (!values.agree) return fail('err.agree');
  if (db.users.byEmail(values.email)) return fail('err.exists');
  if (limitRegister(req)) return fail('msg.too_many', 429);

  // Поки SMS не налаштовано, номер не перевіряємо — і потім такого учня не блокуємо.
  const userId = db.users.create({ ...values, password, source: req.source, phoneVerified: !phoneCheckOn() });
  notify.events.registration({ ...values, source: req.source });
  startSession(res, userId);
  const next = req.body.next ? safeNext(req.body.next) : '/dashboard?msg=registered';
  if (phoneCheckOn()) {
    if (config.sms.enabled) sendPhoneCode(db.users.byId(userId));
    return res.redirect(`/verify-phone?next=${encodeURIComponent(next)}`);
  }
  res.redirect(next);
});

// ---------- Підтвердження номера кодом з SMS ----------

const CODE_TTL = 10 * 60 * 1000; // код діє 10 хв
const RESEND_AFTER = 60 * 1000; // надіслати ще раз можна через хвилину
const MAX_SENDS = 5; // не більше 5 SMS на годину для одного акаунта
const MAX_ATTEMPTS = 5;
const hashCode = (userId, code) => crypto.createHash('sha256').update(`${userId}:${code}`).digest('hex');

// Повертає null, якщо код надіслано, або ключ помилки.
async function sendPhoneCode(user) {
  const digits = sms.normalize(user.phone);
  if (!digits) return 'err.phone';
  const now = Date.now();
  const last = db.phoneCodes.get(user.id);
  if (last && now - last.sent_at < RESEND_AFTER) return 'verify.wait';
  if (last && now - last.window_at < 60 * 60 * 1000 && last.sends >= MAX_SENDS) return 'verify.tooMany';
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  db.phoneCodes.save({ userId: user.id, phone: digits, codeHash: hashCode(user.id, code), expiresAt: now + CODE_TTL, now });
  const result = await sms.send(digits, `Inkwell Academy: ваш код ${code}. Діє 10 хвилин.`);
  return result.ok ? null : 'verify.sendFailed';
}

const verifyNext = (req) => safeNext(req.query.next || req.body?.next || '/dashboard');

// Сторінка підтвердження: кнопка Telegram (якщо бот підключено) і/або код з SMS.
function verifyPage(req, { error = null, notice = null } = {}) {
  const bot = tgbot.username();
  return views.verifyPhone(ctx(req), {
    next: verifyNext(req), error, notice,
    tgUrl: bot ? `https://t.me/${bot}?start=v_${db.tgVerify.tokenFor(req.user.id)}` : null,
    smsOn: config.sms.enabled,
  });
}

// Telegram підтвердив номер: позначаємо акаунт (номер беремо з Telegram — він справжній).
tgbot.hooks.onPhone = (userId, digits) => {
  const user = db.users.byId(userId);
  if (!user) return 'gone';
  if (user.phone_verified) return 'ok';
  if (db.users.phoneTaken(digits, userId)) return 'taken';
  db.users.markPhoneVerified(userId, `+${digits}`);
  db.tgVerify.remove(userId);
  db.phoneCodes.remove(userId);
  notify.send([`✅ <b>Номер підтверджено</b> (Telegram)`, `${user.name} · +${digits}`.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])]);
  return 'ok';
};

// Сторінка підтвердження перевіряє, чи номер уже підтверджено в Telegram, і сама переходить далі.
app.get('/verify-phone/status', requireLogin, (req, res) => res.json({ verified: !needsPhone(req.user) }));

app.get('/verify-phone', requireLogin, async (req, res) => {
  const user = req.user;
  if (!needsPhone(user)) return res.redirect(verifyNext(req));
  let error = null;
  if (config.sms.enabled && (!db.phoneCodes.get(user.id) || db.phoneCodes.get(user.id).expires_at < Date.now())) {
    const fail = limitSms(req) ? 'msg.too_many' : await sendPhoneCode(user);
    if (fail && fail !== 'verify.wait') error = t(req.lang, fail);
  }
  res.send(verifyPage(req, { error, notice: req.query.msg ? t(req.lang, `verify.${req.query.msg}`) : null }));
});

app.post('/verify-phone', requireLogin, (req, res) => {
  const user = req.user;
  const next = verifyNext(req);
  if (!needsPhone(user)) return res.redirect(next);
  const fail = (key) => res.status(400).send(verifyPage(req, { error: t(req.lang, key) }));
  const entry = db.phoneCodes.get(user.id);
  const code = String(req.body.code || '').replace(/\D/g, '');
  if (!entry || entry.expires_at < Date.now()) return fail('verify.expired');
  if (entry.attempts >= MAX_ATTEMPTS) return fail('verify.tooManyAttempts');
  if (hashCode(user.id, code) !== entry.code_hash) {
    db.phoneCodes.attempt(user.id);
    return fail('verify.wrong');
  }
  if (db.users.phoneTaken(entry.phone, user.id)) return fail('err.phoneTaken');
  db.users.markPhoneVerified(user.id, `+${entry.phone}`);
  db.phoneCodes.remove(user.id);
  notify.send([`✅ <b>Номер підтверджено</b>`, `${user.name} · +${entry.phone}`.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])]);
  res.redirect(next);
});

app.post('/verify-phone/resend', requireLogin, async (req, res) => {
  const next = encodeURIComponent(verifyNext(req));
  if (!needsPhone(req.user)) return res.redirect(verifyNext(req));
  const fail = limitSms(req) ? 'msg.too_many' : await sendPhoneCode(req.user);
  if (fail) return res.status(fail === 'verify.wait' ? 200 : 400).send(verifyPage(req, { error: t(req.lang, fail) }));
  res.redirect(`/verify-phone?msg=sent&next=${next}`);
});

// Помилилися в номері — змінюємо його й надсилаємо код на новий.
app.post('/verify-phone/change', requireLogin, async (req, res) => {
  const user = req.user;
  if (!needsPhone(user)) return res.redirect(verifyNext(req));
  const fail = (key) => res.status(400).send(verifyPage(req, { error: t(req.lang, key) }));
  const digits = sms.normalize(req.body.phone);
  if (!digits) return fail('err.phone');
  if (db.users.phoneTaken(digits, user.id)) return fail('err.phoneTaken');
  db.users.setPhone(user.id, `+${digits}`);
  db.phoneCodes.remove(user.id);
  if (config.sms.enabled) {
    const error = limitSms(req) ? 'msg.too_many' : await sendPhoneCode(db.users.byId(user.id));
    if (error) return fail(error);
  }
  res.redirect(`/verify-phone?msg=sent&next=${encodeURIComponent(verifyNext(req))}`);
});

app.get('/login', (req, res) => {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.send(views.authPage(ctx(req), { mode: 'login', next: req.query.next }));
});

app.post('/login', (req, res) => {
  const email = field(req.body.email, 120);
  const fail = (key, status) => res.status(status).send(views.authPage(ctx(req), {
    mode: 'login', error: t(req.lang, key), values: { email }, next: req.body.next,
  }));
  if (limitLogin(req)) return fail('msg.too_many', 429);
  const user = db.users.authenticate(email, String(req.body.password || ''));
  if (!user) return fail('err.login', 401);
  startSession(res, user.id);
  res.redirect(safeNext(req.body.next || (user.is_admin ? '/admin' : user.is_teacher ? '/teacher' : '/dashboard')));
});

app.post('/logout', (req, res) => {
  const token = readCookie(req, COOKIE);
  if (token) db.sessions.destroy(token);
  res.clearCookie(COOKIE);
  res.redirect(req.body.next === '/login?next=%2Fadmin' ? req.body.next : '/?msg=loggedout');
});

app.get('/forgot', (req, res) => res.send(views.forgot(ctx(req))));

// ---------- Особистий кабінет ----------

app.get('/dashboard', requireUser, (req, res) => {
  if (req.user.is_teacher && !req.query.msg) return res.redirect('/teacher');
  // Підтверджені оплати → подія Purchase (піксель + Conversions API з тим самим event_id, один раз).
  const purchases = req.user.is_admin ? [] : db.orders.untracked(req.user.id).filter((o) => db.orders.markTracked(o.id));
  purchases.forEach((o) => track.purchase(req, { orderId: o.id, phone: req.user.phone, value: o.amount }));
  res.send(views.dashboard(ctx(req), {
    purchases,
    balance: db.lessons.balance(req.user.id),
    orders: db.orders.forUser(req.user.id),
    teacher: req.user.teacher_id ? db.teachers.forChoice().find((x) => x.id === req.user.teacher_id) || db.users.byId(req.user.teacher_id) : null,
    teachers: db.teachers.forChoice().map((x) => ({ ...x, days: Object.keys(db.schedule.get(x.id)).map(Number) })),
    ...bookingInfo(req.user),
  }));
});

// Що потрібно кабінету учня для запису: його майбутні заняття, вільний час викладача й скільки ще можна записатися.
// Пробний урок (безкоштовний) — лише для учня, у якого ще не було жодних занять, записів чи оплат.
// Які майбутні записи ще не покриті оплатою: у кожному форматі — найпізніші понад оплачений залишок.
// Щойно учень оплачує, ці записи автоматично стають оплаченими.
// Заняття абонемента покриває лише записи до останнього дня абонемента; разові оплачені — будь-які.
function unpaidIds(studentId, upcoming = db.bookings.upcoming({ from: slots.now(), studentId })) {
  const { credits } = db.lessons.balance(studentId);
  const ids = new Set();
  for (const f of config.FORMATS) {
    const pool = credits.filter((c) => c.format === f && c.left > 0).map((c) => ({ until: c.until || '9999-12-31', left: c.left }))
      .sort((a, b) => a.until.localeCompare(b.until));
    for (const b of upcoming.filter((x) => x.kind !== 'trial' && (x.format || 'individual') === f)) {
      const c = pool.find((x) => x.left > 0 && b.date <= x.until);
      if (c) c.left -= 1; else ids.add(b.id);
    }
  }
  return ids;
}

// Останній день, на який учень із чинним абонементом може записатися (null — обмеження немає).
// Якщо в учня є ще й безстрокові разові заняття цього формату — дату не обмежуємо.
function bookUntil(balance, format = null) {
  const list = balance.credits.filter((c) => c.left > 0 && (!format || c.format === format));
  if (!list.length || list.some((c) => !c.until)) return null;
  return list.map((c) => c.until).sort().pop();
}
const cutSlots = (days, until) => (until ? days.filter((d) => d.date <= until) : days);

// Тримає автоматичні заявки на оплату в актуальному стані: стільки разових занять, скільки записів не покрито оплатою.
// Повертає змінені заявки — про них пишемо адміністратору в Telegram.
function syncHoldOrders(studentId) {
  const student = db.users.byId(studentId);
  if (!student) return [];
  const upcoming = db.bookings.upcoming({ from: slots.now(), studentId });
  const unpaid = unpaidIds(studentId, upcoming);
  const contact = student.contact_value ? `${t('uk', `messenger.${student.contact_method}`)}: ${student.contact_value}` : null;
  const changed = [];
  for (const f of config.FORMATS) {
    const n = upcoming.filter((b) => unpaid.has(b.id) && (b.format || 'individual') === f).length;
    const r = db.orders.syncHold(studentId, config.singleOf(f), n, contact, db.orders.lastParty(studentId, f));
    if (r.changed) changed.push({ ...r, format: f });
  }
  return changed;
}
const holdLines = (changed) => changed.map((r) => (r.order
  ? `🧾 Заявка на оплату № ${r.order.id}: ${views.orderName(r.order, 'uk')}, ${r.order.amount} ₴`
  : `🧾 Заявку на оплату (${t('uk', `format.${r.format}`)}) скасовано — неоплачених записів немає`))
  .concat(changed.some((r) => r.order) && config.siteUrl ? [`Підтвердити оплату: ${config.siteUrl}/admin/orders`] : []);

// Неоплачена бронь, яку покриває автоматична заявка на оплату (того ж формату).
function holdOf(order) {
  if (!order || !order.auto) return [];
  const upcoming = db.bookings.upcoming({ from: slots.now(), studentId: order.user_id });
  const unpaid = unpaidIds(order.user_id, upcoming);
  return upcoming.filter((b) => unpaid.has(b.id) && (b.format || 'individual') === (order.format || 'individual'));
}
// Скасовує цю бронь (заявку вже скасовано) і повертає список знятих записів.
function releaseHold(order) {
  const list = holdOf(order);
  list.forEach((b) => db.bookings.cancel(b.id));
  syncHoldOrders(order.user_id);
  return list;
}

// Позначає неоплачені записи в будь-якому списку (кабінет викладача, адмінка).
function withPayState(list) {
  const cache = new Map();
  return list.map((b) => {
    if (b.kind === 'trial') return b;
    if (!cache.has(b.student_id)) cache.set(b.student_id, unpaidIds(b.student_id));
    return { ...b, unpaid: cache.get(b.student_id).has(b.id) };
  });
}

function bookingInfo(user) {
  const list = db.bookings.upcoming({ from: slots.now(), studentId: user.id });
  const unpaid = unpaidIds(user.id, list);
  // Учень сам скасовує лише пробний і неоплачену бронь (не пізніше ніж за добу); оплачене — тільки перенести за домовленістю.
  const upcoming = list.map((b) => {
    const isUnpaid = unpaid.has(b.id);
    const free = b.kind === 'trial' || isUnpaid;
    return { ...b, unpaid: isUnpaid, paid: !free, canCancel: free && slots.canCancel(b) };
  });
  // Скільки ще можна записатися окремо для кожного формату (оплачено − проведено − уже записано).
  const { byFormat } = db.lessons.balance(user.id);
  const canByFormat = {};
  for (const f of config.FORMATS) {
    canByFormat[f] = Math.max((byFormat[f] ? byFormat[f].left : 0) - upcoming.filter((b) => b.kind !== 'trial' && (b.format || 'individual') === f).length, 0);
  }
  const canBook = Object.values(canByFormat).reduce((a, b) => a + b, 0);
  // Перший запис нового учня — безкоштовний пробний урок.
  const trial = !db.bookings.hadLessons(user.id);
  // Без оплати можна тримати до config.bookingMax записів; оплачені заняття можна бронювати всі.
  const room = Math.max(config.bookingMax - upcoming.length, 0);
  const maxPick = Math.max(canBook, room);
  const unpaidByFormat = {};
  for (const f of config.FORMATS) unpaidByFormat[f] = upcoming.filter((b) => b.unpaid && (b.format || 'individual') === f).length;
  const hasSchedule = user.teacher_id ? Object.keys(db.schedule.get(user.teacher_id)).length > 0 : false;
  // Майбутній пробний урок — щоб пояснити, що платити за нього не треба.
  // (лише поки учень нічого не купував — інакше показуємо звичайну підказку про оплату).
  const balance = db.lessons.balance(user.id);
  const trialBooked = balance.bought ? null : upcoming.find((b) => b.kind === 'trial') || null;
  // Чинний абонемент: записатися можна лише на дні до його завершення.
  const until = bookUntil(balance);
  return { upcoming, canBook, canByFormat, maxPick, unpaidByFormat, unpaidCount: unpaid.size, trial, trialBooked, hasSchedule, bookUntil: until,
    freeSlots: user.teacher_id ? cutSlots(slots.grid(user.teacher_id, user.id), until) : [] };
}

const bookingLine = (b) => `${b.date.split('-').reverse().join('.')} о ${b.time}`;

// Запис учня на вільний час свого викладача (потрібне оплачене заняття).
// Можна записатися й до іншого викладача (зі сторінки «Вільний час») — тоді він стає викладачем учня.
app.post('/book', requireUser, (req, res) => {
  const user = req.user;
  if (user.is_teacher || user.is_admin) return res.redirect('/dashboard');
  const teacherId = req.body.teacher_id ? teacherAccount(req.body.teacher_id) : user.teacher_id;
  if (!teacherId) return res.redirect('/dashboard');
  const fromSchedule = Boolean(req.body.teacher_id);
  const back = (msg) => res.redirect(fromSchedule ? `/schedule/${teacherId}?msg=${msg}` : `/dashboard?msg=${msg}#book`);
  // Можна обрати одразу кілька годин (стільки, скільки оплачених занять лишилося).
  const picked = [...new Set([].concat(req.body.slot || []).map(String))].slice(0, 20)
    .map((v) => v.split('|'))
    .filter(([date, time]) => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && slots.isStart(time));
  if (!picked.length) return back('booking_taken');
  picked.sort(([d1, t1], [d2, t2]) => `${d1} ${t1}`.localeCompare(`${d2} ${t2}`));
  const info = bookingInfo(user);
  if (!info.maxPick) return back('booking_no_lessons');
  if (picked.length > info.maxPick) return back('booking_too_many');
  // Півгодинне «віконце» підходить лише для пробного уроку (найпершого запису нового учня).
  if (picked.some(([date, time], i) => !(info.trial && i === 0) && !slots.isFree(teacherId, date, time, 60) && slots.isFree(teacherId, date, time, 30))) return back('booking_short');
  // Формат звичайних занять: обраний учнем або той, у якому є оплачені заняття, інакше — індивідуальний.
  const format = config.FORMATS.includes(req.body.format) ? req.body.format
    : config.FORMATS.find((f) => info.canByFormat[f] > 0) || 'individual';
  // Абонемент діє до певного дня: на пізніші дати записатися не можна (поки абонемент не продовжено).
  const until = bookUntil(db.lessons.balance(user.id), format);
  if (until && picked.some(([date], i) => !(info.trial && i === 0) && date > until)) return back('booking_after_sub');
  const party = db.orders.lastParty(user.id, format);
  // Найперший обраний час нового учня — безкоштовний пробний урок; спершу питаємо, де з учнем зв'язатися.
  let contact = null;
  // Скільки з обраних годин не покриті оплатою — для них одразу надсилаємо заявку на оплату.
  const unpaidNew = Math.max(picked.length - (info.trial ? 1 : 0) - (info.canByFormat[format] || 0), 0);
  // Перед кожним записом питаємо, де з учнем зв'язатися (поле вже заповнене збереженим контактом).
  {
    const method = String(req.body.contact_method || '');
    const value = field(req.body.contact_value, 100);
    if (!MESSENGERS.includes(method) || !value) {
      if (!picked.some(([date, time], i) => slots.isFree(teacherId, date, time, i === 0 ? 30 : 60))) return back('booking_taken');
      const teacherName = (db.users.byId(teacherId) || {}).name || '';
      const asked = 'contact_method' in req.body || 'contact_value' in req.body;
      return res.status(asked ? 400 : 200).send(views.trialContact(ctx(req), {
        slots: picked.map(([date, time]) => `${date}|${time}`), format, trial: info.trial, unpaidNew, teacherId: fromSchedule ? teacherId : null, teacherName, messengers: MESSENGERS,
        values: asked ? { method, value } : {}, error: asked ? t(req.lang, 'pay.contactRequired') : null,
        back: fromSchedule ? `/schedule/${teacherId}` : '/dashboard#book',
      }));
    }
    db.users.setContact(user.id, method, value);
    contact = `${t('uk', `messenger.${method}`)}: ${value}`;
  }
  const made = [];
  let trialLeft = info.trial;
  for (const [date, time] of picked) {
    const kind = trialLeft ? 'trial' : 'lesson';
    if (!slots.isFree(teacherId, date, time, slots.minutesOf(kind))) continue;
    const id = kind === 'trial'
      ? db.bookings.create({ teacherId, studentId: user.id, date, time, kind, contact })
      : db.bookings.create({ teacherId, studentId: user.id, date, time, kind, contact, format, party });
    if (!id) continue;
    trialLeft = false;
    made.push(db.bookings.byId(id));
  }
  if (!made.length) return back('booking_taken');
  if (teacherId !== user.teacher_id) db.users.assignTeacher(user.id, teacherId);
  const unpaid = unpaidIds(user.id);
  const holds = syncHoldOrders(user.id);
  const b = made[0];
  const hasTrial = made.some((x) => x.kind === 'trial');
  const owed = made.filter((x) => unpaid.has(x.id)).length;
  const title = hasTrial ? `🎁 <b>Новий запис на пробний урок</b> (безкоштовно, ${config.trialMinutes} хв)` : `📅 <b>Новий запис на заняття</b>${made.length > 1 ? ` (${made.length})` : ''}`;
  const lessonFormat = made.find((x) => x.kind !== 'trial');
  const partyLine = lessonFormat && format !== 'individual' ? `Формат: ${views.formatParty(lessonFormat, 'uk')}` : null;
  const mark = (x) => (x.kind === 'trial' ? ' (пробний)' : unpaid.has(x.id) ? ' (не оплачено)' : '');
  const lines = [title, ...made.map((x) => `${bookingLine(x)}${mark(x)} · ${x.teacher_name}`), `Учень: ${b.student_name} · ${b.student_phone || b.student_email}`, partyLine,
    contact && `Зв'язок: ${contact}`, ...holdLines(holds)];
  notify.send(lines.filter(Boolean).map((line, i) => (i ? line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : line)));
  // Є неоплачені заняття — одразу ведемо на сторінку оплати (сума, реквізити, квитанція).
  const payOrder = owed && db.orders.forUser(user.id).find((o) => o.status === 'pending' && o.auto && (o.format || 'individual') === format);
  if (payOrder) return res.redirect(`/checkout/${payOrder.id}?msg=${hasTrial ? 'booked_trial_pay' : 'booked_pay'}`);
  if (made.length < picked.length) return back('booked_partly');
  if (hasTrial) return back(made.length > 1 ? 'booked_trial_more' : 'booked_trial');
  back(owed ? 'booked_unpaid' : made.length > 1 ? 'booked_many' : 'booked');
});

// Скасування: учень — не пізніше ніж за 24 год; викладач — свої записи; адміністратор — будь-які.
app.post('/bookings/:id/cancel', requireUser, (req, res) => {
  const user = req.user;
  const b = db.bookings.byId(Number(req.params.id));
  const back = user.is_admin ? '/admin/schedule' : user.is_teacher ? '/teacher' : '/dashboard';
  if (!b || b.status !== 'booked') return res.redirect(back);
  const own = b.student_id === user.id;
  const teacherOwn = user.is_teacher && b.teacher_id === user.id;
  if (!user.is_admin && !own && !teacherOwn) return notFound(req, res);
  if (own && !user.is_admin && b.kind !== 'trial' && !unpaidIds(b.student_id).has(b.id)) return res.redirect('/dashboard?msg=booking_paid#book');
  if (own && !user.is_admin && !slots.canCancel(b)) return res.redirect('/dashboard?msg=booking_too_late#book');
  db.bookings.cancel(b.id);
  const holds = syncHoldOrders(b.student_id);
  const who = own ? 'учень' : teacherOwn ? 'викладач' : 'адміністратор';
  notify.send(['❌ <b>Запис скасовано</b>', `${bookingLine(b)} · ${b.teacher_name}`, `Учень: ${b.student_name} · ${b.student_phone || b.student_email}`, `Скасував: ${who}`, ...holdLines(holds)]
    .map((line, i) => (i ? line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : line)));
  res.redirect(`${back}?msg=${user.is_admin ? 'admin.bookingCancelled' : user.is_teacher ? 'teacher.bookingCancelled' : 'booking_cancelled'}`);
});

// Учень сам обирає викладача — після цього викладач бачить його у своєму кабінеті.
app.post('/choose-teacher', requireUser, (req, res) => {
  if (req.user.is_teacher || req.user.is_admin) return res.redirect('/dashboard');
  const teacherId = teacherAccount(req.body.teacher_id);
  if (!teacherId) return res.redirect('/dashboard');
  if (teacherId !== req.user.teacher_id) {
    db.users.assignTeacher(req.user.id, teacherId);
    const teacher = db.users.byId(teacherId);
    notify.send([
      '👩‍🏫 <b>Учень обрав викладача</b>',
      `${req.user.name} · ${req.user.phone || req.user.email} → ${teacher.name}`,
    ].map((line, i) => (i ? line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : line)));
  }
  res.redirect('/dashboard?msg=teacher_chosen');
});

// ---------- Кабінет викладача ----------

function requireTeacher(req, res, next) {
  if (req.user?.is_teacher) return next();
  notFound(req, res);
}

app.get('/teacher', requireUser, requireTeacher, (req, res) => {
  res.send(views.teacherHome(ctx(req), {
    students: db.users.studentsOf(req.user.id),
    unmarked: db.bookings.unmarked({ now: slots.now(), teacherId: req.user.id }),
    today: db.kyivDate(),
    upcoming: withPayState(db.bookings.upcoming({ from: slots.now(), teacherId: req.user.id })),
    availability: db.schedule.get(req.user.id),
    hours: slots.HOURS,
  }));
});

// Графік викладача: поля d1…d7 з позначеними годинами.
app.post('/teacher/schedule', requireUser, requireTeacher, (req, res) => {
  const result = {};
  for (let day = 1; day <= 7; day++) {
    const raw = req.body[`d${day}`];
    const times = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((x) => slots.HOURS.includes(x));
    if (times.length) result[day] = [...new Set(times)];
  }
  db.schedule.set(req.user.id, result);
  res.redirect('/teacher?msg=teacher.scheduleSaved#schedule');
});

app.post('/teacher/students/:id/held', requireUser, requireTeacher, (req, res) => {
  const student = db.users.byId(Number(req.params.id));
  if (student && student.teacher_id === req.user.id) db.lessons.markHeld(student.id, null, req.user.id);
  res.redirect('/teacher?msg=teacher.held');
});

// ---------- Облік проведених занять ----------

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const money = (v) => Math.max(Math.round(Number(String(v || '').replace(',', '.')) || 0), 0);

// Проведене заняття: якщо учень заплатив напряму — спершу оплата (на 1 заняття), і заняття списується саме з неї.
function logLesson({ studentId, teacherId, date, format = 'individual', kind = 'lesson', bookingId = null, paid = 0, receivedBy = null, note = null, subject = 'english' }) {
  const orderId = kind === 'lesson' && paid > 0 ? db.orders.createManual({ userId: studentId, format, amount: paid, receivedBy, note, subject }) : null;
  db.lessons.record({ studentId, teacherId, date, format, kind, bookingId, orderId, note, subject });
}

// Запис у минулому: викладач (свій) або адміністратор позначає, чи відбулося заняття.
app.post('/bookings/:id/:result(held|missed)', requireUser, (req, res) => {
  const user = req.user;
  const b = db.bookings.byId(Number(req.params.id));
  const back = user.is_admin ? '/admin/schedule#unmarked' : '/teacher#unmarked';
  if (!b || b.status !== 'booked' || !(user.is_admin || (user.is_teacher && b.teacher_id === user.id))) return res.redirect(back);
  if (`${b.date} ${b.time}` >= slots.now()) return res.redirect(back);
  if (!db.bookings.setStatus(b.id, req.params.result)) return res.redirect(back);
  if (req.params.result === 'held') {
    logLesson({ studentId: b.student_id, teacherId: b.teacher_id, date: b.date, format: b.format || 'individual', kind: b.kind, bookingId: b.id, subject: b.subject || 'english',
      paid: money(req.body.paid), receivedBy: user.is_admin ? null : user.id, note: field(req.body.note, 200) || null });
  }
  res.redirect(`${back.split('#')[0]}?msg=${user.is_admin ? 'admin' : 'teacher'}.marked#unmarked`);
});

// Учень із форми: вибраний зі списку або новий (ім'я + телефон) — для тих, хто записався напряму.
function studentFromForm(body, teacherId) {
  const id = Number(body.student_id);
  if (id) {
    const u = db.users.byId(id);
    return u && !u.is_teacher && !u.is_admin ? u.id : null;
  }
  const name = field(body.new_name, 80);
  const phone = field(body.new_phone, 30);
  if (!name || phone.replace(/\D/g, '').length < 9) return null;
  return db.users.quickStudent({ name, phone, teacherId });
}

// Заняття, внесене вручну (учень домовився напряму): майбутній час — запис у розкладі; минулий — одразу проведене.
// Повертає 'added' | 'held' | 'taken' (час у викладача вже зайнятий).
function addLesson({ teacherId, studentId, date, time, format, kind, paid, receivedBy = null, note = null, contact }) {
  if (`${date} ${time}` < slots.now()) {
    logLesson({ studentId, teacherId, date, format, kind, paid, receivedBy, note });
    return 'held';
  }
  const orderId = paid > 0 && kind === 'lesson' ? db.orders.createManual({ userId: studentId, format, amount: paid, receivedBy, note }) : null;
  const id = db.bookings.create({ teacherId, studentId, date, time, kind, format, contact, party: db.orders.lastParty(studentId, format) });
  if (!id) {
    if (orderId) db.db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    return 'taken';
  }
  if (!db.users.byId(studentId).teacher_id) db.users.assignTeacher(studentId, teacherId);
  syncHoldOrders(studentId);
  return 'added';
}

// Викладач записує учня, з яким домовився напряму: на майбутній час (з'явиться в розкладі) або вже проведене заняття.
app.post('/teacher/lessons', requireUser, requireTeacher, (req, res) => {
  const studentId = studentFromForm(req.body, req.user.id);
  const date = String(req.body.date || '');
  const time = String(req.body.time || '').slice(0, 5);
  const format = config.FORMATS.includes(req.body.format) ? req.body.format : 'individual';
  const kind = req.body.kind === 'trial' ? 'trial' : 'lesson';
  if (!studentId || !isDate(date) || !slots.isStart(time)) return res.redirect('/teacher?msg=teacher.lessonError#log');
  const student = db.users.byId(studentId);
  if (student.teacher_id && student.teacher_id !== req.user.id && !req.body.new_name) return res.redirect('/teacher?msg=teacher.lessonError#log');
  const paid = money(req.body.paid);
  const note = field(req.body.note, 200) || null;
  const result = addLesson({ teacherId: req.user.id, studentId, date, time, format, kind, paid, receivedBy: req.user.id, note, contact: 'Записано викладачем' });
  if (result === 'taken') return res.redirect('/teacher?msg=teacher.lessonTaken#log');
  notify.send([result === 'held' ? '📝 <b>Викладач записав проведене заняття</b>' : '📅 <b>Викладач записав учня на заняття</b>',
    `${notify.esc(req.user.name)} → ${notify.esc(student.name)} · ${date.split('-').reverse().join('.')} о ${time}`,
    student.phone ? `Телефон: ${notify.esc(student.phone)}` : null,
    paid ? `Учень заплатив викладачу напряму: ${paid} ₴` : null, note ? `Примітка: ${notify.esc(note)}` : null]);
  res.redirect(`/teacher?msg=${result === 'held' ? 'teacher.lessonSaved' : 'teacher.lessonBooked'}#log`);
});

app.get('/account', requireUser, (req, res) => res.send(views.account(ctx(req), {})));

app.post('/account', requireUser, (req, res) => {
  const name = field(req.body.name, 80);
  if (!name) return res.status(400).send(views.account(ctx(req), { error: t(req.lang, 'err.nameEmpty') }));
  let phone = field(req.body.phone, 30);
  // Новий номер учня (коли SMS увімкнено) треба знову підтвердити кодом.
  const student = !req.user.is_admin && !req.user.is_teacher;
  const changed = sms.normalize(phone) !== sms.normalize(req.user.phone);
  if (phoneCheckOn() && student && changed) {
    const digits = sms.normalize(phone);
    if (!digits) return res.status(400).send(views.account(ctx(req), { error: t(req.lang, 'err.phone') }));
    if (db.users.phoneTaken(digits, req.user.id)) return res.status(400).send(views.account(ctx(req), { error: t(req.lang, 'err.phoneTaken') }));
    phone = `+${digits}`;
  }
  db.users.updateProfile(req.user.id, {
    name,
    phone,
    level: views.LEVEL_CODES.includes(req.body.level) ? req.body.level : req.user.level,
  });
  if (phoneCheckOn() && student && changed) {
    db.users.setPhone(req.user.id, phone);
    db.phoneCodes.remove(req.user.id);
    return res.redirect('/verify-phone?next=%2Faccount');
  }
  res.redirect('/account?msg=profile_saved');
});

app.post('/account/password', requireUser, (req, res) => {
  const password = String(req.body.password || '');
  if (!db.users.authenticate(req.user.email, String(req.body.current || ''))) {
    return res.status(400).send(views.account(ctx(req), { error: t(req.lang, 'err.currentPassword') }));
  }
  if (password.length < 8) return res.status(400).send(views.account(ctx(req), { error: t(req.lang, 'err.newPassword') }));
  db.users.updatePassword(req.user.id, password);
  res.redirect('/account?msg=password_changed');
});

// ---------- Оплата ----------

function buildPaymentUrl(order, user) {
  const params = { payment: order.id, product: order.product, amount: order.amount, email: user.email };
  if (/\{(payment|product|amount|email)\}/.test(config.paymentUrl)) {
    return config.paymentUrl.replace(/\{(payment|product|amount|email)\}/g, (_, key) => encodeURIComponent(params[key]));
  }
  const url = new URL(config.paymentUrl);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

// «Оплатити»: /pay/single — разове заняття, /pay/pack4, /pay/monthly (8), /pay/pack12, /pay/pack16 — абонементи.
// Створює замовлення, сповіщає адміністратора й показує спосіб оплати.
// Спершу питаємо, де зручно зв'язатися (месенджер), потім створюємо замовлення.
const MESSENGERS = ['telegram', 'viber', 'whatsapp', 'instagram', 'phone'];

// Склад для парних і групових занять: у парі — «з напарником» (платить за двох) або «підберіть пару»;
// у групі — скільки вас (1 — «додайте мене в групу»). Ціна — з кожного учасника.
// Разові заняття можна оплатити одразу кількома (наприклад, усі заброньовані без оплати).
const readQty = (product, value) => (product.base === 'single' ? Math.min(Math.max(Math.round(Number(value)) || 1, 1), 20) : 1);

function readParty(product, body) {
  const names = field(body.party_names, 120) || null;
  if (product.format === 'pair') {
    const mode = body.party_mode === 'with' ? 'with' : 'find';
    return { mode, people: mode === 'with' ? 2 : 1, names: mode === 'with' ? names : null };
  }
  if (product.format === 'group') {
    const people = Math.min(Math.max(Math.round(Number(body.people)) || 1, 1), config.groupMax);
    return { mode: people > 1 ? 'with' : 'find', people, names: people > 1 ? names : null };
  }
  return { mode: null, people: 1, names: null };
}

app.get('/pay/:product', requireUser, (req, res) => {
  const product = config.product(req.params.product);
  if (!product) return notFound(req, res);
  res.send(views.payContact(ctx(req), { product, messengers: MESSENGERS, qty: readQty(product, req.query.qty) }));
});

app.post('/pay/:product', requireUser, (req, res) => {
  const product = config.product(req.params.product);
  if (!product) return notFound(req, res);
  const party = readParty(product, req.body);
  const qty = readQty(product, req.body.qty);
  const method = String(req.body.contact_method || '');
  const value = field(req.body.contact_value, 100);
  if (!MESSENGERS.includes(method) || !value) {
    return res.status(400).send(views.payContact(ctx(req), { product, messengers: MESSENGERS, values: { method, value, party }, qty, error: t(req.lang, 'pay.contactRequired') }));
  }
  db.users.setContact(req.user.id, method, value);
  const contact = `${t('uk', `messenger.${method}`)}: ${value}`;
  const existing = db.orders.forUser(req.user.id).find((o) => o.product === product.id && o.status === 'pending');
  const order = db.orders.create(req.user.id, product, contact, party, qty);
  if (!existing) {
    const upcoming = db.bookings.upcoming({ from: slots.now(), studentId: req.user.id });
    const teacher = req.user.teacher_id ? db.users.byId(req.user.teacher_id) : null;
    notify.events.order(order, req.user, views.orderName(order, 'uk'), {
      teacher: teacher && teacher.name,
      bookings: withPayState(upcoming).map((b) => `${bookingLine(b)}${b.kind === 'trial' ? ' (пробний)' : b.unpaid ? ' (бронь без оплати)' : ''}`),
    });
  }
  res.redirect(`/checkout/${order.id}`);
});

// Сторінка оплати замовлення: зовнішнє посилання на оплату або реквізити.
app.get('/checkout/:id', requireUser, (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  if (!order || order.user_id !== req.user.id) return notFound(req, res);
  if (order.status !== 'pending') return res.redirect('/dashboard');
  const product = config.product(order.product);
  if (config.paymentUrl) {
    try {
      return res.redirect(buildPaymentUrl(order, req.user));
    } catch {
      console.error('Посилання на оплату має бути повним, наприклад https://…');
    }
  }
  const mode = config.demoPayments ? 'demo' : config.paymentDetails ? 'details' : 'manual';
  res.send(views.checkout(ctx(req), { product, order, mode, night: schoolNight(), lessons: holdOf(order) }));
});

// Учень скасовує своє неоплачене замовлення.
app.post('/orders/:id/cancel', requireUser, (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  if (!order || order.user_id !== req.user.id) return notFound(req, res);
  if (order.status === 'pending') {
    // Заявка на оплату броні: учень скасовує її разом із бронню — але не пізніше ніж за добу до заняття.
    if (order.auto && holdOf(order).some((b) => !slots.canCancel(b))) return res.redirect('/dashboard?msg=booking_too_late#book');
    db.orders.cancel(order.id);
    const freed = releaseHold(order);
    notify.send([`🚫 <b>Замовлення № ${order.id} скасовано</b> учнем`, `${req.user.name} · ${order.amount} ₴`, ...freed.map((b) => `Знято бронь: ${bookingLine(b)}`)]
      .map((line, i) => (i ? line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : line)));
  }
  res.redirect('/dashboard?msg=order_cancelled');
});

// Демо-оплата — лише для перевірки сайту на своєму комп'ютері (на робочому сервері вимкнена).
app.post('/pay/demo/:orderId', requireUser, (req, res) => {
  const order = db.orders.byId(Number(req.params.orderId));
  if (!config.demoPayments || !order || order.user_id !== req.user.id) return notFound(req, res);
  if (db.orders.markPaid(order.id)) { notify.events.paid(order, req.user, views.orderName(order, 'uk')); syncHoldOrders(order.user_id); }
  res.redirect('/dashboard?msg=paid');
});

// Адреса повернення після оплати — вкажіть її в налаштуваннях платіжного сервісу.
// ---------- Квитанція про оплату ----------
// Учень платить за реквізитами й завантажує квитанцію на сторінці замовлення; адміністратор бачить її в «Замовленнях»
// і підтверджує оплату. Автоматично не підтверджуємо: квитанцію легко підробити.
const RECEIPT_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif', 'application/pdf': '.pdf' };
const receiptUpload = multer({
  storage: multer.diskStorage({
    destination: db.RECEIPTS_DIR,
    filename: (req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}${RECEIPT_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => cb(null, Boolean(RECEIPT_TYPES[file.mimetype])),
}).single('receipt');

// Ніч у школі (за Києвом): 23:00–9:00 — оплату підтвердимо зранку.
function schoolNight() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return hour >= 23 || hour < 9;
}

app.post('/checkout/:id/receipt', requireUser, (req, res) => {
  receiptUpload(req, res, (err) => {
    const order = db.orders.byId(Number(req.params.id));
    const drop = () => req.file && fs.rm(req.file.path, { force: true }, () => {});
    if (!order || order.user_id !== req.user.id) { drop(); return notFound(req, res); }
    if (order.status !== 'pending') { drop(); return res.redirect('/dashboard'); }
    if (err || !req.file) { drop(); return res.redirect(`/checkout/${order.id}?msg=receipt_bad`); }
    if (order.receipt) fs.rm(path.join(db.RECEIPTS_DIR, path.basename(order.receipt)), { force: true }, () => {});
    db.orders.setReceipt(order.id, req.file.filename);
    const esc = (x) => String(x ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    notify.send([
      `🧾 <b>Квитанція про оплату</b>${order.receipt ? ' (замінено)' : ''} — замовлення № ${order.id}`,
      `${esc(views.orderName(order, 'uk'))}, ${order.amount} ₴`,
      `${esc(req.user.name)} · ${esc(req.user.phone || req.user.email)}`,
      config.siteUrl && `Перевірити й підтвердити: ${config.siteUrl}/admin/orders`,
    ].filter(Boolean));
    res.redirect(`/checkout/${order.id}?msg=receipt_sent`);
  });
});

// Квитанцію бачить лише адміністратор.
app.get('/admin/receipts/:id', requireUser, (req, res) => {
  if (!req.user.is_admin) return notFound(req, res);
  const order = db.orders.byId(Number(req.params.id));
  if (!order || !order.receipt) return notFound(req, res);
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(db.RECEIPTS_DIR, path.basename(order.receipt)));
});

app.get('/payment/success', requireUser, (req, res) => res.redirect('/dashboard?msg=payment_pending'));

// ---------- Адмін-панель ----------

function adminCounts() {
  return {
    subscriptions: subscriptionRows().filter((r) => r.state === 'ending').length,
    requests: db.requests.all().filter((r) => r.status === 'new').length,
    orders: db.orders.all().filter((o) => o.status === 'pending').length,
    reviews: db.reviews.pendingCount(),
  };
}

function checklist() {
  return [
    { key: 'storage', ok: !db.storageWarning },
    { key: 'contacts', ok: Boolean((config.phone || config.telegram) && config.email), href: '/admin/settings' },
    { key: 'legal', ok: Boolean(config.legal.seller && config.legal.taxId && config.legal.address), href: '/admin/settings' },
    { key: 'payment', ok: Boolean(config.paymentUrl || config.paymentDetails), href: '/admin/settings' },
    { key: 'telegram', ok: Boolean(config.telegramBot.token && config.telegramBot.chatId), href: '/admin/settings' },
    { key: 'sms', ok: config.sms.enabled, href: '/admin/settings' },
    { key: 'site', ok: Boolean(config.siteUrl), href: '/admin/settings' },
    { key: 'pixel', ok: Boolean(config.metaPixelId), href: '/admin/settings' },
    { key: 'teachers', ok: db.teachers.all().length > 0, href: '/admin/teachers' },
  ];
}

const admin = express.Router();
admin.use(requireUser, requireAdmin);

admin.get('/', (req, res) => {
  const orders = db.orders.all();
  const users = db.users.all();
  const requests = db.requests.all();
  res.send(views.adminOverview(ctx(req), {
    checklist: checklist(),
    storageWarning: db.storageWarning,
    counts: adminCounts(),
    stats: {
      newRequests: requests.filter((r) => r.status === 'new').length,
      students: users.filter((u) => !u.is_admin).length,
      pending: orders.filter((o) => o.status === 'pending').length,
      revenue: orders.filter((o) => o.status === 'paid').reduce((sum, o) => sum + o.amount, 0),
    },
    requests: requests.filter((r) => r.status === 'new').slice(0, 5),
    orders: orders.filter((o) => o.status === 'pending'),
  }));
});

admin.get('/requests', (req, res) => {
  const all = db.requests.all();
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : '');
  const filter = {
    status: db.requests.STATUSES.includes(req.query.status) ? req.query.status : '',
    from: day(req.query.from), to: day(req.query.to), source: typeof req.query.source === 'string' ? req.query.source.slice(0, 80) : '',
  };
  const sources = [...new Set(all.map(adminPages.leadSource).filter(Boolean))].sort();
  const rows = all.filter((r) => (!filter.status || r.status === filter.status)
    && (!filter.from || r.created_at.slice(0, 10) >= filter.from) && (!filter.to || r.created_at.slice(0, 10) <= filter.to)
    && (!filter.source || adminPages.leadSource(r) === filter.source));
  res.send(adminPages.adminLeads(ctx(req), { rows, all, filter, sources, counts: adminCounts() }));
});

admin.post('/requests/:id(\\d+)/status', (req, res) => {
  db.requests.setStatus(Number(req.params.id), String(req.body.status));
  let back = '/admin';
  try {
    const ref = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
    if (ref.host === req.get('host') && ref.pathname === '/admin/requests') back = ref.pathname + ref.search;
  } catch { /* лишаємо /admin */ }
  res.redirect(back);
});

admin.post('/requests/:id(\\d+)/note', (req, res) => {
  db.requests.setNote(Number(req.params.id), field(req.body.note, 500));
  res.redirect('/admin/requests?msg=admin.saved');
});

admin.post('/requests/:id/delete', (req, res) => {
  db.requests.remove(Number(req.params.id));
  res.redirect('/admin/requests?msg=admin.deleted');
});

admin.post('/requests/:id/:status', (req, res) => {
  const status = req.params.status === 'done' ? 'contacted' : req.params.status;
  if (!db.requests.STATUSES.includes(status)) return notFound(req, res);
  db.requests.setStatus(Number(req.params.id), status);
  res.redirect((req.get('referer') || '').includes('/admin/requests') ? '/admin/requests' : '/admin');
});

// ---------- Предмети й ціни ----------
const renderSubjects = (req, res, error) => {
  const teachersBySubject = {};
  for (const tc of db.users.teachers()) for (const slug of db.subjects.ofTeacher(tc.id)) (teachersBySubject[slug] ||= []).push(tc);
  res.status(error ? 400 : 200).send(adminPages.adminSubjects(ctx(req), { subjects: db.subjects.all(), teachersBySubject, counts: adminCounts(), error }));
};
admin.get('/subjects', (req, res) => renderSubjects(req, res));
// Адреси, які вже зайняті сторінками сайту, — не можна взяти для предмета.
const RESERVED_PATHS = ['admin', 'teacher', 'teachers', 'trial', 'claim', 'progress', 'dashboard', 'account', 'login', 'logout', 'register', 'pay', 'checkout',
  'orders', 'book', 'bookings', 'schedule', 'offer', 'privacy', 'thanks', 'request', 'health', 'uploads', 'lang', 'kids', 'teens', 'adults', 'nmt',
  'advent', 'english', 'robots', 'sitemap', 'favicon', 'og', 'payment', 'reviews', 'password', 'verify', 'forgot', 'verify-phone'];
admin.post('/subjects-new', (req, res) => {
  const slug = String(req.body.slug || '').trim().toLowerCase();
  const nameUk = field(req.body.name_uk, 60);
  const nameEn = field(req.body.name_en, 60);
  if (!/^[a-z][a-z0-9-]{1,19}$/.test(slug) || RESERVED_PATHS.includes(slug)) return renderSubjects(req, res, 'Адреса сторінки: латинські літери, цифри й дефіс (2–20 символів), не зайнята іншою сторінкою.');
  if (db.subjects.get(slug)) return renderSubjects(req, res, 'Предмет з такою адресою вже є.');
  if (!nameUk || !nameEn) return renderSubjects(req, res, 'Вкажіть назву українською й англійською.');
  db.subjects.create({ slug, name_uk: nameUk, name_en: nameEn });
  res.redirect('/admin/subjects?msg=admin.saved');
});
admin.post('/subjects/:slug', (req, res) => {
  const s = db.subjects.get(req.params.slug);
  if (!s) return notFound(req, res);
  const intOrNull = (v, max) => {
    const x = String(v ?? '').trim();
    if (!x) return null;
    return /^\d+$/.test(x) && Number(x) <= max ? Number(x) : NaN;
  };
  const en = s.slug === 'english';
  const f = {
    name_uk: field(req.body.name_uk, 60) || s.name_uk, name_en: field(req.body.name_en, 60) || s.name_en,
    active: en ? true : req.body.active === '1',
    // Ціни англійської тут не змінюються (вони в «Налаштуваннях»).
    price_single: en ? s.price_single : intOrNull(req.body.price_single, 100000),
    pack_lessons: en ? s.pack_lessons : intOrNull(req.body.pack_lessons, 100),
    pack_price: en ? s.pack_price : intOrNull(req.body.pack_price, 1000000),
    teacher_pay: intOrNull(req.body.teacher_pay, 100000), teacher_pay_trial: intOrNull(req.body.teacher_pay_trial, 100000),
    intro_uk: field(req.body.intro_uk, 800), intro_en: field(req.body.intro_en, 800), materials: field(req.body.materials, 1500),
  };
  if (Object.values(f).some((v) => Number.isNaN(v))) return renderSubjects(req, res, `${s.name_uk}: ціни й ставки — цілі числа в гривнях.`);
  if (f.active && !en && !f.price_single) return renderSubjects(req, res, `${s.name_uk}: щоб активувати предмет, вкажіть ціну заняття.`);
  db.subjects.update(s.slug, f);
  res.redirect('/admin/subjects?msg=admin.saved');
});

// ---------- Маркетинг і фінанси ----------
const marketing = require('./marketing');
admin.get('/marketing', (req, res) => {
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : '');
  const today = db.kyivDate();
  const filter = {
    from: day(req.query.from) || `${today.slice(0, 7)}-01`,
    to: day(req.query.to) || today,
    subject: db.subjects.get(String(req.query.subject || '')) ? String(req.query.subject) : '',
    teacher: Number(req.query.teacher) || 0,
  };
  if (filter.from > filter.to) [filter.from, filter.to] = [filter.to, filter.from];
  res.send(adminPages.adminMarketing(ctx(req), {
    r: marketing.report(filter), filter, subjects: db.subjects.all(), teachers: db.users.teachers(), counts: adminCounts(),
  }));
});
admin.post('/marketing/spend', (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.date)) ? req.body.date : null;
  const amount = Math.round(Number(String(req.body.amount || '').replace(/\s/g, '').replace(',', '.')));
  const channel = field(req.body.channel, 40).toLowerCase();
  if (date && channel && amount > 0 && amount < 10000000) marketing.spend.add({ date, channel, campaign: field(req.body.campaign, 80), amount });
  res.redirect(`/admin/marketing?msg=admin.saved`);
});
admin.post('/marketing/spend/:id(\\d+)/delete', (req, res) => {
  marketing.spend.remove(Number(req.params.id));
  res.redirect('/admin/marketing?msg=admin.deleted');
});

admin.get('/orders', (req, res) => {
  res.send(views.adminOrders(ctx(req), { orders: db.orders.all(), counts: adminCounts() }));
});

admin.post('/orders/:id/confirm', (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  if (order && db.orders.markPaid(order.id)) {
    notify.events.paid(order, db.users.byId(order.user_id), views.orderName(order, 'uk'));
    syncHoldOrders(order.user_id);
  }
  res.redirect('/admin/orders?msg=admin.confirmed');
});

admin.post('/orders/:id/cancel', (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  if (order && order.status === 'pending') {
    db.orders.cancel(order.id);
    // Скасовано автоматичну заявку на оплату — знімаємо й неоплачену бронь, щоб учень міг записатися знову.
    const freed = releaseHold(order);
    if (freed.length) {
      notify.send([`🚫 <b>Заявку № ${order.id} скасовано</b> — знято бронь без оплати`, ...freed.map((b) => `${bookingLine(b)} · ${b.teacher_name}`), `Учень: ${freed[0].student_name}`]
        .map((line, i) => (i ? line.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : line)));
    }
  }
  res.redirect('/admin/orders?msg=admin.cancelled');
});

// ---------- Абонементи (лише для адміністратора) ----------

// Стан абонемента: active — діє; ending — закінчується за 3 дні або раніше; expired — завершився.
const REMIND_DAYS = 3;
function subscriptionRows() {
  const today = db.kyivDate();
  const soon = db.addDays(today, REMIND_DAYS);
  const cache = new Map();
  return db.orders.packages().map((o) => {
    if (!cache.has(o.user_id)) cache.set(o.user_id, db.lessons.credits(o.user_id, today));
    const c = cache.get(o.user_id).find((x) => x.id === o.id) || { used: 0, rest: o.lessons, left: o.lessons, burned: 0, until: o.valid_until };
    const state = c.until < today ? 'expired' : c.usedUp ? 'used' : c.until <= soon ? 'ending' : 'active';
    return { ...o, start: db.kyivDate(o.paid_at || o.created_at), until: c.until, used: c.used, left: c.left, burned: c.burned, state, total: c.bought != null ? c.bought : o.lessons, history: db.lessons.adjustments(o.id) };
  }).sort((a, b) => ({ ending: 0, active: 1, used: 2, expired: 3 }[a.state] - { ending: 0, active: 1, used: 2, expired: 3 }[b.state]) || a.until.localeCompare(b.until));
}

const grantProducts = () => config.FORMATS.flatMap((f) => config.packagesOf(f));
admin.get('/subscriptions', (req, res) => {
  res.send(views.adminSubscriptions(ctx(req), { rows: subscriptionRows(), counts: adminCounts(), products: grantProducts(), today: db.kyivDate() }));
});

// Видати абонемент на номер телефону: знаходимо учня за номером, а якщо його ще немає — створюємо (ім'я обов'язкове).
// Учень без кабінету потім отримає «Посилання для входу» на сторінці «Учні».
admin.post('/subscriptions/new', (req, res) => {
  const bad = (m) => res.redirect(`/admin/subscriptions?msg=admin.subs.${m}#grant`);
  const digits = String(req.body.phone || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return bad('grantPhone');
  const phone = digits.length === 9 ? `+380${digits}` : digits.length === 10 && digits.startsWith('0') ? `+38${digits}` : `+${digits}`;
  const p = grantProducts().find((x) => x.id === req.body.product);
  if (!p) return bad('grantBad');
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.start || '')) ? req.body.start : db.kyivDate();
  const amountRaw = String(req.body.amount ?? '').trim();
  const amount = amountRaw === '' ? p.price : Math.round(Number(amountRaw));
  if (!(amount >= 0 && amount <= 1000000)) return bad('grantBad');
  let user = db.users.byPhone(phone);
  const name = field(req.body.name, 80);
  if (!user) {
    if (name.length < 2) return bad('grantName');
    user = db.users.byId(db.users.quickStudent({ name, phone }));
  }
  const id = db.orders.grant({ userId: user.id, product: p.id, lessons: p.lessons, amount, format: p.format, start, note: field(req.body.note, 200) || null });
  syncHoldOrders(user.id);
  res.redirect(`/admin/subscriptions?msg=admin.subs.granted#sub-${id}`);
});

// Додати або зняти заняття в абонементі (напр. учень не зміг прийти з поважної причини або помилка в обліку).
admin.post('/subscriptions/:id/lessons', (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  const n = Math.trunc(Number(req.body.count));
  const delta = req.body.op === 'minus' ? -n : n;
  if (!order || !(n > 0)) return res.redirect('/admin/subscriptions?msg=admin.subs.adjustBad');
  const r = db.lessons.adjust(order.id, delta, { reason: field(req.body.reason, 200) || null, adminId: req.user.id });
  if (r.error === 'used') return res.redirect('/admin/subscriptions?msg=admin.subs.adjustUsed');
  if (r.error) return res.redirect('/admin/subscriptions?msg=admin.subs.adjustBad');
  syncHoldOrders(order.user_id);
  res.redirect(`/admin/subscriptions?msg=admin.subs.adjusted#sub-${order.id}`);
});

// Перенести залишок занять на інший акаунт учня (знаходимо за email або телефоном).
admin.post('/subscriptions/:id/transfer', (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  const who = String(req.body.to || '').trim();
  const to = who.includes('@') ? db.users.byEmail(who.toLowerCase()) : db.users.byPhone(who);
  if (!order) return res.redirect('/admin/subscriptions');
  if (!to || to.is_admin || to.is_teacher || to.id === order.user_id) return res.redirect('/admin/subscriptions?msg=admin.subs.transferNoUser');
  const r = db.lessons.transfer(order.id, to.id, req.body.count, { reason: field(req.body.reason, 200) || null, adminId: req.user.id });
  if (r.error) return res.redirect('/admin/subscriptions?msg=admin.subs.transferBad');
  syncHoldOrders(order.user_id); syncHoldOrders(to.id);
  res.redirect(`/admin/subscriptions?msg=admin.subs.transferred#sub-${r.orderId}`);
});

admin.post('/subscriptions/:id/until', (req, res) => {
  const order = db.orders.byId(Number(req.params.id));
  const until = String(req.body.until || '');
  if (order && db.isPackage(order) && order.status === 'paid' && /^\d{4}-\d{2}-\d{2}$/.test(until)) {
    db.orders.setValidUntil(order.id, until);
    syncHoldOrders(order.user_id);
  }
  res.redirect('/admin/subscriptions?msg=admin.subSaved');
});

// Нагадування за REMIND_DAYS дні до кінця абонемента: учневі в Telegram (якщо він підключав бота) і адміністратору.
function remindSubscriptions() {
  const fmt = (d) => d.split('-').reverse().join('.');
  for (const r of subscriptionRows()) {
    // Усі заняття відходжено — абонемент завершено: одне повідомлення учню й адміністратору (reminded = 2).
    if (r.state === 'used' && r.reminded !== 2) {
      db.orders.markReminded(r.id, 2);
      const name = views.orderName(r, 'uk');
      notify.sendTo(db.tgVerify.chatOf(r.user_id), [
        '✅ <b>Усі заняття абонемента відходжено</b>',
        `${notify.esc(name)} — ${r.used} з ${r.total}. Абонемент завершено.`,
        'Щоб продовжити заняття, оформіть новий абонемент.',
        config.siteUrl && `Продовжити: ${config.siteUrl}/dashboard`,
      ]);
      notify.send([
        '✅ <b>Абонемент відходжено повністю</b>',
        `${notify.esc(r.user_name)} · ${notify.esc(r.user_phone || r.user_email)}`,
        `${notify.esc(name)} · ${r.used} з ${r.total} — час запропонувати продовження`,
        config.siteUrl && `${config.siteUrl}/admin/subscriptions`,
      ]);
      continue;
    }
    if (r.state !== 'ending' || r.reminded) continue;
    db.orders.markReminded(r.id);
    const name = views.orderName(r, 'uk');
    const left = r.left > 0 ? `Залишилось занять: <b>${r.left}</b> — встигніть їх використати.` : 'Усі заняття вже використано.';
    notify.sendTo(db.tgVerify.chatOf(r.user_id), [
      `⏰ <b>Ваш абонемент закінчується ${fmt(r.until)}</b>`,
      `${notify.esc(name)}`,
      left,
      `Після ${fmt(r.until)} записатися на заняття можна лише з новим абонементом.`,
      config.siteUrl && `Продовжити: ${config.siteUrl}/dashboard`,
    ]);
    notify.send([
      `⏰ <b>Абонемент закінчується ${fmt(r.until)}</b>`,
      `${notify.esc(r.user_name)} · ${notify.esc(r.user_phone || r.user_email)}`,
      `${notify.esc(name)} · проведено ${r.used}, лишилось ${r.left}`,
      config.siteUrl && `${config.siteUrl}/admin/subscriptions`,
    ]);
  }
}

const renderStudents = (req, res, notice) => {
  res.send(views.adminStudents(ctx(req), { users: db.users.all(), teachers: db.users.teachers(), counts: adminCounts(), notice }));
};

admin.post('/users/:id/teacher', (req, res) => {
  const student = db.users.byId(Number(req.params.id));
  if (student && !student.is_teacher && !student.is_admin) db.users.assignTeacher(student.id, Number(req.body.teacher_id) || null);
  res.redirect('/admin/students?msg=admin.teacherAssigned');
});

admin.post('/users/:id/role', (req, res) => {
  const user = db.users.byId(Number(req.params.id));
  if (user && !user.is_admin) {
    const makeTeacher = req.body.teacher === '1';
    db.users.setTeacherRole(user.id, makeTeacher);
    if (makeTeacher) db.users.assignTeacher(user.id, null);
  }
  res.redirect('/admin/students?msg=admin.roleSaved');
});

admin.get('/students', (req, res) => renderStudents(req, res));

admin.get('/schedule', (req, res) => {
  res.send(views.adminSchedule(ctx(req), {
    unmarked: db.bookings.unmarked({ now: slots.now() }),
    students: db.users.students(),
    today: db.kyivDate(),
    upcoming: withPayState(db.bookings.upcoming({ from: slots.now() })),
    teachers: db.users.teachers().map((x) => ({ ...x, availability: db.schedule.get(x.id) })),
    counts: adminCounts(),
  }));
});

// Ручне заняття: учень записався напряму (телефоном, у месенджері).
// Майбутній час — звичайний запис у розкладі; минулий — одразу проведене заняття.
admin.post('/lessons', (req, res) => {
  const teacherId = Number(req.body.teacher_id);
  const teacher = db.users.byId(teacherId);
  const studentId = studentFromForm(req.body, teacher && teacher.is_teacher ? teacherId : null);
  const date = String(req.body.date || '');
  const time = String(req.body.time || '');
  const format = config.FORMATS.includes(req.body.format) ? req.body.format : 'individual';
  const kind = req.body.kind === 'trial' ? 'trial' : 'lesson';
  const paid = req.body.payment === 'direct' ? money(req.body.paid) : 0;
  const note = field(req.body.note, 200) || null;
  if (!teacher || !teacher.is_teacher || !studentId || !isDate(date) || !slots.isStart(time)) return res.redirect('/admin/schedule?msg=admin.lessonError#add');
  const result = addLesson({ teacherId, studentId, date, time, format, kind, paid, note, contact: 'Записано адміністратором' });
  if (result === 'held') return res.redirect('/admin/schedule?msg=admin.lessonHeld#add');
  if (result === 'taken') return res.redirect('/admin/schedule?msg=admin.lessonTaken#add');
  res.redirect('/admin/schedule?msg=admin.lessonAdded#add');
});

admin.post('/users/:id/held', (req, res) => {
  db.lessons.markHeld(Number(req.params.id));
  res.redirect('/admin/students?msg=admin.held');
});

// Пробний урок вручну: був / не був / автоматично.
admin.post('/users/:id/trial', (req, res) => {
  db.lessons.setTrial(Number(req.params.id), String(req.body.trial || ''));
  res.redirect(`/admin/students?msg=admin.trialSaved#u-${Number(req.params.id)}`);
});

admin.post('/users/:id/undo', (req, res) => {
  db.lessons.undoLast(Number(req.params.id));
  res.redirect('/admin/students?msg=admin.undone');
});

// Новий пароль показується адміністратору один раз і ніде не зберігається у відкритому вигляді.
admin.post('/users/:id/reset', (req, res) => {
  const user = db.users.byId(Number(req.params.id));
  if (!user || user.is_admin) return res.redirect('/admin/students');
  const password = db.users.resetPassword(user.id);
  renderStudents(req, res, t(req.lang, 'admin.newPassword', { email: user.email, password }));
});

// Учень без кабінету (записався на пробний без реєстрації або доданий вручну): одноразове посилання,
// за яким він сам задає пошту й пароль. Усі записи, оплати й заняття лишаються в цьому ж акаунті.
admin.post('/users/:id/claim-link', (req, res) => {
  const user = db.users.byId(Number(req.params.id));
  if (!user || user.is_admin || !db.users.isPlaceholder(user)) return res.redirect('/admin/students');
  const token = db.users.ensureClaim(user.id);
  const base = config.siteUrl || `${req.protocol}://${req.get('host')}`;
  renderStudents(req, res, t(req.lang, 'admin.claimLinkReady', { name: user.name, url: `${base}/claim/${token}` }));
});

// Фото викладачів: лише зображення до 3 МБ, з випадковою назвою файлу.
const PHOTO_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: db.UPLOADS_DIR,
    filename: (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}${PHOTO_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 3 * 1024 * 1024, files: 5, fields: 80 },
  fileFilter: (req, file, cb) => cb(null, Boolean(PHOTO_TYPES[file.mimetype])),
}).fields([{ name: 'photo', maxCount: 1 }, { name: 'cert_files', maxCount: 4 }]);

function withPhoto(req, res, next) {
  upload(req, res, (err) => {
    if (err) {
      for (const f of Object.values(req.files || {}).flat()) fs.rm(f.path, { force: true }, () => {});
      return res.redirect('/admin/teachers?msg=admin.photoError');
    }
    req.file = (req.files && req.files.photo && req.files.photo[0]) || undefined;
    req.certFiles = (req.files && req.files.cert_files) || [];
    next();
  });
}

function removePhoto(photo) {
  if (photo && photo.startsWith('/uploads/')) fs.rm(path.join(db.UPLOADS_DIR, path.basename(photo)), { force: true }, () => {});
}

// Акаунт, з яким пов'язана картка, має бути викладачем.
const teacherAccount = (value) => {
  const user = db.users.byId(Number(value));
  return user && user.is_teacher ? user.id : null;
};

const list = (v) => [].concat(v || []).map(String);
const teacherInput = (req, current = {}) => ({
  name: field(req.body.name, 80),
  role: field(req.body.role, 120),
  about: field(req.body.about, 600),
  photo: req.file ? `/uploads/${req.file.filename}` : current.photo,
  userId: teacherAccount(req.body.user_id),
  profile: {
    english_level: field(req.body.english_level, 40), level_proof: field(req.body.level_proof, 200), experience: field(req.body.experience, 200),
    education: field(req.body.education, 300), certificates: field(req.body.certificates, 600), specialization: field(req.body.specialization, 300),
    ages: list(req.body.ages).filter((a) => pages.AGES.includes(a)).join(','), method: field(req.body.method, 1500),
    video_url: /^https:\/\/\S+$/i.test(field(req.body.video_url, 300)) ? field(req.body.video_url, 300) : '',
    student_levels: field(req.body.student_levels, 40), bio: field(req.body.bio, 2000), audience: field(req.body.audience, 1500),
    lessons_info: field(req.body.lessons_info, 2000), photo_pos: ['top', 'center', 'bottom'].includes(req.body.photo_pos) ? req.body.photo_pos : '',
  },
  en: Object.fromEntries(db.teachers.EN_FIELDS.map((k) => [k, field(req.body[`en_${k}`], 2000)])),
});

const teacherEditData = (card) => ({
  card: card && card.id ? { ...card, certList: db.teachers.certs(card), enObj: (() => { try { return JSON.parse(card.en || '{}'); } catch { return {}; } })() } : card,
  accounts: db.users.teachers(), subjects: db.subjects.all(),
  teacherSubjects: card && card.user_id ? db.subjects.ofTeacher(card.user_id) : ['english'],
  links: card && card.id ? db.teachers.links(card.id) : {}, counts: adminCounts(),
});

admin.get('/teachers', (req, res) => {
  const cards = teacherCards(true).map((c) => ({ ...c, links: db.teachers.links(c.id) }));
  res.send(adminPages.adminTeachersList(ctx(req), { cards, counts: adminCounts() }));
});
admin.get('/teachers/new', (req, res) => res.send(adminPages.adminTeacherEdit(ctx(req), teacherEditData({}))));
admin.get('/teachers/:id(\\d+)', (req, res) => {
  const card = db.teachers.get(Number(req.params.id));
  if (!card) return notFound(req, res);
  res.send(adminPages.adminTeacherEdit(ctx(req), teacherEditData(card)));
});

// Створення / збереження профілю. Можна одразу створити акаунт викладача (тимчасовий пароль показуємо один раз).
function saveTeacher(req, res, current) {
  const input = teacherInput(req, current || {});
  const again = (error) => {
    if (req.file) removePhoto(input.photo);
    for (const f of req.certFiles || []) removePhoto(`/uploads/${f.filename}`);
    res.status(400).send(adminPages.adminTeacherEdit(ctx(req), { ...teacherEditData({ ...(current || {}), ...input.profile, name: input.name, role: input.role, about: input.about }), error }));
  };
  if (!input.name) return again('Вкажіть ім’я викладача.');
  let notice = null;
  const newEmail = field(req.body.new_email, 120).toLowerCase();
  if (newEmail) {
    if (!isEmail(newEmail)) return again('Перевірте email нового акаунта.');
    if (db.users.byEmail(newEmail)) return again('Акаунт з таким email уже є — оберіть його у списку «Акаунт викладача».');
    const password = crypto.randomBytes(6).toString('base64url');
    input.userId = db.users.create({ name: input.name, email: newEmail, password, level: 'C1', source: 'адмін' });
    db.users.setTeacherRole(input.userId, true);
    notice = `Акаунт викладача створено: ${newEmail}, тимчасовий пароль: ${password} (передайте викладачу — він змінить пароль у кабінеті).`;
  }
  let id = current && current.id;
  if (current) {
    if (req.file) removePhoto(current.photo);
    db.teachers.update(id, input);
  } else {
    id = db.teachers.create(input);
  }
  db.teachers.updateProfile(id, input.profile);
  db.teachers.setEn(id, input.en);
  // Сертифікати: прибрані — видаляємо файли, нові — додаємо в кінець (не більше 6).
  const removeList = [].concat(req.body.remove_certs || []).map(String);
  const kept = db.teachers.certs(current || {}).filter((src) => !removeList.includes(src));
  db.teachers.certs(current || {}).filter((src) => removeList.includes(src)).forEach(removePhoto);
  const added = (req.certFiles || []).map((f) => `/uploads/${f.filename}`);
  const all = [...kept, ...added];
  all.slice(6).forEach(removePhoto);
  db.teachers.setCerts(id, all.slice(0, 6));
  db.teachers.setHidden(id, req.body.hidden === '1');
  if (input.userId) {
    const chosen = list(req.body.subjects).filter((x) => db.subjects.get(x));
    db.subjects.setTeacherSubjects(input.userId, chosen.length ? chosen : ['english']);
  }
  if (notice) return res.send(adminPages.adminTeacherEdit(ctx(req), { ...teacherEditData(db.teachers.get(id)), notice }));
  res.redirect(`/admin/teachers/${id}?msg=admin.saved`);
}
admin.post('/teachers/new', withPhoto, (req, res) => saveTeacher(req, res, null));
admin.post('/teachers/:id(\\d+)', withPhoto, (req, res) => {
  const current = db.teachers.get(Number(req.params.id));
  if (!current) return notFound(req, res);
  saveTeacher(req, res, current);
});
// Старий адрес форми «Додати викладача».
admin.post('/teachers', withPhoto, (req, res) => saveTeacher(req, res, null));

admin.post('/teachers/:id(\\d+)/:action(hide|show)', (req, res) => {
  if (db.teachers.get(Number(req.params.id))) db.teachers.setHidden(Number(req.params.id), req.params.action === 'hide');
  res.redirect('/admin/teachers?msg=admin.saved');
});

// Видаляємо лише профіль без учнів, записів і занять; інакше — тільки приховати (історія зберігається).
admin.post('/teachers/:id(\\d+)/delete', (req, res) => {
  const current = db.teachers.get(Number(req.params.id));
  if (!current) return res.redirect('/admin/teachers');
  const l = db.teachers.links(current.id);
  if (l.students || l.bookings || l.lessons) {
    db.teachers.setHidden(current.id, true);
    return res.redirect('/admin/teachers?msg=admin.teacherHidden');
  }
  removePhoto(current.photo);
  db.teachers.remove(current.id);
  res.redirect('/admin/teachers?msg=admin.deleted');
});

const reviewUpload = multer({
  storage: multer.diskStorage({
    destination: db.UPLOADS_DIR,
    filename: (req, file, cb) => cb(null, `r-${crypto.randomBytes(12).toString('hex')}${PHOTO_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 20 },
  fileFilter: (req, file, cb) => cb(null, Boolean(PHOTO_TYPES[file.mimetype])),
}).single('image');

const renderReviews = (req, res, error) => res.status(error ? 400 : 200).send(adminPages.adminReviewsPage(ctx(req), { reviews: db.reviews.all(), teachers: db.teachers.all(), counts: adminCounts(), error }));
admin.get('/reviews', (req, res) => renderReviews(req, res));

admin.post('/reviews', (req, res) => {
  reviewUpload(req, res, (err) => {
    const image = req.file ? `/uploads/${req.file.filename}` : null;
    const fail = (msg) => { if (image) removePhoto(image); renderReviews(req, res, msg); };
    if (err) return fail('Зображення: JPG, PNG або WEBP до 3 МБ.');
    const kind = adminPages.REVIEW_KINDS.some(([k]) => k === req.body.kind) ? req.body.kind : 'text';
    const name = field(req.body.name, 80);
    const text = field(req.body.text, 800);
    const videoUrl = field(req.body.video_url, 300);
    const teacher = db.teachers.get(Number(req.body.teacher) || 0);
    if (!name) return fail('Вкажіть ім’я автора.');
    if (kind === 'text' && !text) return fail('Додайте текст відгуку.');
    if ((kind === 'screenshot' || kind === 'photo') && !image) return fail('Додайте зображення.');
    if (kind === 'photo' && req.body.consent !== '1') return fail('Фото з уроку можна публікувати лише з письмовою згодою учня або батьків.');
    if (kind === 'video' && !pages.videoInfo(videoUrl)) return fail('Вкажіть посилання на відео (https://…).');
    if (kind === 'story' && !(field(req.body.before, 400) || field(req.body.after, 400) || text)) return fail('Опишіть, як було і як стало.');
    db.reviews.create({
      name, text, teacherId: teacher ? teacher.id : null, kind, image: ['screenshot', 'photo'].includes(kind) ? image : null,
      videoUrl: kind === 'video' ? videoUrl : null, title: kind === 'story' ? field(req.body.title, 120) || null : null,
      before: kind === 'story' ? field(req.body.before, 400) || null : null, after: kind === 'story' ? field(req.body.after, 400) || null : null,
      consent: kind === 'photo',
    });
    if (image && !['screenshot', 'photo'].includes(kind)) removePhoto(image);
    res.redirect('/admin/reviews?msg=admin.saved');
  });
});

admin.post('/reviews/:id/publish', (req, res) => {
  db.reviews.publish(Number(req.params.id));
  res.redirect('/admin/reviews?msg=admin.saved');
});

admin.post('/reviews/:id/delete', (req, res) => {
  const r = db.reviews.get(Number(req.params.id));
  if (r && r.image) removePhoto(r.image);
  db.reviews.remove(Number(req.params.id));
  res.redirect('/admin/reviews?msg=admin.deleted');
});

// ---------- Налаштування ----------

const SETTINGS_FIELDS = Object.keys(config.EDITABLE).filter((k) => k !== 'tgChatId');

// Значення, що зараз діють (з адмінки або зі змінних Railway).
const currentSettings = () => Object.fromEntries(SETTINGS_FIELDS.filter((k) => k !== 'metaCapiToken').map((k) => [k, config.get(k)]));

const renderSettings = (req, res, { notice, error, values } = {}) => {
  res.status(error ? 400 : 200).send(views.adminSettings(ctx(req), {
    values: values || currentSettings(), counts: adminCounts(), notice, error, backups: db.backupsList(),
  }));
};

const ADS_SEND_TO = /^AW-\d{6,15}\/[\w-]{4,40}$/;
const SETTINGS_RULES = {
  email: (v) => !v || isEmail(v),
  lessonPrice: (v) => /^\d{1,6}$/.test(v) && Number(v) > 0,
  packageLessons: (v) => /^\d{1,2}$/.test(v) && Number(v) >= 2 && Number(v) <= 50,
  packagePrice: (v) => /^\d{1,7}$/.test(v) && Number(v) > 0,
  pack4Price: (v) => !v || (/^\d{1,7}$/.test(v) && Number(v) > 0),
  pack12Price: (v) => !v || (/^\d{1,7}$/.test(v) && Number(v) > 0),
  pack16Price: (v) => !v || (/^\d{1,7}$/.test(v) && Number(v) > 0),
  pairPrice: (v) => !v || (/^\d{1,6}$/.test(v) && Number(v) > 0),
  groupPrice: (v) => !v || (/^\d{1,6}$/.test(v) && Number(v) > 0),
  paymentUrl: (v) => !v || /^https:\/\/\S+$/i.test(v),
  siteUrl: (v) => !v || /^https?:\/\/[^\s/]+\.[^\s/]+$/i.test(v),
  metaPixelId: (v) => !v || /^\d{6,20}$/.test(v),
  gaId: (v) => !v || /^G-[A-Z0-9]{4,20}$/i.test(v),
  googleTagId: (v) => !v || /^(GTM|GT|AW|G)-[A-Z0-9]{4,20}$/i.test(v),
  adventPrice: (v) => !v || (/^\d{1,5}$/.test(v) && Number(v) > 0),
  adsPurchase: (v) => !v || ADS_SEND_TO.test(v),
  adsLead: (v) => !v || ADS_SEND_TO.test(v),
  tgBotToken: (v) => !v || /^\d{5,15}:[\w-]{20,}$/.test(v),
  smsToken: (v) => !v || /^\S{10,200}$/.test(v),
  metaCapiToken: (v) => !v || /^[\w-]{20,600}$/.test(v),
  metaTestCode: (v) => !v || /^[A-Z0-9]{3,20}$/i.test(v),
  smsSender: (v) => !v || /^[A-Za-z0-9 ._-]{2,11}$/.test(v),
};

admin.get('/settings', (req, res) => renderSettings(req, res));

admin.post('/settings', (req, res) => {
  const values = Object.fromEntries(SETTINGS_FIELDS.map((k) => [k, field(req.body[k], 600)]));
  values.siteUrl = values.siteUrl.replace(/\/+$/, '');
  // Секретний токен Meta не показуємо у формі: порожнє поле — залишаємо збережений.
  values.metaCapiToken = req.body.metaCapiTokenClear ? '' : (values.metaCapiToken || config.get('metaCapiToken'));
  for (const [key, valid] of Object.entries(SETTINGS_RULES)) {
    if (!valid(values[key])) {
      return renderSettings(req, res, { values, error: t(req.lang, 'admin.settings.invalid', { field: t(req.lang, `admin.settings.${key}`) }) });
    }
  }
  // Новий токен бота — новий чат: його треба підключити ще раз.
  if (values.tgBotToken !== config.get('tgBotToken')) values.tgChatId = '';
  db.settings.save(values);
  res.redirect('/admin/settings?msg=admin.saved');
});

// «Зберегти й підключити»: кнопка в блоці Telegram надсилає всю форму налаштувань.
// Зберігаємо токен з форми (якщо він новий і правильний), а потім шукаємо чат, де адміністратор натиснув Start.
admin.post('/telegram/connect', async (req, res) => {
  const posted = field(req.body.tgBotToken, 200);
  if (posted && posted !== config.get('tgBotToken')) {
    if (!SETTINGS_RULES.tgBotToken(posted)) {
      return renderSettings(req, res, { error: t(req.lang, 'admin.settings.invalid', { field: t(req.lang, 'admin.settings.tgBotToken') }) });
    }
    db.settings.save({ tgBotToken: posted, tgChatId: '' });
  }
  const { token } = config.telegramBot;
  if (!token) {
    return renderSettings(req, res, { error: t(req.lang, 'admin.settings.invalid', { field: t(req.lang, 'admin.settings.tgBotToken') }) });
  }
  try {
    const result = await notify.connect(token);
    if (!result.ok) return renderSettings(req, res, { error: t(req.lang, 'admin.settings.tgNoChat', { bot: result.bot }) });
    db.settings.save({ tgChatId: result.chatId });
    renderSettings(req, res, { notice: t(req.lang, 'admin.settings.tgOk', { bot: result.bot }) });
  } catch (err) {
    renderSettings(req, res, { error: t(req.lang, 'admin.settings.tgFail', { error: err.message }) });
  }
});

admin.post('/telegram/test', async (req, res) => {
  const sent = await notify.send([`🔔 Тестове сповіщення від ${config.schoolName}. Усе працює!`]);
  if (sent) return res.redirect('/admin/settings?msg=admin.settings.tgTestSent');
  renderSettings(req, res, { error: t(req.lang, 'admin.settings.tgFail', { error: 'chat' }) });
});

// ---------- Резервні копії бази ----------
admin.post('/backups', (req, res) => {
  try { db.backup('manual'); } catch (err) { return renderSettings(req, res, { error: `Не вдалося створити копію: ${err.message}` }); }
  res.redirect('/admin/settings?msg=admin.backupMade#backups');
});
admin.get('/backups/:name', (req, res) => {
  const name = String(req.params.name);
  if (!/^school-[\w-]+\.db$/.test(name) || !db.backupsList().some((b) => b.name === name)) return notFound(req, res);
  res.download(path.join(db.BACKUPS_DIR, name), name);
});

app.use('/admin', admin);

app.use(notFound);

app.use((err, req, res, next) => {
  if (err.status === 404 || err.statusCode === 404) return notFound(req, res);
  console.error(err);
  res.status(500).send(t(req.lang || DEFAULT_LANG, 'err.server'));
});

app.listen(config.port, '0.0.0.0', () => {
  console.log(`${config.schoolName} працює на порту ${config.port}: http://localhost:${config.port}`);
  tgbot.start(); // читаємо повідомлення бота: підтвердження номера й підключення сповіщень
  // Раз на годину перевіряємо абонементи, що скоро закінчуються.
  const remind = () => { try { remindSubscriptions(); } catch (err) { console.error('Нагадування:', err.message); } };
  const every = Number(process.env.REMIND_EVERY_MS) || 60 * 60 * 1000;
  setTimeout(remind, Math.min(5000, every)).unref();
  setInterval(remind, every).unref();
  // Щоденна резервна копія бази (зберігаються останні BACKUP_KEEP копій).
  setInterval(() => { try { db.backup('daily'); } catch (err) { console.error('Резервна копія:', err.message); } }, 24 * 60 * 60 * 1000).unref();
}).on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`\n  Порт ${config.port} уже зайнятий. Запустіть на іншому: PORT=8080 npm start\n`);
  else console.error(err);
  process.exit(1);
});
