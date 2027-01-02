// Вільний час викладача для запису учнів. Увесь час — київський.

const db = require('./db');

const TZ = 'Europe/Kyiv';
const DAYS_AHEAD = 14; // скільки днів уперед показувати учням
const LEAD_HOURS = 2; // найближчий час, на який ще можна записатися
const CANCEL_HOURS = 24; // учень може скасувати запис не пізніше ніж за стільки годин (як в оферті)

// Години, які викладач може позначити у своєму графіку (заняття 55 хв, тож щогодини).
const HOURS = Array.from({ length: 16 }, (_, i) => `${String(7 + i).padStart(2, '0')}:00`);

// Київські дата й час через offsetMs від зараз: { date: 'YYYY-MM-DD', stamp: 'YYYY-MM-DD HH:MM' }.
function kyiv(offsetMs = 0) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(Date.now() + offsetMs)).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, stamp: `${date} ${parts.hour}:${parts.minute}` };
}

const HOUR = 60 * 60 * 1000;

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 1 — понеділок … 7 — неділя.
function weekday(date) {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

// Час ділимо на клітинки по 30 хв. Пробний урок займає одну клітинку, звичайне заняття (55 хв) — дві.
// Тож після пробного о 15:00 звільняється 15:30 — туди можна записати заняття чи ще один пробний.
const CELL = 30;
const toMin = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const minutesOf = (kind) => (kind === 'trial' ? 30 : 60);

// Графік викладача на найближчі DAYS_AHEAD днів зі статусом кожного часу початку:
// [{ date, times: [{ time: '10:00', status: 'free' | 'short' | 'taken' | 'mine' }] }]
// 'free' — вміщується звичайне заняття; 'short' — лише 30 хв (тільки для пробного); 'mine' — запис самого глядача.
// Початок о :30 з'являється, коли попередні півгодини зайняті (наприклад, пробним уроком).
function grid(teacherId, viewerId) {
  const availability = db.schedule.get(teacherId);
  const today = kyiv().date;
  const last = addDays(today, DAYS_AHEAD - 1);
  const earliest = kyiv(LEAD_HOURS * HOUR).stamp;
  const current = kyiv().stamp;
  const byDate = new Map();
  for (const b of db.bookings.busy(teacherId, today, last)) {
    if (!byDate.has(b.date)) byDate.set(b.date, new Map());
    const cells = byDate.get(b.date);
    for (let m = toMin(b.time); m < toMin(b.time) + minutesOf(b.kind); m += CELL) cells.set(m, { student: b.student_id, start: m === toMin(b.time), trial: b.kind === 'trial' });
  }
  const days = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    const open = new Set();
    for (const time of availability[weekday(date)] || []) { open.add(toMin(time)); open.add(toMin(time) + CELL); }
    const busy = byDate.get(date) || new Map();
    // Показуємо: початок кожного запису (як «зайнято») і вільні початки — щогодини або одразу після запису.
    const starts = [...open].sort((x, y) => x - y)
      .filter((m) => (busy.has(m) ? busy.get(m).start : m % 60 === 0 || busy.has(m - CELL)));
    const times = starts
      .map((m) => {
        const time = toTime(m);
        if (busy.has(m)) return { time, status: viewerId && busy.get(m).student === viewerId ? 'mine' : 'taken', short: busy.get(m).trial };
        return { time, status: open.has(m + CELL) && !busy.has(m + CELL) ? 'free' : 'short' };
      })
      .filter((slot) => `${date} ${slot.time}` >= current)
      // Зайнятий час показуємо, поки він не минув; вільний — лише той, на який ще можна встигнути записатися.
      .filter((slot) => ['taken', 'mine'].includes(slot.status) || `${date} ${slot.time}` >= earliest);
    if (times.length) days.push({ date, times });
  }
  return days;
}

// Лише вільні часи початку для заняття такої тривалості: [{ date, times: ['10:00', ...] }].
function free(teacherId, minutes = 60) {
  const ok = minutes <= CELL ? ['free', 'short'] : ['free'];
  return grid(teacherId)
    .map((d) => ({ date: d.date, times: d.times.filter((s) => ok.includes(s.status)).map((s) => s.time) }))
    .filter((d) => d.times.length);
}

const isFree = (teacherId, date, time, minutes = 60) => free(teacherId, minutes).some((d) => d.date === date && d.times.includes(time));
const isStart = (time) => /^([01]\d|2[0-3]):(00|30)$/.test(String(time || ''));

// Чи може учень сам скасувати запис (не пізніше ніж за CANCEL_HOURS до початку).
const canCancel = (booking) => `${booking.date} ${booking.time}` >= kyiv(CANCEL_HOURS * HOUR).stamp;

const now = () => kyiv().stamp;

module.exports = { HOURS, DAYS_AHEAD, CANCEL_HOURS, grid, free, isFree, isStart, minutesOf, canCancel, now, weekday };
