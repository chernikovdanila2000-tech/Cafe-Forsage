// Адмінка: воронка заявок, маркетинг (заявки, пробні, покупці, виручка, реклама, CAC), відгуки різних типів.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain, checkout } = require('./helpers');

const ADMIN = { email: 'boss@test.ua', password: 'admin-pass-123' };
const site = startSite({ TRIAL_GUEST: 'on', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, TRIAL_MIN_FILL_MS: '0', TRIAL_RATE_OK: '50', DEMO_PAYMENTS: 'off' });
let admin;
const cookie = (b) => [...b.jar].map(([k, v]) => `${k}=${v}`).join('; ');

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  const t = makeBrowser(site.base);
  await t.request('/register', { method: 'POST', form: { name: 'Олена', email: 'olena@test.ua', phone: '+380501112233', password: 'secret123', agree: '1' } });
  const id = (await admin.request('/admin/students')).text.match(/olena@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/(?:teacher|role)/)[1];
  await admin.request(`/admin/users/${id}/role`, { method: 'POST', form: { teacher: '1' } });
  const form = new URLSearchParams();
  for (let d = 1; d <= 7; d++) for (const h of ['10:00', '11:00', '12:00', '13:00']) form.append(`d${d}`, h);
  await t.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
});
after(() => site.stop());

async function book(source, phone) {
  const g = makeBrowser(site.base);
  await g.request(`/?utm_source=${source}&utm_campaign=winter`);
  const page = await g.request('/trial');
  const stamp = page.text.match(/name="stamp" value="([^"]+)"/)[1];
  const slots = [...page.text.matchAll(/name="slot" value="(\d+\|[^"]+)"/g)].map((m) => m[1]);
  const slot = slots[Math.floor(Math.random() * slots.length)];
  const r = await g.request('/trial/book', { method: 'POST', form: { stamp, slot, teacher: slot.split('|')[0], name: 'Лід', phone, age: '20', agree: '1', messenger: 'viber' } });
  assert.match(r.location, /trial\/done/);
}

test('заявки: 7 статусів, фільтр за статусом і джерелом, нотатка менеджера', async () => {
  await book('facebook', '+380671000001');
  await book('google', '+380671000002');
  const page = (await admin.request('/admin/requests')).text;
  for (const s of ['Нова заявка', 'Менеджер зв’язався', 'Записано на пробне', 'Пробне проведено', 'Очікує рішення', 'Придбав абонемент', 'Відмовився']) assert.ok(page.includes(s), s);
  const id = page.match(/\/admin\/requests\/(\d+)\/status/)[1];
  await admin.request(`/admin/requests/${id}/status`, { method: 'POST', form: { status: 'deciding' }, headers: { referer: `${site.base}/admin/requests` } });
  await admin.request(`/admin/requests/${id}/note`, { method: 'POST', form: { note: 'Передзвонити в п’ятницю' } });
  const deciding = plain((await admin.request('/admin/requests?status=deciding')).text);
  assert.match(deciding, /Передзвонити в п’ятницю/);
  assert.match(deciding, /Очікує рішення · 1/);
  const fb = plain((await admin.request('/admin/requests?source=facebook')).text);
  assert.match(fb, /facebook winter/);
  assert.doesNotMatch(fb, /google winter/);
  assert.equal((await admin.request(`/admin/requests/${id}/status`, { method: 'POST', form: { status: 'hacked' }, headers: { referer: 'https://evil.example//admin/requests' } })).location, '/admin');
});

test('маркетинг: заявки за джерелами, витрати на рекламу, CAC і залишок; доступ лише адміну', async () => {
  const today = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  await admin.request('/admin/marketing/spend', { method: 'POST', form: { date: today, channel: 'Facebook', campaign: 'winter', amount: '700' } });
  // Покупець: учень з оплатою, підтвердженою адміном.
  const b = makeBrowser(site.base);
  await b.request('/?utm_source=facebook');
  await b.request('/register', { method: 'POST', form: { name: 'Покупець', email: 'buyer@test.ua', phone: '+380931112299', password: 'secret123', agree: '1' } });
  await checkout(b, 'single');
  const orderId = (await admin.request('/admin/orders')).text.match(/\/admin\/orders\/(\d+)\/confirm/)[1];
  await admin.request(`/admin/orders/${orderId}/confirm`, { method: 'POST' });

  const page = plain((await admin.request(`/admin/marketing?from=${today.slice(0, 8)}01&to=${today}`)).text);
  assert.match(page, /Нові заявки \d/);
  assert.match(page, /Нові покупці 1/);
  assert.match(page, /Виручка 350 ₴/);
  assert.match(page, /Витрати на рекламу 700 ₴ CAC: 700 ₴ на покупця/);
  assert.match(page, /Залишок після витрат[^]*?−350 ₴|Залишок після витрат[^]*?-350 ₴/);
  assert.match(page, /facebook \d+ \d+ 1 350 ₴ 700 ₴ 700 ₴/);
  assert.match(page, /задайте ставку/, 'ставка викладача для англійської ще не задана');
  assert.equal((await b.request('/admin/marketing')).status, 404);
});

test('відгуки: скриншот, відео, історія; фото без згоди не приймається', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const post = async (fields, file) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    if (file) fd.append('image', new Blob([png], { type: 'image/png' }), 'x.png');
    const r = await fetch(`${site.base}/admin/reviews`, { method: 'POST', body: fd, headers: { cookie: cookie(admin) }, redirect: 'manual' });
    return { status: r.status, text: await r.text() };
  };
  assert.equal((await post({ kind: 'screenshot', name: 'Ірина', teacher: '' }, true)).status, 302);
  assert.equal((await post({ kind: 'video', name: 'Максим', teacher: '', video_url: 'https://youtu.be/dQw4w9WgXcQ', text: 'Мій відгук' })).status, 302);
  assert.equal((await post({ kind: 'story', name: 'Анна, 34', teacher: '', title: 'Від страху до співбесіди', before: 'Боялася говорити', after: 'Пройшла співбесіду англійською' })).status, 302);
  const noConsent = await post({ kind: 'photo', name: 'Урок', teacher: '', text: 'Гра на уроці' }, true);
  assert.equal(noConsent.status, 400);
  assert.match(plain(noConsent.text), /лише з письмовою згодою/);
  assert.equal((await post({ kind: 'photo', name: 'Урок', teacher: '', text: 'Гра на уроці', consent: '1' }, true)).status, 302);
  const home = (await makeBrowser(site.base).request('/')).text;
  assert.match(home, /review-shot[\s\S]*?\/uploads\/r-[a-f0-9]+\.png/);
  assert.match(home, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.match(plain(home), /Історія прогресу Від страху до співбесіди Було Боялася говорити Стало Пройшла співбесіду англійською/);
  assert.match(plain(home), /Моменти з уроків Опубліковано зі згоди учнів або батьків/);
});
