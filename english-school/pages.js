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


// ---------- Блоки головної ----------

// Картка праворуч на першому екрані: актуальні ціни, щоб рішення можна було ухвалити одразу.
function heroOffer(lang) {
  const single = config.singleOf('individual');
  const month = config.packagesOf('individual').find((p) => p.base === 'monthly');
  const row = (name, price, note) => `<li><span>${name}${note ? `<small>${note}</small>` : ''}</span><b>${price}</b></li>`;
  return `
    <aside class="offer-card" aria-label="${h(L(lang, 'Ціни', 'Prices'))}">
      <p class="offer-top">${L(lang, 'Актуальні ціни', 'Current prices')}</p>
      <ul class="offer-list">
        ${row(L(lang, 'Пробний урок', 'Trial lesson'), L(lang, 'Безкоштовно', 'Free'), `${config.trialMinutes} ${t(lang, 'unit.min')} · ${L(lang, 'рівень і план', 'level & plan')}`)}
        ${row(L(lang, 'Індивідуальне заняття', 'One-to-one lesson'), money(single.price, lang), `${config.lessonDuration} ${t(lang, 'unit.min')}`)}
        ${row(L(lang, `Абонемент ${month.lessons} занять`, `${month.lessons}-lesson package`), money(month.price, lang), month.save ? L(lang, `економія ${money(month.save, lang)}`, `save ${money(month.save, lang)}`) : '')}
        ${row(L(lang, 'У парі / у групі', 'Pair / group'), `${money(config.pairPrice, lang)} / ${money(config.groupPrice, lang)}`, L(lang, 'з людини за заняття', 'per person per lesson'))}
      </ul>
      <a class="btn btn-accent btn-block" href="/trial">${L(lang, 'Обрати час пробного уроку', 'Pick a trial time')} ${icon.arrow}</a>
      <p class="offer-note">${L(lang, 'Без реєстрації · відповідь менеджера в месенджері', 'No sign-up · manager replies in your messenger')}</p>
    </aside>`;
}

const BENEFITS = [
  ['teacher', 'Викладачі з підтвердженим рівнем', 'Teachers with a confirmed level', 'Рівень англійської й досвід кожного викладача — у його профілі.', 'Each teacher’s English level and experience are in their profile.'],
  ['match', 'Підбір викладача під вас', 'A teacher matched to you', 'Враховуємо вік, мету й характер учня. Не підійшов — замінимо.', 'We consider age, goal and personality. Not a fit? We’ll switch.'],
  ['plan', 'Рівень і персональний план', 'Level and a personal plan', 'На пробному визначаємо рівень і складаємо план під вашу мету.', 'At the trial we assess your level and plan for your goal.'],
  ['materials', 'Інтерактивні матеріали', 'Interactive materials', 'Ігри, квізи, аудіо й відео замість нудних вправ із підручника.', 'Games, quizzes, audio and video instead of dull textbook drills.'],
  ['time', 'Зручний розклад', 'A convenient schedule', 'Обираєте час самі — вранці, вдень чи ввечері, онлайн з будь-якого міста.', 'You choose the time — morning, afternoon or evening, online from anywhere.'],
  ['support', 'Підтримка менеджера', 'Manager support', 'Перенести урок, змінити викладача чи оплату — пишіть у месенджер.', 'Reschedule, switch teacher or sort payment — just message us.'],
];
function benefitsBlock(lang) {
  return `
<section class="section" id="benefits">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${L(lang, 'Чому Inkwell', 'Why Inkwell')}</p>
      <h2>${L(lang, 'Що ви отримуєте з першого уроку', 'What you get from the very first lesson')}</h2>
    </div>
    <div class="benefits">
      ${BENEFITS.map(([, tu, te, du, de], i) => `<article class="benefit"><span class="benefit-num">0${i + 1}</span><h3>${L(lang, tu, te)}</h3><p>${L(lang, du, de)}</p></article>`).join('')}
    </div>
  </div>
</section>`;
}

