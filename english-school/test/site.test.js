// Повна перевірка сайту: запускає сервер із порожньою базою та фальшивим Telegram
// і проходить шлях відвідувача, учня й адміністратора. Запуск: npm test

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startSite, makeBrowser, plain, checkout } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, DEMO_PAYMENTS: 'true' });
const { telegram } = site;
let BASE;
let browser;

before(async () => {
  await site.ready;
  BASE = site.base;
  browser = () => makeBrowser(BASE);
});

after(() => site.stop());

const tick = () => new Promise((r) => setTimeout(r, 150));

test('головна сторінка: ціни, тексти, мета-теги', async () => {
  const b = browser();
  const { status, text } = await b.request('/');
  assert.equal(status, 200);
  const page = plain(text);
  assert.match(page, /Англійська, яку ви нарешті зрозумієте та полюбите/);
  assert.match(page, /350 ₴/);
  assert.match(page, /2\s550 ₴/, 'абонемент 8 занять — 2 550 ₴');
  assert.match(page, /2\s800 ₴/, 'без абонемента 8 × 350 = 2 800 ₴');
  assert.match(page, /Дешевше, ніж 8 разових занять/);
  assert.match(page, /Економія 250 ₴/);
  assert.match(page, /Вигідно −250 ₴/);
  assert.match(page, /Шкільна програма/);
  // Заняття триває 55 хвилин, пробний урок — 30 і безкоштовно.
  assert.match(page, /Індивідуальне заняття 55 хв 350 ₴/);
  assert.match(page, /350 ₴ \/ 55 хв/);
  assert.match(page, /8 занять по 55 хв — 2 на тиждень/);
  assert.match(page, /Пробний урок 0 ₴ \/ 30 хв/);
  assert.match(page, /Пробний урок 30 хв · рівень і план Безкоштовно/);
  assert.match(page, /У парі \/ у групі з людини за заняття 270 ₴ \/ 200 ₴/);
  assert.match(page, /Як проходять наші уроки/);
  assert.doesNotMatch(page, /консультац/i);
  assert.doesNotMatch(page, /60 хв/);
  assert.match(plain((await b.request('/offer')).text), /тривалістю 55 хвилин/);
  assert.match(text, /<html lang="uk">/);
  assert.match(text, /og:image" content="http:\/\/127\.0\.0\.1:\d+\/og\.png"/);
  // Порожні розділи не показуються, вигаданих людей немає.
  assert.doesNotMatch(text, /id="teachers"/);
  assert.doesNotMatch(text, /id="reviews"/);
  // Без налаштувань аналітики скриптів пікселя немає.
  assert.doesNotMatch(text, /fbq\(/);
});

test('англійська версія', async () => {
  const b = browser();
  const r = await b.request('/lang/en', { headers: { referer: `${BASE}/` } });
  assert.equal(r.location, '/');
  const { text } = await b.request('/');
  assert.match(text, /<html lang="en">/);
  assert.match(plain(text), /English you’ll finally understand and enjoy/);
});

test('службові адреси', async () => {
  const b = browser();
  const health = JSON.parse((await b.request('/health')).text);
  assert.equal(health.ok, true);
  assert.match((await b.request('/robots.txt')).text, /Disallow: \/admin/);
  assert.match((await b.request('/sitemap.xml')).text, /<loc>http:\/\/127\.0\.0\.1:\d+\/offer<\/loc>/);
  assert.equal((await b.request('/og.png')).status, 200);
  assert.equal((await b.request('/favicon.svg')).status, 200);
  assert.equal((await b.request('/nema-takoi')).status, 404);
  assert.equal((await b.request('/uploads/nema.jpg')).status, 404);
  assert.match(plain((await b.request('/offer')).text), /Публічний договір/);
  assert.match(plain((await b.request('/privacy')).text), /Політика конфіденційності/);
});

test('заявка на консультацію з utm-міткою → сторінка «Дякуємо» й сповіщення', async () => {
  const b = browser();
  await b.request('/?utm_source=instagram&utm_campaign=start');
  const r = await b.request('/request', { method: 'POST', form: { name: 'Оксана', contact: '+380671112233', message: 'для школи' } });
  assert.equal(r.status, 302);
  assert.equal(r.location, '/thanks');
  assert.match(plain((await b.request('/thanks')).text), /заявку отримано/);
  // Бот (заповнене приховане поле) — заявка не зберігається.
  await b.request('/request', { method: 'POST', form: { name: 'bot', contact: 'bot', website: 'spam' } });
});

test('реєстрація: перевірки й успіх', async () => {
  const b = browser();
  const base = { name: 'Тарас Шевченко', email: 'Taras@Test.UA', phone: '+380 50 111 22 33', password: 'secret123', agree: '1' };
  const noAgree = await b.request('/register', { method: 'POST', form: { ...base, agree: '' } });
  assert.equal(noAgree.status, 400);
  assert.match(plain(noAgree.text), /погодьтеся з умовами оферти/);
  const shortPass = await b.request('/register', { method: 'POST', form: { ...base, password: '123' } });
  assert.match(plain(shortPass.text), /не коротшим за 8 символів/);
  const noPhone = await b.request('/register', { method: 'POST', form: { ...base, phone: '12' } });
  assert.match(plain(noPhone.text), /Вкажіть телефон/);

  const ok = await b.request('/register', { method: 'POST', form: base });
  assert.equal(ok.location, '/dashboard?msg=registered');
  const dash = await b.request('/dashboard?msg=registered');
  assert.match(plain(dash.text), /Вітаємо, Тарас!/);
  assert.match(plain(dash.text), /Оплачених занять поки немає/);

  const dup = await browser().request('/register', { method: 'POST', form: { ...base, email: 'taras@test.ua' } });
  assert.equal(dup.status, 400);
  assert.match(plain(dup.text), /email уже існує/);
});

test('вхід: email без урахування регістру, неправильний пароль, вихід', async () => {
  const b = browser();
  const bad = await b.request('/login', { method: 'POST', form: { email: 'taras@test.ua', password: 'wrong-pass' } });
  assert.equal(bad.status, 401);
  const ok = await b.request('/login', { method: 'POST', form: { email: '  TARAS@test.ua ', password: 'secret123' } });
  assert.equal(ok.location, '/dashboard');
  assert.equal((await b.request('/dashboard')).status, 200);
  await b.request('/logout', { method: 'POST' });
  const after = await b.request('/dashboard');
  assert.match(after.location, /^\/login/);
});

test('оплата для незалогіненого веде на вхід і повертає на оплату після реєстрації', async () => {
  const b = browser();
  const r = await b.request('/pay/monthly');
  assert.equal(r.location, '/login?msg=login_required&next=%2Fpay%2Fmonthly');
  const reg = await b.request('/register', {
    method: 'POST',
    form: { name: 'Ірина', email: 'iryna@test.ua', phone: '0501234567', password: 'secret123', agree: '1', next: '/pay/monthly' },
  });
  assert.equal(reg.location, '/pay/monthly');
  // Спершу — питання, де зв'язатися; без месенджера замовлення не створюється.
  const form = (await b.request('/pay/monthly')).text;
  assert.match(plain(form), /Де з вами зручніше зв'язатися\?/);
  assert.match(form, /name="contact_method" value="viber"/);
  const empty = await b.request('/pay/monthly', { method: 'POST', form: { contact_method: 'telegram', contact_value: ' ' } });
  assert.equal(empty.status, 400);
  assert.match(plain(empty.text), /Оберіть месенджер і вкажіть нік або номер/);
  const bad = await b.request('/pay/monthly', { method: 'POST', form: { contact_method: 'fax', contact_value: '123' } });
  assert.equal(bad.status, 400);
  const page = (await checkout(b, 'monthly', { contact_method: 'viber', contact_value: '+380501234567' })).text;
  const summary = plain(page);
  assert.match(summary, /Зв'язок Viber: \+380501234567/);
  assert.match(summary, /Абонемент: 8 занять/);
  assert.match(summary, /2\s550 ₴/);
  assert.match(summary, /Економія 250 ₴/);
});

let adminBrowser;

test('адмін: вхід, огляд, чекліст, заявка з джерелом', async () => {
  adminBrowser = browser();
  const login = await adminBrowser.request('/login', { method: 'POST', form: ADMIN });
  assert.equal(login.location, '/admin');
  const overview = plain((await adminBrowser.request('/admin')).text);
  assert.match(overview, /Готовність до запуску/);
  assert.match(overview, /Сповіщення в Telegram/);
  const requests = plain((await adminBrowser.request('/admin/requests')).text);
  assert.match(requests, /Оксана/);
  assert.match(requests, /instagram \/ start/);
  assert.doesNotMatch(requests, /bot bot/);
  // Учень не має доступу до адмінки.
  const student = browser();
  await student.request('/login', { method: 'POST', form: { email: 'taras@test.ua', password: 'secret123' } });
  const denied = await student.request('/admin');
  assert.equal(denied.status, 403);
  assert.match(plain(denied.text), /Це сторінка адміністратора/);
  assert.equal((await student.request('/admin/requests')).status, 404);
  const out = await student.request('/logout', { method: 'POST', form: { next: '/login?next=%2Fadmin' } });
  assert.equal(out.location, '/login?next=%2Fadmin');
  await student.request('/login', { method: 'POST', form: { email: 'taras@test.ua', password: 'secret123' } });
  assert.equal((await student.request('/admin/settings', { method: 'POST', form: { lessonPrice: '1' } })).status, 404);
});

test('адмін: налаштування, перевірка полів, ціни одразу на сайті', async () => {
  const bad = await adminBrowser.request('/admin/settings', { method: 'POST', form: { lessonPrice: 'abc', packageLessons: '8', packagePrice: '2550' } });
  assert.equal(bad.status, 400);
  assert.match(plain(bad.text), /Ціна заняття/);

  const form = {
    phone: '+380 67 000 11 22', email: 'hello@inkwell.academy', telegram: '@inkwell_academy', instagram: 'inkwell.academy',
    lessonPrice: '500', packageLessons: '8', packagePrice: '2550',
    paymentUrl: '', paymentDetails: 'IBAN UA00 0000 0000 0000 0000 0000 0000 0\nФОП Тест',
    legalSeller: 'ФОП Тестовий Тест Тестович', legalTaxId: '1234567890', legalAddress: 'м. Київ',
    siteUrl: 'https://inkwell.academy/', metaPixelId: '123456789012345', gaId: 'G-TEST1234', adsPurchase: 'AW-1234567890/PurchLabel_1', adsLead: 'AW-1234567890/LeadLabel-2', tgBotToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ_abc',
  };
  const ok = await adminBrowser.request('/admin/settings', { method: 'POST', form });
  assert.equal(ok.location, '/admin/settings?msg=admin.saved');
  assert.match(plain((await adminBrowser.request('/admin/settings')).text), /\{amount\}, \{payment\}, \{product\}, \{email\}/, 'підказка з дужками не зламалася');

  const home = await browser().request('/');
  const page = plain(home.text);
  assert.match(page, /500 ₴/);
  assert.match(page, /4\s000 ₴/, 'без абонемента 8 × 500');
  assert.match(page, /Економія 1\s450 ₴/, 'абонемент 2 550 ₴ замість 4 000 ₴');
  assert.match(home.text, /fbq\('init',"123456789012345"\)/, 'код пікселя є, але запускається лише після згоди');
  assert.match(home.text, /googletagmanager\.com\/gtag\/js\?id=G-TEST1234/);
  assert.match(home.text, /googletagmanager\.com\/gtm\.js\?id=GTM-5LL24D4F/, 'тег Google Ads за замовчуванням');
  assert.equal((home.text.match(/function gtag/g) || []).length, 1, 'gtag оголошено один раз');
  assert.match(home.text, /gtag\/js\?id=AW-1234567890/, 'тег Google Ads із конверсій');
  assert.doesNotMatch(home.text, /'conversion'/, 'на головній конверсії немає');
  const thanks = (await browser().request('/thanks')).text;
  assert.doesNotMatch(thanks, /'conversion'/, 'Lead — лише після успішного запису на пробний');
  // Згода: до неї Google працює в режимі «denied», піксель Meta не запускається; банер є.
  assert.match(home.text, /gtag\('consent','default',\{"ad_storage":"denied"/);
  assert.doesNotMatch(home.text, /inkPixel\(\);<\/script>/);
  assert.match(home.text, /data-consent-set="all"/);
  const agreed = browser();
  agreed.jar.set('consent', 'all');
  const withConsent = (await agreed.request('/')).text;
  assert.match(withConsent, /gtag\('consent','default',\{"ad_storage":"granted"/);
  assert.match(withConsent, /inkPixel\(\);<\/script>/);
  assert.match(withConsent, /data-consent hidden/);
  const badAds = await adminBrowser.request('/admin/settings', { method: 'POST', form: { ...form, adsPurchase: 'AW-123 label' } });
  assert.notEqual(badAds.location, '/admin/settings?msg=admin.saved');
  assert.match(home.text, /https:\/\/t\.me\/inkwell_academy/);
  assert.match(home.text, /https:\/\/instagram\.com\/inkwell\.academy/);
  assert.match(home.text, /og:image" content="https:\/\/inkwell\.academy\/og\.png"/);
  assert.match(plain((await browser().request('/offer')).text), /ФОП Тестовий Тест Тестович/);
  assert.match(plain((await browser().request('/privacy')).text), /Meta Pixel/);

  // Повертаємо базову ціну 350 ₴ для наступних перевірок.
  await adminBrowser.request('/admin/settings', { method: 'POST', form: { ...form, lessonPrice: '350' } });
});

test('адмін: підключення Telegram і сповіщення', async () => {
  const connect = await adminBrowser.request('/admin/telegram/connect', { method: 'POST' });
  assert.match(plain(connect.text), /Готово! Перевірте Telegram/);
  telegram.messages.length = 0;
  await browser().request('/request', { method: 'POST', form: { name: 'Петро', contact: '@petro_ua' } });
  await tick();
  assert.ok(telegram.messages.some((m) => m.includes('Нова заявка') && m.includes('Петро')), 'сповіщення про заявку');
});

test('оплата: замовлення без дублів, адмін підтверджує, заняття списуються', async () => {
  const b = browser();
  await b.request('/register', { method: 'POST', form: { name: 'Марія', email: 'maria@test.ua', phone: '+380631112233', password: 'secret123', agree: '1' } });
  telegram.messages.length = 0;

  // DEMO_PAYMENTS увімкнено в тесті, тож спершу перевіряємо демо-шлях на окремому учні.
  const page = plain((await checkout(b, 'monthly')).text);
  assert.match(page, /2\s550 ₴/);
  await tick();
  assert.ok(telegram.messages.some((m) => m.includes('Нове замовлення') && m.includes('Telegram: @student')), 'сповіщення про замовлення з контактом');
  assert.match(plain((await adminBrowser.request('/admin/orders')).text), /Telegram: @student/);
  // Наступного разу месенджер уже підставлений.
  assert.match((await b.request('/pay/single')).text, /value="@student"/);

  // Повторне відкриття оплати не створює дубль замовлення.
  await checkout(b, 'monthly');
  const orders = plain((await adminBrowser.request('/admin/orders')).text);
  assert.equal((orders.match(/maria@test\.ua/g) || []).length, 1);

  const orderId = Number((await adminBrowser.request('/admin/orders')).text.match(/\/admin\/orders\/(\d+)\/confirm/)[1]);
  await adminBrowser.request(`/admin/orders/${orderId}/confirm`, { method: 'POST' });
  await tick();
  assert.ok(telegram.messages.some((m) => m.includes('Оплачено')), 'сповіщення про оплату');
  // Повторне підтвердження нічого не змінює.
  await adminBrowser.request(`/admin/orders/${orderId}/confirm`, { method: 'POST' });

  let dash = (await b.request('/dashboard')).text;
  assert.match(dash, /balance-num">8</);

  const studentsPage = (await adminBrowser.request('/admin/students')).text;
  const userId = Number(studentsPage.match(/maria@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/held/)[1]);
  await adminBrowser.request(`/admin/users/${userId}/held`, { method: 'POST' });
  await adminBrowser.request(`/admin/users/${userId}/held`, { method: 'POST' });
  dash = (await b.request('/dashboard')).text;
  assert.match(dash, /balance-num">6</);
  await adminBrowser.request(`/admin/users/${userId}/undo`, { method: 'POST' });
  dash = (await b.request('/dashboard')).text;
  assert.match(dash, /balance-num">7</);
});

test('демо-оплата працює лише для власного замовлення', async () => {
  const a = browser();
  await a.request('/register', { method: 'POST', form: { name: 'Андрій', email: 'andrii@test.ua', phone: '+380671234567', password: 'secret123', agree: '1' } });
  const page = (await checkout(a, 'single')).text;
  const orderId = page.match(/\/pay\/demo\/(\d+)/)[1];
  const stranger = browser();
  await stranger.request('/login', { method: 'POST', form: { email: 'taras@test.ua', password: 'secret123' } });
  assert.equal((await stranger.request(`/pay/demo/${orderId}`, { method: 'POST' })).status, 404);
  const paid = await a.request(`/pay/demo/${orderId}`, { method: 'POST' });
  assert.equal(paid.location, '/dashboard?msg=paid');
  assert.match((await a.request('/dashboard')).text, /balance-num">1</);
});

test('адмін: скидання пароля учня', async () => {
  const page = (await adminBrowser.request('/admin/students')).text;
  const userId = page.match(/taras@test\.ua[\s\S]*?\/admin\/users\/(\d+)\/reset/)[1];
  const reset = plain((await adminBrowser.request(`/admin/users/${userId}/reset`, { method: 'POST' })).text);
  const password = reset.match(/taras@test\.ua: (\S+) —/)[1];
  const b = browser();
  assert.equal((await b.request('/login', { method: 'POST', form: { email: 'taras@test.ua', password: 'secret123' } })).status, 401);
  assert.equal((await b.request('/login', { method: 'POST', form: { email: 'taras@test.ua', password } })).location, '/dashboard');
});

test('адмін: викладач із фото та відгук з\'являються на сайті', async () => {
  const png = fs.readFileSync(path.join(__dirname, '..', 'public', 'apple-touch-icon.png'));
  const fd = new FormData();
  fd.append('name', 'Олена Іваненко');
  fd.append('role', 'CELTA · 6 років досвіду');
  fd.append('about', 'Займається з дітьми й дорослими.');
  fd.append('photo', new Blob([png], { type: 'image/png' }), 'photo.png');
  const cookie = [...adminBrowser.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const res = await fetch(`${BASE}/admin/teachers`, { method: 'POST', body: fd, headers: { cookie }, redirect: 'manual' });
  assert.equal(res.status, 302);

  await adminBrowser.request('/admin/reviews', { method: 'POST', form: { name: 'Марія, 16 років', text: 'Нарешті перестала боятися говорити!' } });

  const home = (await browser().request('/')).text;
  assert.match(home, /id="teachers"/);
  assert.match(plain(home), /Олена Іваненко/);
  const photo = home.match(/src="(\/uploads\/[a-f0-9]+\.png)"/)[1];
  assert.equal((await browser().request(photo)).status, 200);
  assert.match(plain(home), /Нарешті перестала боятися говорити!/);

  // Не-зображення відхиляється.
  const fd2 = new FormData();
  fd2.append('name', 'Тест');
  fd2.append('photo', new Blob(['<script>'], { type: 'text/html' }), 'x.html');
  await fetch(`${BASE}/admin/teachers`, { method: 'POST', body: fd2, headers: { cookie }, redirect: 'manual' });
  const uploads = fs.readdirSync(path.join(site.dir, 'uploads'));
  assert.ok(uploads.every((f) => /\.(png|jpg|webp)$/.test(f)));
});

test('захист від XSS у заявках', async () => {
  await browser().request('/request', { method: 'POST', form: { name: '<script>alert(1)</script>', contact: '+380500000000' } });
  const page = (await adminBrowser.request('/admin/requests')).text;
  assert.doesNotMatch(page, /<script>alert\(1\)<\/script>/);
  assert.match(page, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('обмеження спроб входу', async () => {
  const b = browser();
  let last;
  for (let i = 0; i < 12; i++) last = await b.request('/login', { method: 'POST', form: { email: 'x@test.ua', password: 'nope' } });
  assert.equal(last.status, 429);
});

test('абонементи на 4, 12 і 16 занять: ціни, оплата, зарахування', async () => {
  const page = plain((await browser().request('/')).text);
  assert.match(page, /Абонемент: 4 заняття −100 ₴ 1\s300 ₴ 1\s400 ₴/);
  assert.match(page, /Абонемент: 12 занять −300 ₴ 3\s900 ₴ 4\s200 ₴/);
  assert.match(page, /Абонемент: 16 занять −500 ₴ 5\s100 ₴ 5\s600 ₴/);
  assert.match(plain((await browser().request('/offer')).text), /Абонемент на 16 занять по 55 хв — 5\s100 грн/);

  const b = browser();
  await b.request('/register', { method: 'POST', headers: { 'x-forwarded-for': '10.2.0.1' }, form: { name: 'Нік', email: 'nik@test.ua', phone: '+380671230016', password: 'secret123', agree: '1' } });
  assert.equal((await b.request('/pay/constructor')).status, 404);
  const pageCheckout = (await checkout(b, 'pack16')).text;
  assert.match(plain(pageCheckout), /Абонемент: 16 занять/);
  assert.match(plain(pageCheckout), /5\s100 ₴/);
  assert.match(plain(pageCheckout), /Економія 500 ₴/);
  const orderId = pageCheckout.match(/\/pay\/demo\/(\d+)/)[1];
  await b.request(`/pay/demo/${orderId}`, { method: 'POST' });
  assert.match((await b.request('/dashboard')).text, /balance-num">16</);
});

test('адвент-календар: сторінка, ціна з налаштувань, кнопки', async () => {
  const page = await browser().request('/advent');
  assert.equal(page.status, 200);
  const text = plain(page.text);
  assert.match(text, /Новорічний адвент-календар англійської/);
  assert.match(text, /для учнів Inkwell Academy — безкоштовно/);
  assert.match(text, /\d+ грн за один календар/);
  assert.match(page.text, /https:\/\/t\.me\/\w+\?text=%D0%90%D0%94/);
  assert.match(page.text, /claude\.ai\/artifact\/SjSbRtcYChRKM8kxZiHd1a/);
  assert.match(page.text, /claude\.ai\/artifact\/Nab622fLGZw3uYBJspmU2V/);
});
