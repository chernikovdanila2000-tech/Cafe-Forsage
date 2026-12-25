// Inkwell Progress: викладач заповнює, учень і батьки бачать, чужі — ні.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startSite, makeBrowser, plain } = require('./helpers');

const ADMIN = { email: 'boss@test.ua', password: 'admin-pass-123' };
const site = startSite({ ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password });
const ids = {};
let admin; let teacher; let teacher2; let student; let parent; let stranger;

async function register(b, name, email) {
  await b.request('/register', { method: 'POST', form: { name, email, phone: `+38050${Math.floor(1000000 + Math.random() * 8999999)}`, password: 'secret123', agree: '1' } });
}

before(async () => {
  await site.ready;
  const B = () => makeBrowser(site.base);
  admin = B(); teacher = B(); teacher2 = B(); student = B(); parent = B(); stranger = B();
  await admin.request('/login', { method: 'POST', form: ADMIN });
  await register(teacher, 'Вікторія', 't1@test.ua');
  await register(teacher2, 'Інша Викладачка', 't2@test.ua');
  await register(student, 'Соня', 'sonya@test.ua');
  await register(stranger, 'Чужий', 'x@test.ua');
  const page = (await admin.request('/admin/students')).text;
  for (const [k, e] of [['teacher', 't1@test.ua'], ['teacher2', 't2@test.ua'], ['student', 'sonya@test.ua'], ['stranger', 'x@test.ua']]) {
    ids[k] = Number(page.match(new RegExp(`${e.replace('.', '\\.')}[\\s\\S]*?/admin/users/(\\d+)/(?:teacher|role)`))[1]);
  }
  for (const k of ['teacher', 'teacher2']) await admin.request(`/admin/users/${ids[k]}/role`, { method: 'POST', form: { teacher: '1' } });
  await admin.request(`/admin/users/${ids.student}/teacher`, { method: 'POST', form: { teacher_id: String(ids.teacher) } });
});
after(() => site.stop());

test('публічна сторінка Inkwell Progress в обох мовах', async () => {
  const b = makeBrowser(site.base);
  assert.match(plain((await b.request('/progress')).text), /Прогрес, який видно/);
  await b.request('/lang/en');
  assert.match(plain((await b.request('/progress')).text), /Progress you can see/);
});

test('викладач учня заповнює прогрес; учень бачить і відмічає домашнє', async () => {
  const url = `/progress/s/${ids.student}`;
  assert.equal((await teacher.request(url)).status, 200);
  await teacher.request(`${url}/profile`, { method: 'POST', form: { start_level: 'A2', current_level: 'B1', goals: 'Розмовна англійська для подорожей', plan: 'Past Simple\nЛексика: подорожі' } });
  await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'topic', date: '2026-12-10', title: 'Past Simple' } });
  await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'test', date: '2026-12-12', title: 'Vocabulary: Travel', score: '8', max_score: '10' } });
  const bad = await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'test', date: '2026-12-12', title: 'X', score: '12', max_score: '10' } });
  assert.match(bad.location, /progress\.badScore/);
  await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'homework', date: '2026-12-12', title: 'Workbook p. 14' } });
  await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'comment', date: '2026-12-12', body: 'Чудово працює з новими словами.' } });
  await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'report', date: '2026-12-20', body: 'Грудень: стабільний прогрес.' } });
  await teacher.request(`${url}/entries`, { method: 'POST', form: { kind: 'recommendation', date: '2026-12-20', body: 'Дивитися серіали з субтитрами.' } });

  const r = await student.request('/progress/me');
  assert.equal(r.location, url);
  const page = await student.request(url);
  const text = plain(page.text);
  for (const s of ['Мій прогрес', 'A2', 'B1', 'Розмовна англійська для подорожей', 'Лексика: подорожі', 'Past Simple', 'Vocabulary: Travel — 8/10', 'Workbook p. 14', 'Чудово працює з новими словами.', 'Грудень 2026', 'Грудень: стабільний прогрес.', '80% середній бал тестів', 'Дивитися серіали з субтитрами.', 'Вікторія']) assert.ok(text.includes(s), s);
  assert.doesNotMatch(page.text, /action="[^"]*\/profile"/, 'учень не редагує');
  const hw = page.text.match(/\/entries\/(\d+)\/status"><input type="hidden" name="status" value="done">/)[1];
  await student.request(`${url}/entries/${hw}/status`, { method: 'POST', form: { status: 'checked' } });
  assert.match(plain((await student.request(url)).text), /Workbook p\. 14 Задано/, 'учень не може поставити «перевірено»');
  await student.request(`${url}/entries/${hw}/status`, { method: 'POST', form: { status: 'done' } });
  assert.match(plain((await student.request(url)).text), /Workbook p\. 14 Виконано/);
  // Учень не може додавати записи.
  assert.equal((await student.request(`${url}/entries`, { method: 'POST', form: { kind: 'topic', title: 'хак' } })).status, 404);
});

test('чужі не бачать прогрес: інший учень, інший викладач, гість', async () => {
  const url = `/progress/s/${ids.student}`;
  assert.equal((await stranger.request(url)).status, 404);
  assert.equal((await teacher2.request(url)).status, 404);
  assert.equal((await teacher2.request(`${url}/entries`, { method: 'POST', form: { kind: 'topic', title: 'x' } })).status, 404);
  assert.match((await makeBrowser(site.base).request(url)).location, /^\/login/);
  assert.equal((await admin.request(url)).status, 200, 'адміністратор бачить');
});

test('батьки: доступ лише за одноразовим запрошенням учня; учень може закрити доступ', async () => {
  const url = `/progress/s/${ids.student}`;
  const inv = await student.request(`${url}/invite`, { method: 'POST' });
  const link = inv.text.match(/value="https?:\/\/[^/]+(\/progress\/invite\/[a-f0-9]{40})"/)[1];
  // Без акаунта — на реєстрацію з поверненням.
  const anon = makeBrowser(site.base);
  assert.match((await anon.request(link)).location, /^\/register\?next=/);
  await register(parent, 'Мама Соні', 'mama@test.ua');
  const ok = await parent.request(link);
  assert.match(ok.location, new RegExp(`${url}\\?msg=progress\\.parentAdded`));
  assert.match(plain((await parent.request(url)).text), /Past Simple/);
  assert.equal((await parent.request(`${url}/entries`, { method: 'POST', form: { kind: 'topic', title: 'x' } })).status, 404, 'батьки лише дивляться');
  assert.equal((await parent.request('/progress/me')).location, url, 'батьки без власних занять — одразу до дитини');
  // Посилання одноразове.
  assert.equal((await stranger.request(link)).status, 404);
  // Учень закриває доступ.
  await student.request(`${url}/parents/${ids.parent || (await (async () => { const p = (await admin.request('/admin/students')).text; return p.match(/mama@test\.ua[\s\S]*?\/admin\/users\/(\d+)\//)[1]; })())}/remove`, { method: 'POST' });
  assert.equal((await parent.request(url)).status, 404);
});
