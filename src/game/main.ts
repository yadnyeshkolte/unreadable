import './game.css';
import { selfAware } from '../engine/bots.ts';
import { GAME, howSure } from '../engine/config.ts';
import { summarise } from '../engine/habits.ts';
import { randomSeed } from '../engine/rng.ts';
import { multiplier, type Hint, type Reveal, type Run } from '../engine/run.ts';
import type { Gate, Outcome } from '../engine/types.ts';
import { reasonText, watchingText } from '../engine/words.ts';
import { dayOf, openBoard, type Entry } from '../shared/board.ts';
import { boardHtml } from '../shared/boardView.ts';
import { crowdSender } from '../shared/channel.ts';
import { challengeProgress, challengeResult, challengeTitle, readChallenge, type ChallengeTarget } from '../shared/challenge.ts';
import { encodeCard } from '../shared/codec.ts';
import { lookFor } from '../shared/looks.ts';
import { cleanName } from '../shared/names.ts';
import { goOffline } from '../shared/offline.ts';
import { qrSvg, reportLink } from '../shared/qr.ts';
import { fmt, ordinal, reportHtml } from '../shared/reportView.ts';
import { Input, type Press } from './input.ts';
import { Play, type PlayEvents } from './play.ts';
import { Sound } from './sound.ts';
import { Stage } from './stage.ts';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

/**
 * `?soak` plays by itself forever, for checking a booth machine before the doors open.
 * It keeps its own board, so test runs never mix with real scores. `&speed=20` hurries it up.
 */
const query = new URLSearchParams(location.search);
const soak = query.has('soak');
const speed = soak ? Math.min(120, Math.max(1, Number(query.get('speed')) || 1)) : 1;
const space = soak ? 'soak.' : '';
let challenge = readChallenge(location.hash);
let runChallenge: ChallengeTarget | null = null;

const board = openBoard(space);
const tell = crowdSender(space);
// Shirt numbers, boards and signs are drawn with the display font, so have it ready first. Never wait long for it.
await Promise.race([document.fonts.load('900 100px "Anybody Variable"', 'Unreadable 0123456789'), new Promise((r) => setTimeout(r, 1500))]);
const stage = new Stage($<HTMLCanvasElement>('stage'));
const sound = new Sound(!soak && localGet('unreadable.sound') !== 'off');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
stage.calm = calm.matches;
calm.addEventListener('change', () => (stage.calm = calm.matches));

type Screen = 'title' | 'play' | 'sign' | 'report';
const SIGN_SECONDS = 25;
const REPORT_SECONDS = 35;
/** Presses are ignored for a moment after a screen appears, so nobody skips it by accident. */
const GRACE = 0.55;

let screen: Screen = 'title';
let since = 0;
let play: Play | null = null;
let finished: Run | null = null;
let letters = [0, 0, 0];
let spot = 0;
let overFor = -1;
let botWait = 0;
let newId: string | undefined;
let runs = 0;
let challengePassed = false;

function localGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function localSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* the setting lasts until the page closes */ }
}

/** The giant steps up on the title, and wide screens move it over to leave the left side to the words. */
function frameTitle(): void {
  const wide = innerWidth > 900 && innerWidth > innerHeight;
  stage.pose(screen === 'title', screen === 'title' && wide ? 0.215 : 0);
}

function show(next: Screen): void {
  screen = next;
  since = 0;
  document.body.dataset.screen = next;
  frameTitle();
}

// Marker drawing and pop-ups. They run on their own clocks, so they never hold up the next wall.
let ringGate: { index: number; gate: Gate } | null = null;
let scribbleLeft = 0;
const ring = $<SVGEllipseElement>('ring');
const scribble = $('scribble');

const call = $('call');

/** The verdict and the scout's reason, slapped across the bottom of the picture. */
function scrawl(outcome: Outcome, text: string, seconds: number): void {
  $('verdict').textContent = outcome === 'escaped' ? 'Past it!' : outcome === 'dodged' ? 'Dodged it!' : outcome === 'caught' ? 'Read you!' : 'Too slow!';
  scribble.textContent = text;
  call.className = '';
  void call.offsetWidth;
  call.className = `on ${outcome}`;
  scribbleLeft = seconds;
}

function wipe(): void {
  ringGate = null;
  ring.classList.remove('on');
  call.className = '';
  $('gain').classList.remove('on');
}

function drawRing(): void {
  const at = ringGate && stage.gateOnScreen(ringGate.index, ringGate.gate);
  if (!at) {
    ring.classList.remove('on');
    return;
  }
  ring.setAttribute('cx', String(at.x));
  ring.setAttribute('cy', String(at.y));
  ring.setAttribute('rx', String(at.size * 0.92));
  ring.setAttribute('ry', String(at.size * 1.25));
  ring.setAttribute('transform', `rotate(-14 ${at.x} ${at.y})`);
  ring.classList.add('on');
}

