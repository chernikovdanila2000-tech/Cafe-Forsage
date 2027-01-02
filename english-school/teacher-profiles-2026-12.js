// Одноразове оновлення профілів викладачів (грудень 2026) — лише дані, які надала школа.
// Сертифікати, освіту, відгуки й досягнення не додаємо: зображення сертифіката адміністратор завантажує сам.

const PROFILES = [
  {
    match: 'іван',
    createIfMissing: true,
    name: 'Іван',
    role: 'Викладач англійської мови',
    about: 'Допомагаю зрозуміти англійську, подолати мовний бар’єр та впевнено використовувати мову в реальному житті. Легкість у спілкуванні вже з першого заняття.',
    english_level: 'C1',
    level_proof: 'Сертифікат рівня C1',
    experience: '1 рік',
    student_levels: 'A0–C1',
    ages: 'kids,teens,adults',
    specialization: 'Загальна англійська, розмовна англійська, граматика, розширення словникового запасу, подолання мовного бар’єра.',
    certificates: 'Сертифікат рівня англійської C1',
    bio: 'Іван — викладач англійської мови з сертифікованим рівнем C1. Його мета — щоб учень не просто знав правила, а розумів англійську й міг нею користуватися: говорити, читати, писати й розуміти співрозмовника.\n\nОсобливу увагу Іван приділяє мовному бар’єру. На заняттях учень багато говорить, і помилки — це нормальна частина навчання, а не привід для стресу.',
    audience: 'Заняття підходять дітям, підліткам і дорослим з рівнями від A0 до C1:\n— тим, хто починає вивчати англійську з нуля;\n— тим, хто розуміє англійську, але боїться або не вміє говорити;\n— тим, кому потрібно впорядкувати граматику;\n— тим, хто хоче поповнити словниковий запас для навчання, роботи чи подорожей.',
    lessons_info: 'Заняття проходять онлайн, наодинці з викладачем.\n\nНа першому безкоштовному уроці Іван визначає рівень учня й разом з ним формулює мету навчання. Далі кожен урок поєднує розмовну практику, нові слова й граматику, яку одразу використовують у мовленні.\n\nПісля уроку учень отримує коротке домашнє завдання, а прогрес фіксується в Inkwell Progress.',
    method: '— Більшу частину уроку говорить учень.\n— Граматика пояснюється на прикладах і одразу закріплюється в мовленні, а не заучується як набір правил.\n— Нові слова вивчаються в контексті тем, цікавих учню.\n— Мовний бар’єр долається поступово: від простих фраз до впевненої розмови.\n— Темп і матеріали підлаштовуються під рівень і цілі учня.',
    en: {
      name: 'Ivan',
      level_proof: 'C1 level certificate',
      role: 'English teacher',
      about: 'I help students understand English, overcome the language barrier and use the language confidently in real life. Ease in speaking from the very first lesson.',
      experience: '1 year',
      specialization: 'General English, spoken English, grammar, vocabulary building, overcoming the language barrier.',
      certificates: 'C1 English level certificate',
      bio: 'Ivan is an English teacher with a certified C1 level. His goal is for students not just to know the rules but to understand English and use it: speak, read, write and understand others.\n\nIvan pays special attention to the language barrier. Students speak a lot in his lessons, and mistakes are a normal part of learning, not a source of stress.',
      audience: 'Lessons suit children, teens and adults from A0 to C1:\n— complete beginners;\n— those who understand English but are afraid or unable to speak;\n— those who need to put their grammar in order;\n— those who want to grow their vocabulary for study, work or travel.',
      lessons_info: 'Lessons are online, one-to-one with the teacher.\n\nAt the first free lesson Ivan assesses the student’s level and sets a learning goal together with them. Each lesson then combines speaking practice, new vocabulary and grammar that is used in speech straight away.\n\nAfter the lesson the student gets short homework, and progress is recorded in Inkwell Progress.',
      method: '— The student speaks for most of the lesson.\n— Grammar is explained with examples and practised in speech, not memorised as a list of rules.\n— New words are learned in the context of topics the student cares about.\n— The language barrier is tackled step by step: from simple phrases to confident conversation.\n— Pace and materials adapt to the student’s level and goals.',
    },
  },
  {
    match: 'олександра',
    name: 'Олександра',
    role: 'Викладачка англійської мови',
    about: 'Допомагаю зрозуміти англійську, а не просто заучувати правила. Адаптую навчання до цілей, потреб та індивідуального темпу кожного учня.',
    experience: '2 роки',
    student_levels: 'A0–B2',
    ages: 'kids,teens,adults',
    specialization: 'Загальна англійська для дітей, підлітків і дорослих; пояснення граматики через розуміння, а не заучування; навчання в індивідуальному темпі учня.',
    bio: 'Олександра — викладачка англійської мови з дворічним досвідом викладання. Її головний принцип — учень має розуміти англійську, а не просто запам’ятовувати правила. Кожну тему вона пояснює так, щоб було зрозуміло, як і навіщо це працює.\n\nНавчання Олександра будує навколо цілей, потреб і темпу конкретного учня — без поспіху й зайвого стресу.',
    audience: 'Заняття підходять дітям, підліткам і дорослим з рівнями від A0 до B2:\n— тим, хто починає з нуля;\n— тим, кому правила «не заходять», коли їх просто заучувати;\n— тим, хто хоче навчатися у власному темпі;\n— тим, хто має конкретну мету: шкільна програма, розмовна мова, подорожі чи робота.',
    lessons_info: 'Заняття проходять онлайн, наодинці з викладачкою.\n\nНа першому безкоштовному уроці Олександра знайомиться з учнем, визначає рівень і з’ясовує, яка в нього мета. Далі заняття будуються під цю мету: пояснення нової теми, практика, повторення вивченого.\n\nПісля уроку учень отримує домашнє завдання, а прогрес фіксується в Inkwell Progress.',
    method: '— Розуміння замість зубріння: правило спершу пояснюється на прикладах, потім закріплюється на практиці.\n— Навчання адаптується до цілей і потреб учня.\n— Індивідуальний темп: нова тема — коли попередня зрозуміла.\n— Регулярне повторення, щоб вивчене не забувалося.',
    en: {
      name: 'Oleksandra',
      role: 'English teacher',
      about: 'I help students understand English rather than just memorise rules. I adapt learning to each student’s goals, needs and pace.',
      experience: '2 years',
      specialization: 'General English for children, teens and adults; grammar through understanding rather than memorising; learning at the student’s own pace.',
      bio: 'Oleksandra is an English teacher with two years of teaching experience. Her main principle is that students should understand English, not just memorise rules. She explains every topic so that it’s clear how and why it works.\n\nShe builds learning around each student’s goals, needs and pace — without rush or unnecessary stress.',
      audience: 'Lessons suit children, teens and adults from A0 to B2:\n— complete beginners;\n— those for whom rules don’t stick when simply memorised;\n— those who want to learn at their own pace;\n— those with a specific goal: school, spoken English, travel or work.',
      lessons_info: 'Lessons are online, one-to-one with the teacher.\n\nAt the first free lesson Oleksandra gets to know the student, assesses their level and finds out their goal. Lessons are then built around that goal: a new topic, practice and review.\n\nAfter the lesson the student gets homework, and progress is recorded in Inkwell Progress.',
      method: '— Understanding over cramming: a rule is first explained with examples, then practised.\n— Learning adapts to the student’s goals and needs.\n— Individual pace: a new topic comes once the previous one is clear.\n— Regular review so that what’s learned isn’t forgotten.',
    },
  },
];

