/** Every number that changes how the game plays or how the scout learns. Tune here, then run `npm run simulate`. */
export const GAME = {
  /** Walls in one run. */
  rounds: 45,
  /** The last few walls are worth double. */
  finaleRounds: 5,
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

/** Seconds a player has to choose, per wall. The first walls are slow, so nobody needs a tutorial. */
export function chooseSeconds(round: number): number {
  if (round < 3) return 3;
  const t = (round - 3) / (GAME.rounds - 4);
  return 2.1 - 0.8 * t;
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
  luck: 0.006,
  maxHabits: 3,
} as const;
