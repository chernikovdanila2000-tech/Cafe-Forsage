// Сторінки напрямів: зміст, ціни, викладачі за віком, обидві мови, sitemap.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const site = startSite({});
before(() => site.ready);
after(() => site.stop());

test('чотири напрями: заголовок, потреби, методика, ціни, FAQ, кнопка запису', async () => {
  const b = makeBrowser(site.base);
  for (const [url, title] of [['/kids', 'Англійська для дітей 5–10 років'], ['/teens', 'Англійська для підлітків 11–16 років'], ['/adults', 'Англійська для дорослих'], ['/nmt', 'Підготовка до НМТ з англійської']]) {
    const r = await b.request(url);
    assert.equal(r.status, 200, url);
    const text = plain(r.text);
    assert.ok(text.includes(title), title);
    for (const s of ['Знайомі ситуації?', 'Як ми навчаємо', 'Приклади матеріалів', 'Прозорі ціни', 'Часті питання', '350 ₴', '2 550 ₴', '270 ₴ / 200 ₴', 'Безкоштовно']) assert.ok(text.replace(/\u00a0/g, ' ').includes(s), `${url}: ${s}`);
    assert.match(r.text, /href="\/trial"/);
    assert.match(r.text, new RegExp(`<meta name="description" content="[^"]{40,}`));
    assert.doesNotMatch(text, /Що кажуть учні/, 'відгуків немає — блок не показується');
  }
  assert.match(plain((await b.request('/nmt')).text), /Чи гарантуєте бал\? Ні/);
});

test('англійська версія й sitemap', async () => {
  const b = makeBrowser(site.base);
  await b.request('/lang/en');
  assert.match(plain((await b.request('/kids')).text), /English for kids aged 5–10/);
  assert.match(plain((await b.request('/nmt')).text), /NMT English exam preparation/);
  const map = (await b.request('/sitemap.xml')).text;
  for (const p of ['/kids', '/teens', '/adults', '/nmt', '/teachers', '/trial']) assert.match(map, new RegExp(`<loc>[^<]+${p}</loc>`));
});

test('SEO: ?lang=en, hreflang, canonical, JSON-LD без рейтингів, robots закриває приватні сторінки', async () => {
  const b = makeBrowser(site.base);
  const en = await b.request('/kids?lang=en');
  assert.match(en.text, /<html lang="en">/);
  assert.match(en.text, /<link rel="canonical" href="[^"]+\/kids\?lang=en">/);
  assert.match(en.text, /hreflang="uk" href="[^"]+\/kids"/);
  assert.match(en.text, /hreflang="en" href="[^"]+\/kids\?lang=en"/);
  const home = (await makeBrowser(site.base).request('/')).text;
  const ld = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(ld['@type'], 'EducationalOrganization');
  assert.ok(!('aggregateRating' in ld) && !('review' in ld), 'жодних вигаданих рейтингів');
  const robots = (await b.request('/robots.txt')).text;
  for (const p of ['/admin', '/progress/s/', '/trial/done/', '/checkout/']) assert.ok(robots.includes(`Disallow: ${p}`), p);
  assert.match((await b.request('/sitemap.xml')).text, /hreflang="en" href="[^"]+\/nmt\?lang=en"/);
});
