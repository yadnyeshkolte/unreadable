import { chooseSeconds, GAME, LEVELS, PICTURES } from '../engine/config.ts';
import { Run } from '../engine/run.ts';
import { LEVEL_IDS, type Gate, type Level } from '../engine/types.ts';

/**
 * What a player's browser sends to be put on the world board: the number the run was built from, and what the player
 * did. Never a score. The server plays the same run again and works out the score itself.
 */
export interface Proof {
  level: Level;
  seed: number;
  /** One for each wall: the gate, null when time ran out, or the gate and the reaction in milliseconds for a hand that was dodged. */
  walls: (Gate | null | [Gate, number])[];
  /** The first wall that counted double. */
  doubleFrom: number;
}

export function proofOf(run: Run, seed: number): Proof {
  const first = run.rounds.findIndex((r) => r.doubled);
  return {
    level: run.level,
    seed,
    // Rounded down, so a reaction just inside the limit stays inside.
    walls: run.rounds.map((r) => (r.outcome === 'dodged' ? [r.choice!, Math.floor(r.dodgeMs! * 100) / 100] : r.choice)),
    doubleFrom: first < 0 ? run.rounds.length : first,
  };
}

/** Longest a frame may be late, in seconds, added up for every wall. */
const LATE = 0.25;
const isGate = (g: unknown): g is Gate => g === 0 || g === 1 || g === 2;

/** Plays the run again. Null when it does not add up: a wall that never came, a hand that was too fast, or more than a minute of play. */
export function replayProof(raw: unknown): Run | null {
  const p = raw as Proof;
  if (!p || typeof p !== 'object' || !LEVEL_IDS.includes(p.level) || !Number.isInteger(p.seed) || p.seed < 0 || p.seed > 0xffffffff) return null;
  if (!Array.isArray(p.walls) || !p.walls.length || p.walls.length > GAME.rounds) return null;
  if (!Number.isInteger(p.doubleFrom) || p.doubleFrom < 0 || p.doubleFrom > p.walls.length) return null;
  const run = new Run(p.seed, p.level), { penaltySeconds } = LEVELS[p.level];
  // The least and the most time this run can have taken, on the game's own clock.
  let least = 0, most = 0, hands = 0;
  for (const [i, wall] of p.walls.entries()) {
    const dodged = Array.isArray(wall), choice = dodged ? wall[0] : wall, ms = dodged ? wall[1] : null;
    if (run.done || !(choice === null || isGate(choice)) || (dodged && (wall.length !== 2 || !isGate(choice) || typeof ms !== 'number'))) return null;
    // A wall can only be reached while the clock runs, and points double when ten seconds are left, not before.
    if (least >= GAME.seconds) return null;
    const choose = chooseSeconds(i, p.level);
    run.open();
    const pick = run.pick(choice);
    const limit = pick.hand ? pick.ms! / 1000 : 0;
    const longest = most + choose + (pick.hand ? limit + penaltySeconds : 0) + (choice === null ? penaltySeconds : 0) + LATE;
    if (i === p.doubleFrom && longest < GAME.seconds - GAME.doubleSeconds) return null;
    if (i >= p.doubleFrom) run.doubleUp();
    const { round } = run.settle(ms);
    if (dodged !== (round.outcome === 'dodged')) return null;
    if (pick.hand) hands++;
    const after = round.outcome === 'caught' || round.outcome === 'froze' ? PICTURES.grab + penaltySeconds : PICTURES.dash + PICTURES.pause;
    least += after + (dodged ? ms! / 1000 : 0) + (choice === null ? choose : 0);
    most += after + choose + limit + LATE;
  }
  return hands || run.points ? run : null;
}
