/**
 * Plays the copy for game sites the way they show it: unpacked in a folder, in a frame, on a page with another address,
 * once as usual and once in a browser that blocks storage for frames. Run `npm run portal` first.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import type { Frame, Page } from 'playwright-core';
import { launch } from './browser.ts';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const FOLDER = '/html/1234567/';
const KEYS = ['ArrowLeft', 'ArrowUp', 'ArrowRight'];

async function listen(server: Server): Promise<string> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return String((server.address() as AddressInfo).port);
}

const root = await mkdtemp(join(tmpdir(), 'unreadable-portal-'));
execFileSync('unzip', ['-q', join(import.meta.dirname, '..', 'dist-portal.zip'), '-d', root]);
// These two lead to pages that a game site does not have, so nobody may reach them while the game is still loading.
const page = await readFile(join(root, 'index.html'), 'utf8');
for (const id of ['guide', 'open-crowd']) assert.match(page, new RegExp(`<\\w+ id="${id}" hidden`), `#${id} shows before the game has loaded`);
const missing: string[] = [];
/** itch.io marks a gzip file as such, so the browser unpacks it before the game sees it. Other sites send it as it is. */
let unpacks = false;
const files = createServer(async (req, res) => {
  const path = new URL(req.url!, 'http://x').pathname;
  try {
    if (!path.startsWith(FOLDER)) throw new Error('outside the folder');
    const body = await readFile(join(root, normalize(path.slice(FOLDER.length))));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', ...(unpacks && body.readUInt16BE(0) === 0x1f8b ? { 'content-encoding': 'gzip' } : {}) }).end(body);
  } catch {
    missing.push(path);
    res.writeHead(404).end();
  }
});
const game = `http://127.0.0.1:${await listen(files)}${FOLDER}index.html`;
// The page around the game is long, so a key that scrolls it would show.
const box = `<iframe src="${game}" style="width:min(960px,100%);height:600px" allow="autoplay; fullscreen; gamepad"></iframe>`;
const ask = `<div id="here"><button id="run" style="padding:2em">Run game</button></div><script>document.getElementById('run').onclick = () => { document.getElementById('here').innerHTML = ${JSON.stringify(box)}; };</script>`;
const site = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="height:4000px;margin:20px">${req.url!.includes('ask') ? ask : box}`));
const portal = `http://localhost:${await listen(site)}/`;

/** Presses "skip" when the first-time lesson comes up. */
const skipLesson = () => { setInterval(() => {
  if (document.body?.dataset.screen === 'lesson') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
}, 40); };

/** Twenty walls with every hand dodged. The Storm then goes on to its end screen. */
async function playRun(page: Page, frame: Frame, level: string): Promise<number> {
  const see = <T>(code: string) => frame.evaluate(code) as Promise<T>;
  await frame.waitForFunction(`!document.body.hasAttribute('data-loading') && document.body.dataset.screen === 'title'`, null, { timeout: 30_000 });
  await frame.click(`#games [data-level="${level}"]`);
  await frame.waitForFunction(`unreadable.world === '${level}' && !document.body.hasAttribute('data-loading')`, null, { timeout: 40_000 });
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowUp');
  await frame.waitForFunction(`document.body.dataset.screen === 'play'`);
  const until = Date.now() + 100_000;
  let n = 0;
  while (Date.now() < until) {
    const s = await see<{ screen: string; choosing: boolean; way: number | null }>('({ screen: document.body.dataset.screen, choosing: unreadable.choosing, way: unreadable.way })');
    if (s.screen === 'end') return see<number>('unreadable.points');
    // Twenty walls prove the keys arrive in time. Then leave, or in the Storm let the hand end the run.
    const enough = await see<number>('unreadable.rounds') >= 20;
    if (enough && level !== 'storm') return see<number>('unreadable.points');
    if (s.way !== null && !enough) {
      // Faster than a person counts as a guess, not as a dodge.
      await page.waitForTimeout(230);
      await page.keyboard.press(KEYS[s.way]!);
    }
    else if (s.choosing) await page.keyboard.press(KEYS[(n * 7 + (n++ >> 1)) % 3]!);
    await page.waitForTimeout(90);
  }
  throw new Error(`${level} never ended`);
}

