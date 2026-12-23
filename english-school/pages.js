// Нові сторінки сайту: запис на пробний урок без реєстрації, профілі викладачів, напрями навчання, Inkwell Progress.
// Тексти — одразу двома мовами: L(lang, 'українською', 'English').

const config = require('./config');
const { t } = require('./i18n');
const { layout, h, icon, money, day, dayLabel, contactLinks } = require('./views');

const L = (lang, uk, en) => (lang === 'en' ? en : uk);
const LOCALES = { uk: 'uk-UA', en: 'en-GB' };
const longDay = (date, lang) => new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALES[lang], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

const GOALS = ['school', 'nmt', 'speaking', 'zero', 'exam', 'work', 'other'];
const goalLabel = (g, lang) => ({
  school: L(lang, 'Шкільна програма', 'School curriculum'),
  nmt: L(lang, 'Підготовка до НМТ', 'NMT exam prep'),
  speaking: L(lang, 'Розмовна англійська', 'Speaking'),
  zero: L(lang, 'Англійська з нуля', 'English from zero'),
  exam: L(lang, 'IELTS / TOEFL / іспит', 'IELTS / TOEFL / exam'),
  work: L(lang, 'Для роботи чи переїзду', 'Work or relocation'),
  other: L(lang, 'Інше', 'Other'),
}[g] || g);

const MESSENGER_OPTIONS = ['telegram', 'viber', 'whatsapp', 'phone'];

// Фото або ініціал викладача.
function avatar(teacher, size = 64) {
  return teacher.photo
    ? `<img class="tp-avatar" src="${h(teacher.photo)}" alt="" width="${size}" height="${size}" loading="lazy">`
    : `<span class="tp-avatar tp-avatar-letter" style="width:${size}px;height:${size}px">${h(String(teacher.name || '?')[0])}</span>`;
}

