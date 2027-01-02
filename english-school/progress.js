// Inkwell Progress: прогрес учня (вихідний рівень, цілі, план, теми, тести, домашні, коментарі, відвідуваність,
// щомісячні звіти й рекомендації). Доступ: сам учень, батьки за запрошенням учня, його викладач, адміністратор.

const crypto = require('node:crypto');
const { db } = require('./db');

db.exec(`
  CREATE TABLE IF NOT EXISTS progress_profile (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    start_level TEXT, current_level TEXT, goals TEXT, plan TEXT,
    updated_at TEXT, updated_by INTEGER
  );
  CREATE TABLE IF NOT EXISTS progress_entries (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id  INTEGER,
    kind       TEXT NOT NULL,
    date       TEXT NOT NULL,
    title      TEXT,
    body       TEXT,
    score      REAL,
    max_score  REAL,
    status     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS progress_entries_user ON progress_entries (user_id, date);
  CREATE TABLE IF NOT EXISTS progress_parents (
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (student_id, parent_id)
  );
  CREATE TABLE IF NOT EXISTS progress_invites (
    token      TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    used_by    INTEGER
  );
`);

// topic — пройдена тема; test — результат тесту; homework — домашнє завдання; comment — коментар викладача;
// report — щомісячний звіт (date = перше число місяця); recommendation — рекомендація.
const KINDS = ['topic', 'test', 'homework', 'comment', 'report', 'recommendation'];
const HOMEWORK = ['assigned', 'done', 'checked'];

const progress = {
  KINDS, HOMEWORK,
  profile(userId) {
    return db.prepare('SELECT * FROM progress_profile WHERE user_id = ?').get(userId) || { user_id: userId };
  },
  saveProfile(userId, { start_level, current_level, goals, plan }, by) {
    db.prepare(`INSERT INTO progress_profile (user_id, start_level, current_level, goals, plan, updated_at, updated_by)
      VALUES (?, ?, ?, ?, ?, datetime('now'), ?)
      ON CONFLICT(user_id) DO UPDATE SET start_level = excluded.start_level, current_level = excluded.current_level,
        goals = excluded.goals, plan = excluded.plan, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
      .run(userId, start_level || null, current_level || null, goals || null, plan || null, by);
  },
  entries(userId) {
    return db.prepare(`SELECT e.*, u.name AS author FROM progress_entries e LEFT JOIN users u ON u.id = e.author_id
      WHERE e.user_id = ? ORDER BY e.date DESC, e.id DESC`).all(userId);
  },
  add(userId, e, by) {
    if (!KINDS.includes(e.kind)) return null;
    return Number(db.prepare('INSERT INTO progress_entries (user_id, author_id, kind, date, title, body, score, max_score, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(userId, by, e.kind, e.date, e.title || null, e.body || null, e.score ?? null, e.max_score ?? null, e.kind === 'homework' ? (e.status || 'assigned') : null).lastInsertRowid);
  },
  entry(id) {
    return db.prepare('SELECT * FROM progress_entries WHERE id = ?').get(id);
  },
  setHomework(id, status) {
    if (HOMEWORK.includes(status)) db.prepare("UPDATE progress_entries SET status = ? WHERE id = ? AND kind = 'homework'").run(status, id);
  },
  remove(id) {
    db.prepare('DELETE FROM progress_entries WHERE id = ?').run(id);
  },
  // Відвідуваність: проведені заняття (облік) і пропуски (записи зі статусом missed).
  attendance(userId) {
    const held = db.prepare(`SELECT COALESCE(lesson_date, date(held_at)) AS date, kind FROM attendance WHERE user_id = ?`).all(userId)
      .map((r) => ({ date: r.date, status: 'held', kind: r.kind }));
    const missed = db.prepare("SELECT date, kind FROM bookings WHERE student_id = ? AND status = 'missed'").all(userId)
      .map((r) => ({ date: r.date, status: 'missed', kind: r.kind }));
    return [...held, ...missed].sort((a, b) => b.date.localeCompare(a.date));
  },
  // Підсумки за місяць (YYYY-MM): заняття, пропуски, теми, тести, домашні.
  month(userId, ym) {
    const att = this.attendance(userId).filter((a) => a.date.startsWith(ym));
    const list = this.entries(userId).filter((e) => e.date.startsWith(ym));
    const tests = list.filter((e) => e.kind === 'test' && e.max_score > 0);
    const hw = list.filter((e) => e.kind === 'homework');
    return {
      ym,
      held: att.filter((a) => a.status === 'held').length,
      missed: att.filter((a) => a.status === 'missed').length,
      topics: list.filter((e) => e.kind === 'topic').length,
      tests: tests.length,
      testAvg: tests.length ? Math.round((tests.reduce((s, e) => s + e.score / e.max_score, 0) / tests.length) * 100) : null,
      homework: hw.length,
      homeworkDone: hw.filter((e) => e.status !== 'assigned').length,
      report: list.find((e) => e.kind === 'report') || null,
    };
  },
  // Місяці, за які є хоч якісь дані (новіші — першими).
  months(userId) {
    const set = new Set([...this.attendance(userId).map((a) => a.date.slice(0, 7)), ...this.entries(userId).map((e) => e.date.slice(0, 7))]);
    return [...set].filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().reverse();
  },
  parents(studentId) {
    return db.prepare('SELECT u.id, u.name, u.email FROM progress_parents p JOIN users u ON u.id = p.parent_id WHERE p.student_id = ?').all(studentId);
  },
  children(parentId) {
    return db.prepare('SELECT u.id, u.name FROM progress_parents p JOIN users u ON u.id = p.student_id WHERE p.parent_id = ?').all(parentId);
  },
  invite(studentId) {
    const token = crypto.randomBytes(20).toString('hex');
    db.prepare('INSERT INTO progress_invites (token, student_id) VALUES (?, ?)').run(token, studentId);
    return token;
  },
  // Запрошення діє 14 днів і лише один раз.
  inviteByToken(token) {
    if (!/^[a-f0-9]{40}$/.test(String(token))) return null;
    return db.prepare("SELECT * FROM progress_invites WHERE token = ? AND used_by IS NULL AND created_at >= datetime('now', '-14 days')").get(token) || null;
  },
  acceptInvite(token, parentId) {
    const inv = this.inviteByToken(token);
    if (!inv || inv.student_id === parentId) return null;
    db.prepare('UPDATE progress_invites SET used_by = ? WHERE token = ?').run(parentId, token);
    db.prepare('INSERT OR IGNORE INTO progress_parents (student_id, parent_id) VALUES (?, ?)').run(inv.student_id, parentId);
    return inv.student_id;
  },
  removeParent(studentId, parentId) {
    db.prepare('DELETE FROM progress_parents WHERE student_id = ? AND parent_id = ?').run(studentId, parentId);
  },
  // Хто що може: view — бачити, edit — вносити дані (викладач учня й адміністратор), share — запрошувати батьків (сам учень).
  access(user, student) {
    if (!user || !student || student.is_teacher || student.is_admin) return null;
    if (user.is_admin) return { view: true, edit: true, share: false, role: 'admin' };
    if (user.is_teacher && student.teacher_id === user.id) return { view: true, edit: true, share: false, role: 'teacher' };
    if (user.id === student.id) return { view: true, edit: false, share: true, role: 'student' };
    if (db.prepare('SELECT 1 FROM progress_parents WHERE student_id = ? AND parent_id = ?').get(student.id, user.id)) return { view: true, edit: false, share: false, role: 'parent' };
    return null;
  },
};

module.exports = progress;
