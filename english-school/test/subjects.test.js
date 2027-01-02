// Предмети: математика прихована до активації; ціни й ставка викладача — в адмінці; ціни англійської не змінюються.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'boss@test.ua', password: 'admin-pass-123' };
const site = startSite({ TRIAL_GUEST: 'on', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, TRIAL_MIN_FILL_MS: '0', DEMO_PAYMENTS: 'off' });
let admin;
const cookie = (b) => [...b.jar].map(([k, v]) => `${k}=${v}`).join('; ');

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
});
after(() => site.stop());

test('математика прихована: немає сторінки, у записі й фільтрах; адмін бачить попередній перегляд', async () => {
  const guest = makeBrowser(site.base);
  assert.equal((await guest.request('/math')).status, 404);
  assert.doesNotMatch(plain((await guest.request('/trial')).text), /Математика/);
  assert.doesNotMatch(plain((await guest.request('/teachers')).text), /Математика/);
  assert.doesNotMatch(plain((await guest.request('/')).text), /Математика/);
  assert.doesNotMatch((await guest.request('/sitemap.xml')).text, /\/math</);
  assert.equal((await guest.request('/pay/math_single')).status, 302, 'гість — на вхід');
  const preview = await admin.request('/math');
  assert.equal(preview.status, 200);
  assert.match(plain(preview.text), /Попередній перегляд/);
  assert.match(plain(preview.text), /500 ₴/);
  const page = plain((await admin.request('/admin/subjects')).text);
  assert.match(page, /Математика Прихований/);
  assert.match((await admin.request('/admin/subjects')).text, /name="teacher_pay" inputmode="numeric" maxlength="6" value="250"/);
});

test('ставка викладача не показується клієнтам; ціни англійської з форми предметів не змінюються', async () => {
  await admin.request('/admin/subjects/english', { method: 'POST', form: { name_uk: 'Англійська мова', name_en: 'English', price_single: '1', teacher_pay: '175' } });
  const home = plain((await makeBrowser(site.base).request('/')).text);
  assert.match(home, /Індивідуальне заняття 55 хв 350 ₴/);
  assert.match(home, /2\s550 ₴/);
  assert.doesNotMatch(home, /175/);
  assert.doesNotMatch(plain((await makeBrowser(site.base).request('/teachers')).text), /175/);
});

test('активація математики: сторінка, запис із вибором предмета, викладач математики, оплата 500 ₴', async () => {
  // Викладач математики.
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: 'Андрій', hidden: '0', new_email: 'math@test.ua', subjects: 'math', ages: 'teens' })) fd.append(k, v);
  const created = await fetch(`${site.base}/admin/teachers/new`, { method: 'POST', body: fd, headers: { cookie: cookie(admin) }, redirect: 'manual' });
  const password = plain(await created.text()).match(/тимчасовий пароль: (\S+?) \(/)[1];
  const t = makeBrowser(site.base);
  await t.request('/login', { method: 'POST', form: { email: 'math@test.ua', password } });
  const form = new URLSearchParams();
  for (let d = 1; d <= 7; d++) form.append(`d${d}`, '15:00');
  await t.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

  assert.doesNotMatch(plain((await makeBrowser(site.base).request('/teachers')).text), /Андрій/, 'математика прихована — викладача не видно');
  const bad = await admin.request('/admin/subjects/math', { method: 'POST', form: { name_uk: 'Математика', name_en: 'Maths', active: '1', price_single: '', teacher_pay: '250' } });
  assert.equal(bad.status, 400, 'без ціни не активується');
  await admin.request('/admin/subjects/math', { method: 'POST', form: { name_uk: 'Математика', name_en: 'Maths', active: '1', price_single: '500', pack_lessons: '8', pack_price: '4000', teacher_pay: '250', teacher_pay_trial: '0', materials: 'Підготовка до НМТ з математики' } });

  const guest = makeBrowser(site.base);
  const page = plain((await guest.request('/math')).text);
  assert.match(page, /Математика/);
  assert.match(page, /Індивідуальне заняття 55 хв 500 ₴/);
  assert.match(page, /Андрій/);
  assert.match(page, /Підготовка до НМТ з математики/);
  assert.doesNotMatch(page, /250/, 'ставку викладача не видно');
  assert.match(plain((await guest.request('/teachers')).text), /Андрій Математика/);

  // Запис на пробний з математики — лише до викладача математики.
  const wiz = await guest.request('/trial?subject=math');
  assert.match(plain(wiz.text), /Андрій/);
  const stamp = wiz.text.match(/name="stamp" value="([^"]+)"/)[1];
  const slot = wiz.text.match(/name="slot" value="(\d+\|[^"]+)"/)[1];
  const r = await guest.request('/trial/book', { method: 'POST', form: { stamp, slot, teacher: slot.split('|')[0], subject: 'math', name: 'Учень Мат', phone: '+380661112233', age: '15', agree: '1', messenger: 'telegram' } });
  assert.match(r.location, /trial\/done/);
  assert.match(plain((await admin.request('/admin/requests')).text), /Учень Мат[\s\S]*?math/);

  // Оплата заняття з математики — 500 ₴, окремо від англійської.
  const b = makeBrowser(site.base);
  await b.request('/register', { method: 'POST', form: { name: 'Мат Учень', email: 'mstudent@test.ua', phone: '+380671234500', password: 'secret123', agree: '1' } });
  const pay = await b.request('/pay/math_single', { method: 'POST', form: { contact_method: 'telegram', contact_value: '@m' } });
  assert.match(pay.location, /^\/checkout\/\d+$/);
  const orders = plain((await admin.request('/admin/orders')).text);
  assert.match(orders, /Математика: Разове заняття/);
  assert.match(orders, /500 ₴/);
  // Ціни англійської не змінилися.
  assert.match(plain((await guest.request('/')).text), /Індивідуальне заняття 55 хв 350 ₴/);
});
