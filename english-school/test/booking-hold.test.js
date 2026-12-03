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
  assert.ok(site.telegram.messages.some((m) => m.includes('пробний урок') && m.includes('(не оплачено)') && m.includes('Очікують оплати: 3')));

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

test('заявка на оплату заброньованих занять', async () => {
  const page = (await student.request('/pay/single?qty=3')).text;
  assert.match(plain(page), /Разове заняття × 3/);
  assert.match(plain(page), /До сплати 1\s?050 ₴/);
  site.telegram.messages.length = 0;
  const order = plain((await checkout(student, 'single', { contact_method: 'telegram', contact_value: '@andriy', qty: '3' })).text);
  assert.match(order, /3 заняття/);
  assert.match(order, /До сплати 1\s?050 ₴/);
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes('Разове заняття × 3') && m.includes('бронь без оплати')));
  const id = order.match(/№ (\d+)/)[1];
  await admin.request(`/admin/orders/${id}/confirm`, { method: 'POST' });
  const dash = plain((await student.request('/dashboard')).text);
  assert.doesNotMatch(dash, /очікує оплати/, 'після оплати бронь стає оплаченими заняттями');
  assert.doesNotMatch(dash, /Заброньовано без оплати/);
});
