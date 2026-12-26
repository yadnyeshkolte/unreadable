import { REPORT } from './config.ts';
import { GATE_NAMES, GATES, type Gate, type Round } from './types.ts';

/** One thing the player did more often than luck explains. */
export interface Habit {
  id: string;
  /** Plain sentence with the count in it. */
  text: string;
  /** What to try next time. */
  tip: string;
  hits: number;
  chances: number;
  /** How often a player with no habits would do this. */
  expected: number;
  /** Chance that luck alone gives a count at least this high. */
  luck: number;
  gate?: Gate;
}

/** P(X >= hits) for a binomial. */
export function atLeast(hits: number, chances: number, p: number): number {
  let term = (1 - p) ** chances;
  let below = 0;
  for (let k = 0; k < hits; k++) {
    below += term;
    term *= ((chances - k) / (k + 1)) * (p / (1 - p));
  }
  return Math.max(0, 1 - below);
}

type Played = Round & { choice: Gate };
interface Step { prev: Played; now: Played }

function count(id: string, n: { hits: number; chances: number }, expected: number, text: string, tip: string, gate?: Gate): Habit {
  return { id, ...n, expected, text, tip, luck: atLeast(n.hits, n.chances, expected), ...(gate === undefined ? {} : { gate }) };
}

function tally<T>(from: T[], hit: (t: T) => boolean) {
  return { hits: from.filter(hit).length, chances: from.length };
}

const toGate = (g: Gate) => (g === 1 ? 'through the middle' : GATE_NAMES[g]);

/**
 * Every habit the report looks for. A player choosing gates purely at random matches each one
 * at a known rate, whatever the scout does, which is what makes the luck figure exact.
 */
export function allHabits(rounds: readonly Round[]): Habit[] {
  const played = rounds.filter((r): r is Played => r.choice !== null);
  const steps: Step[] = [];
  rounds.forEach((r, i) => {
    const prev = rounds[i - 1];
    if (prev && prev.choice !== null && r.choice !== null) steps.push({ prev: prev as Played, now: r as Played });
  });
  const afterCatch = steps.filter((s) => s.prev.outcome === 'caught');
  const afterEscape = steps.filter((s) => s.prev.outcome === 'escaped');
  const afterDodge = steps.filter((s) => s.prev.outcome === 'dodged');
  const big = played.filter((r) => r.big);
  const stayed = (s: Step) => s.now.choice === s.prev.choice;
  const moved = (s: Step) => !stayed(s);
  const turned = (by: number) => (s: Step) => (s.now.choice - s.prev.choice + 3) % 3 === by;
  const third = 1 / 3;
  const of = (n: { hits: number; chances: number }) => `${n.hits} of ${n.chances} times`;

  const out: Habit[] = [];
  const add = (id: string, n: { hits: number; chances: number }, p: number, text: string, tip: string, gate?: Gate) =>
    out.push(count(id, n, p, text, tip, gate));

  for (const g of GATES) {
    const n = tally(played, (r) => r.choice === g);
    add(`favourite-${g}`, n, third, `You went ${toGate(g)} ${of(n)}`, `Leave the ${GATE_NAMES[g]} gate alone for a while, then come back to it.`, g);
    const c = tally(afterCatch, (s) => s.now.choice === g);
    add(`after-catch-${g}`, c, third, `After getting caught, you went ${toGate(g)} ${of(c)}`, `After a catch, count to one and pick any gate but the ${GATE_NAMES[g]} one.`, g);
    const d = tally(afterDodge, (s) => s.now.choice === g);
    if (d.chances) add(`after-dodge-${g}`, d, third, `After a dodge, you went ${toGate(g)} ${of(d)}`, `After a dodge, count to one and pick any gate but the ${GATE_NAMES[g]} one.`, g);
  }
  let n = tally(played, (r) => r.choice === r.coin);
  add('coin', n, third, `You went for the coin ${of(n)}`, 'Skip a few small coins. The scout moves off the coin, and the next one is free.');
  n = tally(played, (r) => r.choice !== r.coin);
  add('no-coin', n, 2 / 3, `You avoided the coin ${of(n)}`, 'The scout stopped guarding the coin. Go and take it.');
  n = tally(big, (r) => r.choice === r.coin);
  add('big-coin', n, third, `You went for the big coin ${of(n)}`, 'Let one big coin go early and the later ones get easier.');
  n = tally(steps, moved);
  add('never-repeat', n, 2 / 3, `You changed gates ${of(n)}`, 'Use the same gate twice in a row now and then. Real randomness repeats.');
  n = tally(steps, stayed);
  add('repeat', n, third, `You stayed at the same gate ${of(n)}`, 'Move on sooner after a gate works.');
  n = tally(afterEscape, stayed);
  add('escape-stay', n, third, `After an escape, you used the same gate again ${of(n)}`, 'A gate that just worked is the first one the scout checks.');
  n = tally(afterEscape, moved);
  add('escape-move', n, 2 / 3, `After an escape, you switched gates ${of(n)}`, 'After an escape, go straight back through the same gate sometimes.');
  n = tally(afterDodge, stayed);
  if (n.chances) add('dodge-stay', n, third, `After a dodge, you used the same gate again ${of(n)}`, 'After a dodge, try a different gate next time.');
  n = tally(afterDodge, moved);
  if (n.chances) add('dodge-move', n, 2 / 3, `After a dodge, you switched gates ${of(n)}`, 'After a dodge, try the same gate again next time.');
  n = tally(afterCatch, stayed);
  add('catch-stay', n, third, `After getting caught, you tried the same gate again ${of(n)}`, 'The scout expects you to try again. Go somewhere else.');
  n = tally(afterCatch, moved);
  add('catch-move', n, 2 / 3, `After getting caught, you switched gates ${of(n)}`, 'After a catch, try the very same gate. The scout expects you to run from it.');
  n = tally(steps, turned(1));
  add('rotate-right', n, third, `You moved one gate along, left to middle to right, ${of(n)}`, 'Break the rotation. It is the easiest pattern to spot.');
  n = tally(steps, turned(2));
  add('rotate-left', n, third, `You moved one gate back, right to middle to left, ${of(n)}`, 'Break the rotation. It is the easiest pattern to spot.');
  return out;
}

