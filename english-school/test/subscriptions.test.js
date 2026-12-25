// Абонемент діє місяць від дня оплати: дата в кабінеті, запис лише до цієї дати, нагадування й вкладка «Абонементи».

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, REMIND_EVERY_MS: '300' });
let admin;
let teacher;
let student;
let orderId;
const ids = {};

const slotsOf = (html) => [...html.matchAll(/name="slot" value="([\d-]+\|\d\d:\d\d)"/g)].map((m) => m[1]);
const kyivToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());
function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const post = (b, url, form) => b.request(url, { method: 'POST', body: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  teacher = makeBrowser(site.base);
  student = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  for (const [b, name, email] of [[teacher, 'Олена', 'teacher@test.ua'], [student, 'Марта', 'student@test.ua']]) {
    await b.request('/register', { method: 'POST', form: { name, email, phone: '+380501234567', password: 'secret123', agree: '1' } });
  }
  const page = (await admin.request('/admin/students')).text;
  for (const [key, email] of [['teacher', 'teacher@test.ua'], ['student', 'student@test.ua']]) {
    ids[key] = Number(page.match(new RegExp(`${email.replace('.', '\\.')}[\\s\\S]*?/admin/users/(\\d+)/(?:teacher|role)`))[1]);
  }
  await admin.request(`/admin/users/${ids.teacher}/role`, { method: 'POST', form: { teacher: '1' } });
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
  const form = [];
  for (let d = 1; d <= 7; d++) for (let h = 8; h <= 20; h++) form.push([`d${d}`, `${String(h).padStart(2, '0')}:00`]);
  await post(teacher, '/teacher/schedule', form);
  await student.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  const r = await student.request('/pay/monthly', { method: 'POST', form: { contact_method: 'telegram', contact_value: '@marta' } });
  orderId = Number(r.location.match(/\/checkout\/(\d+)/)[1]);
  await admin.request(`/admin/orders/${orderId}/confirm`, { method: 'POST' });
});

after(() => site.stop());

test('після оплати абонемент діє місяць: дата в кабінеті й у вкладці «Абонементи»', async () => {
  const dash = plain((await student.request('/dashboard')).text);
  assert.match(dash, /8 занять лишилося|^.*8.*занять лишилося/s);
  assert.match(dash, /діє до .+ включно · лишилось 8/);
  const subs = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(subs, /Марта/);
  assert.match(subs, /Усього 8 · відходив 0 · лишилось 8/);
  assert.match(subs, /Діє/);
  assert.equal((await student.request('/admin/subscriptions')).status >= 300, true, 'учень вкладку не бачить');
});

test('записатися можна лише до останнього дня абонемента', async () => {
  const until = addDays(kyivToday(), 3);
  await post(admin, `/admin/subscriptions/${orderId}/until`, { until });
  const free = slotsOf((await student.request('/dashboard')).text);
  assert.ok(free.length > 0);
  assert.ok(free.every((v) => v.split('|')[0] <= until), 'у графіку лише дні до кінця абонемента');
  const later = `${addDays(until, 1)}|10:00`;
  const r = await post(student, '/book', [['slot', later], ['contact_method', 'telegram'], ['contact_value', '@marta']]);
  assert.match(r.location, /booking_after_sub/);
  const ok = await post(student, '/book', [['slot', free.at(-1)], ['contact_method', 'telegram'], ['contact_value', '@marta']]);
  assert.match(ok.location, /msg=booked#book$/);
});

test('за 3 дні до кінця — нагадування в Telegram і позначка «Закінчується»', async () => {
  await new Promise((r) => setTimeout(r, 800));
  assert.ok(site.telegram.messages.some((m) => m.includes('Абонемент закінчується') && m.includes('Марта')), 'адміністратор отримав нагадування');
  const count = site.telegram.messages.filter((m) => m.includes('Абонемент закінчується')).length;
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(site.telegram.messages.filter((m) => m.includes('Абонемент закінчується')).length, count, 'нагадування лише один раз');
  assert.match(plain((await admin.request('/admin/subscriptions')).text), /Закінчується/);
});

test('абонемент завершився: заняття згоріли, запис — лише з новою оплатою', async () => {
  await post(admin, `/admin/subscriptions/${orderId}/until`, { until: addDays(kyivToday(), -1) });
  const dash = plain((await student.request('/dashboard')).text);
  assert.match(dash, /Абонемент завершився/);
  const subs = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(subs, /Завершився/);
  assert.match(subs, /Згоріло: 8/);
  assert.match(plain((await teacher.request('/teacher')).text), /Марта/);
});
