import { dodgePrize, dodgeSeconds, GAME, HAND, howSure, LEVELS } from './config.ts';
import { makeRng, type Rng } from './rng.ts';
import { Scout, type Read, type Watching } from './scout.ts';
import type { Gate, Level, Outcome, Round, Wall } from './types.ts';

export function multiplier(streak: number): number {
  return Math.min(GAME.maxMultiplier, 1 + Math.floor(streak / GAME.streakStep));
}

/** What an escape through this gate would be worth right now. */
export function escapeValue(wall: Wall, gate: Gate, streak: number, doubled = false, prize?: number): number {
  const coin = gate === wall.coin ? (wall.big ? GAME.bigCoin : GAME.coin) : 0;
  return (prize ?? GAME.escape + coin) * multiplier(streak) * (doubled ? 2 : 1);
}

/** Rebuild the score for an escape or dodge from its recorded wall details. */
export function wallPoints(wall: Wall, gate: Gate, streak: number, doubled: boolean, prize = 0): number {
  return escapeValue(wall, gate, streak, doubled, prize || undefined);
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

export interface Pick {
  hand: boolean;
  open: Gate;
  /** Dodge time limit in milliseconds, or null when no hand is coming. */
  ms: number | null;
  /** Dodge prize before multipliers, or 0 when no hand is coming. */
  prize: number;
  read: Read;
}

/**
 * One player's run. The order matters and is the fairness promise of the game:
 * `open()` fixes the scout's guess, `pick()` takes the player's choice, then `settle()` resolves it.
 */
export class Run {
  readonly level: Level;
  readonly walls: readonly Wall[];
  readonly rounds: Round[] = [];
  points = 0;
  streak = 0;
  bestStreak = 0;
  readonly #scout: Scout;
  readonly #handRng: Rng;
  #locked: Read | null = null;
  #picked: { choice: Gate | null; result: Pick } | null = null;
  #doubled = false;
  #hands = 0;

  constructor(seed: number, level: Level = 'castle') {
    this.level = level;
    // Separate streams, so coins never depend on what the scout did.
    this.walls = buildWalls(makeRng(seed));
    this.#scout = new Scout(makeRng(seed ^ 0x9e3779b9));
    this.#handRng = makeRng(seed ^ 0x85ebca6b);
  }

  get index(): number {
    return this.rounds.length;
  }

  get done(): boolean {
    return this.rounds.length >= GAME.rounds || this.lost;
  }

  /** Caught in a game where one catch is the end. */
  get lost(): boolean {
    const last = this.rounds.at(-1)?.outcome;
    return LEVELS[this.level].oneCatch && (last === 'caught' || last === 'froze');
  }

  get wall(): Wall {
    return this.walls[this.index]!;
  }

  /** Lock the scout's guess for the next wall. The guess itself stays private until `pick()`. */
  open(): Hint {
    if (this.done) throw new Error('The run is over');
    this.#locked ??= Object.freeze(this.#scout.read(this.wall));
    return { sureness: this.#locked.sureness, watching: this.#locked.watching };
  }

  pick(choice: Gate | null): Pick {
    if (this.#picked) return this.#picked.result;
    const read = this.#locked;
    if (!read) throw new Error('The scout has not locked its guess yet');
    const choices = ([0, 1, 2] as Gate[]).filter((gate) => gate !== read.guess);
    const open = choices[Math.floor(this.#handRng() * choices.length)]!;
    const hand = choice !== null && choice === read.guess;
    const sure = howSure(read.sureness);
    const result: Pick = {
      hand,
      open,
      ms: hand ? dodgeSeconds(sure, this.index + 1, this.#hands, this.level) * 1000 : null,
      prize: hand ? dodgePrize(sure) : 0,
      read,
    };
    if (hand) this.#hands++;
    this.#picked = { choice, result };
    return result;
  }

  settle(ms: number | null): Reveal {
    const read = this.#locked;
    const picked = this.#picked;
    if (!read || !picked) throw new Error('The player has not picked a gate yet');
    const { choice, result } = picked;
    const wall = this.wall;
    const dodgeMs = result.hand && ms !== null && Number.isFinite(ms) && ms >= HAND.tooSoonSeconds * 1000 && ms <= result.ms! ? ms : null;
    const outcome: Outcome = choice === null ? 'froze' : result.hand ? dodgeMs === null ? 'caught' : 'dodged' : 'escaped';
    const prize = outcome === 'dodged' ? result.prize : 0;
    const points = outcome === 'escaped' || outcome === 'dodged'
      ? wallPoints(wall, choice!, this.streak, this.#doubled, prize)
      : 0;

    this.streak = outcome === 'escaped' || outcome === 'dodged' ? this.streak + 1 : 0;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.points += points;
    const round: Round = {
      ...wall, choice, guess: read.guess, outcome, points, doubled: this.#doubled, prize,
      dodgeMs: outcome === 'dodged' ? dodgeMs : null,
    };
    this.rounds.push(round);
    this.#scout.learn(wall, choice, outcome);
    this.#locked = null;
    this.#picked = null;
    return { round, read, streak: this.streak };
  }

  /** Turn on double points; it never switches off during a run. */
  doubleUp(): void {
    this.#doubled = true;
  }

  /** True once a player has missed enough walls in a row to look like they walked away. */
  get abandoned(): boolean {
    const tail = this.rounds.slice(-GAME.abandonAfter);
    return tail.length === GAME.abandonAfter && tail.every((r) => r.outcome === 'froze');
  }
}
