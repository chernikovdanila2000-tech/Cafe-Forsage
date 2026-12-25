// Формати занять: індивідуально, у парі (270 ₴ з людини), у групі (200 ₴ з людини).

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
  const form = new URLSearchParams();
  for (let d = 1; d <= 7; d++) for (let h = 8; h <= 20; h++) form.append(`d${d}`, `${String(h).padStart(2, '0')}:00`);
  await teacher.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  await student.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
});

after(() => site.stop());

test('на головній — вкладки форматів з цінами з людини', async () => {
  const home = (await makeBrowser(site.base).request('/')).text;
  for (const f of ['individual', 'pair', 'group']) assert.match(home, new RegExp(`fmt-panel-${f}`));
  const text = plain(home);
  assert.match(text, /У парі 270 ₴ з людини/);
  assert.match(text, /У групі 200 ₴ з людини/);
});

test('пара з напарником — оплата за двох', async () => {
  const form = (await student.request('/pay/pair_monthly')).text;
  assert.match(plain(form), /У вас є напарник\?/);
  assert.match(form, /name="party_mode" value="with" checked/);
  assert.match(form, /href="\/pay\/group_monthly"/, 'можна перемкнутися на групу');
  const page = plain((await checkout(student, 'pair_monthly', { contact_method: 'telegram', contact_value: '@andriy', party_mode: 'with', party_names: 'Оля' })).text);
  assert.match(page, /з напарником \(Оля\)/);
  assert.match(page, /1\s?970 ₴ × 2/);
  assert.match(page, /До сплати 3\s?940 ₴/);
});

test('пара без напарника — платить лише за себе', async () => {
  const page = plain((await checkout(student, 'pair_single', { contact_method: 'telegram', contact_value: '@andriy', party_mode: 'find', party_names: 'ігнорується' })).text);
  assert.match(page, /шукає пару/);
  assert.doesNotMatch(page, /ігнорується/);
  assert.match(page, /До сплати 270 ₴/);
});

test('група: скільки вас — від 1 до 6', async () => {
  const three = plain((await checkout(student, 'group_single', { contact_method: 'telegram', contact_value: '@andriy', people: '3' })).text);
  assert.match(three, /вас 3/);
  assert.match(three, /До сплати 600 ₴/);
  const many = plain((await checkout(student, 'group_single', { contact_method: 'telegram', contact_value: '@andriy', people: '99' })).text);
  assert.match(many, /вас 6/, 'не більше 6 учнів');
  assert.match(many, /До сплати 1\s?200 ₴/);
});

test('баланс і запис окремо для кожного формату', async () => {
  const orders = (await student.request('/dashboard')).text;
  const pending = [...orders.matchAll(/\/checkout\/(\d+)/g)].map((m) => m[1]);
  assert.ok(pending.length >= 2);
  for (const id of new Set(pending)) await admin.request(`/admin/orders/${id}/confirm`, { method: 'POST' });

  const dash = (await student.request('/dashboard')).text;
  assert.match(plain(dash), /У парі: \d+/);
  assert.match(plain(dash), /У групі: \d+/);
  assert.match(dash, /class="fmt-pick"/, 'кілька форматів — учень обирає, на яке записується');

  const free = slotsOf(dash);
  const r = await student.request('/book', { method: 'POST', form: { slot: free[3], format: 'group', contact_method: 'telegram', contact_value: '@test' } });
  assert.match(r.location || '', /dashboard/);
  const after = plain((await student.request('/dashboard')).text);
  assert.match(after, /У групі · вас 6/);

  const pairBooked = await student.request('/book', { method: 'POST', form: { slot: free[5], format: 'pair', contact_method: 'telegram', contact_value: '@test' } });
  assert.match(pairBooked.location || '', /dashboard/);
  assert.match(plain((await student.request('/dashboard')).text), /У парі · (з напарником|шукає пару)/);

  const adminView = plain((await admin.request('/admin/orders')).text);
  assert.match(adminView, /У парі: 8 занять · з напарником \(Оля\)/);
});
