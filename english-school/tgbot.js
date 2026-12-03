// Бот школи в Telegram читає повідомлення (long polling):
//  • підтвердження номера: учень відкриває t.me/<бот>?start=v_<код> і натискає «Поділитися номером» —
//    Telegram сам передає справжній номер, сайт позначає його підтвердженим;
//  • підключення сповіщень в адмінці: запам'ятовуємо чат, у якому адміністратор написав боту /start.

const config = require('./config');
const db = require('./db');
const sms = require('./sms');

const API = process.env.TELEGRAM_API_URL || 'https://api.telegram.org';

const state = { token: null, offset: 0, username: null, lastChat: null, lastChatAt: 0, started: false };
// Сервер задає, що робити з підтвердженим номером: (userId, digits) → 'ok' | 'taken' | 'gone'.
const hooks = { onPhone: () => 'gone', onLink: () => false };

async function call(method, body, timeoutMs = 8000) {
  const res = await fetch(`${API}/bot${state.token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || `Telegram ${res.status}`);
  return data.result;
}

const reply = (chatId, text, extra = {}) => call('sendMessage', { chat_id: chatId, text, ...extra }).catch((err) => console.error('Telegram:', err.message));
const removeKeyboard = { reply_markup: { remove_keyboard: true } };

async function handle(update) {
  const msg = update.message;
  if (!msg || !msg.chat) return;
  const chatId = String(msg.chat.id);
  const text = String(msg.text || '');

  // 1) Учень прийшов із сайту за посиланням підтвердження.
  const start = text.match(/^\/start\s+v_([a-f0-9]{16,64})$/);
  if (start) {
    const link = db.tgVerify.byToken(start[1]);
    if (!link) return reply(chatId, 'Посилання застаріло. Відкрийте сторінку підтвердження на сайті ще раз і натисніть кнопку Telegram.');
    db.tgVerify.setChat(link.user_id, chatId);
    return reply(chatId, `Вітаємо в ${config.schoolName}! 👋\nЩоб підтвердити номер телефону, натисніть кнопку «📱 Поділитися номером» нижче.`, {
      reply_markup: { keyboard: [[{ text: '📱 Поділитися номером', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
    });
  }

  // 1б) Учень підключає Telegram для повідомлень (реквізити на оплату) — посилання t.me/<бот>?start=c_<код>.
  const linkStart = text.match(/^\/start\s+c_([a-f0-9]{16,64})$/);
  if (linkStart) {
    const link = db.tgVerify.byToken(linkStart[1]);
    if (!link || !hooks.onLink(link.user_id, chatId)) return reply(chatId, 'Посилання застаріло. Відкрийте кабінет на сайті й натисніть «Підключити Telegram» ще раз.');
    return reply(chatId, `✅ Готово! Тепер сюди приходитимуть повідомлення від ${config.schoolName}: реквізити для оплати й деталі занять.`);
  }

  // 2) Учень поділився номером.
  if (msg.contact) {
    if (!msg.from || String(msg.contact.user_id) !== String(msg.from.id)) {
      return reply(chatId, 'Надішліть, будь ласка, саме свій номер — кнопкою «📱 Поділитися номером».');
    }
    const link = db.tgVerify.byChat(chatId);
    if (!link) return reply(chatId, 'Спершу відкрийте сторінку підтвердження на сайті й натисніть кнопку Telegram.', removeKeyboard);
    const digits = sms.normalize(msg.contact.phone_number);
    if (!digits) return reply(chatId, 'Не вдалося прочитати номер. Спробуйте ще раз.', removeKeyboard);
    const result = hooks.onPhone(link.user_id, digits);
    if (result === 'ok') return reply(chatId, `✅ Номер +${digits} підтверджено! Поверніться на сайт — кабінет уже відкрито.`, removeKeyboard);
    if (result === 'taken') return reply(chatId, `Номер +${digits} уже підтверджено в іншому акаунті ${config.schoolName}. Увійдіть у той акаунт на сайті.`, removeKeyboard);
    return reply(chatId, 'Акаунт не знайдено. Зареєструйтеся на сайті ще раз.', removeKeyboard);
  }

  // 3) Будь-яке інше повідомлення: запам'ятовуємо чат (для підключення сповіщень адміністратора).
  state.lastChat = chatId;
  state.lastChatAt = Date.now();
  if (text.startsWith('/start') && chatId !== config.telegramBot.chatId) {
    reply(chatId, `Це бот ${config.schoolName}. Тут підтверджують номер після реєстрації на сайті ${config.siteUrl || 'inkwell.academy'}.`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loop() {
  for (;;) {
    const { token } = config.telegramBot;
    if (!token) { state.token = null; await sleep(500); continue; }
    if (token !== state.token) {
      Object.assign(state, { token, offset: 0, username: null, lastChat: null });
      try {
        state.username = (await call('getMe')).username;
        db.settings.save({ tgBotUsername: state.username });
      } catch (err) {
        console.error('Telegram getMe:', err.message);
        state.token = null;
        await sleep(10000);
        continue;
      }
    }
    try {
      const updates = await call('getUpdates', { offset: state.offset, timeout: 25, allowed_updates: ['message'] }, 35000);
      for (const u of updates) {
        state.offset = u.update_id + 1;
        await handle(u).catch((err) => console.error('Telegram update:', err.message));
      }
    } catch (err) {
      // Наприклад, під час перезапуску сервера інший процес ще читає оновлення (Conflict) — пробуємо знову.
      await sleep(3000);
    }
  }
}

function start() {
  if (state.started) return;
  state.started = true;
  loop();
}

// Ім'я бота для посилання t.me/<бот> (відоме після першого звернення до Telegram).
const username = () => (config.telegramBot.token ? state.username || db.settings.all().tgBotUsername || null : null);

// Чат адміністратора для сповіщень: той, у якому найсвіжіше написали боту (чекаємо до 6 с).
async function waitForChat(ms = 6000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (state.lastChat && state.token === config.telegramBot.token && Date.now() - state.lastChatAt < 30 * 60 * 1000) return { chatId: state.lastChat, bot: state.username };
    await sleep(200);
  }
  return { chatId: null, bot: state.username };
}

module.exports = { start, hooks, username, waitForChat };