// «Як проходять наші уроки»: з чого складається заняття, що входить у вартість і приклад інтерактивного завдання.
function lessonsBlock(lang) {
  const plan = [
    ['5', L(lang, 'Розминка', 'Warm-up'), L(lang, 'Коротка розмова англійською, повторення минулого уроку.', 'A short chat in English, review of the last lesson.')],
    ['15', L(lang, 'Нова тема', 'New topic'), L(lang, 'Пояснення на прикладах, з картками, аудіо чи відео.', 'Explained with examples, flashcards, audio or video.')],
    ['20', L(lang, 'Практика', 'Practice'), L(lang, 'Інтерактивні вправи й ігри — учень говорить більшу частину часу.', 'Interactive exercises and games — the student speaks most of the time.')],
    ['10', L(lang, 'Розмова', 'Speaking'), L(lang, 'Використовуємо нові слова в живій розмові чи рольовій грі.', 'New words used in real conversation or role-play.')],
    ['5', L(lang, 'Підсумок і домашнє', 'Wrap-up & homework'), L(lang, 'Що вивчили, коротке домашнє завдання й нотатка в прогресі.', 'What we learned, short homework and a note in the progress log.')],
  ];
  const includes = [
    L(lang, `Заняття ${config.lessonDuration} хв наодинці з викладачем (або в парі / групі)`, `A ${config.lessonDuration}-min lesson one-to-one (or in a pair / group)`),
    L(lang, 'Інтерактивні матеріали й домашні завдання з перевіркою', 'Interactive materials and checked homework'),
    L(lang, 'Inkwell Progress: пройдені теми, результати тестів, коментарі викладача', 'Inkwell Progress: topics covered, test results, teacher comments'),
    L(lang, 'Щомісячний звіт і рекомендації, що робити далі', 'A monthly report with next-step recommendations'),
    L(lang, 'Перенесення уроку, якщо попередите за 24 години', 'Rescheduling with 24 hours’ notice'),
    L(lang, 'Підтримка менеджера в месенджері', 'Manager support in your messenger'),
  ];
  return `
<section class="section section-tint" id="lessons">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${L(lang, 'Як проходять наші уроки', 'How our lessons work')}</p>
      <h2>${L(lang, 'За що саме ви платите', 'What exactly you pay for')}</h2>
      <p class="muted">${L(lang, `Звичайне заняття триває ${config.lessonDuration} хвилин у Zoom або Google Meet. Ось як воно побудоване.`, `A regular lesson is ${config.lessonDuration} minutes on Zoom or Google Meet. Here’s how it’s built.`)}</p>
    </div>
    <div class="lesson-layout">
      <ol class="lesson-timeline">
        ${plan.map(([min, title, text]) => `<li><span class="lt-min">${min}<small>${t(lang, 'unit.min')}</small></span><div><h3>${title}</h3><p>${text}</p></div></li>`).join('')}
      </ol>
      <div class="lesson-side">
        <div class="panel includes">
          <h3>${L(lang, 'У вартість входить', 'Included in the price')}</h3>
          <ul>${includes.map((x) => `<li>${icon.check} ${x}</li>`).join('')}</ul>
        </div>
        ${quizDemo(lang)}
      </div>
    </div>
  </div>
</section>`;
}

// Приклад інтерактивного завдання з уроку — працює прямо на сторінці.
function quizDemo(lang) {
  const q = [
    { text: 'She ___ to school every day.', options: ['go', 'goes', 'going'], ok: 1 },
    { text: 'I have ___ apple.', options: ['a', 'an', 'the'], ok: 1 },
    { text: 'We ___ football yesterday.', options: ['play', 'played', 'plays'], ok: 1 },
  ];
  return `
        <div class="panel quiz" data-quiz>
          <p class="quiz-label">${L(lang, 'Приклад завдання з уроку · спробуйте', 'Sample lesson task · try it')}</p>
          ${q.map((item, i) => `
          <fieldset class="quiz-q">
            <legend>${i + 1}. ${h(item.text)}</legend>
            <div class="quiz-opts">${item.options.map((o, j) => `<button type="button" class="quiz-opt" data-ok="${j === item.ok ? 1 : 0}">${h(o)}</button>`).join('')}</div>
          </fieldset>`).join('')}
          <p class="quiz-result" data-quiz-result aria-live="polite"></p>
        </div>`;
}

