// Сторінки напрямів: зміст, ціни, викладачі за віком, обидві мови, sitemap.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const site = startSite({});
before(() => site.ready);
after(() => site.stop());

test('вкладок напрямів немає: ні на головній, ні окремих сторінок, ні фільтрів за віком', async () => {
  const b = makeBrowser(site.base);
  const home = plain((await b.request('/')).text);
  assert.doesNotMatch(home, /Оберіть свій напрям|Для підлітків|Для дорослих/);
  for (const url of ['/kids', '/teens', '/adults', '/nmt']) assert.deepEqual([(await b.request(url)).status, (await b.request(url)).location], [301, '/'], url);
  const teachers = plain((await b.request('/teachers')).text);
  assert.doesNotMatch(teachers, /Підлітки 11–16 Дорослі Підготовка до НМТ/);
  const map = (await b.request('/sitemap.xml')).text;
  assert.doesNotMatch(map, /\/kids|\/nmt/);
  for (const p of ['/teachers', '/trial']) assert.match(map, new RegExp(`<loc>[^<]+${p}</loc>`));
});

test('SEO: ?lang=en, hreflang, canonical, JSON-LD без рейтингів, robots закриває приватні сторінки', async () => {
  const b = makeBrowser(site.base);
  const en = await b.request('/teachers?lang=en');
  assert.match(en.text, /<html lang="en">/);
  assert.match(en.text, /<link rel="canonical" href="[^"]+\/teachers\?lang=en">/);
  assert.match(en.text, /hreflang="uk" href="[^"]+\/teachers"/);
  assert.match(en.text, /hreflang="en" href="[^"]+\/teachers\?lang=en"/);
  const home = (await makeBrowser(site.base).request('/')).text;
  const ld = JSON.parse(home.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(ld['@type'], 'EducationalOrganization');
  assert.ok(!('aggregateRating' in ld) && !('review' in ld), 'жодних вигаданих рейтингів');
  const robots = (await b.request('/robots.txt')).text;
  for (const p of ['/admin', '/progress/s/', '/trial/done/', '/checkout/']) assert.ok(robots.includes(`Disallow: ${p}`), p);
  assert.match((await b.request('/sitemap.xml')).text, /hreflang="en" href="[^"]+\/teachers\?lang=en"/);
});