/** Habits that say the same thing; only the strongest of each family is shown. */
const FAMILY: Record<string, string> = {
  coin: 'coin', 'big-coin': 'coin', 'no-coin': 'coin',
  'never-repeat': 'move', 'escape-move': 'move', 'catch-move': 'move', 'dodge-move': 'move', 'rotate-right': 'move', 'rotate-left': 'move',
  repeat: 'stay', 'escape-stay': 'stay', 'catch-stay': 'stay', 'dodge-stay': 'stay',
};
const family = (h: Habit) => FAMILY[h.id] ?? 'gate';

/** The habits worth telling a player about: strong enough that luck is a poor explanation. */
export function clearHabits(rounds: readonly Round[]): Habit[] {
  const found = allHabits(rounds)
    .filter((h) => h.chances >= REPORT.minChances && h.luck < REPORT.luck)
    .sort((a, b) => a.luck - b.luck);
  const shown = new Map<string, Habit>();
  for (const h of found) if (!shown.has(family(h))) shown.set(family(h), h);
  return [...shown.values()].slice(0, REPORT.maxHabits);
}

export interface Summary {
  /** Walls where the player chose in time. */
  choices: number;
  read: number;
  caught: number;
  dodged: number;
  frozen: number;
  coins: number;
  verdict: string;
  detail: string;
  habits: Habit[];
  /** What two one-line strategies would have scored on the same choices. */
  coinRule: number;
  favouriteRule: number;
}

export function summarise(rounds: readonly Round[]): Summary {
  const played = rounds.filter((r): r is Played => r.choice !== null);
  const caught = played.filter((r) => r.outcome === 'caught').length;
  const read = played.filter((r) => r.choice === r.guess).length;
  const dodged = played.filter((r) => r.outcome === 'dodged').length;
  const share = played.length ? read / played.length : 0;
  const seen = [0, 0, 0];
  let favouriteRule = 0;
  for (const r of played) {
    if (r.choice === seen.indexOf(Math.max(...seen))) favouriteRule++;
    seen[r.choice]!++;
  }
  const [verdict, detail] =
    share <= 0.3 ? ['Unreadable', 'The scout did worse than blind guessing.']
    : share <= 0.38 ? ['Hard to read', 'The scout did about as well as blind guessing.']
    : share <= 0.48 ? ['Readable', 'The scout beat blind guessing.']
    : ['Open book', 'The scout knew where you were going.'];
  return {
    choices: played.length,
    read,
    caught,
    dodged,
    frozen: rounds.length - played.length,
    coins: played.filter((r) => r.outcome === 'escaped' && r.choice === r.coin).length,
    verdict,
    detail,
    habits: clearHabits(rounds),
    coinRule: played.filter((r) => r.choice === r.coin).length,
    favouriteRule,
  };
}
