// Профілі викладачів: створення й редагування в адмінці, приховування, захист від видалення, публічний профіль і фільтри.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'owner@test.ua', password: 'admin-pass-123' };
const site = startSite({ TRIAL_GUEST: 'on', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, TRIAL_MIN_FILL_MS: '0' });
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

test('сторінка викладачів без фільтрів; картка з усіма полями; сертифікат зі збільшенням; англійська версія профілю', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const fd = new FormData();
  const fields = {
    name: 'Ірина', role: 'Викладачка англійської', about: 'Готую до НМТ без зубріння.', hidden: '0', english_level: 'C2', level_proof: 'Сертифікат C2',
    experience: '5 років', student_levels: 'B1–C1', ages: 'teens', specialization: 'НМТ', bio: 'Детально про Ірину.', audience: 'Старшокласникам.',
    lessons_info: 'Уроки онлайн.', method: 'Тести й розбір помилок.', photo_pos: 'top', en_name: 'Iryna', en_about: 'I prepare students for NMT without cramming.', en_bio: 'More about Iryna.',
  };
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append('cert_files', new Blob([png], { type: 'image/png' }), 'cert.png');
  const r = await fetch(`${site.base}/admin/teachers/new`, { method: 'POST', body: fd, headers: { cookie: cookie(admin) }, redirect: 'manual' });
  assert.ok([200, 302, 303].includes(r.status));
  const id = Math.max(...[...(await admin.request('/admin/teachers')).text.matchAll(/\/admin\/teachers\/(\d+)"[^>]*>Редагувати/g)].map((m) => Number(m[1])));

  const guest = makeBrowser(site.base);
  const list = await guest.request('/teachers');
  assert.doesNotMatch(list.text, /class="filters"|chip-link/, 'фільтрів немає');
  assert.match(plain(list.text), /Ірина Англійська мова Англійська C2 · підтверджено Досвід 5 років Рівні учнів B1–C1 Вік учнів Підлітки Готую до НМТ без зубріння\. Вільні години/);
  assert.match(list.text, new RegExp(`href="/teachers/${id}"[^>]*>Детальніше`));
  assert.match(list.text, /data-track="book_click">Записатися/);
  assert.doesNotMatch(plain(list.text), /Доведемо до результату/);

  const profile = (await guest.request(`/teachers/${id}`)).text;
  for (const s of ['Про викладача', 'Досвід та кваліфікація', 'Спеціалізація', 'Для кого підходять заняття', 'Як проходять уроки', 'Особливості методики', 'Освіта та сертифікати', 'Відгуки учнів', 'Вільні години', 'Записатися на безкоштовний пробний урок']) {
    assert.ok(plain(profile).includes(s), s);
  }
  assert.match(profile, /class="cert" href="\/uploads\/[^"]+" [^>]*data-zoom/);
  assert.match(profile, /data-zoom-dialog/);
  const en = plain((await guest.request(`/teachers/${id}?lang=en`)).text);
  assert.match(en, /Iryna/);
  assert.match(en, /More about Iryna\./);
  assert.match(en, /How lessons work/);

  // Прибрати сертифікат в адмінці.
  const edit = (await admin.request(`/admin/teachers/${id}`)).text;
  const src = edit.match(/name="remove_certs" value="([^"]+)"/)[1];
  const fd2 = new FormData();
  for (const [k, v] of Object.entries(fields)) fd2.append(k, v);
  fd2.append('remove_certs', src);
  await fetch(`${site.base}/admin/teachers/${id}`, { method: 'POST', body: fd2, headers: { cookie: cookie(admin) }, redirect: 'manual' });
  assert.doesNotMatch((await guest.request(`/teachers/${id}`)).text, /class="cert"/);
  assert.equal((await guest.request(src)).status, 404, 'файл видалено');
});

test('адмін додає новий предмет: створюється прихованим; зайняті адреси не дозволені', async () => {
  const bad = await admin.request('/admin/subjects-new', { method: 'POST', form: { slug: 'teachers', name_uk: 'Х', name_en: 'X' } });
  assert.equal(bad.status, 400);
  const ok = await admin.request('/admin/subjects-new', { method: 'POST', form: { slug: 'german', name_uk: 'Німецька мова', name_en: 'German' } });
  assert.equal(ok.status, 302);
  assert.match(plain((await admin.request('/admin/subjects')).text), /Німецька мова/);
  assert.equal((await makeBrowser(site.base).request('/german')).status, 404, 'до активації сторінки немає');
});
