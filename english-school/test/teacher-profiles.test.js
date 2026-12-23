// Профілі викладачів: створення й редагування в адмінці, приховування, захист від видалення, публічний профіль і фільтри.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, TRIAL_MIN_FILL_MS: '0' });
let admin;
const cookie = (b) => [...b.jar].map(([k, v]) => `${k}=${v}`).join('; ');

async function save(url, fields) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [].concat(v)) fd.append(k, x);
  const r = await fetch(`${site.base}${url}`, { method: 'POST', body: fd, headers: { cookie: cookie(admin) }, redirect: 'manual' });
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
}

before(async () => {
  await site.ready;
  admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: ADMIN });
});
after(() => site.stop());

test('адмін створює профіль з акаунтом викладача; профіль видно на сайті з усіма полями', async () => {
  const r = await save('/admin/teachers/new', {
    name: 'Марта', role: 'Викладачка для дітей', about: 'Люблю ігрові уроки.', hidden: '0', new_email: 'marta@test.ua',
    english_level: 'C1', level_proof: 'Cambridge C1 Advanced, 2022', experience: '4 роки', education: 'ЛНУ, філологія',
    certificates: 'CELTA', specialization: 'Діти й шкільна програма', ages: ['kids', 'teens'], method: 'Комунікативний підхід', video_url: 'https://youtu.be/dQw4w9WgXcQ', subjects: 'english',
  });
  assert.equal(r.status, 200);
  assert.match(plain(r.text), /Акаунт викладача створено: marta@test\.ua, тимчасовий пароль: \S+/);
  const password = plain(r.text).match(/тимчасовий пароль: (\S+?) \(/)[1];
  const list = (await admin.request('/admin/teachers')).text;
  const id = Number(list.match(/\/admin\/teachers\/(\d+)"[^>]*>Редагувати/)[1]);

  // Викладач входить і заповнює графік — тоді до нього можна записатися.
  const t = makeBrowser(site.base);
  await t.request('/login', { method: 'POST', form: { email: 'marta@test.ua', password } });
  const form = new URLSearchParams();
  for (let d = 1; d <= 7; d++) form.append(`d${d}`, '12:00');
  await t.request('/teacher/schedule', { method: 'POST', body: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

  const guest = makeBrowser(site.base);
  const profile = await guest.request(`/teachers/${id}`);
  assert.equal(profile.status, 200);
  const text = plain(profile.text);
  for (const s of ['Марта', 'C1', 'Підтверджено: Cambridge C1 Advanced, 2022', '4 роки', 'ЛНУ, філологія', 'CELTA', 'Діти 5–10', 'Підлітки 11–16', 'Комунікативний підхід', 'Записатися до викладача']) assert.ok(text.includes(s), s);
  assert.match(profile.text, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.match(profile.text, /href="\/trial\?teacher=\d+"/);
  assert.match(profile.text, /Відгуків поки немає/, 'відгуків не вигадуємо');

  const all = plain((await guest.request('/teachers')).text);
  assert.match(all, /Марта/);
  assert.doesNotMatch(plain((await guest.request('/teachers?age=adults')).text), /Марта/, 'фільтр за віком');
  assert.match(plain((await guest.request('/teachers?age=kids')).text), /Марта/);
  assert.match(plain((await guest.request('/trial')).text), /Марта/, 'у записі на пробний');

  // Учень записується — після цього видалити викладача не можна, лише приховати.
  const page = await guest.request('/trial');
  const stamp = page.text.match(/name="stamp" value="([^"]+)"/)[1];
  const slot = page.text.match(/name="slot" value="(\d+\|[^"]+)"/)[1];
  const b = await guest.request('/trial/book', { method: 'POST', form: { stamp, slot, teacher: slot.split('|')[0], name: 'Учень', phone: '+380671119900', age: '8', agree: '1', messenger: 'telegram' } });
  assert.match(b.location, /trial\/done/);
  const delR = await admin.request(`/admin/teachers/${id}/delete`, { method: 'POST', form: {} });
  assert.match(delR.location, /admin\.teacherHidden/);
  assert.equal((await guest.request(`/teachers/${id}`)).status, 404, 'прихований профіль не видно');
  assert.doesNotMatch(plain((await guest.request('/teachers')).text), /Марта/);
  assert.doesNotMatch(plain((await guest.request('/trial')).text), /Марта/, 'прихованого немає в записі');
  assert.equal((await admin.request(`/teachers/${id}`)).status, 200, 'адмін бачить попередній перегляд');
  assert.match(plain((await t.request('/teacher')).text), /Учень/, 'учні й записи збережено');

  await admin.request(`/admin/teachers/${id}/show`, { method: 'POST', form: {} });
  assert.equal((await guest.request(`/teachers/${id}`)).status, 200, 'активований знову');
});

test('профіль без учнів і занять видаляється; порожні поля не показуються', async () => {
  await save('/admin/teachers/new', { name: 'Тимчасовий', hidden: '0' });
  const list = (await admin.request('/admin/teachers')).text;
  const id = Number([...list.matchAll(/\/admin\/teachers\/(\d+)"[^>]*>Редагувати/g)].pop()[1]);
  const profile = plain((await makeBrowser(site.base).request(`/teachers/${id}`)).text);
  assert.doesNotMatch(profile, /Рівень англійської|Освіта|Сертифікати/);
  const r = await admin.request(`/admin/teachers/${id}/delete`, { method: 'POST', form: {} });
  assert.match(r.location, /admin\.deleted/);
  assert.equal((await admin.request(`/admin/teachers/${id}`)).status, 404);
});
