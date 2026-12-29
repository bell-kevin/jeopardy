// Plays games on separate devices in Chrome: every device is a browser of its own that shares nothing
// with the others. The free public services are stand-ins, so that the tests can take them down.
// CI runs it. To run it here: npm install --no-save playwright-core@1.63.0 && node tests/browser/together.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { Services, breakableLinks } from './services.mjs';

const PORT = 8133;
const HERE = `http://localhost:${PORT}/`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));

// Two browsers on one machine can't look up each other's hidden address, so don't hide it.
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });

const PHONE = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, colorScheme: 'dark' };
const SMALL = { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, colorScheme: 'light' };
const BIG_TEXT = { ...PHONE, bigText: 1.6 };
const TV = { viewport: { width: 1920, height: 1080 }, colorScheme: 'dark' };
const LAPTOP = { viewport: { width: 1280, height: 800 }, colorScheme: 'light' };

/** One device. It fails the test on any error in the page, and on any screen that is too wide. */
async function device(world, name, { bigText, ...options }) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
  await context.addInitScript(breakableLinks);
  if (bigText) await context.addInitScript((scale) => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${scale * 100}%`; }); }, bigText);
  await world.services.serve(context);
  const one = { name, context, problems: [] };
  one.newPage = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (error) => world.problems.push(`${name}: ${error}`));
    page.on('console', (message) => { if (message.type() === 'error' && !/WebSocket|ERR_/.test(message.text())) world.problems.push(`${name}: ${message.text()}`); });
    page.on('request', (request) => { if (!request.url().startsWith(HERE)) world.problems.push(`${name} asked for ${request.url()}`); });
    one.page = page;
    return page;
  };
  one.press = (text) => one.page.getByRole('button', { name: text, exact: typeof text === 'string' }).first().click();
  one.fits = async (where) => {
    const over = await one.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${name}: ${where} is ${over}px too wide`);
  };
  one.see = (text) => one.page.getByText(text).first().waitFor();
  one.kept = () => one.page.evaluate(() => JSON.parse(localStorage.getItem('search-diligently-together')));
  /** The question in front of this player. */
  one.question = async () => {
    const kept = await one.kept();
    return kept.role === 'guest' ? kept.seat.view : null;
  };
  one.hide = (hidden) => one.page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden ? 'hidden' : 'visible');
  one.cut = () => one.page.evaluate(() => window.cut());
  world.devices.push(one);
  await one.newPage();
  return one;
}

async function startGame(world, host, { plays = null, rounds = 5, answers = 'type' } = {}) {
  await host.page.goto(HERE);
  await host.press(/^Play on separate phones/);
  await host.fits('starting or joining');
  await host.press('Start a game');
  await host.page.locator(`input[value="${plays ? 'true' : 'false'}"]`).check();
  if (plays) {
    await host.page.locator('.own-seat input[type=text]').fill(plays);
    await host.page.locator('.own-seat input[value=adults]').check();
  }
  await host.page.locator(`input[type=radio][value="${rounds}"]`).first().check();
  await host.page.locator(`input[type=radio][value="${answers}"]`).check();
  await host.fits('setting up');
  await host.press('Open the game');
  await host.page.locator('.code').waitFor();
  await host.fits('the code');
  world.code = await host.page.locator('.code').textContent();
}

async function joinGame(world, one, { who = 'mixed', typed = false } = {}) {
  if (typed) {
    await one.page.goto(HERE);
    await one.press(/^Play on separate phones/);
    await one.page.locator('.code-input').fill(` ${world.code.toLowerCase()} `);
    await one.press('Join');
  } else await one.page.goto(`${HERE}?join=${world.code}`);
  await one.page.locator('h1', { hasText: 'Join game' }).waitFor();
  await one.fits('joining');
  await one.page.locator('main input[type=text]').fill(one.name);
  await one.page.locator(`input[value=${who}]`).check();
  await one.press('Join');
  await one.page.getByRole('heading', { name: `You’re in, ${one.name}` }).waitFor({ timeout: 40_000 });
  await one.fits('waiting for the start');
}

/** Answers the question on this phone: types it, or picks it. */
async function answer(one, right = true) {
  await one.page.locator('#answer, .choice:enabled').first().waitFor();
  const shown = (await one.page.locator('.plate .question').textContent()).trim();
  await one.fits(`the question “${shown}”`);
  // The page keeps its view of the game every few seconds and whenever it is put away, so ask for it now.
  const { question } = await one.page.evaluate(async () => {
    const { current } = await import('./js/online/together.js');
    return { question: current().view.question };
  });
  const said = right ? question.a : question.wrong[0];
  if (await one.page.locator('#answer').count()) {
    await one.page.fill('#answer', said);
    await one.press('Answer');
  } else await one.page.locator('.choice').filter({ has: one.page.getByText(said, { exact: true }) }).first().click();
  await one.page.locator(`.verdict[data-right=${right ? 'yes' : 'no'}]`).waitFor();
  await one.fits(`the answer to “${shown}”`);
}

