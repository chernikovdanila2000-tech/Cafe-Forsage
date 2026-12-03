// Новий учень: до 4 записів одразу — перший безкоштовний пробний, решта — бронь із заявкою на оплату.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain, checkout } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });
let admin;
let teacher;
let student;
const ids = {};

const slotsOf = (html) => [...html.matchAll(/name="slot" value="([\d-]+\|\d\d:\d\d)"/g)].map((m) => m[1]);

async function register(b, name, email) {
  await b.request('/register', { method: 'POST', form: { name, email, phone: '+380501234567', password: 'secret123', agree: '1' } });
}

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  teacher = makeBrowser(site.base);
  student = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await register(teacher, 'Олена', 'teacher@test.ua');
  await register(student, 'Андрій', 'student@test.ua');
  const page = (await admin.request('/admin/students')).text;
  for (const [key, email] of [['teacher', 'teacher@test.ua'], ['student', 'student@test.ua']]) {
    ids[key] = Number(page.match(new RegExp(`${email.replace('.', '\\.')}[\\s\\S]*?/admin/users/(\\d+)/(?:teacher|role)`))[1]);
  }
  await admin.request(`/admin/users/${ids.teacher}/role`, { method: 'POST', form: { teacher: '1' } });
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
  const form = new URLSearchParams();
  for (let d = 1; d <= 7; d++) for (let h = 8; h <= 20; h++) form.append(`d${d}`, `${String(h).padStart(2, '0')}:00`);
  await teacher.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  await student.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
});

after(() => site.stop());

test('4 години одразу: перша — пробний, решта — бронь без оплати', async () => {
  const dash = (await student.request('/dashboard')).text;
  assert.match(dash, /data-multi="4"/);
  const free = slotsOf(dash);
  const pick = [free.at(-40), free.at(-10), free.at(-30), free.at(-20)];
  const five = new URLSearchParams([...pick, free.at(-5)].map((v) => ['slot', v]));
  const tooMany = await student.request('/book', { method: 'POST', body: five.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.match(tooMany.location, /booking_too_many/);

  const form = new URLSearchParams(pick.map((v) => ['slot', v]));
  const ask = await student.request('/book', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.match(plain(ask.text), /Ще заброньовано: 3/);
  assert.equal((ask.text.match(/name="slot"/g) || []).length, 4);
  form.append('contact_method', 'telegram');
  form.append('contact_value', '@andriy');
  site.telegram.messages.length = 0;
  const r = await student.request('/book', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.match(r.location, /booked_trial_more/);
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes('пробний урок') && m.includes('(не оплачено)') && /Заявка на оплату № \d+: Разове заняття × 3, 1050 ₴/.test(m)), 'заявка на оплату приходить одразу, учню нічого надсилати не треба');

  const after = (await student.request('/dashboard')).text;
  // Пробним стає найраніший обраний час, навіть якщо його відмітили не першим.
  const rows = plain(after).match(/Мої заняття(.*?)Заброньовано/)[1];
  assert.match(rows, /^\s*\S+ \d+ \S+ · \d\d:00 Пробний · 30 хв/);
  assert.equal((plain(after).match(/очікує оплати/g) || []).length, 3);
  assert.match(plain(after), /Заброньовано без оплати: 3/);
  assert.match(plain(after), /У вас уже 4 записи/);
  assert.equal(slotsOf(after).length, 0, 'більше 4 записів без оплати не можна');
  assert.match(plain((await teacher.request('/teacher')).text), /очікує оплати/, 'викладач бачить, що заняття ще не оплачене');
});

test('заявка на оплату оновлюється при скасуванні й закривається оплатою', async () => {
  const orders = plain((await admin.request('/admin/orders')).text);
  assert.match(orders, /Разове заняття × 3/);
  // Учень скасовує одну бронь — заявка зменшується до двох занять.
  const dash = (await student.request('/dashboard')).text;
  const cancelId = [...dash.matchAll(/\/bookings\/(\d+)\/cancel/g)].map((m) => m[1]).at(-1);
  site.telegram.messages.length = 0;
  await student.request(`/bookings/${cancelId}/cancel`, { method: 'POST' });
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes('Запис скасовано') && /Заявка на оплату № \d+: Разове заняття × 2, 700 ₴/.test(m)));
  const pending = (await admin.request('/admin/orders')).text;
  assert.match(plain(pending), /Разове заняття × 2/);
  assert.doesNotMatch(plain(pending), /Разове заняття × 3/);
  // Адмін підтверджує оплату — бронь стає оплаченими заняттями.
  const id = pending.match(/\/admin\/orders\/(\d+)\/confirm/)[1];
  await admin.request(`/admin/orders/${id}/confirm`, { method: 'POST' });
  const after = plain((await student.request('/dashboard')).text);
  assert.doesNotMatch(after, /очікує оплати/);
  assert.doesNotMatch(after, /Заброньовано без оплати/);
  assert.match(after, /Можна забронювати ще 1 год/);
});
