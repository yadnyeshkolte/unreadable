import { GAME } from './config.ts';
import { makeRng, type Rng } from './rng.ts';
import { Scout, type Read, type Watching } from './scout.ts';
import type { Gate, Outcome, Round, Wall } from './types.ts';

export function multiplier(streak: number): number {
  return Math.min(GAME.maxMultiplier, 1 + Math.floor(streak / GAME.streakStep));
}

export function isFinale(round: number): boolean {
  return round >= GAME.rounds - GAME.finaleRounds;
}

/** What an escape through this gate would be worth right now. */
export function escapeValue(wall: Wall, gate: Gate, streak: number, round: number): number {
  const coin = gate === wall.coin ? (wall.big ? GAME.bigCoin : GAME.coin) : 0;
  return (GAME.escape + coin) * multiplier(streak) * (isFinale(round) ? 2 : 1);
}

function buildWalls(rng: Rng): Wall[] {
  return Array.from({ length: GAME.rounds }, (_, i) => ({
    coin: Math.floor(rng() * 3) as Gate,
    big: i > 2 && rng() < 1 / GAME.bigCoinEvery,
  }));
}

/** What the player may know before choosing: how sure the scout is and which habit it is using, never the gate. */
export interface Hint {
  sureness: number;
  watching: Watching;
}

export interface Reveal {
  round: Round;
  read: Read;
  streak: number;
}

/**
 * One player's run. The order matters and is the fairness promise of the game:
 * `open()` fixes the scout's guess, and only then can `commit()` take the player's choice.
 */
export class Run {
  readonly walls: readonly Wall[];
  readonly rounds: Round[] = [];
  points = 0;
  streak = 0;
  bestStreak = 0;
  #scout: Scout;
  #locked: Read | null = null;

  constructor(seed: number) {
    // Separate streams, so coins never depend on what the scout did.
    this.walls = buildWalls(makeRng(seed));
    this.#scout = new Scout(makeRng(seed ^ 0x9e3779b9));
  }

  get index(): number {
    return this.rounds.length;
  }

  get done(): boolean {
    return this.rounds.length >= GAME.rounds;
  }

  get wall(): Wall {
    return this.walls[this.index]!;
  }

  /** Lock the scout's guess for the next wall. The guess itself stays private until `commit()`. */
  open(): Hint {
    if (this.done) throw new Error('The run is over');
    this.#locked ??= Object.freeze(this.#scout.read(this.wall));
    return { sureness: this.#locked.sureness, watching: this.#locked.watching };
  }

  commit(choice: Gate | null): Reveal {
    const read = this.#locked;
    if (!read) throw new Error('The scout has not locked its guess yet');
    const wall = this.wall;
    const outcome: Outcome = choice === null ? 'froze' : choice === read.guess ? 'caught' : 'escaped';
    const points = outcome === 'escaped' ? escapeValue(wall, choice!, this.streak, this.index) : 0;

    this.streak = outcome === 'escaped' ? this.streak + 1 : 0;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.points += points;
    const round: Round = { ...wall, choice, guess: read.guess, outcome, points };
    this.rounds.push(round);
    this.#scout.learn(wall, choice, outcome);
    this.#locked = null;
    return { round, read, streak: this.streak };
  }

  /** True once a player has missed enough walls in a row to look like they walked away. */
  get abandoned(): boolean {
    const tail = this.rounds.slice(-GAME.abandonAfter);
    return tail.length === GAME.abandonAfter && tail.every((r) => r.outcome === 'froze');
  }
}
