// Запис на безкоштовний пробний урок без реєстрації: викладач → час → контакти → підтвердження.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ TRIAL_GUEST: 'on', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, TRIAL_MIN_FILL_MS: '0', TRIAL_RATE_OK: '50' });
const HOURS = Array.from({ length: 16 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`);
let admin;
const ids = {};

async function register(b, name, email) {
  await b.request('/register', { method: 'POST', form: { name, email, phone: `+38050${Math.floor(1e6 + Math.random() * 8e6)}`, password: 'secret123', agree: '1' } });
}
const stampOf = (html) => html.match(/name="stamp" value="([^"]+)"/)[1];
const slotsOf = (html) => [...html.matchAll(/name="slot" value="([^"]+)"/g)].map((m) => m[1].replace(/&#39;/g, "'"));

async function openForm(b, query = '') {
  const page = await b.request(`/trial${query}`);
  assert.equal(page.status, 200);
  return { html: page.text, stamp: stampOf(page.text), slots: slotsOf(page.text) };
}
const book = (b, form) => b.request('/trial/book', { method: 'POST', form });

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  for (const [key, name, email] of [['t1', 'Олександра', 't1@test.ua'], ['t2', 'Ірина', 't2@test.ua']]) {
    const b = makeBrowser(site.base);
    await register(b, name, email);
    const page = (await admin.request('/admin/students')).text;
    ids[key] = Number(page.match(new RegExp(`${email.replace('.', '\\.')}[\\s\\S]*?/admin/users/(\\d+)/(?:teacher|role)`))[1]);
    await admin.request(`/admin/users/${ids[key]}/role`, { method: 'POST', form: { teacher: '1' } });
    const form = new URLSearchParams();
    for (let d = 1; d <= 7; d++) for (const h of HOURS) form.append(`d${d}`, h);
    await b.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  }
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', metaPixelId: '123456789012', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
});
after(() => site.stop());

test('гість записується на пробний урок без реєстрації — менше ніж за хвилину', async () => {
  const guest = makeBrowser(site.base);
  await guest.request('/?utm_source=instagram&utm_medium=paid&utm_campaign=kids-dec&utm_content=reel1');
  const { html, stamp, slots } = await openForm(guest);
  assert.match(plain(html), /Допоможіть мені підібрати/);
  assert.ok(slots.some((s) => s.startsWith(`${ids.t1}|`)), 'є час конкретного викладача');
  assert.ok(slots.some((s) => s.startsWith('any|')), 'і «будь-хто»');
  const slot = slots.find((s) => s.startsWith(`${ids.t1}|`));
  const r = await book(guest, { stamp, teacher: String(ids.t1), slot, name: 'Олена', phone: '067 123 45 67', messenger: 'viber', age: '9', goal: 'school', agree: '1' });
  assert.match(r.location || '', /^\/trial\/done\/[a-f0-9]{48}\?lead=\d+$/, r.text.slice(0, 300));
  const done = await guest.request(r.location);
  const [, date, time] = slot.split('|');
  assert.match(plain(done.text), new RegExp(time));
  assert.match(plain(done.text), /Олександра/);
  assert.match(done.text, /fbq\('track',"Lead"/, 'подія Lead після успішного запису');
  const again = await guest.request(r.location);
  assert.doesNotMatch(again.text, /fbq\('track',"Lead"/, 'повторне відкриття не дублює Lead');

  await new Promise((res) => setTimeout(res, 200));
  const msg = site.telegram.messages.find((m) => m.includes('Новий запис на пробний урок'));
  assert.ok(msg, 'менеджер отримав сповіщення');
  assert.match(msg, /Олена/); assert.match(msg, /\+380671234567/); assert.match(msg, /вік учня: 9/);

  const db = new DatabaseSync(path.join(site.dir, 'school.db'));
  const lead = db.prepare("SELECT * FROM requests WHERE name = 'Олена'").get();
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(lead.booking_id);
  db.close();
  assert.equal(lead.status, 'trial_booked');
  assert.equal(lead.utm_source, 'instagram');
  assert.equal(lead.utm_campaign, 'kids-dec');
  assert.equal(lead.utm_content, 'reel1');
  assert.equal(lead.age, 9);
  assert.equal(booking.kind, 'trial');
  assert.equal(booking.date, date);
  assert.equal(booking.teacher_id, ids.t1);

  // Викладач бачить запис у своєму кабінеті.
  const t1 = makeBrowser(site.base);
  await t1.request('/login', { method: 'POST', form: { email: 't1@test.ua', password: 'secret123' } });
  assert.match(plain((await t1.request('/teacher')).text), /Олена/);

  // Той самий номер ще раз — не дублюємо.
  const form2 = await openForm(makeBrowser(site.base));
  const dup = await book(makeBrowser(site.base), { stamp: form2.stamp, teacher: 'any', slot: form2.slots.find((s) => s.startsWith('any|')), name: 'Олена', phone: '+380671234567', messenger: 'viber', age: '9', agree: '1' });
  assert.equal(dup.status, 409);
  assert.match(plain(dup.text), /уже є запис на пробний/);
});

test('той самий час двічі не забронювати; «допоможіть підібрати» бере вільного викладача', async () => {
  const a = makeBrowser(site.base);
  const { stamp, slots } = await openForm(a);
  const slot = slots.filter((s) => s.startsWith(`${ids.t2}|`))[3];
  const ok = await book(a, { stamp, teacher: String(ids.t2), slot, name: 'Петро', phone: '+380501110001', messenger: 'telegram', age: '30', agree: '1' });
  assert.match(ok.location, /^\/trial\/done\//);
  const b = makeBrowser(site.base);
  const f = await openForm(b);
  const taken = await book(b, { stamp: f.stamp, teacher: String(ids.t2), slot, name: 'Марія', phone: '+380501110002', messenger: 'telegram', age: '15', agree: '1' });
  assert.equal(taken.status, 409, 'час уже зайнятий');
  const [, date, time] = slot.split('|');
  const viaAny = await book(b, { stamp: f.stamp, teacher: 'any', slot: `any|${date}|${time}`, name: 'Марія', phone: '+380501110002', messenger: 'telegram', age: '15', agree: '1' });
  assert.match(viaAny.location, /^\/trial\/done\//, 'у цей час вільний інший викладач');
  const db = new DatabaseSync(path.join(site.dir, 'school.db'));
  const lead = db.prepare("SELECT * FROM requests WHERE name = 'Марія'").get();
  db.close();
  assert.equal(lead.teacher_id, ids.t1);
  assert.equal(lead.pick_teacher, 1);
});

test('захист: бот-пастка, згода, телефон, вік, підпис форми', async () => {
  const g = makeBrowser(site.base);
  const { stamp, slots } = await openForm(g);
  const base = { stamp, teacher: 'any', slot: slots.find((s) => s.startsWith('any|')), name: 'Тест', phone: '+380501119999', messenger: 'telegram', age: '20', agree: '1' };
  assert.equal((await book(g, { ...base, website: 'spam' })).location, '/thanks');
  assert.equal((await book(g, { ...base, agree: '' })).status, 400);
  assert.equal((await book(g, { ...base, phone: '12' })).status, 400);
  assert.equal((await book(g, { ...base, age: '200' })).status, 400);
  assert.equal((await book(g, { ...base, stamp: '1700000000000.bad' })).status, 400);
  const db = new DatabaseSync(path.join(site.dir, 'school.db'));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM requests WHERE name = 'Тест'").get().n, 0);
  db.close();
});

test('після запису можна створити кабінет — запис уже в ньому', async () => {
  const g = makeBrowser(site.base);
  const { stamp, slots } = await openForm(g);
  const r = await book(g, { stamp, teacher: 'any', slot: slots.find((s) => s.startsWith('any|')), name: 'Ганна', phone: '+380631234500', messenger: 'whatsapp', age: '35', agree: '1' });
  const token = r.location.match(/done\/([a-f0-9]+)/)[1];
  assert.equal((await g.request(`/trial/ics/${token}`)).status, 200);
  const claim = await g.request(`/trial/claim/${token}`, { method: 'POST', form: { email: 'ganna@test.ua', password: 'secret123' } });
  assert.equal(claim.location, '/dashboard?msg=registered');
  const dash = plain((await g.request('/dashboard')).text);
  assert.match(dash, /Ганна/);
  assert.equal((await g.request(`/trial/done/${token}`)).status, 404, 'код одноразовий');
  const login = makeBrowser(site.base);
  const l = await login.request('/login', { method: 'POST', form: { email: 'ganna@test.ua', password: 'secret123' } });
  assert.match(l.location, /dashboard/);
});

test('адмін вручну позначає пробний урок: «вже був» блокує запис, «не був — дозволити» відкриває його один раз', async () => {
  // Людина зареєструвалася сама і займалась напряму — пробний треба закрити.
  const direct = makeBrowser(site.base);
  await direct.request('/register', { method: 'POST', form: { name: 'Тарас', email: 'taras@test.ua', phone: '+380931112233', password: 'secret123', agree: '1' } });
  const page = (await admin.request('/admin/students')).text;
  const id = Number(page.match(/taras@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/(?:teacher|role)/)[1]);
  assert.match(plain(page), /Тарас[\s\S]*?Пробний доступний/);

  const r = await admin.request(`/admin/users/${id}/trial`, { method: 'POST', form: { trial: 'used' } });
  assert.match(r.location, /msg=admin\.trialSaved/);
  assert.match(plain((await admin.request('/admin/students')).text), /Тарас[\s\S]*?Пробний був/);
  const guest = makeBrowser(site.base);
  let f = await openForm(guest);
  let slot = f.slots.find((s) => s.startsWith(`${ids.t2}|`));
  const blocked = await book(guest, { stamp: f.stamp, teacher: String(ids.t2), slot, name: 'Тарас', phone: '093 111 22 33', messenger: 'viber', age: '15', goal: 'school', agree: '1' });
  assert.equal(blocked.status, 409, 'за цим номером пробний уже був');

  // Повернути: дозволити пробний — запис проходить, після чого знову «був».
  await admin.request(`/admin/users/${id}/trial`, { method: 'POST', form: { trial: 'available' } });
  f = await openForm(guest);
  slot = f.slots.filter((s) => s.startsWith(`${ids.t2}|`))[3];
  const ok = await book(guest, { stamp: f.stamp, teacher: String(ids.t2), slot, name: 'Тарас', phone: '093 111 22 33', messenger: 'viber', age: '15', goal: 'school', agree: '1' });
  assert.match(ok.location || '', /^\/trial\/done\//, ok.text.slice(0, 200));
  assert.match(plain((await admin.request('/admin/students')).text), /Тарас[\s\S]*?Пробний був/);

  // Учень не може змінити це сам.
  const self = await direct.request(`/admin/users/${id}/trial`, { method: 'POST', form: { trial: 'available' } });
  assert.notEqual(self.location || '', `/admin/students?msg=admin.trialSaved#u-${id}`);
});

