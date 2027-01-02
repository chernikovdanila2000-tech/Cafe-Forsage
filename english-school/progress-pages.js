// Сторінки Inkwell Progress: публічне пояснення і кабінет прогресу учня (для учня, батьків, викладача, адміністратора).

const { layout, h, icon } = require('./views');
const { L } = require('./pages');

const LEVELS = ['Pre-A1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const MONTHS_UK = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (ym, lang) => { const [y, m] = ym.split('-').map(Number); return `${(lang === 'en' ? MONTHS_EN : MONTHS_UK)[m - 1]} ${y}`; };
const shortDate = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '');

const kindLabel = (k, lang) => ({
  topic: L(lang, 'Пройдена тема', 'Topic covered'), test: L(lang, 'Тест', 'Test'), homework: L(lang, 'Домашнє завдання', 'Homework'),
  comment: L(lang, 'Коментар викладача', 'Teacher comment'), report: L(lang, 'Щомісячний звіт', 'Monthly report'), recommendation: L(lang, 'Рекомендація', 'Recommendation'),
}[k] || k);
const hwLabel = (s, lang) => ({ assigned: L(lang, 'Задано', 'Assigned'), done: L(lang, 'Виконано', 'Done'), checked: L(lang, 'Перевірено', 'Checked') }[s] || s);

// ---------- Публічна сторінка ----------

