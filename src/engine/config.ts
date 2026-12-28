import type { Level } from './types.ts';

/** Every number that changes how the game plays or how the scout learns. Tune here, then run `npm run simulate`. */
export const GAME = {
  /** Walls laid out for one run; the clock usually ends it first. */
  rounds: 110,
  /** Length of a run. The screen owns this clock. */
  seconds: 60,
  /** Points double with this much time left. */
  doubleSeconds: 10,
  /** Points for getting past the scout. */
  escape: 100,
  /** Extra points for the gate with the coin. */
  coin: 100,
  /** Extra points for the gate with the big coin. */
  bigCoin: 300,
  /** One wall in this many (roughly) carries a big coin. */
  bigCoinEvery: 6,
  /** The multiplier rises by one for every this many escapes in a row. */
  streakStep: 3,
  maxMultiplier: 5,
  /** Walls missed in a row before the game assumes the player walked away. */
  abandonAfter: 5,
} as const;

export interface Tuning {
  /** Seconds to choose at the first three walls, at the fourth, and from wall 43 on. */
  choose: readonly [first: number, from: number, to: number];
  /** Share of the usual time to dodge. */
  dodge: number;
  /** Shortest dodge time for the first hands, in seconds. */
  protectedSeconds: number;
  /** Seconds lost after a grab or a missed choice. */
  penaltySeconds: number;
  /** The first grab ends the run. */
  oneCatch: boolean;
}

/**
 * What makes one game harder than the next. Points, prizes and the scout's learning are the same in all three,
 * so a score only has to be compared with others from the same game.
 */
export const LEVELS: Record<Level, Tuning> = {
  castle: { choose: [2.8, 1.8, 1], dodge: 1, protectedSeconds: 1.25, penaltySeconds: 3, oneCatch: false },
  heist: { choose: [2.4, 1.5, 0.85], dodge: 0.88, protectedSeconds: 1.05, penaltySeconds: 4, oneCatch: false },
  storm: { choose: [2.4, 1.5, 0.85], dodge: 0.92, protectedSeconds: 1.05, penaltySeconds: 0, oneCatch: true },
};

/** Seconds a player has to choose, per wall. The first walls are slow, so a new player has time to look. */
export function chooseSeconds(round: number, level: Level = 'castle'): number {
  const [first, from, to] = LEVELS[level].choose;
  if (round < 3) return first;
  return from - (from - to) * Math.min(1, (round - 3) / 39);
}

export const HAND = {
  /** Sureness at blind luck. */
  luck: 1 / 3,
  /** Sureness range mapped onto the full 0..1 confidence scale. */
  sureRange: 0.45,
  /** Base time to dodge, before confidence and wall progress shorten it. */
  seconds: 0.92,
  /** Seconds removed at full confidence. */
  sureSeconds: 0.36,
  /** Seconds removed as the run approaches wall 45. */
  wallSeconds: 0.2,
  wallCap: 45,
  /** A response faster than this is treated as a guess. */
  tooSoonSeconds: 0.2,
  /** Number of first hands with the longer minimum reaction time. */
  protectedHands: 2,
  /** Base dodge prize, before streak and double-points multipliers. */
  prize: 200,
  /** Additional prize at full confidence. */
  surePrize: 900,
  /** Dodge prizes round to this step. */
  prizeStep: 50,
} as const;

/** The first-time lesson. It has no clock: the world waits until the right gate is pressed. Seconds. */
export const LESSON = {
  /** Run-up to a wall. Meanwhile the giant says what happened at the last one. */
  approach: 1.7,
  /** From here on the lesson asks for a gate and listens. */
  reply: 1.6,
  /** A slow jump, so there is time to see the hand at the other gate. */
  dash: 1.1,
  /** How fast the hand comes, and how close it gets before it waits (1 would be a grab). */
  handSeconds: 1.6,
  handStops: 0.5,
  /** The hand has to be seen before a press counts. */
  handReply: 0.2,
  /** "Now for real" stays this long before the run starts. */
  outro: 1.7,
  /** At a booth, a visitor who presses nothing for this long has walked away. */
  away: 25,
} as const;

/**
 * The first wrong guesses of a run are shown slowly, because at full speed nobody sees the hand at the other gate.
 * The clock slows down with them, so they cost no time and change no score. `seconds` is how long such a jump lasts.
 */
export const SHOW = { guesses: 3, seconds: 0.75 } as const;

export const PICTURES = {
  dash: 0.2,
  dodge: 0.2,
  pause: 0.09,
  grab: 0.95,
} as const;

/** Simulated hand-response players, used by `npm run simulate` and engine tests. */
export const SIMULATION = {
  masher: { chooseMean: 0.08, chooseSpread: 0.03, pressEvery: 0.13, wrongPress: 0 },
  slow: { chooseMean: 0.65, chooseSpread: 0.18, reactMean: 0.62, reactSpread: 0.12, wrongPress: 0.08 },
  usual: { chooseMean: 0.55, chooseSpread: 0.15, reactMean: 0.50, reactSpread: 0.09, wrongPress: 0.06 },
  quick: { chooseMean: 0.45, chooseSpread: 0.10, reactMean: 0.40, reactSpread: 0.06, wrongPress: 0.04 },
} as const;

export function howSure(sureness: number): number {
  return Math.max(0, Math.min(1, (sureness - HAND.luck) / HAND.sureRange));
}

/** Time allowed to dodge, in seconds. Wall is one-based; handsSoFar excludes this hand. */
export function dodgeSeconds(sure: number, wall: number, handsSoFar: number, level: Level = 'castle'): number {
  const seconds = (HAND.seconds - HAND.sureSeconds * sure - HAND.wallSeconds * Math.min(1, wall / HAND.wallCap)) * LEVELS[level].dodge;
  return handsSoFar < HAND.protectedHands ? Math.max(LEVELS[level].protectedSeconds, seconds) : seconds;
}

export function dodgePrize(sure: number): number {
  return Math.round((HAND.prize + HAND.surePrize * sure) / HAND.prizeStep) * HAND.prizeStep;
}

export const SCOUT = {
  /** How fast old choices fade. 1 would never forget. */
  memory: 0.93,
  /** Imaginary observations each pattern starts with. Lower learns faster and is fooled more easily. */
  caution: 0.9,
  /** How strongly the scout moves its trust to the patterns that have been predicting well. */
  trust: 1.15,
  /** Share of trust handed back to every pattern each wall, so a player who changes habits is noticed. */
  openMind: 0.04,
} as const;

export const REPORT = {
  /** A habit needs at least this many chances to show before it is considered. */
  minChances: 8,
  /**
   * A habit is only reported when luck would produce something this strong less often than this.
   * It is set so that about 95 in 100 purely random players get "no clear habit",
   * counting every habit the report looks for. `npm test` checks it.
   */
  luck: 0.004,
  /** Several runs together give luck more to work with. This keeps false habits as rare as in one run, about 3 in 100. */
  luckTogether: 0.0025,
  maxHabits: 3,
} as const;
