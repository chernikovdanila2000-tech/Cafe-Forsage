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
  assert.match(r.location, /^\/checkout\/\d+\?msg=booked_trial_pay$/, 'одразу ведемо на оплату');
  const payPage = plain((await student.request(r.location)).text);
  assert.match(payPage, /Пробний урок — безкоштовно/);
  assert.match(payPage, /До сплати 1\s?050 ₴/);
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

test('пробний займає 30 хв: після нього звільняється :30 для заняття чи ще одного пробного', async () => {
  const a = makeBrowser(site.base);
  const c = makeBrowser(site.base);
  await a.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.0.1.1' }, form: { name: 'Ира', email: 'ira@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  await c.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.0.1.2' }, form: { name: 'Кирило', email: 'kyrylo@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  for (const b of [a, c]) await b.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  const slots = slotsOf((await a.request('/dashboard')).text);
  const day = slots.at(-1).split('|')[0];

  // Ира бере пробний о 15:00 (30 хв).
  const r = await a.request('/book', { method: 'POST', form: { slot: `${day}|15:00`, contact_method: 'telegram', contact_value: '@ira' } });
  assert.match(r.location, /booked_trial/);
  const seen = (await c.request('/dashboard')).text;
  assert.ok(slotsOf(seen).includes(`${day}|15:30`), 'з 15:30 час знову вільний');
  assert.ok(!slotsOf(seen).includes(`${day}|15:00`));

  // Кирило (новий учень) бере пробний о 15:30 і звичайне заняття о 16:00 (16:00–17:00).
  const form = new URLSearchParams([['slot', `${day}|15:30`], ['slot', `${day}|16:00`], ['contact_method', 'telegram'], ['contact_value', '@kyrylo']]);
  const both = await c.request('/book', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.match(both.location, /booked_trial_pay/);
  const dash = plain((await c.request('/dashboard')).text);
  assert.match(dash, /15:30 Пробний · 30 хв/);
  assert.match(dash, /16:00 ⏳ очікує оплати Олена/);

  // Півгодинне віконце не можна взяти під звичайне заняття: 18:00 — пробний, 18:30–19:00 вільні лише 30 хв,
  // бо о 19:00 уже заняття.
  const fresh = makeBrowser(site.base);
  await fresh.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.0.1.3' }, form: { name: 'Яна', email: 'yana@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  await fresh.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  const f2 = new URLSearchParams([['slot', `${day}|18:00`], ['slot', `${day}|19:00`], ['contact_method', 'telegram'], ['contact_value', '@yana']]);
  await fresh.request('/book', { method: 'POST', body: f2.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const newbie = makeBrowser(site.base);
  await newbie.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.0.1.4' }, form: { name: 'Петро', email: 'petro@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  await newbie.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  const page = (await newbie.request('/dashboard')).text;
  assert.match(page, new RegExp(`value="${day}\\|18:30"[^>]*> 18:30 <small>30 хв</small>`), 'новий учень бачить 18:30 як віконце для пробного');
  assert.doesNotMatch((await a.request('/dashboard')).text, new RegExp(`value="${day}\\|18:30"`), 'учню без пробного півгодини не показуємо');
  const tooShort = await a.request('/book', { method: 'POST', form: { slot: `${day}|18:30`, contact_method: 'telegram', contact_value: '@ira' } });
  assert.match(tooShort.location, /booking_short/);
});

test('адмін скасовує заявку на оплату — бронь знімається, учень може записатися знову', async () => {
  const u = makeBrowser(site.base);
  await u.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.0.2.1' }, form: { name: 'Марта', email: 'marta@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  await u.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  const free = slotsOf((await u.request('/dashboard')).text);
  const form = new URLSearchParams([free.at(-12), free.at(-9), free.at(-7), free.at(-3)].map((v) => ['slot', v]));
  form.append('contact_method', 'telegram'); form.append('contact_value', '@marta');
  await u.request('/book', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const full = (await u.request('/dashboard')).text;
  assert.match(plain(full), /У вас уже 4 записи/);
  // Учень може сам зняти неоплачену бронь (далі ніж за добу), а оплачене — ні.
  assert.equal([...full.matchAll(/\/bookings\/(\d+)\/cancel/g)].length, 4);

  const orders = (await admin.request('/admin/orders')).text;
  const row = orders.split('<tr>').find((r) => r.includes('Марта') && r.includes('× 3'));
  const id = row.match(/\/admin\/orders\/(\d+)\/cancel/)[1];
  site.telegram.messages.length = 0;
  await admin.request(`/admin/orders/${id}/cancel`, { method: 'POST' });
  const after = plain((await u.request('/dashboard')).text);
  assert.equal((after.match(/очікує оплати/g) || []).length, 0, 'бронь знято');
  assert.match(after, /Пробний · 30 хв/, 'пробний лишається');
  assert.match(after, /Можна забронювати ще 3 год/);
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes(`Заявку № ${id} скасовано`) && m.includes('знято бронь')));
});

test('кожен запис питає контакт; скасований пробний — другого пробного немає', async () => {
  const u = makeBrowser(site.base);
  await u.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.0.3.1' }, form: { name: 'Остап', email: 'ostap@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  await u.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  const free = slotsOf((await u.request('/dashboard')).text);
  await u.request('/book', { method: 'POST', form: { slot: free.at(-15), contact_method: 'telegram', contact_value: '@ostap' } });
  // Адмін скасовує пробний — учень не отримує ще один пробний.
  const row = (await admin.request('/admin/schedule')).text.split('<tr>').find((r) => r.includes('Остап') && r.includes('/cancel'));
  await admin.request(`/bookings/${row.match(/\/bookings\/(\d+)\/cancel/)[1]}/cancel`, { method: 'POST' });
  const dash = (await u.request('/dashboard')).text;
  assert.doesNotMatch(plain(dash), /Пробний урок — безкоштовно/);
  const ask = await u.request('/book', { method: 'POST', form: { slot: free.at(-14) } });
  assert.match(plain(ask.text), /Де з вами зручніше зв'язатися\?/);
  assert.match(plain(ask.text), /📅 Бронювання занять Записів: 1/, 'звичайне заняття, не пробний');
  assert.match(plain(ask.text), /До оплати пізніше \(1\) 350 ₴/);

  // Навіть коли заняття вже оплачене з балансу — теж питаємо контакт і показуємо «оплачено».
  const id = (await checkout(u, 'single', { contact_method: 'telegram', contact_value: '@ostap' })).text.match(/№ (\d+)/)[1];
  await admin.request(`/admin/orders/${id}/confirm`, { method: 'POST' });
  const paidAsk = await u.request('/book', { method: 'POST', form: { slot: free.at(-13) } });
  assert.match(plain(paidAsk.text), /Де з вами зручніше зв'язатися\?/);
  assert.match(plain(paidAsk.text), /✓ оплачено/);
  assert.doesNotMatch(plain(paidAsk.text), /До оплати пізніше/);
});
