/** Plays the built game in a real browser and checks what a booth depends on. Takes under a minute. */
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { GAME } from '../src/engine/config.ts';
import { decodeCard, encodeCard, replay } from '../src/shared/codec.ts';
import type { Gate } from '../src/engine/types.ts';
import { launch } from './browser.ts';
import { serveGame } from './server.ts';

const KEYS = ['ArrowLeft', 'ArrowUp', 'ArrowRight'];
const problems: string[] = [];
const challengeRounds = replay(Array.from({ length: GAME.rounds }, (_, i) => ({ choice: (i % 3) as Gate, guess: ((i + 1) % 3) as Gate, coin: ((i + 2) % 3) as Gate, big: false })));
const challengeCard = encodeCard({
  name: 'KAI',
  day: '2026-12-25',
  rounds: challengeRounds,
});
const secondChallengeCard = encodeCard({ name: 'MIA', day: '2026-12-25', rounds: challengeRounds });
const challengePoints = decodeCard(challengeCard)!.rounds.reduce((sum, round) => sum + round.points, 0).toLocaleString('en');

async function open(ctx: BrowserContext, url: string): Promise<Page> {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text()) && problems.push(m.text()));
  await page.goto(url);
  return page;
}
const game = <T>(page: Page, read: string) => page.evaluate(`unreadable.${read}`) as Promise<T>;
const until = (page: Page, test: string, timeout = 30_000) => page.waitForFunction(`unreadable.${test}`, null, { timeout });
async function assertVerdictFits(page: Page, width: number, surface: string): Promise<void> {
  const metrics = await page.evaluate(() => {
    const verdict = document.querySelector<HTMLElement>('.verdict')!;
    const range = document.createRange();
    range.selectNodeContents(verdict);
    return {
      pageWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      verdictWidth: verdict.clientWidth,
      verdictScrollWidth: verdict.scrollWidth,
      fontSize: Number.parseFloat(getComputedStyle(verdict).fontSize),
      letterSpacing: getComputedStyle(verdict).letterSpacing,
      textWidth: range.getBoundingClientRect().width,
    };
  });
  assert.ok(metrics.pageWidth <= metrics.clientWidth && metrics.verdictScrollWidth <= metrics.verdictWidth, `Unreadable verdict scrolls sideways on ${surface} at ${width}px: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.fontSize >= width * 0.078, `Unreadable verdict is too small on ${surface} at ${width}px: ${JSON.stringify(metrics)}`);
  assert.equal(metrics.letterSpacing, 'normal', `Unreadable verdict has squeezed lettering on ${surface} at ${width}px`);
  assert.ok(metrics.textWidth >= metrics.verdictWidth * 0.7, `Unreadable verdict does not fill the space beside the face on ${surface} at ${width}px: ${JSON.stringify(metrics)}`);
}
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

  async 'a friend challenge works and stays clear of the gates at phone and booth sizes'(b, url) {
    for (const [width, height] of [[390, 844], [1600, 900]] as const) {
      const ctx = await b.newContext({ viewport: { width, height }, ...(width === 390 ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addInitScript(() => {
        const app = window as Window & { copied?: string; blockCopy?: boolean };
        app.copied = '';
        app.blockCopy = false;
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async (text: string) => { if (app.blockCopy) throw new DOMException('blocked', 'NotAllowedError'); app.copied = text; } },
        });
      });
      const damaged = await open(ctx, `${url}/report.html#damaged`);
      assert.match((await damaged.textContent('#card'))!, /no complete report/);
      assert.equal((await damaged.textContent('.play-link a'))?.trim(), 'Play Unreadable');
      await damaged.close();

      const phone = await open(ctx, `${url}/report.html#${challengeCard}`);
      assert.equal(await phone.textContent('.points'), challengePoints);
      assert.equal(await phone.textContent('.challenge-button'), `Beat KAI's ${challengePoints}`);
      assert.equal(await phone.getAttribute('.challenge-button', 'href'), `/#${challengeCard}`);
      await phone.click('#share');
      await phone.waitForFunction(() => document.getElementById('share-status')?.textContent === 'Link copied');
      assert.equal(await phone.evaluate(() => (window as Window & { copied?: string }).copied), `${url}/report.html#${challengeCard}`);

      await phone.evaluate(() => { (window as Window & { blockCopy?: boolean }).blockCopy = true; });
      await phone.click('#share');
      await phone.waitForFunction(() => !(document.getElementById('share-url') as HTMLTextAreaElement).hidden);
      assert.equal(await phone.locator('#share-url').inputValue(), `${url}/report.html#${challengeCard}`);
      await phone.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('closed', 'AbortError'); } }));
      await phone.click('#share');
      assert.equal(await phone.locator('#share-status').isVisible(), false, 'closing the share sheet is not shown as an error');
      assert.equal(await phone.locator('#share-url').isVisible(), false);

      await phone.click('.challenge-button');
      await phone.waitForFunction(() => location.pathname === '/' && location.hash.length > 1);
      await phone.waitForFunction(() => 'unreadable' in window);
      await until(phone, 'screen === "title"');
      assert.equal(await phone.textContent('#says'), `Can you beat KAI's ${challengePoints} points?`);
      await phone.evaluate((card) => { location.hash = card; }, secondChallengeCard);
      await phone.waitForFunction((name) => document.getElementById('says')?.textContent?.startsWith(`Can you beat ${name}'s`), 'MIA');
      await phone.evaluate((card) => { location.hash = card; }, challengeCard);
      await phone.waitForFunction(() => document.getElementById('says')?.textContent?.startsWith("Can you beat KAI's"));
      const titleText = await phone.locator('#says').boundingBox();
      assert.ok(titleText);
      for (const selector of ['.logo', '.start', '.today', '#title nav']) {
        const other = phone.locator(selector);
        if (!(await other.isVisible())) continue;
        const box = await other.boundingBox();
        assert.ok(box);
        assert.ok(titleText.x + titleText.width <= box.x || box.x + box.width <= titleText.x || titleText.y + titleText.height <= box.y || box.y + box.height <= titleText.y, `challenge title overlaps ${selector} at ${width}x${height}`);
      }

      await settle(phone);
      await phone.keyboard.press('ArrowUp');
      await until(phone, 'choosing');
      assert.equal(await phone.textContent('#challenge-status'), `KAI is ${challengePoints} ahead`);
      const target = await phone.locator('#challenge-status').boundingBox();
      assert.ok(target);
      for (const selector of ['#points', '#multiplier', '#count', '.hint', '#lanes']) {
        const other = phone.locator(selector);
        if (!(await other.isVisible())) continue;
        const box = await other.boundingBox();
        assert.ok(box);
        assert.ok(target.x + target.width <= box.x || box.x + box.width <= target.x || target.y + target.height <= box.y || box.y + box.height <= target.y, `challenge target overlaps ${selector} at ${width}x${height}`);
      }
      const gates = await game(phone, 'gates') as { x: number; y: number; size: number }[][];
      for (const gate of gates.flat()) {
        if (!Number.isFinite(gate.x + gate.y + gate.size) || gate.size <= 0) continue;
        const left = gate.x - gate.size * 0.9, right = gate.x + gate.size * 0.9;
        const top = gate.y - gate.size * 1.15, bottom = gate.y + gate.size * 1.15;
        if (right < 0 || left > width || bottom < 0 || top > height) continue;
        assert.ok(target.x + target.width <= left || right <= target.x || target.y + target.height <= top || bottom <= target.y, `challenge target overlaps a gate at ${width}x${height}`);
      }

      await phone.evaluate((card) => { location.hash = card; }, secondChallengeCard);
      assert.match((await phone.textContent('#challenge-status'))!, /^KAI is /, 'the active target changed with the fragment');
      for (let round = 0; round < GAME.rounds; round++) {
        await until(phone, 'choosing');
        await phone.keyboard.press(KEYS[round % KEYS.length]!);
        await until(phone, 'choosing === false');
      }
      await until(phone, 'screen === "sign"');
      await phone.click('#sign-done');
      await until(phone, 'screen === "report"');
      const banner = phone.locator('#challenge-verdict');
      assert.equal(await banner.isVisible(), true);
      assert.match((await banner.textContent())!, /^(You beat KAI by [\d,]+!|KAI wins by [\d,]+|A tie with KAI!)$/);
      const bannerBox = await banner.boundingBox();
      const reportBox = await phone.locator('#report-body').boundingBox();
      assert.ok(bannerBox && reportBox);
      assert.ok(bannerBox.y + bannerBox.height <= reportBox.y || reportBox.y + reportBox.height <= bannerBox.y, `challenge banner overlaps the report at ${width}x${height}`);
      const resultClass = (await banner.getAttribute('class'))!.split(' ').at(-1);
      assert.ok(['win', 'tie', 'loss'].includes(resultClass!), `unexpected result style ${resultClass}`);
      assert.equal(await phone.locator('#reset-in').textContent(), '', 'challenge report has no countdown');
      assert.equal(await game(phone, 'screen'), 'report');
      const againBox = await phone.locator('#again').boundingBox();
      const returnLink = phone.locator('#challenge-return');
      const returnBox = await returnLink.boundingBox();
      assert.ok(againBox && returnBox);
      assert.ok(returnBox.height >= 44, `send button is only ${returnBox.height}px high`);
      assert.ok(againBox.x + againBox.width <= returnBox.x || returnBox.x + returnBox.width <= againBox.x || againBox.y + againBox.height <= returnBox.y || returnBox.y + returnBox.height <= againBox.y, `send button overlaps Play again at ${width}x${height}`);
      if (width === 390) assert.ok(Math.abs((againBox.y + againBox.height / 2) - (returnBox.y + returnBox.height / 2)) < 4, 'send button is not beside Play again on a phone');
      const returnUrl = new URL((await returnLink.getAttribute('href'))!, url);
      assert.equal(returnUrl.pathname, '/report.html');
      const ownRun = decodeCard(returnUrl.hash.slice(1));
      assert.ok(ownRun, 'send button does not contain a valid phone report');
      const points = await phone.textContent('#report .points');
      if (width === 390) {
        await phone.waitForTimeout(26_000);
        assert.equal(await game(phone, 'screen'), 'report', 'challenge report left by itself');
        assert.equal(await phone.locator('#reset-in').textContent(), '');
      }
      if (width === 1600) {
        for (const viewport of [{ width: 1600, height: 900 }, { width: 1366, height: 768 }]) {
          await phone.setViewportSize(viewport);
          const fit = await phone.evaluate(() => {
            const report = document.getElementById('report')!;
            const selectors = ['#challenge-verdict', '#report-body', '#again', '#challenge-return'];
            const bounds = selectors.map((selector) => {
              const { top, bottom } = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
              return { selector, top, bottom };
            });
            return { scrollHeight: report.scrollHeight, clientHeight: report.clientHeight, bounds, height: innerHeight };
          });
          assert.ok(fit.scrollHeight <= fit.clientHeight, `challenge report scrolls vertically at ${viewport.width}x${viewport.height}: ${JSON.stringify(fit)}`);
          for (const bound of fit.bounds) assert.ok(bound.top >= 0 && bound.bottom <= fit.height, `${bound.selector} is cut off at ${viewport.width}x${viewport.height}: ${JSON.stringify(bound)}`);
        }
      }
      await phone.evaluate(() => { document.querySelector('#report .verdict')!.textContent = 'Unreadable'; });
      const gameOverflow = await phone.evaluate(() => {
        const report = document.getElementById('report')!;
        return { report: report.scrollWidth <= report.clientWidth };
      });
      assert.ok(gameOverflow.report, `Unreadable verdict makes the game report scroll sideways at ${width}px: ${JSON.stringify(gameOverflow)}`);
      if (width === 390) {
        for (const verdictWidth of [360, 390, 700]) {
          await phone.setViewportSize({ width: verdictWidth, height: 844 });
          await assertVerdictFits(phone, verdictWidth, 'game report');
        }
      }

      await returnLink.evaluate((link, href) => { (link as HTMLAnchorElement).href = href; }, `${url}/report.html${returnUrl.hash}`);
      await Promise.all([phone.waitForURL(`${url}/report.html${returnUrl.hash}`), returnLink.click()]);
      assert.equal(await phone.textContent('.points'), points, 'send button opened a different report');
      await phone.click('.challenge-button');
      await until(phone, 'screen === "title"');
      assert.equal(await phone.textContent('#says'), `Can you beat AAA's ${points} points?`);
      await phone.evaluate((card) => { location.hash = card; }, secondChallengeCard);
      await phone.waitForFunction((name) => document.getElementById('says')?.textContent?.startsWith(`Can you beat ${name}'s`), 'MIA');
      await phone.evaluate(() => { location.hash = 'damaged'; });
      await phone.waitForFunction(() => document.getElementById('says')?.textContent === 'I learn how you think. Try to get past me.');
      await ctx.close();
    }
    for (const width of [360, 390, 700]) {
      const ctx = await b.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
      const report = await open(ctx, `${url}/report.html#${challengeCard}`);
      assert.equal(await report.textContent('.verdict'), 'Unreadable');
      await assertVerdictFits(report, width, 'phone report');
      await ctx.close();
    }
    return 'challenge report, send link, hash updates and verdict widths checked at requested sizes';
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

  async 'the verdict on the report is never covered by the points card'(b, url) {
    const sizes = [[1024, 768], [1280, 720], [1366, 768], [1440, 900], [1600, 900], [1920, 1080], [2560, 1440], [3840, 2160]] as const;
    const page = await open(await b.newContext(), `${url}/report.html#${challengeCard}`);
    const sheet = await page.innerHTML('#card');
    await page.goto(url);
    await settle(page);
    // The game's own report has the QR code in the points card, which makes the card wider.
    await page.evaluate((html) => {
      document.getElementById('report-body')!.innerHTML = html;
      document.querySelector('#report .sheet aside')!.insertAdjacentHTML('beforeend', '<svg class="qr" viewBox="0 0 1 1"></svg><p>Scan to keep this report on your phone.</p>');
      document.body.dataset.screen = 'report';
    }, sheet);
    const covered: string[] = [];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      covered.push(...await page.evaluate((size) => ['Unreadable', 'Hard to read', 'Easy to read', 'Open book'].filter((word) => {
        const verdict = document.querySelector('#report .verdict')!;
        verdict.textContent = word;
        const range = document.createRange();
        range.selectNodeContents(verdict);
        return range.getBoundingClientRect().right > document.querySelector('#report .sheet aside')!.getBoundingClientRect().left;
      }).map((word) => `${word} at ${size}`), `${width}x${height}`));
    }
    assert.deepEqual(covered, [], 'the points card covers the verdict');
    return sizes.map((s) => s.join('x')).join(', ');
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
