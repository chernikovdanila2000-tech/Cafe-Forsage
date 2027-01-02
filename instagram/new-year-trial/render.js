const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  for (const [f, h] of [['post', 1350], ['story', 1920]]) {
    const p = await b.newPage({ viewport: { width: 1080, height: h } });
    await p.goto('file://' + __dirname + '/card.html?f=' + f);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${__dirname}/novyi-rik-${f}.png` });
  }
  await b.close();
})();