const DIRECTIONS = [
  ['kids', 'Для дітей', 'For kids', '5–10 років', 'Ages 5–10', 'Через гру, пісні й мультфільми — без зубріння.', 'Through games, songs and cartoons — no cramming.'],
  ['teens', 'Для підлітків', 'For teens', '11–16 років', 'Ages 11–16', 'Шкільна програма, розмовна практика й упевненість.', 'School curriculum, speaking practice and confidence.'],
  ['adults', 'Для дорослих', 'For adults', '17+', '17+', 'Розмовна, для роботи, подорожей і переїзду.', 'Speaking, for work, travel and relocation.'],
  ['nmt', 'Підготовка до НМТ', 'NMT exam prep', '10–11 клас', 'Grades 10–11', 'Формат тесту, стратегії й регулярні пробні тести.', 'Test format, strategies and regular mock tests.'],
];
function directionsBlock(lang) {
  return `
<section class="section" id="directions">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${L(lang, 'Напрями', 'Programmes')}</p>
      <h2>${L(lang, 'Оберіть свій напрям', 'Choose your programme')}</h2>
    </div>
    <div class="directions">
      ${DIRECTIONS.map(([slug, tu, te, au, ae, du, de]) => `
      <a class="direction" href="/${slug}">
        <span class="direction-age">${L(lang, au, ae)}</span>
        <h3>${L(lang, tu, te)}</h3>
        <p>${L(lang, du, de)}</p>
        <span class="direction-more">${L(lang, 'Детальніше', 'Learn more')} ${icon.arrow}</span>
      </a>`).join('')}
    </div>
  </div>
</section>`;
}

// Кнопка запису внизу екрана на телефоні (ховається біля форми запису й на сторінках кабінету).
function stickyCta(lang) {
  return `<div class="sticky-cta" data-sticky-cta><a class="btn btn-dark btn-block" href="/trial">${L(lang, 'Безкоштовний пробний урок', 'Free trial lesson')} ${icon.arrow}</a></div>`;
}

// ---------- Викладачі ----------

const AGES = ['kids', 'teens', 'adults', 'nmt'];
const ageLabel = (a, lang) => ({
  kids: L(lang, 'Діти 5–10', 'Kids 5–10'), teens: L(lang, 'Підлітки 11–16', 'Teens 11–16'),
  adults: L(lang, 'Дорослі', 'Adults'), nmt: L(lang, 'Підготовка до НМТ', 'NMT prep'),
}[a] || a);
const agesOf = (card) => String(card.ages || '').split(',').filter((a) => AGES.includes(a));

