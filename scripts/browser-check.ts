/** Plays the built game in a real browser and checks timed runs, booth controls and offline pages. */
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { GAME, LESSON } from '../src/engine/config.ts';
import { decodeCard, decodeCards, encodeCard, replay } from '../src/shared/codec.ts';
import { LEVEL_IDS, type Gate } from '../src/engine/types.ts';
import { STEPS } from '../src/game/lesson.ts';
import { launch } from './browser.ts';
import { emptyWorld, SHOWN, worldDay } from '../src/online/world.ts';
import { memoryStore } from '../src/online/server.ts';
import { serveGame } from './server.ts';

const KEYS = ['ArrowLeft', 'ArrowUp', 'ArrowRight'];
const problems: string[] = [];
const contexts = new Set<BrowserContext>();
const challengeRounds = replay(Array.from({ length: GAME.rounds }, (_, i) => ({ choice: (i % 3) as Gate, guess: ((i + 1) % 3) as Gate, coin: ((i + 2) % 3) as Gate, big: false })));
const challengeCard = encodeCard({
  level: 'castle',
  name: 'KAI',
  day: '2026-12-25',
  rounds: challengeRounds,
});
const heistChallengeCard = encodeCard({ level: 'heist', name: 'KAI', day: '2026-12-25', rounds: challengeRounds });
const secondChallengeCard = encodeCard({ level: 'castle', name: 'MIA', day: '2026-12-25', rounds: challengeRounds });
const challengePoints = decodeCard(challengeCard)!.rounds.reduce((sum, round) => sum + round.points, 0).toLocaleString('en');

/** Presses "skip" whenever the first-time lesson comes up, like a visitor who knows the game. */
const skipLesson = () => { setInterval(() => {
  if ((window as unknown as { unreadable?: { screen: string } }).unreadable?.screen === 'lesson') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true }));
}, 40); };
async function open(ctx: BrowserContext, url: string, lesson = false): Promise<Page> {
  contexts.add(ctx);
  const page = await ctx.newPage();
  if (!lesson) await page.addInitScript(skipLesson);
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text()) && problems.push(m.text()));
  await page.goto(url);
  return page;
}
function pageErrors(page: Page): void {
  page.on('pageerror', (error) => problems.push(error.message));
}
const game = <T>(page: Page, read: string) => page.evaluate(`unreadable.${read}`) as Promise<T>;
function boardWithChampions() {
  const store = memoryStore(), world = emptyWorld(worldDay(Date.now()));
  for (const [i, level] of LEVEL_IDS.entries()) world.champions[level] = { name: 'ACE', points: 48_000 + i * 100, day: world.day };
  store.world = world;
  return store;
}
function titleBoxes(page: Page) {
  return page.evaluate(() => {
    const bubble = document.querySelector<HTMLElement>('.says')!, bubbleRect = bubble.getBoundingClientRect();
    const pseudo = getComputedStyle(bubble, '::before');
    const rect = (element: Element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    const left = bubbleRect.left + parseFloat(pseudo.left), top = bubbleRect.top + parseFloat(pseudo.top);
    const width = parseFloat(pseudo.width), height = parseFloat(pseudo.height);
    return {
      bubble: rect(bubble),
      tail: { left, right: left + width, top, bottom: top + height },
      logoFont: parseFloat(getComputedStyle(document.querySelector<HTMLElement>('#title .logo')!).fontSize),
      logoLines: [...document.querySelectorAll<HTMLElement>('#title .logo > span')].map((line, index) => ({ line: index + 1, ...rect(line) })),
      heads: [...document.querySelectorAll<HTMLImageElement>('#games .hunter')].map((head) => ({
        level: head.closest('button')!.dataset.level!,
        ...rect(head),
      })).filter(({ left, right, top, bottom }) => right > left && bottom > top),
    };
  });
}
/** The game appears once its characters have loaded, so it may not be there yet. */
const until = (page: Page, test: string, timeout = 30_000) => page.waitForFunction(`window.unreadable && (unreadable.${test})`, null, { timeout }).catch(standstill(page, test));

/** What a page was doing when nothing happened for too long: a slow computer, a graphics chip that gave up, or a game that is really stuck. */
const standstill = (page: Page, wanted: string) => async (error: Error): Promise<never> => {
  const state = await Promise.race([
    page.evaluate(async () => {
      const api = (window as unknown as Partial<HarnessWindow>).unreadable, from = performance.now();
      let frames = 0;
      const count = () => { frames++; requestAnimationFrame(count); };
      requestAnimationFrame(count);
      await new Promise((r) => setTimeout(r, 1000));
      return JSON.stringify({
        screen: api?.screen, choosing: api?.choosing, way: api?.way, rounds: api?.rounds,
        loading: 'loading' in document.body.dataset,
        boxes: [...document.querySelectorAll('dialog[open]')].map((box) => box.id),
        lost: [...document.querySelectorAll('canvas')].some((canvas) => canvas.getContext('webgl2')?.isContextLost()),
        fps: Math.round(frames * 1000 / (performance.now() - from)),
      });
    }),
    new Promise<string>((r) => setTimeout(() => r('the page does not answer'), 8000)),
  ]).catch(String);
  throw new Error(`${error.message} Waited for ${wanted}, found ${state}`);
};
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

type PressGate = (gate: Gate) => Promise<void>;
interface PilotResult { hands: number; dodged: number; caught: number; choices: number }
interface HarnessApi {
  choosing: boolean;
  way: Gate | null;
  rounds: number;
  points: number;
  clock: number;
  screen: string;
  bigStrokes: number;
  hand: { x: number; y: number; width: number; height: number } | null;
  gates: { x: number; y: number; size: number }[][];
}
interface HarnessWindow extends Window { unreadable: HarnessApi }
interface SoundProbeWindow extends Window {
  soundProbe?: { context?: AudioContext; starts: { state: AudioContextState; offset?: number }[] };
}

async function watchSound(context: BrowserContext, denyResume = false): Promise<void> {
  await context.addInitScript((blocked) => {
    localStorage.setItem('unreadable.taught', 'yes');
    const probe = { starts: [] as { state: AudioContextState; offset?: number }[], context: undefined as AudioContext | undefined };
    (window as unknown as SoundProbeWindow).soundProbe = probe;
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options?: AudioContextOptions) {
        super(options);
        probe.context = this;
        if (blocked) {
          this.resume = () => Promise.reject(new DOMException('Autoplay is locked', 'NotAllowedError'));
          void this.suspend();
        }
      }
      override createBufferSource(): AudioBufferSourceNode {
        const source = super.createBufferSource(), start = source.start.bind(source);
        source.start = ((when?: number, offset?: number, duration?: number) => {
          probe.starts.push({ state: this.state, ...(offset === undefined ? {} : { offset }) });
          start(when ?? 0, offset, duration);
        }) as typeof source.start;
        return source;
      }
    };
  }, denyResume);
}

/** Makes blind choices, then follows the green-way signal after a human-like wait. */
async function pilotRun(page: Page, pressGate: PressGate): Promise<PilotResult> {
  const result: PilotResult = { hands: 0, dodged: 0, caught: 0, choices: 0 };
  const deadline = Date.now() + 180_000;
  let handledHand = false;
  let chosen: Gate = 1;
  while (await game(page, 'screen') === 'play') {
    assert.ok(Date.now() < deadline, 'the timed run did not finish');
    const state = await page.evaluate(() => {
      const api = (window as unknown as HarnessWindow).unreadable;
      return { choosing: api.choosing, way: api.way, rounds: api.rounds, screen: api.screen };
    });
    if (state.choosing) {
      handledHand = false;
      const privateState = await page.evaluate(() => {
        const api = (window as unknown as HarnessWindow).unreadable as unknown as Record<string, unknown>;
        return { way: api.way, guess: 'guess' in api, markedGuess: document.querySelector('#guess, .guess, [data-guess], [data-way]') !== null };
      });
      assert.deepEqual(privateState, { way: null, guess: false, markedGuess: false }, 'the locked gate or green way leaked while choosing');
      chosen = Math.floor(Math.random() * 3) as Gate;
      await pressGate(chosen);
      result.choices++;
    } else if (state.way !== null) {
      if (handledHand) {
        await page.waitForFunction(() => {
          const api = (window as unknown as HarnessWindow).unreadable;
          return api.screen !== 'play' || api.choosing || api.way === null;
        }, null, { timeout: 5000 });
        continue;
      }
      handledHand = true;
      result.hands++;
      await page.waitForTimeout((0.36 + Math.random() * 0.24) * 1000);
      const way = await game<Gate | null>(page, 'way');
      if (way === null) continue;
      const shut = otherGate(way, chosen);
      const before = state.rounds;
      await pressGate(Math.random() < 1 / 8 ? shut : way);
      await page.waitForFunction((rounds) => (window as unknown as HarnessWindow).unreadable.rounds > rounds, before, { timeout: 5000 });
      const outcome = await page.textContent('#verdict');
      if (outcome === 'Dodged!') result.dodged++;
      else result.caught++;
    } else {
      handledHand = false;
      await page.waitForFunction(() => {
        const api = (window as unknown as HarnessWindow).unreadable;
        return api.screen !== 'play' || api.choosing || api.way !== null;
      }, null, { timeout: 7000 }).catch(standstill(page, 'the next wall or a hand'));
    }
  }
  return result;
}

/** Plays until a hand comes out. `choice` is the key that was really pressed at that wall. */
async function nextHand(page: Page): Promise<{ way: Gate; choice: Gate; rounds: number; clock: number }> {
  const deadline = Date.now() + 30_000;
  let gate = 0, choice: Gate = 0;
  while (Date.now() < deadline && await game(page, 'screen') === 'play') {
    const state = await page.evaluate(() => {
      const api = (window as unknown as HarnessWindow).unreadable;
      return { choosing: api.choosing, way: api.way, rounds: api.rounds, clock: api.clock };
    });
    if (state.way !== null) return { way: state.way as Gate, choice, rounds: state.rounds, clock: state.clock };
    if (state.choosing) {
      choice = (gate++ % KEYS.length) as Gate;
      await page.keyboard.press(KEYS[choice]!);
      // One press per wall, or the remembered choice would be a later one.
      await until(page, 'choosing === false', 5000);
    }
    else await page.waitForFunction(() => {
      const api = (window as unknown as HarnessWindow).unreadable;
      return api.screen !== 'play' || api.choosing || api.way !== null;
    }, null, { timeout: 7000 }).catch(() => undefined);
  }
  throw new Error('no guarded gate appeared during the timed run');
}

const otherGate = (a: Gate, b: Gate) => (3 - a - b) as Gate;

async function touchAreas(page: Page, selector: string, modal?: { id: string; scroll?: string }): Promise<{ name: string; width: number; height: number; own: boolean }[]> {
  return page.evaluate(({ query, modal }) => {
    const dialog = modal ? document.getElementById(modal.id) as HTMLDialogElement : null;
    const opened = !!dialog && !dialog.open;
    if (opened) dialog!.showModal();
    if (modal?.scroll) document.querySelector(modal.scroll)?.scrollIntoView({ block: 'center' });
    const areas = [...document.querySelectorAll<HTMLElement>(query)]
    .filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
    .map((element) => {
      const rect = element.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const receives = (px: number, py: number) => {
        const at = document.elementFromPoint(px, py);
        return !!at && (at === element || element.contains(at));
      };
      const span = (dx: number, dy: number) => {
        if (receives(x + dx * 22, y + dy * 22)) return 22;
        let inside = 0, outside = 22;
        while (outside - inside > 1) {
          const middle = Math.ceil((inside + outside) / 2);
          if (receives(x + dx * middle, y + dy * middle)) inside = middle;
          else outside = middle;
        }
        return inside;
      };
      return {
        name: element.id || element.getAttribute('aria-label') || element.textContent?.trim().replace(/\s+/g, ' ') || element.tagName.toLowerCase(),
        width: 1 + span(-1, 0) + span(1, 0),
        height: 1 + span(0, -1) + span(0, 1),
        // What shows of a button belongs to it alone, nearly up to its corners. The start button is never quite straight.
        own: [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([dx, dy]) => receives(x + dx! * (element.offsetWidth / 2 - 5), y + dy! * (element.offsetHeight / 2 - 5))),
      };
    });
    if (opened) dialog!.close();
    return areas;
  }, { query: selector, modal });
}

function touchAreaProblems(areas: Awaited<ReturnType<typeof touchAreas>>, screen: string, width: number, height: number): string[] {
  // A phone on its side has no room for more under the title. 24 is the least that the accessibility guidelines ask for.
  const least = screen === 'title' && height < 560 ? 24 : 44;
  const issues = areas.filter((area) => area.width < 44 || area.height < least)
    .map((area) => `${screen} ${area.name} at ${width}x${height} is ${area.width}x${area.height} CSS px by elementFromPoint`);
  issues.push(...areas.filter((area) => !area.own).map((area) => `${screen} ${area.name} at ${width}x${height} is partly covered by another button`));
  return issues;
}

