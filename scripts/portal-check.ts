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
const missing: string[] = [];
const files = createServer(async (req, res) => {
  const path = new URL(req.url!, 'http://x').pathname;
  try {
    if (!path.startsWith(FOLDER)) throw new Error('outside the folder');
    const body = await readFile(join(root, normalize(path.slice(FOLDER.length))));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    missing.push(path);
    res.writeHead(404).end();
  }
});
const game = `http://127.0.0.1:${await listen(files)}${FOLDER}index.html`;
// The page around the game is long, so a key that scrolls it would show.
const site = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<body style="height:4000px;margin:40px"><iframe src="${game}" width="960" height="600" allow="autoplay; fullscreen; gamepad"></iframe>`));
const portal = `http://localhost:${await listen(site)}/`;

/** One run from the title to the end screen, with every hand dodged. */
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
    if (s.way !== null) {
      // Faster than a person counts as a guess, not as a dodge.
      await page.waitForTimeout(230);
      await page.keyboard.press(KEYS[s.way]!);
    }
    else if (s.choosing) await page.keyboard.press(KEYS[(n * 7 + (n++ >> 1)) % 3]!);
    await page.waitForTimeout(90);
  }
  throw new Error(`${level} never ended`);
}

async function visit(blocked: boolean, levels: string[]): Promise<string> {
  const browser = await launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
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
  const [usual, blocked] = await Promise.all([visit(false, ['castle', 'storm']), visit(true, ['heist'])]);
  assert.deepEqual(missing, [], 'files the game asked for and did not get');
  console.log(`pass  in a frame on another site: ${usual}\npass  with storage blocked: ${blocked}\npass  nothing missing, no page errors, the page around it stays still`);
} finally {
  files.close();
  site.close();
  await rm(root, { recursive: true, force: true });
}
process.exit(0);