// Відео: YouTube / Vimeo вбудовуються після кліку (швидше й без cookie до згоди), інше — посиланням.
function videoInfo(url) {
  const u = String(url || '').trim();
  let m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(u);
  if (m) return { kind: 'youtube', id: m[1], embed: `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0`, thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` };
  m = /vimeo\.com\/(?:video\/)?(\d{6,12})/.exec(u);
  if (m) return { kind: 'vimeo', id: m[1], embed: `https://player.vimeo.com/video/${m[1]}?autoplay=1&dnt=1` };
  return /^https:\/\/\S+$/i.test(u) ? { kind: 'link', url: u } : null;
}
function videoBlock(url, lang, name) {
  const v = videoInfo(url);
  if (!v) return '';
  if (v.kind === 'link') return `<a class="btn btn-ghost btn-small" href="${h(v.url)}" target="_blank" rel="noopener">▶ ${L(lang, 'Відеознайомство', 'Intro video')}</a>`;
  return `
    <div class="video-facade" data-video="${h(v.embed)}"${v.thumb ? ` style="background-image:url('${h(v.thumb)}')"` : ''}>
      <button type="button" class="video-play" aria-label="${h(L(lang, `Відтворити відео: ${name}`, `Play video: ${name}`))}">▶</button>
      <span class="video-caption">${L(lang, 'Коротке відеознайомство', 'Short intro video')}</span>
    </div>`;
}

// Картка у списку викладачів.
function teacherCard(c, lang) {
  const ages = agesOf(c);
  return `
  <article class="tcard">
    <a class="tcard-photo" href="/teachers/${c.id}">${c.photo ? `<img src="${h(c.photo)}" alt="${h(c.name)}" loading="lazy" width="320" height="320">` : `<span>${h(c.name[0])}</span>`}</a>
    <div class="tcard-body">
      <h3><a href="/teachers/${c.id}">${h(c.name)}</a></h3>
      ${c.english_level ? `<p class="tcard-level">${L(lang, 'Англійська', 'English')}: <b>${h(c.english_level)}</b>${c.level_proof ? ` <span class="verified" title="${h(c.level_proof)}">${icon.check} ${L(lang, 'підтверджено', 'verified')}</span>` : ''}</p>` : ''}
      ${c.role ? `<p class="tcard-role">${h(c.role)}</p>` : ''}
      ${c.about ? `<p class="tcard-about">${h(c.about)}</p>` : ''}
      ${ages.length ? `<ul class="chips">${ages.map((a) => `<li>${ageLabel(a, lang)}</li>`).join('')}</ul>` : ''}
      <div class="tcard-actions">
        ${c.accountId ? `<a class="btn btn-small btn-dark" href="/trial?teacher=${c.accountId}" data-track="book_click">${L(lang, 'Записатися', 'Book')}</a>` : ''}
        <a class="btn btn-small btn-ghost" href="/teachers/${c.id}">${L(lang, 'Профіль', 'Profile')}</a>
      </div>
      <div class="tcard-links">
        ${c.accountId ? `<a href="/schedule/${c.accountId}">${icon.clock} ${t(lang, 'schedule.button')}</a>` : ''}
        <a href="/teachers/${c.id}/reviews">${t(lang, 'teacherReviews.button')}${c.reviewCount ? ` <span class="count-badge">${c.reviewCount}</span>` : ''}</a>
      </div>
    </div>
  </article>`;
}

function teachersPage(ctx, { teachers, age, subject, subjects }) {
  const { lang } = ctx;
  const link = (q) => { const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v)); const x = p.toString(); return `/teachers${x ? `?${x}` : ''}`; };
  const body = `
<section class="section teachers-page">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">${L(lang, 'Наші викладачі', 'Our teachers')}</p>
      <h1>${L(lang, 'Оберіть свого викладача', 'Choose your teacher')}</h1>
      <p class="muted">${L(lang, 'Рівень, досвід, освіту й підхід кожного викладача видно в профілі. Не знаєте, кого обрати — ми підберемо на пробному уроці.', 'Each teacher’s level, experience, education and approach are in their profile. Not sure? We’ll match you at the trial lesson.')}</p>
    </div>
    <nav class="filters" aria-label="${h(L(lang, 'Фільтр', 'Filter'))}">
      ${subjects.length > 1 ? subjects.map((s) => `<a class="chip-link" href="${link({ subject: s.slug, age })}"${subject === s.slug ? ' aria-current="true"' : ''}>${h(L(lang, s.name_uk, s.name_en))}</a>`).join('') + '<span class="filters-sep"></span>' : ''}
      <a class="chip-link" href="${link({ subject: subjects.length > 1 ? subject : '' })}"${!age ? ' aria-current="true"' : ''}>${L(lang, 'Усі', 'All')}</a>
      ${AGES.map((a) => `<a class="chip-link" href="${link({ subject: subjects.length > 1 ? subject : '', age: a })}"${age === a ? ' aria-current="true"' : ''}>${ageLabel(a, lang)}</a>`).join('')}
    </nav>
    ${teachers.length ? `<div class="tcards">${teachers.map((c) => teacherCard(c, lang)).join('')}</div>`
      : `<p class="muted center">${L(lang, 'За цим фільтром викладачів поки немає.', 'No teachers match this filter yet.')} <a href="/trial">${L(lang, 'Допоможіть мені підібрати', 'Help me choose')}</a></p>`}
    <div class="center teachers-cta"><a class="btn btn-dark" href="/trial">${L(lang, 'Не знаю, кого обрати — підберіть мені', 'Not sure — match me with a teacher')} ${icon.arrow}</a></div>
  </div>
</section>`;
  return layout(ctx, { title: L(lang, 'Викладачі англійської', 'English teachers'), body });
}

