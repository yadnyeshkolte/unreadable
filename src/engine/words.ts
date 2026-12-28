import type { Hint } from './run.ts';
import type { Read } from './scout.ts';
import { GATE_NAMES, type Gate, type Outcome, type Round, type Wall } from './types.ts';

/** Below this the scout is really just guessing, and it says so. */
const HUNCH = 0.42;

/** Shown before the choice. Names the habit being watched and never the gate. */
export function watchingText(hint: Hint, last: Outcome | null): string {
  if (last === null) return 'nothing yet';
  switch (hint.watching) {
    case 'coin': return 'you and the coin';
    case 'favourite': return 'your favourite gate';
    case 'after':
      return last === 'escaped' ? 'what you do after an escape' : last === 'dodged' ? 'what you do after a dodge' : last === 'caught' ? 'what you do after a catch' : 'what you do after a miss';
    case 'order': return 'how you switch gates';
  }
}

/** What the scout did at the wall that is over, so everybody sees that it guesses. "I guessed right" would mean something else. */
export function guessedText(round: Round | undefined): string {
  if (!round || round.outcome === 'froze') return '';
  return round.outcome === 'escaped' ? `I guessed ${round.guess === 2 ? 'the right side' : GATE_NAMES[round.guess]}. Wrong!` : 'I guessed your gate!';
}

/** The scout's scribble after the choice: why it stood where it stood. */
export function reasonText(read: Read, wall: Wall, last: Gate | null, lastOutcome: Outcome | null): string {
  if (read.sureness < HUNCH) return 'just a hunch';
  const name = GATE_NAMES[read.guess];
  const after = lastOutcome === 'escaped' ? 'after an escape' : lastOutcome === 'dodged' ? 'after a dodge' : lastOutcome === 'caught' ? 'after a catch' : 'after a miss';
  switch (read.because) {
    case 'gate': return `you like ${name}`;
    case 'gateAfterOutcome': return `${after}, you go ${name}`;
    case 'gateAfterGate': return last === null ? `you like ${name}` : `${GATE_NAMES[last]}, then ${name}`;
    case 'gateAfterTwo': return 'seen this order before';
    case 'repeat': return read.guess === last ? 'you stay put' : 'you never stay put';
    case 'repeatAfterOutcome': return `${after}, you ${read.guess === last ? 'stay' : 'move'}`;
    case 'rotation': return 'you go round in order';
    case 'coin':
    case 'coinAfterOutcome':
    case 'coinAgain': return read.guess === wall.coin ? 'you want that coin' : 'you dodge the coin';
  }
}