const sure = $('sure');
sure.innerHTML = '<i></i>'.repeat(10);

function showPoints(run: Run): void {
  $('points').textContent = fmt(run.points);
  const status = $('challenge-status');
  status.hidden = !runChallenge;
  if (runChallenge) {
    const progress = challengeProgress(runChallenge, run.points);
    if (progress.passed && !challengePassed) {
      challengePassed = true;
      status.classList.remove('pop');
      void status.offsetWidth;
      status.classList.add('pop');
      sound.pass();
    }
    status.textContent = challengePassed ? `You beat ${runChallenge.name}` : progress.text;
    status.classList.toggle('won', challengePassed);
  }
  const m = multiplier(run.streak);
  const chip = $('multiplier');
  chip.dataset.times = String(m);
  chip.firstElementChild!.textContent = m > 1 ? `×${m}, ${run.streak} in a row` : run.streak ? `${run.streak} in a row` : '';
}

const live: PlayEvents = {
  open(run, hint: Hint, last: Outcome | null) {
    const watching = watchingText(hint, last);
    $('watching').textContent = watching;
    // A third is blind luck, so the bar starts empty there.
    const lit = Math.round(howSure(hint.sureness) * 10);
    [...sure.children].forEach((el, i) => el.classList.toggle('on', i < lit));
    $('sure-text').textContent = lit < 2 ? 'Guessing' : lit < 5 ? 'Has an idea' : lit < 8 ? 'Quite sure' : 'Very sure';
    $('lanes').classList.toggle('on', run.index < 3);
    sound.open();
    tell({ type: 'open', round: run.index, ...run.wall, sureness: hint.sureness, watching, look: lookFor(hint, last), points: run.points, streak: run.streak });
  },
  commit(run, { round, read, streak }: Reveal) {
    const before = run.rounds.at(-2);
    const reason = round.outcome === 'froze' ? 'too slow' : reasonText(read, round, before?.choice ?? null, before?.outcome ?? null);
    ringGate = { index: run.index - 1, gate: round.guess };
    $('lanes').classList.remove('on');
    scrawl(round.outcome, reason, 1.15);
    sound.choose();
    tell({ type: 'reveal', round: run.index - 1, choice: round.choice, guess: round.guess, outcome: round.outcome, reason, points: run.points, streak });
  },
  impact(run, { round, streak }: Reveal) {
    showPoints(run);
    if (round.outcome === 'escaped') {
      const gain = $('gain');
      gain.textContent = `+${fmt(round.points)}`;
      gain.style.left = `${[27, 50, 73][round.choice!]}%`;
      gain.classList.toggle('big', round.choice === round.coin);
      gain.classList.remove('on');
      void gain.offsetWidth;
      gain.classList.add('on');
      sound.rip(streak);
      if (round.choice === round.coin) sound.coin(round.big);
      sound.layer = multiplier(streak);
    } else {
      sound.caught();
      sound.layer = 1;
    }
  },
  done(run) {
    finished = run;
    overFor = 0;
    sound.stop();
    sound.finish();
  },
  abandoned() {
    toTitle();
  },
};
const silent: PlayEvents = { open() {}, commit() {}, impact() {}, done: demo, abandoned: demo };

function demo(): void {
  wipe();
  play = new Play(randomSeed(), stage, silent);
}

function refreshChallenge(): void {
  challenge = readChallenge(location.hash);
  $('says').textContent = challenge ? challengeTitle(challenge) : 'I learn how you think. Try to get past me.';
}

function toTitle(): void {
  sound.stop();
  finished = null;
  overFor = -1;
  runChallenge = null;
  refreshChallenge();
  demo();
  $('title-board').innerHTML = boardHtml(board.day(dayOf(Date.now())), 5, newId);
  show('title');
  tell({ type: 'idle' });
}

function startRun(): void {
  refreshChallenge();
  runChallenge = challenge;
  wipe();
  newId = undefined;
  finished = null;
  overFor = -1;
  challengePassed = false;
  $('challenge-status').classList.remove('pop', 'won');
  sound.wake();
  sound.start();
  play = new Play(randomSeed(), stage, live);
  showPoints(play.run);
  $('count').textContent = `${GAME.seconds} seconds left`;
  $('watching').textContent = 'nothing yet';
  $('sure-text').textContent = 'Guessing';
  for (const el of sure.children) el.classList.remove('on');
  show('play');
  $('lanes').classList.add('on');
  tell({ type: 'start' });
}

