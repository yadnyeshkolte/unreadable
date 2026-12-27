import type { Level } from '../engine/types.ts';
import { decodeCard } from './codec.ts';

export interface ChallengeTarget {
  level: Level;
  name: string;
  points: number;
  card: string;
}

export interface ChallengeProgress {
  passed: boolean;
  gap: number;
  text: string;
}

export interface ChallengeResult {
  result: 'win' | 'tie' | 'loss';
  gap: number;
  text: string;
}

const fmt = (points: number) => points.toLocaleString('en');

/** Read a challenge from a URL fragment and reconstruct its score from the run. */
export function readChallenge(fragment: string): ChallengeTarget | null {
  // A report can hold several runs. The newest is the one to beat.
  const cardText = (fragment.startsWith('#') ? fragment.slice(1) : fragment).split('.')[0]!;
  const card = decodeCard(cardText);
  return card
    ? { level: card.level, name: card.name, points: card.rounds.reduce((sum, round) => sum + round.points, 0), card: cardText }
    : null;
}

export function challengeTitle(target: ChallengeTarget): string {
  return `Can you beat ${target.name}'s ${fmt(target.points)} points?`;
}

export function challengeProgress(target: ChallengeTarget, points: number): ChallengeProgress {
  if (points > target.points) return { passed: true, gap: 0, text: `You beat ${target.name}` };
  const gap = target.points - points;
  if (gap === 0) return { passed: false, gap, text: `Level with ${target.name}` };
  return { passed: false, gap, text: `${target.name} is ${fmt(gap)} ahead` };
}

export function challengeResult(target: ChallengeTarget, points: number): ChallengeResult {
  if (points > target.points) {
    const gap = points - target.points;
    return { result: 'win', gap, text: `You beat ${target.name} by ${fmt(gap)}!` };
  }
  if (points === target.points) {
    return { result: 'tie', gap: 0, text: `A tie with ${target.name}!` };
  }
  const gap = target.points - points;
  return { result: 'loss', gap, text: `${target.name} wins by ${fmt(gap)}` };
}
