// Налаштування сайту.
// Більшість значень редагується в адмін-панелі (/admin/settings) і зберігається в базі.
// Якщо в адмінці поле порожнє, береться змінна оточення (Railway → Variables), а потім — значення за замовчуванням.

const db = require('./db');

// Поля, які можна змінити в адмін-панелі: ключ → [змінна оточення, значення за замовчуванням].
const EDITABLE = {
  phone: ['SCHOOL_PHONE', ''],
  email: ['SCHOOL_EMAIL', 'inkwellschool2@gmail.com'],
  telegram: ['SCHOOL_TELEGRAM', '@Inkwell_sch'],
  instagram: ['SCHOOL_INSTAGRAM', ''],
  lessonPrice: ['LESSON_PRICE', '350'],
  packageLessons: ['SUBSCRIPTION_LESSONS', '8'],
  packagePrice: ['SUBSCRIPTION_PRICE', '2550'],
  pack4Price: ['PACK4_PRICE', '1300'],
  pack12Price: ['PACK12_PRICE', '3900'],
  pack16Price: ['PACK16_PRICE', '5100'],
  // Парні й групові заняття — ціна за одне заняття з кожного учасника.
  pairPrice: ['PAIR_PRICE', '270'],
  groupPrice: ['GROUP_PRICE', '200'],
  paymentUrl: ['PAYMENT_URL', ''],
  paymentDetails: ['PAYMENT_DETAILS', ''],
  legalSeller: ['LEGAL_SELLER', ''],
  legalTaxId: ['LEGAL_TAX_ID', ''],
  legalAddress: ['LEGAL_ADDRESS', ''],
  siteUrl: ['SITE_URL', ''],
  metaPixelId: ['META_PIXEL_ID', ''],
  gaId: ['GA_MEASUREMENT_ID', ''],
  // Meta Conversions API: токен зберігається лише на сервері (у сторінки не потрапляє).
  metaCapiToken: ['META_CAPI_TOKEN', ''],
  metaTestCode: ['META_TEST_EVENT_CODE', ''],
  // Скільки витрачено на рекламу — вноситься в аналітиці помісячно, тут не потрібно.
  googleTagId: ['GOOGLE_TAG_ID', 'GTM-5LL24D4F'], // тег Google Ads / Google tag
  // Конверсії Google Ads: значення send_to з тегу події, напр. AW-123456789/AbCdEfGh.
  adsPurchase: ['ADS_PURCHASE', 'AW-18601497022/Rrn1CNS5tsIdEL6j8aVF'],
  adsLead: ['ADS_LEAD', 'AW-18601497022/rfIACP_kz8MdEL6j8aVF'],
  adventPrice: ['ADVENT_PRICE', '99'],
  tgBotToken: ['TELEGRAM_BOT_TOKEN', ''],
  tgChatId: ['TELEGRAM_CHAT_ID', ''],
  smsToken: ['SMS_TOKEN', ''],
  smsSender: ['SMS_SENDER', ''],
};

const production = db.onRailway || process.env.NODE_ENV === 'production';

// Налаштування читаються з бази при кожному зверненні, тож зміни в адмінці діють одразу.
function value(key) {
  const stored = db.settings.all()[key];
  if (stored !== undefined && stored !== '') return stored;
  const [env, fallback] = EDITABLE[key];
  return process.env[env] || fallback;
}

const number = (key, min, max) => {
  const n = Math.round(Number(value(key)));
  return Number.isFinite(n) && n >= min && n <= max ? n : Number(EDITABLE[key][1]);
};

