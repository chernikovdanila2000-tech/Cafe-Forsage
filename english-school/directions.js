// Сторінки напрямів англійської: /kids, /teens, /adults, /nmt.
// Лише факти про формат навчання — без вигаданих цифр, результатів і відгуків.

const D = {
  kids: {
    age: ['5–10 років', 'Ages 5–10'],
    title: ['Англійська для дітей 5–10 років', 'English for kids aged 5–10'],
    lead: ['Онлайн-заняття з викладачем, на яких дитина грає, співає й говорить англійською — і хоче повернутися на наступний урок.', 'Online lessons where your child plays, sings and speaks English — and looks forward to the next lesson.'],
    needs: [
      ['Дитині нудно на уроках', 'Lessons feel boring', 'Короткі зміни активностей, ігри, картки, пісні — урок не встигає набриднути.', 'Short activity switches, games, flashcards and songs keep attention.'],
      ['Боїться говорити', 'Afraid to speak', 'Наодинці з викладачем немає страху помилитися перед класом.', 'One-to-one there’s no fear of making mistakes in front of a class.'],
      ['Відстає від шкільної програми', 'Falling behind at school', 'Викладач підтягує теми зі шкільного підручника паралельно з розмовною практикою.', 'The teacher covers school topics alongside speaking practice.'],
      ['Батьки не бачать прогресу', 'Parents can’t see progress', 'В Inkwell Progress видно пройдені теми, домашні завдання й коментарі викладача.', 'Inkwell Progress shows topics, homework and teacher comments.'],
    ],
    method: [
      ['Гра як основа', 'Play first', 'Слова й фрази вивчаємо через ігри, рухи й завдання на екрані.', 'Words and phrases through games, movement and on-screen tasks.'],
      ['Короткі блоки', 'Short blocks', 'Активність змінюється кожні 5–10 хвилин — під увагу дитини.', 'Activities change every 5–10 minutes to match attention span.'],
      ['Батьки в курсі', 'Parents in the loop', 'Після уроків — коментар викладача й домашнє завдання в кабінеті.', 'After lessons — a teacher note and homework in the cabinet.'],
    ],
    materials: [['Інтерактивні картки зі словами', 'Interactive vocabulary cards'], ['Пісні та мультфільми англійською', 'Songs and cartoons in English'], ['Ігри на екрані: memory, лото, вікторини', 'On-screen games: memory, bingo, quizzes'], ['Прості діалоги й рольові ігри', 'Simple dialogues and role-play']],
    faq: [
      ['З якого віку можна починати?', 'From what age can a child start?', 'З 5 років. На пробному уроці викладач подивиться, чи готова дитина до онлайн-формату.', 'From 5. At the trial the teacher checks whether your child is ready for online lessons.'],
      ['Чи має бути поруч дорослий?', 'Should an adult be nearby?', 'Для молодших дітей — бажано на перших уроках, щоб допомогти з технікою. Далі дитина займається сама.', 'For younger children — preferably at the first lessons, to help with tech. Later the child studies alone.'],
      ['Скільки триває заняття?', 'How long is a lesson?', 'Звичайне заняття — {dur} хвилин, пробне — {trial} хвилин.', 'A regular lesson is {dur} minutes, the trial {trial} minutes.'],
    ],
  },
  teens: {
    age: ['11–16 років', 'Ages 11–16'],
    title: ['Англійська для підлітків 11–16 років', 'English for teens aged 11–16'],
    lead: ['Шкільна програма без стресу, жива розмовна практика й упевненість — з викладачем, який говорить мовою підлітка.', 'School curriculum without stress, real speaking practice and confidence — with a teacher who gets teens.'],
    needs: [
      ['Оцінки в школі', 'School grades', 'Розбираємо теми з підручника, граматику й контрольні.', 'School topics, grammar and tests.'],
      ['Розуміє, але не говорить', 'Understands but can’t speak', 'Більшу частину уроку говорить учень — на теми, які йому цікаві.', 'The student talks most of the lesson — about things they care about.'],
      ['Немає мотивації', 'No motivation', 'Ігри, серіали, музика, геймінг — матеріали під інтереси підлітка.', 'Games, series, music, gaming — materials matched to interests.'],
      ['Попереду НМТ', 'NMT is coming', 'Поступово додаємо завдання у форматі тесту. Для 10–11 класу є окремий напрям.', 'We gradually add test-format tasks. Grades 10–11 have a separate programme.'],
    ],
    method: [
      ['Комунікативний підхід', 'Communicative approach', 'Граматика — через живу мову, а не лише вправи.', 'Grammar through real language, not just drills.'],
      ['Теми учня', 'The student’s topics', 'Обговорюємо те, що цікаво: від ігор до подорожей.', 'We talk about what matters: from games to travel.'],
      ['Регулярний контроль', 'Regular check-ins', 'Короткі тести показують, що засвоєно, а що треба повторити.', 'Short tests show what’s learned and what to review.'],
    ],
    materials: [['Уривки з фільмів і серіалів для обговорення', 'Film and series clips for discussion'], ['Граматика в інтерактивних вправах', 'Grammar in interactive exercises'], ['Дебати й рольові ситуації', 'Debates and role-play'], ['Короткі тести після тем', 'Short tests after each topic']],
    faq: [
      ['Чи допоможете зі шкільною програмою?', 'Will you help with school?', 'Так. Скажіть викладачу, які теми проходять у школі, — він включить їх у план.', 'Yes. Tell the teacher what’s covered at school and it goes into the plan.'],
      ['Батьки бачитимуть прогрес?', 'Can parents see progress?', 'Так, у кабінеті Inkwell Progress — теми, тести, домашні й коментарі викладача.', 'Yes, in Inkwell Progress — topics, tests, homework and teacher comments.'],
      ['Можна займатися в парі з другом?', 'Can my teen study with a friend?', 'Так, у парі заняття коштує {pair} з людини.', 'Yes, a pair lesson costs {pair} per person.'],
    ],
  },
  adults: {
    age: ['17+', '17+'],
    title: ['Англійська для дорослих', 'English for adults'],
    lead: ['Розмовна англійська для роботи, подорожей і переїзду — у зручний для вас час, з викладачем, який підлаштовується під вашу мету.', 'Speaking English for work, travel and relocation — at times that suit you, with a teacher who adapts to your goal.'],
    needs: [
      ['Вчив роками, але не говорю', 'Studied for years but can’t speak', 'Розмовна практика з першого уроку, розбір типових помилок.', 'Speaking from the first lesson and work on typical mistakes.'],
      ['Англійська для роботи', 'English for work', 'Листування, дзвінки, співбесіди, презентації — на ваших реальних ситуаціях.', 'Emails, calls, interviews, presentations — based on your real situations.'],
      ['Подорожі та переїзд', 'Travel and relocation', 'Побутові ситуації, документи, спілкування з людьми.', 'Everyday situations, paperwork, talking to people.'],
      ['Мало часу', 'Little time', 'Заняття онлайн у зручний час, перенесення за 24 години.', 'Online at a convenient time, reschedule with 24 hours’ notice.'],
    ],
    method: [
      ['Мета → план', 'Goal → plan', 'На пробному визначаємо рівень і складаємо план під вашу мету.', 'At the trial we assess your level and plan for your goal.'],
      ['Більше говоріння', 'More speaking', 'Викладач пояснює коротко, а більшу частину часу говорите ви.', 'The teacher explains briefly; you do most of the talking.'],
      ['Реальні ситуації', 'Real situations', 'Тренуємо те, що знадобиться саме вам.', 'We practise exactly what you’ll need.'],
    ],
    materials: [['Статті, подкасти й відео на ваші теми', 'Articles, podcasts and videos on your topics'], ['Симуляції співбесід і дзвінків', 'Interview and call simulations'], ['Персональний словник', 'A personal vocabulary list'], ['Розбір ваших листів і текстів', 'Feedback on your own emails and texts']],
    faq: [
      ['Я з нуля — це підходить?', 'I’m a complete beginner — is that OK?', 'Так. Викладач почне з основ і рухатиметься у вашому темпі.', 'Yes. The teacher starts from basics at your pace.'],
      ['Можна займатися ввечері чи вранці?', 'Can I study early or late?', 'Так, ви обираєте вільний час викладача в розкладі.', 'Yes, you pick from the teacher’s free times.'],
      ['Скільки занять на тиждень потрібно?', 'How many lessons a week?', 'Зазвичай 2 заняття на тиждень — так звучить абонемент на 8 занять. Можна й частіше.', 'Usually 2 a week — that’s the 8-lesson package. More is possible.'],
    ],
  },
  nmt: {
    age: ['10–11 клас', 'Grades 10–11'],
    title: ['Підготовка до НМТ з англійської', 'NMT English exam preparation'],
    lead: ['Системна підготовка до НМТ: формат тесту, стратегії для кожного типу завдань і регулярні пробні тести з розбором помилок.', 'Structured NMT preparation: the test format, strategies for each task type and regular mock tests with feedback.'],
    needs: [
      ['Не знаю, з чого почати', 'Don’t know where to start', 'Вхідний тест на пробному уроці показує сильні й слабкі сторони.', 'An entry test at the trial shows strengths and weak spots.'],
      ['Плутаюся в граматиці', 'Grammar is confusing', 'Повторюємо граматику, яка трапляється в тесті, на прикладах завдань.', 'We review the grammar the test uses, with real task examples.'],
      ['Не встигаю за часом', 'Running out of time', 'Тренуємо стратегії читання й роботу з часом.', 'We train reading strategies and time management.'],
      ['Хвилювання перед тестом', 'Test anxiety', 'Регулярні пробні тести знімають страх перед форматом.', 'Regular mock tests remove fear of the format.'],
    ],
    method: [
      ['Діагностика', 'Diagnostics', 'Визначаємо рівень і теми, які треба підтягнути.', 'We find the level and topics to work on.'],
      ['План до дати тесту', 'Plan to test day', 'Розподіляємо теми по тижнях до НМТ.', 'Topics are spread week by week up to the NMT.'],
      ['Пробні тести', 'Mock tests', 'Результати й розбір помилок зберігаються в Inkwell Progress.', 'Results and mistake reviews are saved in Inkwell Progress.'],
    ],
    materials: [['Завдання у форматі НМТ', 'NMT-format tasks'], ['Тексти для читання з розбором стратегій', 'Reading texts with strategy breakdowns'], ['Граматичні й лексичні тести', 'Grammar and vocabulary tests'], ['Таблиця прогресу результатів пробних тестів', 'A progress table of mock-test results']],
    faq: [
      ['Коли краще починати підготовку?', 'When should we start?', 'Чим раніше, тим спокійніше: оптимально — з 10 класу або хоча б за пів року.', 'The earlier the calmer: ideally from grade 10, or at least six months ahead.'],
      ['Чи будуть пробні тести?', 'Are there mock tests?', 'Так, регулярно, з розбором кожної помилки.', 'Yes, regularly, with every mistake reviewed.'],
      ['Чи гарантуєте бал?', 'Do you guarantee a score?', 'Ні — бал залежить від регулярності занять і домашньої роботи. Ми гарантуємо чіткий план і прозорий прогрес.', 'No — the score depends on regular work. We guarantee a clear plan and transparent progress.'],
    ],
  },
};

module.exports = { DIRECTION_CONTENT: D, DIRECTION_SLUGS: Object.keys(D) };
