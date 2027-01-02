// Облік занять: адміністратор додає заняття вручну, викладач позначає й записує проведені.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });
let admin;
let teacher;
const ids = {};

const kyivToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());
function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Проведені заняття учня з бази: [{ kind, note, amount (оплата напряму), received_by }].
function held(name) {
  const db = new DatabaseSync(path.join(site.dir, 'school.db'));
  const rows = db.prepare(`SELECT a.kind, a.note, a.teacher_id, o.amount, o.received_by FROM attendance a JOIN users u ON u.id = a.user_id
    LEFT JOIN orders o ON o.id = a.order_id WHERE u.name = ? ORDER BY a.id`).all(name);
  db.close();
  return rows;
}
const post = (b, url, form) => b.request(url, { method: 'POST', body: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  teacher = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
  await teacher.request('/register', { method: 'POST', form: { name: 'Олена', email: 'teacher@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  const page = (await admin.request('/admin/students')).text;
  ids.teacher = Number(page.match(/teacher@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/(?:teacher|role)/)[1]);
  await admin.request(`/admin/users/${ids.teacher}/role`, { method: 'POST', form: { teacher: '1' } });
});

after(() => site.stop());

test('адмін додає майбутнє заняття новому учню, який записався напряму (оплата напряму)', async () => {
  const date = addDays(kyivToday(), 2);
  const r = await post(admin, '/admin/lessons', { student_id: '', new_name: 'Ігор Напряму', new_phone: '+380671112233', teacher_id: String(ids.teacher), date, time: '15:00', format: 'individual', kind: 'lesson', payment: 'direct', paid: '500' });
  assert.match(r.location, /admin\.lessonAdded/);
  const schedule = plain((await admin.request('/admin/schedule')).text);
  assert.match(schedule, /Ігор Напряму/);
  assert.doesNotMatch(schedule.match(/Майбутні заняття(.*)/s)?.[1] || schedule, /очікує оплати/, 'оплачене напряму — без заявки на оплату');
  const t = plain((await teacher.request('/teacher')).text);
  assert.match(t, /Ігор Напряму/, 'викладач бачить учня й заняття');
  // Той самий телефон — той самий учень, а не дубль.
  await post(admin, '/admin/lessons', { student_id: '', new_name: 'Ігор', new_phone: '067 111 22 33', teacher_id: String(ids.teacher), date: addDays(kyivToday(), 3), time: '15:00', format: 'individual', kind: 'lesson', payment: 'balance' });
  const students = plain((await admin.request('/admin/students')).text);
  assert.equal((students.match(/Ігор Напряму/g) || []).length, 1);
  // Зайнятий час — відмова.
  const busy = await post(admin, '/admin/lessons', { student_id: '', new_name: 'Інша', new_phone: '+380679998877', teacher_id: String(ids.teacher), date, time: '15:00', format: 'individual', kind: 'lesson', payment: 'balance' });
  assert.match(busy.location, /admin\.lessonTaken/);
});

test('минуле заняття з розкладу: викладач позначає «Проведено» з оплатою йому напряму', async () => {
  // Запис, час якого вже минув (як після реального уроку).
  const db = new DatabaseSync(path.join(site.dir, 'school.db'));
  const student = db.prepare("SELECT id FROM users WHERE name = 'Ігор Напряму'").get().id;
  const yesterday = addDays(kyivToday(), -1);
  const id = Number(db.prepare("INSERT INTO bookings (teacher_id, student_id, date, time, kind, format) VALUES (?, ?, ?, '10:00', 'lesson', 'individual')").run(ids.teacher, student, yesterday).lastInsertRowid);
  db.close();
  const page = (await teacher.request('/teacher')).text;
  assert.match(plain(page), /Минулі заняття без позначки: 1/);
  assert.match(page, new RegExp(`/bookings/${id}/held`));
  const r = await post(teacher, `/bookings/${id}/held`, { paid: '400' });
  assert.match(r.location, /teacher\.marked/);
  assert.match(plain((await teacher.request('/teacher')).text), /Минулі заняття без позначки: 0/);
  // Другий раз позначити не можна.
  await post(teacher, `/bookings/${id}/held`, { paid: '400' });
  const rows = held('Ігор Напряму');
  assert.equal(rows.length, 1, 'записано один раз');
  assert.equal(rows[0].amount, 400);
  assert.equal(rows[0].received_by, ids.teacher, 'гроші отримав викладач');
});

test('викладач записує заняття, якого не було в розкладі', async () => {
  const today = kyivToday();
  const r = await post(teacher, '/teacher/lessons', { student_id: '', new_name: 'Марко', new_phone: '+380931234567', date: addDays(today, -1), time: '10:00', format: 'individual', kind: 'lesson', paid: '600', note: 'домовились у вайбері' });
  assert.match(r.location, /teacher\.lessonSaved/);
  await new Promise((res) => setTimeout(res, 150));
  assert.ok(site.telegram.messages.some((m) => m.includes('Викладач записав проведене заняття') && m.includes('600')));

  const rows = held('Марко');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].note, 'домовились у вайбері');
  assert.equal(rows[0].amount, 600);
  assert.equal(rows[0].teacher_id, ids.teacher);
  const page = plain((await teacher.request('/teacher')).text);
  assert.doesNotMatch(page, /Мій звіт/, 'звіту в кабінеті викладача немає');
  assert.equal((await admin.request('/admin/report')).status, 404, 'звіту в адмінці немає');
  assert.doesNotMatch((await admin.request('/admin')).text, /href="\/admin\/report"/);
});

test('викладач записує нового учня на майбутню дату — заняття з’являється в розкладі', async () => {
  const date = addDays(kyivToday(), 1);
  const body = { student_id: '', new_name: 'В’ячеслав', new_phone: '+380930912345', date, time: '10:00', format: 'individual', kind: 'lesson', paid: '350', note: 'номер батька — Олексій' };
  const r = await post(teacher, '/teacher/lessons', body);
  assert.match(r.location, /teacher\.lessonBooked/);
  const d = new DatabaseSync(path.join(site.dir, 'school.db'));
  const b = d.prepare("SELECT b.* FROM bookings b JOIN users u ON u.id = b.student_id WHERE u.name = 'В’ячеслав'").all();
  const o = d.prepare("SELECT o.* FROM orders o JOIN users u ON u.id = o.user_id WHERE u.name = 'В’ячеслав'").all();
  d.close();
  assert.equal(b.length, 1);
  assert.equal(b[0].date, date);
  assert.equal(b[0].time, '10:00');
  assert.equal(b[0].teacher_id, ids.teacher);
  assert.equal(o.length, 1);
  assert.equal(o[0].amount, 350);
  assert.equal(o[0].received_by, ids.teacher);
  assert.match(plain((await teacher.request('/teacher')).text), /В’ячеслав/);
  // Той самий час удруге — зайнято.
  const again = await post(teacher, '/teacher/lessons', { ...body, new_name: 'Інший', new_phone: '+380930000111' });
  assert.match(again.location, /teacher\.lessonTaken/);
});

test('адмін записує вже проведене заняття (минула дата) — воно одразу записане як проведене', async () => {
  const yesterday = addDays(kyivToday(), -1);
  const r = await post(admin, '/admin/lessons', { student_id: '', new_name: 'Оля', new_phone: '+380501112299', teacher_id: String(ids.teacher), date: yesterday, time: '12:00', format: 'pair', kind: 'lesson', payment: 'direct', paid: '450' });
  assert.match(r.location, /admin\.lessonHeld/);
  const rows = held('Оля');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 450);
  assert.equal(rows[0].received_by, null, 'оплату отримала школа');
});