function toSign(run: Run): void {
  wipe();
  letters = [0, 0, 0];
  spot = 0;
  $('sign-points').textContent = fmt(run.points);
  $('sign-place').textContent = `${ordinal(board.placeFor(run.points, dayOf(Date.now())))} today. Leave your letters.`;
  drawLetters();
  show('sign');
}

function drawLetters(): void {
  $('letters').innerHTML = letters
    .map((l, i) => `<div class="${i === spot ? 'now' : ''}"><button type="button" tabindex="-1" data-turn="${i},1" aria-label="Next letter">▲</button><span>${String.fromCharCode(65 + l)}</span><button type="button" tabindex="-1" data-turn="${i},-1" aria-label="Previous letter">▼</button></div>`)
    .join('');
}

function turn(i: number, by: number): void {
  spot = i;
  letters[i] = (letters[i]! + by + 26) % 26;
  since = Math.min(since, 5);
  sound.letter();
  drawLetters();
}

function sign(): void {
  const run = finished;
  if (!run || screen !== 'sign') return;
  finished = null;
  const name = cleanName(letters.map((l) => String.fromCharCode(65 + l)).join(''));
  const at = Date.now();
  const s = summarise(run.rounds);
  const code = encodeCard({ name, day: dayOf(at), rounds: run.rounds });
  const result = runChallenge ? challengeResult(runChallenge, run.points) : null;
  const verdict = $('challenge-verdict');
  verdict.hidden = !result;
  verdict.className = `challenge-verdict slab ${result?.result ?? ''}`;
  verdict.textContent = result?.text ?? '';
  const returnLink = $<HTMLAnchorElement>('challenge-return');
  returnLink.hidden = !runChallenge;
  returnLink.href = runChallenge ? reportLink(code) : '';
  const entry: Entry = { id: `${at}-${runs}`, name, points: run.points, caught: s.caught, choices: s.choices, bestStreak: run.bestStreak, at, card: code };
  const place = board.add(entry);
  newId = entry.id;
  runs++;
  $('report-body').innerHTML = reportHtml({
    name,
    points: run.points,
    rounds: run.rounds,
    place: `${ordinal(place)} today`,
    side: `${qrSvg(reportLink(code))}<p>Scan to keep this report on your phone.</p>`,
  });
  $('report').scrollTop = 0;
  sound.signed();
  show('report');
  tell({ type: 'finish', points: run.points, verdict: s.verdict, read: s.read, caught: s.caught, choices: s.choices, habit: s.habits[0]?.text ?? null });
  tell({ type: 'board' });
}

function press(p: Press): void {
  if (staff.open) return;
  sound.wake();
  if (screen === 'play') {
    if (p !== 'down') play?.choose(p === 'left' ? 0 : p === 'up' ? 1 : 2);
    return;
  }
  if (since < GRACE) return;
  if (screen === 'title') startRun();
  else if (screen === 'sign') {
    if (p === 'up') turn(spot, 1);
    else if (p === 'down') turn(spot, -1);
    else if (p === 'left') { spot = Math.max(0, spot - 1); drawLetters(); }
    else if (spot === 2) sign();
    else { spot++; drawLetters(); }
  } else if (p === 'up') startRun();
  else if (p !== 'down') toTitle();
}

const input = new Input(press);
input.taps($('taps'));