function progressLanding(ctx) {
  const { lang, user } = ctx;
  const items = [
    [L(lang, 'Вихідний рівень і цілі', 'Starting level and goals'), L(lang, 'Після пробного уроку фіксуємо рівень і мету — щоб було з чим порівнювати.', 'After the trial we record the level and goal — a baseline to compare against.')],
    [L(lang, 'Індивідуальний план', 'A personal plan'), L(lang, 'Які теми й навички опрацюємо і в якому порядку.', 'Which topics and skills we’ll cover, and in what order.')],
    [L(lang, 'Пройдені теми', 'Topics covered'), L(lang, 'Після кожного уроку викладач відмічає, що вивчили.', 'After each lesson the teacher notes what was learned.')],
    [L(lang, 'Результати тестів', 'Test results'), L(lang, 'Бали за короткі тести — видно, що засвоєно, а що треба повторити.', 'Scores from short tests show what’s learned and what to review.')],
    [L(lang, 'Домашні завдання', 'Homework'), L(lang, 'Що задано, що виконано й перевірено.', 'What’s assigned, done and checked.')],
    [L(lang, 'Коментарі викладача', 'Teacher comments'), L(lang, 'Що вдається, над чим працювати далі.', 'What’s going well and what to work on next.')],
    [L(lang, 'Відвідуваність', 'Attendance'), L(lang, 'Проведені й пропущені заняття — без підрахунків вручну.', 'Lessons held and missed — no manual counting.')],
    [L(lang, 'Щомісячний звіт і рекомендації', 'Monthly report and recommendations'), L(lang, 'Підсумок місяця й поради, що робити далі.', 'A summary of the month and next steps.')],
  ];
  const body = `
<section class="dir-hero">
  <div class="container dir-hero-inner">
    <div>
      <p class="eyebrow">Inkwell Progress</p>
      <h1>${L(lang, 'Прогрес, який видно', 'Progress you can see')}</h1>
      <p class="lead">${L(lang, 'Особистий кабінет прогресу для учня й батьків: що вже вивчено, як пройшли тести, які домашні виконано і що робити далі. Викладач заповнює його після уроків.', 'A progress cabinet for students and parents: what’s been learned, test results, homework and next steps. The teacher fills it in after lessons.')}</p>
      <div class="hero-actions">
        ${user && !user.is_teacher && !user.is_admin ? `<a class="btn btn-dark" href="/progress/me">${L(lang, 'Відкрити мій прогрес', 'Open my progress')} ${icon.arrow}</a>` : `<a class="btn btn-dark" href="/trial">${L(lang, 'Почати з безкоштовного уроку', 'Start with a free lesson')} ${icon.arrow}</a>`}
      </div>
    </div>
    <div class="panel progress-sample" aria-label="${h(L(lang, 'Приклад інтерфейсу', 'Interface example'))}">
      <p class="offer-top">${L(lang, 'Приклад інтерфейсу', 'Interface example')}</p>
      <div class="ps-levels"><span>${L(lang, 'Старт', 'Start')} <b>A2</b></span>${icon.arrow}<span>${L(lang, 'Зараз', 'Now')} <b>B1</b></span></div>
      <ul class="ps-list">
        <li><span class="pill pill-paid">${L(lang, 'Тема', 'Topic')}</span> Past Simple vs Present Perfect</li>
        <li><span class="pill">${L(lang, 'Тест', 'Test')}</span> Vocabulary: Travel — 8/10</li>
        <li><span class="pill pill-pending">${L(lang, 'Домашнє', 'Homework')}</span> ${L(lang, 'Виконано', 'Done')}</li>
      </ul>
      <p class="muted small">${L(lang, 'Дані умовні — лише для ілюстрації вигляду.', 'Sample data for illustration only.')}</p>
    </div>
  </div>
</section>
<section class="section">
  <div class="container">
    <div class="section-head"><p class="eyebrow">${L(lang, 'Що всередині', 'What’s inside')}</p><h2>${L(lang, 'Усе про навчання — в одному місці', 'Everything about learning in one place')}</h2></div>
    <div class="benefits">${items.map(([a, b], i) => `<article class="benefit"><span class="benefit-num">${String(i + 1).padStart(2, '0')}</span><h3>${a}</h3><p>${b}</p></article>`).join('')}</div>
  </div>
</section>
<section class="section section-tint">
  <div class="container lesson-layout">
    <div>
      <h2>${L(lang, 'Хто бачить прогрес', 'Who can see progress')}</h2>
      <ul class="includes-list">
        <li>${icon.check} ${L(lang, 'Учень — у своєму кабінеті', 'The student — in their cabinet')}</li>
        <li>${icon.check} ${L(lang, 'Батьки — лише за запрошенням з кабінету учня', 'Parents — only via an invite from the student’s cabinet')}</li>
        <li>${icon.check} ${L(lang, 'Викладач учня — він і заповнює', 'The student’s teacher — who fills it in')}</li>
        <li>${icon.check} ${L(lang, 'Адміністратор школи', 'The school admin')}</li>
      </ul>
      <p class="muted">${L(lang, 'Іншим учням і викладачам прогрес недоступний.', 'Other students and teachers cannot see it.')}</p>
    </div>
    <div class="panel">
      <h3>${L(lang, 'Навіщо це батькам', 'Why parents love it')}</h3>
      <p>${L(lang, 'Не треба розпитувати дитину «що було на англійській». Відкриваєте кабінет — і бачите теми, оцінки, домашні та коментар викладача.', 'No need to ask “what did you do in English?”. Open the cabinet and see topics, scores, homework and teacher comments.')}</p>
      <a class="btn btn-dark" href="/trial">${L(lang, 'Записатися на пробний урок', 'Book a trial lesson')} ${icon.arrow}</a>
    </div>
  </div>
</section>`;
  return layout(ctx, { title: 'Inkwell Progress', description: L(lang, 'Кабінет прогресу учня й батьків: рівень, план, теми, тести, домашні, коментарі викладача, відвідуваність і щомісячні звіти.', 'A progress cabinet for students and parents: level, plan, topics, tests, homework, teacher comments, attendance and monthly reports.'), body });
}

// ---------- Кабінет прогресу ----------

