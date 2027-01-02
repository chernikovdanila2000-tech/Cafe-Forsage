// Пробний урок — лише запис через графік: на головній інструкція, форми заявки немає.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const site = startSite();

before(() => site.ready);
after(() => site.stop());

test('гість бачить кроки запису через кабінет; форми заявки немає', async () => {
  const guest = makeBrowser(site.base);
  const home = (await guest.request('/')).text;
  assert.doesNotMatch(home, /action="\/request"/);
  assert.doesNotMatch(home, /id="quick-trial"/);
  const text = plain(home);
  assert.match(text, /Як записатися на пробний урок/);
  assert.match(text, /Створіть кабінет — це хвилина/);
  assert.match(text, /Оберіть викладача, зручні дату й час/);
  assert.match(text, /Запис — з особистого кабінету/);
  assert.doesNotMatch(text, /Без реєстрації/);
  assert.match(home, /href="\/trial"[^>]*>Записатися на безкоштовний урок/);
  assert.match(home, /data-sticky-cta/, 'на телефоні — кнопка запису внизу екрана');
});

test('учень у кабінеті бачить кнопку «Обрати час»', async () => {
  const b = makeBrowser(site.base);
  await b.request('/register', { method: 'POST', form: { name: 'Оля', email: 'olya@test.ua', phone: '+380501234567', password: 'secret123', agree: '1' } });
  const home = (await b.request('/')).text;
  assert.match(home, /href="\/trial"[^>]*>Обрати час/);
});