// On the sign screen a real keyboard can simply type the letters.
window.addEventListener('keydown', (e) => {
  if (staff.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (screen === 'sign' && since >= GRACE) {
    if (/^Key[A-Z]$/.test(e.code) && e.key.length === 1 && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const n = e.key.toUpperCase().charCodeAt(0) - 65;
      if (n >= 0 && n < 26) {
        letters[spot] = n;
        spot = Math.min(2, spot + 1);
        drawLetters();
        sound.letter();
      }
    } else if (e.code === 'Enter' && !e.repeat) { e.preventDefault(); sign(); }
  } else if (e.shiftKey && e.code === 'KeyS' && screen === 'title') openStaff();
}, true);

$('letters').addEventListener('click', (e) => {
  const to = (e.target as Element).closest<HTMLElement>('[data-turn]')?.dataset.turn;
  if (to) { const [i, by] = to.split(',').map(Number); turn(i!, by!); }
});
$('sign-done').addEventListener('click', sign);
$('again').addEventListener('click', () => since >= GRACE && startRun());
$('next').addEventListener('click', () => since >= GRACE && toTitle());

const openCrowd = () => window.open(`/crowd.html${soak ? '?soak' : ''}`, 'unreadable-crowd', 'popup,width=1280,height=720');
$('open-crowd').addEventListener('click', openCrowd);

function soundLabel(): void {
  $('sound').textContent = sound.on ? 'Sound is on' : 'Sound is off';
}
$('sound').addEventListener('click', () => {
  sound.on = !sound.on;
  localSet('unreadable.sound', sound.on ? 'on' : 'off');
  soundLabel();
});
soundLabel();

// Staff panel
const staff = $<HTMLDialogElement>('staff');
const status = $('staff-status');
let clearArmed = false;
function openStaff(): void {
  clearArmed = false;
  staff.querySelector('[data-do="clear"]')!.textContent = "Clear today's board";
  const n = board.day(dayOf(Date.now())).length;
  status.textContent = `${n} ${n === 1 ? 'run' : 'runs'} on today's board.${board.storageWorks ? '' : ' This browser is not saving scores. They will be lost when the page closes.'}`;
  staff.showModal();
}
$('open-staff').addEventListener('click', openStaff);
staff.addEventListener('click', async (e) => {
  const button = (e.target as Element).closest<HTMLElement>('[data-do]');
  const today = dayOf(Date.now());
  switch (button?.dataset.do) {
    case 'fullscreen':
      await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { status.textContent = 'This browser does not allow full screen.'; });
      break;
    case 'crowd': openCrowd(); break;
    case 'copy':
      try {
        await navigator.clipboard.writeText(JSON.stringify(board.day(today), null, 1));
        status.textContent = `Copied ${board.day(today).length} runs.`;
      } catch { status.textContent = 'The browser blocked copying. Click the page and try again.'; }
      break;
    case 'clear':
      if (!clearArmed) {
        clearArmed = true;
        button.textContent = 'Press again to delete every score from today';
      } else {
        board.clear(today);
        newId = undefined;
        tell({ type: 'board' });
        staff.close();
        toTitle();
      }
      break;
    case 'close': staff.close();
  }
});

/** Attract mode and the soak check both let a bot press the keys. */
const bot = selfAware(0.3);
function autoplay(dt: number): void {
  if (!play?.choosing) { botWait = 0.35 + Math.random() * 0.6; return; }
  botWait -= dt;
  if (botWait > 0) return;
  const { run } = play;
  play.choose(bot({ wall: run.wall, past: run.rounds, streak: run.streak, hint: run.open(), rng: Math.random }));
}

function step(dt: number): void {
  since += dt;
  if (screen === 'title' || (soak && screen === 'play')) autoplay(dt);
  play?.update(dt);
  if (screen === 'play' && play) {
    const seconds = Math.ceil(play.secondsLeft);
    $('count').textContent = seconds <= GAME.doubleSeconds ? `Double points, ${seconds} seconds left` : `${seconds} seconds left`;
  }
  if (scribbleLeft > 0 && (scribbleLeft -= dt) <= 0) call.className = '';
  if (overFor >= 0 && (overFor += dt) > 1.3 && finished) { overFor = -1; toSign(finished); }
  if (screen === 'sign' && since > (soak ? 1 : SIGN_SECONDS)) sign();
  if (screen === 'report') {
    if (runChallenge) $('reset-in').textContent = '';
    else {
      const left = (soak ? 1 : REPORT_SECONDS) - since;
      if (left <= 10) $('reset-in').textContent = `Next player in ${Math.max(0, Math.ceil(left))}`;
      else $('reset-in').textContent = '';
      if (left <= 0) toTitle();
    }
  }
  if (soak && screen === 'title' && since > 1) startRun();
}

let before = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  // After a stall or a hidden tab, carry on from here instead of jumping ahead.
  const dt = Math.min(0.05, Math.max(0, (now - before) / 1000));
  before = now;
  input.poll();
  if (!staff.open) for (let i = 0; i < speed; i++) step(dt);
  sound.tick();
  stage.render(dt);
  drawRing();
}

new ResizeObserver(() => stage.resize()).observe($('stage'));
window.addEventListener('contextmenu', (e) => e.preventDefault());

stage.warm();
window.addEventListener('hashchange', () => {
  if (screen === 'title') refreshChallenge();
});
toTitle();
requestAnimationFrame(frame);
goOffline();
Object.assign(window, { unreadable: { get runs() { return runs; }, get memory() { return stage.memory; }, get screen() { return screen; }, get choosing() { return !!play?.choosing; }, get ready() { return since >= GRACE; }, get gates() { return Array.from({ length: GAME.rounds }, (_, i) => [0, 1, 2].map((gate) => stage.gateOnScreen(i, gate as Gate)).filter((at) => at !== null)); } } });