// ---------- Запис на пробний урок без реєстрації ----------
// teachers: [{ id, name, photo, role, days: [{ date, times: [...] }] }]; any: [{ date, times }] — час, коли вільний хоч хтось.
function trialWizard(ctx, { teachers, any, picked = {}, values = {}, error = null, stamp, subjects = [] }) {
  const { lang } = ctx;
  const hasSlots = any.length > 0;
  const who = picked.teacher || (teachers.length === 1 ? String(teachers[0].id) : 'any');
  const v = (k) => h(values[k] || '');
  const dayTabs = (owner, days) => `
    <div class="bk-panel" data-owner="${h(owner)}"${owner === who ? '' : ' data-hidden'}>
      ${days.length ? `
      <div class="bk-days" role="tablist" aria-label="${h(L(lang, 'Дата', 'Date'))}">
        ${days.map((d, i) => `<button type="button" class="bk-day${i === 0 ? ' is-on' : ''}" data-day="${d.date}">${h(dayLabel(d.date, lang))}</button>`).join('')}
      </div>
      ${days.map((d, i) => `
      <fieldset class="bk-times" data-day="${d.date}"${i === 0 ? '' : ' data-later'}>
        <legend class="bk-times-date">${h(longDay(d.date, lang))}</legend>
        ${d.times.map((time) => {
          const value = `${owner}|${d.date}|${time}`;
          return `<label class="slot slot-check"><input type="radio" name="slot" value="${h(value)}"${picked.slot === value ? ' checked' : ''} required><span>${time}</span></label>`;
        }).join('')}
      </fieldset>`).join('')}` : `<p class="muted">${L(lang, 'У цього викладача найближчими днями немає вільного часу. Оберіть іншого або «Допоможіть мені підібрати».', 'This teacher has no free time in the coming days. Pick another teacher or “Help me choose”.')}</p>`}
    </div>`;

  const body = `
<section class="booking">
  <div class="container container-narrow">
    <p class="eyebrow">${L(lang, `Безкоштовно · ${config.trialMinutes} хвилин · онлайн`, `Free · ${config.trialMinutes} minutes · online`)}</p>
    <h1 class="bk-title">${L(lang, 'Запис на безкоштовний пробний урок', 'Book a free trial lesson')}</h1>
    <p class="lead">${L(lang, 'Без реєстрації та пароля. Оберіть викладача й зручний час, залиште контакт — і все.', 'No sign-up, no password. Pick a teacher and a time, leave your contact — that’s it.')}</p>
    <ul class="bk-benefits">
      <li>${icon.check} ${L(lang, 'Визначимо поточний рівень', 'We’ll find your current level')}</li>
      <li>${icon.check} ${L(lang, 'Складемо план навчання під вашу мету', 'We’ll plan lessons for your goal')}</li>
      <li>${icon.check} ${L(lang, 'Без оплати й зобов’язань', 'No payment, no commitment')}</li>
    </ul>
    ${error ? `<div class="flash flash-error" role="alert">${h(error)}</div>` : ''}

    <form class="bk-form form" method="post" action="/trial/book" novalidate data-trial-form>
      <input type="hidden" name="stamp" value="${h(stamp)}">
      <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
      ${subjects.length > 1 ? `
      <fieldset class="bk-step">
        <legend><span class="bk-num">0</span> ${L(lang, 'Предмет', 'Subject')}</legend>
        <div class="bk-subjects">${subjects.map((s) => `<label class="messenger"><input type="radio" name="subject" value="${h(s.slug)}"${(values.subject || 'english') === s.slug ? ' checked' : ''}> ${h(L(lang, s.name_uk, s.name_en))}</label>`).join('')}</div>
      </fieldset>` : ''}

      ${hasSlots ? `
      <fieldset class="bk-step" id="step-teacher">
        <legend><span class="bk-num">1</span> ${L(lang, 'Викладач', 'Teacher')}</legend>
        <div class="bk-teachers">
          ${teachers.length > 1 ? `
          <label class="bk-teacher">
            <input type="radio" name="teacher" value="any"${who === 'any' ? ' checked' : ''}>
            <span class="tp-avatar tp-avatar-letter" style="width:56px;height:56px">✦</span>
            <span><b>${L(lang, 'Допоможіть мені підібрати', 'Help me choose')}</b><small>${L(lang, 'Підберемо викладача під вік і мету — покажемо весь вільний час', 'We’ll match a teacher to your age and goal — showing all free times')}</small></span>
          </label>` : ''}
          ${teachers.map((tc) => `
          <label class="bk-teacher">
            <input type="radio" name="teacher" value="${tc.id}"${who === String(tc.id) ? ' checked' : ''}>
            ${avatar(tc, 56)}
            <span><b>${h(tc.name)}</b><small>${h(tc.role || '')}</small>${tc.profileId ? `<a class="bk-profile" href="/teachers/${tc.profileId}" target="_blank" rel="noopener">${L(lang, 'Профіль', 'Profile')}</a>` : ''}</span>
          </label>`).join('')}
        </div>
      </fieldset>

      <fieldset class="bk-step" id="step-time">
        <legend><span class="bk-num">2</span> ${L(lang, 'Дата й час', 'Date and time')} <span class="muted small">${L(lang, '(за Києвом)', '(Kyiv time)')}</span></legend>
        ${teachers.length > 1 ? dayTabs('any', any) : ''}
        ${teachers.map((tc) => dayTabs(String(tc.id), tc.days)).join('')}
      </fieldset>` : `
      <div class="panel bk-empty">
        <h2 class="panel-title">${L(lang, 'Підберемо час разом', 'Let’s find a time together')}</h2>
        <p class="muted">${L(lang, 'Зараз усі години в розкладі зайняті. Залиште контакт — менеджер зв’яжеться з вами й запропонує найближчий вільний час.', 'All times are booked right now. Leave your contact — our manager will get in touch with the nearest free time.')}</p>
        <input type="hidden" name="callback" value="1">
      </div>`}

      <fieldset class="bk-step" id="step-contact">
        <legend><span class="bk-num">${hasSlots ? 3 : 1}</span> ${L(lang, 'Контакти', 'Contact')}</legend>
        <div class="form-2">
          <label>${L(lang, 'Ім’я', 'Name')}<input name="name" value="${v('name')}" required maxlength="80" autocomplete="name" placeholder="${h(L(lang, 'Як до вас звертатися', 'Your name'))}"></label>
          <label>${L(lang, 'Телефон', 'Phone')}<input name="phone" type="tel" value="${v('phone')}" required maxlength="20" autocomplete="tel" inputmode="tel" placeholder="+380 67 000 00 00"></label>
        </div>
        <div class="bk-messengers" role="radiogroup" aria-label="${h(L(lang, 'Де вам зручніше писати', 'Preferred messenger'))}">
          <span class="bk-label">${L(lang, 'Де вам зручніше отримати посилання на урок?', 'Where should we send the lesson link?')}</span>
          ${MESSENGER_OPTIONS.map((m) => `<label class="messenger"><input type="radio" name="messenger" value="${m}"${(values.messenger || 'telegram') === m ? ' checked' : ''}> ${h(t(lang, `messenger.${m}`))}</label>`).join('')}
        </div>
        <div class="form-2">
          <label>${L(lang, 'Вік учня', 'Student’s age')}<input name="age" type="number" min="3" max="99" value="${v('age')}" required inputmode="numeric" placeholder="${h(L(lang, 'Напр. 9 або 32', 'e.g. 9 or 32'))}"></label>
          <label><span>${L(lang, 'Мета', 'Goal')} <span class="optional">— ${L(lang, 'необов’язково', 'optional')}</span></span>
            <select name="goal"><option value="">—</option>${GOALS.map((g) => `<option value="${g}"${values.goal === g ? ' selected' : ''}>${h(goalLabel(g, lang))}</option>`).join('')}</select>
          </label>
        </div>
        <label class="check"><input type="checkbox" name="agree" value="1" required${values.agree ? ' checked' : ''}> <span>${L(lang, 'Погоджуюся на обробку імені, телефону й віку учня для запису на урок відповідно до', 'I agree to the processing of my name, phone and the student’s age to book the lesson under the')} <a href="/privacy" target="_blank">${L(lang, 'політики конфіденційності', 'privacy policy')}</a>.</span></label>
      </fieldset>

      <div class="bk-summary" data-summary hidden></div>
      <button class="btn btn-dark btn-block bk-submit" type="submit">${hasSlots ? L(lang, 'Підтвердити запис', 'Confirm booking') : L(lang, 'Залишити контакт', 'Leave my contact')} ${icon.arrow}</button>
      <p class="form-note">${L(lang, 'Пароль не потрібен. Створити особистий кабінет можна після запису.', 'No password needed. You can create a personal account after booking.')}</p>
    </form>
  </div>
</section>`;
  return layout(ctx, { title: L(lang, 'Запис на безкоштовний пробний урок', 'Book a free trial lesson'), body, bodyClass: 'page-booking', events: [{ name: 'InitiateCheckout', track: 'trial_form_view' }] });
}