const checks: Record<string, (b: Browser, url: string) => Promise<string>> = {
  async 'every button outside a run is easy to hit on a phone, and every link answers to a mouse'(b, url) {
    const sizes = [[390, 844], [360, 740], [844, 390], [640, 360]] as const;
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await open(ctx, url);
    await until(page, 'screen === "title"');
    await page.evaluate(() => document.fonts.ready);
    const issues: string[] = [], readings: string[] = [];
    const screenshots = process.env.CHECK_SCREENSHOTS;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const state of ['title', 'end', 'sign', 'report'] as const) {
        await page.evaluate((screen) => {
          document.body.dataset.screen = screen;
          if (screen === 'title') {
            // The player here holds the record and has already added an account, so both links show.
            const link = document.getElementById('champion-link')!, edit = document.getElementById('champion-edit')!;
            document.getElementById('champion-points')!.textContent = '48,150';
            document.getElementById('champion-name')!.textContent = 'by KAI';
            link.textContent = '@kai';
            edit.textContent = 'Change';
            document.getElementById('champion')!.hidden = link.hidden = edit.hidden = false;
          } else if (screen === 'end') {
            document.getElementById('end-points')!.textContent = '24,800';
            document.getElementById('end-best')!.textContent = 'Your first score here';
            document.getElementById('end-facts')!.innerHTML = '<div><dt>Hands dodged</dt><dd>3 of 5</dd></div>';
            document.getElementById('others')!.innerHTML = '<button type="button">Play The Heist</button><button type="button">Play The Storm</button>';
          } else if (screen === 'sign') {
            document.getElementById('sign-points')!.textContent = '24,800';
            document.getElementById('sign-place')!.textContent = '1st today in The Castle. Leave your letters.';
            document.getElementById('letters')!.innerHTML = [0, 1, 2].map((letter) => `<div><button type="button" aria-label="Next letter">▲</button><span>${String.fromCharCode(75 + letter)}</span><button type="button" aria-label="Previous letter">▼</button></div>`).join('');
          } else if (screen === 'report') {
            const send = document.getElementById('challenge-return')!;
            send.hidden = false;
            send.textContent = 'Share my report';
            document.getElementById('report-body')!.innerHTML = '<nav class="views" aria-label="Which runs"><button type="button" data-run="all">All runs</button><button type="button" data-run="0">Latest run</button></nav>';
          }
          for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
        }, state);
        const gameSelector: Record<typeof state, string> = {
          title: '#games button, #start, #title nav :is(button, a), #champion button, #champion a',
          end: '#end .end-actions button, body[data-screen="end"] #leave',
          sign: '#letters button, .sign-actions button, body[data-screen="sign"] #leave',
          report: '#report .report-actions button, #report .report-actions a, #report-body [data-run]',
        };
        const areas = await touchAreas(page, gameSelector[state]);
        if (!areas.length) issues.push(`${state} has no visible controls at ${width}x${height}`);
        issues.push(...touchAreaProblems(areas, state, width, height));
        readings.push(`${state} ${width}x${height}: ${areas.map(({ name, width: w, height: h }) => `${name} ${w}x${h}`).join(', ')}`);
        if (screenshots && (width === 390 || width === 360)) await page.screenshot({ path: `${screenshots}-${state}-${width}x${height}.png` });
      }

      const accountNetworks = await touchAreas(page, '#claim .networks label', { id: 'claim', scroll: '#claim .networks' });
      if (!accountNetworks.length) issues.push(`account box has no visible account choices at ${width}x${height}`);
      issues.push(...touchAreaProblems(accountNetworks, 'account', width, height));
      const accountActions = await touchAreas(page, '#claim .claim-actions button', { id: 'claim', scroll: '#claim .claim-actions' });
      if (!accountActions.length) issues.push(`account box has no visible actions at ${width}x${height}`);
      issues.push(...touchAreaProblems(accountActions, 'account', width, height));

      const staff = await touchAreas(page, '#staff button', { id: 'staff' });
      if (!staff.length) issues.push(`staff settings have no visible controls at ${width}x${height}`);
      issues.push(...touchAreaProblems(staff, 'staff', width, height));

      const crowd = await open(ctx, `${url}/crowd.html`);
      await crowd.setViewportSize({ width, height });
      const full = await touchAreas(crowd, '#full');
      issues.push(...touchAreaProblems(full, 'crowd fullscreen', width, height));
      if (!full.length) issues.push(`crowd screen has no fullscreen control at ${width}x${height}`);
      await crowd.close();

      const report = await open(ctx, `${url}/report.html#${challengeCard}.${heistChallengeCard}`);
      await report.setViewportSize({ width, height });
      if (screenshots && (width === 390 || width === 360)) await report.screenshot({ path: `${screenshots}-report-page-${width}x${height}.png` });
      await report.locator('.views').scrollIntoViewIfNeeded();
      const reportTabs = await touchAreas(report, '.views button');
      if (!reportTabs.length) issues.push(`report.html has no visible run tabs at ${width}x${height}`);
      issues.push(...touchAreaProblems(reportTabs, 'report tabs', width, height));
      await report.locator('.runs').scrollIntoViewIfNeeded();
      const reportRuns = await touchAreas(report, '.runs button');
      if (!reportRuns.length) issues.push(`report.html has no visible run buttons at ${width}x${height}`);
      issues.push(...touchAreaProblems(reportRuns, 'report runs', width, height));
      await report.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const reportLinks = await touchAreas(report, '#play-link a, #play-link button');
      if (!reportLinks.length) issues.push(`report.html has no visible report actions at ${width}x${height}`);
      issues.push(...touchAreaProblems(reportLinks, 'report actions', width, height));
      await report.close();
    }
    const desk = await open(await b.newContext({ viewport: { width: 1366, height: 768 } }), url);
    await settle(desk);
    await desk.click('#guide', { timeout: 3000 });
    await desk.waitForURL('**/how-to-play.html');
    assert.deepEqual(issues, [], issues.join('\n'));
    return readings.filter((line) => line.includes('390x844') || line.includes('360x740')).join('; ');
  },

  async 'a notch and a home bar cover nothing that is read or pressed'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    const page = await open(ctx, url, true), cdp = await ctx.newCDPSession(page), covered: string[] = [];
    await until(page, 'screen === "title"');
    await settle(page);

    // The clock beside the face, the sign and the flying points belong to the picture, and the picture does not move aside.
    await page.locator('#start').tap();
    await until(page, 'screen === "lesson"');
    const staysPut = async (id: string) => {
      const { flat, notched } = await page.evaluate((name) => {
        const root = document.documentElement.style, middle = () => { const r = document.getElementById(name)!.getBoundingClientRect(); return r.width && Math.round(r.left + r.width / 2); };
        const flat = middle();
        for (const side of ['left', 'right']) root.setProperty(`--safe-${side}`, '59px');
        const notched = middle();
        for (const side of ['left', 'right']) root.removeProperty(`--safe-${side}`);
        return { flat, notched };
      }, id);
      assert.ok(flat > 0, `#${id} is not on the screen`);
      assert.equal(notched, flat, `a notch moves #${id} away from its place in the picture`);
    };
    await page.waitForFunction(() => !document.getElementById('tag')!.hidden);
    await staysPut('tag');
    await page.locator('#skip').tap();
    await until(page, 'screen === "play"');
    await staysPut('clock-block');
    for (let wall = 0; wall < 8 && !await page.evaluate(() => document.getElementById('gain')!.style.left); wall++) {
      await until(page, 'choosing');
      await page.touchscreen.tap([130, 426, 720][wall % 3]!, 236);
      await page.waitForTimeout(700);
    }
    await staysPut('gain');
    await page.reload();
    await until(page, 'screen === "title"');

    const phones = [
      { width: 852, height: 393, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
      { width: 393, height: 852, insets: { top: 47, right: 0, bottom: 34, left: 0 } },
    ];
    for (const { width, height, insets } of phones) {
      await page.setViewportSize({ width, height });
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
      for (const screen of ['title', 'play', 'lesson', 'end', 'sign', 'report']) {
        await page.evaluate((next) => {
          const say = (id: string, text: string) => { const element = document.getElementById(id)!; element.textContent = text; element.hidden = false; };
          document.body.dataset.screen = next;
          say('champion-points', '48,150');
          document.getElementById('champion')!.hidden = false;
          say('verdict', 'Got you!');
          say('scribble', 'too early, wait for green');
          document.getElementById('call')!.className = next === 'play' ? 'on caught' : '';
          say('end-points', '24,800');
          say('end-habit', 'I guessed your gate 12 of 20 times.');
          say('sign-points', '24,800');
          document.getElementById('report-body')!.style.height = '1600px';
          const report = document.getElementById('report')!;
          report.scrollTop = report.scrollHeight;
        }, screen);
        // The red card swings in from a larger size. A busy computer needs longer for that, so wait for its end and not for a time.
        await page.evaluate(async () => {
          await new Promise((next) => { requestAnimationFrame(() => requestAnimationFrame(next)); });
          await Promise.all(document.getElementById('call')!.getAnimations({ subtree: true }).map((swing) => swing.finished.catch(() => null)));
        });
        covered.push(...await page.evaluate(({ where, safe }) => [...document.querySelectorAll<HTMLElement>('main > section :is(button, a, h1, h2, p, dl, #count, #call, #lanes, #champion), #leave')].flatMap((element) => {
          const box = element.getBoundingClientRect();
          if (!box.width || !box.height || element.closest('#report-body')) return [];
          const over = { left: safe.left - box.left, top: safe.top - box.top, right: box.right - innerWidth + safe.right, bottom: box.bottom - innerHeight + safe.bottom };
          return Object.entries(over).filter(([, by]) => by > 1).map(([side, by]) => `${where}: ${element.id || element.textContent!.trim().slice(0, 20)} is ${Math.round(by)} px too far ${side}`);
        }), { where: `${screen} at ${width}x${height}`, safe: insets }));
      }
    }
    assert.deepEqual(covered, []);
    return 'title, run, lesson, end, letters and report on a phone held both ways; clock, sign and points stay at their place in the picture';
  },

  async 'full screen controls are hidden where page fullscreen is unavailable'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: undefined });
      Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: undefined });
    });
    const page = await open(ctx, url);
    await until(page, 'screen === "title"');
    const gameButton = page.locator('[data-do="fullscreen"]');
    assert.ok(await gameButton.evaluate((element) => (element as HTMLButtonElement).hidden), 'the stand fullscreen button lacks its hidden attribute');
    const crowd = await open(ctx, `${url}/crowd.html`);
    const crowdButton = crowd.locator('#full');
    await crowdButton.waitFor({ state: 'attached' });
    assert.ok(await crowdButton.evaluate((element) => (element as HTMLButtonElement).hidden), 'the crowd fullscreen button lacks its hidden attribute');
    await crowd.close();
    return 'stand and crowd fullscreen controls use hidden when the page API is absent';
  },

  async 'focus follows the end, letters and report without scrolling'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await open(ctx, `${url}/?soak&speed=20`);
    // At this speed a screen may last one frame only, so the page itself looks at each one when it comes up.
    await page.evaluate(() => {
      const seen: Record<string, unknown> = {};
      Object.assign(window, { focusSeen: seen });
      const look = () => {
        const id = (window as unknown as Partial<HarnessWindow>).unreadable?.screen ?? '', section = document.getElementById(id);
        if (section && !(id in seen)) {
          seen[id] = {
            focused: document.activeElement === section,
            tabIndex: section.getAttribute('tabindex'),
            name: section.getAttribute('aria-label') || section.getAttribute('aria-labelledby'),
            outline: getComputedStyle(section).outlineStyle,
            scrollY: window.scrollY,
          };
        }
        requestAnimationFrame(look);
      };
      look();
    });
    for (const [id, name] of [['end', 'Run results'], ['sign', 'sign-place'], ['report', 'Your report']]) {
      const result = await page.waitForFunction((screen) => (window as unknown as { focusSeen: Record<string, unknown> }).focusSeen[screen!], id, { timeout: 60_000 });
      assert.deepEqual(await result.jsonValue(), { focused: true, tabIndex: '-1', name, outline: 'none', scrollY: 0 }, `focus did not move to #${id} without scrolling`);
    }
    assert.equal(await page.getAttribute('#claim', 'aria-labelledby'), 'claim-title', 'the account box needs its heading as its name');
    assert.equal(await page.getAttribute('#staff', 'aria-labelledby'), 'staff-title', 'staff settings need their heading as a name');
    return 'the end, the letters and the report receive named focus without moving the page';
  },

  async 'how-to-play intro text contrasts with every pixel behind it'(b, url) {
    const sizes = [[1366, 768], [390, 844]] as const;
    const context = await b.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] } });
    try {
      const page = await open(context, `${url}/how-to-play.html`);
      const readings: { area: number[]; darkest: { rgb: number[]; luminance: number }; lightest: { rgb: number[]; luminance: number }; worst: number }[] = [];
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => document.fonts.ready);
        if (process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-${width}x${height}.png` });
        const region = await page.evaluate(() => {
          const intro = document.querySelectorAll<HTMLElement>('header > p')[1]!;
          const { x, y, width, height } = intro.getBoundingClientRect();
          const foreground = getComputedStyle(intro).color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
          intro.style.color = 'transparent';
          return { x, y, width, height, foreground };
        });
        if (process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-${width}x${height}-hidden.png` });
        const screenshot = await page.screenshot();
        readings.push(await page.evaluate(async ({ data, box }) => {
          const image = new Image();
          await new Promise<void>((resolve, reject) => {
            image.onload = () => resolve();
            image.onerror = () => reject(new Error('could not read screenshot'));
            image.src = data;
          });
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d', { willReadFrequently: true })!;
          context.drawImage(image, 0, 0);
          const x0 = Math.max(0, Math.ceil(box.x)), x1 = Math.min(canvas.width, Math.floor(box.x + box.width));
          const y0 = Math.max(0, Math.ceil(box.y)), y1 = Math.min(canvas.height, Math.floor(box.y + box.height));
          const pixels = context.getImageData(x0, y0, x1 - x0, y1 - y0).data;
          const luminance = (rgb: number[]) => rgb.map((channel) => {
            const value = channel / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
          }).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i]!, 0);
          let darkest = { rgb: [0, 0, 0], luminance: Infinity }, lightest = { rgb: [0, 0, 0], luminance: -Infinity };
          for (let i = 0; i < pixels.length; i += 4) {
            const rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!], value = luminance(rgb);
            if (value < darkest.luminance) darkest = { rgb, luminance: value };
            if (value > lightest.luminance) lightest = { rgb, luminance: value };
          }
          const ink = luminance(box.foreground);
          const contrast = (background: number) => (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05);
          return { area: [x0, y0, x1, y1], darkest, lightest, worst: Math.min(contrast(darkest.luminance), contrast(lightest.luminance)) };
        }, { data: `data:image/png;base64,${screenshot.toString('base64')}`, box: region }));
        await page.evaluate(() => { document.querySelector<HTMLElement>('header > p:nth-of-type(2)')!.style.color = ''; });
      }
      const describe = ({ area, darkest, lightest, worst }: (typeof readings)[number], [width, height]: readonly [number, number]) => {
        const hex = (rgb: number[]) => `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
        return `${width}x${height}: area ${area.join(',')}, darkest ${hex(darkest.rgb)} (L ${darkest.luminance.toFixed(3)}), lightest ${hex(lightest.rgb)} (L ${lightest.luminance.toFixed(3)}), contrast ${worst.toFixed(2)}:1`;
      };
      assert.ok(readings.every(({ worst }) => worst >= 4.5), `intro text falls below 4.5:1: ${readings.map((reading, i) => describe(reading, sizes[i]!)).join('; ')}`);
      return readings.map((reading, i) => describe(reading, sizes[i]!)).join('; ');
    } finally {
      await context.close();
    }
  },

  async 'a full run, the crowd screen and a clean reset'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const crowd = await open(ctx, `${url}/crowd.html`);
    await crowd.evaluate(() => {
      const heard: unknown[] = [];
      Object.assign(window, { heard });
      new BroadcastChannel('unreadable').onmessage = (e) => heard.push(e.data);
    });
    const page = await open(ctx, `${url}/?booth`);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    const pilot = await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
    await until(page, 'screen === "end"');
    const run = { points: await game<number>(page, 'points'), rounds: await game<number>(page, 'rounds') };
    await settle(page);
    await page.waitForFunction((n) => document.getElementById('end-points')!.textContent === n, run.points.toLocaleString('en'));
    assert.equal(await page.textContent('#end-best'), 'Your first score here');
    assert.ok(await page.locator('#end-first').isVisible(), 'the first score of the day is not announced');
    const facts = await page.locator('#end-facts dd').allTextContents();
    assert.match(facts[0]!, new RegExp(`^${pilot.dodged} of \\d+$`));
    assert.match(facts[1]!, /^0\.\d\d s$/);
    await page.keyboard.press('ArrowLeft');
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.keyboard.type('KAI');
    await page.click('#letters button[data-turn="0,1"]');
    await page.click('#letters button[data-turn="0,-1"]');
    await page.locator('#letters button[data-turn="0,-1"]').focus();
    await page.keyboard.press('Enter');
    await until(page, 'screen === "report"');

    const points = await page.textContent('#report .points');
    assert.match((await page.textContent('#report .who'))!, /KAI/);
    assert.equal(await crowd.textContent('#board .who'), 'KAI');
    assert.equal(await crowd.textContent('#board li span:last-child'), points);

    const heard = (await crowd.evaluate('heard')) as { type: string; round?: number }[];
    const opens = heard.filter((m) => m.type === 'open');
    assert.ok(opens.length > 10, `the timed bot only opened ${opens.length} walls`);
    // Every finished wall reached the crowd. When the clock runs out in front of an open wall, that wall has no result.
    const reveals = heard.filter((m) => m.type === 'reveal').length;
    assert.equal(reveals, run.rounds, 'a finished wall never reached the crowd screen');
    assert.ok(opens.length - reveals === 0 || opens.length - reveals === 1, `${opens.length} walls opened, ${reveals} finished`);
    for (const m of opens) assert.ok(!('guess' in m), 'the guess reached the crowd before the choice');
    assert.ok(pilot.hands >= 3, `the pilot only saw ${pilot.hands} hands`);
    assert.ok(pilot.dodged > pilot.hands / 2, `the pilot dodged ${pilot.dodged} of ${pilot.hands} hands`);

    const card = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('unreadable.board2.'))!;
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
    assert.deepEqual([await page.locator('#who').isVisible(), await page.locator('#my-report').isVisible()], [false, false], 'the next visitor sees the last one');
    assert.equal(await page.evaluate(() => Object.keys(sessionStorage).length), 0, 'a booth keeps something of the last visitor');
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.includes('board') && !k.includes('sound'))), [], 'a booth keeps something of the last visitor');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.textContent('#points'), '0');
    assert.equal(await page.textContent('#multiplier'), '');
    return `simulated pilot dodged ${pilot.dodged}/${pilot.hands} hands; ${points} points matched both screens and the scanned QR code`;
  },

  async 'Enter on the sign skip button refuses the run'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), `${url}/?booth`);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
    await until(page, 'screen === "end"');
    await settle(page);
    await page.click('#end-sign');
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.locator('#leave').focus();
    await page.keyboard.press('Enter');
    assert.equal(await game(page, 'screen'), 'end', 'Enter on the focused corner cross signed instead of going back');
    await page.click('#end-sign');
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.locator('#sign-skip').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => ['title', 'report'].includes((window as unknown as HarnessWindow).unreadable?.screen));
    assert.equal(await game(page, 'screen'), 'title', 'Enter on “Don’t save it” signed and saved the run');
    return 'Enter on the focused refusal button leaves the score unsigned';
  },

  async 'typing and moving on the sign extends its booth timer'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), `${url}/?booth`);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
    await until(page, 'screen === "end"');
    await settle(page);
    await page.click('#end-sign');
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.waitForTimeout(20_000);
    await page.keyboard.press('k');
    await page.waitForTimeout(6_000);
    assert.equal(await game(page, 'screen'), 'sign', 'typing a letter did not extend the sign timer');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(16_000);
    assert.equal(await game(page, 'screen'), 'sign', 'moving to the next letter did not extend the sign timer');
    return 'typing and moving on the sign keep the booth open';
  },

  async 'a challenge report resets at a touch-screen booth'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), `${url}/?booth#${challengeCard}`);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
    await until(page, 'screen === "end"');
    await settle(page);
    await page.click('#end-sign');
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.click('#sign-done');
    await until(page, 'screen === "report"');
    const problems: string[] = [];
    if (await page.locator('#challenge-return').isVisible()) problems.push('the stand offers a report link instead of using its QR code');
    const qr = page.locator('#report svg.qr'), qrVisible = await qr.isVisible(), qrBox = qrVisible ? await qr.boundingBox() : null;
    if (!qrBox || qrBox.width < 96 || qrBox.height < 96 || qrBox.x < 0 || qrBox.y < 0 || qrBox.x + qrBox.width > 390 || qrBox.y + qrBox.height > 844) problems.push(`the report QR is not visible on the phone stand: ${JSON.stringify(qrBox)}`);
    await page.evaluate(() => document.body.removeAttribute('data-booth'));
    if (await qr.isVisible()) problems.push('the report QR is visible on a personal phone');
    await page.evaluate(() => document.body.setAttribute('data-booth', ''));
    if (!(await qr.isVisible())) problems.push('the report QR did not return on the stand');
    // A slow computer runs the game's clock slower than the one on the wall, so wait for the words and not for a time.
    await page.waitForFunction(() => document.getElementById('reset-in')?.textContent?.startsWith('Next player in'), undefined, { timeout: 90_000 }).catch(() => problems.push('the challenge report has no booth countdown'));
    await until(page, 'screen === "title"', 40_000).catch(() => problems.push('the challenge report did not reset for the next visitor'));
    assert.equal(problems.length, 0, problems.join('; '));
    return 'challenge report link, phone-stand QR, personal-phone QR, countdown and visitor reset checked';
  },

  async 'short landscape crowd boards can scroll without changing other layouts'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 844, height: 390 } });
    await ctx.addInitScript(() => {
      const now = Date.now(), date = new Date(now);
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const entries = Array.from({ length: 10 }, (_, i) => ({ id: `place-${i}`, name: 'ABC', points: 10_000 - i, caught: 0, choices: 10, bestStreak: 10, at: now + i }));
      localStorage.setItem(`unreadable.board2.${day}`, JSON.stringify(entries));
    });
    const crowd = await open(ctx, `${url}/crowd.html`);
    await crowd.waitForFunction(() => document.querySelectorAll('#board li').length === 10);
    const short = await crowd.evaluate(() => ({
      height: innerHeight,
      scrollHeight: document.documentElement.scrollHeight,
      overflow: getComputedStyle(document.documentElement).overflowY,
      lastBottom: document.querySelector('#board li:last-child')!.getBoundingClientRect().bottom,
    }));
    assert.notEqual(short.overflow, 'hidden', `the short crowd board cannot scroll at 844x390: ${JSON.stringify(short)}`);
    await crowd.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    assert.ok(await crowd.evaluate(() => scrollY > 0 && document.querySelector('#board li:last-child')!.getBoundingClientRect().bottom <= innerHeight), 'the tenth place cannot be reached at 844x390');
    assert.equal(await crowd.evaluate(() => {
      const row = document.querySelector('#board li:last-child')!.getBoundingClientRect();
      const full = document.querySelector<HTMLElement>('#full')!.getBoundingClientRect();
      return row.left < full.right && row.right > full.left && row.top < full.bottom && row.bottom > full.top;
    }), false, 'the full-screen button covers the tenth place at 844x390');
    if (process.env.CHECK_SCREENSHOTS) await crowd.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-crowd-844x390.png` });

    for (const [width, height, expected] of [[1920, 1080, 'hidden'], [3840, 2160, 'hidden'], [390, 844, 'auto']] as const) {
      await crowd.setViewportSize({ width, height });
      const overflow = await crowd.evaluate(() => getComputedStyle(document.documentElement).overflowY);
      assert.equal(overflow, expected, `crowd scrolling changed at ${width}x${height}`);
      if (process.env.CHECK_SCREENSHOTS) await crowd.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-crowd-${width}x${height}.png` });
    }
    return 'ten places scroll at 844x390; 1080p, 4K and portrait overflow stay unchanged';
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
    const pilot = await pilotRun(page, async (gate) => push([left, up, right][gate]!, 'choosing === false'));
    await until(page, 'screen === "end"');
    await settle(page);
    await push(left, 'screen === "sign"');
    await settle(page);
    for (let i = 0; i < 6 && (await game(page, 'screen')) === 'sign'; i++) await push(right, 'ready');
    await until(page, 'screen === "report"', 5000);
    return `gamepad finished with ${await page.textContent('#report .points')} points; dodged ${pilot.dodged}/${pilot.hands}`;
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
      // On the big screen the player has been here before, so the report also has a button to all runs. It must still fit.
      if (width !== 390) await ctx.addInitScript((card) => {
        if (!localStorage.getItem('unreadable.player.runs.AAA')) localStorage.setItem('unreadable.player.runs.AAA', JSON.stringify([card, card, card]));
      }, encodeCard({ level: 'castle', name: 'AAA', day: '2026-12-25', rounds: challengeRounds }));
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
      assert.notEqual(await phone.locator('#share-status').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)', 'dark words on the dark page');
      assert.equal(await phone.evaluate(() => (window as Window & { copied?: string }).copied), `${url}/report.html#${challengeCard}`);

      await phone.evaluate(() => { (window as Window & { blockCopy?: boolean }).blockCopy = true; });
      await phone.click('#share');
      await phone.waitForFunction(() => !(document.getElementById('share-url') as HTMLTextAreaElement).hidden);
      assert.equal(await phone.locator('#share-url').inputValue(), `${url}/report.html#${challengeCard}`);

      const allRunsUrl = `${url}/report.html?source=booth#${challengeCard}.${heistChallengeCard}`;
      const report = await open(ctx, allRunsUrl);
      await report.click('#share');
      await report.waitForFunction(() => document.getElementById('share-status')?.textContent === 'Link copied');
      assert.equal(await report.evaluate(() => (window as Window & { copied?: string }).copied), `${url}/report.html#${challengeCard}.${heistChallengeCard}`);
      assert.equal(report.url(), allRunsUrl, 'sharing changed the report page');

      await report.click('[data-run="1"]');
      assert.match((await report.textContent('.who'))!, /The Heist/, 'the older run tab did not open');
      await report.click('#share');
      await report.waitForFunction(() => document.getElementById('share-status')?.textContent === 'Link copied');
      const olderRunUrl = `${url}/report.html#${heistChallengeCard}`;
      assert.equal(await report.evaluate(() => (window as Window & { copied?: string }).copied), olderRunUrl, 'the copied link still has every run instead of the selected run');
      assert.equal(report.url(), allRunsUrl, 'sharing changed the report page');

      await report.evaluate(() => { (window as Window & { blockCopy?: boolean }).blockCopy = true; });
      await report.click('#share');
      await report.waitForFunction(() => !(document.getElementById('share-url') as HTMLTextAreaElement).hidden);
      assert.equal(await report.locator('#share-url').inputValue(), olderRunUrl);
      await report.evaluate(() => {
        const app = window as Window & { shared?: ShareData };
        Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => { app.shared = data; } });
      });
      await report.click('#share');
      const shared = await report.evaluate(() => (window as Window & { shared?: ShareData }).shared);
      assert.equal(shared?.url, olderRunUrl);
      assert.match(shared?.text ?? '', /The Heist/);
      assert.equal(report.url(), allRunsUrl, 'sharing changed the report page');
      await report.close();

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
      for (const selector of ['.logo', '#games', '.start', '.today', '#title nav']) {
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
      for (const selector of ['#points', '#multiplier', '#clock-block', '#count', '.hint', '#prompt', '#lanes']) {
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
      await pilotRun(phone, (gate) => phone.keyboard.press(KEYS[gate]!));
      await until(phone, 'screen === "end"');
      assert.match((await phone.textContent('#end-result'))!, /^(You beat KAI by [\d,]+!|KAI wins by [\d,]+|A tie with KAI!)$/);
      await settle(phone);
      await phone.click('#end-sign');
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
        assert.equal(await phone.locator('#report .all-runs').count(), 1, 'the report of a player with more runs has no way to all of them');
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
      await phone.waitForFunction(() => document.getElementById('says')?.textContent?.startsWith('I guess which gate'));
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

  async 'the first visit stays useful through slow and failed loads'(b, url) {
    const sizes = [['phone', 390, 844], ['desktop', 1366, 768]] as const;
    for (const [name, width, height] of sizes) {
      const referenceContext = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const reference = await open(referenceContext, url);
      await reference.waitForFunction(() => (window as unknown as { unreadable?: { screen: string; ready: boolean } }).unreadable?.screen === 'title' && (window as unknown as { unreadable: { ready: boolean } }).unreadable.ready, null, { timeout: 20_000 });
      const expectedButton = await reference.locator('#start').textContent();
      await referenceContext.close();

      const context = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const page = await context.newPage();
      let delayedCharacters = 0, charactersDelayedAt = 0;
      page.on('pageerror', (error) => problems.push(error.message));
      await page.route('**/assets/cast-*.bin', async (route) => {
        delayedCharacters++;
        if (delayedCharacters === 1) charactersDelayedAt = Date.now();
        await new Promise((resolve) => setTimeout(resolve, 2500));
        await route.continue();
      });
      await page.goto(url, { waitUntil: 'commit' });
      await page.locator('#start').waitFor();
      await page.waitForFunction(() => !!(window as unknown as { unreadableFirstLoad?: unknown }).unreadableFirstLoad);
      assert.deepEqual(await page.locator('#games .game-name').allTextContents(), ['The Castle', 'The Heist', 'The Storm'], 'the game names are missing before the script runs');
      assert.deepEqual(await page.locator('#games .game-hard').allTextContents(), ['Easy', 'Moderate', 'Hardest']);
      assert.equal(await page.textContent('#says'), "I guess which gate you'll take. If I'm right, I grab you!");
      await page.click('#games [data-level="heist"]');
      assert.equal(await page.locator('#games [data-level="heist"]').evaluate((card) => card === document.activeElement), false, 'a game-card click during loading was not ignored');
      const original = await page.locator('#start').evaluate((element) => {
        const button = element as HTMLElement;
        return { x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight };
      });
      await page.waitForTimeout(350);
      assert.equal(await page.locator('#start-status').textContent(), 'Loading…', 'the slow title did not say Loading…');
      assert.equal(await page.locator('#start').getAttribute('aria-busy'), 'true', 'loading was not exposed to assistive technology');
      assert.equal(await page.locator('#start-copy').getAttribute('aria-hidden'), 'true', 'the loading button still announces the game name');
      const loading = await page.locator('#start').evaluate((element) => {
        const button = element as HTMLElement;
        return { x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight };
      });
      assert.deepEqual(loading, original, 'the loading button moved or changed size');
      assert.deepEqual(await page.locator('#games .hunter').evaluateAll((faces) => faces.map((face) => (face as HTMLImageElement).naturalWidth > 0)), [true, true, true], 'the faces wait for the characters');
      if (process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-loading-${name}.png` });
      await page.waitForTimeout(Math.max(0, 1000 - (Date.now() - charactersDelayedAt)));
      if (name === 'phone') await page.click('#start');
      else await page.keyboard.press('ArrowUp');
      assert.equal(await page.locator('#start-status').textContent(), 'Starting…', 'the early press was not acknowledged');
      if (process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-starting-${name}.png` });
      await page.waitForFunction(() => (window as unknown as { unreadable?: { screen: string } }).unreadable?.screen === 'lesson', null, { timeout: 20_000 });
      assert.equal(delayedCharacters, 1, 'the slow-start check did not delay the castle characters exactly once');
      assert.equal(await page.evaluate(() => (window as unknown as { unreadable: { level: string } }).unreadable.level), 'castle', 'a game-card click during loading was not ignored');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => (window as unknown as { unreadable?: { screen: string; ready: boolean } }).unreadable?.screen === 'title' && (window as unknown as { unreadable: { ready: boolean } }).unreadable.ready, null, { timeout: 10_000 });
      assert.equal(await page.locator('#start').textContent(), expectedButton, 'the start button did not return to the untouched title label after leaving the lesson');
      assert.equal(await page.locator('#start').getAttribute('data-load-state'), null, 'the start button kept a loading state after returning home');
      if (process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-home-${name}.png` });
      await context.close();

      const fontContext = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const fontPage = await fontContext.newPage();
      pageErrors(fontPage);
      await fontPage.route('**/assets/anybody-latin-standard-*.woff2', (route) => route.abort('failed'));
      await fontPage.goto(url, { waitUntil: 'commit' });
      await fontPage.waitForFunction(() => (window as unknown as { unreadable?: { screen: string; ready: boolean } }).unreadable?.screen === 'title' && (window as unknown as { unreadable: { ready: boolean } }).unreadable.ready, null, { timeout: 20_000 });
      assert.equal((await fontPage.locator('#start').textContent())?.trim(), 'Play The Castle', 'a font failure blocked the title');
      if (process.env.CHECK_SCREENSHOTS) await fontPage.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-font-failed-${name}.png` });
      await fontPage.keyboard.press('ArrowUp');
      await fontPage.waitForFunction(() => (window as unknown as { unreadable?: { screen: string } }).unreadable?.screen === 'lesson', null, { timeout: 5000 });
      await fontContext.close();

      const assetContext = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const assetPage = await assetContext.newPage();
      pageErrors(assetPage);
      let failedCharacterRequests = 0;
      await assetPage.route('**/assets/cast-*.bin', (route) => { failedCharacterRequests++; return route.abort('failed'); });
      await assetPage.goto(url, { waitUntil: 'commit' });
      await assetPage.waitForFunction(() => document.getElementById('start-status')?.textContent === 'Try again' && !document.getElementById('load-error')?.hasAttribute('hidden'), null, { timeout: 10_000 });
      assert.equal(failedCharacterRequests, 2, 'the character-failure check did not reach both fetch attempts');
      assert.equal(await assetPage.textContent('#load-error'), 'The game did not load. Check your connection.');
      const assetButton = await assetPage.locator('#start').boundingBox(), assetError = await assetPage.locator('#load-error').boundingBox();
      if (process.env.CHECK_SCREENSHOTS) await assetPage.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-characters-failed-${name}.png` });
      assert.ok(assetButton && assetError && assetError.y >= assetButton.y + assetButton.height + 2 && assetError.x >= 0 && assetError.x + assetError.width <= width, `the character-failure line overlaps the button or leaves the viewport: ${JSON.stringify({ assetButton, assetError })}`);
      await assetPage.close();
      await assetContext.close();

      const scriptContext = await b.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const scriptPage = await scriptContext.newPage();
      pageErrors(scriptPage);
      const index = await (await fetch(url)).text();
      const scriptPath = index.match(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/)?.[1];
      assert.ok(scriptPath, 'the built page has no game entry script');
      let failedEntry = false;
      await scriptPage.route(`**${scriptPath}`, async (route) => {
        if (!failedEntry) { failedEntry = true; await route.abort('failed'); }
        else await route.continue();
      });
      await scriptPage.goto(url, { waitUntil: 'commit' });
      await scriptPage.waitForFunction(() => document.getElementById('start-status')?.textContent === 'Try again' && !document.getElementById('load-error')?.hasAttribute('hidden'), null, { timeout: 10_000 });
      assert.equal(failedEntry, true, 'the game entry script was not intercepted');
      assert.equal(await scriptPage.textContent('#load-error'), 'The game did not load. Check your connection.');
      const scriptButton = await scriptPage.locator('#start').boundingBox(), scriptError = await scriptPage.locator('#load-error').boundingBox();
      assert.ok(scriptButton && scriptError && scriptError.y >= scriptButton.y + scriptButton.height + 2 && scriptError.x >= 0 && scriptError.x + scriptError.width <= width, 'the script-failure line overlaps the button or leaves the viewport');
      if (process.env.CHECK_SCREENSHOTS) await scriptPage.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-script-failed-${name}.png` });
      await Promise.all([scriptPage.waitForNavigation({ waitUntil: 'commit' }), scriptPage.click('#start')]);
      await scriptPage.waitForFunction(() => (window as unknown as { unreadable?: { screen: string; ready: boolean } }).unreadable?.screen === 'title' && (window as unknown as { unreadable: { ready: boolean } }).unreadable.ready, null, { timeout: 20_000 });
      assert.equal((await scriptPage.locator('#start').textContent())?.trim(), 'Play The Castle', 'Try again did not reload the game');
      if (process.env.CHECK_SCREENSHOTS) await scriptPage.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-retried-${name}.png` });
      await scriptContext.close();
    }

    const index = await (await fetch(url)).text();
    const entryPath = index.match(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/)?.[1];
    assert.ok(entryPath, 'the built page has no game entry script');
    const entryUrl = new URL(entryPath, url).href;
    const failedEntry = async (address: string, stand: boolean) => {
      const context = await b.newContext({ serviceWorkers: 'block' });
      const page = await context.newPage();
      await page.clock.install();
      let attempts = 0;
      await page.route(`**${entryPath}`, async (route) => {
        attempts++;
        if (attempts <= (stand ? 2 : 1)) await route.abort('failed');
        else await route.continue();
      });
      await page.goto(address, { waitUntil: 'commit' });
      await page.locator('#start').waitFor();
      await page.clock.runFor(350);
      assert.equal(await page.locator('#start-status').textContent(), 'Try again');
      if (stand) {
        for (let expected = 2; expected <= 3; expected++) {
          const settled = expected === 2
            ? page.waitForEvent('requestfailed', { predicate: (request) => request.url() === entryUrl, timeout: 30_000 })
            : page.waitForEvent('requestfinished', { predicate: (request) => request.url() === entryUrl, timeout: 30_000 });
          // The page may still be setting its timer when the pretended clock moves on, so keep that clock going.
          for (let i = 0; i < 50 && attempts < expected; i++) { await page.clock.runFor(1000); await new Promise((r) => setTimeout(r, 100)); }
          await settled;
          assert.equal(attempts, expected, `${address} did not retry after its ${expected - 1} failure`);
          if (expected === 2) await page.waitForFunction(() => document.getElementById('start-status')?.textContent === 'Try again');
        }
        await page.waitForFunction(() => (window as unknown as { unreadable?: { ready: boolean } }).unreadable?.ready, null, { timeout: 20_000 });
      } else {
        await page.clock.runFor(10_000);
        assert.equal(attempts, 1, 'a personal page retried without a press');
        const retry = page.waitForRequest((request) => request.url() === entryUrl, { timeout: 30_000 });
        await page.click('#start');
        await retry;
        await page.waitForFunction(() => (window as unknown as { unreadable?: { ready: boolean } }).unreadable?.ready, null, { timeout: 20_000 });
        assert.equal(attempts, 2, 'Try again did not reload the personal page at once');
      }
      await context.close();
    };
    await failedEntry(`${url}/?booth`, true);
    await failedEntry(`${url}/?soak`, true);
    await failedEntry(url, false);
    return 'loading, remembered input, font failure, character failure, manual retry, and booth/soak auto-retry checked at phone and desktop sizes';
  },

  async 'an early press starts the game named by a friend challenge'(b, url) {
    const context = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', (error) => problems.push(error.message));
    await page.route('**/assets/heist-*.bin', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto(`${url}/#${heistChallengeCard}`, { waitUntil: 'commit' });
    await page.waitForFunction(() => !!(window as unknown as { unreadableFirstLoad?: unknown }).unreadableFirstLoad);
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#start-status').textContent(), 'Loading…', 'the challenged game did not remain in its loading state');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.locator('#start-status').textContent(), 'Starting…', 'the early challenge press was not remembered');
    await page.waitForFunction(() => (window as unknown as { unreadable?: { screen: string } }).unreadable?.screen === 'lesson', null, { timeout: 20_000 });
    assert.equal(await page.evaluate(() => (window as unknown as { unreadable: { level: string; world: string } }).unreadable.level), 'heist', 'the early press started Castle instead of the Heist challenge');
    assert.equal(await page.evaluate(() => (window as unknown as { unreadable: { world: string } }).unreadable.world), 'heist', 'the Heist challenge was not on stage when it started');
    await context.close();
    return 'a queued start follows the game encoded in a Heist challenge link';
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
    // A game that could not load falls back to the castle, so the name proves that its people and its town are here.
    for (const level of ['heist', 'storm']) {
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => !('loading' in document.body.dataset), null, { polling: 100, timeout: 20_000 });
      assert.equal(await game(page, 'level'), level, `${level} does not open offline`);
    }
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('#games img')].map((img) => img.naturalWidth > 0)), [true, true, true]);
    await until(page, 'ready');
    await page.keyboard.press('ArrowUp');
    await until(page, 'choosing');
    const crowd = await open(ctx, `${url}/crowd.html`);
    assert.match((await crowd.textContent('#board'))!, /top spot is free/);
    // Both hands too, which only appear once somebody has chosen.
    const missing = () => crowd.evaluate(async () => {
      const all = [...document.images];
      await Promise.all(all.map((img) => img.decode().catch(() => undefined)));
      return { count: all.length, gone: all.filter((img) => !img.naturalWidth).map((img) => img.dataset['is']) };
    });
    assert.deepEqual(await missing(), { count: 36, gone: [] }, 'a crowd picture is missing offline');
    for (const level of ['castle', 'heist', 'storm']) {
      await page.evaluate((l) => new BroadcastChannel('unreadable').postMessage({ type: 'start', level: l }), level);
      await crowd.waitForSelector(`#face [data-level="${level}"].on img.on`);
      for (const [outcome, hand] of [['caught', 'hand-fist'], ['dodged', 'hand-open']] as const) {
        await page.evaluate(([l, o]) => new BroadcastChannel('unreadable').postMessage({ type: 'reveal', level: l, round: 1, points: 0, streak: 0, choice: 1, guess: 1, outcome: o, reason: 'a test' }), [level, outcome] as const);
        await crowd.waitForSelector(`.gate img[src*="${hand}"]`);
        assert.deepEqual(await missing(), { count: 37, gone: [] }, `${hand} of ${level} is missing offline`);
      }
    }
    const report = await open(ctx, `${url}/report.html`);
    assert.match((await report.textContent('#card'))!, /no complete report/);
    return 'all three games, the crowd screen and the report page opened offline';
  },

  async 'the first-time lesson with keys, taps and a gamepad'(b, url) {
    const calls = STEPS.map((s) => s.takes[0]!), hand = STEPS.findIndex((s) => s.way !== undefined);
    const ways = {
      keys: { address: url, options: { viewport: { width: 1280, height: 720 } } },
      taps: { address: `${url}/?booth`, options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
      pad: { address: url, options: { viewport: { width: 740, height: 360 }, reducedMotion: 'reduce' as const } },
    };
    const took = await Promise.all(Object.entries(ways).map(async ([how, { address, options }]) => {
      const ctx = await b.newContext(options);
      if (how === 'pad') await ctx.addInitScript(() => {
        Object.assign(window, { pad: { index: 0, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) } });
        navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
      });
      const crowd = await open(ctx, `${url}/crowd.html`);
      await crowd.evaluate(() => {
        const heard: string[] = [];
        Object.assign(window, { heard });
        new BroadcastChannel('unreadable').onmessage = (e) => heard.push(e.data.type);
      });
      const page = await open(ctx, address, true);
      const { width, height } = options.viewport;
      const press = async (gate: Gate) => {
        if (how === 'keys') await page.keyboard.press(KEYS[gate]!);
        else if (how === 'taps') await page.touchscreen.tap(width * [0.15, 0.5, 0.85][gate]!, height * 0.6);
        else for (const on of [true, false]) await page.evaluate(`pad.buttons[${[14, 12, 15][gate]}].pressed = ${on}; new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))`);
      };
      /** The gates that can be taken, the green one included, must be in full view beside every word on the screen. */
      const clear = async (at: string) => {
        const words = await page.evaluate(() => ['.hint', '#prompt', '#skip', '#leave', '#tag'].map((s) => ({ s, box: document.querySelector(s)!.getBoundingClientRect().toJSON() as DOMRect })).filter(({ box }) => box.width));
        for (const { s, box } of words) assert.ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `${s} leaves the screen at ${at} with ${how}`);
        const gates = (await game<{ x: number; y: number; size: number }[][]>(page, 'gates')).filter((wall) => wall.length)[0]!;
        for (const gate of gates) for (const { s, box } of words) {
          const w = gate.size * 0.6;
          assert.ok(box.right < gate.x - w || box.left > gate.x + w || box.bottom < gate.y - gate.size * 0.95 || box.top > gate.y + gate.size * 0.6, `${s} covers a gate at ${at} with ${how}: ${JSON.stringify({ gate, box })}`);
        }
      };
      await settle(page);
      await crowd.evaluate(() => { (window as unknown as { heard: string[] }).heard.length = 0; });
      if (how === 'taps') await page.tap('#start'); else await press(1);
      await until(page, 'screen === "lesson"');
      const from = Date.now();
      assert.deepEqual([await page.locator('#points').isVisible(), await page.locator('#count').isVisible()], [false, false], 'the lesson shows a score or a clock');
      for (const [i, gate] of calls.entries()) {
        await until(page, 'choosing', 10_000);
        await page.waitForTimeout(150);
        // One key at a time: a player who saw two thought that both had to be pressed.
        assert.equal(await page.locator('#lanes .now').count(), 1, 'the lesson points at more than one key');
        assert.ok(!/ or | and /.test((await page.locator('#prompt').textContent())!), 'the lesson names more than one key');
        assert.equal(await page.locator('#tag').isVisible(), STEPS[i]!.shown, `the sign over the guessed gate is wrong before the press at wall ${i + 1}`);
        assert.equal(await page.evaluate(() => 'guess' in (window as unknown as { unreadable: object }).unreadable), false);
        await clear(`wall ${i + 1}`);
        const wrong = ([0, 1, 2] as Gate[]).find((g) => !STEPS[i]!.takes.includes(g))!;
        await press(wrong);
        await page.waitForTimeout(120);
        assert.deepEqual([await game(page, 'rounds'), await game(page, 'choosing')], [i, true], `a wrong press did something with ${how}`);
        if (i === 0 && how === 'keys') {
          await page.waitForTimeout(6000);
          assert.deepEqual([await game(page, 'rounds'), await game(page, 'choosing')], [0, true], 'the lesson did not wait');
        }
        await press(gate);
        if (i === hand) {
          await until(page, 'way !== null', 5000);
          const way = STEPS[i]!.way!;
          await page.waitForTimeout(LESSON.handReply * 1000 + 250);
          await clear('the hand');
          assert.match((await page.locator('#tag').getAttribute('class'))!, /hit/, 'the sign does not say that the guess was right');
          await press(otherGate(way, gate));
          await page.waitForTimeout(2200);
          assert.equal(await game(page, 'way'), way, `the hand did not wait with ${how}`);
          await press(way);
        }
        await until(page, `rounds === ${i + 1}`, 5000);
        // The sign changes with the next picture after the press.
        if (i !== hand) await page.waitForSelector('#tag.wrong:not([hidden])', { timeout: 700 });
      }
      const seconds = (Date.now() - from) / 1000;
      await until(page, 'screen === "play"', 15_000);
      assert.deepEqual([await game(page, 'points'), await game(page, 'clock')], [0, GAME.seconds], 'the lesson took something from the run');
      assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('board') || k.includes('player')).length), 0, 'the lesson saved something');
      const heard = await crowd.evaluate(() => (window as unknown as { heard: string[] }).heard);
      assert.ok(heard.indexOf('start') === heard.lastIndexOf('start') && !heard.slice(0, heard.indexOf('start')).some((m) => m !== 'idle'), `the crowd screen heard of the lesson: ${heard.join(', ')}`);
      // The second time it goes straight to the run.
      await page.keyboard.press('Escape');
      await until(page, 'screen === "title"');
      await settle(page);
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(150);
      assert.equal(await game(page, 'screen'), 'play', `the lesson came back with ${how}`);
      await page.keyboard.press('Escape');
      await settle(page);
      if (how === 'taps') assert.equal(await page.evaluate(() => localStorage.getItem('unreadable.taught')), null, 'a booth remembers the last visitor');
      else {
        // Asked for by hand it is there again, and one press leaves it, also while the hand is out.
        await page.click('#learn');
        await until(page, 'screen === "lesson"');
        for (const s of STEPS.slice(0, hand + 1)) { await until(page, 'choosing', 10_000); await press(s.takes[0]!); }
        await until(page, 'way !== null', 5000);
        await page.click('#skip');
        await until(page, 'screen === "play"');
      }
      return `${how} ${seconds.toFixed(0)} s`;
    }));
    return `${took.join(', ')}, with wrong presses and waiting in between`;
  },

  async 'a booth visitor who walks away from the first-time lesson'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), `${url}/?booth`, true);
    await settle(page);
    for (const who of ['first', 'second']) {
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "lesson"', 3000);
      await until(page, 'choosing', 10_000);
      if (who === 'first') await page.keyboard.press(KEYS[STEPS[0]!.takes[0]!]!);
      const from = Date.now();
      await until(page, 'screen === "title"', 40_000);
      assert.ok(Date.now() - from > (LESSON.away - 3) * 1000, 'the lesson gave up on somebody who was still reading');
      await settle(page);
    }
    return 'the next visitor gets the lesson from the start, twice in a row';
  },

  async 'a player who walks away'(b, url) {
    const results: string[] = [];
    for (const level of ['castle', 'heist', 'storm'] as const) {
      const page = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), url);
      await settle(page);
      await page.evaluate(() => {
        const missed: { round: number; outcome: string }[] = [];
        const channel = new BroadcastChannel('unreadable');
        channel.onmessage = ({ data }: MessageEvent) => { if (data.type === 'reveal') missed.push(data); };
        Object.assign(window, { missed });
      });
      const changes = level === 'castle' ? 0 : level === 'heist' ? 1 : 2;
      for (let i = 0; i < changes; i++) {
        await page.keyboard.press('ArrowRight');
        const selected = i === 0 ? 'heist' : 'storm';
        await until(page, `level === "${selected}" && unreadable.ready && !("loading" in document.body.dataset)`);
      }
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "play"');
      await until(page, 'screen === "title"', 60_000);
      const missed = await page.evaluate('missed') as { round: number; outcome: string }[];
      const expected = level === 'storm' ? 1 : GAME.abandonAfter;
      assert.deepEqual(missed.map(({ round, outcome }) => [round, outcome]), Array.from({ length: expected }, (_, round) => [round, 'froze']), `${level} did not return after ${expected} frozen walls`);
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('board') || key.includes('player'))), [], `${level} saved a run with no choices`);
      results.push(`${level}: title after ${expected} missed wall${expected === 1 ? '' : 's'}, nothing saved`);
    }
    return results.join('; ');
  },

  async 'booth titles reset cleanly while home titles keep their challenge and choice'(b, url) {
    const failures: string[] = [];
    const expect = (ok: boolean, problem: string) => { if (!ok) failures.push(problem); };
    const capFrames = (page: Page) => page.evaluate(() => {
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 50);
      window.cancelAnimationFrame = (timer) => window.clearTimeout(timer);
    });

    const challengeCtx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const challengePage = await open(challengeCtx, `${url}/?booth&keep=friend#${challengeCard}`, true);
    await settle(challengePage);
    await challengePage.clock.install();
    await capFrames(challengePage);
    await challengePage.keyboard.press('ArrowUp');
    await until(challengePage, 'screen === "lesson"');
    await challengePage.clock.runFor((LESSON.away + 1) * 1000);
    await until(challengePage, 'screen === "title"');
    const reset = await challengePage.evaluate(() => ({
      hash: location.hash,
      search: location.search,
      says: document.getElementById('says')!.textContent,
      oneGame: document.getElementById('games')!.hasAttribute('data-one'),
    }));
    expect(reset.hash === '', `booth reset kept the challenge fragment: ${JSON.stringify(reset)}`);
    expect(reset.search === '?booth&keep=friend', `booth reset changed the query: ${JSON.stringify(reset)}`);
    expect(!reset.says?.startsWith('Can you beat KAI') && !reset.oneGame, `the next visitor still sees the friend's challenge: ${JSON.stringify(reset)}`);

    await challengePage.evaluate((card) => { location.hash = card; }, challengeCard);
    await challengePage.waitForFunction(() => document.getElementById('games')!.hasAttribute('data-one') && document.getElementById('says')!.textContent?.startsWith("Can you beat KAI's"));
    const shownChallenge = await challengePage.evaluate(() => ({ hash: location.hash, says: document.getElementById('says')!.textContent }));
    expect(shownChallenge.hash === `#${challengeCard}` && shownChallenge.says?.startsWith("Can you beat KAI's"), `the booth did not show the Castle challenge before idling: ${JSON.stringify(shownChallenge)}`);
    await challengePage.clock.runFor(100_000);
    const clearedChallenge = await challengePage.evaluate(() => ({
      screen: (window as unknown as HarnessWindow).unreadable.screen,
      hash: location.hash,
      says: document.getElementById('says')!.textContent,
    }));
    expect(clearedChallenge.screen === 'title' && clearedChallenge.hash === '', `an idle Castle challenge was not cleared for the next visitor: ${JSON.stringify(clearedChallenge)}`);
    expect(!clearedChallenge.says?.startsWith("Can you beat KAI's"), `the next visitor still sees the Castle challenge: ${JSON.stringify(clearedChallenge)}`);

    const boothCtx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const boothPage = await open(boothCtx, `${url}/?booth`, true);
    await settle(boothPage);
    await boothPage.clock.install();
    await capFrames(boothPage);
    const music = await game<string>(boothPage, 'music');
    await boothPage.clock.runFor(300_000);
    const quiet = await boothPage.evaluate(() => ({
      screen: (window as unknown as HarnessWindow).unreadable.screen,
      level: (window as unknown as HarnessWindow & { unreadable: HarnessApi & { level: string } }).unreadable.level,
      music: (window as unknown as HarnessWindow & { unreadable: HarnessApi & { music: string } }).unreadable.music,
      nameVisible: !document.getElementById('who')!.hidden,
    }));
    expect(quiet.screen === 'title' && quiet.level === 'castle' && !quiet.nameVisible && quiet.music === music, `a fresh Castle title changed during five idle minutes: ${JSON.stringify(quiet)}`);

    await boothPage.keyboard.press('ArrowRight');
    await until(boothPage, 'level === "heist" && unreadable.ready && !("loading" in document.body.dataset)');
    await boothPage.clock.runFor(80_000);
    await boothPage.keyboard.press('ArrowRight');
    await until(boothPage, 'level === "storm" && unreadable.ready && !("loading" in document.body.dataset)');
    await boothPage.clock.runFor(20_000);
    const afterPress = await game<string>(boothPage, 'level');
    expect(afterPress === 'storm', `a title press failed to restart the away timer: ${afterPress}`);
    await boothPage.clock.runFor(71_000);
    const timedOut = await game<string>(boothPage, 'level');
    expect(timedOut === 'castle', `an idle title in another game did not reset to Castle: ${timedOut}`);

    await boothPage.keyboard.press('ArrowRight');
    await until(boothPage, 'level === "heist" && unreadable.ready && !("loading" in document.body.dataset)');
    await boothPage.clock.runFor(85_000);
    await boothPage.evaluate((card) => { location.hash = card; }, challengeCard);
    await boothPage.waitForFunction(() => document.getElementById('games')!.hasAttribute('data-one'));
    await boothPage.clock.runFor(89_000);
    const patientChallenge = await boothPage.evaluate(() => ({ hash: location.hash, says: document.getElementById('says')!.textContent }));
    expect(patientChallenge.hash === `#${challengeCard}` && patientChallenge.says?.startsWith("Can you beat KAI's"), `a newly opened challenge inherited the old title timer: ${JSON.stringify(patientChallenge)}`);
    await boothPage.clock.runFor(2_000);
    const expiredChallenge = await boothPage.evaluate(() => ({ hash: location.hash, level: (window as unknown as HarnessWindow & { unreadable: HarnessApi & { level: string } }).unreadable.level }));
    expect(expiredChallenge.hash === '' && expiredChallenge.level === 'castle', `a challenge did not clear after its own 90 quiet seconds: ${JSON.stringify(expiredChallenge)}`);

    const homeChallengeCtx = await b.newContext({ viewport: { width: 640, height: 360 } });
    await homeChallengeCtx.addInitScript(() => localStorage.setItem('unreadable.player.name', 'KAI'));
    const homeChallenge = await open(homeChallengeCtx, `${url}/#${challengeCard}`, true);
    await settle(homeChallenge);
    await homeChallenge.click('#who');
    const keptChallenge = await homeChallenge.evaluate(() => ({ hash: location.hash, says: document.getElementById('says')!.textContent }));
    expect(keptChallenge.hash === `#${challengeCard}` && keptChallenge.says?.startsWith("Can you beat KAI's"), `home's “not me” action lost its challenge: ${JSON.stringify(keptChallenge)}`);

    const homeCtx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const home = await open(homeCtx, url, true);
    await settle(home);
    await home.clock.install();
    await capFrames(home);
    await home.keyboard.press('ArrowRight');
    await until(home, 'level === "heist" && unreadable.ready && !("loading" in document.body.dataset)');
    await home.clock.runFor(100_000);
    const keptChoice = await game<string>(home, 'level');
    expect(keptChoice === 'heist', `home's title choice disappeared without input: ${keptChoice}`);

    assert.deepEqual(failures, [], failures.join('\n'));
    return 'booth challenge reset the quiet timer and cleared after 90 seconds; fresh Castle stayed quiet five minutes; a title press reset the game timeout; home kept its challenge and choice';
  },

  async 'the end of a run starts another with one press, and at a booth moves on by itself'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await open(ctx, `${url}/?booth`);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    // Pressed inside the page, in the first picture of the end screen. From outside, a busy computer delivers it too late, when it should work.
    await page.evaluate(() => {
      const api = (window as unknown as HarnessWindow).unreadable;
      const look = () => {
        if (api.screen !== 'end') return void requestAnimationFrame(look);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp', bubbles: true }));
        Object.assign(window, { afterLateKey: api.screen });
      };
      look();
    });
    await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
    await page.waitForFunction('window.afterLateKey');
    assert.equal(await page.evaluate('afterLateKey'), 'end', 'a late key press skipped the end screen');
    await until(page, 'screen === "sign"', 20_000);
    await settle(page);
    await page.tap('#sign-done');
    await until(page, 'screen === "report"');
    assert.ok(await page.locator('#report svg.qr').isVisible(), 'a small stand gives nobody their report');
    assert.ok(!(await page.locator('#challenge-return').isVisible()), 'a stand offers a way out of the game');
    await settle(page);
    await page.tap('#again');
    await until(page, 'screen === "play"');
    assert.equal(await page.textContent('#points'), '0');
    return 'waited 15 seconds for the letters; a phone can open its own report';
  },

  async 'leaving a run, other games and a name that stays'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await open(ctx, url);
    const saved = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('board')).length);
    const playing = async (level: string) => {
      await until(page, `screen === "play" && unreadable.level === "${level}"`, 25_000);
      assert.equal(await page.evaluate(() => document.getElementById('points')!.textContent), '0');
    };
    /** Straight through one wall, then stand still until the storm ends the run. */
    const storm = async () => {
      await playing('storm');
      for (let i = 0; i < 40 && await game(page, 'screen') === 'play'; i++) {
        if (await game(page, 'choosing') && await game<number>(page, 'points') === 0) await page.keyboard.press(KEYS[i % 3]!);
        await page.waitForTimeout(400);
      }
      await until(page, 'screen === "end"', 25_000);
      await settle(page);
      return game<number>(page, 'points');
    };

    // Out of a run by key and by button. The same game stays chosen and nothing is kept.
    await settle(page);
    await page.click('#games [data-level="heist"]');
    await until(page, 'ready && !("loading" in document.body.dataset)', 20_000);
    for (const leave of [() => page.keyboard.press('Escape'), () => page.click('#leave')]) {
      await page.keyboard.press('ArrowUp');
      await playing('heist');
      await leave();
      await until(page, 'screen === "title"');
      assert.equal(await game(page, 'level'), 'heist', 'leaving forgot which game was chosen');
      await settle(page);
    }
    assert.equal(await saved(), 0, 'a run that was left is on the board');
    assert.equal(await page.locator('#who').isVisible(), false);

    // A score without a name asks for one before the next game, then never again.
    await page.keyboard.press('ArrowRight');
    await until(page, 'level === "storm" && unreadable.ready && !("loading" in document.body.dataset)', 20_000);
    let points = 0;
    for (let i = 0; i < 6 && !points; i++) { await page.keyboard.press('ArrowUp'); points = await storm(); }
    assert.ok(points, 'no storm gave a single point');
    assert.deepEqual(await page.locator('#others button').evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset['level'])), ['castle', 'heist']);
    await page.click('#others [data-level="heist"]');
    await until(page, 'screen === "sign"');
    await settle(page);
    await page.keyboard.type('KAI');
    assert.equal(await page.textContent('#sign-done'), 'Sign and play The Heist');
    await page.keyboard.press('Enter');
    await playing('heist');
    assert.equal(await saved(), 1);
    await page.keyboard.press('Escape');
    await until(page, 'screen === "title"');
    assert.match((await page.textContent('#who'))!, /^Playing as KAI/);
    assert.match((await page.locator('#games .game-best').allTextContents())[2]!, /^KAI /);
    await page.reload();
    await settle(page);
    assert.match((await page.textContent('#who'))!, /^Playing as KAI/, 'a reload forgot the name');
    await page.click('#games [data-level="storm"]');
    await until(page, 'level === "storm" && unreadable.ready && !("loading" in document.body.dataset)', 20_000);
    for (let i = 0, more = 0; i < 6 && !more; i++) { await page.keyboard.press('ArrowUp'); more = await storm(); }
    assert.match((await page.textContent('#end-saved'))!, /^Saved as KAI, \d+\w\w today$/);
    await page.keyboard.press('ArrowLeft');
    await until(page, 'screen === "report"');
    assert.match((await page.textContent('#report .who'))!, /KAI, all 2 runs/);
    for (const tab of ['.all-runs', '.one-run']) {
      const box = (await page.locator(`#report ${tab}`).boundingBox())!;
      assert.ok(box.height >= 44 && box.width >= 150 && box.y >= 0 && box.y < 120, `${tab} is hard to find: ${JSON.stringify(box)}`);
    }
    await page.click('#report .runs [data-run="1"]');
    assert.match((await page.textContent('#report .who'))!, /KAI in The Storm/);
    assert.equal(await page.textContent('#report .points'), points.toLocaleString('en'), 'the first run opened with another score');
    assert.equal(decodeCard(new URL(await scan(page)).hash.slice(1))!.level, 'storm');
    await page.click('#report .all-runs');
    const shared = new URL((await page.getAttribute('#challenge-return', 'href'))!).hash;
    assert.equal(decodeCards(shared.slice(1)).length, 2, 'the shared link does not hold both runs');

    // On somebody's own computer nothing goes away by itself. A booth moves on after 35 seconds here.
    await page.waitForTimeout(38_000);
    assert.equal(await game(page, 'screen'), 'report', 'the report left by itself');
    await page.click('#next');
    await until(page, 'screen === "title"');
    const known = async (p: Page, runs: string) => {
      assert.match((await p.textContent('#who'))!, /^Playing as KAI/);
      assert.equal((await p.textContent('#my-report-text'))!, runs);
    };
    await known(page, 'My report (2 runs)');
    await settle(page);
    await page.keyboard.press('ArrowRight');
    await known(page, 'My report (2 runs)');
    await page.keyboard.press('ArrowDown');
    await until(page, 'screen === "report"');
    assert.match((await page.textContent('#report .who'))!, /KAI, all 2 runs/);
    // Closed and opened again, and with none of the switches that belong to staff.
    await page.close();
    const later = await open(ctx, url);
    await settle(later);
    await known(later, 'My report (2 runs)');
    assert.equal(await later.locator('#open-staff').isVisible(), false, 'players can open the booth settings');
    await later.keyboard.press('Shift+S');
    assert.equal(await later.locator('#staff').isVisible(), false);
    // Somebody else takes over, then the first one signs again.
    await later.click('#who');
    assert.equal(await later.locator('#my-report').isVisible(), false, 'somebody else can read the report');
    const report = await open(ctx, `${url}/report.html${shared}`);
    assert.match((await report.textContent('.who'))!, /KAI, all 2 runs/);
    await report.click('[data-run="1"]');
    assert.equal(await report.textContent('.challenge-button'), `Beat KAI's ${points.toLocaleString('en')}`);
    await report.click('.home-link');
    await until(report, 'screen === "title"');
    return 'left by key and by button; one name and one report for every game, still there after 38 seconds and after closing the page';
  },

  async 'staff settings close after a minute without activity'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      sessionStorage.setItem('unreadable.player.name', 'KAI');
      const pad = { index: 0, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
      Object.assign(window, { pad });
      navigator.getGamepads = () => [pad as unknown as Gamepad];
    });
    const page = await open(ctx, `${url}/?booth`, true);
    await settle(page);
    await page.clock.install();
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }));
    assert.match((await page.textContent('#who'))!, /^Playing as KAI/);
    await page.click('#open-staff');
    const staffIsOpen = () => page.evaluate(() => (document.getElementById('staff') as HTMLDialogElement).open);
    await page.clock.runFor(61_000);
    assert.equal(await staffIsOpen(), false, 'staff settings stayed open after 60 idle seconds');
    await page.click('#open-staff');
    const waitsForActivity = async (how: string, act: () => Promise<void>) => {
      await page.clock.runFor(59_000);
      assert.equal(await staffIsOpen(), true, `staff settings closed before ${how}`);
      await act();
    };

    await waitsForActivity('keyboard activity', () => page.keyboard.press('x'));
    await waitsForActivity('a settings button', () => page.locator('#staff [data-do="copy"]').evaluate((button) => (button as HTMLButtonElement).click()));
    await waitsForActivity('mouse movement', async () => {
      const box = (await page.locator('#staff').boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    });
    await waitsForActivity('a finger moving over the settings', () => page.locator('#staff').dispatchEvent('pointermove', { pointerType: 'touch' }));
    await waitsForActivity('a gamepad button', async () => {
      await page.evaluate(() => { (window as unknown as { pad: { buttons: { pressed: boolean }[] } }).pad.buttons[12]!.pressed = true; });
      await page.clock.runFor(50);
      await page.evaluate(() => { (window as unknown as { pad: { buttons: { pressed: boolean }[] } }).pad.buttons[12]!.pressed = false; });
      await page.clock.runFor(50);
    });

    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }));
    await page.clock.runFor(120_000);
    assert.equal(await staffIsOpen(), true, 'time in a hidden tab closed the staff settings');
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }));
    await page.clock.runFor(59_000);
    assert.equal(await staffIsOpen(), true, 'staff settings closed before 60 visible idle seconds');
    await page.clock.runFor(2_000);
    assert.equal(await staffIsOpen(), false, 'staff settings stayed open after 60 visible idle seconds');
    assert.match((await page.textContent('#who'))!, /^Playing as KAI/, 'opening staff settings counted against the visitor title timeout');
    await page.clock.runFor(86_000);
    const visitor = await page.evaluate(() => ({ visible: !document.getElementById('who')!.hidden, name: sessionStorage.getItem('unreadable.player.name') }));
    assert.deepEqual({ visible: visitor.visible, name: visitor.name }, { visible: true, name: 'KAI' }, `the title reset before its usual 90-second timeout: ${JSON.stringify(visitor)}`);
    await page.clock.runFor(5_000);
    const cleared = await page.evaluate(() => ({ visible: !document.getElementById('who')!.hidden, name: sessionStorage.getItem('unreadable.player.name') }));
    assert.deepEqual(cleared, { visible: false, name: null }, 'the stand did not clear the last visitor after its usual title timeout');
    return 'keyboard, dialog-button, mouse, touch and gamepad activity reset the timeout; hidden time is paused and the visitor clears after the title timer resumes';
  },

  async 'staff settings count elapsed time at sparse frame rates'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => sessionStorage.setItem('unreadable.player.name', 'KAI'));
    const page = await open(ctx, `${url}/?booth`, true);
    await settle(page);
    await page.clock.install();
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }));
    await page.click('#open-staff');
    await page.evaluate(() => {
      let first = true;
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), first ? (first = false, 10_000) : 333);
      window.cancelAnimationFrame = (timer) => window.clearTimeout(timer);
    });
    const staffIsOpen = () => page.evaluate(() => (document.getElementById('staff') as HTMLDialogElement).open);
    await page.clock.runFor(10_000);
    assert.equal(await staffIsOpen(), true, 'a long gap in frames closed the staff settings immediately');
    await page.clock.runFor(54_000);
    assert.equal(await staffIsOpen(), true, 'the staff timeout expired before 60 elapsed seconds');
    await page.clock.runFor(6_000);
    assert.equal(await staffIsOpen(), false, 'the staff timeout did not expire after 60 elapsed seconds at about three frames per second');
    return 'a ten-second frame gap counted as at most one second, then sparse frames closed the settings after 60 elapsed seconds';
  },

  async 'the home cards wait, retry after a failure, and stay first offline'(b) {
    const online = await serveGame(0, boardWithChampions());
    try {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
      let answer!: () => void, requested!: () => void;
      const held = new Promise<void>((release) => { answer = release; });
      const sawRequest = new Promise<void>((resolve) => { requested = resolve; });
      await ctx.route('**/api/scores', async (route) => {
        if (route.request().method() === 'GET') { requested(); await held; }
        await route.continue();
      });
      const page = await open(ctx, online.url);
      await sawRequest;
      await until(page, 'screen === "title"');
      const best = page.locator('#games .game-best');
      assert.deepEqual(await best.allTextContents(), ['…', '…', '…'], 'cards claimed there was no record while the board was still waiting');
      const before = await page.locator('#games button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
      await new Promise((resolve) => setTimeout(resolve, 3000));
      answer();
      await page.waitForFunction(() => [...document.querySelectorAll('#games .game-best')].every((el) => el.textContent?.startsWith('ACE ')));
      const after = await page.locator('#games button').evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
      assert.deepEqual(after.map((height) => Math.round(height * 100)), before.map((height) => Math.round(height * 100)), 'the cards changed height when the world board answered');
      assert.deepEqual(await best.allTextContents(), ['ACE 48,000', 'ACE 48,100', 'ACE 48,200']);
      await ctx.close();

      const retryContext = await b.newContext({ viewport: { width: 1280, height: 800 } });
      let requests = 0;
      await retryContext.route('**/api/scores', async (route) => {
        if (route.request().method() === 'GET' && ++requests === 1) await route.fulfill({ status: 200, contentType: 'application/json', body: '{invalid' });
        else await route.continue();
      });
      const retryPage = await open(retryContext, online.url);
      await until(retryPage, 'screen === "title"');
      await retryPage.waitForFunction(() => [...document.querySelectorAll('#games .game-best')].every((el) => el.textContent === 'Be the first'));
      await retryPage.waitForTimeout(20_050);
      await retryPage.keyboard.press('ArrowUp');
      await until(retryPage, 'screen === "play"');
      await retryPage.keyboard.press('Escape');
      await until(retryPage, 'screen === "title"');
      await retryPage.waitForFunction(() => [...document.querySelectorAll('#games .game-best')].every((el) => el.textContent?.startsWith('ACE ')));
      assert.equal(requests, 2, 'the board did not make its next request after the 20-second failure backoff');
      await retryContext.close();

      const offlineContext = await b.newContext({ viewport: { width: 1280, height: 800 } });
      await offlineContext.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
      let offlineRequests = 0;
      await offlineContext.route('**/api/scores', async (route) => { offlineRequests++; await route.continue(); });
      const offlinePage = await open(offlineContext, online.url);
      await until(offlinePage, 'screen === "title"');
      assert.deepEqual(await offlinePage.locator('#games .game-best').allTextContents(), ['Be the first', 'Be the first', 'Be the first']);
      assert.equal(offlineRequests, 0, 'the board was contacted while navigator.onLine was false');
      await offlineContext.close();
      return 'delayed records reserve card height; a failure retries after 20 seconds; offline cards say Be the first';
    } finally { online.stop(); }
  },

  async 'the world board plays the run again and shows the champion an account box'(b) {
    // The same server code as the live site, with the board kept in memory.
    const store = memoryStore(), online = await serveGame(0, store);
    try {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
      let reads = 0, posts = 0, firstReadFailed = false, holdPost = false, answer!: () => void;
      const held = new Promise<void>((go) => { answer = go; });
      await ctx.route('**/api/scores', async (route) => {
        if (route.request().method() === 'GET' && ++reads === 1) {
          firstReadFailed = true;
          await route.abort('internetdisconnected');
          return;
        }
        if (route.request().method() === 'POST') {
          posts++;
          if (holdPost) await held;
        }
        await route.continue();
      });
      const page = await open(ctx, online.url);
      await settle(page);
      assert.equal(firstReadFailed, true, 'the first request for the world board did not fail');
      assert.equal(reads, 1, 'the page made more than one board read before signing');
      assert.equal(await page.locator('#champion').isVisible(), false, 'a failed first read showed an empty champion board');
      const emptyContext = await b.newContext({ viewport: { width: 1280, height: 720 } });
      const emptyPage = await open(emptyContext, online.url);
      await settle(emptyPage);
      await emptyPage.waitForFunction(() => !document.getElementById('champion')!.hidden);
      assert.match((await emptyPage.textContent('#champion'))!, /Not set yet/);
      await emptyContext.close();
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "play"');
      await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
      await until(page, 'screen === "end"');
      const points = await game<number>(page, 'points');
      assert.equal(store.world, null, 'a run was sent before anybody signed it');
      await settle(page);
      await page.keyboard.press('ArrowLeft');
      await until(page, 'screen === "sign"');
      await settle(page);
      await ctx.setOffline(true);
      assert.ok(await page.locator('#sign-world').isVisible(), 'the player is not told that the letters go online');
      assert.equal(await page.textContent('#sign-world'), 'Your letters and score can also go on the world board.');
      // A quick player is already in the next run when the answer comes. The question waits until that run is over.
      await ctx.setOffline(false);
      holdPost = true;
      await page.keyboard.type('KAI');
      await page.keyboard.press('Enter');
      await until(page, 'screen === "report"');
      await settle(page);
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "play"');
      const answered = page.waitForResponse((r) => r.request().method() === 'POST');
      answer();
      await answered;
      assert.equal(posts, 1, 'the server did not receive exactly one signed run');
      assert.equal(reads, 1, 'the page retried the board read instead of relying on the signed run answer');
      assert.equal(store.world!.today.castle.length, 1, 'the server did not store exactly one run');
      await page.waitForFunction(() => /by KAI/.test(document.getElementById('champion')!.textContent!));
      assert.equal(await page.evaluate(() => (document.getElementById('claim') as HTMLDialogElement).open), false, 'the form opened in the middle of a run');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => (document.getElementById('claim') as HTMLDialogElement).open && !document.getElementById('claim')!.inert, null, { timeout: 10_000 });
      assert.equal(store.world!.champions.castle!.points, points, 'the server worked out another score than the game');

      // A page that is loaded again still knows whose record it is, and does not ask twice.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !(document.getElementById('claim') as HTMLDialogElement).open);
      await page.reload();
      await settle(page);
      await page.locator('#champion-edit').click();
      await page.waitForFunction(() => !document.getElementById('claim')!.inert);

      // These letters are also the keys of the game.
      await page.keyboard.type('not a name');
      await page.keyboard.press('Enter');
      assert.match((await page.textContent('#claim-status'))!, /username has up to 30/);
      await page.fill('#handle', '');
      await page.keyboard.type('@wasd.123');
      assert.equal(await page.inputValue('#handle'), '@wasd.123', 'the game took letters from the box');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => !(document.getElementById('claim') as HTMLDialogElement).open);
      assert.equal(await game(page, 'screen'), 'title');
      assert.equal(await page.textContent('#games [data-level="castle"] .game-best'), `KAI ${points.toLocaleString('en')}`, 'home did not show the signed run as the best of today');
      assert.equal(await page.textContent('#champion-edit'), 'Change');
      await page.locator('#who').click();
      assert.equal(await page.locator('#champion-edit').isVisible(), false, 'the next player can change the account of the last one');

      // Everybody else sees it too, and the link goes to that network and nowhere else.
      for (const [width, height] of [[390, 844], [1920, 1080]] as const) {
        const other = await open(await b.newContext({ viewport: { width, height } }), online.url);
        await settle(other);
        await other.waitForSelector('#champion-link:not([hidden])');
        assert.equal(await other.textContent('#champion-link'), '@wasd.123 on Instagram');
        assert.equal(await other.getAttribute('#champion-link', 'href'), 'https://www.instagram.com/wasd.123');
        assert.equal(await other.textContent('#champion-points'), points.toLocaleString('en'));
        assert.ok(await other.evaluate(() => {
          const link = document.getElementById('champion-link')!, { left, top, width, height } = link.getClientRects()[0]!;
          return document.elementFromPoint(left + width / 2, top + height / 2) === link;
        }), `a tap on the champion's account starts a run instead at ${width}x${height}`);
        await other.close();
      }
      const stand = await open(await b.newContext({ viewport: { width: 1280, height: 720 } }), `${online.url}/?booth`);
      await settle(stand);
      await stand.waitForFunction(() => document.getElementById('champion-link')?.textContent === '@wasd.123 on Instagram');
      assert.equal(await stand.locator('#champion-link').isVisible(), false, 'the stand makes the champion link clickable');
      assert.equal(await stand.locator('#champion-account').isVisible(), true, 'the stand hides the account name instead of showing it as text');
      assert.equal(await stand.textContent('#champion-account'), '@wasd.123 on Instagram');
      assert.equal(await stand.getAttribute('#champion-link', 'href'), null, 'the stand keeps an outside account URL');
      assert.equal(await stand.textContent('#champion-name'), 'by KAI', 'the stand hides the record holder’s name with the link');
      return `the server got the same ${points.toLocaleString('en')} points from a simulated player's run; home links work and the stand shows the holder as plain text`;
    } finally {
      online.stop();
    }
  },

  async 'a legacy stored name needs a hand before another score goes online'(b) {
    const oldRun = encodeCard({ level: 'storm', name: 'KAI', day: '2026-12-27', rounds: challengeRounds });
    const online = await serveGame(0, memoryStore());
    try {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
      await ctx.addInitScript((run) => {
        localStorage.setItem('unreadable.player.name', 'KAI');
        localStorage.setItem('unreadable.player.runs.KAI', JSON.stringify([run]));
      }, oldRun);
      let posts = 0;
      await ctx.route('**/api/scores', async (route) => {
        if (route.request().method() === 'POST') posts++;
        await route.continue();
      });
      const page = await open(ctx, online.url);
      await settle(page);
      await page.click('#games [data-level="storm"]');
      await until(page, 'world === "storm" && unreadable.ready');

      let points = 0;
      for (let attempt = 0; attempt < 6 && !points; attempt++) {
        // The end of a run without points takes no press in its first moment.
        await settle(page);
        await page.keyboard.press('ArrowUp');
        await until(page, 'screen === "play"');
        await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
        await until(page, 'screen === "end"');
        points = await game<number>(page, 'points');
      }
      assert.ok(points > 0, 'the storm run ended without a score to submit');
      await page.waitForTimeout(100);
      assert.equal(posts, 0, 'a stored name without a hand marker sent a score');

      await settle(page);
      await page.keyboard.press('ArrowLeft');
      await until(page, 'screen === "sign"');
      assert.deepEqual(await page.locator('#letters span').allTextContents(), ['K', 'A', 'I'], 'the sign form did not start with the stored name');
      const posted = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/api/scores'));
      await page.locator('#sign-done').click();
      await posted;
      assert.equal(posts, 1, 'hand-signing the run did not post exactly once');
      assert.match((await page.textContent('#report .who'))!, /KAI, all 2 runs/, 'the stored run was missing from the report');
      if (await page.locator('#claim').evaluate((dialog) => (dialog as HTMLDialogElement).open)) {
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !(document.getElementById('claim') as HTMLDialogElement).open);
      }
      const oldPoints = decodeCard(oldRun)!.rounds.reduce((sum, round) => sum + round.points, 0).toLocaleString('en');
      await page.click('#report .runs [data-run="1"]');
      assert.equal(await page.textContent('#report .points'), oldPoints, 'the old stored run was not available in the report');
      return 'a stored legacy name stays report-only until hand signing; its letters are prefilled and its old run remains';
    } finally { online.stop(); }
  },

  async 'a booth timer signature needs a hand before another score goes online'(b) {
    const store = memoryStore(), online = await serveGame(0, store);
    try {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
      let posts = 0;
      await ctx.route('**/api/scores', async (route) => {
        if (route.request().method() === 'POST') posts++;
        await route.continue();
      });
      const page = await open(ctx, `${online.url}/?booth`);
      await settle(page);
      await page.locator('#games [data-level="storm"]').click();
      await until(page, 'world === "storm" && unreadable.ready');
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "play"');
      await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
      await until(page, 'screen === "end"');

      await page.clock.install();
      await page.clock.runFor(16_000);
      await until(page, 'screen === "sign"');
      await page.clock.runFor(26_000);
      await until(page, 'screen === "report"');
      assert.equal(posts, 0, 'the timer-signed run was sent to the world board');
      assert.ok(await page.evaluate(() => JSON.parse(sessionStorage.getItem('unreadable.player.runs.AAA') ?? '[]').length > 0), 'the timer-signed run was not kept for the report');

      await page.clock.resume();
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "play"');
      await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
      await until(page, 'screen === "end"');
      assert.match((await page.textContent('#end-sign'))!, /Sign the board/, 'the next run did not ask for letters after a timer signature');
      assert.equal(await page.locator('#end-saved').isVisible(), false, 'the next run was saved under timer-signed letters');
      assert.equal(posts, 0, 'an unsigned run was sent before the player signed');

      await page.keyboard.press('ArrowRight');
      await until(page, 'screen === "sign"');
      await settle(page);
      const posted = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/api/scores'));
      await page.keyboard.type('KAI');
      await page.keyboard.press('Enter');
      await posted;
      assert.equal(posts, 1, 'a hand-signed run was not posted exactly once');
      assert.deepEqual(store.world!.today.storm.map(({ name }) => name), ['KAI'], 'the world board did not store the run under the chosen letters');
      assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('unreadable.player.') && key.endsWith('.AAA'))), [], 'the borrowed AAA records remained after the hand signature');
      return 'a timed AAA signature stays report-only; the next run waits for KAI and posts once under KAI';
    } finally { online.stop(); }
  },

  async 'the world-board promise stays hidden in soak'(b) {
    const online = await serveGame();
    try {
      const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
      let requests = 0;
      await ctx.route('**/api/scores', async (route) => { requests++; await route.continue(); });
      const page = await open(ctx, `${online.url}?soak`);
      await until(page, 'screen === "sign"', 300_000);
      assert.equal(await page.locator('#sign-world').isVisible(), false, 'soak promised a world-board send');
      assert.equal(requests, 0, 'soak contacted the world board');
      await ctx.close();
      return 'the world-board promise is hidden and no score request is made in soak';
    } finally { online.stop(); }
  },

  async 'changing your mind while a game loads'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' }), url);
    // A slow network, so the second choice always comes before the first has arrived.
    const late: Promise<unknown>[] = [];
    await page.route('**/heist*.bin', async (route) => {
      const sent = new Promise((r) => setTimeout(r, 1500)).then(() => route.continue());
      late.push(sent);
      await sent;
    });
    await settle(page);
    const before = await page.evaluate<string>('unreadable.world');
    await page.click('#games [data-level="heist"]');
    await page.waitForTimeout(400);
    await page.click('#games [data-level="castle"]');
    await page.waitForTimeout(700);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');
    assert.ok(late.length, 'the second game was never asked for');
    await Promise.all(late);
    await page.waitForTimeout(1500);
    assert.equal(await game(page, 'level'), 'castle');
    assert.equal(await page.evaluate('unreadable.world'), before, 'the late game took over the stage in the middle of a run');

    // The hunter leaning over a sign is part of that sign.
    await page.reload();
    await settle(page);
    const face = (await page.locator('#games [data-level="storm"] .hunter').boundingBox())!;
    await page.mouse.click(face.x + face.width / 2, face.y + face.height * 0.35);
    assert.equal(await game(page, 'level'), 'storm', 'a click on the ice giant did not choose The Storm');
    assert.equal(await game(page, 'screen'), 'title');

    // Without its characters a challenge cannot be played, so its rules must not stay behind either.
    const gone = await open(await b.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' }), url);
    // The browser complains about the download that is broken on purpose here.
    gone.removeAllListeners('console');
    await gone.route('**/storm*.bin', (route) => route.abort());
    await gone.evaluate(() => { location.hash = '#3sKAI20270105AA'; });
    await until(gone, 'level === "storm"');
    await until(gone, 'level === "castle"', 15_000);
    await until(gone, 'ready', 15_000);
    await gone.keyboard.press('ArrowUp');
    await until(gone, 'screen === "play"');
    assert.equal(await game(gone, 'level'), 'castle', 'a castle run was played by the rules of the storm');
    return 'a late game stays off the stage, a face chooses its game, a missing game leaves nothing behind';
  },

  async 'three games keep three scores, and one catch ends the storm'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    const crowd = await open(ctx, `${url}/crowd.html`);
    const page = await open(ctx, `${url}/?booth`);
    const walls: number[] = [];
    for (const [at, level, name] of [[1, 'heist', 'ZOE'], [2, 'storm', 'LEO']] as const) {
      await until(page, 'screen === "title"');
      await settle(page);
      assert.equal(await game(page, 'level'), 'castle', 'the next player does not start from the easy game');
      for (let i = 0; i < at; i++) await page.keyboard.press('ArrowRight');
      assert.equal(await game(page, 'level'), level);
      await until(page, 'ready');
      await page.keyboard.press('ArrowUp');
      await until(page, 'screen === "play"');
      if (level === 'storm') {
        // One real choice, then nothing: the hand that comes for a player who stops is the end.
        await until(page, 'choosing');
        await page.keyboard.press('ArrowLeft');
        await until(page, 'screen === "end"', 20_000);
        assert.match((await page.textContent('#end-habit'))!, /^(I guessed your gate (only )?\d+ of \d+ times\. )?Got you at wall \d+: /);
        assert.equal(await page.locator('#penalty.on').count(), 0, 'a storm took seconds away');
      } else {
        await pilotRun(page, (gate) => page.keyboard.press(KEYS[gate]!));
        await until(page, 'screen === "end"');
      }
      walls.push(await game<number>(page, 'rounds'));
      assert.match((await page.textContent('#end-best'))!, /^(Your first score here|Nothing to beat yet\. Go again)$/, 'a new visitor is compared with somebody else');
      await settle(page);
      await page.keyboard.press('ArrowLeft');
      await until(page, 'screen === "sign"');
      await settle(page);
      await page.keyboard.type(name);
      await page.keyboard.press('Enter');
      await until(page, 'screen === "report"');
      assert.match((await page.textContent('#report .who'))!, new RegExp(`${name} in The ${level}`, 'i'));
      assert.equal(await crowd.textContent('#board .who'), name);
      assert.equal(await crowd.locator('#board li').count(), 1, 'scores of two games are on one board');
      const link = new URL(await scan(page));
      assert.equal(decodeCard(link.hash.slice(1))!.level, level);
      const friend = await open(await b.newContext({ viewport: { width: 640, height: 360 } }), `${url}/${link.hash}`);
      await until(friend, 'screen === "title"');
      assert.equal(await game(friend, 'level'), level, 'a challenge opened another game');
      await friend.keyboard.press('ArrowRight');
      assert.equal(await game(friend, 'level'), level, 'a challenge can be moved to another game');
      await friend.close();
      await settle(page);
      await page.keyboard.press('ArrowLeft');
    }
    await until(page, 'screen === "title"');
    // Coming back to the title can ask for the records again. Until the answer is there, a card shows "…".
    await page.waitForFunction(() => [...document.querySelectorAll('#games .game-best')].every((card) => card.textContent !== '…'));
    const best = await page.locator('#games .game-best').allTextContents();
    assert.equal(best[0], 'Be the first');
    assert.match(best[1]!, /^ZOE /);
    assert.match(best[2]!, /^LEO /);
    return `simulated players: the heist went on for ${walls[0]} walls, the storm ended at wall ${walls[1]}`;
  },

  async 'music plays on the home screen from the first touch'(_b, url) {
    const strict = await launch(['--autoplay-policy=document-user-activation-required']);
    try {
      const lockedContext = await strict.newContext({ viewport: { width: 640, height: 360 } });
      await watchSound(lockedContext, true);
      const locked = await open(lockedContext, url);
      await settle(locked);
      await locked.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp' })));
      await until(locked, 'screen === "play"');
      await locked.evaluate(() => {
        const press = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft' }));
        const timer = setInterval(() => {
          const api = (window as unknown as HarnessWindow).unreadable;
          if (api.screen !== 'play' || api.rounds >= 2) { clearInterval(timer); return; }
          if (api.choosing || api.way !== null) press();
        }, 60);
      });
      await locked.waitForFunction(() => (window as unknown as HarnessWindow).unreadable.rounds >= 2, null, { timeout: 60_000 });
      const lockedStarts = await locked.evaluate(() => (window as unknown as SoundProbeWindow).soundProbe!.starts);
      assert.equal(lockedStarts.filter(({ state, offset }) => state === 'suspended' && offset === undefined).length, 0,
        'effects must not be queued while sound is locked');
      await locked.close();

      const deskContext = await strict.newContext({ viewport: { width: 640, height: 360 } });
      await watchSound(deskContext);
      const desk = await open(deskContext, url);
      await settle(desk);
      await desk.waitForFunction(() => (window as unknown as SoundProbeWindow).soundProbe?.starts.filter(({ offset }) => offset !== undefined).length === 6);
      await desk.keyboard.press('ArrowRight');
      await desk.waitForFunction(() => (window as unknown as SoundProbeWindow).soundProbe?.context?.state === 'running');
      assert.ok(await desk.evaluate(() => (window as unknown as SoundProbeWindow).soundProbe!.starts.some(({ offset }) => offset === undefined)),
        'the first key’s effect was not heard');
      await desk.close();

      const runnerContext = await strict.newContext({ viewport: { width: 640, height: 360 } });
      await watchSound(runnerContext);
      const runner = await open(runnerContext, url);
      await settle(runner);
      await runner.keyboard.press('ArrowUp');
      await nextHand(runner);
      assert.ok(await runner.evaluate(() => (window as unknown as SoundProbeWindow).soundProbe!.starts.some(({ state, offset }) => state === 'running' && offset === undefined)),
        'the first effect of a run started by its first key was not heard');
      await runner.close();
      return 'effects stay silent while locked and play after the first key';
    } finally {
      await strict.close();
    }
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

  async 'early, shut-gate and repeated-gate presses behave correctly'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 740, height: 360 } }), url);
    await settle(page);
    await page.keyboard.press('ArrowUp');
    await until(page, 'screen === "play"');

    const early = await nextHand(page);
    const earlyClock = early.clock;
    await page.keyboard.press(KEYS[early.way]!);
    await page.waitForFunction((rounds) => (window as unknown as HarnessWindow).unreadable.rounds > rounds, early.rounds, { timeout: 5000 });
    const earlyDelta = earlyClock - await game<number>(page, 'clock');
    assert.equal(await page.textContent('#verdict'), 'Got you!');
    assert.equal(await page.textContent('#scribble'), 'too early, wait for green');
    assert.ok(earlyDelta >= 2.95 && earlyDelta <= 3.25, `early press removed ${earlyDelta.toFixed(2)} seconds instead of 3`);
    assert.equal(await page.textContent('#penalty'), '−3');

    await page.waitForFunction(() => (window as unknown as HarnessWindow).unreadable.way === null, null, { timeout: 8000 });
    const next = await nextHand(page);
    const gates = { choice: next.choice, shut: otherGate(next.way, next.choice) };
    await page.keyboard.press(KEYS[gates.choice]!);
    await page.waitForTimeout(100);
    assert.equal(await game(page, 'way'), next.way, 'pressing the chosen gate changed the hand');
    assert.equal(await game(page, 'rounds'), next.rounds, 'pressing the chosen gate settled the wall');

    const shutClock = await game<number>(page, 'clock');
    await page.keyboard.press(KEYS[gates.shut]!);
    await page.waitForFunction((rounds) => (window as unknown as HarnessWindow).unreadable.rounds > rounds, next.rounds, { timeout: 5000 });
    const shutDelta = shutClock - await game<number>(page, 'clock');
    assert.equal(await page.textContent('#verdict'), 'Got you!');
    assert.ok(shutDelta >= 2.95 && shutDelta <= 3.25, `shut gate press removed ${shutDelta.toFixed(2)} seconds instead of 3`);
    assert.equal(await page.textContent('#penalty'), '−3');
    return `early and shut presses cost 3 seconds; the chosen gate was ignored (${gates.choice})`;
  },

  async 'the title demo follows the green gate and dodges a hand'(b, url) {
    const page = await open(await b.newContext({ viewport: { width: 740, height: 360 } }), url);
    await until(page, 'screen === "title"');
    const deadline = Date.now() + 45_000;
    let found = false;
    // Whether a hand comes is up to the scout, and one gap in four is longer than 5 seconds.
    while (Date.now() < deadline && !found) {
      await page.waitForFunction(() => (window as unknown as HarnessWindow).unreadable.way !== null, null, { timeout: Math.max(1, deadline - Date.now()) });
      const before = await page.evaluate(() => {
        const api = (window as unknown as HarnessWindow).unreadable;
        return { rounds: api.rounds, points: api.points, started: Date.now() };
      });
      await page.waitForFunction((rounds) => (window as unknown as HarnessWindow).unreadable.rounds > rounds, before.rounds, { timeout: 4000 });
      const points = await game<number>(page, 'points');
      const delay = Date.now() - before.started;
      if (points > before.points) {
        assert.ok(delay >= 300 && delay <= 1000, `the title bot reacted after ${delay} ms`);
        found = true;
      }
      await page.waitForFunction(() => (window as unknown as HarnessWindow).unreadable.way === null, null, { timeout: 8000 });
    }
    assert.ok(found, 'the title demo did not dodge any hand');
    return 'title demo dodged after a measured human-like delay';
  },

  async 'title framing follows a resized viewport'(b, url) {
    const size = { width: 768, height: 1024 };
    const resized = await open(await b.newContext({ viewport: { width: 1024, height: 768 } }), url);
    await until(resized, 'screen === "title"');
    await resized.setViewportSize(size);
    await resized.waitForTimeout(300);
    const afterResize = await game<{ hero: number; slide: number }>(resized, 'frameTarget');
    if (process.env.CHECK_SCREENSHOTS) await resized.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-resized-portrait.png` });

    const opened = await open(await b.newContext({ viewport: size }), url);
    await until(opened, 'screen === "title"');
    await opened.waitForTimeout(300);
    const atNewSize = await game<{ hero: number; slide: number }>(opened, 'frameTarget');
    if (process.env.CHECK_SCREENSHOTS) await opened.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-fresh-portrait.png` });
    assert.deepEqual(afterResize, atNewSize, `title frame target after resize is ${JSON.stringify(afterResize)}, but at the new size it is ${JSON.stringify(atNewSize)}`);
    return 'the title giant has the same frame target after rotation as on a fresh page at that size';
  },

  async 'tablet title bubbles stay clear of every chosen hunter'(b) {
    const online = await serveGame(0, boardWithChampions());
    const sizes = [[768, 1024], [820, 1180], [834, 1194], [1024, 1366]] as const;
    const levels = ['castle', 'heist', 'storm'] as const;
    const failures: string[] = [];
    const clearances = new Map<number, number[]>();
    const logoSizes = new Map<number, number>();
    try {
      const ctx = await b.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] } });
      const page = await open(ctx, online.url);
      await until(page, 'screen === "title"');
      await page.waitForFunction(() => [...document.querySelectorAll('#games .game-best')].every((el) => el.textContent?.startsWith('ACE ')));
      if (process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-768x1024.png` });
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        if (width === 820 && process.env.CHECK_SCREENSHOTS) await page.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-820x1180.png` });
        for (const level of levels) {
          await page.locator(`#games [data-level="${level}"]`).click();
          await page.waitForTimeout(300);
          const metrics = await titleBoxes(page), { bubble, tail, heads, logoLines } = metrics;
          const overlaps = (box: typeof bubble, head: typeof heads[number]) => box.left < head.right && box.right > head.left && box.top < head.bottom && box.bottom > head.top;
          const overlapsLine = (box: typeof bubble, line: typeof logoLines[number]) => box.left < line.right && box.right > line.left && box.top < line.bottom && box.bottom > line.top;
          const expectedLogoFont = width < 900 ? Math.min(width * 0.19, height * 0.12, height * 0.23 - 155) : Math.min(width * 0.19, height * 0.12);
          const minLogoFont = width === 768 ? 78 : width < 900 ? 110 : expectedLogoFont;
          logoSizes.set(width, metrics.logoFont);
          if (metrics.logoFont < minLogoFont - 0.1) failures.push(`logo font is too small at ${width}x${height}: ${metrics.logoFont}px (minimum ${minLogoFont}px)`);
          if (Math.abs(metrics.logoFont - expectedLogoFont) >= 0.1) failures.push(`logo font is wrong at ${width}x${height}: ${metrics.logoFont}px (expected ${expectedLogoFont}px)`);
          for (const head of heads) {
            if (overlaps(bubble, head) || overlaps(tail, head)) failures.push(`the ${head.level} hunter touches the speech bubble when ${level} is chosen at ${width}x${height}: ${JSON.stringify(metrics)}`);
          }
          for (const line of logoLines) {
            if (overlapsLine(bubble, line) || overlapsLine(tail, line)) failures.push(`the speech bubble or tail touches logo line ${line.line} when ${level} is chosen at ${width}x${height}: ${JSON.stringify(metrics)}`);
          }
          const edge = Math.max(bubble.bottom, tail.bottom);
          const left = Math.min(bubble.left, tail.left), right = Math.max(bubble.right, tail.right);
          const under = heads.filter((head) => head.left < right && head.right > left && head.bottom > bubble.top);
          const gap = under.length ? Math.min(...under.map((head) => head.top)) - edge : Infinity;
          const measured = clearances.get(width) ?? [];
          measured.push(gap);
          clearances.set(width, measured);
          if (gap < 10) failures.push(`bubble-to-head gap is under 10px at ${width}x${height}: ${gap}px (${JSON.stringify(metrics)})`);
        }
      }
      for (const width of [768, 820, 834]) {
        const closest = Math.min(...clearances.get(width)!);
        if (closest > 25) failures.push(`closest bubble-to-head gap exceeds 25px at ${width}px wide: ${closest}px`);
      }
      await ctx.close();

      const challengeContext = await b.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] } });
      const challengePage = await open(challengeContext, `${online.url}/#${challengeCard}`);
      await until(challengePage, 'screen === "title"');
      await challengePage.waitForFunction(() => document.querySelector('#games [aria-pressed="true"] .hunter') !== null);
      await challengePage.waitForTimeout(300);
      const metrics = await titleBoxes(challengePage), { bubble, tail, heads, logoLines } = metrics;
      const overlaps = (box: typeof bubble, head: typeof heads[number]) => box.left < head.right && box.right > head.left && box.top < head.bottom && box.bottom > head.top;
      const overlapsLine = (box: typeof bubble, line: typeof logoLines[number]) => box.left < line.right && box.right > line.left && box.top < line.bottom && box.bottom > line.top;
      if (metrics.logoFont < 78) failures.push(`logo font is too small on the challenge at 768x1024: ${metrics.logoFont}px`);
      for (const head of heads) if (overlaps(bubble, head) || overlaps(tail, head)) failures.push(`the challenge bubble touches the ${head.level} hunter at 768x1024: ${JSON.stringify(metrics)}`);
      for (const line of logoLines) if (overlapsLine(bubble, line) || overlapsLine(tail, line)) failures.push(`the challenge bubble or tail touches logo line ${line.line} at 768x1024: ${JSON.stringify(metrics)}`);
      await challengeContext.close();
      if (process.env.CHECK_SCREENSHOTS) {
        const phoneContext = await b.newContext({ viewport: { width: 390, height: 844 } });
        const phonePage = await open(phoneContext, online.url);
        await until(phonePage, 'screen === "title"');
        await phonePage.waitForFunction(() => [...document.querySelectorAll('#games .game-best')].every((el) => el.textContent?.startsWith('ACE ')));
        await phonePage.screenshot({ path: `${process.env.CHECK_SCREENSHOTS}-390x844.png` });
        await phoneContext.close();
      }
      assert.equal(failures.length, 0, failures.join('\n'));
      const fontReadings = sizes.map(([width]) => `${width}:${logoSizes.get(width)!.toFixed(1)}px`).join(', ');
      const gapReadings = sizes.map(([width]) => `${width}:${Math.min(...clearances.get(width)!).toFixed(1)}px`).join(', ');
      return `three selected hunters at four upright tablet sizes and a friend’s challenge stay clear of the bubble (logo ${fontReadings}; closest gaps ${gapReadings})`;
    } finally { online.stop(); }
  },

  async 'score, clock and bubble stay clear of each other and the gates'(b, url) {
    const sizes = [[390, 844, 'castle'], [375, 548, 'castle'], [640, 360, 'castle'], [740, 360, 'heist'], [1366, 768, 'heist'], [1600, 900, 'castle'], [1024, 768, 'castle'], [1440, 900, 'heist'], [1920, 1080, 'castle']] as const;
    // Five windows at a time: more would make the game too slow to measure.
    for (const some of [sizes.slice(0, 5), sizes.slice(5)]) await Promise.all(some.map(async ([width, height, level]) => {
      const context = await b.newContext({ viewport: { width, height } }), page = await open(context, url);
      await settle(page);
      if (level !== 'castle') {
        await page.click(`#games [data-level="${level}"]`);
        await until(page, `world === "${level}" && unreadable.ready`);
      }
      await page.keyboard.press('ArrowUp');
      await until(page, 'choosing');
      // The longest scores, in the smaller letters the game gives to five and six figures. Measure the letters, not the empty box around them.
      const touching = await page.evaluate(() => ['9,999', '99,999', '999,999'].filter((text, i) => {
        const points = document.getElementById('points')!;
        points.textContent = text;
        points.classList.toggle('five', i > 0);
        points.classList.toggle('long', i > 1);
        const streak = document.querySelector('#multiplier span')!, before = streak.textContent;
        streak.textContent = '×5, 28 in a row';
        const c = document.getElementById('clock-block')!.getBoundingClientRect();
        const hit = [points, streak].map((el) => el.getBoundingClientRect()).some((a) => a.right > c.left && a.bottom > c.top && a.left < c.right && a.top < c.bottom);
        streak.textContent = before;
        return hit;
      }));
      assert.deepEqual(touching, [], `these scores touch the clock at ${width}x${height}`);
      // The most the giant ever says at once: what it guessed at the last wall, and the longest habit.
      await page.evaluate(() => {
        for (const [id, text] of [['guessed', 'I guessed the right side. Wrong!'], ['watch-intro', 'My clue:'], ['watching', 'what you do after an escape']] as const) document.getElementById(id)!.textContent = text;
      });
      const hud = await page.evaluate(() => ['#leave', '#points', '#multiplier span', '#clock-block', '.hint'].map((selector) => {
        const el = document.querySelector<HTMLElement>(selector)!;
        const r = el.getBoundingClientRect();
        return { selector, visible: getComputedStyle(el).display !== 'none' && r.width > 0, x: r.x, y: r.y, width: r.width, height: r.height };
      }));
      const shown = hud.filter((box) => box.visible);
      const overlaps = (a: typeof shown[number], c: typeof shown[number]) => Math.min(a.x + a.width, c.x + c.width) > Math.max(a.x, c.x) && Math.min(a.y + a.height, c.y + c.height) > Math.max(a.y, c.y);
      for (let i = 0; i < shown.length; i++) for (const other of shown.slice(i + 1)) assert.ok(!overlaps(shown[i]!, other), `${shown[i]!.selector} touches ${other.selector} at ${width}x${height}: ${JSON.stringify({ a: shown[i], b: other })}`);
      // What the giant is watching shows in both its eyes. That is a hint, so all of both has to be in sight, and big enough to read.
      const eyes = await game<{ x: number; y: number; width: number; height: number }[]>(page, 'eyes');
      assert.equal(eyes.length, 2, 'the giant has two eyes');
      for (const eye of eyes) {
        assert.ok(eye.width > 20 && eye.x >= 0 && eye.y >= 0 && eye.x + eye.width <= width && eye.y + eye.height <= height, `one of the giant's eyes is not in the picture at ${width}x${height}: ${JSON.stringify(eye)}`);
        for (const box of shown) assert.ok(!overlaps(box, { ...eye, selector: 'eye', visible: true }), `${box.selector} covers one of the giant's eyes at ${width}x${height}: ${JSON.stringify({ box, eye })}`);
      }
      const gates = await game<{ x: number; y: number; size: number }[][]>(page, 'gates');
      for (const gate of gates.flat()) {
        if (gate.size < 12 || gate.x < -gate.size || gate.x > width + gate.size || gate.y < 0 || gate.y - gate.size > height) continue;
        const bounds = { x: gate.x - gate.size * 0.42, y: gate.y - gate.size, width: gate.size * 0.84, height: gate.size };
        for (const box of shown) {
          const hit = bounds.x < box.x + box.width && bounds.x + bounds.width > box.x && bounds.y < box.y + box.height && bounds.y + bounds.height > box.y;
          assert.ok(!hit, `${box.selector} covers a gate at ${width}x${height}: ${JSON.stringify({ box, bounds })}`);
        }
      }
      // Watch every picture while hands are out. The way out is fully clear for the first 0.45 seconds.
      // As the fist snaps shut at the end, a finger may cross the edge of it, but never more than a third.
      await page.evaluate(() => {
        const api = (window as unknown as HarnessWindow).unreadable, seen: unknown[] = [], early: unknown[] = [];
        Object.assign(window, { seen, early });
        const number = document.getElementById('gain')!;
        const scene = document.getElementById('stage')!;
        let opened = 0, out = 0;
        const look = () => {
          // The sign belongs to the lesson. A run keeps its own look.
          if (!document.getElementById('tag')!.hidden) early.push('the sign of the lesson');
          // While the gates are open there is no hand anywhere, and the points number has left for the score.
          if (!api.choosing) opened = 0;
          else {
            opened ||= performance.now();
            if (api.hand) early.push('a hand');
            if (api.bigStrokes) early.push(`${api.bigStrokes} big drawings`);
            const box = number.getBoundingClientRect();
            if (performance.now() - opened > 200 && Number(getComputedStyle(number).opacity) > 0.1) early.push(`the points number at ${Math.round(box.x)}, ${Math.round(box.y)}`);
          }
          // The flash of a hit ends at once: a slow fade would hide the dodge behind it.
          if (!scene.classList.contains('impact') && getComputedStyle(scene).filter !== 'none') early.push('the flash of a hit is still fading');
          const way = api.way, hand = api.hand;
          if (way === null) out = 0;
          else if (hand) {
            out ||= performance.now();
            seen.push({ way, hand, green: api.gates[api.rounds]![way]!, ms: Math.round(performance.now() - out) });
          }
          requestAnimationFrame(look);
        };
        look();
      });
      for (let i = 0; i < 2; i++) {
        const { rounds } = await nextHand(page);
        await until(page, `rounds > ${rounds}`, 20_000);
      }
      assert.deepEqual(await page.evaluate('early'), [], `seen while choosing at ${width}x${height}`);
      const seen = await page.evaluate('seen') as { way: Gate; hand: { x: number; y: number; width: number; height: number }; green: { x: number; y: number; size: number }; ms: number }[];
      assert.ok(seen.length > 10, `the hand or green gate was not measurable at ${width}x${height}`);
      for (const { hand, green, way, ms } of seen) {
        // The whole door, from post to post and from the lintel to the floor: `size` is only half its height.
        const half = green.size * 0.66, sameHeight = hand.y + hand.height > green.y - green.size && hand.y < green.y + green.size;
        const covered = sameHeight ? Math.max(0, Math.min(hand.x + hand.width, green.x + half) - Math.max(hand.x, green.x - half)) / (half * 2) : 0;
        assert.ok(covered <= (ms <= 450 ? 0 : 0.2), `the hand covers ${Math.round(covered * 100)}% of the green gate after ${ms} ms at ${width}x${height}: ${JSON.stringify({ hand, green, way })}`);
      }
      await context.close();
    }));
    return sizes.map(([width, height, level]) => `${level} ${width}x${height}`).join(', ');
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
  async 'game best text fits its cards at every size'(b) {
    const sizes = [[1366, 768], [1920, 1080], [1024, 768], [768, 1024], [440, 900], [390, 844], [360, 740], [844, 390]] as const;
    const cases = [
      { kind: 'record', text: 'WMW 188,888', label: '"Record: "', tallLabel: '"Record"' },
      { kind: 'today', text: 'WMW 188,888', label: '"Best today: "', tallLabel: '"Best"' },
      { kind: 'first', text: 'Be the first', label: '"Best today: "', tallLabel: '"Best"' },
    ] as const;
    const online = await serveGame(0, memoryStore());
    try {
      const page = await open(await b.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] } }), online.url);
      await settle(page);
      for (const scenario of cases) {
        await page.evaluate(({ kind, text }) => {
          for (const card of document.querySelectorAll<HTMLElement>('#games button')) {
            card.toggleAttribute('data-record', kind === 'record');
            card.querySelector<HTMLElement>('.game-best')!.textContent = text;
          }
        }, scenario);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          const tall = width <= height;
          const metrics = await page.locator('#games button').evaluateAll((cards) => cards.map((card) => {
            const best = card.querySelector<HTMLElement>('.game-best')!;
            const stakes = card.querySelector<HTMLElement>('.game-stakes')!;
            const range = document.createRange();
            range.selectNodeContents(best);
            const cardBox = card.getBoundingClientRect();
            const cardStyle = getComputedStyle(card);
            const stakesStyle = getComputedStyle(stakes);
            return {
              level: card.dataset.level,
              text: best.textContent,
              record: card.hasAttribute('data-record'),
              label: getComputedStyle(best, '::before').content,
              labelDisplay: getComputedStyle(best, '::before').display,
              textRight: range.getBoundingClientRect().right,
              textEdge: cardBox.right - Number.parseFloat(cardStyle.paddingRight),
              lines: range.getClientRects().length,
              cardHeight: cardBox.height,
              bestFontSize: Number.parseFloat(getComputedStyle(best).fontSize),
              stakesFontSize: Number.parseFloat(stakesStyle.fontSize),
              stakesHidden: stakesStyle.display === 'none',
            };
          }));
          for (const score of metrics) {
            assert.equal(score.text, scenario.text, `${score.level} has the wrong score at ${width}x${height}`);
            assert.equal(score.record, scenario.kind === 'record', `${score.level} has the wrong record marker at ${width}x${height}`);
            assert.equal(score.label, tall ? scenario.tallLabel : scenario.label, `${score.level} has the wrong label at ${width}x${height}`);
            if (tall) assert.equal(score.labelDisplay, 'block', `${score.level} label is not above the score at ${width}x${height}`);
            assert.equal(score.lines, 1, `${score.level} score wraps at ${width}x${height}: ${JSON.stringify(score)}`);
            assert.ok(score.textRight <= score.textEdge, `${score.level} score extends beyond the card's padding at ${width}x${height}: ${JSON.stringify(score)}`);
            if (!score.stakesHidden) assert.ok(score.bestFontSize >= score.stakesFontSize, `${score.level} score font is smaller than its stakes at ${width}x${height}: ${JSON.stringify(score)}`);
          }
          if (tall) {
            const heights = metrics.map((score) => score.cardHeight);
            assert.ok(Math.max(...heights) - Math.min(...heights) <= 1, `the three cards have different heights at ${width}x${height}: ${JSON.stringify(heights)}`);
          }
        }
      }
      return sizes.map((size) => size.join('x')).join(', ');
    } finally {
      online.stop();
    }
  },
  async 'the booth title refreshes its local best when the day changes'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    let reads = 0;
    await ctx.route('**/api/scores', (route) => {
      reads++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await ctx.addInitScript(() => {
      let now = new Date(2026, 11, 30, 23, 59, 30).getTime();
      const day = (at: number) => {
        const date = new Date(at);
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      };
      const yesterday = { id: 'yesterday', name: 'OLD', points: 9000, caught: 0, choices: 10, bestStreak: 10, at: now };
      const tomorrow = { id: 'tomorrow', name: 'NEW', points: 8000, caught: 0, choices: 10, bestStreak: 10, at: now + 60_000 };
      localStorage.setItem(`unreadable.board2.${day(now)}`, JSON.stringify([yesterday]));
      localStorage.setItem(`unreadable.board2.${day(now + 60_000)}`, JSON.stringify([tomorrow]));
      Date.now = () => now;
      const nativeInterval = window.setInterval.bind(window);
      window.setInterval = ((handler: TimerHandler, delay = 0, ...args: unknown[]) => nativeInterval(handler, delay === 60_000 ? 50 : delay, ...args)) as typeof window.setInterval;
      Object.assign(window, { nextLocalDay: () => { now += 60_000; } });
    });
    const page = await open(ctx, `${url}/?booth`);
    await settle(page);
    assert.equal(await page.locator('#title-board .who').first().textContent(), 'OLD');
    assert.equal(await page.locator('#games [data-level="castle"] .game-best').textContent(), 'OLD 9,000');
    await page.evaluate(() => (window as unknown as { nextLocalDay: () => void }).nextLocalDay());
    await page.waitForFunction(() => document.querySelector('#title-board .who')?.textContent === 'NEW', null, { timeout: 3000 });
    assert.equal(await page.locator('#games [data-level="castle"] .game-best').textContent(), 'NEW 8,000');
    assert.equal(reads, 1, 'the title refresh made another world-board request');
    return 'the stand title moves to the new local day without another world-board request';
  },
  async 'successive runs compare the same game and fit the end card'(b, url) {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(() => {
      const readEvents: { level: string; read: number; choices: number }[] = [];
      Object.assign(window, { readEvents });
      const channel = new BroadcastChannel('unreadable');
      channel.onmessage = ({ data }: MessageEvent<{ type: string; level: string; read: number; choices: number }>) => {
        if (data.type === 'finish') readEvents.push({ level: data.level, read: data.read, choices: data.choices });
      };
    });
    const page = await open(ctx, `${url}/?booth`);
    await settle(page);
    for (let i = 0; i < 200 && await game(page, 'screen') !== 'play'; i++) {
      await page.keyboard.press(await game(page, 'screen') === 'lesson' ? 'ArrowDown' : 'ArrowUp');
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    }
    assert.equal(await game(page, 'screen'), 'play', 'the title and lesson respond after repeated presses');
    await page.clock.install();
    await page.evaluate(() => {
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 50);
      window.cancelAnimationFrame = (timer) => window.clearTimeout(timer);
    });
    const advanceUntil = async (test: string, steps = 2000) => {
      for (let i = 0; i < steps; i++) {
        if (await page.evaluate(`window.unreadable && (${test})`)) return;
        await page.clock.runFor(250);
      }
      const state = await page.evaluate(() => {
        const api = (window as unknown as HarnessWindow & { unreadable: HarnessApi & { ready: boolean; level: string } }).unreadable;
        return { screen: api.screen, ready: api.ready, level: api.level, loading: 'loading' in document.body.dataset };
      });
      throw new Error(`The game did not reach ${test}: ${JSON.stringify(state)}`);
    };
    const eventAt = async (index: number) => {
      await advanceUntil(`readEvents.length > ${index}`, 100);
      return page.evaluate((n) => (window as unknown as { readEvents: { level: string; read: number; choices: number }[] }).readEvents[n]!, index);
    };
    const driveRun = async () => {
      let wall = -1, chose = false, handledHand = false;
      for (let i = 0; i < 500; i++) {
        const state = await page.evaluate(() => {
          const api = (window as unknown as HarnessWindow).unreadable;
          return { screen: api.screen, choosing: api.choosing, way: api.way, rounds: api.rounds };
        });
        if (state.screen === 'end') return;
        assert.equal(state.screen, 'play', `the run left play before its result: ${state.screen}`);
        if (state.rounds !== wall) { wall = state.rounds; chose = false; handledHand = false; }
        if (state.choosing && !chose) { chose = true; await page.keyboard.press('ArrowUp'); }
        else if (state.way !== null && !handledHand) { handledHand = true; await page.keyboard.press(KEYS[state.way]!); }
        await page.clock.runFor(250);
      }
      throw new Error('The run did not reach its result within 125 simulated seconds');
    };
    const startRun = async () => {
      for (let i = 0; i < 400; i++) {
        const screen = await game(page, 'screen');
        if (screen === 'play') return;
        await page.keyboard.press(screen === 'lesson' ? 'ArrowDown' : 'ArrowUp');
        await page.clock.runFor(250);
      }
      throw new Error(`The run did not start after repeated presses; screen is ${await game(page, 'screen')}`);
    };
    const playRun = async (index: number, start = false) => {
      if (start) await startRun();
      await driveRun();
      const summary = await eventAt(index);
      assert.ok(summary.choices > 3, 'a completed run had too few choices for a comparison');
      return { summary };
    };

    const first = await playRun(0);
    assert.equal(await page.locator('#end-facts .last').count(), 0, 'the first run has no earlier run to compare');
    assert.match((await page.textContent('#end-habit'))!, /^I guessed your gate (only )?\d+ of \d+ times\./, 'without a comparison the bubble keeps its guessed-gate sentence');

    await advanceUntil('unreadable.ready');
    await page.click('#end-sign');
    const afterSignClick = await page.evaluate(() => ({ screen: (window as unknown as HarnessWindow).unreadable.screen, saved: document.getElementById('end-saved')?.textContent, signHidden: document.getElementById('sign')?.hidden }));
    assert.equal(afterSignClick.screen, 'sign', `the guest’s first hand-sign should open the sign screen: ${JSON.stringify(afterSignClick)}`);
    await advanceUntil('unreadable.screen === "sign"');
    await advanceUntil('unreadable.ready');
    await page.keyboard.type('KAI');
    await page.click('#sign-done');
    await advanceUntil('unreadable.screen === "report"');
    await advanceUntil('unreadable.ready');
    await page.click('#again');
    await advanceUntil('unreadable.screen === "play"');
    const second = await playRun(1);
    const compareText = (last: typeof first.summary, current: typeof first.summary) => [`Giant guessed last run ${last.read} of ${last.choices}`, `Giant guessed this run ${current.read} of ${current.choices}`];
    const compared = () => page.locator('#end-facts :is(.last, .this)').allTextContents();
    assert.deepEqual(await compared(), compareText(first.summary, second.summary));
    assert.doesNotMatch((await page.textContent('#end-habit'))!, /I guessed your gate/, 'the bubble does not repeat the current numbers');

    const third = await playRun(2, true);
    assert.deepEqual(await compared(), compareText(second.summary, third.summary), 'the third run replaces the previous comparison');

    // The full end card, with real comparison numbers and every optional result, at each requested size.
    await page.evaluate(() => {
      const $ = (id: string) => document.getElementById(id)!;
      $('end-result').hidden = false;
      $('end-result').className = 'slab win';
      $('end-result').textContent = 'You beat KAI by 104,250!';
      $('end-points').textContent = '1,144,500';
      $('end-points').classList.add('long');
      $('end-best').textContent = 'New best! 104,250 better';
      $('end-best').classList.add('new');
      $('end-best').style.animation = 'none';
      $('end-first').hidden = false;
      $('end-sign-text').textContent = 'Sign the board';
      const compared = [...document.querySelectorAll('#end-facts :is(.last, .this)')].map((row) => row.outerHTML).join('');
      $('end-facts').innerHTML = ['Hands dodged|22 of 26', 'Fastest dodge|0.31 s', 'Longest in a row|34'].map((row) => `<div><dt>${row.split('|')[0]}</dt><dd class="num">${row.split('|')[1]}</dd></div>`).join('') + compared;
    });
    const sizes = [[1920, 1080], [1366, 768], [844, 390], [390, 844]] as const;
    const screenshots = process.env.CHECK_SCREENSHOTS;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      const boxes = await page.evaluate(() => {
        const ids = ['end-habit', 'end-result', 'end-points', 'end-best', 'end-facts', 'end-again', 'end-sign', 'leave'];
        return ids.map((id) => {
          const element = document.getElementById(id)!;
          const range = document.createRange();
          range.selectNodeContents(element);
          const text = id === 'end-points' ? range.getBoundingClientRect() : element.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          return { id, left: text.left, right: text.right, top: text.top, bottom: text.bottom, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, box };
        });
      });
      for (const [i, a] of boxes.entries()) {
        assert.ok(a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height, `#${a.id} is cut off at ${width}x${height}: ${JSON.stringify(a)}`);
        assert.ok(a.scrollWidth <= a.clientWidth + 2, `#${a.id} text is clipped at ${width}x${height}: ${JSON.stringify(a)}`);
        for (const c of boxes.slice(i + 1)) assert.ok(Math.min(a.right, c.right) - Math.max(a.left, c.left) <= 2 || Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) <= 2, `#${a.id} overlaps #${c.id} at ${width}x${height}: ${JSON.stringify([a, c])}`);
      }
      if (screenshots && [[1366, 768], [844, 390], [390, 844]].some(([w, h]) => w === width && h === height)) {
        await page.screenshot({ path: `${screenshots}-${width}x${height}.png` });
      }
    }
    await page.setViewportSize({ width: 1366, height: 768 });

    await advanceUntil('unreadable.ready');
    await page.click('#others [data-level="heist"]');
    await advanceUntil('unreadable.level === "heist" && unreadable.screen === "play"');
    await driveRun();
    const heist = await eventAt(3);
    assert.equal(heist.level, 'heist');
    assert.ok(heist.choices > 3);
    assert.equal(await page.locator('#end-facts .last').count(), 0, 'another game does not use this game’s remembered run');
    assert.match((await page.textContent('#end-habit'))!, /^I guessed your gate (only )?\d+ of \d+ times\./, 'without a same-game comparison the bubble is unchanged');

    // Leaving in the middle and changing visitors must not carry the run memory to the next booth guest.
    await advanceUntil('unreadable.ready');
    await startRun();
    await page.click('#leave');
    await advanceUntil('unreadable.screen === "title"');
    await advanceUntil('unreadable.screen === "title" && unreadable.level === "castle" && !sessionStorage.getItem("unreadable.player.name")');
    await advanceUntil('unreadable.ready');
    const visitor = await playRun(4, true);
    assert.equal(visitor.summary.level, 'castle');
    assert.equal(await page.locator('#end-facts .last').count(), 0, 'the next booth visitor sees no earlier visitor’s run');
    return 'three Castle runs roll forward, Heist and the next booth visitor start clean, and the full comparison card fits the four requested sizes';
  },
  async 'nothing is cut off at common sizes'(b, url) {
    const sizes = [[1920, 1080], [1366, 768], [1024, 768], [390, 844], [360, 740], [844, 390], [640, 360]] as const;
    // Once as at a booth, and once with a full world board and the longest names it can hold.
    const store = memoryStore(), full = emptyWorld(worldDay(Date.now()));
    for (const l of LEVEL_IDS) {
      full.today[l] = Array.from({ length: SHOWN }, () => ({ name: 'WWW', points: 1_144_500 }));
      full.champions[l] = { name: 'WWW', points: 1_144_500, day: full.day, network: 'instagram', handle: 'w'.repeat(30) };
    }
    store.world = { ...full, rev: 1 };
    const online = await serveGame(0, store);
    // Seven games open together, and then the other seven. All at once they would only wait for each other.
    for (const from of [url, online.url]) await Promise.all(sizes.map(async ([width, height]) => {
      const world = from !== url, ctx = await b.newContext({ viewport: { width, height } });
      // A player with a full report, so every button that the title can have is there.
      if (world) await ctx.addInitScript((card) => {
        localStorage.setItem('unreadable.player.name', 'WWW');
        localStorage.setItem('unreadable.player.runs.WWW', JSON.stringify(Array(30).fill(card)));
      }, challengeCard);
      const page = await open(ctx, world ? from : `${from}/?booth`);
      await settle(page);
      if (world) await page.waitForSelector('#champion:not([hidden])');
      const check = async (screen: string, ids: string[]) => {
        for (const id of ids) {
          const box = await page.locator(id).first().boundingBox();
          assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${id} is cut off on ${screen} at ${width}x${height}: ${JSON.stringify(box)}`);
        }
      };
      // Small screens leave the board out, so the scout's face stays in view.
      const board = await page.locator('.today').isVisible();
      assert.equal(board, width > height && height > 560, `the board is wrong on the title at ${width}x${height}`);
      await check('title', ['.logo > span:nth-child(1)', '.logo > span:nth-child(2)', '.logo > span:nth-child(3)', '#says', '#games [data-level="castle"]', '#games [data-level="heist"]', '#games [data-level="storm"]', '.start', ...(world ? ['#my-report', '#who', '#sound'] : ['#open-staff']), ...(board ? ['.today'] : []), ...(world ? ['#champion'] : [])]);
      const boxes = await Promise.all(['.logo', '#says', '#games', '.start', '#title nav', ...(board ? ['.today'] : []), ...(world ? ['#champion'] : [])].map(async (id) => ({ id, ...(await page.locator(id).boundingBox())! })));
      for (const [i, a] of boxes.entries()) for (const c of boxes.slice(i + 1)) {
        const over = Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x) > 12 && Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y) > 12;
        assert.ok(!over, `${a.id} and ${c.id} overlap on the title at ${width}x${height}`);
      }
      await page.keyboard.press('ArrowUp');
      await until(page, 'choosing');
      assert.equal((await page.textContent('.hint-line'))!.replace(/\s+/g, ' ').trim(), "Pick a gate. I'm guessing which one!", 'the first wall does not say the rule');
      if (world) {
        await page.evaluate(() => {
          const form = document.getElementById('claim') as HTMLDialogElement;
          form.showModal();
          form.dispatchEvent(new Event('input'));
        });
        await check('the account form', ['#claim-title', '#handle', '#claim-form [type="submit"]', '#claim-no']);
        await page.evaluate(() => (document.getElementById('claim') as HTMLDialogElement).close());
      }
      await check('play', ['#points', '.score', '#clock-block', '.hint', '#prompt', '#lanes']);
      // The biggest scores at the end of a run. Measure the letters, not the box around them.
      const wide = await page.evaluate(() => {
        document.body.dataset.screen = 'sign';
        const points = document.getElementById('sign-points')!;
        return ['99,950', '999,950', '1,144,500'].map((text) => {
          points.textContent = text;
          points.classList.toggle('long', text.length > 6);
          const range = document.createRange();
          range.selectNodeContents(points);
          const { left, right } = range.getBoundingClientRect();
          return { text, left, right };
        });
      });
      // The end screen with everything on it at once: a challenge, a long score, the longest habit and "first today".
      const end = await page.evaluate(() => {
        const $ = (id: string) => document.getElementById(id)!;
        document.body.dataset.screen = 'end';
        $('end-result').hidden = $('end-first').hidden = false;
        $('end-result').textContent = 'You beat KAI by 104,250!';
        $('end-points').textContent = '1,144,500'; $('end-points').classList.add('long');
        $('end-best').textContent = 'New best! 104,250 better'; $('end-best').classList.add('new'); $('end-best').style.animation = 'none';
        $('end-habit').textContent = 'I know you now. You moved one gate along, left to middle to right, 14 of 28 times.';
        $('end-facts').innerHTML = ['Hands dodged|22 of 26', 'Fastest dodge|0.31 s', 'Longest in a row|34'].map((row) => `<div><dt>${row.split('|')[0]}</dt><dd>${row.split('|')[1]}</dd></div>`).join('');
        return ['end-habit', 'end-result', 'end-points', 'end-best', 'end-facts', 'end-again', 'end-sign'].map((id) => {
          const range = document.createRange();
          range.selectNodeContents($(id));
          const box = id === 'end-points' ? range.getBoundingClientRect() : $(id).getBoundingClientRect();
          return { id, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
        });
      });
      for (const [i, a] of end.entries()) {
        assert.ok(a.left >= 0 && a.right <= width && a.top >= 0 && a.bottom <= height, `#${a.id} is cut off on the end screen at ${width}x${height}: ${JSON.stringify(a)}`);
        for (const c of end.slice(i + 1)) assert.ok(Math.min(a.right, c.right) - Math.max(a.left, c.left) <= 2 || Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) <= 2, `#${a.id} and #${c.id} overlap on the end screen at ${width}x${height}: ${JSON.stringify([a, c])}`);
      }
      for (const { text, left, right } of wide) assert.ok(left >= 4 && right <= width - 4, `${text} is cut off at the end of a run at ${width}x${height}: ${left} to ${right}`);
      await page.close();
    })).catch((e) => { online.stop(); throw e; });
    online.stop();
    return sizes.map((s) => s.join('x')).join(', ');
  },
};

