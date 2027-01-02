// Аватарки Threads: A — поточний знак, B — рекомендований (крапля чорнила), C — темний варіант.
const DROP = 'M50 9 C43 20 21 42 21 61 a29 29 0 0 0 58 0 C79 42 57 20 50 9Z';
const I = (fill, y = 79, size = 52) => `<text x="50" y="${y}" font-family="Cormorant Garamond, Georgia, serif" font-style="italic" font-weight="600" font-size="${size}" text-anchor="middle" fill="${fill}">I</text>`;
const AVATARS = {
  a: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#3a2840"/>${I('#ece3f5', 69, 54)}</svg>`,
  b: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#d9cbea"/><path d="${DROP}" fill="#3a2840"/>${I('#fbf8f3')}</svg>`,
  c: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#3a2840"/><path d="${DROP}" fill="#b9a5de"/>${I('#3a2840')}</svg>`,
};
module.exports = AVATARS;
if (require.main === module) {
  const { chromium } = require('playwright');
  (async () => {
    const b = await chromium.launch();
    const p = await b.newPage({ viewport: { width: 1080, height: 1080 } });
    for (const [k, svg] of Object.entries(AVATARS)) {
      await p.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,600&display=block" rel="stylesheet"><style>body{margin:0}svg{width:1080px;height:1080px;display:block}</style></head><body>${svg.replace('<svg ', '<svg width="1080" height="1080" ')}</body></html>`);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(400);
      await p.screenshot({ path: `avatar-${k}.png`, omitBackground: true });
    }
    // Як виглядає в Threads у маленькому розмірі.
    await p.setViewportSize({ width: 420, height: 140 });
    await p.setContent(`<html><head><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,600&display=block" rel="stylesheet"></head><body style="margin:0;background:#fff;display:flex;gap:30px;padding:24px;align-items:center">${Object.values(AVATARS).map((s) => s.replace('<svg ', '<svg width="84" height="84" ')).join('')}${Object.values(AVATARS).map((s) => s.replace('<svg ', '<svg width="36" height="36" ')).join('')}</body></html>`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: '/tmp/claude-0/-home-user-Cafe-Forsage/b3c23c2b-e317-5ac1-8e89-6b85110096a3/scratchpad/av-small.png' });
    await b.close();
  })();
}
