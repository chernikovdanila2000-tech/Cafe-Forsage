const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
// Формати занять (дублюються в config.FORMATS — db.js не може підключати config).
const FORMATS = ['individual', 'pair', 'group'];

// Де лежить база. На Railway з підключеним Volume беремо його автоматично,
// інакше база житиме всередині контейнера й зникатиме після кожного оновлення сайту.
const VOLUME = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const DB_PATH = process.env.DB_PATH || (VOLUME ? path.join(VOLUME, 'school.db') : path.join(__dirname, 'data', 'school.db'));
const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_PROJECT_ID);
const insideVolume = VOLUME && path.resolve(DB_PATH).startsWith(path.resolve(VOLUME) + path.sep);
const storageWarning = onRailway && !insideVolume;
if (storageWarning) {
  console.warn(`\n  УВАГА: база ${DB_PATH} не на постійному диску (Volume).\n  Акаунти й оплати зникатимуть після кожного оновлення сайту.\n  Підключіть Volume у Railway: правою кнопкою по сервісу → Attach Volume, шлях /data.\n`);
}
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
// Завантажені фото викладачів лежать поруч із базою — на тому ж постійному диску.
const UPLOADS_DIR = path.join(path.dirname(DB_PATH), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
// Квитанції про оплату — окремо від публічних фото, віддаються лише адміністратору.
const RECEIPTS_DIR = path.join(path.dirname(DB_PATH), 'receipts');
fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
// Чат прибрано: видаляємо файли, що лишилися від нього.
fs.rmSync(path.join(path.dirname(DB_PATH), 'chat-files'), { recursive: true, force: true });
const dbExisted = fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 0;
const db = new DatabaseSync(DB_PATH);

// ---------- Резервні копії ----------
// Копії лежать поруч із базою (на тому ж постійному диску) у папці backups; зберігаємо останні BACKUP_KEEP.
const BACKUPS_DIR = path.join(path.dirname(DB_PATH), 'backups');
const BACKUP_KEEP = Number(process.env.BACKUP_KEEP) || 20;
fs.mkdirSync(BACKUPS_DIR, { recursive: true });
// Цілісна копія працюючої бази (VACUUM INTO). Повертає шлях до файлу.
function backup(reason = 'manual') {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const file = path.join(BACKUPS_DIR, `school-${stamp}-${String(reason).replace(/[^a-z0-9-]/gi, '')}.db`);
  if (fs.existsSync(file)) fs.rmSync(file);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = fs.readdirSync(BACKUPS_DIR).filter((f) => /^school-.*\.db$/.test(f)).sort();
  for (const f of old.slice(0, Math.max(old.length - BACKUP_KEEP, 0))) fs.rmSync(path.join(BACKUPS_DIR, f), { force: true });
  return file;
}
function backupsList() {
  return fs.readdirSync(BACKUPS_DIR).filter((f) => /^school-.*\.db$/.test(f)).sort().reverse()
    .map((name) => ({ name, size: fs.statSync(path.join(BACKUPS_DIR, name)).size }));
}
// Перед будь-якими змінами схеми під час запуску — копія наявної бази.
if (dbExisted && process.env.BACKUP_ON_START !== 'off') {
  try { backup('start'); } catch (err) { console.error('Не вдалося зробити резервну копію:', err.message); }
}

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    phone         TEXT,
    password_hash TEXT NOT NULL,
    level         TEXT NOT NULL DEFAULT 'A1',
    is_admin      INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product    TEXT NOT NULL,
    lessons    INTEGER NOT NULL,
    amount     INTEGER NOT NULL,
    status     TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    paid_at    TEXT
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    held_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS requests (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    contact    TEXT NOT NULL,
    message    TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Таблиці старої версії сайту (уроки за темами) більше не потрібні.
db.exec('DROP TABLE IF EXISTS progress; DROP TABLE IF EXISTS payments; DROP TABLE IF EXISTS lessons;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS teachers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    role       TEXT,
    about      TEXT,
    photo      TEXT,
    position   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    text       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Нові колонки в таблицях, створених попередніми версіями сайту.
function addColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn('users', 'source', 'TEXT');
// Покупка для реклами: подія Purchase надсилається один раз, після підтвердження оплати. Старі оплати не надсилаємо.
if (!db.prepare('PRAGMA table_info(orders)').all().some((c) => c.name === 'tracked')) {
  db.exec('ALTER TABLE orders ADD COLUMN tracked INTEGER NOT NULL DEFAULT 0');
  db.exec("UPDATE orders SET tracked = 1 WHERE status = 'paid'");
}
addColumn('requests', 'source', 'TEXT');
addColumn('requests', 'status', "TEXT NOT NULL DEFAULT 'new'");
addColumn('users', 'is_teacher', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'teacher_id', 'INTEGER');
// Картка викладача на сайті може бути пов'язана з його акаунтом — тоді учні бачать фото й опис, коли обирають викладача.
addColumn('teachers', 'user_id', 'INTEGER');
addColumn('reviews', 'teacher_id', 'INTEGER');
// Відгуки, які учні пишуть самі, чекають перевірки адміністратором (status = 'pending').
addColumn('reviews', 'user_id', 'INTEGER');
addColumn('reviews', 'status', "TEXT NOT NULL DEFAULT 'published'");
// Типи відгуків: text — текст, screenshot — скриншот листування, video — відео, story — історія прогресу (до / після),
// photo — фото з уроку (лише з письмовою згодою учня або батьків: consent = 1).
for (const [col, def] of [['student_levels', 'TEXT'], ['bio', 'TEXT'], ['audience', 'TEXT'], ['lessons_info', 'TEXT'], ['photo_pos', 'TEXT'], ['certs', 'TEXT'], ['en', 'TEXT']]) addColumn('teachers', col, def);
addColumn('reviews', 'kind', "TEXT NOT NULL DEFAULT 'text'");
addColumn('reviews', 'image', 'TEXT');
addColumn('reviews', 'video_url', 'TEXT');
addColumn('reviews', 'title', 'TEXT');
addColumn('reviews', 'before_text', 'TEXT');
addColumn('reviews', 'after_text', 'TEXT');
addColumn('reviews', 'consent', 'INTEGER NOT NULL DEFAULT 0');

// Таблиці чату більше не потрібні.
db.exec('DROP TABLE IF EXISTS chat_reads; DROP TABLE IF EXISTS messages;');

// Графік викладача (щотижневі вільні години) і записи учнів на конкретну дату й час.
db.exec(`
  CREATE TABLE IF NOT EXISTS availability (
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    weekday    INTEGER NOT NULL,
    time       TEXT NOT NULL,
    PRIMARY KEY (teacher_id, weekday, time)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date       TEXT NOT NULL,
    time       TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'booked',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Один і той самий час викладача не можна зайняти двічі.
  CREATE UNIQUE INDEX IF NOT EXISTS bookings_slot ON bookings (teacher_id, date, time) WHERE status = 'booked';
`);
// Пробний урок (безкоштовний, 30 хв) — окремий вид запису.
addColumn('bookings', 'kind', "TEXT NOT NULL DEFAULT 'lesson'");
// Куди зв'язуватися з учнем (месенджер і нік / номер) — питаємо під час оплати.
addColumn('users', 'contact_method', 'TEXT');
addColumn('users', 'contact_value', 'TEXT');
addColumn('orders', 'contact', 'TEXT');
// Квитанція про оплату, яку учень завантажив на сайті.
addColumn('orders', 'receipt', 'TEXT');
addColumn('orders', 'receipt_at', 'TEXT');
// auto = 1 — заявку на оплату створив сайт сам, коли учень забронював час без оплати.
addColumn('orders', 'auto', 'INTEGER NOT NULL DEFAULT 0');
addColumn('bookings', 'contact', 'TEXT');
// Формат заняття (individual | pair | group) і склад: скільки людей і чи є напарник (with | find).
for (const table of ['orders', 'bookings']) {
  addColumn(table, 'format', "TEXT NOT NULL DEFAULT 'individual'");
  addColumn(table, 'people', 'INTEGER NOT NULL DEFAULT 1');
  addColumn(table, 'party_mode', 'TEXT');
  addColumn(table, 'party_names', 'TEXT');
}
addColumn('attendance', 'format', "TEXT NOT NULL DEFAULT 'individual'");
// Підтвердження номера телефону кодом з SMS.
addColumn('users', 'phone_verified', 'INTEGER NOT NULL DEFAULT 0');
// Абонемент діє місяць від дня оплати: valid_until — останній день (за Києвом), reminded = 1 — нагадування вже надіслано.
addColumn('orders', 'valid_until', 'TEXT');
addColumn('orders', 'reminded', 'INTEGER NOT NULL DEFAULT 0');
// Облік проведених занять: хто провів, за яким записом, якого дня, пробний чи звичайне; order_id — з якої оплати списано.
addColumn('attendance', 'teacher_id', 'INTEGER');
addColumn('attendance', 'booking_id', 'INTEGER');
addColumn('attendance', 'lesson_date', 'TEXT');
addColumn('attendance', 'kind', "TEXT NOT NULL DEFAULT 'lesson'");
addColumn('attendance', 'order_id', 'INTEGER');
addColumn('attendance', 'note', 'TEXT');
// Оплата напряму (готівкою чи на картку), внесена вручну; received_by — викладач, який отримав гроші сам.
addColumn('orders', 'manual', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'received_by', 'INTEGER');
addColumn('orders', 'note', 'TEXT');
// Ручні зміни кількості занять в оплаті (+/-) і журнал цих змін.
addColumn('orders', 'bonus', 'INTEGER NOT NULL DEFAULT 0');
// Пробний урок вручну: 'used' — уже був (напр. людина займалася напряму), 'available' — дозволити ще раз; NULL — визначається автоматично.
addColumn('users', 'trial_override', 'TEXT');
db.exec(`CREATE TABLE IF NOT EXISTS lesson_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'adjust',
  other_order_id INTEGER,
  reason TEXT,
  admin_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);
// Ставка викладача за проведене заняття і за пробний урок (₴).
addColumn('users', 'rate', 'INTEGER NOT NULL DEFAULT 0');
addColumn('users', 'trial_rate', 'INTEGER NOT NULL DEFAULT 0');
// Заявки як воронка продажів: контакти ліда, вік учня, мета, обраний викладач, запис, UTM-мітки й статус.
for (const [col, def] of [['phone', 'TEXT'], ['messenger', 'TEXT'], ['age', 'INTEGER'], ['goal', 'TEXT'], ['teacher_id', 'INTEGER'],
  ['booking_id', 'INTEGER'], ['user_id', 'INTEGER'], ['subject', "TEXT NOT NULL DEFAULT 'english'"], ['utm_source', 'TEXT'], ['utm_medium', 'TEXT'],
  ['utm_campaign', 'TEXT'], ['utm_content', 'TEXT'], ['utm_term', 'TEXT'], ['landing', 'TEXT'], ['manager_note', 'TEXT'], ['updated_at', 'TEXT'],
  ['tracked', 'INTEGER NOT NULL DEFAULT 0'], ['pick_teacher', 'INTEGER NOT NULL DEFAULT 0']]) addColumn('requests', col, def);
// Старий статус «опрацьовано» → «менеджер зв'язався».
db.prepare("UPDATE requests SET status = 'contacted' WHERE status = 'done'").run();
// Учень, записаний на пробний без реєстрації: вік і одноразовий код, щоб пізніше створити кабінет.
addColumn('users', 'student_age', 'INTEGER');
addColumn('users', 'claim_token', 'TEXT');
addColumn('users', 'utm', 'TEXT');
// Предмет заняття (english, math …) — для майбутніх напрямів.
for (const table of ['bookings', 'orders', 'attendance']) addColumn(table, 'subject', "TEXT NOT NULL DEFAULT 'english'");
db.exec(`
  CREATE TABLE IF NOT EXISTS phone_codes (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    phone      TEXT NOT NULL,
    code_hash  TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    sent_at    INTEGER NOT NULL,
    sends      INTEGER NOT NULL DEFAULT 1,
    window_at  INTEGER NOT NULL
  );
`);


// ---------- Предмети (англійська, математика …) ----------
// Ціни англійської беруться з налаштувань (як і раніше); для інших предметів — з цієї таблиці.
// teacher_pay / teacher_pay_trial — внутрішня оплата викладачу за заняття (клієнтам не показується).
db.exec(`
  CREATE TABLE IF NOT EXISTS subjects (
    slug              TEXT PRIMARY KEY,
    name_uk           TEXT NOT NULL,
    name_en           TEXT NOT NULL,
    active            INTEGER NOT NULL DEFAULT 0,
    position          INTEGER NOT NULL DEFAULT 0,
    price_single      INTEGER,
    pack_lessons      INTEGER,
    pack_price        INTEGER,
    teacher_pay       INTEGER,
    teacher_pay_trial INTEGER,
    intro_uk          TEXT,
    intro_en          TEXT,
    materials         TEXT,
    created_at        TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS teacher_subjects (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    PRIMARY KEY (user_id, subject)
  );
`);
db.prepare("INSERT OR IGNORE INTO subjects (slug, name_uk, name_en, active, position) VALUES ('english', 'Англійська мова', 'English', 1, 1)").run();
// Математика — підготовлена, але прихована: адміністратор вмикає її в адмін-панелі.
db.prepare(`INSERT OR IGNORE INTO subjects (slug, name_uk, name_en, active, position, price_single, pack_lessons, pack_price, teacher_pay, teacher_pay_trial)
  VALUES ('math', 'Математика', 'Maths', 0, 2, 500, 8, 4000, 250, 0)`).run();

// Профіль викладача на сайті: підтверджені дані, які вносить адміністратор (нічого не вигадуємо — порожні поля не показуються).
for (const [col, def] of [['hidden', 'INTEGER NOT NULL DEFAULT 0'], ['english_level', 'TEXT'], ['level_proof', 'TEXT'], ['experience', 'TEXT'],
  ['education', 'TEXT'], ['certificates', 'TEXT'], ['specialization', 'TEXT'], ['ages', 'TEXT'], ['method', 'TEXT'], ['video_url', 'TEXT'],
  ['updated_at', 'TEXT']]) addColumn('teachers', col, def);

// ---------- Пароли ----------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

// ---------- Пользователи ----------

const users = {
  create({ name, email, phone, password, level, source, isAdmin = false, phoneVerified = true }) {
    const result = db
      .prepare('INSERT INTO users (name, email, phone, password_hash, level, source, is_admin, phone_verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(name, email.toLowerCase(), phone || null, hashPassword(password), level || 'A1', source || null, isAdmin ? 1 : 0, phoneVerified ? 1 : 0);
    return Number(result.lastInsertRowid);
  },
  byEmail(email) {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  },
  byId(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  },
  authenticate(email, password) {
    const user = this.byEmail(email);
    return user && verifyPassword(password, user.password_hash) ? user : null;
  },
  updateProfile(id, { name, phone, level }) {
    db.prepare('UPDATE users SET name = ?, phone = ?, level = ? WHERE id = ?').run(name, phone || null, level, id);
  },
  updatePassword(id, password) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
  },
  // Скидання пароля адміністратором: новий тимчасовий пароль, усі входи учня завершуються.
  resetPassword(id) {
    const password = crypto.randomBytes(6).toString('base64url');
    this.updatePassword(id, password);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    return password;
  },
  all() {
    return db.prepare(`
      SELECT u.*,
        (SELECT COALESCE(SUM(amount), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') AS paid_total,
        (SELECT COALESCE(SUM(lessons + bonus), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') AS lessons_bought,
        (SELECT COUNT(*) FROM attendance a WHERE a.user_id = u.id AND a.kind = 'lesson') AS lessons_held
      FROM users u ORDER BY u.created_at DESC
    `).all().map((u) => ({ ...u, lessons_left: lessons.balance(u.id).left, trial_auto_used: bookings.hadActivity(u.id) }));
  },
  teachers() {
    return db.prepare('SELECT id, name, email FROM users WHERE is_teacher = 1 ORDER BY name').all();
  },
  // Учні (не викладачі й не адміністратори) — для ручного додавання заняття.
  students() {
    return db.prepare('SELECT id, name, email, phone, teacher_id FROM users WHERE is_teacher = 0 AND is_admin = 0 ORDER BY name').all();
  },
  // Учень, який записався напряму (не через сайт): шукаємо за телефоном, інакше створюємо акаунт без входу
  // (технічна пошта, випадковий пароль — за потреби адміністратор видасть пароль кнопкою «Новий пароль»).
  quickStudent({ name, phone, teacherId = null }) {
    const digits = String(phone || '').replace(/\D/g, '');
    const found = digits.length >= 9 && db.prepare('SELECT id, phone FROM users WHERE is_teacher = 0 AND is_admin = 0').all()
      .find((u) => String(u.phone || '').replace(/\D/g, '').endsWith(digits.slice(-9)));
    const id = found ? found.id : this.create({
      name, phone, email: `direct-${crypto.randomBytes(5).toString('hex')}@inkwell.local`, password: crypto.randomBytes(12).toString('base64url'),
      source: 'напряму', phoneVerified: true,
    });
    if (teacherId && !(this.byId(id) || {}).teacher_id) this.assignTeacher(id, teacherId);
    return id;
  },
  // Учень, який записався на пробний без реєстрації: шукаємо за телефоном (останні 9 цифр), інакше створюємо акаунт без пароля
  // (технічна пошта, випадковий пароль). claim_token дозволяє потім створити кабінет зі сторінки підтвердження.
  byPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 9) return null;
    return db.prepare('SELECT * FROM users WHERE is_teacher = 0 AND is_admin = 0 ORDER BY id').all()
      .find((u) => String(u.phone || '').replace(/\D/g, '').endsWith(digits.slice(-9))) || null;
  },
  lead({ name, phone, age, contactMethod, contactValue, source, utm }) {
    const id = this.create({
      name, phone, email: `trial-${crypto.randomBytes(6).toString('hex')}@inkwell.local`, password: crypto.randomBytes(18).toString('base64url'),
      source: source || 'пробний без реєстрації', phoneVerified: false,
    });
    db.prepare('UPDATE users SET student_age = ?, contact_method = ?, contact_value = ?, utm = ?, claim_token = ? WHERE id = ?')
      .run(age || null, contactMethod || null, contactValue || null, utm || null, crypto.randomBytes(24).toString('hex'), id);
    return id;
  },
  ensureClaim(id) {
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('UPDATE users SET claim_token = ? WHERE id = ?').run(token, id);
    return token;
  },
  byClaim(token) {
    return /^[a-f0-9]{48}$/.test(String(token || '')) ? db.prepare('SELECT * FROM users WHERE claim_token = ?').get(token) : null;
  },
  isPlaceholder(user) {
    return /@inkwell\.local$/.test(String(user && user.email));
  },
  // Створення кабінету з ліда: справжня пошта й пароль; код одноразовий.
  claim(id, { email, password }) {
    db.prepare('UPDATE users SET email = ?, password_hash = ?, claim_token = NULL WHERE id = ?').run(email.toLowerCase(), hashPassword(password), id);
  },
  setTeacherRole(id, isTeacher) {
    db.prepare('UPDATE users SET is_teacher = ? WHERE id = ?').run(isTeacher ? 1 : 0, id);
    // Колишній викладач більше не веде учнів.
    if (!isTeacher) db.prepare('UPDATE users SET teacher_id = NULL WHERE teacher_id = ?').run(id);
  },
  setPhone(id, phone) {
    db.prepare('UPDATE users SET phone = ?, phone_verified = 0 WHERE id = ?').run(phone, id);
  },
  markPhoneVerified(id, phone) {
    db.prepare('UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?').run(phone, id);
  },

  // Чи цей номер уже підтверджено в іншому акаунті (порівнюємо лише цифри).
  phoneTaken(digits, exceptId = 0) {
    return db.prepare('SELECT id, phone FROM users WHERE phone_verified = 1 AND id != ?').all(exceptId)
      .some((u) => String(u.phone || '').replace(/\D/g, '') === digits);
  },
  setContact(id, method, value) {
    db.prepare('UPDATE users SET contact_method = ?, contact_value = ? WHERE id = ?').run(method, value, id);
  },
  assignTeacher(studentId, teacherId) {
    const teacher = teacherId ? db.prepare('SELECT id FROM users WHERE id = ? AND is_teacher = 1').get(teacherId) : null;
    db.prepare('UPDATE users SET teacher_id = ? WHERE id = ?').run(teacher ? teacher.id : null, studentId);
  },
  // Учні викладача з залишком оплачених занять.
  studentsOf(teacherId) {
    return db.prepare(`
      SELECT u.id, u.name, u.email, u.phone, u.level,
        (SELECT COALESCE(SUM(lessons + bonus), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid')
          - (SELECT COUNT(*) FROM attendance a WHERE a.user_id = u.id) AS lessons_left
      FROM users u
      WHERE u.teacher_id = ?
      ORDER BY u.name
    `).all(teacherId).map((u) => ({ ...u, lessons_left: lessons.balance(u.id).left }));
  },
};

// ---------- Сессии ----------

const SESSION_DAYS = 30;

const sessions = {
  create(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`)
      .run(token, userId);
    return token;
  },
  user(token) {
    if (!token) return null;
    return db.prepare(`
      SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')
    `).get(token) || null;
  },
  destroy(token) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  },
  cleanup() {
    db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  },
};


// ---------- Абонементи: термін дії ----------

// Абонементи (на 4, 8, 12, 16 занять) будь-якого формату; разові заняття й автоматичні заявки — ні.
const PACKAGE_IDS = ['pack4', 'monthly', 'pack12', 'pack16'];
const isPackage = (order) => Boolean(order) && !order.auto && (PACKAGE_IDS.includes(String(order.product || '').replace(/^(pair|group)_/, '')) || /^[a-z][a-z0-9-]+_pack$/.test(String(order.product || '')));

// Київська дата 'YYYY-MM-DD' для моменту (Date) або UTC-рядка SQLite 'YYYY-MM-DD HH:MM:SS'.
function kyivDate(value = new Date()) {
  const d = value instanceof Date ? value : new Date(String(value).replace(' ', 'T') + 'Z');
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Останній день абонемента: куплено 1 січня — діє по 31 січня; 15 січня — по 14 лютого; 31 січня — по 28 лютого.
function validUntilFrom(startDate) {
  const [y, m, d] = startDate.split('-').map(Number);
  const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(y, m, Math.min(d, lastOfNext), 12)).toISOString().slice(0, 10);
  return d > lastOfNext ? next : addDays(next, -1);
}

// ---------- Замовлення (разове заняття або абонемент) ----------

const orders = {
  // Оплачені, але ще не передані в аналітику замовлення учня (за останні 30 днів).
  untracked(userId) {
    return db.prepare("SELECT * FROM orders WHERE user_id = ? AND status = 'paid' AND tracked = 0 AND created_at >= datetime('now', '-30 days') ORDER BY id").all(userId);
  },
  markTracked(id) {
    return db.prepare('UPDATE orders SET tracked = 1 WHERE id = ? AND tracked = 0').run(id).changes > 0;
  },
  // party: { people, mode, names } — для парних і групових занять; сума = ціна з людини × кількість людей.
  create(userId, product, contact = null, party = {}, qty = 1) {
    const format = product.format || 'individual';
    const people = Math.max(Number(party.people) || 1, 1);
    const mode = party.mode || null;
    const names = party.names || null;
    const n = Math.max(Math.round(Number(qty)) || 1, 1);
    const amount = product.price * people * n;
    const lessonCount = product.lessons * n;
    // Не плодимо однакові неоплачені замовлення: повертаємо вже відкрите.
    const open = db.prepare("SELECT * FROM orders WHERE user_id = ? AND product = ? AND status = 'pending'").get(userId, product.id);
    // Ціна, склад чи контакт могли змінитися — оновлюємо відкрите замовлення.
    if (open) {
      const next = { ...open, amount, lessons: lessonCount, contact: contact || open.contact, format, people, party_mode: mode, party_names: names };
      db.prepare('UPDATE orders SET amount = ?, lessons = ?, contact = ?, format = ?, people = ?, party_mode = ?, party_names = ? WHERE id = ?')
        .run(next.amount, lessonCount, next.contact, format, people, mode, names, open.id);
      return next;
    }
    const result = db.prepare('INSERT INTO orders (user_id, product, lessons, amount, contact, format, people, party_mode, party_names, subject) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(userId, product.id, lessonCount, amount, contact, format, people, mode, names, product.subject || 'english');
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(result.lastInsertRowid);
  },
  // Автоматична заявка на оплату заброньованих занять: qty разових занять цього формату.
  // qty = 0 — заявку скасовано. Повертає { order, changed, created }.
  syncHold(userId, product, qty, contact = null, party = {}) {
    const open = db.prepare("SELECT * FROM orders WHERE user_id = ? AND product = ? AND status = 'pending' AND auto = 1").get(userId, product.id);
    if (!qty) {
      if (open) db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(open.id);
      return { order: null, changed: Boolean(open), created: false };
    }
    const people = Math.max(Number(party.people) || 1, 1);
    const amount = product.price * people * qty;
    if (open) {
      if (open.lessons === qty && open.amount === amount) return { order: open, changed: false, created: false };
      db.prepare('UPDATE orders SET lessons = ?, amount = ?, people = ?, party_mode = ?, party_names = ?, contact = COALESCE(?, contact) WHERE id = ?')
        .run(qty, amount, people, party.party_mode || party.mode || null, party.party_names || party.names || null, contact, open.id);
      return { order: this.byId(open.id), changed: true, created: false };
    }
    const r = db.prepare('INSERT INTO orders (user_id, product, lessons, amount, contact, format, people, party_mode, party_names, auto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)')
      .run(userId, product.id, qty, amount, contact, product.format || 'individual', people, party.party_mode || party.mode || null, party.party_names || party.names || null);
    return { order: this.byId(r.lastInsertRowid), changed: true, created: true };
  },
  // Склад останнього оплаченого замовлення цього формату (переноситься в записи на заняття).
  lastParty(userId, format) {
    return db.prepare("SELECT people, party_mode, party_names FROM orders WHERE user_id = ? AND format = ? AND status = 'paid' ORDER BY paid_at DESC, id DESC LIMIT 1").get(userId, format)
      || { people: 1, party_mode: null, party_names: null };
  },
  byId(id) {
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  },
  // Повертає true, якщо замовлення справді перейшло в «оплачено» (а не було оплачене раніше).
  markPaid(id) {
    const done = db.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ? AND status = 'pending'").run(id).changes > 0;
    if (done && isPackage(this.byId(id))) db.prepare('UPDATE orders SET valid_until = ?, reminded = 0 WHERE id = ?').run(validUntilFrom(kyivDate()), id);
    if (done) requests.advanceForUser(this.byId(id).user_id, 'bought');
    return done;
  },
  // Оплата напряму (готівкою / на картку), яку вносять вручну: одразу «оплачено».
  // receivedBy — викладач, якщо гроші отримав він сам (тоді у звіті їх віднімаємо від його виплати).
  createManual({ userId, format = 'individual', lessons = 1, amount, receivedBy = null, note = null, subject = 'english' }) {
    const product = subject && subject !== 'english' ? `${subject}_single` : (format === 'individual' ? 'single' : `${format}_single`);
    const r = db.prepare(`INSERT INTO orders (user_id, product, lessons, amount, contact, format, status, paid_at, manual, received_by, note, subject)
      VALUES (?, ?, ?, ?, 'Оплачено напряму', ?, 'paid', datetime('now'), 1, ?, ?, ?)`).run(userId, product, lessons, amount, format, receivedBy, note, subject || 'english');
    requests.advanceForUser(userId, 'bought');
    return Number(r.lastInsertRowid);
  },
  // Адміністратор змінює останній день абонемента (продовжити чи «заморозити»); нагадування надішлемо знову.
  setValidUntil(id, date) {
    db.prepare('UPDATE orders SET valid_until = ?, reminded = 0 WHERE id = ?').run(date, id);
  },
  markReminded(id, value = 1) {
    db.prepare('UPDATE orders SET reminded = ? WHERE id = ?').run(value, id);
  },
  // Адміністратор видає абонемент (оплата напряму, подарунок тощо): одразу «оплачено», діє місяць від дня початку.
  grant({ userId, product, lessons, amount = 0, format = 'individual', start, note = null, subject = 'english' }) {
    const r = db.prepare(`INSERT INTO orders (user_id, product, lessons, amount, contact, format, status, paid_at, manual, note, subject, valid_until, tracked)
      VALUES (?, ?, ?, ?, 'Видано адміністратором', ?, 'paid', ?, 1, ?, ?, ?, 1)`)
      .run(userId, product, lessons, amount, format, `${start} 10:00:00`, note, subject, validUntilFrom(start));
    requests.advanceForUser(userId, 'bought');
    return Number(r.lastInsertRowid);
  },
  // Усі оплачені абонементи з учнем — для вкладки «Абонементи» й нагадувань.
  packages() {
    return db.prepare(`
      SELECT o.*, u.name AS user_name, u.email AS user_email, u.phone AS user_phone
      FROM orders o JOIN users u ON u.id = o.user_id
      WHERE o.status = 'paid' ORDER BY o.valid_until DESC, o.id DESC
    `).all().filter(isPackage);
  },
  cancel(id) {
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'pending'").run(id);
  },
  forUser(userId) {
    return db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(userId);
  },
  setReceipt(id, file) {
    db.prepare("UPDATE orders SET receipt = ?, receipt_at = datetime('now') WHERE id = ?").run(file, id);
  },
  all() {
    return db.prepare(`
      SELECT o.*, u.name AS user_name, u.email AS user_email, u.phone AS user_phone
      FROM orders o JOIN users u ON u.id = o.user_id
      ORDER BY (o.status = 'pending') DESC, (o.receipt IS NOT NULL AND o.status = 'pending') DESC, o.created_at DESC, o.id DESC
    `).all();
  },
};

// ---------- Облік занять ----------

const lessons = {
  // Скільки занять оплачено, проведено й лишилося.
  // byFormat — те саме окремо для індивідуальних, парних і групових занять.
  // Кожна оплата окремо: скільки занять у ній, скільки проведено, скільки лишилося і до якого дня діє.
  // Проведене заняття списуємо з оплати, яка того дня діяла й закінчується найраніше (разові заняття — безстрокові).
  // Заняття абонемента, що вже закінчився, згоряють: expired = true, left рахується лише для чинних.
  credits(userId, today = kyivDate()) {
    return this.allocate(userId, today).paid;
  },
  // paid — оплати учня з рахунком використаних занять; rows — проведені заняття з оплатою, з якої їх списано (order = null — не оплачено).
  allocate(userId, today = kyivDate()) {
    const paid = db.prepare("SELECT * FROM orders WHERE user_id = ? AND status = 'paid' ORDER BY COALESCE(paid_at, created_at), id").all(userId)
      .map((o) => {
        const pkg = isPackage(o);
        const start = o.paid_at ? kyivDate(o.paid_at) : kyivDate(o.created_at);
        const until = pkg ? o.valid_until || validUntilFrom(start) : null;
        return { order: o, id: o.id, format: o.format || 'individual', subject: o.subject || 'english', isPackage: pkg, start, until, bought: o.lessons + (o.bonus || 0), used: 0 };
      });
    const byId = new Map(paid.map((c) => [c.id, c]));
    const order = (a, b) => (a.until || '9999').localeCompare(b.until || '9999') || a.id - b.id;
    const rows = db.prepare('SELECT * FROM attendance WHERE user_id = ? ORDER BY COALESCE(lesson_date, held_at), id').all(userId)
      .map((a) => ({ ...a, day: a.lesson_date || kyivDate(a.held_at), format: a.format || 'individual', subject: a.subject || 'english', credit: null }));
    // Спершу — заняття, прив'язані до конкретної оплати (оплачено напряму), потім решта.
    for (const a of rows.filter((x) => x.kind === 'lesson' && x.order_id && byId.has(x.order_id))) {
      const c = byId.get(a.order_id);
      if (c.used < c.bought) { c.used += 1; a.credit = c; }
    }
    for (const a of rows.filter((x) => x.kind === 'lesson' && !x.credit)) {
      const open = paid.filter((c) => c.format === a.format && c.subject === a.subject && c.used < c.bought).sort(order);
      const pick = open.find((c) => c.start <= a.day && (!c.until || a.day <= c.until)) || open[0];
      if (pick) { pick.used += 1; a.credit = pick; }
    }
    for (const c of paid) {
      c.expired = Boolean(c.until && c.until < today);
      c.rest = c.bought - c.used;
      c.left = c.expired ? 0 : c.rest;
      c.burned = c.expired ? c.rest : 0;
      // Абонемент, у якому всі заняття вже відходжено, завершується одразу, не чекаючи кінцевої дати.
      c.usedUp = c.isPackage && c.bought > 0 && c.rest <= 0;
    }
    return { paid, rows };
  },
  // Записати проведене заняття (пробні не списуються з оплачених).
  record({ studentId, teacherId = null, date, format = 'individual', kind = 'lesson', bookingId = null, orderId = null, note = null, subject = 'english' }) {
    db.prepare('INSERT INTO attendance (user_id, format, teacher_id, booking_id, lesson_date, kind, order_id, note, subject) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(studentId, format, teacherId, bookingId, date || kyivDate(), kind, orderId, note, subject || 'english');
    if (kind === 'trial') requests.advanceForUser(studentId, 'trial_done');
  },
  // Скільки занять оплачено, проведено й лишилося (згорілі заняття абонементів не рахуються).
  // byFormat — те саме окремо для індивідуальних, парних і групових занять.
  // packages — абонементи учня, active — чинні абонементи (ще діють), until — до якого дня діє найдовший із них.
  balance(userId) {
    const credits = this.credits(userId);
    const byFormat = {};
    for (const f of FORMATS) byFormat[f] = { bought: 0, held: 0, left: 0 };
    for (const c of credits) {
      const b = (byFormat[c.format] ||= { bought: 0, held: 0, left: 0 });
      b.bought += c.bought; b.left += c.left;
    }
    for (const r of db.prepare("SELECT format, COUNT(*) AS n FROM attendance WHERE user_id = ? AND kind = 'lesson' GROUP BY format").all(userId)) {
      (byFormat[r.format] ||= { bought: 0, held: 0, left: 0 }).held = r.n;
    }
    let bought = 0; let held = 0; let left = 0;
    for (const b of Object.values(byFormat)) { bought += b.bought; held += b.held; left += b.left; }
    const packages = credits.filter((c) => c.isPackage);
    const active = packages.filter((c) => !c.expired && !c.usedUp);
    const until = active.length ? active.map((c) => c.until).sort().pop() : null;
    return { bought, held, left, byFormat, packages, active, until, credits };
  },
  // Списує проведене заняття. Формат — вказаний, або формат останнього запису учня, або будь-який, де лишилися заняття.
  markHeld(userId, format = null, teacherId = null) {
    const { byFormat } = this.balance(userId);
    const who = teacherId || (db.prepare('SELECT teacher_id FROM users WHERE id = ?').get(userId) || {}).teacher_id || null;
    const last = db.prepare("SELECT format FROM bookings WHERE student_id = ? AND status = 'booked' AND kind = 'lesson' AND date <= date('now', '+1 day') ORDER BY date DESC, time DESC LIMIT 1").get(userId);
    const pick = [format, last && last.format, ...FORMATS].find((f) => f && byFormat[f] && byFormat[f].left > 0);
    if (pick) this.record({ studentId: userId, teacherId: who, format: pick });
  },
  // Адміністратор додає (+) чи знімає (-) заняття в оплаті. Не можна зняти вже проведені заняття.
  adjust(orderId, delta, { reason = null, adminId = null } = {}) {
    const o = db.prepare("SELECT * FROM orders WHERE id = ? AND status = 'paid'").get(orderId);
    delta = Math.trunc(Number(delta));
    if (!o || !delta || Math.abs(delta) > 100) return { error: 'bad' };
    const c = this.credits(o.user_id).find((x) => x.id === o.id);
    if (delta < 0 && c.bought + delta < c.used) return { error: 'used', max: c.bought - c.used };
    db.prepare('UPDATE orders SET bonus = bonus + ? WHERE id = ?').run(delta, o.id);
    db.prepare('INSERT INTO lesson_adjustments (order_id, user_id, delta, kind, reason, admin_id) VALUES (?, ?, ?, ?, ?, ?)').run(o.id, o.user_id, delta, 'adjust', reason, adminId);
    return { ok: true };
  },
  // Перенести невикористані заняття з оплати на інший акаунт (учень записався з іншого номера тощо).
  // На іншому акаунті з'являється така сама оплата на 0 ₴ з тим самим терміном дії.
  transfer(orderId, toUserId, count, { reason = null, adminId = null } = {}) {
    const o = db.prepare("SELECT * FROM orders WHERE id = ? AND status = 'paid'").get(orderId);
    const to = users.byId(toUserId);
    count = Math.trunc(Number(count));
    if (!o || !to || to.id === o.user_id || to.is_admin || to.is_teacher || !(count > 0)) return { error: 'bad' };
    const c = this.credits(o.user_id).find((x) => x.id === o.id);
    if (count > c.left) return { error: 'left', max: c.left };
    const r = db.prepare(`INSERT INTO orders (user_id, product, lessons, amount, contact, format, status, paid_at, manual, note, subject, valid_until, tracked)
      VALUES (?, ?, ?, 0, 'Перенесено адміністратором', ?, 'paid', ?, 1, ?, ?, ?, 1)`)
      .run(to.id, o.product, count, o.format || 'individual', o.paid_at || o.created_at, `Перенесено з оплати №${o.id}`, o.subject || 'english', c.until);
    const newId = Number(r.lastInsertRowid);
    db.prepare('UPDATE orders SET bonus = bonus - ? WHERE id = ?').run(count, o.id);
    const log = db.prepare('INSERT INTO lesson_adjustments (order_id, user_id, delta, kind, other_order_id, reason, admin_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
    log.run(o.id, o.user_id, -count, 'transfer_out', newId, reason, adminId);
    log.run(newId, to.id, count, 'transfer_in', o.id, reason, adminId);
    return { ok: true, orderId: newId };
  },
  adjustments(orderId) {
    return db.prepare(`SELECT a.*, u.name AS other_name FROM lesson_adjustments a
      LEFT JOIN orders o2 ON o2.id = a.other_order_id LEFT JOIN users u ON u.id = o2.user_id
      WHERE a.order_id = ? ORDER BY a.id DESC`).all(orderId);
  },
  setTrial(userId, value) {
    db.prepare('UPDATE users SET trial_override = ? WHERE id = ? AND is_admin = 0 AND is_teacher = 0').run(['used', 'available'].includes(value) ? value : null, userId);
  },
  undoLast(userId) {
    db.prepare('DELETE FROM attendance WHERE id = (SELECT MAX(id) FROM attendance WHERE user_id = ?)').run(userId);
  },
};

// ---------- Заявки на пробный урок ----------

const REQUEST_STATUSES = ['new', 'contacted', 'trial_booked', 'trial_done', 'deciding', 'bought', 'refused'];
const REQUEST_FIELDS = ['name', 'contact', 'message', 'source', 'status', 'phone', 'messenger', 'age', 'goal', 'teacher_id', 'booking_id', 'user_id', 'subject',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'landing', 'pick_teacher'];
const requests = {
  STATUSES: REQUEST_STATUSES,
  create(data) {
    const row = { status: 'new', ...data };
    const cols = REQUEST_FIELDS.filter((k) => row[k] !== undefined && row[k] !== null && row[k] !== '');
    const result = db.prepare(`INSERT INTO requests (${cols.join(', ')}, updated_at) VALUES (${cols.map(() => '?').join(', ')}, datetime('now'))`)
      .run(...cols.map((k) => row[k]));
    return Number(result.lastInsertRowid);
  },
  byId(id) {
    return db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
  },
  all() {
    return db.prepare(`SELECT r.*, t.name AS teacher_name, b.date AS booking_date, b.time AS booking_time, b.status AS booking_status
      FROM requests r LEFT JOIN users t ON t.id = r.teacher_id LEFT JOIN bookings b ON b.id = r.booking_id
      ORDER BY (r.status = 'new') DESC, r.created_at DESC, r.id DESC`).all();
  },
  setStatus(id, status) {
    if (!REQUEST_STATUSES.includes(status)) return false;
    return db.prepare("UPDATE requests SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id).changes > 0;
  },
  setNote(id, note) {
    db.prepare("UPDATE requests SET manager_note = ?, updated_at = datetime('now') WHERE id = ?").run(note || null, id);
  },
  // Автоматичний перехід статусу за подіями (запис, проведений пробний, оплата) — лише вперед по воронці, «відмовився» не чіпаємо.
  advanceForUser(userId, status) {
    const order = REQUEST_STATUSES.indexOf(status);
    for (const r of db.prepare('SELECT id, status FROM requests WHERE user_id = ?').all(userId)) {
      if (r.status === 'refused') continue;
      if (REQUEST_STATUSES.indexOf(r.status) < order) this.setStatus(r.id, status);
    }
  },
  markTracked(id) {
    return db.prepare('UPDATE requests SET tracked = 1 WHERE id = ? AND tracked = 0').run(id).changes > 0;
  },
  remove(id) {
    db.prepare('DELETE FROM requests WHERE id = ?').run(id);
  },
};

// ---------- Налаштування сайту (редагуються в адмін-панелі) ----------

const settings = {
  all() {
    return Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  },
  save(values) {
    const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    for (const [key, value] of Object.entries(values)) upsert.run(key, String(value ?? ''));
  },
};

// ---------- Викладачі та відгуки ----------

const teachers = {
  all() {
    return db.prepare('SELECT * FROM teachers ORDER BY position, id').all();
  },
  create({ name, role, about, photo, userId }) {
    const next = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM teachers').get().n;
    return Number(db.prepare('INSERT INTO teachers (name, role, about, photo, position, user_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name, role || null, about || null, photo || null, next, userId || null).lastInsertRowid);
  },
  update(id, { name, role, about, photo, userId }) {
    db.prepare('UPDATE teachers SET name = ?, role = ?, about = ?, photo = ?, user_id = ? WHERE id = ?')
      .run(name, role || null, about || null, photo || null, userId || null, id);
  },
  // Викладачі, яких учень може обрати: акаунти з роллю «викладач» + фото й опис із картки на сайті.
  forChoice() {
    return db.prepare(`
      SELECT u.id, COALESCE(t.name, u.name) AS name, t.photo, t.role, t.about, t.id AS profile_id, COALESCE(t.hidden, 0) AS hidden
      FROM users u
      -- Картка, пов'язана з акаунтом, а якщо такої немає — картка з тим самим ім'ям.
      LEFT JOIN teachers t ON t.id = COALESCE(
        (SELECT id FROM teachers WHERE user_id = u.id ORDER BY position LIMIT 1),
        (SELECT id FROM teachers WHERE user_id IS NULL AND lower(trim(name)) = lower(trim(u.name)) ORDER BY position LIMIT 1)
      )
      WHERE u.is_teacher = 1
      ORDER BY COALESCE(t.position, 1e9), u.name
    `).all();
  },
  get(id) {
    return db.prepare('SELECT * FROM teachers WHERE id = ?').get(id);
  },
  // Повний профіль (поля, які вносить адміністратор).
  PROFILE: ['english_level', 'level_proof', 'experience', 'education', 'certificates', 'specialization', 'ages', 'method', 'video_url',
    'student_levels', 'bio', 'audience', 'lessons_info', 'photo_pos'],
  // Тексти профілю англійською (JSON) і зображення сертифікатів (JSON-масив шляхів).
  EN_FIELDS: ['name', 'role', 'about', 'level_proof', 'experience', 'education', 'certificates', 'specialization', 'method', 'bio', 'audience', 'lessons_info'],
  setEn(id, obj) {
    const clean = Object.fromEntries(Object.entries(obj || {}).filter(([k, v]) => this.EN_FIELDS.includes(k) && v));
    db.prepare('UPDATE teachers SET en = ? WHERE id = ?').run(Object.keys(clean).length ? JSON.stringify(clean) : null, id);
  },
  certs(card) {
    try { const list = JSON.parse((card && card.certs) || '[]'); return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x.startsWith('/uploads/')) : []; } catch { return []; }
  },
  setCerts(id, list) {
    db.prepare('UPDATE teachers SET certs = ? WHERE id = ?').run(list.length ? JSON.stringify(list.slice(0, 6)) : null, id);
  },
  updateProfile(id, f) {
    const cols = this.PROFILE;
    db.prepare(`UPDATE teachers SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .run(...cols.map((c) => (f[c] ? String(f[c]) : null)), id);
  },
  setHidden(id, hidden) {
    db.prepare('UPDATE teachers SET hidden = ? WHERE id = ?').run(hidden ? 1 : 0, id);
  },
  // Що пов'язано з викладачем: учні, записи, проведені заняття. Якщо щось є — картку не видаляємо, лише приховуємо.
  links(id) {
    const card = this.get(id);
    const userId = card && card.user_id;
    if (!userId) return { students: 0, bookings: 0, lessons: 0, reviews: db.prepare('SELECT COUNT(*) AS n FROM reviews WHERE teacher_id = ?').get(id).n };
    return {
      students: db.prepare('SELECT COUNT(*) AS n FROM users WHERE teacher_id = ?').get(userId).n,
      bookings: db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE teacher_id = ?').get(userId).n,
      lessons: db.prepare('SELECT COUNT(*) AS n FROM attendance WHERE teacher_id = ?').get(userId).n,
      reviews: db.prepare('SELECT COUNT(*) AS n FROM reviews WHERE teacher_id = ?').get(id).n,
    };
  },
  // Картка за акаунтом викладача (або за збігом імені, як у forChoice).
  ofAccount(userId) {
    const u = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    return db.prepare('SELECT * FROM teachers WHERE user_id = ? ORDER BY position LIMIT 1').get(userId)
      || (u && db.prepare('SELECT * FROM teachers WHERE user_id IS NULL AND lower(trim(name)) = lower(trim(?)) ORDER BY position LIMIT 1').get(u.name)) || null;
  },
  remove(id) {
    db.prepare('UPDATE reviews SET teacher_id = NULL WHERE teacher_id = ?').run(id);
    db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
  },
};

const subjects = {
  all() {
    return db.prepare('SELECT * FROM subjects ORDER BY position, slug').all();
  },
  visible() {
    return db.prepare('SELECT * FROM subjects WHERE active = 1 ORDER BY position, slug').all();
  },
  get(slug) {
    return db.prepare('SELECT * FROM subjects WHERE slug = ?').get(String(slug || ''));
  },
  // Новий предмет з адмінки (прихований, доки адміністратор не задасть ціну й не активує).
  create({ slug, name_uk, name_en }) {
    const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM subjects').get().p;
    db.prepare('INSERT INTO subjects (slug, name_uk, name_en, active, position) VALUES (?, ?, ?, 0, ?)').run(slug, name_uk, name_en, pos);
  },
  update(slug, f) {
    db.prepare(`UPDATE subjects SET name_uk = ?, name_en = ?, active = ?, price_single = ?, pack_lessons = ?, pack_price = ?, teacher_pay = ?,
      teacher_pay_trial = ?, intro_uk = ?, intro_en = ?, materials = ? WHERE slug = ?`)
      .run(f.name_uk, f.name_en, f.active ? 1 : 0, f.price_single ?? null, f.pack_lessons ?? null, f.pack_price ?? null, f.teacher_pay ?? null,
        f.teacher_pay_trial ?? null, f.intro_uk || null, f.intro_en || null, f.materials || null, slug);
  },
  // Предмети викладача; без жодного запису — англійська (усі наявні викладачі).
  ofTeacher(userId) {
    const rows = db.prepare('SELECT subject FROM teacher_subjects WHERE user_id = ?').all(userId).map((r) => r.subject);
    return rows.length ? rows : ['english'];
  },
  teaches(userId, slug) {
    return this.ofTeacher(userId).includes(slug);
  },
  setTeacherSubjects(userId, list) {
    db.prepare('DELETE FROM teacher_subjects WHERE user_id = ?').run(userId);
    const add = db.prepare('INSERT OR IGNORE INTO teacher_subjects (user_id, subject) VALUES (?, ?)');
    for (const slug of list) if (this.get(slug)) add.run(userId, slug);
  },
};

// ---------- Графік і записи ----------

const schedule = {
  // { 1: ['10:00', '11:00'], ... } — дні тижня 1 (пн) … 7 (нд).
  get(teacherId) {
    const result = {};
    for (const row of db.prepare('SELECT weekday, time FROM availability WHERE teacher_id = ? ORDER BY weekday, time').all(teacherId)) {
      (result[row.weekday] ||= []).push(row.time);
    }
    return result;
  },
  set(teacherId, slots) {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM availability WHERE teacher_id = ?').run(teacherId);
      const insert = db.prepare('INSERT OR IGNORE INTO availability (teacher_id, weekday, time) VALUES (?, ?, ?)');
      for (const [weekday, times] of Object.entries(slots)) for (const time of times) insert.run(teacherId, Number(weekday), time);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
};

const BOOKING_FIELDS = `b.*, s.name AS student_name, s.phone AS student_phone, s.email AS student_email, t.name AS teacher_name`;
const BOOKING_JOIN = 'FROM bookings b JOIN users s ON s.id = b.student_id JOIN users t ON t.id = b.teacher_id';

const bookings = {
  // Повертає id запису або null, якщо цей час уже зайняли.
  create({ teacherId, studentId, date, time, kind = 'lesson', contact = null, format = 'individual', party = {}, subject }) {
    // Предмет не вказано: англійська, а якщо викладач її не веде — його перший предмет.
    if (!subject) {
      const own = subjects.ofTeacher(teacherId);
      subject = own.includes('english') ? 'english' : own[0] || 'english';
    }
    try {
      const id = Number(db.prepare('INSERT INTO bookings (teacher_id, student_id, date, time, kind, contact, format, people, party_mode, party_names, subject) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(teacherId, studentId, date, time, kind, contact, format, party.people || 1, party.party_mode || null, party.party_names || null, subject || 'english').lastInsertRowid);
      // Ручний дозвіл на пробний використано — далі знову автоматично (пробний уже записано).
      if (kind === 'trial') db.prepare("UPDATE users SET trial_override = NULL WHERE id = ? AND trial_override = 'available'").run(studentId);
      return id;
    } catch (err) {
      if (/UNIQUE/.test(err.message)) return null;
      throw err;
    }
  },
  byId(id) {
    return db.prepare(`SELECT ${BOOKING_FIELDS} ${BOOKING_JOIN} WHERE b.id = ?`).get(id);
  },
  cancel(id) {
    return db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'booked'").run(id).changes > 0;
  },
  // Заняття відбулося (held) чи ні (missed) — позначає викладач або адміністратор після уроку.
  setStatus(id, status) {
    return db.prepare("UPDATE bookings SET status = ? WHERE id = ? AND status = 'booked'").run(status, id).changes > 0;
  },
  // Минулі записи за останні 30 днів, які ще ніхто не позначив (проведено / не відбулося).
  unmarked({ now, teacherId = null }) {
    const where = ["b.status = 'booked'", "(b.date || ' ' || b.time) < :now", "b.date >= :since"];
    const params = { now, since: addDays(now.slice(0, 10), -30) };
    if (teacherId) { where.push('b.teacher_id = :teacherId'); params.teacherId = teacherId; }
    return db.prepare(`SELECT ${BOOKING_FIELDS} ${BOOKING_JOIN} WHERE ${where.join(' AND ')} ORDER BY b.date, b.time`).all(params);
  },
  // Майбутні записи (from — «YYYY-MM-DD HH:MM» за Києвом).
  upcoming({ from, teacherId, studentId } = {}) {
    const where = ["b.status = 'booked'", "(b.date || ' ' || b.time) >= :from"];
    const params = { from };
    if (teacherId) { where.push('b.teacher_id = :teacherId'); params.teacherId = teacherId; }
    if (studentId) { where.push('b.student_id = :studentId'); params.studentId = studentId; }
    return db.prepare(`SELECT ${BOOKING_FIELDS} ${BOOKING_JOIN} WHERE ${where.join(' AND ')} ORDER BY b.date, b.time`).all(params);
  },
  // Чи в учня вже були (або є) будь-які заняття: пробний (навіть скасований) чи звичайний запис, проведене заняття, оплата.
  // Пробний урок — один раз на акаунт: лише тоді, коли нічого з цього ще не було.
  hadLessons(studentId) {
    const o = (db.prepare('SELECT trial_override FROM users WHERE id = ?').get(studentId) || {}).trial_override;
    if (o === 'used') return true;
    if (o === 'available') return false;
    return this.hadActivity(studentId);
  },
  hadActivity(studentId) {
    return Boolean(db.prepare(`
      SELECT 1 FROM bookings WHERE student_id = :id AND (status != 'cancelled' OR kind = 'trial')
      UNION ALL SELECT 1 FROM attendance WHERE user_id = :id
      UNION ALL SELECT 1 FROM orders WHERE user_id = :id AND status = 'paid'
      LIMIT 1`).get({ id: studentId }));
  },
  // Зайняті години викладача: «YYYY-MM-DD HH:MM» → id учня, який записався.
  taken(teacherId, fromDate, toDate) {
    return new Map(db.prepare("SELECT date || ' ' || time AS slot, student_id FROM bookings WHERE teacher_id = ? AND status = 'booked' AND date BETWEEN ? AND ?")
      .all(teacherId, fromDate, toDate).map((r) => [r.slot, r.student_id]));
  },
  // Записи викладача з видом заняття — щоб знати, скільки часу кожен займає (пробний — 30 хв).
  busy(teacherId, fromDate, toDate) {
    return db.prepare("SELECT date, time, kind, student_id FROM bookings WHERE teacher_id = ? AND status = 'booked' AND date BETWEEN ? AND ?")
      .all(teacherId, fromDate, toDate);
  },
};

// Підтвердження номера через Telegram: одноразовий код у посиланні t.me/<бот>?start=v_<код>.
db.exec(`
  CREATE TABLE IF NOT EXISTS tg_verify (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token      TEXT NOT NULL UNIQUE,
    chat_id    TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
const tgVerify = {
  // Повертає код учня (створює, якщо ще немає).
  tokenFor(userId) {
    const row = db.prepare('SELECT token FROM tg_verify WHERE user_id = ?').get(userId);
    if (row) return row.token;
    const token = crypto.randomBytes(16).toString('hex');
    db.prepare('INSERT INTO tg_verify (user_id, token) VALUES (?, ?)').run(userId, token);
    return token;
  },
  byToken(token) {
    return db.prepare('SELECT * FROM tg_verify WHERE token = ?').get(token);
  },
  chatOf(userId) {
    const row = db.prepare('SELECT chat_id FROM tg_verify WHERE user_id = ? AND chat_id IS NOT NULL').get(userId);
    return row ? row.chat_id : null;
  },
  byChat(chatId) {
    return db.prepare('SELECT * FROM tg_verify WHERE chat_id = ? ORDER BY created_at DESC LIMIT 1').get(String(chatId));
  },
  setChat(userId, chatId) {
    db.prepare('UPDATE tg_verify SET chat_id = ? WHERE user_id = ?').run(String(chatId), userId);
  },
  remove(userId) {
    db.prepare('DELETE FROM tg_verify WHERE user_id = ?').run(userId);
  },
};

// Коди підтвердження номера (зберігаємо лише хеш коду).
const phoneCodes = {
  get(userId) {
    return db.prepare('SELECT * FROM phone_codes WHERE user_id = ?').get(userId);
  },
  save({ userId, phone, codeHash, expiresAt, now }) {
    const old = this.get(userId);
    const fresh = !old || now - old.window_at > 60 * 60 * 1000;
    db.prepare(`INSERT INTO phone_codes (user_id, phone, code_hash, expires_at, attempts, sent_at, sends, window_at)
      VALUES (?, ?, ?, ?, 0, ?, 1, ?)
      ON CONFLICT(user_id) DO UPDATE SET phone = excluded.phone, code_hash = excluded.code_hash, expires_at = excluded.expires_at,
        attempts = 0, sent_at = excluded.sent_at, sends = ?, window_at = ?`)
      .run(userId, phone, codeHash, expiresAt, now, now, fresh ? 1 : old.sends + 1, fresh ? now : old.window_at);
  },
  attempt(userId) {
    db.prepare('UPDATE phone_codes SET attempts = attempts + 1 WHERE user_id = ?').run(userId);
  },
  remove(userId) {
    db.prepare('DELETE FROM phone_codes WHERE user_id = ?').run(userId);
  },
};

// teacher_id — картка викладача (teachers.id); порожньо — відгук про школу загалом.
const reviews = {
  // Для адмінки: усі, спершу ті, що чекають перевірки.
  all() {
    return db.prepare(`SELECT r.*, t.name AS teacher_name, u.email AS user_email FROM reviews r
      LEFT JOIN teachers t ON t.id = r.teacher_id LEFT JOIN users u ON u.id = r.user_id
      ORDER BY r.status = 'pending' DESC, r.id DESC`).all();
  },
  published() {
    return this.all().filter((r) => r.status === 'published');
  },
  ofTeacher(teacherId) {
    return db.prepare("SELECT * FROM reviews WHERE teacher_id = ? AND status = 'published' ORDER BY id DESC").all(teacherId);
  },
  counts() {
    return new Map(db.prepare("SELECT teacher_id, COUNT(*) AS n FROM reviews WHERE teacher_id IS NOT NULL AND status = 'published' GROUP BY teacher_id").all().map((r) => [r.teacher_id, r.n]));
  },
  pendingCount() {
    return db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'").get().n;
  },
  pendingOf(userId, teacherId) {
    return db.prepare("SELECT * FROM reviews WHERE user_id = ? AND teacher_id = ? AND status = 'pending'").get(userId, teacherId);
  },
  recentBy(userId) {
    return db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE user_id = ? AND created_at > datetime('now', '-1 day')").get(userId).n;
  },
  create({ name, text, teacherId, userId = null, status = 'published', kind = 'text', image = null, videoUrl = null, title = null, before = null, after = null, consent = 0 }) {
    db.prepare(`INSERT INTO reviews (name, text, teacher_id, user_id, status, kind, image, video_url, title, before_text, after_text, consent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(name, text || '', teacherId || null, userId, status, kind, image, videoUrl, title, before, after, consent ? 1 : 0);
  },
  get(id) {
    return db.prepare('SELECT * FROM reviews WHERE id = ?').get(id);
  },
  publish(id) {
    db.prepare("UPDATE reviews SET status = 'published' WHERE id = ?").run(id);
  },
  remove(id) {
    db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
  },
};

// Перевірка, що база відповідає (для /health).
const ping = () => db.prepare('SELECT 1 AS ok').get().ok === 1;

// ---------- Администратор ----------

const DEFAULT_ADMIN = 'admin@school.local';

function ensureAdmin() {
  const email = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN).toLowerCase();
  // Коли задано свій ADMIN_EMAIL, тимчасовий адмін-акаунт, створений автоматично, більше не потрібен.
  if (email !== DEFAULT_ADMIN) {
    const temp = users.byEmail(DEFAULT_ADMIN);
    const used = temp && db.prepare('SELECT 1 FROM orders WHERE user_id = ?').get(temp.id);
    if (temp && temp.is_admin && !used) db.prepare('DELETE FROM users WHERE id = ?').run(temp.id);
  }
  const existing = users.byEmail(email);
  if (existing) {
    if (!existing.is_admin) db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(existing.id);
    if (process.env.ADMIN_PASSWORD) users.updatePassword(existing.id, process.env.ADMIN_PASSWORD);
    return;
  }
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  users.create({ name: 'Адміністратор', email, password, level: 'C1', isAdmin: true });
  if (!process.env.ADMIN_PASSWORD) {
    console.log(`\n  Створено адміністратора: ${email}\n  Пароль: ${password}\n  (збережіть його — він показується один раз)\n`);
  }
}

// Абонементи, оплачені до появи терміну дії: рахуємо місяць від дня оплати.
for (const o of db.prepare("SELECT * FROM orders WHERE status = 'paid' AND valid_until IS NULL").all()) {
  if (isPackage(o)) db.prepare('UPDATE orders SET valid_until = ? WHERE id = ?').run(validUntilFrom(kyivDate(o.paid_at || o.created_at)), o.id);
}

module.exports = { subjects, backup, backupsList, BACKUPS_DIR, isPackage, kyivDate, addDays, validUntilFrom, schedule, bookings, phoneCodes, tgVerify, UPLOADS_DIR, RECEIPTS_DIR, storageWarning, onRailway, db, users, sessions, orders, lessons, requests, settings, teachers, reviews, ping, ensureAdmin };
