// Three phones on GitHub's network join a game that runs somewhere else.
import { chromium } from 'playwright-core';
const SITE = 'https://bell-kevin.github.io/search-diligently/'; const code = process.env.CODE;
const browser = await chromium.launch({ channel: 'chrome' });
const t0 = Date.now(); const say = (...x) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...x);
const NAMES = [['Ann', 'mixed'], ['Grandpa', 'adults'], ['The little ones', 'kids']];
const phones = await Promise.all(NAMES.map(async ([name, who]) => {
  const context = await browser.newContext({ viewport: { width: 427, height: 850 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const page = await context.newPage(); page.setDefaultTimeout(60_000);
  page.on('pageerror', (e) => say('ERROR', name, String(e)));
  await page.goto(`${SITE}?join=${code}`);
  await page.locator('h1', { hasText: 'Join game' }).waitFor();
  await page.locator('main input[type=text]').fill(name); await page.locator(`input[value=${who}]`).check();
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByRole('heading', { name: /You’re in/ }).waitFor();
  await page.waitForTimeout(1500);
  say(name, 'is in.', await page.getByText(/^Connected/).textContent());
  return { name, page };
}));
const question = (page) => page.evaluate(async () => (await import(new URL('./js/online/together.js', 'https://bell-kevin.github.io/search-diligently/').href)).current().view.question);
const end = Date.now() + 150_000; const done = new Set(); let shot = false;
while (Date.now() < end) {
  for (const { name, page } of phones) {
    const phase = await page.evaluate(() => (document.querySelector('.standings') ? 'end' : document.querySelector('.after') ? 'scores' : document.querySelector('#answer, .choice:enabled') ? 'ask' : 'wait')).catch(() => 'wait');
    if (phase === 'ask') {
      const q = await question(page);
      if (name === 'Ann' && !shot) { shot = true; await page.screenshot({ path: 'look/out/live-phone.png' }); }
      if (await page.locator('#answer').count()) { await page.fill('#answer', q.a); await page.getByRole('button', { name: 'Answer', exact: true }).click(); } else await page.locator('.choice').filter({ has: page.getByText(q.a, { exact: true }) }).first().click();
      say(name, 'answered', q.id);
    }
    if (phase === 'scores') { const b = page.getByRole('button', { name: 'I’m ready' }); if (await b.count() && await b.isEnabled()) { if (name === 'Ann' && !done.has('s')) { done.add('s'); await page.screenshot({ path: 'look/out/live-scores.png', fullPage: true }); } await b.click(); } }
    if (phase === 'end' && !done.has(name)) { done.add(name); say(name, 'sees', (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 160)); }
  }
  if (NAMES.every(([name]) => done.has(name))) break;
  await phones[0].page.waitForTimeout(400);
}
await browser.close(); process.exit(0);