function teacherProfile(ctx, { card, reviews, slots: free, subjects = [] }) {
  const { lang } = ctx;
  const ages = agesOf(card);
  const facts = [
    [L(lang, 'Рівень англійської', 'English level'), card.english_level ? `${h(card.english_level)}${card.level_proof ? `<small>${icon.check} ${L(lang, 'Підтверджено', 'Verified')}: ${h(card.level_proof)}</small>` : ''}` : ''],
    [L(lang, 'Досвід викладання', 'Teaching experience'), h(card.experience || '')],
    [L(lang, 'Освіта', 'Education'), h(card.education || '')],
    [L(lang, 'Сертифікати', 'Certificates'), h(card.certificates || '')],
    [L(lang, 'Спеціалізація', 'Specialisation'), h(card.specialization || '')],
    [L(lang, 'Вік учнів', 'Student ages'), ages.map((a) => ageLabel(a, lang)).join(', ')],
    [L(lang, 'Предмети', 'Subjects'), subjects.map((s) => h(L(lang, s.name_uk, s.name_en))).join(', ')],
  ].filter(([, v]) => v);
  const nearest = free.flatMap((d) => d.times.map((tm) => ({ date: d.date, time: tm }))).slice(0, 8);
  const book = card.accountId ? `/trial?teacher=${card.accountId}` : '/trial';
  const body = `
<section class="section profile">
  <div class="container profile-grid">
    <div class="profile-main">
      <a class="back-link" href="/teachers">← ${L(lang, 'Усі викладачі', 'All teachers')}</a>
      <div class="profile-head">
        ${card.photo ? `<img class="profile-photo" src="${h(card.photo)}" alt="${h(card.name)}" width="180" height="180">` : `<span class="profile-photo profile-photo-letter">${h(card.name[0])}</span>`}
        <div>
          <h1>${h(card.name)}</h1>
          ${card.role ? `<p class="lead">${h(card.role)}</p>` : ''}
          ${ages.length ? `<ul class="chips">${ages.map((a) => `<li>${ageLabel(a, lang)}</li>`).join('')}</ul>` : ''}
        </div>
      </div>
      ${card.about ? `<p class="profile-about">${h(card.about)}</p>` : ''}
      ${card.video_url ? videoBlock(card.video_url, lang, card.name) : ''}
      ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
      ${card.method ? `<div class="panel"><h2 class="panel-title">${L(lang, 'Як я навчаю', 'How I teach')}</h2><p class="pre">${h(card.method)}</p></div>` : ''}
      <div class="panel" id="reviews">
        <h2 class="panel-title">${L(lang, 'Відгуки учнів', 'Student reviews')}${reviews.length ? ` <span class="count-badge">${reviews.length}</span>` : ''}</h2>
        ${reviews.length ? `<div class="reviews reviews-inline">${reviews.filter(showable).slice(0, 6).map((r) => reviewCard(r, lang)).join('')}</div>`
          : `<p class="muted">${L(lang, 'Відгуків поки немає — тут з’являться відгуки справжніх учнів.', 'No reviews yet — real student reviews will appear here.')}</p>`}
        <a class="btn btn-small btn-ghost" href="/teachers/${card.id}/reviews">${L(lang, 'Усі відгуки / залишити відгук', 'All reviews / write a review')}</a>
      </div>
    </div>
    <aside class="profile-side">
      <div class="panel sticky-panel">
        <p class="offer-top">${L(lang, 'Безкоштовний пробний урок', 'Free trial lesson')} · ${config.trialMinutes} ${t(lang, 'unit.min')}</p>
        ${nearest.length ? `
        <p class="small muted">${L(lang, 'Найближчий вільний час:', 'Nearest free times:')}</p>
        <ul class="near-slots">${nearest.map((x) => `<li><a href="${book}&slot=${encodeURIComponent(`${card.accountId}|${x.date}|${x.time}`)}">${h(dayLabel(x.date, lang))} · ${x.time}</a></li>`).join('')}</ul>`
          : card.accountId ? `<p class="small muted">${L(lang, 'Найближчими днями вільного часу немає — залиште контакт, підберемо.', 'No free times in the coming days — leave your contact and we’ll find one.')}</p>` : ''}
        <a class="btn btn-dark btn-block" href="${book}" data-track="book_click">${L(lang, 'Записатися до викладача', 'Book with this teacher')} ${icon.arrow}</a>
        <p class="offer-note">${L(lang, 'Без реєстрації · займає хвилину', 'No sign-up · takes a minute')}</p>
      </div>
    </aside>
  </div>
</section>`;
  return layout(ctx, { title: `${card.name} — ${L(lang, 'викладач англійської', 'English teacher')}`, body, events: [{ name: 'ViewContent', track: 'view_teacher' }] });
}

// ---------- Сторінки напрямів ----------

