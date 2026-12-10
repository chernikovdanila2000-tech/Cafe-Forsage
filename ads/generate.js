const { chromium } = require('playwright');
const out = '/home/user/Cafe-Forsage/ads';
const fonts = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Manrope:wght@500;600;700;800&display=swap">';
const laptopFor = (b1, b2) => `
<svg viewBox="-90 -150 780 600" xmlns="http://www.w3.org/2000/svg" class="art">
  <defs>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <linearGradient id="scr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1840"/><stop offset="1" stop-color="#1c0f29"/></linearGradient>
  </defs>
  <rect x="0" y="0" width="600" height="370" rx="26" fill="url(#scr)" stroke="#efe6ff" stroke-width="5" filter="url(#glow)"/>
  <rect x="28" y="28" width="266" height="314" rx="14" fill="#8e6cc4" fill-opacity=".28" stroke="#cdb6f2" stroke-opacity=".6" stroke-width="2"/>
  <circle cx="161" cy="150" r="50" fill="#cdb6f2"/><path d="M78 320c10-62 48-92 83-92s73 30 83 92z" fill="#cdb6f2"/>
  <rect x="306" y="28" width="266" height="314" rx="14" fill="#f0c9b8" fill-opacity=".18" stroke="#f0c9b8" stroke-opacity=".55" stroke-width="2"/>
  <circle cx="439" cy="150" r="47" fill="#f0c9b8"/><path d="M359 320c10-58 46-87 80-87s70 29 80 87z" fill="#f0c9b8"/>
  <path d="M-70 370h740l-46 40H-24z" fill="#efe6ff" opacity=".9" filter="url(#glow)"/>
  <g filter="url(#glow)">
    <rect x="-80" y="-140" width="400" height="92" rx="46" fill="#1e1029" fill-opacity=".7" stroke="#efe6ff" stroke-width="3"/>
    <path d="M120 -50l30 40 6-42" fill="#1e1029" fill-opacity=".7" stroke="#efe6ff" stroke-width="3" stroke-linejoin="round"/>
    <text x="120" y="-80" text-anchor="middle" font-family="Cormorant Garamond" font-style="italic" font-weight="600" font-size="44" fill="#fff">${b1}</text>
    <rect x="360" y="-110" width="320" height="92" rx="46" fill="#b99bee"/>
    <path d="M470 -22l-24 36 62-36z" fill="#b99bee"/>
    <text x="520" y="-50" text-anchor="middle" font-family="Cormorant Garamond" font-style="italic" font-weight="600" font-size="44" fill="#24123a">${b2}</text>
  </g>
</svg>`;
const page = (w, h, layout) => `<!doctype html><meta charset=utf-8>${fonts}<style>
*{margin:0;box-sizing:border-box}
body{width:${w}px;height:${h}px;overflow:hidden;font-family:Manrope,sans-serif;color:#fff;
 background:radial-gradient(ellipse at 60% 40%,#6a4597 0%,#3d2358 45%,#170b20 100%);position:relative}
.silk{position:absolute;border-radius:50%;filter:blur(50px);background:linear-gradient(90deg,transparent,rgba(217,198,255,.28),transparent)}
.ring{position:absolute;border:2px solid rgba(217,198,255,.28);border-radius:50%}
.brand{font-size:22px;font-weight:700;letter-spacing:.32em;text-transform:uppercase;color:#cdb6f2}
h1{font-family:'Cormorant Garamond',serif;font-weight:700;line-height:1.02;color:#fff}
h1 em{font-style:italic;color:#d9c6ff}
.pill{display:inline-flex;align-items:center;gap:12px;background:#f3ecff;color:#2a1540;font-weight:800;border-radius:999px;box-shadow:0 0 40px rgba(217,198,255,.45)}
.sub{color:#d9cbea;font-weight:600}
.art{display:block}
${layout.css}
</style>
<div class="silk" style="width:${w*1.2}px;height:${h*.35}px;left:${-w*.1}px;top:${h*.62}px"></div>
<div class="silk" style="width:${w}px;height:${h*.25}px;left:${-w*.2}px;top:${h*.05}px;opacity:.7"></div>
${layout.html}`;
const V = [
  { id: 'a', h: 'Англійська онлайн —', em: 'один на один', pill: '🎁 Пробний урок 30 хв — безкоштовно', sub: 'Для дорослих і дітей · будь-яка мета', b1: 'I can finally speak!', b2: 'Great job! 👏' },
  { id: 'kids', h: 'Англійська для дітей —', em: 'онлайн, 1:1', pill: '🎁 Пробний урок 30 хв — безкоштовно', sub: 'Граємо, говоримо, вчимося з радістю', b1: 'I like cats! 🐱', b2: 'Super! ⭐' },
  { id: 'talk', h: 'Розмовна англійська —', em: 'з першого уроку', pill: 'Заняття 55 хв — 350 грн', sub: 'Онлайн 1:1 · ви обираєте викладача й час', b1: 'How was your day?', b2: 'It was great!' },
  { id: 'nmt', h: 'Підготовка до НМТ —', em: 'з англійської', pill: '🎁 Пробний урок безкоштовно', sub: 'Граматика, лексика, читання · 1:1 онлайн', b1: 'Past Simple? Easy!', b2: 'Exactly! ✅' },
];
const wide = (v) => ({
  css: `.wrap{position:absolute;inset:0;display:grid;grid-template-columns:580px 1fr;align-items:center;padding:0 30px 0 64px}
  .text{display:flex;flex-direction:column;gap:22px}
  h1{font-size:64px} .pill{font-size:26px;padding:16px 26px;align-self:flex-start} .sub{font-size:22px}
  .art{width:540px;height:auto;margin-left:-20px}
  .ring{width:520px;height:520px;right:70px;top:54px}`,
  html: `<div class="ring"></div><div class="wrap"><div class="text">
    <p class="brand">inkwell · english school</p>
    <h1>${v.h.replace(' —', '').replace(' ', '<br>')} —<br><em>${v.em}</em></h1>
    <p class="pill">${v.pill}</p>
    <p class="sub">${v.sub}</p>
  </div>${laptopFor(v.b1, v.b2)}</div>`,
});
const tall = (v, w, h) => ({
  css: `.wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${h > w ? 40 : 10}px;text-align:center;padding:0 60px}
  .text{display:flex;flex-direction:column;align-items:center;gap:22px}
  h1{font-size:${h > w ? 80 : 90}px} .pill{font-size:30px;padding:18px 32px} .sub{font-size:26px}
  .art{width:${h > w ? 800 : 780}px;height:auto}
  .ring{width:${w * .78}px;height:${w * .78}px;left:${w * .11}px;top:${h - w * .78 - 60}px}`,
  html: `<div class="ring"></div><div class="wrap"><div class="text">
    <p class="brand">inkwell · english school</p>
    <h1>${v.h.replace(" —", "&nbsp;—")}<br><em>${v.em}</em></h1>
    <p class="pill">${v.pill}</p>
    ${h > w ? `<p class="sub">${v.sub}</p>` : ''}
  </div>${laptopFor(v.b1, v.b2)}</div>`,
});
const jobs = [];
for (const v of V) {
  jobs.push([`square-${v.id}-1200x1200`, 1200, 1200, tall(v, 1200, 1200)]);
  jobs.push([`landscape-${v.id}-1200x628`, 1200, 628, wide(v)]);
  jobs.push([`vertical-${v.id}-960x1200`, 960, 1200, tall(v, 960, 1200)]);
}
(async () => {
  const b = await chromium.launch();
  for (const [name, w, h, layout] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.setContent(page(w, h, layout), { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}/set/${name}.png` });
    await p.close();
  }
  await b.close();
})();
