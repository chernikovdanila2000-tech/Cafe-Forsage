// Викладачі: роль, призначення, вибір учнем (з фото), «Заняття проведено». Чату на сайті немає.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startSite, makeBrowser, plain, checkout } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });
let browser;
let admin;
let teacher;
let teacher2;
let student;
let stranger;
const ids = {};

const cookie = (b) => [...b.jar].map(([k, v]) => `${k}=${v}`).join('; ');

async function register(b, name, email) {
  await b.request('/register', { method: 'POST', form: { name, email, phone: '+380501234567', password: 'secret123', agree: '1' } });
}

async function addCard(fields, withPhoto) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (withPhoto) {
    const png = fs.readFileSync(path.join(__dirname, '..', 'public', 'apple-touch-icon.png'));
    fd.append('photo', new Blob([png], { type: 'image/png' }), 'photo.png');
  }
  await fetch(`${site.base}/admin/teachers`, { method: 'POST', body: fd, headers: { cookie: cookie(admin) }, redirect: 'manual' });
}

before(async () => {
  await site.ready;
  browser = () => makeBrowser(site.base);
  admin = browser();
  teacher = browser();
  teacher2 = browser();
  student = browser();
  stranger = browser();
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await register(teacher, 'Олександра', 'teacher@test.ua');
  await register(teacher2, 'Ірина Нова', 'teacher2@test.ua');
  await register(student, 'Максим Учень', 'student@test.ua');
  await register(stranger, 'Чужий Учень', 'stranger@test.ua');
  const page = (await admin.request('/admin/students')).text;
  for (const [key, email] of [['teacher', 'teacher@test.ua'], ['teacher2', 'teacher2@test.ua'], ['student', 'student@test.ua'], ['stranger', 'stranger@test.ua']]) {
    ids[key] = Number(page.match(new RegExp(`${email.replace('.', '\\.')}[\\s\\S]*?/admin/users/(\\d+)/(?:teacher|role)`))[1]);
  }
});

after(() => site.stop());

test('чату на сайті більше немає', async () => {
  for (const url of ['/chat', `/chat/${ids.student}`, '/files/1', '/admin/chats']) {
    assert.equal((await admin.request(url)).status, 404, url);
  }
  assert.doesNotMatch((await student.request('/dashboard')).text, /href="\/chat/);
});

test('поки немає викладачів, блоку вибору немає', async () => {
  assert.doesNotMatch(plain((await student.request('/dashboard')).text), /Оберіть свого викладача/);
  assert.equal((await teacher.request('/teacher')).status, 404);
});

test('адмін робить викладачами; учень бачить їх з аватаркою', async () => {
  await admin.request(`/admin/users/${ids.teacher}/role`, { method: 'POST', form: { teacher: '1' } });
  await admin.request(`/admin/users/${ids.teacher2}/role`, { method: 'POST', form: { teacher: '1' } });
  // Картка з тим самим ім'ям, що й акаунт, — фото підтягується без ручного зв'язування.
  await addCard({ name: 'Олександра', role: 'CELTA', about: 'Займається з дітьми й дорослими.' }, true);
  // Картка з іншим ім'ям, пов'язана вручну.
  await addCard({ name: 'Ірина (IELTS)', role: 'IELTS 8.0', user_id: String(ids.teacher2) }, true);

  const dash = (await student.request('/dashboard')).text;
  assert.match(plain(dash), /Оберіть свого викладача/);
  assert.match(plain(dash), /Олександра CELTA Займається з дітьми й дорослими\./);
  assert.match(plain(dash), /Ірина \(IELTS\) IELTS 8\.0/);
  assert.equal((dash.match(/choose-card[\s\S]*?<img class="avatar avatar-photo" src="\/uploads\/[a-f0-9]+\.png"/g) || []).length, 2, 'в обох — фото');

  const relogin = browser();
  const r = await relogin.request('/login', { method: 'POST', form: { email: 'teacher@test.ua', password: 'secret123' } });
  assert.equal(r.location, '/teacher');
});

test('учень обирає викладача й може змінити; Telegram отримує сповіщення', async () => {
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
  site.telegram.messages.length = 0;

  await student.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.stranger) } });
  assert.match(plain((await student.request('/dashboard')).text), /Оберіть свого викладача/, 'звичайного учня обрати не можна');

  const chose = await student.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  assert.equal(chose.location, '/dashboard?msg=teacher_chosen');
  const dash = (await student.request('/dashboard?msg=teacher_chosen')).text;
  assert.match(plain(dash), /Викладач побачить вас у своєму списку учнів/);
  assert.match(dash, /teacher-card[\s\S]*?avatar-photo[\s\S]*?Олександра/);
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes('Учень обрав викладача') && m.includes('Максим Учень')));

  assert.match(plain((await teacher.request('/teacher')).text), /Максим Учень/);
  await student.request('/choose-teacher', { method: 'POST', form: { teacher_id: String(ids.teacher2) } });
  assert.doesNotMatch(plain((await teacher.request('/teacher')).text), /Максим Учень/);
  assert.match(plain((await teacher2.request('/teacher')).text), /Максим Учень/);
});

test('адмін призначає викладача вручну', async () => {
  await admin.request(`/admin/users/${ids.stranger}/teacher`, { method: 'POST', form: { teacher_id: String(ids.teacher) } });
  assert.match(plain((await teacher.request('/teacher')).text), /Чужий Учень/);
  assert.match(plain((await stranger.request('/dashboard')).text), /Ваш викладач Олександра/);
});