function directionPage(ctx, { slug, teachers, reviews }) {
  const { lang } = ctx;
  const { DIRECTION_CONTENT } = require('./directions');
  const d = DIRECTION_CONTENT[slug];
  const X = ([uk, en]) => L(lang, uk, en);
  const single = config.singleOf('individual');
  const month = config.packagesOf('individual').find((p) => p.base === 'monthly');
  const fill = (text) => text.replace('{dur}', config.lessonDuration).replace('{trial}', config.trialMinutes).replace('{pair}', money(config.pairPrice, lang));
  const others = DIRECTIONS.filter(([x]) => x !== slug);
  const body = `
<section class="dir-hero">
  <div class="container dir-hero-inner">
    <div>
      <p class="eyebrow">${X(d.age)}</p>
      <h1>${X(d.title)}</h1>
      <p class="lead">${X(d.lead)}</p>
      <div class="hero-actions">
        <a class="btn btn-dark" href="/trial" data-track="book_click">${L(lang, 'Записатися на безкоштовний урок', 'Book a free trial lesson')} ${icon.arrow}</a>
        <a class="btn btn-ghost" href="#dir-teachers">${L(lang, 'Викладачі напряму', 'Teachers')}</a>
      </div>
    </div>
    ${heroOffer(lang)}
  </div>
</section>

<section class="section">
  <div class="container">
    <div class="section-head"><p class="eyebrow">${L(lang, 'З чим допомагаємо', 'What we help with')}</p><h2>${L(lang, 'Знайомі ситуації?', 'Sound familiar?')}</h2></div>
    <div class="benefits">${d.needs.map(([tu, te, du, de]) => `<article class="benefit"><h3>${L(lang, tu, te)}</h3><p>${L(lang, du, de)}</p></article>`).join('')}</div>
  </div>
</section>

<section class="section section-tint">
  <div class="container lesson-layout">
    <div>
      <p class="eyebrow">${L(lang, 'Методика', 'Method')}</p>
      <h2>${L(lang, 'Як ми навчаємо', 'How we teach')}</h2>
      <ol class="lesson-timeline">${d.method.map(([tu, te, du, de], i) => `<li><span class="lt-min">0${i + 1}</span><div><h3>${L(lang, tu, te)}</h3><p>${L(lang, du, de)}</p></div></li>`).join('')}</ol>
    </div>
    <div class="lesson-side">
      <div class="panel includes">
        <h3>${L(lang, 'Приклади матеріалів', 'Sample materials')}</h3>
        <ul>${d.materials.map((m) => `<li>${icon.check} ${X(m)}</li>`).join('')}</ul>
      </div>
      ${quizDemo(lang)}
    </div>
  </div>
</section>

<section class="section" id="dir-teachers">
  <div class="container">
    <div class="section-head"><p class="eyebrow">${L(lang, 'Викладачі', 'Teachers')}</p><h2>${L(lang, 'Хто веде цей напрям', 'Who teaches this programme')}</h2></div>
    ${teachers.length ? `<div class="tcards">${teachers.map((c) => teacherCard(c, lang)).join('')}</div>`
      : `<p class="muted center">${L(lang, 'Підберемо викладача під ваш запит на пробному уроці.', 'We’ll match a teacher to you at the trial lesson.')}</p>`}
  </div>
</section>

<section class="section section-tint" id="dir-prices">
  <div class="container">
    <div class="section-head"><p class="eyebrow">${L(lang, 'Вартість', 'Prices')}</p><h2>${L(lang, 'Прозорі ціни', 'Transparent prices')}</h2></div>
    <div class="price-row">
      <div class="panel"><p class="offer-top">${L(lang, 'Пробний урок', 'Trial lesson')}</p><p class="price-big">0 ₴</p><p class="muted small">${config.trialMinutes} ${t(lang, 'unit.min')} · ${L(lang, 'рівень і план', 'level & plan')}</p></div>
      <div class="panel"><p class="offer-top">${L(lang, 'Індивідуальне заняття', 'One-to-one lesson')}</p><p class="price-big">${money(single.price, lang)}</p><p class="muted small">${config.lessonDuration} ${t(lang, 'unit.min')}</p></div>
      <div class="panel"><p class="offer-top">${L(lang, `Абонемент ${month.lessons} занять`, `${month.lessons}-lesson package`)}</p><p class="price-big">${money(month.price, lang)}</p><p class="muted small">${month.save ? L(lang, `економія ${money(month.save, lang)}`, `save ${money(month.save, lang)}`) : ''}</p></div>
      <div class="panel"><p class="offer-top">${L(lang, 'У парі / у групі', 'Pair / group')}</p><p class="price-big">${money(config.pairPrice, lang)} / ${money(config.groupPrice, lang)}</p><p class="muted small">${L(lang, 'з людини за заняття', 'per person per lesson')}</p></div>
    </div>
    <p class="center"><a href="/#pricing">${L(lang, 'Усі абонементи й умови', 'All packages and terms')}</a></p>
  </div>
</section>

${reviews.length ? `
<section class="section">
  <div class="container">
    <div class="section-head"><p class="eyebrow">${L(lang, 'Відгуки', 'Reviews')}</p><h2>${L(lang, 'Що кажуть учні', 'What students say')}</h2></div>
    <div class="reviews">${reviews.filter(showable).slice(0, 6).map((r) => reviewCard(r, lang)).join('')}</div>
  </div>
</section>` : ''}

<section class="section" id="faq">
  <div class="container narrow">
    <div class="section-head"><p class="eyebrow">FAQ</p><h2>${L(lang, 'Часті питання', 'Frequently asked questions')}</h2></div>
    <div class="faq">${d.faq.map(([qu, qe, au, ae]) => `<details><summary>${L(lang, qu, qe)}</summary><p>${fill(L(lang, au, ae))}</p></details>`).join('')}</div>
  </div>
</section>

<section class="section cta-band">
  <div class="container center">
    <h2>${L(lang, 'Почніть з безкоштовного пробного уроку', 'Start with a free trial lesson')}</h2>
    <p class="muted">${L(lang, 'Без реєстрації. Займає хвилину.', 'No sign-up. Takes a minute.')}</p>
    <a class="btn btn-dark" href="/trial" data-track="book_click">${L(lang, 'Обрати час', 'Pick a time')} ${icon.arrow}</a>
    <p class="dir-others">${others.map(([x, tu, te]) => `<a href="/${x}">${L(lang, tu, te)}</a>`).join(' · ')}</p>
  </div>
</section>`;
  return layout(ctx, { title: X(d.title), description: X(d.lead), body });
}

