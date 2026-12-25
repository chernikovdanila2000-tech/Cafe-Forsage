// Нові розділи адмін-панелі: викладачі (повні профілі), заявки-воронка, маркетингова аналітика, предмети й ціни.
// Адмін-панель — для власника школи, тож тексти лише українською.

const config = require('./config');
const { adminLayout, h, icon, money, dateTime } = require('./views');
const { AGES, ageLabel, agesOf } = require('./pages');

const del = (action, label = 'Видалити', confirm = 'Видалити остаточно?') => `<form method="post" action="${action}" data-confirm="${h(confirm)}" data-confirm-danger><button class="btn btn-small btn-ghost">${label}</button></form>`;

// ---------- Викладачі ----------

function adminTeachersList(ctx, { cards, counts, notice, error }) {
  const content = `
    <p class="admin-hint">Профілі викладачів на сайті. Активні видно на сайті й у записі на пробний урок; приховані — ні, але всі їхні учні, записи й історія занять зберігаються. Вносьте лише підтверджені дані — порожні поля на сайті не показуються.</p>
    <p><a class="btn btn-dark btn-small" href="/admin/teachers/new">+ Додати викладача</a></p>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Викладач</th><th>Статус</th><th>Акаунт</th><th>Профіль</th><th>Учні / записи / заняття</th><th></th></tr></thead>
      <tbody>
      ${cards.map((c) => {
        const filled = ['english_level', 'experience', 'education', 'specialization', 'ages', 'method', 'video_url'].filter((k) => c[k]).length;
        return `<tr>
          <td><div class="cell-person">${c.photo ? `<img class="avatar avatar-photo avatar-sm" src="${h(c.photo)}" alt="">` : `<div class="avatar avatar-sm">${h(c.name[0])}</div>`}<b>${h(c.name)}</b></div></td>
          <td>${c.hidden ? '<span class="pill pill-cancelled">Прихований</span>' : '<span class="pill pill-paid">Активний</span>'}</td>
          <td>${c.account ? `${h(c.account.email)}${c.hasSchedule ? '' : '<br><small class="muted">графік не заповнено</small>'}` : '<small class="muted">не пов’язано — запис до викладача недоступний</small>'}</td>
          <td>${filled}/7 полів</td>
          <td>${c.links.students} / ${c.links.bookings} / ${c.links.lessons}</td>
          <td class="row-actions">
            <a class="btn btn-small btn-dark" href="/admin/teachers/${c.id}">Редагувати</a>
            <form method="post" action="/admin/teachers/${c.id}/${c.hidden ? 'show' : 'hide'}"><button class="btn btn-small btn-ghost">${c.hidden ? 'Активувати' : 'Приховати'}</button></form>
            ${!c.hidden ? `<a class="btn btn-small btn-ghost" href="/teachers/${c.id}" target="_blank">На сайті</a>` : ''}
          </td>
        </tr>`;
      }).join('') || '<tr><td colspan="6" class="muted">Викладачів ще немає.</td></tr>'}
      </tbody>
    </table></div>`;
  return adminLayout(ctx, 'teachers', { title: 'Викладачі', content, counts, notice, error });
}