function entryRow(e, { access, student, lang }) {
  const base = `/progress/s/${student.id}/entries/${e.id}`;
  const score = e.kind === 'test' && e.max_score ? ` — <b>${e.score}/${e.max_score}</b>` : '';
  const hw = e.kind === 'homework' ? ` <span class="pill ${e.status === 'assigned' ? 'pill-pending' : 'pill-paid'}">${hwLabel(e.status, lang)}</span>` : '';
  let actions = '';
  if (e.kind === 'homework' && access.role === 'student' && e.status === 'assigned') {
    actions += `<form method="post" action="${base}/status"><input type="hidden" name="status" value="done"><button class="btn btn-small btn-ghost">${L(lang, 'Я виконав(-ла)', 'I’ve done it')}</button></form>`;
  }
  if (access.edit) {
    if (e.kind === 'homework' && e.status !== 'checked') actions += `<form method="post" action="${base}/status"><input type="hidden" name="status" value="checked"><button class="btn btn-small btn-ghost">${L(lang, 'Перевірено', 'Checked')}</button></form>`;
    actions += `<form method="post" action="${base}/delete" data-confirm="${h(L(lang, 'Видалити запис?', 'Delete entry?'))}"><button class="btn btn-small btn-ghost" aria-label="${h(L(lang, 'Видалити', 'Delete'))}">×</button></form>`;
  }
  return `<li class="pe pe-${e.kind}">
    <div class="pe-meta"><span class="pe-kind">${kindLabel(e.kind, lang)}</span> · ${shortDate(e.date)}${e.author ? ` · ${h(e.author)}` : ''}</div>
    <div class="pe-main">${e.title ? `<b>${h(e.title)}</b>` : ''}${score}${hw}${e.body ? `<p class="pre">${h(e.body)}</p>` : ''}</div>
    ${actions ? `<div class="pe-actions">${actions}</div>` : ''}
  </li>`;
}

