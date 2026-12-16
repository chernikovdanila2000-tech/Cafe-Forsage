// Облік занять: адміністратор додає заняття вручну, викладач позначає й записує проведені, звіт по грошах.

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
const month = () => kyivToday().slice(0, 7);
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
  const report = plain((await admin.request(`/admin/report?month=${yesterday.slice(0, 7)}`)).text);
  assert.match(report, /Проведено занять\s*1|Усі заняття за місяць: 1/);
});

test('викладач записує заняття, якого не було в розкладі; звіт рахує виплату й гроші', async () => {
  const today = kyivToday();
  const r = await post(teacher, '/teacher/lessons', { student_id: '', new_name: 'Марко', new_phone: '+380931234567', date: today, format: 'individual', kind: 'lesson', paid: '600', note: 'домовились у вайбері' });
  assert.match(r.location, /teacher\.lessonSaved/);
  const future = await post(teacher, '/teacher/lessons', { student_id: '', new_name: 'Марко', new_phone: '+380931234567', date: addDays(today, 5), format: 'individual' });
  assert.match(future.location, /teacher\.lessonError/, 'майбутню дату записати як проведену не можна');
  await new Promise((res) => setTimeout(res, 150));
  assert.ok(site.telegram.messages.some((m) => m.includes('Викладач записав заняття') && m.includes('600')));

  await post(admin, `/admin/teachers/${ids.teacher}/rates`, { rate: '300', trial_rate: '100', month: month() });
  const report = plain((await admin.request(`/admin/report?month=${month()}`)).text);
  assert.match(report, /Марко/);
  assert.match(report, /домовились у вайбері/);
  assert.match(report, /гроші у викладача/);
  // Якщо вчорашнє заняття того ж місяця — 2 заняття (400 + 600 напряму), інакше 1 (600).
  const both = addDays(today, -1).slice(0, 7) === month();
  const pay = both ? 600 : 300;
  const received = both ? 1000 : 600;
  const fmt = (n) => n.toLocaleString('uk-UA').replace(/\s/g, '\\s?');
  assert.match(report, new RegExp(`Викладач передає школі: ${fmt(received - pay)} ₴`));
  assert.match(plain((await teacher.request('/teacher')).text), new RegExp(`Передати школі\\s*${fmt(received - pay)} ₴`));
  assert.equal((await teacher.request('/admin/report')).status >= 300, true, 'звіт в адмінці — лише для адміністратора');
});

test('адмін записує вже проведене заняття (минула дата) — воно одразу у звіті', async () => {
  const yesterday = addDays(kyivToday(), -1);
  const r = await post(admin, '/admin/lessons', { student_id: '', new_name: 'Оля', new_phone: '+380501112299', teacher_id: String(ids.teacher), date: yesterday, time: '12:00', format: 'pair', kind: 'lesson', payment: 'direct', paid: '450' });
  assert.match(r.location, /admin\.lessonHeld/);
  const report = plain((await admin.request(`/admin/report?month=${yesterday.slice(0, 7)}`)).text);
  assert.match(report, /Оля/);
  assert.match(report, /450 ₴/);
});
