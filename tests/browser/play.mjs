// Plays the real pages in Chrome, at phone, big-text and TV sizes, and then with no network.
// CI runs it. To run it here: npm install --no-save playwright-core@1.63.0 && node tests/browser/play.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { QUESTIONS } from '../../site/questions/index.js';

const PORT = 8123;
const URL_HERE = `http://localhost:${PORT}/`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

const SIZES = [
  { name: 'phone', viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, colorScheme: 'dark' },
  { name: 'small phone', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, colorScheme: 'light' },
  { name: 'phone with big text', viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, colorScheme: 'dark', bigText: 1.6 },
  { name: 'laptop', viewport: { width: 1280, height: 800 }, colorScheme: 'light' },
  { name: 'TV', viewport: { width: 1920, height: 1080 }, colorScheme: 'dark' },
];

const browser = await chromium.launch({ channel: 'chrome' });
let failed = false;

for (const { name, bigText, ...options } of SIZES) {
  const page = await (await browser.newContext({ ...options, reducedMotion: 'reduce' })).newPage();
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('request', (request) => { if (!request.url().startsWith(URL_HERE)) problems.push(`asked for ${request.url()}`); });
  if (bigText) await page.addInitScript((scale) => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${scale * 100}%`; }); }, bigText);

  const fits = async (where) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${where} is ${over}px too wide`);
  };
  const press = (text) => page.getByRole('button', { name: text }).first().click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('search-diligently')));
  const answerOf = async (kind) => { const state = await saved(); return QUESTIONS.find((question) => question.id === state[kind].question); };

  try {
    await page.goto(URL_HERE);
    await fits('the front page');

    // A game alone, typing every answer.
    await press('Play on your own');
    await fits('the setup for one');
    await press('Start');
    await page.locator('.playing .question').waitFor();
    for (let turn = 0; turn < 10; turn++) {
      const question = await answerOf('solo');
      await fits(`question ${question.id}`);
      if (await page.locator('#answer').count()) {
        await page.fill('#answer', question.a);
        await page.getByRole('button', { name: 'Answer', exact: true }).click();
      } else {
        await page.locator('.choice', { hasText: question.a }).first().click();
      }
      await page.getByRole('status').filter({ hasText: 'Right' }).waitFor();
      await fits(`the answer to ${question.id}`);
      await press(/Next question|See how you did/);
    }
    assert.equal(await page.locator('h1').textContent(), '10 of 10');

    // A game with three teams at three levels.
    await press('Home');
    await press('Play with teams');
    await press('Add a team');
    await page.locator('.team-row').nth(0).locator('input[value=kids]').check();
    await page.locator('.team-row').nth(2).locator('input[value=adults]').check();
    await page.locator('input[type=radio][value="60"]').check();
    await fits('the setup for teams');
    await press('Start the game');
    for (let turn = 0; turn < 15; turn++) {
      await fits(`choosing a topic, turn ${turn + 1}`);
      await page.locator('.topic-card').nth(turn % 3).click();
      const question = await answerOf('teams');
      await fits(`question ${question.id}`);
      if (await page.locator('.choice').count()) await page.locator('.choice').nth(turn % 4).click();
      else await press('Show the answer');
      await fits(`the answer to ${question.id}`);
      const boxes = page.locator('.had-it input');
      if (!(await boxes.nth(0).isChecked())) await boxes.nth(0).check();
      await press('Give the points');
    }
    assert.match(await page.locator('h1').textContent(), /wins|share first place|tie/);
    await fits('the final scores');

    for (const place of ['questions', 'about']) {
      await page.goto(`${URL_HERE}#/${place}`);
      await page.locator('h1').waitFor();
      await fits(place);
    }
    assert.deepEqual(problems, []);
    console.log(`ok   ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL ${name}: ${error.message}\n`, problems);
  }
  await page.context().close();
}

// With no network at all, after one visit.
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(URL_HERE);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  server.kill();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Play on your own' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('.question').waitFor();
  console.log('ok   no network');
} catch (error) {
  failed = true;
  console.error(`FAIL no network: ${error.message}`);
}

await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