const config = {
  EDITABLE,
  production,
  port: Number(process.env.PORT) || 3000,
  schoolName: process.env.SCHOOL_NAME || 'Inkwell Academy',
  tagline: process.env.SCHOOL_TAGLINE || 'School of English',
  currency: '₴',
  lessonDuration: Number(process.env.LESSON_DURATION) || 55,
  trialMinutes: 30, // безкоштовний пробний урок

  // На Railway сайт завжди працює через HTTPS, тож cookie передаються лише захищеним каналом.
  secureCookies: production || process.env.SECURE_COOKIES === 'true',

  // Демо-оплата (кнопка, що одразу зараховує заняття) — тільки для перевірки на своєму комп'ютері.
  // На робочому сервері вона вимкнена, щоб ніхто не отримав заняття без оплати.
  demoPayments: process.env.DEMO_PAYMENTS ? process.env.DEMO_PAYMENTS === 'true' : !production,

  get: value,

  get phone() { return value('phone'); },
  get email() { return value('email'); },
  get telegram() { return value('telegram'); },
  get instagram() { return value('instagram'); },
  get paymentUrl() { return value('paymentUrl'); },
  get paymentDetails() { return value('paymentDetails'); },
  get metaPixelId() { return value('metaPixelId'); },
  get gaId() { return value('gaId'); },
  get googleTagId() { return value('googleTagId'); },
  get adsPurchase() { return value('adsPurchase'); },
  get adsLead() { return value('adsLead'); },
  get adventPrice() { return value('adventPrice') || '99'; },
  get siteUrl() { return value('siteUrl').replace(/\/+$/, ''); },

  get lessonPrice() { return number('lessonPrice', 1, 100000); },

  // Разове заняття й абонементи на місяць (4, 8, 12, 16 занять). Абонемент на 8 має id «monthly» — як і раніше.
  get products() {
    const price = this.lessonPrice;
    const pack = (id, lessons, total, perWeek) => {
      const fullPrice = lessons * price;
      return {
        id, lessons, perWeek, fullPrice,
        price: total,
        each: Math.round((total / lessons) * 100) / 100, // ціна одного заняття в абонементі (для повернення коштів)
        save: Math.max(fullPrice - total, 0),
      };
    };
    const lessons8 = number('packageLessons', 2, 50);
    return {
      single: { id: 'single', lessons: 1, price },
      pack4: pack('pack4', 4, number('pack4Price', 1, 1000000), 1),
      monthly: pack('monthly', lessons8, number('packagePrice', 1, 1000000), Math.max(Math.round(lessons8 / 4), 1)),
      pack12: pack('pack12', 12, number('pack12Price', 1, 1000000), 3),
      pack16: pack('pack16', 16, number('pack16Price', 1, 1000000), 4),
    };
  },

  // Абонементи в порядку показу.
  get packages() {
    const p = this.products;
    return [p.pack4, p.monthly, p.pack12, p.pack16];
  },

  // Формати занять: індивідуально, у парі, у групі. Ціна парних і групових — з кожного учасника.
  FORMATS: ['individual', 'pair', 'group'],
  groupMax: 6,
  // Скільки майбутніх записів учень може тримати одночасно без оплати (перший — безкоштовний пробний).
  bookingMax: 4,
  get pairPrice() { return number('pairPrice', 1, 100000); },
  get groupPrice() { return number('groupPrice', 1, 100000); },
  formatPrice(format) {
    return format === 'pair' ? this.pairPrice : format === 'group' ? this.groupPrice : this.lessonPrice;
  },
  // Товари з форматом: індивідуальні мають старі id (single, pack4, monthly…), парні — pair_…, групові — group_….
  // Знижка абонементів парних і групових така сама, як в індивідуальних (округлено до 10 ₴).
  get allProducts() {
    const base = this.products;
    const result = {};
    for (const format of this.FORMATS) {
      const each = this.formatPrice(format);
      for (const p of Object.values(base)) {
        const id = format === 'individual' ? p.id : `${format}_${p.id}`;
        if (format === 'individual') { result[id] = { ...p, format, base: p.id }; continue; }
        const fullPrice = p.lessons * each;
        const price = p.lessons === 1 ? each : Math.max(Math.round((fullPrice * (p.price / p.fullPrice)) / 10) * 10, 1);
        result[id] = {
          id, base: p.id, format, lessons: p.lessons, perWeek: p.perWeek, fullPrice, price,
          each: Math.round((price / p.lessons) * 100) / 100, save: Math.max(fullPrice - price, 0),
        };
      }
    }
    return result;
  },
  product(id) {
    const all = this.allProducts;
    if (Object.hasOwn(all, id)) return all[id];
    return this.subjectProduct(id);
  },
  // Товари інших предметів (напр. math_single, math_pack): ціни — з «Предмети й ціни» в адмінці.
  // Ціни англійської тут не беруться й не змінюються.
  subjectProduct(id, { evenHidden = false } = {}) {
    const m = /^([a-z][a-z0-9-]{1,19})_(single|pack)$/.exec(String(id || ''));
    if (!m || m[1] === 'english' || this.FORMATS.includes(m[1])) return null;
    const s = require('./db').subjects.get(m[1]);
    if (!s || (!s.active && !evenHidden)) return null;
    const single = Number(s.price_single) || 0;
    if (m[2] === 'single') return single ? { id, base: 'single', format: 'individual', subject: s.slug, lessons: 1, price: single, fullPrice: single, each: single, save: 0 } : null;
    const lessons = Number(s.pack_lessons) || 0;
    const price = Number(s.pack_price) || 0;
    if (!lessons || !price) return null;
    const fullPrice = lessons * single;
    return { id, base: 'pack', format: 'individual', subject: s.slug, lessons, price, fullPrice, each: Math.round((price / lessons) * 100) / 100, save: Math.max(fullPrice - price, 0), perWeek: Math.max(Math.round(lessons / 4), 1) };
  },
  packagesOf(format) {
    const all = this.allProducts;
    const prefix = format === 'individual' ? '' : `${format}_`;
    return ['pack4', 'monthly', 'pack12', 'pack16'].map((id) => all[prefix + id]);
  },
  singleOf(format) {
    return this.allProducts[format === 'individual' ? 'single' : `${format}_single`];
  },

  // Реквізити для оферти й політики конфіденційності.
  get legal() {
    return {
      seller: value('legalSeller'),
      taxId: value('legalTaxId'),
      address: value('legalAddress'),
      site: value('siteUrl'),
      updated: process.env.LEGAL_UPDATED || '04.11.2026',
    };
  },

  // SMS-підтвердження номера: працює, коли задано і токен, і ім'я відправника.
  get sms() {
    const token = value('smsToken');
    const sender = value('smsSender');
    return { token, sender, enabled: Boolean(token && sender) };
  },

  get telegramBot() {
    return { token: value('tgBotToken'), chatId: value('tgChatId') };
  },
};

module.exports = config;
