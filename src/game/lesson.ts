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
  /** The guess hangs over its gate before the press. Only the lesson may do this, to show what the giant does at all. */
  shown: boolean;
  sureness: number;
  /** The gates that move the lesson on. Only the first is asked for: naming two sounds like "press both". Every other press points at it again. */
  takes: readonly [Gate, ...Gate[]];
  /** The way out, for the wall where the giant is right. */
  way?: Gate;
  says: Says;
  /** What to do, before the name of the key. */
  ask: string;
  after: Says;
}

/**
 * Three walls that teach the game by playing it. At the first the giant shows its guess, so everybody sees that it guesses.
 * At the second it hides the guess, is right, and its hand comes out. At the third the player uses the coin as bait.
 */
export const STEPS: readonly Step[] = [
  {
    coin: 0, big: false, guess: 2, shown: true, sureness: HAND.luck, takes: [0],
    says: ["I guess which gate you'll take.", "I say you'll go right!"],
    ask: 'Prove it wrong!',
    after: ['You took another gate.', 'My guess was wrong!'],
  },
  {
    coin: 2, big: false, guess: 2, shown: false, sureness: 0.6, takes: [2], way: 1,
    says: ['Now I hide my guess.', 'Where will you go?'],
    ask: 'Take the coin again!',
    after: ['My guess was right,', 'but you dodged!'],
  },
  {
    coin: 0, big: true, guess: 0, shown: true, sureness: 0.75, takes: [2, 1],
    says: ['You like coins, so I guess', "you'll take the big coin!"],
    ask: 'Trick it!',
    after: ['I waited at the coin.', 'You tricked me!'],
  },
];

/** The giant's words while its hand is out. */
export const CAUGHT_YOU: Says = ['You like coins, so', 'I guessed your gate!'];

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
