// Маркетингова аналітика для адмінки: заявки, пробні, покупки, виручка, оплата викладачам, рекламні витрати, CAC.
// Усе рахується з реальних даних бази; там, де даних немає, показуємо «—», а не вигадані числа.

const { db } = require('./db');

db.exec(`
  CREATE TABLE IF NOT EXISTS ad_spend (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    date       TEXT NOT NULL,
    channel    TEXT NOT NULL,
    campaign   TEXT,
    amount     INTEGER NOT NULL,
    note       TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const spend = {
  list(from, to) {
    return db.prepare('SELECT * FROM ad_spend WHERE date BETWEEN ? AND ? ORDER BY date DESC, id DESC').all(from, to);
  },
  add({ date, channel, campaign, amount, note }) {
    db.prepare('INSERT INTO ad_spend (date, channel, campaign, amount, note) VALUES (?, ?, ?, ?, ?)').run(date, channel, campaign || null, amount, note || null);
  },
  remove(id) {
    db.prepare('DELETE FROM ad_spend WHERE id = ?').run(id);
  },
};

const sourceOf = (r) => (r.utm_source || r.source || 'прямий').toLowerCase();

// filter: { from, to, subject, teacher } — дати YYYY-MM-DD включно.
function report({ from, to, subject = '', teacher = 0 }) {
  const inRange = (d) => d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
  const subj = (row) => !subject || (row.subject || 'english') === subject;

  const leads = db.prepare('SELECT * FROM requests').all()
    .filter((r) => inRange(r.created_at) && subj(r) && (!teacher || r.teacher_id === teacher));

  const trialsAll = db.prepare("SELECT * FROM bookings WHERE kind = 'trial'").all().filter((b) => subj(b) && (!teacher || b.teacher_id === teacher));
  const trialsBooked = trialsAll.filter((b) => inRange(b.created_at));
  const cancelled = trialsBooked.filter((b) => b.status === 'cancelled').length;
  const noShow = trialsAll.filter((b) => b.status === 'missed' && inRange(b.date)).length;

  const attendance = db.prepare('SELECT * FROM attendance').all()
    .map((a) => ({ ...a, day: a.lesson_date || a.held_at.slice(0, 10) }))
    .filter((a) => inRange(a.day) && subj(a) && (!teacher || a.teacher_id === teacher));
  const trialsHeld = attendance.filter((a) => a.kind === 'trial');

  // Оплати: виручка в періоді (за датою підтвердження); фільтр викладача — за закріпленим за учнем викладачем.
  const users = new Map(db.prepare('SELECT id, teacher_id, source, utm FROM users').all().map((u) => [u.id, u]));
  const paidAll = db.prepare("SELECT * FROM orders WHERE status = 'paid'").all()
    .filter((o) => subj(o) && (!teacher || (users.get(o.user_id) || {}).teacher_id === teacher));
  const paid = paidAll.filter((o) => inRange(o.paid_at || o.created_at));
  const revenue = paid.reduce((s, o) => s + o.amount, 0);
  // Нові покупці: перша оплата учня припадає на період.
  const firstPaid = new Map();
  for (const o of paidAll) {
    const d = (o.paid_at || o.created_at).slice(0, 10);
    if (!firstPaid.has(o.user_id) || d < firstPaid.get(o.user_id)) firstPaid.set(o.user_id, d);
  }
  const buyers = [...firstPaid].filter(([, d]) => d >= from && d <= to).map(([id]) => id);

  // Конверсія пробний → оплата: з учнів, у кого пробний проведено в періоді, скільки мають оплату.
  const trialStudents = [...new Set(trialsHeld.map((a) => a.user_id))];
  const converted = trialStudents.filter((id) => firstPaid.has(id)).length;

  // Оплата викладачам: ставки з «Предмети й ціни» (за заняття / за пробний). Не задано — не рахуємо.
  const rates = new Map(db.prepare('SELECT slug, teacher_pay, teacher_pay_trial FROM subjects').all().map((s) => [s.slug, s]));
  let teacherPay = 0;
  let payMissing = false;
  for (const a of attendance) {
    const r = rates.get(a.subject || 'english') || {};
    const rate = a.kind === 'trial' ? r.teacher_pay_trial : r.teacher_pay;
    if (rate === null || rate === undefined) { if (a.kind !== 'trial') payMissing = true; } else teacherPay += rate;
  }

  // Попередження, якщо для предметів у звіті не задано ставку викладача.
  for (const slug of subject ? [subject] : db.prepare('SELECT slug FROM subjects WHERE active = 1').all().map((x) => x.slug)) {
    const r = rates.get(slug);
    if (!r || r.teacher_pay === null || r.teacher_pay === undefined) payMissing = true;
  }
  const spendRows = spend.list(from, to);
  const adSpend = spendRows.reduce((s, x) => s + x.amount, 0);

  // Розріз за джерелами.
  const bySource = new Map();
  const row = (k) => { if (!bySource.has(k)) bySource.set(k, { source: k, leads: 0, trials: 0, buyers: 0, revenue: 0, spend: 0 }); return bySource.get(k); };
  for (const r of leads) { const x = row(sourceOf(r)); x.leads += 1; if (r.booking_id) x.trials += 1; }
  const userSource = (id) => {
    const lead = db.prepare('SELECT utm_source, source FROM requests WHERE user_id = ? ORDER BY id LIMIT 1').get(id);
    if (lead) return sourceOf(lead);
    const u = users.get(id) || {};
    try { const utm = JSON.parse(u.utm || '{}'); if (utm.source) return String(utm.source).toLowerCase(); } catch { /* немає utm */ }
    return (u.source || 'прямий').toLowerCase();
  };
  for (const id of buyers) row(userSource(id)).buyers += 1;
  for (const o of paid) row(userSource(o.user_id)).revenue += o.amount;
  for (const s of spendRows) row(s.channel.toLowerCase()).spend += s.amount;

  // Динаміка по днях.
  const days = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`) && days.length < 400; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const series = days.map((day) => ({
    day,
    leads: leads.filter((r) => r.created_at.slice(0, 10) === day).length,
    revenue: paid.filter((o) => (o.paid_at || o.created_at).slice(0, 10) === day).reduce((s, o) => s + o.amount, 0),
  }));

  return {
    leads: leads.length,
    trialsBooked: trialsBooked.length,
    trialsHeld: trialsHeld.length,
    cancelled, noShow,
    buyers: buyers.length,
    payments: paid.length,
    conversion: trialStudents.length ? Math.round((converted / trialStudents.length) * 100) : null,
    converted, trialStudents: trialStudents.length,
    revenue, teacherPay, payMissing,
    adSpend,
    cac: buyers.length && adSpend ? Math.round(adSpend / buyers.length) : null,
    balance: revenue - teacherPay - adSpend,
    bySource: [...bySource.values()].sort((a, b) => b.leads - a.leads || b.revenue - a.revenue),
    series, spendRows,
  };
}

module.exports = { report, spend };
