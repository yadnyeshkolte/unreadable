import { describe, expect, it } from 'vitest';
import { GAME } from '../src/engine/config.ts';
import { replay, encodeCard } from '../src/shared/codec.ts';
import { challengeProgress, challengeResult, challengeTitle, readChallenge } from '../src/shared/challenge.ts';

const card = encodeCard({
  level: 'castle',
  name: 'KAI',
  day: '2026-12-25',
  rounds: replay(Array.from({ length: GAME.rounds }, () => ({ choice: null, guess: 0, coin: 0, big: false }))),
});
const decoded = readChallenge(`#${card}`)!;
const target = { ...decoded, points: 8_300 };

describe('challenge links', () => {
  it('accepts a valid fragment and derives points from its rounds', () => {
    expect(decoded).toEqual({ level: 'castle', name: 'KAI', points: 0, card });
    expect(challengeTitle(target)).toBe("Can you beat KAI's 8,300 points?");
  });

  it('rejects a damaged fragment', () => {
    expect(readChallenge('#not-a-run')).toBeNull();
    expect(readChallenge(`#${card}x`)).toBeNull();
  });
});

describe('challenge progress and result', () => {
  it('shows the remaining gap while behind', () => {
    expect(challengeProgress(target, 7_050)).toEqual({ passed: false, gap: 1_250, text: 'KAI is 1,250 ahead' });
  });

  it('says level when the current score matches the target', () => {
    expect(challengeProgress(target, 8_300)).toEqual({ passed: false, gap: 0, text: 'Level with KAI' });
  });

  it('marks the target as passed only when the score is greater', () => {
    expect(challengeProgress(target, 8_301)).toEqual({ passed: true, gap: 0, text: 'You beat KAI' });
  });

  it('calls an equal final score a tie', () => {
    expect(challengeResult(target, 8_300)).toEqual({ result: 'tie', gap: 0, text: 'A tie with KAI!' });
  });

  it('reports a win and the points ahead', () => {
    expect(challengeResult(target, 9_550)).toEqual({ result: 'win', gap: 1_250, text: 'You beat KAI by 1,250!' });
  });

  it('reports a loss and the points behind', () => {
    expect(challengeResult(target, 7_050)).toEqual({ result: 'loss', gap: 1_250, text: 'KAI wins by 1,250' });
  });
});