function adminTeacherEdit(ctx, { card = {}, accounts, subjects, teacherSubjects = ['english'], links, counts, error, notice }) {
  const isNew = !card.id;
  const v = (k) => h(card[k] || '');
  const ages = agesOf(card);
  const area = (name, label, hint, rows = 3, max = 1000) => `<label>${label}${hint ? ` <span class="optional">— ${hint}</span>` : ''}<textarea name="${name}" rows="${rows}" maxlength="${max}">${v(name)}</textarea></label>`;
  const input = (name, label, hint, max = 200, placeholder = '') => `<label>${label}${hint ? ` <span class="optional">— ${hint}</span>` : ''}<input name="${name}" maxlength="${max}" value="${v(name)}" placeholder="${h(placeholder)}"></label>`;
  const content = `
    <p><a href="/admin/teachers">← До списку викладачів</a></p>
    <form method="post" action="/admin/teachers/${isNew ? 'new' : card.id}" enctype="multipart/form-data" class="form settings">
      <div class="panel">
        <h2 class="panel-title">Основне</h2>
        <div class="form form-2">
          <label>Ім’я (як показувати на сайті)<input name="name" required maxlength="80" value="${v('name')}"></label>
          <label>Фото <span class="optional">— JPG, PNG або WEBP до 3 МБ. Лише справжнє фото викладача</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
          <label>Положення обличчя на фото <span class="optional">— щоб обличчя було повністю видно в картці</span><select name="photo_pos">${[['', 'Звичайне (трохи вище центру)'], ['top', 'Обличчя вгорі кадру'], ['center', 'Обличчя по центру'], ['bottom', 'Обличчя нижче центру']].map(([k, n]) => `<option value="${k}"${(card.photo_pos || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          ${input('role', 'Підзаголовок', 'напр. «Викладачка для дітей і підлітків»', 120)}
          <label>Статус<select name="hidden"><option value="0"${card.hidden ? '' : ' selected'}>Активний — видно на сайті</option><option value="1"${card.hidden ? ' selected' : ''}>Прихований</option></select></label>
        </div>
        ${area('about', 'Короткий опис для картки', '1–2 речення: чим викладач корисний учню', 3, 300)}
      </div>
      <div class="panel">
        <h2 class="panel-title">Акаунт і предмети</h2>
        <div class="form form-2">
          <label>Акаунт викладача <span class="optional">— без нього до викладача не можна записатися</span>
            <select name="user_id"><option value="">— не пов’язано —</option>
              ${accounts.map((a) => `<option value="${a.id}"${a.id === card.user_id ? ' selected' : ''}>${h(a.name)} · ${h(a.email)}</option>`).join('')}
            </select>
          </label>
          <label>або створити новий акаунт — email викладача <span class="optional">— тимчасовий пароль покажемо один раз</span><input type="email" name="new_email" maxlength="120" placeholder="teacher@example.com"></label>
        </div>
        <div class="checks"><span class="bk-label">Предмети</span>
          ${subjects.map((s) => `<label class="messenger"><input type="checkbox" name="subjects" value="${h(s.slug)}"${teacherSubjects.includes(s.slug) ? ' checked' : ''}> ${h(s.name_uk)}${s.active ? '' : ' <small class="muted">(прихований)</small>'}</label>`).join('')}
        </div>
      </div>
      <div class="panel">
        <h2 class="panel-title">Кваліфікація <small class="muted">— лише підтверджені дані</small></h2>
        <div class="form form-2">
          ${input('english_level', 'Рівень англійської', 'напр. C1', 40, 'C1')}
          ${input('level_proof', 'Чим підтверджено', 'сертифікат / тест і рік. Якщо заповнено — на сайті позначка «підтверджено»', 200, 'Cambridge C1 Advanced, 2023')}
          ${input('experience', 'Досвід викладання', '', 200, '3 роки, з них 2 — онлайн')}
          ${input('education', 'Освіта', '', 300)}
        </div>
        ${area('certificates', 'Сертифікати (текстом)', 'кожен з нового рядка', 3, 600)}
        <label>Зображення сертифікатів <span class="optional">— JPG, PNG або WEBP до 3 МБ, до 4 файлів. Перед завантаженням закрийте номер документа, дату народження, підписи й інші конфіденційні дані; ім’я та прізвище можна лишити</span><input type="file" name="cert_files" accept="image/jpeg,image/png,image/webp" multiple></label>
        ${(card.certList || []).length ? `<div class="certs certs-admin">${card.certList.map((src) => `<label class="cert-admin"><img src="${h(src)}" alt=""><span class="checkbox"><input type="checkbox" name="remove_certs" value="${h(src)}"> прибрати</span></label>`).join('')}</div>` : ''}
        <div class="form form-2">
          ${input('student_levels', 'Рівні учнів', 'з якими рівнями працює', 40, 'A0–C1')}
          ${input('specialization', 'Спеціалізація', 'напр. розмовна, граматика, НМТ', 300)}
        </div>
        <div class="checks"><span class="bk-label">Вікові категорії учнів</span>
          ${AGES.map((a) => `<label class="messenger"><input type="checkbox" name="ages" value="${a}"${ages.includes(a) ? ' checked' : ''}> ${ageLabel(a, 'uk')}</label>`).join('')}
        </div>
        ${input('video_url', 'Відеознайомство', 'посилання на YouTube, Vimeo або інше відео викладача', 300, 'https://youtu.be/…')}
      </div>
      <div class="panel">
        <h2 class="panel-title">Повний профіль <small class="muted">— порожні розділи на сайті не показуються</small></h2>
        ${area('bio', 'Про викладача', 'розгорнуто: хто викладач, як допомагає учням', 5, 2000)}
        ${area('audience', 'Для кого підходять заняття', '', 4, 1500)}
        ${area('lessons_info', 'Як проходять уроки', '', 5, 2000)}
        ${area('method', 'Особливості методики', '', 5, 2000)}
      </div>
      <details class="panel"${card.enObj && Object.keys(card.enObj).length ? ' open' : ''}>
        <summary class="panel-title">Англійська версія профілю <small class="muted">— для сайту англійською; порожнє поле — показується українська</small></summary>
        ${[['name', 'Ім’я латиницею', 80, 1], ['role', 'Підзаголовок', 120, 1], ['about', 'Короткий опис для картки', 300, 3], ['level_proof', 'Чим підтверджено рівень', 200, 1], ['experience', 'Досвід викладання', 200, 1], ['education', 'Освіта', 300, 1], ['certificates', 'Сертифікати', 600, 2],
          ['specialization', 'Спеціалізація', 300, 2], ['bio', 'Про викладача', 2000, 5], ['audience', 'Для кого', 1500, 3], ['lessons_info', 'Як проходять уроки', 2000, 4], ['method', 'Особливості методики', 2000, 4]]
          .map(([k, label, max, rows]) => `<label>${label} (EN)<textarea name="en_${k}" rows="${rows}" maxlength="${max}">${h((card.enObj || {})[k] || '')}</textarea></label>`).join('')}
      </details>
      <div class="settings-actions"><button class="btn btn-dark">${isNew ? 'Створити профіль' : 'Зберегти'}</button></div>
    </form>
    ${!isNew ? `
    <div class="panel">
      <h2 class="panel-title">Видалення</h2>
      ${links.students || links.bookings || links.lessons
        ? `<p class="muted">Видалити не можна: з викладачем пов’язані учні (${links.students}), записи (${links.bookings}) і проведені заняття (${links.lessons}). Приховайте профіль — дані збережуться.</p>`
        : del(`/admin/teachers/${card.id}/delete`, 'Видалити профіль', 'Видалити профіль викладача остаточно? Відгуки залишаться без прив’язки.')}
    </div>` : ''}`;
  return adminLayout(ctx, 'teachers', { title: isNew ? 'Новий викладач' : `Викладач: ${card.name}`, content, counts, error, notice });
}


// ---------- Відгуки ----------

const REVIEW_KINDS = [
  ['text', 'Текстовий відгук'], ['screenshot', 'Скриншот відгуку'], ['video', 'Відеовідгук'],
  ['story', 'Історія прогресу (було / стало)'], ['photo', 'Фото з уроку'],
];
function adminReviewsPage(ctx, { reviews, teachers, counts, error }) {
  const kindName = (k) => (REVIEW_KINDS.find(([x]) => x === k) || [, 'Текстовий відгук'])[1];
  const content = `
    <p class="admin-hint">Публікуйте лише справжні відгуки з дозволу авторів. Скриншоти — без телефонів і прізвищ (замажте перед завантаженням). Фото з уроків — тільки з письмовою згодою учня або батьків (для дітей — батьків).</p>
    <div class="admin-cards">
      ${reviews.map((r) => `
        <div class="panel admin-card${r.status === 'pending' ? ' admin-card-pending' : ''}">
          <p><span class="tag">${kindName(r.kind)}</span>${r.status === 'pending' ? ' <span class="tag tag-accent">Чекає перевірки</span>' : ''}${r.kind === 'photo' && !r.consent ? ' <span class="tag tag-accent">Немає згоди — не показується</span>' : ''}</p>
          ${r.image ? `<img class="admin-review-img" src="${h(r.image)}" alt="" loading="lazy">` : ''}
          ${r.video_url ? `<p class="small"><a href="${h(r.video_url)}" target="_blank" rel="noopener">▶ ${h(r.video_url)}</a></p>` : ''}
          ${r.title ? `<p><b>${h(r.title)}</b></p>` : ''}
          ${r.before_text || r.after_text ? `<p class="small">Було: ${h(r.before_text || '—')}<br>Стало: ${h(r.after_text || '—')}</p>` : ''}
          ${r.text ? `<blockquote class="review-text">${h(r.text)}</blockquote>` : ''}
          <p><b>— ${h(r.name)}</b>${r.user_email ? ` <span class="muted small">· ${h(r.user_email)}</span>` : ''}</p>
          <p class="muted">${r.teacher_name ? `Викладач: ${h(r.teacher_name)}` : 'Про школу'}</p>
          <div class="admin-card-actions">
            ${r.status === 'pending' ? `<form method="post" action="/admin/reviews/${r.id}/publish"><button class="btn btn-small btn-dark">Опублікувати</button></form>` : ''}
            ${del(`/admin/reviews/${r.id}/delete`)}
          </div>
        </div>`).join('')}
      <div class="panel admin-card admin-card-new">
        <h2 class="panel-title">Додати відгук</h2>
        <form method="post" action="/admin/reviews" enctype="multipart/form-data" class="form" data-review-form>
          <label>Тип<select name="kind">${REVIEW_KINDS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
          <label>Ім’я автора <span class="optional">— як підписати: «Марія, 16 років» або «Мама Сашка»</span><input name="name" required maxlength="80"></label>
          <label>Про кого<select name="teacher">${teachers.map((tc) => `<option value="${tc.id}">${h(tc.name)}</option>`).join('')}<option value="">Про школу</option></select></label>
          <label data-kinds="story">Заголовок історії<input name="title" maxlength="120" placeholder="Від страху говорити до співбесіди англійською"></label>
          <div class="form-2" data-kinds="story">
            <label>Було<textarea name="before" rows="2" maxlength="400"></textarea></label>
            <label>Стало<textarea name="after" rows="2" maxlength="400"></textarea></label>
          </div>
          <label data-kinds="video">Посилання на відео<input name="video_url" maxlength="300" placeholder="https://youtu.be/…"></label>
          <label data-kinds="screenshot photo">Зображення <span class="optional">— JPG, PNG або WEBP до 3 МБ</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
          <label data-kinds="photo" class="checkbox"><input type="checkbox" name="consent" value="1"> Маю письмову згоду учня (для дитини — батьків) на публікацію цього фото</label>
          <label>Текст <span class="optional">— для фото й скриншоту: короткий підпис</span><textarea name="text" rows="4" maxlength="800"></textarea></label>
          <button class="btn btn-dark">Додати</button>
        </form>
      </div>
    </div>`;
  return adminLayout(ctx, 'reviews', { title: 'Відгуки й матеріали довіри', content, counts, error });
}

// ---------- Заявки (воронка) ----------

const LEAD_STATUS = {
  new: 'Нова заявка', contacted: 'Менеджер зв’язався', trial_booked: 'Записано на пробне', trial_done: 'Пробне проведено',
  deciding: 'Очікує рішення', bought: 'Придбав абонемент', refused: 'Відмовився',
};
const LEAD_PILL = { new: 'pill-pending', contacted: '', trial_booked: '', trial_done: '', deciding: 'pill-pending', bought: 'pill-paid', refused: 'pill-cancelled' };
const leadSource = (r) => r.utm_source || r.source || '';
const goalText = (g) => { try { return require('./pages').goalLabel(g, 'uk'); } catch { return g; } };

function leadsTable(rows, { compact = false } = {}) {
  if (!rows.length) return '<p class="muted">Заявок немає.</p>';
  return `
    <div class="table-wrap"><table class="table leads">
      <thead><tr><th>Заявка</th><th>Контакт</th><th>Пробне</th>${compact ? '' : '<th>Джерело</th>'}<th>Статус</th>${compact ? '' : '<th>Нотатка менеджера</th>'}<th></th></tr></thead>
      <tbody>
      ${rows.map((r) => `
        <tr class="${r.status === 'new' ? 'row-new' : ''}">
          <td><b>${h(r.name)}</b>${r.age ? `<br><small>${h(String(r.age))} р.</small>` : ''}${r.goal ? `<br><small class="muted">${h(goalText(r.goal))}</small>` : ''}${r.subject && r.subject !== 'english' ? `<br><small class="tag">${h(r.subject)}</small>` : ''}<br><small class="muted">${dateTime(r.created_at, 'uk')}</small></td>
          <td class="nowrap">${r.phone ? `<a href="tel:${h(r.phone)}">${h(r.phone)}</a>` : ''}${r.messenger ? `<br><small>${h(r.messenger)}</small>` : ''}${r.contact ? `<br><small>${h(r.contact)}</small>` : ''}</td>
          <td>${r.booking_date ? `${h(r.booking_date)} ${h(r.booking_time || '')}<br><small class="muted">${r.teacher_name ? h(r.teacher_name) : 'викладач не обраний'}${r.booking_status === 'cancelled' ? ' · скасовано' : ''}</small>` : (r.pick_teacher ? '<small>просили підібрати</small>' : '<small class="muted">—</small>')}${r.message ? `<br><small class="muted">${h(r.message)}</small>` : ''}</td>
          ${compact ? '' : `<td><small>${h(leadSource(r) || 'прямий')}${r.utm_campaign ? `<br>${h(r.utm_campaign)}` : ''}${r.utm_medium ? `<br><span class="muted">${h(r.utm_medium)}</span>` : ''}</small></td>`}
          <td>
            <form method="post" action="/admin/requests/${r.id}/status" class="inline-form">
              <select name="status" onchange="this.form.submit()" aria-label="Статус">${Object.entries(LEAD_STATUS).map(([k, v]) => `<option value="${k}"${r.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
              <noscript><button class="btn btn-small btn-ghost">OK</button></noscript>
            </form>
          </td>
          ${compact ? '' : `<td><form method="post" action="/admin/requests/${r.id}/note" class="inline-form"><textarea name="note" rows="2" maxlength="500" aria-label="Нотатка">${h(r.manager_note || '')}</textarea><button class="btn btn-small btn-ghost">Зберегти</button></form></td>`}
          <td>${del(`/admin/requests/${r.id}/delete`, '×', 'Видалити заявку?')}</td>
        </tr>`).join('')}
      </tbody>
    </table></div>`;
}

function adminLeads(ctx, { rows, all, filter, sources, counts }) {
  const byStatus = Object.fromEntries(Object.keys(LEAD_STATUS).map((k) => [k, all.filter((r) => r.status === k).length]));
  const q = (extra) => { const p = new URLSearchParams(Object.entries({ ...filter, ...extra }).filter(([, v]) => v)); const x = p.toString(); return `/admin/requests${x ? `?${x}` : ''}`; };
  const content = `
    <p class="admin-hint">Заявки на пробний урок. Статус змінюється автоматично: запис → «Записано на пробне», проведений пробний → «Пробне проведено», підтверджена оплата → «Придбав абонемент». Решту менеджер ставить вручну.</p>
    <nav class="filters filters-left">
      <a class="chip-link" href="${q({ status: '' })}"${!filter.status ? ' aria-current="true"' : ''}>Усі · ${all.length}</a>
      ${Object.entries(LEAD_STATUS).map(([k, v]) => `<a class="chip-link" href="${q({ status: k })}"${filter.status === k ? ' aria-current="true"' : ''}>${v} · ${byStatus[k]}</a>`).join('')}
    </nav>
    <form method="get" class="form filter-form">
      <input type="hidden" name="status" value="${h(filter.status || '')}">
      <label>З<input type="date" name="from" value="${h(filter.from || '')}"></label>
      <label>По<input type="date" name="to" value="${h(filter.to || '')}"></label>
      <label>Джерело<select name="source"><option value="">усі</option>${sources.map((x) => `<option${filter.source === x ? ' selected' : ''}>${h(x)}</option>`).join('')}</select></label>
      <button class="btn btn-small btn-dark">Показати</button>
    </form>
    ${leadsTable(rows)}`;
  return adminLayout(ctx, 'requests', { title: 'Заявки', content, counts });
}

// ---------- Маркетинг ----------

// Простий стовпчиковий графік одного ряду (без другої осі); значення — у підказці й таблиці нижче.
function barChart(series, key, { label, format = (v) => String(v) }) {
  const max = Math.max(...series.map((x) => x[key]), 0);
  if (!max) return `<p class="muted small">${label}: за період даних немає.</p>`;
  return `
    <figure class="chart">
      <figcaption>${label} <small class="muted">· макс. ${format(max)}</small></figcaption>
      <div class="chart-bars" role="img" aria-label="${h(label)}">
        ${series.map((x) => `<span class="chart-bar" tabindex="0" style="--v:${(x[key] / max) * 100}%" data-tip="${h(`${x.day.slice(8, 10)}.${x.day.slice(5, 7)} — ${format(x[key])}`)}"><i></i></span>`).join('')}
      </div>
      <div class="chart-axis"><span>${series[0].day.slice(8, 10)}.${series[0].day.slice(5, 7)}</span><span>${series.at(-1).day.slice(8, 10)}.${series.at(-1).day.slice(5, 7)}</span></div>
    </figure>`;
}

function adminMarketing(ctx, { r, filter, subjects, teachers, counts, error }) {
  const m = (v) => money(v, 'uk');
  const tile = (label, value, note = '') => `<div class="panel stat"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  const content = `
    <form method="get" class="form filter-form">
      <label>З<input type="date" name="from" value="${filter.from}"></label>
      <label>По<input type="date" name="to" value="${filter.to}"></label>
      ${subjects.length > 1 ? `<label>Предмет<select name="subject"><option value="">усі</option>${subjects.map((s) => `<option value="${h(s.slug)}"${filter.subject === s.slug ? ' selected' : ''}>${h(s.name_uk)}</option>`).join('')}</select></label>` : ''}
      <label>Викладач<select name="teacher"><option value="">усі</option>${teachers.map((tc) => `<option value="${tc.id}"${filter.teacher === tc.id ? ' selected' : ''}>${h(tc.name)}</option>`).join('')}</select></label>
      <button class="btn btn-small btn-dark">Показати</button>
    </form>
    <div class="stat-row">
      ${tile('Нові заявки', r.leads)}
      ${tile('Записались на пробне', r.trialsBooked, `скасовано: ${r.cancelled}`)}
      ${tile('Пробних проведено', r.trialsHeld, r.noShow ? `не прийшли: ${r.noShow}` : '')}
      ${tile('Нові покупці', r.buyers, `оплат: ${r.payments}`)}
    </div>
    <div class="stat-row">
      ${tile('Конверсія пробний → оплата', r.conversion === null ? '—' : `${r.conversion}%`, r.trialStudents ? `${r.converted} з ${r.trialStudents}` : 'немає проведених пробних')}
      ${tile('Виручка', m(r.revenue))}
      ${tile('Оплата викладачам', m(r.teacherPay), r.payMissing ? '<a href="/admin/subjects">задайте ставку в «Предмети й ціни»</a>' : 'за ставками предметів')}
      ${tile('Витрати на рекламу', m(r.adSpend), r.cac === null ? 'CAC: —' : `CAC: ${m(r.cac)} на покупця`)}
    </div>
    <div class="panel balance ${r.balance < 0 ? 'is-negative' : ''}"><span>Залишок після витрат (виручка − оплата викладачам − реклама)</span><b>${m(r.balance)}</b></div>

    <div class="charts">
      ${barChart(r.series, 'leads', { label: 'Заявки по днях' })}
      ${barChart(r.series, 'revenue', { label: 'Виручка по днях', format: m })}
    </div>

    <h2 class="dash-title">Джерела</h2>
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Джерело (utm_source)</th><th>Заявки</th><th>Записались на пробне</th><th>Нові покупці</th><th>Виручка</th><th>Реклама</th><th>CAC</th></tr></thead>
      <tbody>${r.bySource.map((x) => `<tr><td>${h(x.source)}</td><td>${x.leads}</td><td>${x.trials}</td><td>${x.buyers}</td><td>${m(x.revenue)}</td><td>${x.spend ? m(x.spend) : '—'}</td><td>${x.spend && x.buyers ? m(Math.round(x.spend / x.buyers)) : '—'}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">За період немає даних.</td></tr>'}</tbody>
    </table></div>

    <h2 class="dash-title">Витрати на рекламу</h2>
    <p class="admin-hint">Вносьте суму з рекламного кабінету (Meta, Google, TikTok) за день або тиждень. Канал пишіть так само, як utm_source у посиланнях реклами (напр. facebook, instagram, google) — тоді CAC порахується по джерелу.</p>
    <form method="post" action="/admin/marketing/spend" class="form filter-form">
      <label>Дата<input type="date" name="date" value="${filter.to}" required></label>
      <label>Канал<input name="channel" required maxlength="40" placeholder="facebook" list="channels"></label>
      <datalist id="channels"><option>facebook</option><option>instagram</option><option>google</option><option>tiktok</option></datalist>
      <label>Кампанія<input name="campaign" maxlength="80"></label>
      <label>Сума, ₴<input name="amount" required inputmode="numeric" maxlength="8"></label>
      <button class="btn btn-small btn-dark">Додати</button>
    </form>
    ${r.spendRows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Дата</th><th>Канал</th><th>Кампанія</th><th>Сума</th><th></th></tr></thead><tbody>
      ${r.spendRows.map((x) => `<tr><td>${h(x.date)}</td><td>${h(x.channel)}</td><td>${h(x.campaign || '')}</td><td>${m(x.amount)}</td><td>${del(`/admin/marketing/spend/${x.id}/delete`, '×', 'Видалити витрату?')}</td></tr>`).join('')}
    </tbody></table></div>` : ''}

    <details class="panel"><summary>Дані по днях (таблиця)</summary>
      <div class="table-wrap"><table class="table"><thead><tr><th>День</th><th>Заявки</th><th>Виручка</th></tr></thead><tbody>
        ${r.series.filter((x) => x.leads || x.revenue).map((x) => `<tr><td>${x.day}</td><td>${x.leads}</td><td>${m(x.revenue)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Порожньо</td></tr>'}
      </tbody></table></div>
    </details>`;
  return adminLayout(ctx, 'marketing', { title: 'Маркетинг і фінанси', content, counts, error });
}

// ---------- Предмети й ціни ----------

function adminSubjects(ctx, { subjects, teachersBySubject, counts, error }) {
  const num = (v) => (v === null || v === undefined ? '' : String(v));
  const content = `
    <p class="admin-hint">Тут вмикаються предмети й задаються їхні ціни та внутрішня оплата викладачам (клієнтам не показується). <b>Ціни англійської</b> редагуються в <a href="/admin/settings">Налаштуваннях</a> — тут для англійської лише ставка викладача й опис. Вже оплачені абонементи не змінюються: сума й кількість занять зберігаються в замовленні на момент покупки.</p>
    ${subjects.map((s) => {
      const en = s.slug === 'english';
      const teachers = teachersBySubject[s.slug] || [];
      return `
      <form method="post" action="/admin/subjects/${h(s.slug)}" class="panel form settings subject-card${s.active ? '' : ' is-hidden'}">
        <div class="subject-head">
          <h2 class="panel-title">${h(s.name_uk)} ${s.active ? '<span class="pill pill-paid">Активний — видно на сайті</span>' : '<span class="pill pill-cancelled">Прихований</span>'}</h2>
          ${s.active && !en ? `<a href="/${h(s.slug)}" target="_blank">Сторінка предмета</a>` : ''}
          ${!s.active ? `<a href="/${h(s.slug)}" target="_blank">Попередній перегляд (лише для адміна)</a>` : ''}
        </div>
        <div class="form-2">
          <label>Назва (укр.)<input name="name_uk" required maxlength="60" value="${h(s.name_uk)}"></label>
          <label>Назва (англ.)<input name="name_en" required maxlength="60" value="${h(s.name_en)}"></label>
        </div>
        ${en ? '' : `
        <div class="form-3">
          <label>Ціна заняття, ₴<input name="price_single" inputmode="numeric" maxlength="6" value="${num(s.price_single)}"></label>
          <label>Занять в абонементі<input name="pack_lessons" inputmode="numeric" maxlength="3" value="${num(s.pack_lessons)}"></label>
          <label>Ціна абонемента, ₴<input name="pack_price" inputmode="numeric" maxlength="7" value="${num(s.pack_price)}"></label>
        </div>`}
        <div class="form-2">
          <label>Оплата викладачу за заняття, ₴ <span class="optional">— внутрішнє, не показується клієнтам</span><input name="teacher_pay" inputmode="numeric" maxlength="6" value="${num(s.teacher_pay)}"></label>
          <label>Оплата викладачу за пробний, ₴ <span class="optional">— 0, якщо не оплачується</span><input name="teacher_pay_trial" inputmode="numeric" maxlength="6" value="${num(s.teacher_pay_trial)}"></label>
        </div>
        <div class="form-2">
          <label>Опис для сторінки (укр.)<textarea name="intro_uk" rows="3" maxlength="800">${h(s.intro_uk || '')}</textarea></label>
          <label>Опис для сторінки (англ.)<textarea name="intro_en" rows="3" maxlength="800">${h(s.intro_en || '')}</textarea></label>
        </div>
        <label>Матеріали <span class="optional">— кожен з нового рядка</span><textarea name="materials" rows="3" maxlength="1500">${h(s.materials || '')}</textarea></label>
        <p class="small">Викладачі предмета: ${teachers.length ? teachers.map((x) => h(x.name)).join(', ') : '<b>немає</b> — призначте в профілі викладача (розділ «Викладачі» → «Предмети»)'}</p>
        <div class="settings-actions">
          ${en ? '<input type="hidden" name="active" value="1">' : `<label class="checkbox"><input type="checkbox" name="active" value="1"${s.active ? ' checked' : ''}> Активувати предмет (показати на сайті й у записі)</label>`}
          <button class="btn btn-dark">Зберегти</button>
        </div>
      </form>`;
    }).join('')}
    <form method="post" action="/admin/subjects-new" class="panel form settings">
      <h2 class="panel-title">Додати новий предмет</h2>
      <p class="muted small">Предмет створюється прихованим. Потім задайте ціни, призначте викладачів і активуйте — сторінка предмета, запис і картки викладачів з’являться автоматично.</p>
      <div class="form-3">
        <label>Назва (укр.)<input name="name_uk" required maxlength="60" placeholder="Німецька мова"></label>
        <label>Назва (англ.)<input name="name_en" required maxlength="60" placeholder="German"></label>
        <label>Адреса сторінки <span class="optional">— латиницею</span><input name="slug" required maxlength="20" pattern="[a-z][a-z0-9-]{1,19}" placeholder="german"></label>
      </div>
      <button class="btn btn-dark">Створити предмет</button>
    </form>`;
  return adminLayout(ctx, 'subjects', { title: 'Предмети й ціни', content, counts, error });
}

module.exports = { adminSubjects, adminMarketing, LEAD_STATUS, leadSource, leadsTable, adminLeads, REVIEW_KINDS, adminReviewsPage, del, adminTeachersList, adminTeacherEdit, money, dateTime, icon, config };
