/** Sizes every world has to agree on, because the rules, the runner and the hunter's hand depend on them. */

/** Distance between two walls. */
export const GAP = 27;
const MIN_GAP = 4;
const MAX_GAP = 14;
/** Half the time of an even stop, in seconds. */
const BRAKING_TIME = 0.55;

/** Index of the first wall strictly ahead of the runner. */
export function nextWall(distance: number): number {
  return Math.max(0, Math.floor(distance / GAP));
}

export function stopAt(distance: number, speed: number): number {
  const wall = (nextWall(distance) + 1) * GAP;
  const gap = Math.max(MIN_GAP, Math.min(MAX_GAP, wall - distance - speed * BRAKING_TIME));
  return Math.max(distance, wall - gap);
}

export const LANES = [-3.5, 0, 3.5] as const;
export const GATE_W = 2.6;
export const GATE_H = 3.8;
export const WALL_W = 12.6;
export const WALL_H = 5;
/** Where the walkway stops and the hunter begins. */
export const END = -76;
