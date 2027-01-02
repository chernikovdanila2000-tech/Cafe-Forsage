// Inkwell Progress: маршрути. Доступ перевіряється на кожному запиті (progress.access).

const progress = require('../progress');
const P = require('../progress-pages');

module.exports = function progressRoutes(app, { db, ctx, field, notFound, requireUser, rateLimit }) {
  const limitInvite = rateLimit('progress-invite', 20, 60 * 60 * 1000);
  const num = (v) => { const n = Number(String(v || '').replace(',', '.')); return Number.isFinite(n) && n >= 0 && n <= 10000 ? n : null; };
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

  // Учень і доступ до нього (або 404 — не розкриваємо, що такий учень існує).
  function load(req, res) {
    const student = db.users.byId(Number(req.params.id));
    const access = progress.access(req.user, student);
    if (!access) { notFound(req, res); return null; }
    return { student, access };
  }

  function render(req, res, { student, access }, extra = {}) {
    const months = progress.months(student.id).slice(0, 6);
    const teacher = student.teacher_id ? db.users.byId(student.teacher_id) : null;
    res.send(P.studentProgress(ctx(req), {
      student, access,
      profile: progress.profile(student.id),
      entries: progress.entries(student.id),
      attendance: progress.attendance(student.id),
      months, monthStats: months.map((m) => progress.month(student.id, m)),
      parents: access.share || access.role === 'admin' ? progress.parents(student.id) : [],
      children: access.role === 'parent' ? progress.children(req.user.id) : [],
      teacherName: teacher ? teacher.name : '',
      today: db.kyivDate(),
      ...extra,
    }));
  }

  app.get('/progress', (req, res) => res.send(P.progressLanding(ctx(req))));

  // «Мій прогрес»: свій кабінет; для батьків без власних занять — кабінет дитини.
  app.get('/progress/me', requireUser, (req, res) => {
    const u = req.user;
    if (u.is_admin) return res.redirect('/admin/students');
    if (u.is_teacher) return res.redirect('/teacher');
    const children = progress.children(u.id);
    const own = progress.attendance(u.id).length || progress.entries(u.id).length || db.orders.forUser(u.id).length || u.teacher_id;
    res.redirect(`/progress/s/${!own && children.length ? children[0].id : u.id}`);
  });

  app.get('/progress/s/:id(\\d+)', requireUser, (req, res) => {
    const x = load(req, res);
    if (x) render(req, res, x);
  });

  app.post('/progress/s/:id(\\d+)/profile', requireUser, (req, res) => {
    const x = load(req, res);
    if (!x) return;
    if (!x.access.edit) return notFound(req, res);
    const level = (v) => (P.LEVELS.includes(v) ? v : '');
    progress.saveProfile(x.student.id, {
      start_level: level(req.body.start_level), current_level: level(req.body.current_level),
      goals: field(req.body.goals, 1000), plan: field(req.body.plan, 3000),
    }, req.user.id);
    res.redirect(`/progress/s/${x.student.id}?msg=admin.saved`);
  });

  app.post('/progress/s/:id(\\d+)/entries', requireUser, (req, res) => {
    const x = load(req, res);
    if (!x) return;
    if (!x.access.edit) return notFound(req, res);
    const kind = progress.KINDS.includes(req.body.kind) ? req.body.kind : null;
    const title = field(req.body.title, 200);
    const body = field(req.body.body, 3000);
    const date = isDate(req.body.date) ? req.body.date : db.kyivDate();
    let score = null;
    let max = null;
    if (kind === 'test') {
      score = num(req.body.score);
      max = num(req.body.max_score);
      if (score === null || !max || score > max) return res.redirect(`/progress/s/${x.student.id}?msg=progress.badScore#add-entry`);
    }
    if (!kind || (!title && !body)) return res.redirect(`/progress/s/${x.student.id}?msg=progress.empty#add-entry`);
    progress.add(x.student.id, { kind, date: kind === 'report' ? `${date.slice(0, 7)}-01` : date, title, body, score, max_score: max }, req.user.id);
    res.redirect(`/progress/s/${x.student.id}?msg=admin.saved#add-entry`);
  });

  // Статус домашнього: учень позначає «виконано», викладач — «перевірено».
  app.post('/progress/s/:id(\\d+)/entries/:eid(\\d+)/status', requireUser, (req, res) => {
    const x = load(req, res);
    if (!x) return;
    const e = progress.entry(Number(req.params.eid));
    if (!e || e.user_id !== x.student.id || e.kind !== 'homework') return notFound(req, res);
    const status = String(req.body.status);
    const allowed = x.access.edit ? progress.HOMEWORK : (x.access.role === 'student' ? ['done'] : []);
    if (allowed.includes(status)) progress.setHomework(e.id, status);
    res.redirect(`/progress/s/${x.student.id}`);
  });

  app.post('/progress/s/:id(\\d+)/entries/:eid(\\d+)/delete', requireUser, (req, res) => {
    const x = load(req, res);
    if (!x) return;
    const e = progress.entry(Number(req.params.eid));
    if (!x.access.edit || !e || e.user_id !== x.student.id) return notFound(req, res);
    progress.remove(e.id);
    res.redirect(`/progress/s/${x.student.id}`);
  });

  // Запрошення батьків — лише сам учень.
  app.post('/progress/s/:id(\\d+)/invite', requireUser, (req, res) => {
    if (limitInvite(req)) return res.status(429).send('Too many requests');
    const x = load(req, res);
    if (!x) return;
    if (!x.access.share) return notFound(req, res);
    const token = progress.invite(x.student.id);
    render(req, res, x, { invite: `${req.protocol}://${req.get('host')}/progress/invite/${token}` });
  });

  app.post('/progress/s/:id(\\d+)/parents/:pid(\\d+)/remove', requireUser, (req, res) => {
    const x = load(req, res);
    if (!x) return;
    if (!(x.access.share || x.access.role === 'admin')) return notFound(req, res);
    progress.removeParent(x.student.id, Number(req.params.pid));
    res.redirect(`/progress/s/${x.student.id}#parents`);
  });

  // Батьки відкривають посилання: входять або реєструються — і отримують доступ на перегляд.
  app.get('/progress/invite/:token', (req, res) => {
    const inv = progress.inviteByToken(req.params.token);
    if (!inv) return notFound(req, res);
    if (!req.user) return res.redirect(`/register?next=${encodeURIComponent(req.originalUrl)}`);
    if (req.user.is_teacher || req.user.is_admin) return res.redirect('/');
    const studentId = progress.acceptInvite(req.params.token, req.user.id);
    if (!studentId) return notFound(req, res);
    res.redirect(`/progress/s/${studentId}?msg=progress.parentAdded`);
  });
};
