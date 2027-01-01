// Ручна зміна кількості занять в абонементі (+/-) і перенесення залишку на інший акаунт.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });
let admin; let student; let second; let orderId;
const ids = {};

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base); student = makeBrowser(site.base); second = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await student.request('/register', { method: 'POST', form: { name: 'Марта', email: 'marta@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  await second.request('/register', { method: 'POST', form: { name: 'Марта Друга', email: 'marta2@test.ua', phone: '+380671112233', password: 'secret123', agree: '1' } });
  const page = (await admin.request('/admin/students')).text;
  for (const [key, email] of [['student', 'marta@test.ua'], ['second', 'marta2@test.ua']]) {
    ids[key] = Number(page.match(new RegExp(`${email.replace('.', '\\.')}[\\s\\S]*?/admin/users/(\\d+)/(?:teacher|role)`))[1]);
  }
  const r = await student.request('/pay/monthly', { method: 'POST', form: { contact_method: 'telegram', contact_value: '@marta' } });
  orderId = Number(r.location.match(/\/checkout\/(\d+)/)[1]);
  await admin.request(`/admin/orders/${orderId}/confirm`, { method: 'POST' });
});
after(() => site.stop());

const left = async (b) => plain((await b.request('/dashboard')).text);

test('адмін додає й знімає заняття в абонементі; проведені зняти не можна; є журнал змін', async () => {
  let r = await admin.request(`/admin/subscriptions/${orderId}/lessons`, { method: 'POST', form: { op: 'plus', count: '2', reason: 'хворіла' } });
  assert.match(r.location, /msg=admin\.subs\.adjusted/);
  let subs = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(subs, /Усього 10 · відходив 0 · лишилось 10/);
  assert.match(subs, /куплено 8, змінено вручну: \+2/);
  assert.match(subs, /\+2 · .* · хворіла/);
  assert.match(await left(student), /діє до .+ включно · лишилось 10/);

  // Двоє занять проведено — тепер можна зняти щонайбільше 8.
  await admin.request(`/admin/users/${ids.student}/held`, { method: 'POST' });
  await admin.request(`/admin/users/${ids.student}/held`, { method: 'POST' });
  r = await admin.request(`/admin/subscriptions/${orderId}/lessons`, { method: 'POST', form: { op: 'minus', count: '9' } });
  assert.match(r.location, /msg=admin\.subs\.adjustUsed/);
  r = await admin.request(`/admin/subscriptions/${orderId}/lessons`, { method: 'POST', form: { op: 'minus', count: '3', reason: 'помилка в обліку' } });
  assert.match(r.location, /msg=admin\.subs\.adjusted/);
  subs = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(subs, /Усього 7 · відходив 2 · лишилось 5/);
  r = await admin.request(`/admin/subscriptions/${orderId}/lessons`, { method: 'POST', form: { op: 'plus', count: '0' } });
  assert.match(r.location, /adjustBad/);
  // Учень не може цього робити.
  r = await student.request(`/admin/subscriptions/${orderId}/lessons`, { method: 'POST', form: { op: 'plus', count: '5' } });
  assert.ok(r.status >= 300 && !/adjusted/.test(r.location || ''));
  assert.match(plain((await admin.request('/admin/subscriptions')).text), /Усього 7 · відходив 2 · лишилось 5/);
});

test('залишок переноситься на інший акаунт за телефоном: там з’являється абонемент на 0 ₴ з тим самим терміном', async () => {
  const until = (s) => (s.match(/діє до (.+?) включно/) || [])[1];
  const sourceUntil = until(await left(student));
  assert.ok(sourceUntil);
  let r = await admin.request(`/admin/subscriptions/${orderId}/transfer`, { method: 'POST', form: { to: '+380 99 000 00 00', count: '1' } });
  assert.match(r.location, /transferNoUser/);
  r = await admin.request(`/admin/subscriptions/${orderId}/transfer`, { method: 'POST', form: { to: '067 111 22 33', count: '6' } });
  assert.match(r.location, /transferBad/, 'більше, ніж лишилось');
  r = await admin.request(`/admin/subscriptions/${orderId}/transfer`, { method: 'POST', form: { to: '067 111 22 33', count: '5', reason: 'записалась з іншого номера' } });
  assert.match(r.location, /msg=admin\.subs\.transferred/);

  const subs = plain((await admin.request('/admin/subscriptions')).text);
  assert.match(subs, /Марта Друга .*Усього 5 · відходив 0 · лишилось 5/s);
  assert.match(subs, /Усього 2 · відходив 2 · лишилось 0/);
  assert.match(subs, /−?-5 · .* · перенесено → Марта Друга · записалась з іншого номера/);
  assert.match(subs, /\+5 · .* · перенесено від Марта/);
  assert.match(await left(second), /лишилось 5/);
  assert.equal(until(await left(second)), sourceUntil, 'термін дії той самий');
  // У першого акаунта всі заняття або відходжено, або перенесено — його абонемент завершено.
  assert.match(subs, /Усього 2 · відходив 2 · лишилось 0[\s\S]*?Відходжено/);
  // Перенесена оплата не рахується як нова виручка.
  assert.match(plain((await admin.request('/admin/orders')).text), /Марта Друга \S+ \S+ Перенесено адміністратором Абонемент: 8 занять 5 занять 0 ₴/);
});
