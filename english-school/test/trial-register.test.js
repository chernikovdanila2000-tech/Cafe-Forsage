// Пробний урок — лише з кабінету: гостя ведемо на реєстрацію, а після неї — одразу до вибору часу.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const site = startSite({ ADMIN_EMAIL: 'owner@test.ua', ADMIN_PASSWORD: 'admin-pass-123' });
before(() => site.ready);
after(() => site.stop());

test('без реєстрації записатися на пробний не можна — гостя ведемо на реєстрацію', async () => {
  const guest = makeBrowser(site.base);
  const r = await guest.request('/trial?teacher=5');
  assert.equal(r.status, 302);
  assert.equal(r.location, `/register?next=${encodeURIComponent('/trial?teacher=5')}`);
  const reg = plain((await guest.request(r.location)).text);
  assert.match(reg, /Щоб записатися на безкоштовний пробний урок, створіть кабінет/);
  const post = await guest.request('/trial/book', { method: 'POST', form: { name: 'Гість', phone: '0671234567', age: '20', agree: '1' } });
  assert.match(post.location || '', /^\/register\?next=/);

  await guest.request('/register', { method: 'POST', form: { name: 'Ніна', email: 'nina@test.ua', phone: '+380671112200', password: 'secret123', agree: '1', next: '/trial' } });
  const back = await guest.request('/trial');
  assert.equal(back.status, 302);
  assert.match(back.location, /^\/(schedule\/\d+|dashboard)/);
  assert.doesNotMatch(plain((await guest.request('/')).text), /Без реєстрації/);
});
