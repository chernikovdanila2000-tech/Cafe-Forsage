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
          <label>Фото <span class="optional">— JPG, PNG або WEBP до 3 МБ, бажано квадратне. Лише справжнє фото викладача</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
          ${input('role', 'Підзаголовок', 'напр. «Викладачка для дітей і підлітків»', 120)}
          <label>Статус<select name="hidden"><option value="0"${card.hidden ? '' : ' selected'}>Активний — видно на сайті</option><option value="1"${card.hidden ? ' selected' : ''}>Прихований</option></select></label>
        </div>
        ${area('about', 'Коротко про викладача', '1–3 речення', 3, 600)}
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
        ${area('certificates', 'Сертифікати', 'кожен з нового рядка', 3, 600)}
        ${input('specialization', 'Спеціалізація', 'напр. розмовна, шкільна програма, НМТ', 300)}
        <div class="checks"><span class="bk-label">Вікові категорії учнів</span>
          ${AGES.map((a) => `<label class="messenger"><input type="checkbox" name="ages" value="${a}"${ages.includes(a) ? ' checked' : ''}> ${ageLabel(a, 'uk')}</label>`).join('')}
        </div>
        ${area('method', 'Методика навчання', 'як проходять уроки з цим викладачем', 5, 1500)}
        ${input('video_url', 'Відеознайомство', 'посилання на YouTube, Vimeo або інше відео викладача', 300, 'https://youtu.be/…')}
      </div>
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

module.exports = { del, adminTeachersList, adminTeacherEdit, money, dateTime, icon, config };