const round = (one, number) => one.page.getByText(new RegExp(`Round ${number} of|Last round`)).first().waitFor();
const points = async (one) => Object.fromEntries(await one.page.locator('.round-scores li').evaluateAll((all) => all.map((li) => [li.querySelector('.standing-name').firstChild.textContent, Number(li.querySelector('.standing-points').textContent)])));

const GAMES = {
  'a TV and three phones, a whole game, with one phone going dark and coming back': async (world) => {
    const tv = await device(world, 'TV', TV);
    await startGame(world, tv);
    const [ann, bo, cass] = await Promise.all([device(world, 'Ann', PHONE), device(world, 'Bo', SMALL), device(world, 'Cass', BIG_TEXT)]);
    await Promise.all([joinGame(world, ann, { who: 'kids' }), joinGame(world, bo, { typed: true }), joinGame(world, cass, { who: 'adults' })]);
    await tv.see('3 players');
    await ann.see('Connected directly.');
    await tv.press('Start the game');
    for (let number = 1; number <= 5; number++) {
      await round(tv, number);
      await tv.fits(`round ${number}`);
      if (number === 2) {
        // Bo's phone loses its signal without a word, and answers into the dead line.
        await bo.cut();
        await Promise.all([answer(ann), answer(cass), answer(bo)]);
      } else if (number === 4) {
        // Bo's phone is locked while the others play on. They wait a little, and then no longer.
        await bo.hide(true);
        await bo.cut();
        await Promise.all([answer(ann), answer(cass)]);
        await tv.see('Waiting for Bo');
        await tv.page.getByRole('heading', { name: 'Scores' }).or(tv.page.locator('.round-scores')).first().waitFor({ timeout: 45_000 });
        await bo.hide(false);
        await bo.page.getByRole('heading', { name: 'After round 4 of 5' }).waitFor({ timeout: 30_000 });
      } else await Promise.all([answer(ann, number !== 3), answer(bo), answer(cass)]);
      await tv.page.locator('.round-scores').waitFor({ timeout: 30_000 });
      await tv.fits(`the answers of round ${number}`);
      if (number === 1) assert.deepEqual(await points(tv), { Ann: 20, Bo: 20, Cass: 20 });
      if (number === 4) assert.deepEqual(await points(tv), { Ann: 60, Bo: 60, Cass: 80 });
      if (number % 2) await tv.press(number === 5 ? 'See how it ended' : 'Next round');
      else await Promise.all([ann, bo, cass].map(async (one) => { await one.page.locator('.after').waitFor(); await one.fits('the scores'); await one.press('I’m ready'); }));
    }
    for (const one of [tv, ann, bo, cass]) {
      await one.page.getByRole('heading', { name: 'Cass won' }).waitFor();
      await one.fits('the end');
    }
    await tv.press('Play again');
    await Promise.all([answer(ann), answer(bo), answer(cass)]);
    await tv.press('End');
    await tv.press('End the game');
    await ann.page.getByRole('heading', { name: 'The game has ended' }).waitFor();
  },

  'the direct way is blocked, so everything goes through the backup': async (world) => {
    world.services.introductions.blocked = true;
    const host = await device(world, 'Kevin', PHONE);
    await startGame(world, host, { plays: 'Kevin' });
    const [ann, bo] = await Promise.all([device(world, 'Ann', PHONE), device(world, 'Bo', LAPTOP)]);
    await Promise.all([joinGame(world, ann), joinGame(world, bo, { who: 'kids' })]);
    await ann.see('Connected through the backup');
    await host.press('Start the game');
    await Promise.all([answer(host), answer(ann), answer(bo, false)]);
    await host.page.locator('.after').waitFor();
    assert.deepEqual(await points(host), { Kevin: 20, Ann: 20, Bo: 0 });
    await host.press('Next round');
    await round(ann, 2);
    // Ann closes the page by mistake, and opens the site again.
    await ann.page.close();
    await ann.newPage();
    await ann.page.goto(HERE);
    await ann.press(new RegExp(`Go back to game ${world.code}`));
    await Promise.all([answer(ann), answer(host), answer(bo)]);
    await host.page.locator('.after').waitFor();
    assert.deepEqual(await points(host), { Kevin: 40, Ann: 40, Bo: 20 });
    await ann.page.locator('.after').waitFor();
    assert.deepEqual(await points(ann), { Kevin: 40, Ann: 40, Bo: 20 });
    assert.ok(world.services.boards.passed > 20);
  },

  'the phone that runs the game plays too, and loads its page again in the middle of a round': async (world) => {
    const host = await device(world, 'Kevin', PHONE);
    await startGame(world, host, { plays: 'Kevin', answers: 'pick' });
    const [ann, bo] = await Promise.all([device(world, 'Ann', PHONE), device(world, 'Bo', PHONE)]);
    await Promise.all([joinGame(world, ann), joinGame(world, bo)]);
    await host.press('Start the game');
    await Promise.all([answer(host), answer(ann)]);
    await host.see('Waiting for Bo');
    await host.page.reload();
    await host.see('Waiting for Bo');
    await answer(bo);
    await host.page.locator('.after').waitFor({ timeout: 40_000 });
    assert.deepEqual(await points(host), { Kevin: 20, Ann: 20, Bo: 20 });
    // Everyone finds the way back, and someone new comes in.
    const dan = await device(world, 'Dan', PHONE);
    await dan.page.goto(`${HERE}?join=${world.code}`);
    await dan.page.locator('h1', { hasText: 'Join game' }).waitFor();
    await dan.page.locator('main input[type=text]').fill('Dan');
    await dan.press('Join');
    await dan.see('You get your first question in the next round.');
    await host.press('Next round');
    await Promise.all([answer(host), answer(ann, false), answer(bo), answer(dan)]);
    await host.page.locator('.after').waitFor();
    assert.deepEqual(await points(host), { Kevin: 40, Bo: 40, Ann: 20, Dan: 20 });
    // Bo leaves, and the round doesn't wait for him.
    await host.press('Next round');
    await round(bo, 3);
    await Promise.all([answer(host), answer(ann), answer(dan)]);
    await bo.press('Leave');
    await bo.page.locator('dialog').getByRole('button', { name: 'Leave' }).click();
    await host.page.locator('.after').waitFor();
    assert.deepEqual(await points(host), { Kevin: 60, Ann: 40, Dan: 40 });
    // The same game in a second tab, and back.
    const first = ann.page;
    await ann.newPage();
    await ann.page.goto(`${HERE}#/together`);
    await ann.page.locator('.after').waitFor();
    await first.getByRole('heading', { name: 'This game is open in another tab' }).waitFor();
    await first.getByRole('button', { name: 'Play here' }).click();
    await first.locator('.after').waitFor();
    await ann.page.getByRole('heading', { name: 'This game is open in another tab' }).waitFor();
  },

  'the free services go down in the middle, and a code with nobody behind it': async (world) => {
    const tv = await device(world, 'TV', LAPTOP);
    await startGame(world, tv, { answers: 'pick' });
    const ann = await device(world, 'Ann', PHONE);
    await joinGame(world, ann);
    await tv.press('Start the game');
    world.services.goDown();
    for (let number = 1; number <= 2; number++) {
      await round(ann, number);
      await answer(ann);
      await tv.press('Next round');
    }
    world.services.comeUp();
    await answer(ann);
    await tv.page.locator('.round-scores').waitFor();
    assert.deepEqual(await points(tv), { Ann: 60 });
    const bo = await device(world, 'Bo', PHONE);
    await bo.page.goto(HERE);
    await bo.press(/^Play on separate phones/);
    await bo.page.locator('.code-input').fill('no');
    await bo.press('Join');
    await bo.see('A code has 5 letters and numbers.');
    await bo.page.locator('.code-input').fill(world.code === 'QQQQQ' ? 'WWWWW' : 'QQQQQ');
    await bo.press('Join');
    await bo.page.locator('h1', { hasText: 'Join game' }).waitFor();
    await bo.page.locator('main input[type=text]').fill('Bo');
    await bo.press('Join');
    await bo.see('It isn’t answering. Check the code');
    await bo.fits('a code with nobody behind it');
    await bo.press('Try another code');
    await joinGame(world, bo, { typed: true }).catch((error) => { if (!/You’re in/.test(error.message)) throw error; });
    await bo.see('You’re in, Bo');
  },
};

const only = process.argv[2];
const results = await Promise.all(Object.entries(GAMES).filter(([name]) => !only || name.includes(only)).map(async ([name, play]) => {
  const world = { services: new Services(), devices: [], problems: [] };
  const began = Date.now();
  try {
    await play(world);
    assert.deepEqual(world.problems, []);
    console.log(`ok   ${name} (${Math.round((Date.now() - began) / 1000)} s)`);
    return true;
  } catch (error) {
    const screens = await Promise.all(world.devices.map(async (one) => `${one.name}: ${await one.page.evaluate(() => document.querySelector('#app').innerText.replace(/\s+/g, ' ').slice(0, 300)).catch(() => 'closed')}`));
    console.error(`FAIL ${name}: ${error.message}\n`, world.problems, `\n${screens.join('\n')}`);
    return false;
  } finally {
    await Promise.all(world.devices.map((one) => one.context.close().catch(() => {})));
  }
}));

await browser.close();
server.kill();
process.exit(results.every(Boolean) ? 0 : 1);
