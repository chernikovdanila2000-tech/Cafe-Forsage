// Аналітика реклами: згода, Lead лише після успішного запису, Purchase лише після підтвердження оплати,
// Conversions API з тим самим event_id і без зайвих персональних даних.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startSite, makeBrowser, plain, checkout } = require('./helpers');

const ADMIN = { email: 'boss@test.ua', password: 'admin-pass-123' };
const site = startSite({ TRIAL_GUEST: 'on', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, TRIAL_MIN_FILL_MS: '0', TRIAL_RATE_OK: '50', DEMO_PAYMENTS: 'off' });
let admin;
const tick = () => new Promise((r) => setTimeout(r, 300));
const TOKEN = 'EAABtesttokenvalue1234567890';

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  const r = await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', metaPixelId: '123456789012345', metaCapiToken: TOKEN } });
  assert.equal(r.location, '/admin/settings?msg=admin.saved');
  // Викладач із графіком — щоб було куди записатися.
  const t = makeBrowser(site.base);
  await t.request('/register', { method: 'POST', form: { name: 'Олена', email: 'olena@test.ua', phone: '+380501112233', password: 'secret123', agree: '1' } });
  const page = (await admin.request('/admin/students')).text;
  const id = page.match(/olena@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/(?:teacher|role)/)[1];
  await admin.request(`/admin/users/${id}/role`, { method: 'POST', form: { teacher: '1' } });
  const form = new URLSearchParams();
  for (let d = 1; d <= 7; d++) { form.append(`d${d}`, '10:00'); form.append(`d${d}`, '11:00'); form.append(`d${d}`, '12:00'); }
  await t.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
});
after(() => site.stop());

async function book(b, phone) {
  const page = await b.request('/trial');
  const stamp = page.text.match(/name="stamp" value="([^"]+)"/)[1];
  const slot = page.text.match(/name="slot" value="(\d+\|[^"]+)"/)[1];
  return b.request('/trial/book', { method: 'POST', form: { stamp, slot, teacher: slot.split('|')[0], name: 'Ганна Тестова', phone, age: '30', goal: 'work', agree: '1', messenger: 'telegram' } });
}

test('токен Meta не показується у формі й не стирається порожнім полем', async () => {
  const form = (await admin.request('/admin/settings')).text;
  assert.doesNotMatch(form, new RegExp(TOKEN));
  assert.match(form, /збережено — залиште порожнім/);
});

test('без згоди: піксель не запускається, у Conversions API нічого не йде', async () => {
  const guest = makeBrowser(site.base);
  const home = (await guest.request('/')).text;
  assert.match(home, /data-consent-set="all"/);
  assert.doesNotMatch(home, /inkPixel\(\);<\/script>/);
  site.meta.length = 0;
  const r = await book(guest, '+380671230001');
  assert.match(r.location, /^\/trial\/done\//);
  await tick();
  assert.equal(site.meta.length, 0);
});

test('зі згодою: Lead після запису — один раз, той самий event_id у пікселі й CAPI, лише хешований телефон', async () => {
  const guest = makeBrowser(site.base);
  guest.jar.set('consent', 'all');
  guest.jar.set('_fbp', 'fb.1.1700000000000.123456789');
  await guest.request('/?utm_source=facebook&utm_campaign=ny-trial&fbclid=AbC123');
  site.meta.length = 0;
  const r = await book(guest, '+380 67 123 00 02');
  const done = (await guest.request(r.location)).text;
  const id = done.match(/fbq\('track',"Lead",\{\},\{"eventID":"(lead-\d+)"\}\)/)[1];
  await tick();
  assert.equal(site.meta.length, 1);
  const sent = site.meta[0];
  assert.match(sent.url, /^\/meta\/123456789012345\/events\?access_token=/);
  const ev = sent.data[0];
  assert.equal(ev.event_name, 'Lead');
  assert.equal(ev.event_id, id);
  assert.deepEqual(ev.user_data.ph, [crypto.createHash('sha256').update('380671230002').digest('hex')]);
  assert.equal(ev.user_data.fbp, 'fb.1.1700000000000.123456789');
  assert.match(ev.user_data.fbc, /AbC123$/);
  const raw = JSON.stringify(sent);
  for (const secret of ['Ганна', 'Тестова', '"30"', 'work', '@']) assert.ok(!raw.includes(secret), `не передаємо: ${secret}`);
  // Повторне відкриття сторінки підтвердження не дублює Lead.
  assert.doesNotMatch((await guest.request(r.location)).text, /"Lead"/);
  // Джерело й кампанія збережені в заявці.
  assert.match(plain((await admin.request('/admin/requests')).text), /facebook[\s\S]*ny-trial|ny-trial[\s\S]*facebook/);
});

test('Purchase — лише після підтвердження оплати адміністратором, один раз', async () => {
  const b = makeBrowser(site.base);
  b.jar.set('consent', 'all');
  await b.request('/register', { method: 'POST', form: { name: 'Петро', email: 'petro@test.ua', phone: '+380931112244', password: 'secret123', agree: '1' } });
  await checkout(b, 'single');
  const orderId = Number((await admin.request('/admin/orders')).text.match(/\/admin\/orders\/(\d+)\/confirm/)[1]);
  site.meta.length = 0;
  assert.doesNotMatch((await b.request('/dashboard')).text, /"Purchase"/, 'до підтвердження покупки немає');
  await admin.request(`/admin/orders/${orderId}/confirm`, { method: 'POST' });
  const dash = (await b.request('/dashboard')).text;
  assert.match(dash, new RegExp(`fbq\\('track',"Purchase",\\{"value":350,"currency":"UAH"\\},\\{"eventID":"order-${orderId}"\\}\\)`));
  await tick();
  assert.equal(site.meta.length, 1);
  assert.equal(site.meta[0].data[0].event_id, `order-${orderId}`);
  assert.deepEqual(site.meta[0].data[0].custom_data, { value: 350, currency: 'UAH' });
  assert.doesNotMatch((await b.request('/dashboard')).text, /"Purchase"/, 'вдруге не надсилаємо');
});
