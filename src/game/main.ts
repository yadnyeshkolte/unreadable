import './game.css';
import { selfAware } from '../engine/bots.ts';
import { dodgePrize, GAME, howSure, LESSON, LEVELS } from '../engine/config.ts';
import { summarise } from '../engine/habits.ts';
import { randomSeed } from '../engine/rng.ts';
import { multiplier, Run, type Hint, type Reveal } from '../engine/run.ts';
import { LEVEL_IDS, type Gate, type Level, type Outcome } from '../engine/types.ts';
import { guessedText, reasonText, watchingText } from '../engine/words.ts';
import { dayOf, openBoard, type Board, type Entry } from '../shared/board.ts';
import { boardHtml } from '../shared/boardView.ts';
import { crowdSender, type CrowdMessage } from '../shared/channel.ts';
import { challengeProgress, challengeResult, challengeTitle, readChallenge, type ChallengeTarget } from '../shared/challenge.ts';
import { cardPoints, decodeCard, encodeCard, type Card } from '../shared/codec.ts';
import { gameBest } from '../shared/gameBest.ts';
import { lookFor } from '../shared/looks.ts';
import { cleanName } from '../shared/names.ts';
import { goOffline } from '../shared/offline.ts';
import { openPlayer, type Crown } from '../shared/player.ts';
import { qrSvg, reportLink } from '../shared/qr.ts';
import { PORTAL } from '../shared/site.ts';
import { allRunsHtml, fmt, ordinal, playedOn, reportHtml } from '../shared/reportView.ts';
import { THEMES } from '../shared/themes.ts';
import { loadCast } from './cast.ts';
import { Input, readGamepads, type Press } from './input.ts';
import { CAUGHT_YOU, Lesson, STEPS, type Says } from './lesson.ts';
import { Play, type PlayEvents } from './play.ts';
import { ReadMemory, signatureChangesVisitor, type ReadCount } from './readMemory.ts';
import { Sound } from './sound.ts';
import { Stage } from './stage.ts';
import { WorldBoard } from '../online/client.ts';
import { cleanHandle, NETWORKS, type Network } from '../online/world.ts';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
interface FirstLoad { ready(): boolean; failed(): void; started(): void }
const firstLoad = (window as Window & { unreadableFirstLoad?: FirstLoad }).unreadableFirstLoad;

/**
 * `?soak` plays by itself forever, for checking a booth machine before the doors open.
 * It keeps its own board, so test runs never mix with real scores. `&speed=20` hurries it up.
 */
const query = new URLSearchParams(location.search);
const soak = query.has('soak');
const speed = soak ? Math.min(120, Math.max(1, Number(query.get('speed')) || 1)) : 1;
const space = soak ? 'soak.' : '';
/**
 * `?booth` is one computer for many visitors: the screens move on by themselves and the next player starts clean.
 * Without it the game belongs to one person, so nothing they did disappears by itself.
 */
const booth = soak || query.has('booth');
document.body.toggleAttribute('data-booth', booth);
let challenge = readChallenge(location.hash);
let runChallenge: ChallengeTarget | null = null;

const boards = Object.fromEntries(LEVEL_IDS.map((l) => [l, openBoard(space, l)])) as Record<Level, Board>;
/** Which of the three games is chosen on the title or being played. */
let level: Level = 'castle';
const send = crowdSender(space);
const tell = (m: CrowdMessage) => send({ ...m, level });
const bodies = loadCast();
// Shirt numbers, boards and signs are drawn with the display font, so have it ready first. Never wait long for it.
// The handwriting shows for the first time in the middle of a run, so fetch it now.
void document.fonts.load('40px "Covered By Your Grace"').catch(() => {});
await Promise.race([
  document.fonts.load('900 100px "Anybody Variable"', 'Unreadable 0123456789').catch(() => {}),
  new Promise((resolve) => setTimeout(resolve, 1500)),
]);
const canvas = $<HTMLCanvasElement>('stage');
await bodies.catch(() => {
  firstLoad?.failed();
  return new Promise<void>(() => {});
});
const stage = new Stage(canvas);
const sound = new Sound(!soak && localGet('unreadable.sound') !== 'off');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
stage.calm = calm.matches;
calm.addEventListener('change', () => (stage.calm = calm.matches));

type Screen = 'title' | 'lesson' | 'play' | 'end' | 'sign' | 'report';
/** At a booth, the end of a run waits this long for a press, then asks for the letters, so it never gets stuck. */
const END_SECONDS = 15;
const SIGN_SECONDS = 25;
const REPORT_SECONDS = 35;
/** Close the booth settings if nobody is using them. */
const STAFF_SECONDS = 60;
/** A shared link holds this many runs. More would make it too long for some chat apps. */
const LINK_RUNS = 10;
/** Presses are ignored for a moment after a screen appears, so nobody skips it by accident. */
const GRACE = 0.55;
/** Longer after a run, because people are still hammering keys. */
const END_GRACE = 0.9;
const graceOver = () => !('loading' in document.body.dataset) && since >= (screen === 'end' ? END_GRACE : GRACE);
const touch = window.matchMedia('(hover: none) and (pointer: coarse)');

let screen: Screen = 'title';
let since = 0;
let play: Play | null = null;
/** The first-time lesson, while it is on the stage instead of a run. */
let course: Play<Lesson> | null = null;
const claim = $<HTMLDialogElement>('claim');
/** The game waits behind the form, so a form that nobody fills in closes itself. Seconds. */
let typingLeft = 0;
const waitForTyping = (): void => { typingLeft = 60; };
let finished: Run | null = null;
/** The run on show, once it is on the board. */
interface Saved { run: Run; name: string; place: number }
let saved: Saved | null = null;
/** Three letters, once somebody has signed, with their runs and records. */
const player = openPlayer(space, booth);
const readMemory = new ReadMemory();
let staffLeft = 0;
/** The run of this player that is open in the report. Null shows all of them together. */
let opened: number | null = null;
/** The number this run was built from. With it the world board can play the run again. */
let seed = 0;
const world = new WorldBoard(!soak && !PORTAL, () => drawGames());
/** The game somebody asked for while their score still needs a name. */
let bound: Level | null = null;
/** At a booth, a title that nobody touches for this long belongs to the next player. */
const AWAY_SECONDS = 90;
let letters = [0, 0, 0];
let spot = 0;
let overFor = -1;
let botWait = 0;
/** Hands the player has met in this run, for the first hints. */
let hands = 0;
/** What the bubble was last told. */
let sureness = 1 / 3;
let doubled = false;
let newId: string | undefined;
let runs = 0;
let challengePassed = false;
/** Whoever is here knows the game. On somebody's own device that is remembered, at a booth every visitor gets the lesson. */
let taught = soak || (!booth && localGet('unreadable.taught') === 'yes');
/** Seconds since the last wall of the lesson, or -1 while it is going on. */
let lessonOver = -1;
/** The lesson is asking for a gate right now. */
let asking = false;
/** This player taps, so the lesson says "tap" and not "press". */
let fingers = touch.matches;
/** What the hunter said about the last wall. */
let lastReason = '';

function localGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function localSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* the setting lasts until the page closes */ }
}

/** Somebody else plays now. */
function changePlayer(): void {
  // An answer from the world board that is still on its way belongs to the last player.
  visit++;
  readMemory.clear();
  // They may never have seen the game. The device itself still remembers its owner.
  taught = soak;
  player.leave();
  drawPlayer();
  drawGames();
}
/** This player's record in a game, while nobody has beaten it. */
function crownOf(l: Level): Crown | null {
  const crown = player.crowns[l];
  return crown && world.now?.champions[l]?.points === crown.points ? crown : null;
}
function drawPlayer(): void {
  const { name } = player, runs = player.runs.length;
  $('who').hidden = !name;
  $('who').textContent = name ? `Playing as ${name}. Not you?` : '';
  $('my-report').hidden = !runs;
  $('my-report-text').textContent = `My report (${runs} ${runs === 1 ? 'run' : 'runs'})`;
}

/** The giant steps up on the title and at the end of a run, and wide screens move it over to leave the left side to the words. */
function frameTitle(): void {
  const wide = innerWidth > 900 && innerWidth > innerHeight;
  const close = screen === 'title' || screen === 'end';
  stage.pose(close, close && wide ? 0.215 : 0);
}

function show(next: Screen): void {
  screen = next;
  since = 0;
  document.body.dataset.screen = next;
  if (next === 'end' || next === 'sign' || next === 'report') $(next).focus({ preventScroll: true });
  if (next === 'lesson' || next === 'play') firstLoad?.started();
  frameTitle();
  // A record that was sent while the next run had already started. A moment later, or the Escape that left the run closes the form too.
  setTimeout(offerClaim);
}

// Pop-ups run on their own clocks, so they never hold up the next wall.
let scribbleLeft = 0;
const scribble = $('scribble');

const call = $('call');

/** The verdict and the scout's reason, slapped across the bottom of the picture. */
function scrawl(outcome: Outcome, title: string, text: string, seconds: number): void {
  $('verdict').textContent = title;
  scribble.textContent = text;
  call.className = '';
  void call.offsetWidth;
  call.className = `on ${outcome}`;
  scribbleLeft = seconds;
}

function wipe(): void {
  call.className = '';
  $('gain').classList.remove('on');
  $('hud').removeAttribute('data-hand-out');
  $('penalty').classList.remove('on');
  $('prompt').textContent = $('guessed').textContent = '';
  $('tag').hidden = true;
  point([]);
}

const sure = $('sure');
sure.innerHTML = '<i></i>'.repeat(10);