// ---------- Відгуки різних типів ----------

function reviewCard(r, lang) {
  const teacher = r.teacher_name ? `<span class="review-teacher">${h(t(lang, 'teacherReviews.about', { name: r.teacher_name }))}</span>` : '';
  const who = `<figcaption>— ${h(r.name)}${teacher}</figcaption>`;
  const kind = r.kind || 'text';
  if (kind === 'video' && r.video_url) {
    return `<figure class="review review-video">${videoBlock(r.video_url, lang, r.name)}${r.text ? `<blockquote>${h(r.text)}</blockquote>` : ''}${who}</figure>`;
  }
  if (kind === 'screenshot' && r.image) {
    return `<figure class="review review-shot"><a href="${h(r.image)}" target="_blank" rel="noopener"><img src="${h(r.image)}" alt="${h(L(lang, `Скриншот відгуку: ${r.name}`, `Review screenshot: ${r.name}`))}" loading="lazy"></a>${r.text ? `<p class="muted small">${h(r.text)}</p>` : ''}${who}</figure>`;
  }
  if (kind === 'story') {
    return `<figure class="review review-story">
      <p class="eyebrow">${L(lang, 'Історія прогресу', 'Progress story')}</p>
      ${r.title ? `<h3>${h(r.title)}</h3>` : ''}
      <div class="story-ba">${r.before_text ? `<div><span>${L(lang, 'Було', 'Before')}</span><p>${h(r.before_text)}</p></div>` : ''}${r.after_text ? `<div><span>${L(lang, 'Стало', 'After')}</span><p>${h(r.after_text)}</p></div>` : ''}</div>
      ${r.text ? `<blockquote>${h(r.text)}</blockquote>` : ''}${who}</figure>`;
  }
  if (kind === 'photo' && r.image && r.consent) {
    return `<figure class="review review-photo"><img src="${h(r.image)}" alt="${h(r.text || L(lang, 'Фото з уроку', 'Lesson photo'))}" loading="lazy">${r.text ? `<p class="small">${h(r.text)}</p>` : ''}</figure>`;
  }
  return `<figure class="review">${r.image ? `<img src="${h(r.image)}" alt="" loading="lazy">` : ''}<blockquote>${h(r.text)}</blockquote>${who}</figure>`;
}
// Фото без підтвердженої згоди ніде не показуємо.
const showable = (r) => r.kind !== 'photo' || (r.consent && r.image);

// ---------- Сторінка предмета (напр. математика) ----------