function editForms(student, profile, lang, today) {
  const opt = (v, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${v}</option>`;
  return `
  <details class="panel" ${profile.start_level ? '' : 'open'}>
    <summary class="panel-title">${L(lang, 'Рівень, цілі й план', 'Level, goals and plan')}</summary>
    <form method="post" action="/progress/s/${student.id}/profile" class="form">
      <div class="form-2">
        <label>${L(lang, 'Вихідний рівень', 'Starting level')}<select name="start_level"><option value="">—</option>${LEVELS.map((v) => opt(v, profile.start_level)).join('')}</select></label>
        <label>${L(lang, 'Поточний рівень', 'Current level')}<select name="current_level"><option value="">—</option>${LEVELS.map((v) => opt(v, profile.current_level)).join('')}</select></label>
      </div>
      <label>${L(lang, 'Цілі', 'Goals')}<textarea name="goals" rows="2" maxlength="1000">${h(profile.goals || '')}</textarea></label>
      <label>${L(lang, 'Індивідуальний план', 'Personal plan')} <span class="optional">— ${L(lang, 'кожен пункт з нового рядка', 'one item per line')}</span><textarea name="plan" rows="5" maxlength="3000">${h(profile.plan || '')}</textarea></label>
      <button class="btn btn-dark btn-small">${L(lang, 'Зберегти', 'Save')}</button>
    </form>
  </details>
  <div class="panel" id="add-entry">
    <h2 class="panel-title">${L(lang, 'Додати після уроку', 'Add after the lesson')}</h2>
    <form method="post" action="/progress/s/${student.id}/entries" class="form progress-form" data-progress-form>
      <div class="kind-switch" role="radiogroup">
        ${['topic', 'test', 'homework', 'comment', 'recommendation', 'report'].map((k, i) => `<label class="messenger"><input type="radio" name="kind" value="${k}"${i ? '' : ' checked'}> ${kindLabel(k, lang)}</label>`).join('')}
      </div>
      <div class="form-2">
        <label>${L(lang, 'Дата', 'Date')}<input type="date" name="date" value="${today}" required></label>
        <label>${L(lang, 'Назва / тема', 'Title / topic')}<input name="title" maxlength="200" placeholder="${h(L(lang, 'напр. Present Perfect', 'e.g. Present Perfect'))}"></label>
      </div>
      <div class="form-2" data-for="test">
        <label>${L(lang, 'Бал', 'Score')}<input name="score" inputmode="decimal" maxlength="6"></label>
        <label>${L(lang, 'З максимуму', 'Out of')}<input name="max_score" inputmode="decimal" maxlength="6" placeholder="10"></label>
      </div>
      <label>${L(lang, 'Коментар / опис', 'Comment / details')}<textarea name="body" rows="3" maxlength="3000"></textarea></label>
      <button class="btn btn-dark">${L(lang, 'Додати', 'Add')}</button>
    </form>
  </div>`;
}

function studentProgress(ctx, { student, access, profile, entries, attendance, months, monthStats, parents = [], invite, children = [], teacherName, today }) {
  const { lang } = ctx;
  const by = (k) => entries.filter((e) => e.kind === k);
  const tests = by('test');
  const homework = by('homework');
  const planItems = String(profile.plan || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const held = attendance.filter((a) => a.status === 'held').length;
  const missed = attendance.filter((a) => a.status === 'missed').length;
  const list = (items, empty) => (items.length ? `<ul class="pe-list">${items.map((e) => entryRow(e, { access, student, lang })).join('')}</ul>` : `<p class="muted small">${empty}</p>`);
  const body = `
<section class="dash progress-page">
  <div class="container">
    ${children.length > 1 ? `<nav class="filters">${children.map((c) => `<a class="chip-link" href="/progress/s/${c.id}"${c.id === student.id ? ' aria-current="true"' : ''}>${h(c.name)}</a>`).join('')}</nav>` : ''}
    <div class="dash-head">
      <div>
        <p class="eyebrow">Inkwell Progress</p>
        <h1>${access.role === 'student' ? L(lang, 'Мій прогрес', 'My progress') : h(student.name)}</h1>
        <p class="muted">${teacherName ? `${L(lang, 'Викладач', 'Teacher')}: ${h(teacherName)}` : ''}${profile.updated_at ? ` · ${L(lang, 'оновлено', 'updated')} ${shortDate(profile.updated_at.slice(0, 10))}` : ''}</p>
      </div>
      ${access.role === 'teacher' ? '<a class="btn btn-ghost btn-small" href="/teacher">← До кабінету викладача</a>' : ''}
      ${access.role === 'admin' ? '<a class="btn btn-ghost btn-small" href="/admin/students">← До учнів</a>' : ''}
    </div>

    <div class="stat-row">
      <div class="panel stat"><span>${L(lang, 'Вихідний рівень', 'Starting level')}</span><b>${h(profile.start_level || '—')}</b></div>
      <div class="panel stat"><span>${L(lang, 'Поточний рівень', 'Current level')}</span><b>${h(profile.current_level || profile.start_level || '—')}</b></div>
      <div class="panel stat"><span>${L(lang, 'Проведено занять', 'Lessons held')}</span><b>${held}</b>${missed ? `<small>${L(lang, 'пропущено', 'missed')}: ${missed}</small>` : ''}</div>
      <div class="panel stat"><span>${L(lang, 'Домашні виконано', 'Homework done')}</span><b>${homework.filter((x) => x.status !== 'assigned').length}/${homework.length}</b></div>
    </div>

    ${access.edit ? editForms(student, profile, lang, today) : ''}

    <div class="progress-grid">
      <div>
        <div class="panel">
          <h2 class="panel-title">${L(lang, 'Цілі й план навчання', 'Goals and learning plan')}</h2>
          ${profile.goals ? `<p class="pre">${h(profile.goals)}</p>` : `<p class="muted small">${L(lang, 'Цілі з’являться після пробного уроку.', 'Goals appear after the trial lesson.')}</p>`}
          ${planItems.length ? `<ol class="plan-list">${planItems.map((x) => `<li>${h(x)}</li>`).join('')}</ol>` : ''}
        </div>
        <div class="panel"><h2 class="panel-title">${L(lang, 'Пройдені теми', 'Topics covered')}</h2>${list(by('topic'), L(lang, 'Поки немає записів.', 'No entries yet.'))}</div>
        <div class="panel"><h2 class="panel-title">${L(lang, 'Домашні завдання', 'Homework')}</h2>${list(homework, L(lang, 'Поки немає домашніх.', 'No homework yet.'))}</div>
        <div class="panel"><h2 class="panel-title">${L(lang, 'Результати тестів', 'Test results')}</h2>
          ${tests.length ? `<div class="test-bars">${tests.slice(0, 12).reverse().map((e) => { const p = e.max_score ? Math.round((e.score / e.max_score) * 100) : 0; return `<div class="tb" title="${h(e.title || '')}: ${e.score}/${e.max_score}"><span style="height:${Math.max(p, 4)}%"></span><small>${p}%</small></div>`; }).join('')}</div>` : ''}
          ${list(tests, L(lang, 'Тестів ще не було.', 'No tests yet.'))}</div>
      </div>
      <div>
        <div class="panel"><h2 class="panel-title">${L(lang, 'Коментарі й рекомендації', 'Comments and recommendations')}</h2>${list(entries.filter((e) => e.kind === 'comment' || e.kind === 'recommendation'), L(lang, 'Поки немає коментарів.', 'No comments yet.'))}</div>
        <div class="panel"><h2 class="panel-title">${L(lang, 'Щомісячні звіти', 'Monthly reports')}</h2>
          ${monthStats.length ? monthStats.map((m) => `
            <div class="month-report">
              <h3>${capitalize(monthName(m.ym, lang))}</h3>
              <ul class="mr-stats">
                <li><b>${m.held}</b> ${L(lang, 'занять', 'lessons')}</li>
                ${m.missed ? `<li><b>${m.missed}</b> ${L(lang, 'пропущено', 'missed')}</li>` : ''}
                <li><b>${m.topics}</b> ${L(lang, 'тем', 'topics')}</li>
                ${m.tests ? `<li><b>${m.testAvg}%</b> ${L(lang, 'середній бал тестів', 'avg test score')}</li>` : ''}
                ${m.homework ? `<li><b>${m.homeworkDone}/${m.homework}</b> ${L(lang, 'домашніх', 'homework')}</li>` : ''}
              </ul>
              ${m.report ? `<p class="pre">${h(m.report.body || m.report.title || '')}</p>` : ''}
            </div>`).join('') : `<p class="muted small">${L(lang, 'Звіт з’явиться після перших занять.', 'Reports appear after the first lessons.')}</p>`}
        </div>
        <div class="panel"><h2 class="panel-title">${L(lang, 'Відвідуваність', 'Attendance')}</h2>
          ${attendance.length ? `<ul class="att-list">${attendance.slice(0, 30).map((a) => `<li class="att-${a.status}" title="${a.status === 'held' ? L(lang, 'Проведено', 'Held') : L(lang, 'Пропущено', 'Missed')}">${shortDate(a.date).slice(0, 5)}</li>`).join('')}</ul>` : `<p class="muted small">${L(lang, 'Занять ще не було.', 'No lessons yet.')}</p>`}
        </div>
        ${access.share || access.role === 'admin' ? `
        <div class="panel" id="parents">
          <h2 class="panel-title">${L(lang, 'Доступ для батьків', 'Parent access')}</h2>
          ${parents.length ? `<ul class="parents">${parents.map((p) => `<li>${h(p.name)} <small class="muted">${h(p.email)}</small><form method="post" action="/progress/s/${student.id}/parents/${p.id}/remove"><button class="btn btn-small btn-ghost">${L(lang, 'Закрити доступ', 'Revoke')}</button></form></li>`).join('')}</ul>` : `<p class="muted small">${L(lang, 'Батьки поки не мають доступу.', 'No parent access yet.')}</p>`}
          ${invite ? `<p class="small">${L(lang, 'Надішліть це посилання батькам (діє 14 днів, один раз):', 'Send this link to a parent (valid 14 days, once):')}</p><input class="copy-field" readonly value="${h(invite)}" onclick="this.select()">` : ''}
          ${access.share ? `<form method="post" action="/progress/s/${student.id}/invite"><button class="btn btn-small btn-dark">${L(lang, 'Створити посилання для батьків', 'Create a parent link')}</button></form>` : ''}
        </div>` : ''}
      </div>
    </div>
  </div>
</section>`;
  return layout(ctx, { title: `Inkwell Progress — ${student.name}`, body, bodyClass: 'page-app', noindex: true });
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

module.exports = { progressLanding, studentProgress, LEVELS };