test('адмін видає посилання для входу клієнту, який записався без реєстрації', async () => {
  const guest = makeBrowser(site.base);
  const f = await openForm(guest);
  const slot = f.slots.filter((s) => s.startsWith(`${ids.t1}|`))[5];
  const r = await book(guest, { stamp: f.stamp, teacher: String(ids.t1), slot, name: 'Мила', phone: '067 555 44 33', messenger: 'telegram', age: '9', goal: 'school', agree: '1' });
  assert.match(r.location || '', /^\/trial\/done\//, r.text.slice(0, 200));
  const list = (await admin.request('/admin/students')).text;
  const id = Number(list.match(/Мила[\s\S]*?\/admin\/users\/(\d+)\/claim-link/)[1]);
  const res = await admin.request(`/admin/users/${id}/claim-link`, { method: 'POST', form: {} });
  const token = (/\/claim\/([a-f0-9]{48})/.exec(res.text) || [])[1];
  assert.ok(token, 'посилання показано адміну');

  const client = makeBrowser(site.base);
  assert.match(plain((await client.request(`/claim/${token}`)).text), /Вітаємо, Мила/);
  const done = await client.request(`/claim/${token}`, { method: 'POST', form: { email: 'myla@test.ua', password: 'secret123' } });
  assert.match(done.location || '', /^\/dashboard/);
  assert.equal((await client.request(`/claim/${token}`)).status, 404, 'посилання одноразове');
  const fresh = makeBrowser(site.base);
  const login = await fresh.request('/login', { method: 'POST', form: { email: 'myla@test.ua', password: 'secret123' } });
  assert.match(login.location || '', /^\/dashboard/);
  // Це той самий акаунт: пробний урок на місці, кнопки «Посилання для входу» більше немає.
  const after = (await admin.request('/admin/students')).text;
  assert.match(after, new RegExp(`id="u-${id}"[\\s\\S]*?myla@test\\.ua`));
  assert.doesNotMatch(after, new RegExp(`/admin/users/${id}/claim-link`));
  assert.match(plain((await fresh.request('/dashboard')).text), /Олександра|пробн/i);
});
