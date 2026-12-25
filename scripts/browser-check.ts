/** Plays the built game in a real browser and checks what a booth depends on. Takes under a minute. */
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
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
/** Reads the QR code the way a phone would: from its pixels. */
async function scan(page: Page): Promise<string> {
  const pixels = await page.evaluate(async () => {
    const svg = document.querySelector('#report svg.qr')!.cloneNode(true) as SVGElement;
    svg.setAttribute('width', '480');
    svg.setAttribute('height', '480');
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
    await image.decode();
    const paper = Object.assign(document.createElement('canvas'), { width: 480, height: 480 }).getContext('2d')!;
    paper.drawImage(image, 0, 0);
    return Array.from(paper.getImageData(0, 0, 480, 480).data);
  });
  const read = (jsQR as unknown as { default: typeof jsQR }).default(new Uint8ClampedArray(pixels), 480, 480);
  assert.ok(read, 'the QR code cannot be read');
  return read.data;
}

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
    const link = new URL(await scan(page));
    assert.equal(link.protocol, 'https:', 'a phone cannot open a link to the booth computer');
    assert.equal(link.pathname, '/report.html');
    assert.equal(link.hash, `#${card}`);
    const phone = await open(await b.newContext({ viewport: { width: 390, height: 844 } }), `${url}/report.html${link.hash}`);
    assert.equal(await phone.textContent('.points'), points);

    await settle(page);
    await page.keyboard.press('ArrowLeft');
    await until(page, 'screen === "title"');
    await settle(page);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.textContent('#points'), '0');
    assert.equal(await page.textContent('#multiplier'), '');
    return `${points} points on both screens and in the scanned QR code`;
  },

  async 'a full run with only a gamepad and reduced motion'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
      Object.assign(window, { pad: { index: 0, axes: [0, 0], buttons } });
      navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
    });
    const page = await open(ctx, url);
    // The game reads a pad once per frame, and other checks loading can stall frames, so hold for frames and not for a fixed time.
    const frames = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))';
    const push = async (button: number, after: string) => {
      await page.evaluate(`pad.buttons[${button}].pressed = true; ${frames}`);
      await until(page, after);
      await page.evaluate(`pad.buttons[${button}].pressed = false; ${frames}`);
    };
    const [up, left, right] = [12, 14, 15];
    await settle(page);
    await push(up, 'screen === "play"');
    for (let i = 0; i < 45; i++) {
      await until(page, 'choosing');
      await push([left, up, right][(i * i + (i >> 2)) % 3]!, 'choosing === false');
    }
    await until(page, 'screen === "sign"');
    await settle(page);
    for (let i = 0; i < 6 && (await game(page, 'screen')) === 'sign'; i++) await push(right, 'ready');
    await until(page, 'screen === "report"', 5000);
    return `finished with ${await page.textContent('#report .points')} points`;
  },

  async 'the crowd button opens a second window and the game goes on'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const page = await open(ctx, url);
    await settle(page);
    const [crowd] = await Promise.all([ctx.waitForEvent('page'), page.click('#open-crowd')]);
    await crowd.waitForSelector('#board');
    await page.keyboard.press('ArrowUp');
    for (let i = 0; i < 3; i++) {
      await until(page, 'choosing', 10_000);
      await page.keyboard.press('ArrowLeft');
      await until(page, 'choosing === false');
    }
    await crowd.waitForFunction(() => !document.body.classList.contains('idle'), null, { polling: 200 });
    return 'three walls played with both windows open';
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
    await until(page, 'screen === "title"', 60_000);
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
    const sizes = [[1920, 1080], [1366, 768], [1024, 768], [390, 844], [844, 390], [640, 360]] as const;
    await Promise.all(sizes.map(async ([width, height]) => {
      const page = await open(await b.newContext({ viewport: { width, height } }), url);
      await settle(page);
      const check = async (screen: string, ids: string[]) => {
        for (const id of ids) {
          const box = await page.locator(id).first().boundingBox();
          assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${id} is cut off on ${screen} at ${width}x${height}: ${JSON.stringify(box)}`);
        }
      };
      // Small screens leave the board out, so the scout's face stays in view.
      const board = await page.locator('.today').isVisible();
      assert.equal(board, width > height && height > 560, `the board is wrong on the title at ${width}x${height}`);
      await check('title', ['.logo > span:nth-child(1)', '.logo > span:nth-child(2)', '.logo > span:nth-child(3)', '.says', '.start', '#open-staff', ...(board ? ['.today'] : [])]);
      const boxes = await Promise.all(['.logo', '.says', '.start', ...(board ? ['.today'] : [])].map(async (id) => ({ id, ...(await page.locator(id).boundingBox())! })));
      for (const [i, a] of boxes.entries()) for (const c of boxes.slice(i + 1)) {
        const over = Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x) > 12 && Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y) > 12;
        assert.ok(!over, `${a.id} and ${c.id} overlap on the title at ${width}x${height}`);
      }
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
async function check(name: string): Promise<void> {
  try {
    console.log(`pass  ${name}: ${await checks[name]!(browser, server.url)}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${(e as Error).message}`);
  }
}
// The long ones run side by side and the short ones in a row, so a busy computer is not drawing ten games at once.
const names = Object.keys(checks);
const long = names.filter((n) => /^a (full run|player who)/.test(n));
await Promise.all([
  ...long.map(check),
  (async () => { for (const name of names) if (!long.includes(name)) await check(name); })(),
]);
if (problems.length) { failed++; console.log(`FAIL  page errors:\n${[...new Set(problems)].join('\n')}`); }
else console.log('pass  no page errors');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