/** The way a visitor really starts: a press on the page around the game loads it, and nothing inside it has been touched yet. */
async function firstPress(touch: boolean): Promise<string> {
  const browser = await launch();
  try {
    const page = await (await browser.newContext(touch ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1100, height: 760 } })).newPage();
    await page.goto(`${portal}?ask`);
    if (touch) await page.tap('#run'); else await page.click('#run');
    await page.waitForSelector('iframe');
    const frame = await (await page.$('iframe'))!.contentFrame();
    await frame!.waitForFunction(`window.unreadable?.ready && !document.body.hasAttribute('data-loading')`, null, { timeout: 40_000 });
    await page.waitForTimeout(900);
    if (touch) {
      // A plain finger tap: the tap of the test tool scrolls the page by itself when a button is still moving.
      assert.equal(await page.evaluate('scrollY'), 0, 'the page moved before anybody touched the game');
      const start = (await (await frame!.$('#start'))!.boundingBox())!;
      await page.touchscreen.tap(start.x + start.width / 2, start.y + start.height / 2);
      await frame!.waitForFunction('unreadable.choosing', null, { timeout: 15_000 });
      const box = (await (await page.$('iframe'))!.boundingBox())!, before = await frame!.evaluate('unreadable.rounds') as number;
      await page.touchscreen.tap(box.x + box.width * 0.2, box.y + box.height * 0.75);
      await frame!.waitForFunction((n) => (window as unknown as { unreadable: { rounds: number } }).unreadable.rounds > n, before, { timeout: 8000 });
    } else {
      await page.keyboard.press('ArrowUp');
      await frame!.waitForFunction(`document.body.dataset.screen === 'lesson'`, null, { timeout: 5000 });
    }
    assert.equal(await page.evaluate('scrollY'), 0, 'the page around the game moved');
    return touch ? 'one tap starts the lesson, the next one chooses a gate' : 'the first key starts the lesson, with no click inside the game';
  } finally {
    await browser.close();
  }
}

async function visit(blocked: boolean, levels: string[]): Promise<string> {
  const browser = await launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(skipLesson);
    if (blocked) await page.addInitScript(() => {
      for (const shelf of ['localStorage', 'sessionStorage']) Object.defineProperty(window, shelf, { get() { throw new DOMException('Storage is blocked', 'SecurityError'); } });
    });
    await page.goto(portal);
    const frame = page.frames().find((f) => f.url() === game)!;
    await frame.waitForFunction('window.unreadable?.ready', null, { timeout: 40_000 });
    assert.equal(await frame.isVisible('#open-crowd'), false, 'the crowd screen needs a window of its own');
    assert.equal(await frame.isVisible('#champion'), false, 'there is no world board here');
    const points: string[] = [];
    for (const level of levels) {
      const got = await playRun(page, frame, level);
      assert.ok(got > 5000, `only ${got} points in ${level}, so the keys do not reach the game in time`);
      points.push(`${level} ${got}`);
      await page.waitForTimeout(1200);
      if (level === levels.at(-1)) break;
      await frame.click('#leave');
    }
    assert.equal(await page.evaluate('scrollY'), 0, 'the keys moved the page around the game');
    // Sign, and look at where the report is sent.
    await page.keyboard.press('ArrowLeft');
    await frame.waitForFunction(`document.body.dataset.screen === 'sign'`);
    await page.waitForTimeout(700);
    await frame.click('#sign-done');
    await frame.waitForFunction(`document.body.dataset.screen === 'report'`);
    const share = await frame.evaluate(() => { const a = document.querySelector<HTMLAnchorElement>('#challenge-return')!; return { href: a.href, target: a.target, hidden: a.hidden }; });
    assert.ok(!share.hidden && share.target === '_blank' && share.href.startsWith('https://unreadable-game.vercel.app/report.html#'), `the report link is ${JSON.stringify(share)}`);
    assert.deepEqual(errors, [], 'page errors');
    return points.join(', ');
  } finally {
    await browser.close();
  }
}

try {
  const [key, tap] = await Promise.all([firstPress(false), firstPress(true)]);
  unpacks = true;
  const [usual, blocked] = await Promise.all([visit(false, ['castle', 'storm']), visit(true, ['heist', 'storm'])]);
  assert.deepEqual(missing, [], 'files the game asked for and did not get');
  console.log(`pass  from the button of a game site: ${key}; ${tap}\npass  in a frame on a site that unpacks files by itself: ${usual}\npass  with storage blocked: ${blocked}\npass  nothing missing, no page errors, the page around it stays still`);
} finally {
  files.close();
  site.close();
  await rm(root, { recursive: true, force: true });
}
process.exit(0);
