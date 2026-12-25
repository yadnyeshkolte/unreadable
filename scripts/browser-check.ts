/** Plays the built game in a real browser and checks what a booth depends on. Takes about a minute. */
import assert from 'node:assert/strict';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { decodeCard } from '../src/shared/codec.ts';
import { launch } from './browser.ts';
import { serveGame } from './server.ts';

const KEYS = ['ArrowLeft', 'ArrowUp', 'ArrowRight'];
const problems: string[] = [];

async function open(ctx: BrowserContext, url: string): Promise<Page> {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text()) && problems.push(m.text()));
  await page.goto(url);
  return page;
}
const game = <T>(page: Page, read: string) => page.evaluate(`unreadable.${read}`) as Promise<T>;
const until = (page: Page, test: string, timeout = 30_000) => page.waitForFunction(`unreadable.${test}`, null, { timeout });
/** Presses are ignored for a moment after a screen appears. */
const settle = (page: Page) => until(page, 'ready');

const checks: Record<string, (b: Browser, url: string) => Promise<string>> = {
  async 'a full run, the crowd screen and a clean reset'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const crowd = await open(ctx, `${url}/crowd.html`);
    await crowd.evaluate(() => {
      const heard: unknown[] = [];
      Object.assign(window, { heard });
      new BroadcastChannel('unreadable').onmessage = (e) => heard.push(e.data);
    });
    const page = await open(ctx, url);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    for (let i = 0; i < 45; i++) {
      await until(page, 'choosing');
      await page.keyboard.press(KEYS[(i * i + (i >> 2)) % 3]!);
      await until(page, 'choosing === false');
    }
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.keyboard.type('KAI');
    await page.keyboard.press('Enter');
    await until(page, 'screen === "report"');

    const points = await page.textContent('#report .points');
    assert.match((await page.textContent('#report .who'))!, /KAI/);
    assert.equal(await crowd.textContent('#board .who'), 'KAI');
    assert.equal(await crowd.textContent('#board li span:last-child'), points);

    const heard = (await crowd.evaluate('heard')) as { type: string; round?: number }[];
    const opens = heard.filter((m) => m.type === 'open');
    assert.equal(opens.length, 45);
    assert.equal(heard.filter((m) => m.type === 'reveal').length, 45);
    for (const m of opens) assert.ok(!('guess' in m), 'the guess reached the crowd before the choice');

    const card = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('unreadable.board.'))!;
      return JSON.parse(localStorage.getItem(key)!)[0].card as string;
    });
    const total = decodeCard(card)!.rounds.reduce((sum, r) => sum + r.points, 0);
    assert.equal(total.toLocaleString('en'), points);
    const phone = await open(await b.newContext({ viewport: { width: 390, height: 844 } }), `${url}/report.html#${card}`);
    assert.equal(await phone.textContent('.points'), points);

    await settle(page);
    await page.keyboard.press('ArrowLeft');
    await until(page, 'screen === "title"');
    await settle(page);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.textContent('#points'), '0');
    assert.equal(await page.textContent('#multiplier'), '');
    return `${points} points on both screens and on the phone`;
  },

  async 'the whole game loads and plays with no network'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const page = await open(ctx, url);
    await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated'), null, { timeout: 20_000 });
    await ctx.setOffline(true);
    await page.reload();
    await until(page, 'screen === "title"');
    assert.ok(await page.evaluate(() => document.fonts.check('900 40px "Anybody Variable"')), 'the font is missing offline');
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'choosing');
    const crowd = await open(ctx, `${url}/crowd.html`);
    assert.match((await crowd.textContent('#board'))!, /top spot is free/);
    const report = await open(ctx, `${url}/report.html`);
    assert.match((await report.textContent('#card'))!, /no complete report/);
    return 'game, crowd screen and report page all opened offline';
  },

  async 'a player who walks away'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), url);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    const from = Date.now();
    await until(page, 'screen === "title"', 40_000);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('board')).length), 0);
    return `back to the title after ${Math.round((Date.now() - from) / 1000)} seconds, nothing saved`;
  },

  async 'a key held down chooses only once'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), url);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'choosing');
    await page.keyboard.down('ArrowLeft');
    await until(page, 'choosing === false');
    await until(page, 'choosing');
    for (let i = 0; i < 5; i++) await page.keyboard.down('ArrowLeft');
    assert.equal(await game(page, 'choosing'), true);
    return 'the next wall stayed open';
  },

  async 'nothing is cut off at common sizes'(b, url) {
    const sizes = [[1920, 1080], [1366, 768], [1024, 768], [390, 844], [844, 390]] as const;
    await Promise.all(sizes.map(async ([width, height]) => {
      const page = await open(await b.newContext({ viewport: { width, height } }), url);
      await settle(page);
      const check = async (screen: string, ids: string[]) => {
        for (const id of ids) {
          const box = await page.locator(id).first().boundingBox();
          assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${id} is cut off on ${screen} at ${width}x${height}: ${JSON.stringify(box)}`);
        }
      };
      await check('title', ['#title h1', '.start', '.today', '#open-staff']);
      const [h1, today] = await Promise.all([page.locator('#title h1').boundingBox(), page.locator('.today').boundingBox()]);
      assert.ok(h1!.y + h1!.height <= today!.y + 1, `the title and the board overlap at ${width}x${height}`);
      await page.keyboard.press('ArrowUp');
      await until(page, 'choosing');
      await check('play', ['#points', '.hint', '#count', '#lanes']);
    }));
    return sizes.map((s) => s.join('x')).join(', ');
  },
};

const server = await serveGame();
const browser = await launch();
let failed = 0;
await Promise.all(Object.entries(checks).map(async ([name, run]) => {
  try {
    console.log(`pass  ${name}: ${await run(browser, server.url)}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${(e as Error).message}`);
  }
}));
if (problems.length) { failed++; console.log(`FAIL  page errors:\n${[...new Set(problems)].join('\n')}`); }
else console.log('pass  no page errors');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