function showPoints(run: Run): void {
  $('points').textContent = fmt(run.points);
  $('points').classList.toggle('five', run.points >= 10_000);
  $('points').classList.toggle('long', run.points >= 100_000);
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

/** What a dodge is worth right now. It follows how sure the scout is, the streak and the doubling, and says nothing about the gate. */
function showPrize(run: Run): void {
  const late = (play?.secondsLeft ?? GAME.seconds) <= GAME.doubleSeconds;
  $('sure-text').textContent = `Dodge me for +${fmt(dodgePrize(howSure(sureness)) * multiplier(run.streak) * (late ? 2 : 1))}`;
}

/** Points fly up from a gate. A bigger win is drawn bigger. */
function showGain(points: number, gate: Gate, dodged: boolean): void {
  const gain = $('gain');
  gain.textContent = `+${fmt(points)}`;
  gain.style.setProperty('--size', String(dodged ? Math.min(1.7, 1.15 + Math.sqrt(points / 4000) * 0.55) : 1));
  gain.classList.toggle('big', points >= GAME.escape + GAME.bigCoin);
  gain.classList.toggle('dodged', dodged);
  gain.classList.remove('on');
  // Over its gate, but never off the side of a narrow screen. The ink edge and the tilt need a little room too.
  const half = gain.offsetWidth * 0.6;
  gain.style.left = `calc(${Math.max(half, Math.min(innerWidth - half, innerWidth * [0.27, 0.5, 0.73][gate]!))}px - var(--safe-left))`;
  void gain.offsetWidth;
  gain.classList.add('on');
}

let banking: Animation | null = null;
/** The next gates are open, so the number may not stand in front of them: it flies into the score. */
function bankGain(): void {
  const gain = $('gain'), now = getComputedStyle(gain);
  const from = gain.getBoundingClientRect(), to = $('points').getBoundingClientRect();
  const shown = gain.classList.contains('on') && Number(now.opacity) > 0.1, transform = now.transform;
  gain.classList.remove('on');
  if (!shown || stage.calm) return;
  const x = to.left + to.width / 2 - from.left - from.width / 2, y = to.top + to.height / 2 - from.top - from.height / 2;
  banking = gain.animate([{ opacity: 1, transform }, { opacity: 0.6, transform: `translate(${x}px, ${y}px) ${transform} scale(0.3)` }], { duration: 170, easing: 'cubic-bezier(0.1, 0.7, 0.4, 1)' });
  // A browser starts the clock with the next picture it finishes. On a busy computer that is late, and the number would hang in front of the gates.
  banking.startTime = document.timeline.currentTime;
}

const live: PlayEvents = {
  open(run, hint: Hint, last: Outcome | null) {
    bankGain();
    const watching = watchingText(hint, last);
    // Nobody is told the one rule of the game anywhere else, so the first wall says it.
    const first = run.rounds.every((r) => r.choice === null);
    $('watch-intro').textContent = first ? 'Pick a gate.' : 'My clue:';
    $('watching').textContent = first ? "I'm guessing which one!" : watching;
    // A third is blind luck, so the bar starts empty there.
    sureness = hint.sureness;
    const lit = Math.round(howSure(sureness) * 10);
    [...sure.children].forEach((el, i) => el.classList.toggle('on', i < lit));
    showPrize(run);
    $('prompt').textContent = run.index < 2 ? 'Pick a gate' : '';
    // The keys are shown until the player has the idea. After that they would only cover the runner.
    $('lanes').classList.toggle('on', run.index < 4);
    tell({ type: 'open', round: run.index, ...run.wall, sureness: hint.sureness, watching, look: lookFor(hint, last), points: run.points, streak: run.streak });
  },
  hand(_run, way, seconds) {
    call.className = '';
    // The last wall's points must not hang in front of the hand.
    $('gain').classList.remove('on');
    banking?.cancel();
    // Said again when the wall is decided. Until then the bubble would still talk about the wall before.
    $('guessed').textContent = way === null ? '' : 'I guessed your gate!';
    $('prompt').textContent = way !== null && hands++ < 3 ? 'It guessed your gate! Take the green one!' : '';
    sound.hand(seconds);
  },
  settle(run, { round, read, streak }: Reveal, detail) {
    const before = run.rounds.at(-2);
    showPoints(run);
    $('lanes').classList.remove('on');
    $('prompt').textContent = '';
    lastReason = detail;
    // About the wall that is over. Of the next guess nothing is ever said before a choice.
    $('guessed').textContent = guessedText(round);
    if (round.outcome !== 'escaped') scrawl(round.outcome, round.outcome === 'dodged' ? 'Dodged!' : round.outcome === 'caught' ? 'Got you!' : 'Too slow!', detail, 1.25);
    if (round.outcome === 'dodged') {
      // The prize shows on the press, not after the roll.
      showGain(round.points, play?.way ?? round.choice!, true);
      sound.dodge(streak, howSure(read.sureness));
      sound.layer = multiplier(streak);
    } else if (round.outcome !== 'escaped' && LEVELS[level].penaltySeconds) {
      const penalty = $('penalty');
      penalty.classList.remove('on');
      void penalty.offsetWidth;
      penalty.classList.add('on');
    }
    tell({ type: 'reveal', round: run.index - 1, choice: round.choice, guess: round.guess, outcome: round.outcome, reason: detail || reasonText(read, round, before?.choice ?? null, before?.outcome ?? null), points: run.points, streak });
  },
  impact(_run, { round, streak }: Reveal) {
    if (round.outcome === 'caught' || round.outcome === 'froze') {
      sound.grab();
      sound.layer = 1;
      return;
    }
    if (round.outcome === 'dodged') return;
    sound.rip(streak);
    showGain(round.points, round.choice!, false);
    if (round.choice === round.coin) sound.coin(round.big);
    sound.layer = multiplier(streak);
  },
  done(run) {
    finished = run;
    overFor = 0;
    $('hud').removeAttribute('data-hand-out');
    $('prompt').textContent = '';
    $('lanes').classList.remove('on');
    sound.stop();
    sound.finish();
  },
  abandoned() {
    if (booth) nextPlayer(); else goHome();
  },
};
const silent: PlayEvents = { open() {}, hand() {}, settle() {}, impact() {}, done: demo, abandoned: demo };

function demo(): void {
  wipe();
  course = null;
  play = new Play(new Run(randomSeed(), level), stage, silent);
}

const lanes = $('lanes');
/** Lights up the keys that the lesson asks for. */
function point(gates: readonly Gate[]): void {
  lanes.classList.toggle('teach', gates.length > 0);
  [...lanes.children].forEach((el, i) => el.classList.toggle('now', gates.includes(i as Gate)));
}
const speak = ([quiet, loud]: Says): void => { $('watch-intro').textContent = quiet; $('watching').textContent = loud; };
/** "Press left", or "Tap the left side". */
const howTo = (gate: Gate): string => (fingers ? ['Tap the left side', 'Tap the middle', 'Tap the right side'] : ['Press left', 'Press up', 'Press right'])[gate]!;
function ask(run: Lesson): void {
  const { says, ask: what, takes: [gate] } = run.step;
  speak(says);
  $('prompt').textContent = `${what} ${howTo(gate)}`;
  point([gate]);
  lanes.classList.add('on');
}
/** The lesson has the picture, the hand and the sounds of a run, and nothing that counts: no score, no clock, no board, no crowd screen. */
const lessonEvents: PlayEvents<Lesson> = {
  open(run) {
    // At the first wall the giant speaks at once. Later it first says what happened at the wall before.
    if (!run.index) speak(run.step.says);
  },
  hand(_run, way) {
    speak(CAUGHT_YOU);
    $('prompt').textContent = `It guessed your gate! ${howTo(way!)} to escape`;
    point([way!]);
    sound.hand(LESSON.handSeconds);
  },
  settle(run, { round, streak }) {
    // The step that has just been played is one behind.
    speak(STEPS[run.index - 1]!.after);
    $('prompt').textContent = '';
    lanes.classList.remove('on');
    point([]);
    if (round.outcome === 'dodged') {
      scrawl('dodged', 'Dodged!', '', 1.6);
      sound.dodge(streak, 1);
    }
  },
  impact(_run, { round, streak }) {
    if (round.outcome === 'dodged') return;
    sound.rip(streak);
    if (round.choice === round.coin) sound.coin(round.big);
  },
  done() {
    lessonOver = 0;
    scrawl('escaped', 'Now for real!', 'my guess is hidden', LESSON.outro);
  },
  abandoned() {},
};
/** A press that is not what the lesson asks for only points at the right one again. */
function nudge(): void {
  const prompt = $('prompt');
  prompt.classList.remove('nudge');
  void prompt.offsetWidth;
  prompt.classList.add('nudge');
  sound.letter();
}

function startLesson(): void {
  refreshChallenge();
  readMemory.clear();
  if (!stage.shows(level)) { goHome(); return; }
  wipe();
  finished = saved = bound = null;
  overFor = lessonOver = -1;
  asking = false;
  sound.play(level);
  sound.wake();
  sound.start();
  document.body.dataset.level = level;
  $('points').textContent = '0';
  $('multiplier').firstElementChild!.textContent = '';
  lanes.classList.remove('on');
  play = null;
  const run = new Lesson(level, nudge);
  course = new Play(run, stage, lessonEvents, run);
  speak(run.step.says);
  show('lesson');
}
/** Learned or skipped, the run starts right away. */
function endLesson(): void {
  taught = true;
  if (!booth) localSet('unreadable.taught', 'yes');
  startRun();
}

/**
 * In the lesson the sign "My guess" hangs over the gate that the giant guessed: before the press at the walls where it
 * shows its guess, and after it everywhere. A real run has no sign.
 */
function hangSign(): void {
  const on = screen === 'lesson' ? course : null;
  const guess = on?.guessed ?? (on?.choosing && on.run.step.shown ? { wall: on.run.index, gate: on.run.step.guess, right: null } : null);
  const at = guess && stage.gateOnScreen(guess.wall, guess.gate), tag = $('tag');
  tag.hidden = !at;
  if (!at) return;
  tag.className = `slab ${guess.right === null ? '' : guess.right ? 'hit' : 'wrong'}`;
  const half = tag.offsetWidth / 2 + 8;
  tag.style.left = `calc(${Math.max(half, Math.min(innerWidth - half, at.x))}px - var(--safe-left))`;
  // High enough to leave a coin in sight.
  tag.style.top = `calc(${Math.max(tag.offsetHeight + 8, at.y - at.size * 1.16)}px - var(--safe-top))`;
}

/** The words of the lesson. */
function teach(dt: number): void {
  if (!course) return;
  if (course.choosing !== asking) {
    asking = course.choosing;
    if (asking) ask(course.run);
  }
  if (lessonOver >= 0 && (lessonOver += dt) > LESSON.outro) endLesson();
  else if (booth && since > LESSON.away) nextPlayer();
}

function refreshChallenge(): void {
  challenge = readChallenge(location.hash);
  if (challenge) level = challenge.level;
  // A challenge is about one game, so the other two step aside.
  $('games').toggleAttribute('data-one', !!challenge);
  drawGames();
}

const cards = [...document.querySelectorAll<HTMLButtonElement>('#games button')];
let titleDay = dayOf(Date.now());

/** The three games side by side: how hard, what a grab costs, and the score to beat today. */
/** The three hunters, photographed for the crowd screen. On the title index.html shows them at once, each one leaning over its own sign. */
const HUNTERS = import.meta.glob<string>('../crowd/pictures/*/giant-eye.webp', { eager: true, query: '?url', import: 'default' });
const hunterOf = (l: Level) => HUNTERS[`../crowd/pictures/${l}/giant-eye.webp`]!;

function drawGames(): void {
  const today = dayOf(Date.now()), all = world.now;
  titleDay = today;
  document.body.dataset.level = level;
  for (const card of cards) {
    const id = card.dataset.level as Level, theme = THEMES[id], here = boards[id].day(today)[0], there = all?.today[id][0];
    const best = gameBest(here, there, all?.champions[id], world.waiting);
    card.setAttribute('aria-pressed', String(id === level));
    card.toggleAttribute('data-record', best.kind === 'record');
    card.querySelector('.game-name')!.textContent = theme.name;
    card.querySelector('.game-hard')!.textContent = theme.difficulty;
    card.querySelector('.game-stakes')!.textContent = theme.stakes;
    card.querySelector('.game-best')!.textContent = best.text;
  }
  $('says').textContent = challenge ? challengeTitle(challenge) : THEMES[level].dare;
  $('start-name').textContent = THEMES[level].name;
  $('today-name').textContent = THEMES[level].name;
  $('today-where').textContent = all ? ', worldwide' : '';
  $('title-board').innerHTML = all ? boardHtml(all.today[level].map(({ name, points }) => ({ name: cleanName(name), points })), 3) : boardHtml(boards[level].day(today), 5, newId);
  const best = all?.champions[level], link = $<HTMLAnchorElement>('champion-link');
  $('champion').hidden = !all;
  $('champion-points').textContent = best ? fmt(best.points) : 'Not set yet.';
  $('champion-name').textContent = best ? `by ${cleanName(best.name)}` : 'Play to be the first.';
  // Checked here as well, so a link can only ever go to that network.
  const handle = best && cleanHandle(best.network, best.handle);
  const account = handle ? `@${handle} on ${NETWORKS[best!.network!].label}` : '';
  link.hidden = booth || !handle;
  link.textContent = account;
  if (handle && !booth) link.href = NETWORKS[best!.network!].at + handle;
  else link.removeAttribute('href');
  const plainAccount = $('champion-account');
  plainAccount.hidden = !handle || !booth;
  plainAccount.textContent = account;
  $('champion-edit').hidden = !crownOf(level);
  $('champion-edit').textContent = handle ? 'Change' : 'Add your account';
}

// A stand that nobody touches over midnight must not go on showing yesterday's best as today's.
setInterval(() => {
  if (screen !== 'title') return;
  const today = dayOf(Date.now());
  if (today !== titleDay) drawGames();
}, 60_000);

function pickGame(next: Level): void {
  if (challenge || next === level) return;
  // Somebody is there: the wait before their name is forgotten starts again.
  since = Math.min(since, GRACE);
  level = next;
  sound.letter();
  drawGames();
  tell({ type: 'idle' });
  void dressStage();
  sound.home();
}

/** Puts the chosen game on the stage. The first time that takes a moment, behind a curtain. */
let dressing = 0;
let startupReady = false;
async function dressStage(): Promise<void> {
  const wanted = level, slow = !stage.has(wanted), turn = ++dressing;
  sound.play(wanted);
  if (slow) document.body.dataset.loading = '';
  try {
    // Time for the curtain to close. At the very first start nothing is there to hide.
    if (slow && startupReady) await new Promise((r) => setTimeout(r, 180));
    if (turn !== dressing) return;
    await stage.change(wanted);
    if (turn !== dressing) return;
    fit();
    if (screen === 'title') demo();
  } catch {
    // Without its pictures a game cannot start, so go back to the one that is there.
    if (turn !== dressing) return;
    // A challenge belongs to the game that is missing, so it goes too. Opening the link again brings it back.
    if (challenge) history.replaceState(null, '', location.pathname + location.search);
    level = 'castle';
    refreshChallenge();
    sound.play(level);
    sound.home();
    try {
      await stage.change(level);
      if (screen === 'title') demo();
    } catch (error) {
      firstLoad?.failed();
      throw error;
    }
  } finally {
    if (turn === dressing) delete document.body.dataset.loading;
  }
  if (turn === dressing && !startupReady && stage.shows(level)) {
    startupReady = true;
    if (firstLoad?.ready()) startRun();
  }
}

/** The title, with the same player and the same game still chosen. Nothing of an unfinished run is kept. */
function goHome(): void {
  wipe();
  world.load();
  finished = saved = bound = null;
  overFor = -1;
  runChallenge = null;
  refreshChallenge();
  drawPlayer();
  void dressStage();
  sound.home();
  demo();
  show('title');
  tell({ type: 'idle' });
}

/** Counts the people at the booth. Two of them may sign with the same letters. */
let visit = 0;

/** Somebody new. They start from the easy game, without a name. The soak check goes round all three games. */
function nextPlayer(): void {
  if (!soak && challenge) {
    history.replaceState(null, '', location.pathname + location.search);
    challenge = null;
  }
  changePlayer();
  level = soak ? LEVEL_IDS[runs % LEVEL_IDS.length]! : 'castle';
  goHome();
}

const nextGame = (l: Level) => LEVEL_IDS[(LEVEL_IDS.indexOf(l) + 1) % LEVEL_IDS.length]!;

/** Chooses another game for the same player. A challenge is about one game, so it ends here. */
function choose(next: Level): void {
  if (challenge) history.replaceState(null, '', location.pathname + location.search);
  level = next;
  goHome();
}

/** From one game straight into another. An unsigned score asks for letters first, or it would be lost. */
async function playOther(next: Level): Promise<void> {
  if (finished?.points && !saved && !player.signedByHand) { toSign(finished, next); return; }
  choose(next);
  await dressStage();
  if (screen === 'title' && level === next && !staff.open && !claim.open && !('loading' in document.body.dataset)) startRun();
}

/** One step back, from wherever this is. */
function goBack(): void {
  if (screen === 'sign') { bound = null; show('end'); }
  else if (screen !== 'title') {
    if (screen === 'play') readMemory.clear();
    goHome();
  }
}

function startRun(): void {
  refreshChallenge();
  // The address can bring a challenge for a game that is not on the stage yet.
  if (!stage.shows(level)) { goHome(); return; }
  if (!taught) { startLesson(); return; }
  runChallenge = challenge;
  course = null;
  wipe();
  newId = undefined;
  finished = saved = bound = null;
  overFor = -1;
  challengePassed = false;
  $('challenge-status').classList.remove('pop', 'won');
  sound.play(level);
  sound.wake();
  sound.start();
  document.body.dataset.level = level;
  $('penalty').textContent = `−${LEVELS[level].penaltySeconds}`;
  $('one-life').hidden = !LEVELS[level].oneCatch;
  seed = randomSeed();
  play = new Play(new Run(seed, level), stage, live);
  showPoints(play.run);
  $('count').textContent = String(GAME.seconds);
  speak(['Pick a gate.', "I'm guessing which one!"]);
  sureness = 1 / 3;
  showPrize(play.run);
  $('count').classList.remove('urgent');
  $('double-label').hidden = true;
  hands = 0;
  doubled = false;
  botWait = -1;
  for (const el of sure.children) el.classList.remove('on');
  show('play');
  $('lanes').classList.add('on');
  tell({ type: 'start' });
}

let counting = 0;
/** The score, what it was made of, and the one habit that gave the player away. One press starts another run. */
function toEnd(run: Run): void {
  wipe();
  sound.home();
  runs++;
  const s = summarise(run.rounds);
  const comparison = readMemory.record(level, { read: s.read, choices: s.choices });
  const best = player.best(level), gap = run.points - best;
  player.reach(level, run.points);
  // Only a hand signature can carry into later runs. A timer's letters still own its report, but not consent.
  const name = player.name;
  saved = player.signedByHand && name && run.points ? save(run, name) : null;
  const place = saved?.place ?? boards[level].placeFor(run.points, dayOf(Date.now()));
  const result = runChallenge ? challengeResult(runChallenge, run.points) : null;
  const won = $('end-result');
  won.hidden = !result;
  won.className = `slab ${result?.result ?? ''}`;
  won.textContent = result?.text ?? '';
  $('end-best').textContent = gap > 0 ? (best ? `New best! ${fmt(gap)} better` : 'Your first score here') : !run.points ? 'Nothing to beat yet. Go again' : gap === 0 ? 'Level with your best' : `${fmt(-gap)} short of your best`;
  $('end-best').classList.toggle('new', gap > 0 && best > 0);
  const fastest = Math.min(...run.rounds.map((r) => r.dodgeMs ?? Infinity));
  const met = s.dodged + s.caught + s.frozen;
  const lines: [string, string][] = [
    ...(LEVELS[level].oneCatch ? [['Walls passed', String(run.rounds.length - Number(run.lost))] as [string, string]] : []),
    ['Hands dodged', met ? `${s.dodged} of ${met}` : 'none came'],
    ['Fastest dodge', Number.isFinite(fastest) ? `${(fastest / 1000).toFixed(2)} s` : 'none yet'],
    ['Longest in a row', String(run.bestStreak)],
  ];
  const row = (what: string, how: string, kind = '') => `<div${kind && ` class="${kind}"`}><dt>${what}</dt> <dd class="num">${how}</dd></div>`;
  const read = ({ read, choices }: ReadCount) => `${read} of ${choices}`;
  // Two plain facts. Never "better": one run is about 30 walls, so most of the difference is luck.
  $('end-facts').innerHTML = lines.map(([what, how]) => row(what, how)).join('')
    + (comparison ? row('Giant guessed last run', read(comparison.last), 'last') + row('Giant guessed this run', read(comparison.current), 'this') : '');
  // After one or two walls the number says nothing.
  const guessed = !comparison && s.choices > 3 ? `I guessed your gate ${s.read * 3 > s.choices ? '' : 'only '}${s.read} of ${s.choices} times. ` : '';
  $('end-habit').textContent = guessed + (run.lost ? `Got you at wall ${run.rounds.length}: ${lastReason}.`
    : LEVELS[level].oneCatch ? 'You got past me every time. Nobody does that.'
    : s.habits[0] ? `${s.habits[0].text}.` : 'I could not find one clear habit in you.');
  $('end-saved').hidden = !saved;
  $('end-saved').textContent = saved ? `Saved as ${saved.name}, ${ordinal(place)} today` : '';
  $('end-sign-text').textContent = saved ? 'See my report' : 'Sign the board';
  $('end-first').hidden = !!saved || place !== 1 || run.points === 0;
  drawOthers();
  $('end-points').classList.toggle('long', run.points >= 100_000);
  countUp(run.points);
  show('end');
  tell({ type: 'finish', points: run.points, verdict: s.verdict, read: s.read, caught: s.caught + s.frozen, choices: s.choices, habit: s.habits[0]?.text ?? null });
  if (saved) tell({ type: 'board' });
}

/** The two games that were not just played, the next one up first. */
function drawOthers(): void {
  const first = nextGame(level);
  $('others').innerHTML = [first, nextGame(first)].map((l, i) => `<button type="button" data-level="${l}"><img alt="" draggable="false" src="${hunterOf(l)}" />${i ? '' : '<kbd class="for-keys"><i class="arrow right"></i></kbd>'}<span>Play ${THEMES[l].name}</span></button>`).join('');
}

/** The score climbs to its number in half a second. */
function countUp(points: number): void {
  cancelAnimationFrame(counting);
  const from = performance.now(), out = $('end-points');
  const next = (now: number) => {
    const k = stage.calm ? 1 : Math.max(0, Math.min(1, (now - from) / 550));
    out.textContent = fmt(Math.round(points * (1 - (1 - k) ** 3)));
    if (k < 1) counting = requestAnimationFrame(next);
  };
  next(from);
}

function toSign(run: Run, then: Level | null = null): void {
  wipe();
  bound = then;
  const known = booth ? null : player.name;
  letters = known ? Array.from(known, (letter) => letter.charCodeAt(0) - 65) : [0, 0, 0];
  spot = 0;
  $('sign-points').textContent = fmt(run.points);
  $('sign-points').classList.toggle('long', run.points >= 100_000);
  $('sign-place').textContent = `${ordinal(boards[level].placeFor(run.points, dayOf(Date.now())))} today in ${THEMES[level].name}. Leave your letters.`;
  $('sign-done').textContent = then ? `Sign and play ${THEMES[then].name}` : 'Sign the board';
  $('sign-world').hidden = !world.enabled;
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
  signActivity();
  sound.letter();
  drawLetters();
}

function signActivity(): void {
  since = Math.min(since, 5);
}

function sign(byHand = true): void {
  const run = finished;
  if (!run || screen !== 'sign') return;
  const name = cleanName(letters.map((l) => String.fromCharCode(65 + l)).join(''));
  if (signatureChangesVisitor(player.name, name)) readMemory.clear();
  player.sign(name, byHand);
  saved = save(run, name, byHand);
  sound.signed();
  tell({ type: 'board' });
  if (bound) void playOther(bound);
  else toReport();
}

/** Puts a run on today's board of its game, and sends it to the world board, unless nobody was there to sign it. */
function save(run: Run, name: string, byHand = true): Saved {
  const at = Date.now(), s = summarise(run.rounds);
  const code = encodeCard({ level, name, day: dayOf(at), rounds: run.rounds });
  const entry: Entry = { id: `${at}-${runs}`, name, points: run.points, caught: s.caught, choices: s.choices, bestStreak: run.bestStreak, at, card: code };
  const place = boards[level].add(entry);
  newId = entry.id;
  player.keep(code);
  drawPlayer();
  const of = level, by = visit;
  if (byHand) void world.send(run, seed, name).then((record) => {
    if (!record || player.name !== name || visit !== by) return;
    player.crown(of, { ...record, asked: false });
    drawGames();
    offerClaim();
  });
  return { run, name, place };
}

/** This player's report: all their runs together, or the only one. After a challenge it opens on the run that answered it. */
function toReport(): void {
  finished = null;
  opened = player.runs.length === 1 || (saved && runChallenge) ? 0 : null;
  drawReport();
  show('report');
}

function drawReport(): void {
  const cards = player.runs.map(decodeCard).filter((c): c is Card => !!c), card = cards[opened ?? 0];
  if (!card) return;
  const answered = saved && runChallenge ? challengeResult(runChallenge, saved.run.points) : null;
  const verdict = $('challenge-verdict');
  verdict.hidden = !answered || opened !== 0;
  verdict.className = `challenge-verdict slab ${answered?.result ?? ''}`;
  verdict.textContent = answered?.text ?? '';
  // One run fits in a code that a phone can read. A link has room for more.
  const one = encodeCard(card), link = reportLink(opened === null ? player.runs.slice(0, LINK_RUNS).join('.') : one);
  // A booth visitor uses the QR code on the stand, so never send them to a report page on this device.
  const send = $<HTMLAnchorElement>('challenge-return'), offer = !booth;
  send.hidden = !offer;
  send.textContent = answered ? 'Send your report back' : 'Share my report';
  send.href = offer ? link : '';
  if (PORTAL) send.target = '_blank';
  const code = `${qrSvg(reportLink(one))}<p>${opened === null ? 'Scan to keep your last run' : 'Scan to keep this report'} on your phone.</p>`;
  $('report-body').innerHTML = opened === null ? allRunsHtml(cards, code) : reportHtml({
    name: card.name,
    level: card.level,
    points: cardPoints(card),
    rounds: card.rounds,
    place: saved && opened === 0 ? `${ordinal(saved.place)} today` : playedOn(card),
    side: code,
    of: cards.length,
    index: opened,
  });
  $('again-text').textContent = saved && card.level === level ? 'Play again' : `Play ${THEMES[level].name}`;
  $('report').scrollTop = 0;
}

/** What the left button at the end does: sign, or look at the report of a run that is signed already. */
function onward(): void {
  if (saved) toReport();
  else if (finished) toSign(finished);
}

function press(p: Press, at: number, tapped: boolean): void {
  if (claim.open) { waitForTyping(); if (p === 'back') claim.close(); return; }
  if (staff.open) { if (booth) staffLeft = STAFF_SECONDS; return; }
  if (stage.blind) return;
  sound.wake();
  if (p === 'back') { if (screen === 'play' || screen === 'lesson' || graceOver()) goBack(); return; }
  if (screen === 'lesson') {
    since = 0;
    if (fingers !== tapped) {
      fingers = tapped;
      if (course?.choosing) ask(course.run);
    }
    if (p === 'down') endLesson();
    else course?.choose(p === 'left' ? 0 : p === 'up' ? 1 : 2);
    return;
  }
  if (screen === 'play') {
    // The game moves once a frame, so a press is timed from the frame before it.
    if (p !== 'down') play?.choose(p === 'left' ? 0 : p === 'up' ? 1 : 2, Math.min(0.05, Math.max(0, (at - before) / 1000)));
    return;
  }
  if (!graceOver()) return;
  if (screen === 'title') {
    if (p === 'up' || tapped) startRun();
    else if (p === 'down') { if (player.runs.length) toReport(); }
    else pickGame(LEVEL_IDS[(LEVEL_IDS.indexOf(level) + (p === 'left' ? 2 : 1)) % 3]!);
  }
  else if (screen === 'end') {
    if (p === 'up') startRun();
    else if (p === 'left') onward();
    else if (p === 'right') void playOther(nextGame(level));
  }
  else if (screen === 'sign') {
    if (p === 'up') turn(spot, 1);
    else if (p === 'down') turn(spot, -1);
    else if (p === 'left') { signActivity(); spot = Math.max(0, spot - 1); drawLetters(); }
    else if (spot === 2) sign();
    else { signActivity(); spot++; drawLetters(); }
  } else if (p === 'up') startRun();
  else if (p === 'left') { if (booth) nextPlayer(); else goHome(); }
  else if (p === 'right') choose(nextGame(level));
}

for (const card of cards) card.addEventListener('click', () => {
  if (screen !== 'title') return;
  sound.wake();
  if (card.dataset.level === level) { if (graceOver()) startRun(); } else pickGame(card.dataset.level as Level);
});
$('start').addEventListener('click', () => screen === 'title' && graceOver() && startRun());

const input = new Input(press);
input.taps($('taps'));

// On the sign screen a real keyboard can simply type the letters.
window.addEventListener('keydown', (e) => {
  if (staff.open || claim.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (screen === 'sign' && since >= GRACE) {
    if (/^Key[A-Z]$/.test(e.code) && e.key.length === 1 && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const n = e.key.toUpperCase().charCodeAt(0) - 65;
      if (n >= 0 && n < 26) {
        letters[spot] = n;
        spot = Math.min(2, spot + 1);
        signActivity();
        drawLetters();
        sound.letter();
      }
    } else if (e.code === 'Enter' && !e.repeat) {
      const button = e.target instanceof Element ? e.target.closest('button') : null;
      if (!button || button.matches('#letters button, #sign-done')) {
        e.preventDefault();
        sign();
      }
    }
  } else if (e.shiftKey && e.code === 'KeyS' && screen === 'title' && booth) openStaff();
}, true);

$('letters').addEventListener('click', (e) => {
  const to = (e.target as Element).closest<HTMLElement>('[data-turn]')?.dataset.turn;
  if (to) { const [i, by] = to.split(',').map(Number); turn(i!, by!); }
});
$('sign-done').addEventListener('click', () => sign());
$('end-again').addEventListener('click', () => graceOver() && startRun());
$('end-sign').addEventListener('click', () => graceOver() && onward());
$('others').addEventListener('click', (e) => {
  const to = (e.target as Element).closest<HTMLElement>('[data-level]')?.dataset.level as Level | undefined;
  if (to && screen === 'end' && graceOver()) void playOther(to);
});
$('sign-skip').addEventListener('click', () => {
  if (screen !== 'sign' || since < GRACE) return;
  const to = bound;
  finished = null;
  if (to) void playOther(to);
  else goHome();
});
$('learn').addEventListener('click', () => screen === 'title' && graceOver() && startLesson());
$('skip').addEventListener('click', () => screen === 'lesson' && endLesson());
$('leave').addEventListener('click', () => { if (screen === 'play' || screen === 'lesson' || graceOver()) goBack(); });
$('other').addEventListener('click', () => since >= GRACE && choose(nextGame(level)));
$('who').addEventListener('click', changePlayer);
$('my-report').addEventListener('click', () => screen === 'title' && player.runs.length && toReport());
$('again').addEventListener('click', () => since >= GRACE && startRun());
$('next').addEventListener('click', () => { if (since >= GRACE) { if (booth) nextPlayer(); else goHome(); } });
$('next-text').textContent = booth ? 'Next player' : 'Home';
$('report-body').addEventListener('click', (e) => {
  const to = (e.target as Element).closest<HTMLElement>('[data-run]')?.dataset.run;
  if (!to || screen !== 'report') return;
  since = Math.min(since, GRACE);
  opened = to === 'all' ? null : Number(to);
  drawReport();
});

const openCrowd = () => window.open(`/crowd.html${soak ? '?soak' : ''}`, 'unreadable-crowd', 'popup,width=1280,height=720');
$('open-crowd').addEventListener('click', openCrowd);
if (PORTAL) {
  $('open-crowd').hidden = $('guide').hidden = true;
  // The visitor pressed a button on the page around the game, so that page still has the keyboard. Without this the first key does nothing.
  window.focus();
}

function soundLabel(): void {
  $('sound').textContent = !sound.on ? 'Sound is off' : sound.live ? 'Sound is on' : 'Tap for sound';
}
sound.changed = soundLabel;
// Browsers keep a page silent until somebody touches it, so any first touch or key starts the music.
let heard = false;
for (const first of ['pointerdown', 'keydown']) window.addEventListener(first, () => { heard = sound.live; }, true);
// A gate is chosen when the finger lands, so that moment has to count for the sound too.
for (const touched of ['pointerdown', 'pointerup', 'keydown', 'click']) window.addEventListener(touched, (event) => sound.wake(event.isTrusted), true);
document.addEventListener('visibilitychange', () => sound.hush(document.hidden));
$('sound').addEventListener('click', () => {
  // That tap has just started the music. It must not switch it off again.
  if (sound.on && !heard) return;
  sound.on = !sound.on;
  localSet('unreadable.sound', sound.on ? 'on' : 'off');
  soundLabel();
});
soundLabel();

// Staff panel
// ---- the champion's account
let claiming: Level = 'castle';
/** Asks once for each record, and never in the middle of a run. */
function offerClaim(again: Level | null = null): void {
  const of = again ?? LEVEL_IDS.find((l) => crownOf(l)?.asked === false), crown = of && crownOf(of);
  if (!of || !crown || claim.open || staff.open || screen === 'play' || screen === 'lesson' || screen === 'sign') return;
  claiming = of;
  player.crown(of, { ...crown, asked: true });
  const best = world.now?.champions[of], had = best && cleanHandle(best.network, best.handle);
  $('claim-title').textContent = `You hold the all-time record in ${THEMES[of].name}!`;
  $<HTMLInputElement>('handle').value = had ?? '';
  if (had) document.querySelector<HTMLInputElement>(`#claim [value='${best!.network}']`)!.checked = true;
  $('claim-status').textContent = 'Everybody can see this. Use only your own account.';
  $('claim-no').textContent = had ? 'Take it off' : 'No thanks';
  claim.showModal();
  // A key or a tap meant for the game must not answer the question.
  claim.inert = true;
  setTimeout(() => { claim.inert = false; if (!touch.matches) $('handle').focus(); }, 600);
  waitForTyping();
}
$('champion-edit').addEventListener('click', () => offerClaim(level));
claim.addEventListener('input', waitForTyping);
$('claim-no').addEventListener('click', async () => {
  const crown = crownOf(claiming);
  if (crown && world.now?.champions[claiming]?.handle && !(await world.claim(claiming, crown.key, 'x', null))) { $('claim-status').textContent = 'That did not work. Please try again.'; return; }
  claim.close();
});
$('claim-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const network = new FormData($<HTMLFormElement>('claim-form')).get('network') as Network, handle = cleanHandle(network, $<HTMLInputElement>('handle').value), send = claim.querySelector<HTMLButtonElement>('[type=submit]')!;
  if (send.disabled) return;
  if (!handle) {
    $('claim-status').textContent = network === 'x' ? 'An X username has up to 15 letters, numbers or _.' : 'An Instagram username has up to 30 letters, numbers, dots or _.';
    return;
  }
  send.disabled = true;
  const done = await world.claim(claiming, player.crowns[claiming]?.key ?? '', network, handle);
  send.disabled = false;
  if (done) claim.close();
  else $('claim-status').textContent = 'That did not work. Somebody may have beaten your score.';
});

const staff = $<HTMLDialogElement>('staff');
const status = $('staff-status');
staff.querySelector<HTMLButtonElement>('[data-do="fullscreen"]')!.hidden = !document.fullscreenEnabled || typeof document.documentElement.requestFullscreen !== 'function';
const todaysRuns = () => LEVEL_IDS.flatMap((l) => boards[l].day(dayOf(Date.now())));
function staffActivity(): void {
  if (booth && staff.open) staffLeft = STAFF_SECONDS;
}
let staffPadButtons = new Set<string>();
function watchStaffPad(): void {
  if (!booth || !staff.open) { staffPadButtons.clear(); return; }
  const pressed = new Set<string>();
  for (const pad of readGamepads()) {
    if (!pad) continue;
    pad.buttons.forEach((button, index) => {
      if (!button.pressed) return;
      const id = `${pad.index}:${index}`;
      if (!staffPadButtons.has(id)) staffActivity();
      pressed.add(id);
    });
  }
  staffPadButtons = pressed;
}
function openStaff(): void {
  const n = todaysRuns().length;
  status.textContent = `${n} ${n === 1 ? 'run' : 'runs'} on today's three boards.${LEVEL_IDS.every((l) => boards[l].storageWorks) ? '' : ' This browser is not saving scores. They will be lost when the page closes.'}`;
  if (booth) staffLeft = STAFF_SECONDS;
  staff.showModal();
}
$('open-staff').hidden = !booth;
$('open-staff').addEventListener('click', openStaff);
if (booth) {
  window.addEventListener('keydown', staffActivity, true);
  staff.addEventListener('click', staffActivity);
  staff.addEventListener('pointerdown', staffActivity);
  staff.addEventListener('pointermove', staffActivity);
}
staff.addEventListener('click', async (e) => {
  switch ((e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do) {
    case 'fullscreen':
      await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => { status.textContent = 'This browser does not allow full screen.'; });
      break;
    case 'crowd': openCrowd(); break;
    case 'copy':
      try {
        await navigator.clipboard.writeText(JSON.stringify(todaysRuns(), null, 1));
        status.textContent = `Copied ${todaysRuns().length} runs.`;
      } catch { status.textContent = 'The browser blocked copying. Click the page and try again.'; }
      break;
    case 'close': staff.close();
  }
});

/**
 * Attract mode and the soak check both let a bot press the keys. It picks a gate like a player who half knows
 * their habits, dodges most hands 0.36 to 0.6 seconds after they appear, and about one time in eight goes for the shut gate.
 */
const bot = selfAware(0.3);
function autoplay(dt: number): void {
  if (!play) return;
  const way = play.way;
  if (way !== null) {
    if (botWait < 0) botWait = 0.36 + Math.random() * 0.24;
    if (play.handTime < botWait) return;
    botWait = -1;
    play.choose(Math.random() < 1 / 8 ? play.shut! : way);
    return;
  }
  if (!play.choosing) { botWait = -1; return; }
  if (botWait < 0) botWait = 0.35 + Math.random() * 0.6;
  botWait -= dt;
  if (botWait > 0) return;
  botWait = -1;
  const { run } = play;
  play.choose(bot({ wall: run.wall, past: run.rounds, streak: run.streak, hint: run.open(), rng: Math.random }));
}

let greeted = false;
function step(dt: number): void {
  since += dt;
  // Some browsers let a page they know play at once. Not before the game is up, because unpacking the sounds takes work too.
  if (!greeted && since > 1 && !soak) { greeted = true; sound.wake(); }
  if (screen === 'title' || (soak && screen === 'play')) autoplay(dt);
  (course ?? play)?.update(dt);
  if (screen === 'lesson') teach(dt);
  hangSign();
  if (screen === 'play' && play && overFor < 0) {
    const seconds = Math.ceil(play.secondsLeft);
    const count = $('count');
    if (count.textContent !== String(seconds)) {
      count.textContent = String(seconds);
      if (seconds > 0 && seconds <= GAME.doubleSeconds) sound.last();
    }
    sound.heat = 1 - play.secondsLeft / GAME.seconds;
    const late = play.secondsLeft <= GAME.doubleSeconds;
    if (late !== doubled) {
      doubled = late;
      count.classList.toggle('urgent', late);
      $('double-label').hidden = !late;
      showPrize(play.run);
    }
    // Step back while a dodge is possible, so the eye goes to the green gate.
    $('hud').toggleAttribute('data-hand-out', play.way !== null);
  }
  if (scribbleLeft > 0 && (scribbleLeft -= dt) <= 0) call.className = '';
  if (overFor >= 0 && (overFor += dt) > 1.3 && finished) { overFor = -1; toEnd(finished); }
  if (booth && screen === 'end' && finished && since > (soak ? 1 : END_SECONDS)) onward();
  if (booth && screen === 'title' && (player.name || taught || challenge || level !== 'castle') && !soak && since > AWAY_SECONDS) nextPlayer();
  if (booth && screen === 'sign' && since > (soak ? 1 : SIGN_SECONDS)) sign(false);
  if (screen === 'report') {
    if (!booth) $('reset-in').textContent = '';
    else {
      const left = (soak ? 1 : REPORT_SECONDS) - since;
      if (left <= 10) $('reset-in').textContent = `Next player in ${Math.max(0, Math.ceil(left))}`;
      else $('reset-in').textContent = '';
      if (left <= 0) nextPlayer();
    }
  }
  if (soak && screen === 'title' && since > 1 && graceOver()) startRun();
}

let before = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  // After a stall or a hidden tab, carry on from here instead of jumping ahead.
  const elapsed = Math.max(0, (now - before) / 1000);
  const dt = Math.min(0.05, elapsed);
  const realDt = Math.min(1, elapsed);
  before = now;
  input.poll();
  watchStaffPad();
  // Frames stop while the player looks up their username in another app, so that time does not count.
  if (claim.open && (typingLeft -= realDt) <= 0) claim.close();
  if (booth && staff.open && !document.hidden && (staffLeft -= realDt) <= 0) staff.close();
  if (!staff.open && !claim.open && !stage.blind) for (let i = 0; i < speed; i++) step(dt);
  sound.tick();
  stage.render(dt);
  canvas.classList.toggle('impact', stage.impact > 0 && !stage.calm);
}

