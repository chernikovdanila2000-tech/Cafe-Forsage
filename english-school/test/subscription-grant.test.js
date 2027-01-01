// Адміністратор видає абонемент за номером телефону; абонемент завершується, щойно всі заняття відходжено.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, DEMO_PAYMENTS: 'off' });
let admin;
before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
});
after(() => site.stop());

test('абонемент видається на новий номер — учня створено, суму можна вказати', async () => {
  const noName = await admin.request('/admin/subscriptions/new', { method: 'POST', form: { phone: '067 777 11 22', product: 'pack4', amount: '' } });
  assert.match(noName.location, /grantName/);
  const r = await admin.request('/admin/subscriptions/new', { method: 'POST', form: { phone: '067 777 11 22', name: 'Оксана', product: 'pack4', amount: '1000', note: 'на картку' } });
  assert.match(r.location, /msg=admin\.subs\.granted#sub-\d+/);
  const page = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(page, /Оксана[\s\S]*?1\s?000[\s\S]*?Усього 4 · відходив 0 · лишилось 4[\s\S]*?Діє/);
  const students = (await admin.request('/admin/students')).text;
  assert.match(plain(students), /Оксана[\s\S]*?\+380677771122/);
  assert.match(students, /Посилання для входу/);
});

test('на наявний номер — той самий учень; коли всі заняття відходжено, абонемент завершено', async () => {
  const b = makeBrowser(site.base);
  await b.request('/register', { method: 'POST', form: { name: 'Петро', email: 'petro@test.ua', phone: '+380501234500', password: 'secret123', agree: '1' } });
  const r = await admin.request('/admin/subscriptions/new', { method: 'POST', form: { phone: '050 123 45 00', product: 'pack4', amount: '0' } });
  assert.match(r.location, /granted/);
  assert.match(plain((await b.request('/dashboard')).text), /лишилось 4/);
  const list = (await admin.request('/admin/students')).text;
  const id = Number(list.match(/petro@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/held/)[1]);
  for (let i = 0; i < 4; i++) await admin.request(`/admin/users/${id}/held`, { method: 'POST', form: {} });
  const subs = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(subs, /Петро[\s\S]*?відходив 4 · лишилось 0[\s\S]*?Відходжено/);
  const dash = plain((await b.request('/dashboard')).text);
  assert.match(dash, /Усі 4 занять абонемента відходжено/);
  assert.doesNotMatch(dash, /діє до/);
});
