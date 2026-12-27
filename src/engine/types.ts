/** 0 is left, 1 is middle, 2 is right. */
export type Gate = 0 | 1 | 2;
/** The three games: same scout, same scoring, less time and dearer mistakes as they get harder. */
export type Level = 'castle' | 'heist' | 'storm';
export const LEVEL_IDS: readonly Level[] = ['castle', 'heist', 'storm'];

export const GATES: readonly Gate[] = [0, 1, 2];
export const GATE_NAMES = ['left', 'middle', 'right'] as const;

/** What the player can see before choosing. */
export interface Wall {
  coin: Gate;
  big: boolean;
}

export type Outcome = 'escaped' | 'dodged' | 'caught' | 'froze';

export interface Round extends Wall {
  /** null when time ran out. */
  choice: Gate | null;
  guess: Gate;
  outcome: Outcome;
  points: number;
  doubled: boolean;
  /** Dodge prize before streak and double-points multipliers. */
  prize: number;
  /** Dodge reaction time in milliseconds; absent on cards shared by link. */
  dodgeMs?: number | null;
}