// Сторінка після запису: дата, час, викладач; пропозиція створити кабінет.
function trialDone(ctx, { lead, booking, teacher, token, canClaim, events = [], error = null, values = {} }) {
  const { lang } = ctx;
  const when = booking ? `${capital(longDay(booking.date, lang))}, ${booking.time}` : '';
  const body = `
<section class="booking booking-done">
  <div class="container container-narrow">
    <div class="done-card">
      <span class="done-icon">${icon.check}</span>
      <p class="eyebrow">${booking ? L(lang, 'Ви записані', 'You’re booked') : L(lang, 'Заявку отримано', 'Request received')}</p>
      <h1>${booking ? L(lang, 'До зустрічі на пробному уроці!', 'See you at your trial lesson!') : L(lang, 'Дякуємо! Ми зв’яжемося з вами', 'Thank you! We’ll get in touch')}</h1>
      ${booking ? `
      <dl class="done-details">
        <div><dt>${L(lang, 'Коли', 'When')}</dt><dd>${h(when)} <small>${L(lang, '(за Києвом)', '(Kyiv time)')}</small></dd></div>
        <div><dt>${L(lang, 'Тривалість', 'Duration')}</dt><dd>${config.trialMinutes} ${t(lang, 'unit.min')} · ${L(lang, 'онлайн', 'online')} (Zoom / Google Meet)</dd></div>
        <div><dt>${L(lang, 'Викладач', 'Teacher')}</dt><dd>${h(teacher ? teacher.name : '')}${lead && lead.pick_teacher ? ` <small>${L(lang, '— менеджер може запропонувати іншого під вашу мету', '— our manager may suggest another one for your goal')}</small>` : ''}</dd></div>
        <div><dt>${L(lang, 'Вартість', 'Price')}</dt><dd>${L(lang, 'Безкоштовно', 'Free')}</dd></div>
      </dl>
      <p class="muted">${L(lang, 'Менеджер напише вам у месенджер, підтвердить час і надішле посилання на урок. Щоб перенести — просто напишіть нам.', 'Our manager will message you to confirm and send the lesson link. To reschedule, just message us.')}</p>
      <div class="done-actions">
        <a class="btn btn-ghost btn-small" href="/trial/ics/${h(token)}">${icon.clock} ${L(lang, 'Додати в календар', 'Add to calendar')}</a>
      </div>` : `<p class="muted">${L(lang, 'Менеджер зв’яжеться з вами найближчим часом і запропонує зручний час.', 'Our manager will contact you shortly with a convenient time.')}</p>`}
      ${contactLinks('done-contacts')}
    </div>
    ${canClaim ? `
    <div class="panel claim" id="account">
      <h2 class="panel-title">${L(lang, 'Особистий кабінет — за бажанням', 'Personal account — optional')}</h2>
      <p class="muted">${L(lang, 'У кабінеті видно розклад, залишок занять і прогрес учня. Достатньо пошти й пароля — решту ми вже знаємо.', 'Your account shows the schedule, lessons left and progress. Just an email and a password — we already have the rest.')}</p>
      ${error ? `<div class="flash flash-error" role="alert">${h(error)}</div>` : ''}
      <form class="form form-2" method="post" action="/trial/claim/${h(token)}">
        <label>Email<input type="email" name="email" value="${h(values.email || '')}" required maxlength="120" autocomplete="email"></label>
        <label>${L(lang, 'Пароль (від 8 символів)', 'Password (8+ characters)')}<input type="password" name="password" minlength="8" required autocomplete="new-password"></label>
        <button class="btn btn-dark" type="submit">${L(lang, 'Створити кабінет', 'Create account')}</button>
      </form>
    </div>` : ''}
  </div>
</section>`;
  return layout(ctx, { title: L(lang, 'Запис підтверджено', 'Booking confirmed'), body, bodyClass: 'page-booking', events, noindex: true });
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

module.exports = { L, GOALS, goalLabel, MESSENGER_OPTIONS, avatar, longDay, capital, trialWizard, trialDone };