const FIELDS = ['english_level', 'level_proof', 'experience', 'student_levels', 'ages', 'specialization', 'certificates', 'bio', 'audience', 'lessons_info', 'method'];

module.exports = function applyTeacherProfiles(db) {
  const raw = db.db;
  for (const p of PROFILES) {
    const cards = raw.prepare('SELECT * FROM teachers').all()
      .filter((t) => { const n = String(t.name || '').trim().toLowerCase(); return n === p.match || n.startsWith(`${p.match} `); });
    let ids = cards.map((t) => t.id);
    // Немає картки: Івана додаємо, лише якщо в школі вже є інші картки (на новій порожній базі нікого не створюємо).
    if (!ids.length && p.createIfMissing && raw.prepare('SELECT COUNT(*) AS n FROM teachers').get().n > 0) {
      ids = [db.teachers.create({ name: p.name, role: p.role, about: p.about })];
    }
    for (const id of ids) {
      raw.prepare('UPDATE teachers SET role = ?, about = ? WHERE id = ?').run(p.role, p.about, id);
      raw.prepare(`UPDATE teachers SET ${FIELDS.map((f) => `${f} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
        .run(...FIELDS.map((f) => (p[f] === undefined ? raw.prepare(`SELECT ${f} AS v FROM teachers WHERE id = ?`).get(id).v : p[f])), id);
      db.teachers.setEn(id, p.en);
    }
  }
};
