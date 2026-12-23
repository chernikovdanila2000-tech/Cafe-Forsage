// Серверні події для реклами: Meta Conversions API.
// Надсилаємо лише після згоди відвідувача на маркетингові cookie і лише мінімум даних:
// хешований (SHA-256) телефон, ідентифікатори браузера Meta (_fbp/_fbc), IP та User-Agent для зіставлення.
// Ім'я, вік, пошта, мета навчання рекламним платформам не передаються.

const crypto = require('node:crypto');
const config = require('./config');

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const digits = (v) => String(v || '').replace(/\D/g, '');

function cookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) { try { return decodeURIComponent(rest.join('=')); } catch { return null; } }
  }
  return null;
}

// Згода на маркетингові cookie (банер згоди): 'all' — дозволено, 'necessary' — лише необхідні.
const marketingAllowed = (req) => cookie(req, 'consent') === 'all';

// Останній запит до Meta — для перевірки в тестах і адмінці.
const state = { last: null, sent: 0, errors: 0 };

function send(req, eventName, { eventId, phone, value } = {}) {
  const pixel = config.metaPixelId;
  const token = config.get('metaCapiToken');
  if (!/^\d{6,20}$/.test(pixel) || !token || !marketingAllowed(req)) return false;
  const userData = {
    client_ip_address: req.ip,
    client_user_agent: String(req.get('user-agent') || '').slice(0, 400),
  };
  if (phone && digits(phone).length >= 9) userData.ph = [sha(digits(phone))];
  const fbp = cookie(req, '_fbp');
  const fbc = cookie(req, '_fbc');
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;
  const event = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: 'website',
    event_source_url: `${config.siteUrl || `${req.protocol}://${req.get('host')}`}${req.originalUrl.split('?')[0]}`,
    user_data: userData,
    ...(value ? { custom_data: { value, currency: 'UAH' } } : {}),
  };
  const body = { data: [event] };
  const test = config.get('metaTestCode');
  if (test) body.test_event_code = test;
  const base = process.env.META_CAPI_URL || 'https://graph.facebook.com/v21.0';
  state.last = { eventName, eventId, hasPhone: Boolean(userData.ph) };
  fetch(`${base}/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  }).then((r) => { if (r.ok) state.sent += 1; else state.errors += 1; }).catch(() => { state.errors += 1; });
  return true;
}

// Аналітика ніколи не ламає запис чи оплату.
const safe = (fn) => (...args) => { try { return fn(...args); } catch (err) { console.error('CAPI:', err.message); return false; } };

module.exports = {
  state,
  marketingAllowed,
  lead: safe((req, { leadId, phone }) => send(req, 'Lead', { eventId: `lead-${leadId}`, phone })),
  purchase: safe((req, { orderId, phone, value }) => send(req, 'Purchase', { eventId: `order-${orderId}`, phone, value })),
};