test('викладач відмічає заняття лише своїм учням', async () => {
  for (const b of [student, stranger]) {
    const order = (await checkout(b, 'single')).text.match(/№ (\d+)/)[1];
    await admin.request(`/admin/orders/${order}/confirm`, { method: 'POST' });
  }
  // Максим — учень teacher2, тож teacher не може списати йому заняття.
  await teacher.request(`/teacher/students/${ids.student}/held`, { method: 'POST' });
  assert.match((await student.request('/dashboard')).text, /balance-num">1</);
  await teacher2.request(`/teacher/students/${ids.student}/held`, { method: 'POST' });
  assert.match((await student.request('/dashboard')).text, /balance-num">0</);
});

test('зняття ролі викладача прибирає призначення', async () => {
  await admin.request(`/admin/users/${ids.teacher}/role`, { method: 'POST', form: { teacher: '0' } });
  assert.equal((await teacher.request('/teacher')).status, 404);
  assert.doesNotMatch(plain((await stranger.request('/dashboard')).text), /Ваш викладач Олександра/);
});

test('відгуки про викладача: кнопка під карткою, окрема сторінка, додавання в адмінці', async () => {
  const home = (await stranger.request('/')).text;
  const links = [...home.matchAll(/href="\/teachers\/(\d+)\/reviews"/g)].map((m) => Number(m[1]));
  assert.equal(links.length, 2, 'кнопка «Відгуки» під кожним викладачем');
  const [first, second] = links;
  assert.match(plain((await stranger.request(`/teachers/${first}/reviews`)).text), /Відгуків поки немає/);

  const form = (await admin.request('/admin/reviews')).text;
  assert.match(form, new RegExp(`<option value="${first}">Олександра</option>`));
  await admin.request('/admin/reviews', { method: 'POST', form: { name: 'Марія, 16 років', text: 'Найкращі уроки!', teacher: String(first) } });
  await admin.request('/admin/reviews', { method: 'POST', form: { name: 'Олег', text: 'Чудова школа.', teacher: '' } });

  const page = plain((await stranger.request(`/teachers/${first}/reviews`)).text);
  assert.match(page, /Олександра/);
  assert.match(page, /Найкращі уроки! — Марія, 16 років/);
  assert.doesNotMatch(page, /Чудова школа/);
  assert.doesNotMatch(plain((await stranger.request(`/teachers/${second}/reviews`)).text), /Найкращі уроки/);
  assert.match((await stranger.request('/')).text, new RegExp(`/teachers/${first}/reviews">[\\s\\S]*?count-badge">1<`));
  assert.equal((await stranger.request('/teachers/9999/reviews')).status, 404);
});

test('учень сам пише відгук; на сайті він з’являється після перевірки', async () => {
  const card = Number((await stranger.request('/')).text.match(/href="\/teachers\/(\d+)\/reviews"/)[1]);
  const guest = makeBrowser(site.base);
  assert.match(plain((await guest.request(`/teachers/${card}/reviews`)).text), /увійдіть у свій акаунт/);
  assert.match((await guest.request(`/teachers/${card}/reviews`, { method: 'POST', form: { text: 'Дуже класні уроки, дякую!' } })).location, /^\/login/);

  const short = await stranger.request(`/teachers/${card}/reviews`, { method: 'POST', form: { name: 'Чужий', text: 'ок' } });
  assert.match(short.location, /msg=review_short/);
  const sent = await stranger.request(`/teachers/${card}/reviews`, { method: 'POST', form: { name: 'Андрій, 14 років', text: 'Уроки цікаві, нарешті не боюся говорити.' } });
  assert.match(sent.location, /msg=review_sent/);
  assert.doesNotMatch(plain((await guest.request(`/teachers/${card}/reviews`)).text), /нарешті не боюся/, 'до перевірки не видно');
  assert.match(plain((await stranger.request(`/teachers/${card}/reviews`)).text), /відгук отримано/);
  assert.match((await stranger.request(`/teachers/${card}/reviews`, { method: 'POST', form: { text: 'Ще один відгук від мене.' } })).location, /msg=review_wait/);

  const adminPage = (await admin.request('/admin/reviews')).text;
  assert.match(plain(adminPage), /Чекає перевірки/);
  const id = adminPage.match(/\/admin\/reviews\/(\d+)\/publish/)[1];
  await admin.request(`/admin/reviews/${id}/publish`, { method: 'POST' });
  assert.match(plain((await guest.request(`/teachers/${card}/reviews`)).text), /нарешті не боюся говорити\. — Андрій, 14 років/);
});

test('«Пробний урок безкоштовно»: реєстрація, потім одразу сторінка запису', async () => {
  const guest = makeBrowser(site.base);
  const home = (await guest.request('/')).text;
  assert.doesNotMatch(home, /action="\/request"/, 'форми заявки немає — лише запис через графік');
  assert.match(home, /href="\/trial"/, 'і посилання на самостійний запис через графік');
  const wizard = await guest.request('/trial');
  assert.equal(wizard.status, 200, 'гість бачить запис на пробний без реєстрації');
  assert.match(wizard.text, /action="\/trial\/book"/);
  const reg = await guest.request('/register', { method: 'POST', form: { name: 'Новий Гість', email: 'guest-trial@test.ua', phone: '+380501112244', password: 'secret123', agree: '1', next: '/trial?msg=registered' } });
  assert.equal(reg.location, '/trial?msg=registered');
  const go = (await guest.request('/trial?msg=registered')).location;
  assert.match(go, /^\/(schedule\/\d+\?msg=registered|dashboard\?msg=registered#trial-book)$/);
});
