// Коротка форма на головній: заявка на пробний без реєстрації приходить в адмінку й Telegram.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });

before(async () => {
  await site.ready;
  // Підключаємо бота сповіщень (у тестах Telegram підроблений).
  const admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await admin.request('/admin/settings', { method: 'POST', form: { lessonPrice: '350', packageLessons: '8', packagePrice: '2550', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  await admin.request('/admin/telegram/connect', { method: 'POST' });
});
after(() => site.stop());

test('гість бачить коротку форму й записується без реєстрації', async () => {
  const guest = makeBrowser(site.base);
  const home = (await guest.request('/')).text;
  assert.match(home, /id="quick-trial"/);
  assert.match(home, /class="btn btn-dark" href="#trial"/, 'кнопка в шапці веде до форми');

  site.telegram.messages.length = 0;
  const r = await guest.request('/request', { method: 'POST', form: { name: 'Ірина', contact: '@irina', level: 'A2', message: 'IELTS' } });
  assert.equal(r.location, '/thanks');
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(site.telegram.messages.some((m) => m.includes('Ірина') && m.includes('@irina') && m.includes('Ваш рівень: A2') && m.includes('IELTS')));

  const admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
  assert.match(plain((await admin.request('/admin/requests')).text), /Ірина.*@irina/);
});

test('бот, що заповнив приховане поле, заявку не створює', async () => {
  const bot = makeBrowser(site.base);
  site.telegram.messages.length = 0;
  await bot.request('/request', { method: 'POST', form: { name: 'Spam', contact: 'x', website: 'http://spam' } });
  await new Promise((res) => setTimeout(res, 200));
  assert.ok(!site.telegram.messages.some((m) => m.includes('Spam')));
});

test('учень у кабінеті й далі бачить запис через графік', async () => {
  const b = makeBrowser(site.base);
  await b.request('/register', { method: 'POST', form: { name: 'Оля', email: 'olya@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  const home = (await b.request('/')).text;
  assert.doesNotMatch(home, /id="quick-trial"/);
  assert.match(home, /href="\/trial"/);
});