const server = await serveGame();
const browser = await launch();
let failed = 0;
async function check(name: string): Promise<void> {
  const owned: BrowserContext[] = [];
  const scopedBrowser = new Proxy(browser, {
    get(target, property) {
      if (property === 'newContext') return async (...args: Parameters<Browser['newContext']>) => {
        const context = await target.newContext(...args);
        contexts.add(context);
        owned.push(context);
        return context;
      };
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  try {
    console.log(`pass  ${name}: ${await checks[name]!(scopedBrowser, server.url)}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${(e as Error).stack ?? (e as Error).message}`);
  } finally {
    await Promise.all(owned.map((context) => context.close().catch(() => undefined)));
  }
}
const only = process.env.CHECK_ONLY?.split('|');
const names = Object.keys(checks).filter((name) => !only || only.some((part) => name.includes(part)));
// The title demo times a reaction with a clock, the music check opens a browser of its own, the lesson opens three games and the staff timeout simulates minutes of frames, so they need a quiet computer.
const quiet = names.filter((n) => /^(the title demo|music plays|the first-time|staff settings)/.test(n));
const long = names.filter((n) => /^a (full run|player who)|^(three games|leaving|early, shut|score, clock|the end of|the world board)/.test(n));
// Four at a time, the long ones first. With more, one graphics chip draws so many games that they all run late.
const waiting = [...long, ...names.filter((n) => !long.includes(n) && !quiet.includes(n))];
await Promise.all(Array.from({ length: 4 }, async () => { for (let name = waiting.shift(); name; name = waiting.shift()) await check(name); }));
for (const name of quiet) await check(name);
for (const context of contexts) await context.close().catch(() => undefined);
// Takes a minute, so a check of one part leaves it out unless asked for.
if (!only || only.some((part) => 'frame rate'.includes(part))) try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await open(context, server.url);
  await page.waitForTimeout(800);
  const rates: string[] = [];
  for (const level of ['castle', 'heist', 'storm']) {
    if (level !== 'castle') await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => !('loading' in document.body.dataset), null, { polling: 100, timeout: 20_000 });
    assert.equal(await game(page, 'level'), level);
    // A warm computer gets a slightly softer picture after a few seconds. What counts is the speed it then keeps.
    await page.waitForTimeout(8000);
    // Three samples of 300 frames. A chip changes its own clock now and then, so the middle one counts and the lowest is shown.
    const samples: number[] = [];
    for (let i = 0; i < 3; i++) samples.push(await page.evaluate(() => new Promise<number>((resolve) => {
      let first = 0, n = 0;
      const sample = (now: number) => {
        first ||= now;
        if (n++ < 300) requestAnimationFrame(sample);
        else resolve(300_000 / (now - first));
      };
      requestAnimationFrame(sample);
    })));
    const [low, fps] = samples.sort((x, y) => x - y) as [number, number, number];
    assert.ok(fps >= 55, `${level} averaged ${fps.toFixed(1)} fps at 1920x1080 after adaptive quality settled`);
    rates.push(`${level} ${fps.toFixed(1)} (lowest ${low.toFixed(1)})`);
  }
  console.log(`pass  isolated frame rate at 1920x1080 after adaptive quality: ${rates.join(', ')} fps`);
  await context.close();
} catch (e) {
  failed++;
  console.log(`FAIL  isolated frame rate at 1920x1080: ${(e as Error).message}`);
}
if (problems.length) { failed++; console.log(`FAIL  page errors:\n${[...new Set(problems)].join('\n')}`); }
else console.log('pass  no page errors');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