function fit(): void {
  stage.resize();
  frameTitle();
  // The clock sits beside the giant's face, never on it.
  document.documentElement.style.setProperty('--face', `${Math.round(stage.faceLeft)}px`);
}
new ResizeObserver(fit).observe($('stage'));
window.addEventListener('contextmenu', (e) => e.preventDefault());

fit();
stage.warm();
window.addEventListener('hashchange', () => {
  if (screen !== 'title') return;
  since = 0;
  refreshChallenge();
  void dressStage();
});
// Add ?stats to the address to see how a screen or phone is coping.
if (new URLSearchParams(location.search).has('stats')) {
  const out = document.body.appendChild(document.createElement('output'));
  out.id = 'stats';
  setInterval(() => { out.textContent = stage.quality; }, 500);
}
// A page that is loaded again still knows who was playing.
goHome();
requestAnimationFrame(frame);
goOffline();
Object.assign(window, { unreadable: {
  get runs() { return runs; },
  get memory() { return stage.memory; },
  get screen() { return screen; },
  get level() { return level; },
  /** The game that is really on the stage. */
  get world() { return LEVEL_IDS.find((l) => stage.shows(l)); },
  /** What is playing, such as "home castle", or nothing. */
  get music() { return sound.playing; },
  get choosing() { return !!(course ?? play)?.choosing; },
  get ready() { return graceOver(); },
  get way() { return (course ?? play)?.way ?? null; },
  get clock() { return play?.secondsLeft ?? 0; },
  get points() { return play?.run.points ?? finished?.points ?? 0; },
  get rounds() { return (course ?? play)?.run.rounds.length ?? finished?.rounds.length ?? 0; },
  get hand() { return stage.handOnScreen; },
  get face() { return stage.faceOnScreen; },
  get frameTarget() { return stage.frameTarget; },
  get eyes() { return stage.eyesOnScreen; },
  get bigStrokes() { return stage.bigStrokes; },
  get gates() { return Array.from({ length: GAME.rounds }, (_, i) => [0, 1, 2].map((gate) => stage.gateOnScreen(i, gate as Gate)).filter((at) => at !== null)); },
} });

// Lets the photo script hold any moment still. Not in the built game.
if (import.meta.env.DEV) Object.assign(window, { stage });
