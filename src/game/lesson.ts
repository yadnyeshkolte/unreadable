import { HAND, LESSON } from '../engine/config.ts';
import type { Hint, Pick as Picked, Reveal } from '../engine/run.ts';
import type { Read } from '../engine/scout.ts';
import type { Gate, Level, Round, Wall } from '../engine/types.ts';
import type { Course, Teacher } from './play.ts';

/** What the giant says: a quiet line and a loud one. */
export type Says = readonly [quiet: string, loud: string];

export interface Step extends Wall {
  /** The gate the giant is waiting at, fixed like in a real run: long before the player presses anything. */
  guess: Gate;
  sureness: number;
  /** The gates that move the lesson on. Every other press only points at them again. */
  takes: readonly Gate[];
  /** The way out, for the wall where the giant is right. */
  way?: Gate;
  says: Says;
  /** What to do, after the name of the key. */
  ask: string;
  after: Says;
}

/**
 * Four walls that teach the game by playing it. The coin is the habit: two coins, and at the third one the giant has
 * learned it and its hand comes out. At the fourth the player leaves the coin and sees the giant wait there for nothing.
 */
export const STEPS: readonly Step[] = [
  {
    coin: 0, big: false, guess: 2, sureness: HAND.luck, takes: [0],
    says: ['I guess your gate to catch you.', "I'm reading your mind!"],
    ask: 'to take the coin',
    after: ['I guessed the right side.', 'Wrong! You got past me.'],
  },
  {
    coin: 2, big: false, guess: 1, sureness: 0.45, takes: [2],
    says: ['You took a coin.', 'I remember what you do.'],
    ask: 'to take the coin again',
    after: ['I guessed the middle.', "Wrong again! But I'm learning."],
  },
  {
    coin: 1, big: false, guess: 1, sureness: 0.62, takes: [1], way: 0,
    says: ['You like coins.', "Now I know where you'll go."],
    ask: 'to take one more coin',
    after: ['You dodged my hand!', 'And I was so sure.'],
  },
  {
    coin: 2, big: true, guess: 2, sureness: 0.75, takes: [0, 1],
    says: ['A big coin!', "I know you can't resist."],
    ask: 'Trick it, leave the coin!',
    after: ['I waited at the coin.', 'You tricked me!'],
  },
];

/** The giant's words while its hand is out. */
export const CAUGHT_YOU: Says = ['You went for the coin.', 'I read your mind!'];

/** Walls in the distance, so the walkway does not end at the last step. */
const BEYOND: readonly Wall[] = [{ coin: 0, big: false }, { coin: 1, big: false }];

/** Runs like a `Run`, but it is written in advance and nobody can lose. It gives no points and is never saved or sent. */
export class Lesson implements Course, Teacher {
  readonly level: Level;
  /** Only what a player can see. The guesses never reach the stage before a choice. */
  readonly walls: readonly Wall[] = [...STEPS.map(({ coin, big }) => ({ coin, big })), ...BEYOND];
  readonly rounds: Round[] = [];
  readonly lost = false;
  readonly abandoned = false;
  /** Called for a press that is not what the step asks for. */
  readonly wrong: () => void;
  private choice: Gate | null = null;

  constructor(level: Level, wrong: () => void) {
    this.level = level;
    this.wrong = wrong;
  }

  get index(): number { return this.rounds.length; }
  get done(): boolean { return this.index >= STEPS.length; }
  /** The step under way. At the end it stays on the last one. */
  get step(): Step { return STEPS[Math.min(this.index, STEPS.length - 1)]!; }

  takes(gate: Gate): boolean { return this.step.takes.includes(gate); }
  doubleUp(): void { /* nothing counts here */ }
  open(): Hint { return { sureness: this.step.sureness, watching: 'coin' }; }

  pick(choice: Gate | null): Picked {
    this.choice = choice;
    const { guess, way } = this.step, hand = choice === guess;
    return { hand, open: way ?? 1, ms: hand ? LESSON.handSeconds * 1000 : null, prize: 0, read: this.read() };
  }

  settle(): Reveal {
    const { coin, big, guess } = this.step, read = this.read();
    const round: Round = { coin, big, guess, choice: this.choice, outcome: this.choice === guess ? 'dodged' : 'escaped', points: 0, doubled: false, prize: 0 };
    this.rounds.push(round);
    return { round, read, streak: this.index };
  }

  private read(): Read {
    const { guess, sureness } = this.step;
    return { guess, sureness, odds: [0, 1, 2].map((g) => (g === guess ? sureness : (1 - sureness) / 2)) as Read['odds'], because: 'coin', watching: 'coin' };
  }
}