function subjectPage(ctx, { subject: s, teachers, preview }) {
  const { lang } = ctx;
  const name = L(lang, s.name_uk, s.name_en);
  const single = config.product(`${s.slug}_single`) || config.subjectProduct(`${s.slug}_single`, { evenHidden: true });
  const pack = config.product(`${s.slug}_pack`) || config.subjectProduct(`${s.slug}_pack`, { evenHidden: true });
  const materials = String(s.materials || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const intro = L(lang, s.intro_uk, s.intro_en) || L(lang, `Індивідуальні онлайн-заняття: ${s.name_uk.toLowerCase()} з викладачем, який пояснює зрозуміло й підлаштовується під рівень учня.`, `One-to-one online ${s.name_en.toLowerCase()} lessons with a teacher who explains clearly and adapts to the student.`);
  const body = `
${preview ? `<div class="flash flash-info container">${L(lang, 'Попередній перегляд: предмет прихований, клієнти цю сторінку не бачать.', 'Preview: this subject is hidden from clients.')}</div>` : ''}
<section class="dir-hero">
  <div class="container dir-hero-inner">
    <div>
      <p class="eyebrow">Inkwell Academy</p>
      <h1>${h(name)}</h1>
      <p class="lead">${h(intro)}</p>
      <div class="hero-actions">
        <a class="btn btn-dark" href="/trial?subject=${h(s.slug)}" data-track="book_click">${L(lang, 'Записатися на безкоштовний урок', 'Book a free trial lesson')} ${icon.arrow}</a>
        ${teachers.length ? `<a class="btn btn-ghost" href="/teachers?subject=${h(s.slug)}">${L(lang, 'Викладачі', 'Teachers')}</a>` : ''}
      </div>
    </div>
    <aside class="offer-card">
      <p class="offer-top">${L(lang, 'Ціни', 'Prices')}</p>
      <ul class="offer-list">
        <li><span>${L(lang, 'Пробний урок', 'Trial lesson')}<small>${config.trialMinutes} ${t(lang, 'unit.min')}</small></span><b>${L(lang, 'Безкоштовно', 'Free')}</b></li>
        ${single ? `<li><span>${L(lang, 'Індивідуальне заняття', 'One-to-one lesson')}<small>${config.lessonDuration} ${t(lang, 'unit.min')}</small></span><b>${money(single.price, lang)}</b></li>` : ''}
        ${pack ? `<li><span>${L(lang, `Абонемент ${pack.lessons} занять`, `${pack.lessons}-lesson package`)}${pack.save ? `<small>${L(lang, `економія ${money(pack.save, lang)}`, `save ${money(pack.save, lang)}`)}</small>` : ''}</span><b>${money(pack.price, lang)}</b></li>` : ''}
      </ul>
      <a class="btn btn-accent btn-block" href="/trial?subject=${h(s.slug)}">${L(lang, 'Обрати час пробного уроку', 'Pick a trial time')} ${icon.arrow}</a>
      ${ctx.user && !preview && (single || pack) ? `<p class="offer-note">${single ? `<a href="/pay/${h(single.id)}">${L(lang, 'Оплатити заняття', 'Pay for a lesson')}</a>` : ''}${single && pack ? ' · ' : ''}${pack ? `<a href="/pay/${h(pack.id)}">${L(lang, 'Оплатити абонемент', 'Pay for a package')}</a>` : ''}</p>` : ''}
    </aside>
  </div>
</section>
${materials.length ? `
<section class="section"><div class="container narrow">
  <h2>${L(lang, 'Матеріали й теми', 'Materials and topics')}</h2>
  <div class="panel includes"><ul>${materials.map((m) => `<li>${icon.check} ${h(m)}</li>`).join('')}</ul></div>
</div></section>` : ''}
<section class="section section-tint"><div class="container">
  <div class="section-head"><h2>${L(lang, 'Викладачі', 'Teachers')}</h2></div>
  ${teachers.length ? `<div class="tcards">${teachers.map((c) => teacherCard(c, lang)).join('')}</div>` : `<p class="muted center">${L(lang, 'Підберемо викладача після заявки.', 'We’ll match a teacher after your request.')}</p>`}
</div></section>
<section class="section cta-band"><div class="container center">
  <h2>${L(lang, 'Почніть з безкоштовного пробного уроку', 'Start with a free trial lesson')}</h2>
  <a class="btn btn-dark" href="/trial?subject=${h(s.slug)}">${L(lang, 'Обрати час', 'Pick a time')} ${icon.arrow}</a>
</div></section>`;
  return layout(ctx, { title: name, description: intro, body, noindex: preview });
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

module.exports = { subjectPage, reviewCard, showable, directionPage, AGES, ageLabel, agesOf, videoInfo, teachersPage, teacherProfile, teacherCard, heroOffer, benefitsBlock, lessonsBlock, quizDemo, directionsBlock, stickyCta, DIRECTIONS, L, GOALS, goalLabel, MESSENGER_OPTIONS, avatar, longDay, capital, trialWizard, trialDone };
