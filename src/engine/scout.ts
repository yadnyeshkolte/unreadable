import { SCOUT } from './config.ts';
import type { Rng } from './rng.ts';
import type { Gate, Outcome, Wall } from './types.ts';

/**
 * The scout: a small prediction model that starts every run knowing nothing about the player.
 *
 * It holds a handful of simple patterns ("goes left after getting caught", "chases the coin").
 * Each one counts what the player did in the same situation before and turns that into odds
 * for the three gates. The scout blends the odds, trusting the patterns that have been right
 * about this player, and guards the likeliest gate.
 */

interface Seen {
  last: Gate | null;
  beforeLast: Gate | null;
  lastOutcome: Outcome | null;
  tookCoin: boolean | null;
}

type Odds = [number, number, number];

export type PatternId =
  | 'gate' | 'gateAfterOutcome' | 'gateAfterGate' | 'gateAfterTwo'
  | 'repeat' | 'repeatAfterOutcome' | 'rotation'
  | 'coin' | 'coinAfterOutcome' | 'coinAgain';

/** The part of the player's behaviour a pattern looks at. This much is shown before the choice. */
export type Watching = 'coin' | 'favourite' | 'after' | 'order';

const WATCHES: Record<PatternId, Watching> = {
  gate: 'favourite',
  gateAfterOutcome: 'after',
  repeatAfterOutcome: 'after',
  gateAfterGate: 'order',
  gateAfterTwo: 'order',
  repeat: 'order',
  rotation: 'order',
  coin: 'coin',
  coinAfterOutcome: 'coin',
  coinAgain: 'coin',
};

interface Pattern {
  id: PatternId;
  /** Which gate the counts are measured from, or null when the pattern cannot say anything yet. */
  anchor(seen: Seen, wall: Wall): number | null;
  /** The situation this pattern keeps separate counts for. */
  situation(seen: Seen, wall: Wall): string;
  /** A weak first hunch, in imaginary observations. */
  hunch?: Odds;
}

const absolute = () => 0;
const fromLast = (s: Seen) => s.last;
const fromCoin = (_: Seen, w: Wall) => w.coin;
/** People like coins, and people asked to be random repeat themselves too rarely. */
const LIKES_COINS: Odds = [1.5, 0.75, 0.75];
const AVOIDS_REPEATS: Odds = [0.7, 1.15, 1.15];

const PATTERNS: readonly Pattern[] = [
  { id: 'gate', anchor: absolute, situation: () => '' },
  { id: 'gateAfterOutcome', anchor: absolute, situation: (s) => String(s.lastOutcome) },
  { id: 'gateAfterGate', anchor: absolute, situation: (s) => String(s.last) },
  { id: 'gateAfterTwo', anchor: absolute, situation: (s) => `${s.beforeLast}${s.last}` },
  { id: 'repeat', anchor: fromLast, situation: () => '', hunch: AVOIDS_REPEATS },
  { id: 'repeatAfterOutcome', anchor: fromLast, situation: (s) => String(s.lastOutcome), hunch: AVOIDS_REPEATS },
  {
    id: 'rotation',
    anchor: fromLast,
    situation: (s) => (s.last === null || s.beforeLast === null ? '' : String((s.last - s.beforeLast + 3) % 3)),
  },
  { id: 'coin', anchor: fromCoin, situation: (_, w) => String(w.big), hunch: LIKES_COINS },
  { id: 'coinAfterOutcome', anchor: fromCoin, situation: (s) => String(s.lastOutcome), hunch: LIKES_COINS },
  { id: 'coinAgain', anchor: fromCoin, situation: (s) => String(s.tookCoin), hunch: LIKES_COINS },
];

export interface Read {
  guess: Gate;
  /** The scout's own estimate, 0 to 1, that its guess is right. Lucky guessing is a third. */
  sureness: number;
  odds: Odds;
  /** The pattern that did most to pick this gate. */
  because: PatternId;
  watching: Watching;
}

export class Scout {
  private counts = PATTERNS.map(() => new Map<string, Odds>());
  private trust = PATTERNS.map(() => 1 / PATTERNS.length);
  private seen: Seen = { last: null, beforeLast: null, lastOutcome: null, tookCoin: null };
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** Decide which gate to guard. Uses only finished walls and what the player can also see. */
  read(wall: Wall): Read {
    const each = PATTERNS.map((_, i) => this.oddsFrom(i, wall));
    const odds: Odds = [0, 0, 0];
    each.forEach((o, i) => o.forEach((p, g) => (odds[g]! += p * this.trust[i]!)));

    const best = Math.max(...odds);
    const tied = ([0, 1, 2] as Gate[]).filter((g) => best - odds[g]! < 1e-9);
    const guess = tied[Math.floor(this.rng() * tied.length)]!;

    // Add up which kind of behaviour argued for this gate, then name the best pattern of that kind.
    const push = each.map((o, i) => Math.max(0, o[guess]! - 1 / 3) * this.trust[i]!);
    const kinds: Record<Watching, number> = { coin: 0, favourite: 0, after: 0, order: 0 };
    PATTERNS.forEach((p, i) => (kinds[WATCHES[p.id]] += push[i]!));
    const watching = (Object.keys(kinds) as Watching[]).reduce((a, b) => (kinds[b] > kinds[a] ? b : a));
    const because = PATTERNS.map((p, i) => ({ id: p.id, push: push[i]! }))
      .filter((p) => WATCHES[p.id] === watching)
      .reduce((a, b) => (b.push > a.push ? b : a)).id;
    return { guess, sureness: odds[guess]!, odds, because, watching };
  }

  /** Learn from a finished wall. Running out of time teaches nothing about gates. */
  learn(wall: Wall, choice: Gate | null, outcome: Outcome): void {
    if (choice === null) {
      this.seen.lastOutcome = outcome;
      return;
    }
    const scores = PATTERNS.map((_, i) => this.trust[i]! * this.oddsFrom(i, wall)[choice]! ** SCOUT.trust);
    const total = scores.reduce((a, b) => a + b, 0);
    this.trust = scores.map((s) => (1 - SCOUT.openMind) * (s / total) + SCOUT.openMind / PATTERNS.length);

    PATTERNS.forEach((p, i) => {
      const anchor = p.anchor(this.seen, wall);
      if (anchor === null) return;
      const key = p.situation(this.seen, wall);
      const c = this.counts[i]!.get(key) ?? [0, 0, 0];
      const faded = c.map((n) => n * SCOUT.memory) as Odds;
      faded[(choice - anchor + 3) % 3]! += 1;
      this.counts[i]!.set(key, faded);
    });

    this.seen = {
      last: choice,
      beforeLast: this.seen.last,
      lastOutcome: outcome,
      tookCoin: choice === wall.coin,
    };
  }

  private oddsFrom(i: number, wall: Wall): Odds {
    const p = PATTERNS[i]!;
    const anchor = p.anchor(this.seen, wall);
    if (anchor === null) return [1 / 3, 1 / 3, 1 / 3];
    const c = this.counts[i]!.get(p.situation(this.seen, wall)) ?? [0, 0, 0];
    const weights = c.map((n, k) => n + SCOUT.caution * (p.hunch?.[k] ?? 1));
    const total = weights[0]! + weights[1]! + weights[2]!;
    const odds: Odds = [0, 0, 0];
    weights.forEach((w, k) => (odds[(anchor + k) % 3] = w / total));
    return odds;
  }
}
