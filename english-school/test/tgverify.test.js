// Підтвердження номера через Telegram-бота: посилання t.me/<бот>?start=v_<код> → «Поділитися номером».

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'admin@test.ua', password: 'admin12345' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, PHONE_VERIFY: 'on' });
const browser = () => makeBrowser(site.base);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ip = 1;
const register = (b, name, email, phone) => b.request('/register', {
  method: 'POST', headers: { 'x-forwarded-for': `10.3.0.${ip++}` },
  form: { name, email, phone, password: 'secret123', agree: '1' },
});
async function until(check, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await wait(100); }
  return false;
}

before(async () => {
  await site.ready;
  // До підключення бота реєстрація працює без підтвердження.
  const early = browser();
  const r = await register(early, 'Ранній', 'early@test.ua', '0670000001');
  assert.equal(r.location, '/dashboard?msg=registered');
  const admin = browser();
  await admin.request('/login', { method: 'POST', form: ADMIN });
  const c = await admin.request('/admin/telegram/connect', { method: 'POST', form: { tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc' } });
  assert.match(plain(c.text), /Готово! Перевірте Telegram/);
  assert.ok(site.telegram.sent.some((m) => String(m.chat_id) === '4242'), 'адмін-чат підключено з /start');
});

after(() => site.stop());

test('реєстрація → кнопка Telegram → «Поділитися номером» → кабінет відкрито', async () => {
  const b = browser();
  const r = await register(b, 'Крістіна', 'kris@test.ua', '067 123 45 67');
  assert.match(r.location, /^\/verify-phone/);
  assert.match((await b.request('/dashboard')).location, /^\/verify-phone/);
  const page = (await b.request('/verify-phone')).text;
  assert.match(plain(page), /Підтвердити в Telegram/);
  assert.doesNotMatch(page, /name="code"/, 'без SMS поля для коду немає');
  const token = page.match(/https:\/\/t\.me\/inkwell_test_bot\?start=v_([a-f0-9]+)/)[1];
  assert.equal((await b.request('/verify-phone/status')).text, '{"verified":false}');

  // Учень відкрив бота за посиланням — бот просить поділитися номером.
  site.telegram.push({ chat: { id: 777 }, from: { id: 777 }, text: `/start v_${token}` });
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '777' && m.reply_markup?.keyboard?.[0]?.[0]?.request_contact)));

  // Чужий контакт не приймаємо.
  site.telegram.push({ chat: { id: 777 }, from: { id: 777 }, contact: { phone_number: '+380991112233', user_id: 999 } });
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '777' && /саме свій номер/.test(m.text))));
  assert.equal((await b.request('/verify-phone/status')).text, '{"verified":false}');

  // Свій номер — підтверджено.
  site.telegram.push({ chat: { id: 777 }, from: { id: 777 }, contact: { phone_number: '380671234567', user_id: 777 } });
  assert.ok(await until(async () => (await b.request('/verify-phone/status')).text === '{"verified":true}'));
  assert.ok(site.telegram.sent.some((m) => String(m.chat_id) === '777' && /Номер \+380671234567 підтверджено/.test(m.text)));
  assert.ok(site.telegram.messages.some((m) => m.includes('Номер підтверджено') && m.includes('Крістіна')), 'адмін отримав сповіщення');
  assert.equal((await b.request('/dashboard')).status, 200);
});

test('той самий номер Telegram в іншому акаунті — відмова; старе посилання — підказка', async () => {
  const b = browser();
  await register(b, 'Двійник', 'twin@test.ua', '0509990000');
  const token = (await b.request('/verify-phone')).text.match(/start=v_([a-f0-9]+)/)[1];
  site.telegram.push({ chat: { id: 888 }, from: { id: 888 }, text: `/start v_${token}` });
  await wait(400);
  site.telegram.push({ chat: { id: 888 }, from: { id: 888 }, contact: { phone_number: '+380671234567', user_id: 888 } });
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '888' && /уже підтверджено в іншому акаунті/.test(m.text))));
  assert.equal((await b.request('/verify-phone/status')).text, '{"verified":false}');

  site.telegram.push({ chat: { id: 889 }, from: { id: 889 }, text: '/start v_0123456789abcdef0123456789abcdef' });
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '889' && /Посилання застаріло/.test(m.text))));
});

test('учень, який зареєструвався до підключення бота, працює без підтвердження', async () => {
  const b = browser();
  await b.request('/login', { method: 'POST', form: { email: 'early@test.ua', password: 'secret123' } });
  assert.equal((await b.request('/dashboard')).status, 200);
});

test('заявка на оплату — учню автоматично приходить лист від бота з сумою й привітанням', async () => {
  const b = browser();
  await b.request('/login', { method: 'POST', form: { email: 'kris@test.ua', password: 'secret123' } });
  const r = await b.request('/pay/single', { method: 'POST', form: { contact_method: 'telegram', contact_value: '@kris' } });
  assert.match(r.location, /^\/checkout\/\d+/);
  const id = r.location.split('/').pop();
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '777' && m.text.includes(`№ ${id}`))));
  const letter = site.telegram.sent.find((m) => String(m.chat_id) === '777' && m.text.includes(`№ ${id}`)).text;
  assert.match(letter, /^(Добрий ранок|Добрий день|Добрий вечір), Крістіна! 👋/);
  assert.match(letter, /Разове заняття/);
  assert.match(letter, /До сплати: 350 ₴/);
  assert.ok(await until(() => site.telegram.messages.some((m) => m.includes('Нове замовлення') && m.includes('Учню автоматично надіслано'))));
});

test('учень без чату з ботом підключає Telegram з кабінету — і отримує реквізити', async () => {
  const b = browser();
  await b.request('/login', { method: 'POST', form: { email: 'early@test.ua', password: 'secret123' } });
  const dash = (await b.request('/dashboard')).text;
  assert.match(plain(dash), /Повідомлення в Telegram/);
  const token = dash.match(/https:\/\/t\.me\/inkwell_test_bot\?start=c_([a-f0-9]+)/)[1];
  const r = await b.request('/pay/single', { method: 'POST', form: { contact_method: 'telegram', contact_value: '@early' } });
  const id = r.location.split('/').pop();
  site.telegram.push({ chat: { id: 555 }, from: { id: 555 }, text: `/start c_${token}` });
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '555' && /Готово! Тепер сюди приходитимуть/.test(m.text))));
  // Одразу після підключення бот надсилає реквізити неоплаченої заявки.
  assert.ok(await until(() => site.telegram.sent.some((m) => String(m.chat_id) === '555' && m.text.includes(`№ ${id}`) && m.text.includes('Ранній'))));
  assert.doesNotMatch(plain((await b.request('/dashboard')).text), /Повідомлення в Telegram/, 'кнопка зникає після підключення');
});
