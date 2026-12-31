// Запис на безкоштовний пробний урок без реєстрації:
// викладач (або «допоможіть підібрати») → дата й час → ім'я, телефон, вік, згода → підтвердження.

const crypto = require('node:crypto');

module.exports = function registerTrial(app, d) {
  const { db, config, slots, notify, pages, ctx, field, rateLimit, notFound, startSession, t, track } = d;
  const L = pages.L;
  // Спроби (зокрема з помилками) і успішні записи з одного IP рахуємо окремо.
  const limitTrial = rateLimit('trial', Number(process.env.TRIAL_RATE_TRIES) || 30, 60 * 60 * 1000);
  const limitTrialOk = rateLimit('trial-ok', Number(process.env.TRIAL_RATE_OK) || 5, 6 * 60 * 60 * 1000);
  const limitClaim = rateLimit('claim', 10, 60 * 60 * 1000);

  // Підпис часу показу форми: занадто швидке надсилання (бот) або стара форма відхиляються.
  const secret = () => {
    let s = db.settings.all().formSecret;
    if (!s) { s = crypto.randomBytes(24).toString('hex'); db.settings.save({ formSecret: s }); }
    return s;
  };
  const sign = (ts) => crypto.createHmac('sha256', secret()).update(String(ts)).digest('hex').slice(0, 24);
  const makeStamp = () => { const ts = Date.now(); return `${ts}.${sign(ts)}`; };
  const MIN_FILL_MS = Number(process.env.TRIAL_MIN_FILL_MS ?? 2500);
  function stampOk(stamp) {
    const [ts, sig] = String(stamp || '').split('.');
    if (!/^\d{12,14}$/.test(ts || '') || sig !== sign(ts)) return false;
    const age = Date.now() - Number(ts);
    return age >= MIN_FILL_MS && age < 24 * 60 * 60 * 1000;
  }

  const normPhone = (v) => {
    const raw = String(v || '').replace(/[^\d+]/g, '');
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 15) return null;
    if (digits.length === 9) return `+380${digits}`;
    if (digits.length === 10 && digits.startsWith('0')) return `+38${digits}`;
    return `+${digits}`;
  };

  // Активні викладачі з графіком і вільним часом для пробного (30 хв), з потрібного предмета.
  function openTeachers(subject = 'english') {
    return db.teachers.forChoice()
      .filter((x) => !x.hidden && db.subjects.teaches(x.id, subject))
      .map((x) => ({ ...x, days: slots.free(x.id, 30) }))
      .filter((x) => Object.keys(db.schedule.get(x.id)).length > 0);
  }
  // Час, коли вільний хоч хтось із викладачів (для «допоможіть підібрати»).
  function anyDays(list) {
    const map = new Map();
    for (const x of list) for (const dd of x.days) {
      if (!map.has(dd.date)) map.set(dd.date, new Set());
      dd.times.forEach((tm) => map.get(dd.date).add(tm));
    }
    return [...map.keys()].sort().map((date) => ({ date, times: [...map.get(date)].sort() }));
  }

  function renderWizard(req, res, { values = {}, error = null, status = 200 } = {}) {
    const subjects = db.subjects.visible();
    const subject = subjects.some((s) => s.slug === values.subject || s.slug === req.query.subject) ? (values.subject || req.query.subject) : 'english';
    const teachers = openTeachers(subject).filter((x) => x.days.length || String(x.id) === String(req.query.teacher || values.teacher));
    const picked = { teacher: values.teacher || (teachers.some((x) => String(x.id) === String(req.query.teacher)) ? String(req.query.teacher) : null), slot: values.slot || (typeof req.query.slot === 'string' ? req.query.slot : undefined) };
    res.status(status).send(pages.trialWizard(ctx(req), {
      teachers, any: anyDays(teachers), picked, values: { ...values, subject }, error, stamp: makeStamp(), subjects,
    }));
  }

  // Запис без реєстрації вимкнено: на пробний записуються лише з кабінету (щоб потім не було проблем із входом і оплатою).
  // Увімкнути назад можна змінною TRIAL_GUEST=on.
  const guestOn = () => process.env.TRIAL_GUEST === 'on';
  const toRegister = (req) => {
    const q = typeof req.query.teacher === 'string' && /^\d+$/.test(req.query.teacher) ? `?teacher=${req.query.teacher}` : '';
    return `/register?next=${encodeURIComponent(`/trial${q}`)}`;
  };

  app.get('/trial', (req, res) => {
    const u = req.user;
    if (u && (u.is_admin || u.is_teacher)) return res.redirect(u.is_admin ? '/admin' : '/teacher');
    // Учень з кабінетом записується, як і раніше, у кабінеті (там видно його записи й оплати).
    if (u) {
      const open = db.teachers.forChoice().filter((a) => !a.hidden && Object.keys(db.schedule.get(a.id)).length > 0);
      const mine = open.find((a) => a.id === u.teacher_id);
      const wanted = open.find((a) => String(a.id) === String(req.query.teacher));
      const only = wanted || mine || (open.length === 1 ? open[0] : null);
      const msg = req.query.msg === 'registered' ? '?msg=registered' : '';
      return res.redirect(only ? `/schedule/${only.id}${msg}` : `/dashboard${msg}#trial-book`);
    }
    if (!guestOn()) return res.redirect(toRegister(req));
    renderWizard(req, res);
  });

  app.post('/trial/book', (req, res) => {
    if (!guestOn()) return res.redirect(toRegister(req));
    const lang = req.lang;
    const values = {
      name: field(req.body.name, 80), phone: field(req.body.phone, 20), messenger: pages.MESSENGER_OPTIONS.includes(req.body.messenger) ? req.body.messenger : 'telegram',
      age: field(req.body.age, 3), goal: pages.GOALS.includes(req.body.goal) ? req.body.goal : '', agree: req.body.agree === '1',
      teacher: field(req.body.teacher, 12), slot: field(req.body.slot, 40), subject: field(req.body.subject, 20) || 'english',
    };
    const fail = (error, status = 400) => renderWizard(req, res, { values, error, status });
    // Приховане поле заповнюють лише боти — відповідаємо «успіхом», нічого не створюючи.
    if (field(req.body.website)) return res.redirect('/thanks');
    if (!stampOk(req.body.stamp)) return fail(L(lang, 'Форма застаріла або надіслана надто швидко. Перевірте дані й натисніть ще раз.', 'The form expired or was sent too quickly. Please check and submit again.'));
    if (limitTrial(req)) return fail(L(lang, 'Забагато спроб. Спробуйте пізніше або напишіть нам.', 'Too many attempts. Please try later or message us.'), 429);
    const phone = normPhone(values.phone);
    const age = Math.round(Number(values.age));
    if (values.name.length < 2) return fail(L(lang, 'Вкажіть ім’я.', 'Please enter your name.'));
    if (!phone) return fail(L(lang, 'Перевірте номер телефону — наприклад, +380 67 000 00 00.', 'Please check the phone number, e.g. +380 67 000 00 00.'));
    if (!(age >= 3 && age <= 99)) return fail(L(lang, 'Вкажіть вік учня (від 3 до 99).', 'Please enter the student’s age (3–99).'));
    if (!values.agree) return fail(L(lang, 'Потрібна згода на обробку даних, щоб ми могли з вами зв’язатися.', 'We need your consent to contact you.'));
    const subject = db.subjects.visible().some((s) => s.slug === values.subject) ? values.subject : 'english';

    // Учень з таким номером уже є.
    const existing = db.users.byPhone(phone);
    if (existing) {
      const upcomingTrial = db.bookings.upcoming({ from: slots.now(), studentId: existing.id }).find((b) => b.kind === 'trial');
      if (upcomingTrial) return fail(L(lang, 'За цим номером уже є запис на пробний урок. Ми зв’яжемося з вами; щоб перенести — напишіть нам.', 'There is already a trial booking for this number. We’ll contact you; to reschedule, message us.'), 409);
      if (db.bookings.hadLessons(existing.id)) return fail(L(lang, 'За цим номером уже проходили пробний урок. Увійдіть у кабінет, щоб записатися на заняття, або напишіть нам.', 'This number has already had a trial lesson. Log in to book lessons or message us.'), 409);
    }

    // Обраний час: викладач (або «будь-хто») | дата | час. Без вільного часу — заявка на дзвінок менеджера.
    let teacherId = null; let date = null; let time = null; const pickAny = values.teacher === 'any' || values.slot.startsWith('any|');
    const callback = req.body.callback === '1';
    if (!callback) {
      const [owner, dd, tm] = values.slot.split('|');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dd || '') || !slots.isStart(tm)) return fail(L(lang, 'Оберіть дату й час уроку.', 'Please choose the date and time.'));
      const open = openTeachers(subject);
      const candidates = owner === 'any' ? open : open.filter((x) => String(x.id) === owner);
      const free = candidates.find((x) => slots.isFree(x.id, dd, tm, 30));
      if (!free) return fail(L(lang, 'На жаль, цей час щойно зайняли. Оберіть інший.', 'Sorry, this time was just taken. Please pick another one.'), 409);
      teacherId = free.id; date = dd; time = tm;
    }

    if (limitTrialOk(req)) return fail(L(lang, 'З цього пристрою вже зроблено кілька записів. Напишіть нам — допоможемо.', 'Several bookings were already made from this device. Message us and we’ll help.'), 429);
    const utm = req.utm || {};
    const contact = `${t('uk', `messenger.${values.messenger}`)}: ${phone}`;
    const userId = existing ? existing.id : db.users.lead({
      name: values.name, phone, age, contactMethod: values.messenger, contactValue: phone, source: req.source || null, utm: JSON.stringify(utm),
    });
    if (existing && !existing.student_age) db.db.prepare('UPDATE users SET student_age = ? WHERE id = ?').run(age, existing.id);
    let bookingId = null;
    if (!callback) {
      bookingId = db.bookings.create({ teacherId, studentId: userId, date, time, kind: 'trial', contact, subject });
      if (!bookingId) return fail(L(lang, 'На жаль, цей час щойно зайняли. Оберіть інший.', 'Sorry, this time was just taken. Please pick another one.'), 409);
      if (!db.users.byId(userId).teacher_id) db.users.assignTeacher(userId, teacherId);
    }
    const leadId = db.requests.create({
      name: values.name, contact, phone, messenger: values.messenger, age, goal: values.goal || null, subject,
      message: callback ? 'Немає вільного часу — передзвонити й підібрати час' : null,
      source: req.source || null, status: callback ? 'new' : 'trial_booked', teacher_id: teacherId, booking_id: bookingId, user_id: userId,
      utm_source: utm.source, utm_medium: utm.medium, utm_campaign: utm.campaign, utm_content: utm.content, utm_term: utm.term, landing: utm.landing,
      pick_teacher: pickAny ? 1 : 0,
    });
    const teacher = teacherId ? db.users.byId(teacherId) : null;
    const esc = notify.esc;
    notify.send([
      callback ? '📞 <b>Нова заявка на пробний урок</b> — вільного часу не було, підберіть час' : `🎁 <b>Новий запис на пробний урок</b> (без реєстрації, ${config.trialMinutes} хв)`,
      date ? `${date.split('-').reverse().join('.')} о ${time} · ${esc(teacher.name)}${pickAny ? ' (клієнт просив допомогти підібрати викладача)' : ''}` : null,
      `Ім'я: ${esc(values.name)} · вік учня: ${age}`,
      `Телефон: ${esc(phone)} · ${esc(t('uk', `messenger.${values.messenger}`))}`,
      values.goal ? `Мета: ${esc(pages.goalLabel(values.goal, 'uk'))}` : null,
      subject !== 'english' ? `Предмет: ${esc(subject)}` : null,
      req.source ? `Джерело: ${esc(req.source)}` : null,
      config.siteUrl ? `Заявки: ${config.siteUrl}/admin/requests` : null,
    ]);
    track.lead(req, { leadId, phone, name: values.name });
    const user = db.users.byId(userId);
    const token = user.claim_token || db.users.ensureClaim(userId);
    res.redirect(`/trial/done/${token}?lead=${leadId}`);
  });

  function doneData(token) {
    const user = db.users.byClaim(token);
    if (!user) return null;
    const booking = db.bookings.upcoming({ from: slots.now(), studentId: user.id }).find((b) => b.kind === 'trial') || null;
    return { user, booking, teacher: booking ? db.users.byId(booking.teacher_id) : null };
  }

  app.get('/trial/done/:token', (req, res) => {
    const data = doneData(req.params.token);
    if (!data) return notFound(req, res);
    const lead = req.query.lead ? db.requests.byId(Number(req.query.lead)) : null;
    const own = lead && lead.user_id === data.user.id ? lead : null;
    // Подія Lead — один раз, лише після успішного створення заявки (повторне відкриття сторінки її не дублює).
    const events = own && db.requests.markTracked(own.id) ? [{ name: 'Lead', id: `lead-${own.id}` }] : [];
    res.send(pages.trialDone(ctx(req), { lead: own, booking: data.booking, teacher: data.teacher, token: req.params.token, canClaim: db.users.isPlaceholder(data.user), events }));
  });

  // Файл календаря (.ics) для пробного уроку.
  app.get('/trial/ics/:token', (req, res) => {
    const data = doneData(req.params.token);
    if (!data || !data.booking) return notFound(req, res);
    const b = data.booking;
    // Київ: UTC+2 взимку, UTC+3 влітку — рахуємо через Intl.
    const local = new Date(`${b.date}T${b.time}:00Z`);
    const offset = (() => {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Kyiv', timeZoneName: 'shortOffset' }).formatToParts(local);
      const m = /GMT([+-]\d+)/.exec(parts.find((p) => p.type === 'timeZoneName').value);
      return m ? Number(m[1]) : 2;
    })();
    const start = new Date(local.getTime() - offset * 3600 * 1000);
    const end = new Date(start.getTime() + config.trialMinutes * 60 * 1000);
    const fmt = (x) => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Inkwell Academy//Trial//UK', 'BEGIN:VEVENT', `UID:trial-${b.id}@inkwell`, `DTSTAMP:${fmt(new Date())}`,
      `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`, `SUMMARY:${config.schoolName} — пробний урок англійської`, `DESCRIPTION:Викладач: ${data.teacher ? data.teacher.name : ''}. Посилання на урок надішле менеджер.`,
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    res.type('text/calendar').set('Content-Disposition', 'attachment; filename="inkwell-trial.ics"').send(ics);
  });

  // Створення кабінету після запису: пошта й пароль до акаунта, який уже містить запис.
  app.post('/trial/claim/:token', (req, res) => {
    const data = doneData(req.params.token);
    if (!data || !db.users.isPlaceholder(data.user)) return notFound(req, res);
    const lang = req.lang;
    const email = field(req.body.email, 120).toLowerCase();
    const password = String(req.body.password || '');
    const again = (error) => res.status(400).send(pages.trialDone(ctx(req), { booking: data.booking, teacher: data.teacher, token: req.params.token, canClaim: true, error, values: { email } }));
    if (limitClaim(req)) return again(L(lang, 'Забагато спроб. Спробуйте пізніше.', 'Too many attempts. Try later.'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return again(L(lang, 'Перевірте email.', 'Please check the email.'));
    if (password.length < 8) return again(L(lang, 'Пароль — щонайменше 8 символів.', 'Password must be at least 8 characters.'));
    if (db.users.byEmail(email)) return again(L(lang, 'Цей email уже зареєстровано. Увійдіть у свій кабінет.', 'This email is already registered. Please log in.'));
    db.users.claim(data.user.id, { email, password });
    startSession(res, data.user.id);
    res.redirect('/dashboard?msg=registered');
  });

  // Те саме, але за посиланням від менеджера (з адмінки): окрема сторінка без блоку «Ви записані».
  function claimUser(token) {
    const user = db.users.byClaim(token);
    return user && db.users.isPlaceholder(user) && !user.is_admin && !user.is_teacher ? user : null;
  }
  app.get('/claim/:token', (req, res) => {
    const user = claimUser(req.params.token);
    if (!user) return notFound(req, res);
    res.send(pages.claimPage(ctx(req), { user, token: req.params.token }));
  });
  app.post('/claim/:token', (req, res) => {
    const user = claimUser(req.params.token);
    if (!user) return notFound(req, res);
    const lang = req.lang;
    const email = field(req.body.email, 120).toLowerCase();
    const password = String(req.body.password || '');
    const again = (error) => res.status(400).send(pages.claimPage(ctx(req), { user, token: req.params.token, error, values: { email } }));
    if (limitClaim(req)) return again(L(lang, 'Забагато спроб. Спробуйте пізніше.', 'Too many attempts. Try later.'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return again(L(lang, 'Перевірте email.', 'Please check the email.'));
    if (password.length < 8) return again(L(lang, 'Пароль — щонайменше 8 символів.', 'Password must be at least 8 characters.'));
    if (db.users.byEmail(email)) return again(L(lang, 'Цей email уже зареєстровано. Увійдіть у свій кабінет або вкажіть іншу пошту.', 'This email is already registered. Log in or use another email.'));
    db.users.claim(user.id, { email, password });
    startSession(res, user.id);
    res.redirect('/dashboard?msg=registered');
  });
};
