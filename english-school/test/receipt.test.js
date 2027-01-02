// Оплата за реквізитами: учень завантажує квитанцію на сайті, адміністратор бачить її й підтверджує.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain, checkout } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, PAYMENT_DETAILS: 'Monobank 4441 1111 2222 3333, Петренко О.', DEMO_PAYMENTS: 'false' });
let admin;
let student;
// Найменший справжній PNG (1×1).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

async function upload(b, id, file, type, name) {
  const fd = new FormData();
  fd.append('receipt', new Blob([file], { type }), name);
  const res = await fetch(`${site.base}/checkout/${id}/receipt`, { method: 'POST', body: fd, headers: { cookie: [...b.jar].map(([k, v]) => `${k}=${v}`).join('; ') }, redirect: 'manual' });
  return res.headers.get('location');
}

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  student = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', paymentDetails: 'Monobank 4441 1111 2222 3333, Петренко О.', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
  await student.request('/register', { method: 'POST', form: { name: 'Оксана', email: 'oksana@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
});

after(() => site.stop());

test('квитанція: завантаження, повідомлення адміну, перегляд лише адміністратором, підтвердження', async () => {
  const page = (await checkout(student, 'single')).text;
  assert.match(plain(page), /Monobank 4441 1111 2222 3333/);
  assert.match(plain(page), /Оплатили\? Завантажте квитанцію/);
  const id = page.match(/№ (\d+)/)[1];

  assert.match(await upload(student, id, Buffer.from('hello'), 'text/plain', 'a.txt'), /receipt_bad/, 'текстовий файл не приймаємо');
  site.telegram.messages.length = 0;
  assert.match(await upload(student, id, PNG, 'image/png', 'receipt.png'), /receipt_sent/);
  const done = plain((await student.request(`/checkout/${id}`)).text);
  assert.match(done, /Дякуємо! Квитанцію отримали/);
  assert.match(done, /(підтвердимо зранку, з 9:00|Перевіримо найближчим часом)/);
  assert.match(plain((await student.request('/dashboard')).text), /квитанцію отримано — перевіряємо/);
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes(`Квитанція про оплату</b> — замовлення № ${id}`) && m.includes('Оксана')));

  const orders = (await admin.request('/admin/orders')).text;
  assert.match(plain(orders), /Квитанцій чекають на перевірку: 1/);
  assert.match(orders, new RegExp(`href="/admin/receipts/${id}"`));
  const img = await fetch(`${site.base}/admin/receipts/${id}`, { headers: { cookie: [...admin.jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type'), /image\/png/);
  assert.equal((await student.request(`/admin/receipts/${id}`)).status, 404, 'учень чужі (і свої) квитанції через адмінку не бачить');
  assert.equal((await makeBrowser(site.base).request(`/admin/receipts/${id}`)).status >= 300, true);

  await admin.request(`/admin/orders/${id}/confirm`, { method: 'POST' });
  assert.match(plain((await student.request('/dashboard')).text), /1 занять лишилося|Оплачено: 1/);
});
