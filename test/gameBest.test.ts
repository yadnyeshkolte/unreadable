import { describe, expect, it } from 'vitest';
import { gameBest } from '../src/shared/gameBest.ts';

describe('game card best', () => {
  it('uses the best score played here today', () => {
    expect(gameBest({ name: 'KAI', points: 21_300 }, { name: 'MIA', points: 18_000 }, { name: 'YAD', points: 48_150 }))
      .toEqual({ kind: 'today', text: 'KAI 21,300' });
  });

  it('uses the higher world score played today', () => {
    expect(gameBest({ name: 'KAI', points: 18_000 }, { name: 'MIA', points: 21_300 }, { name: 'YAD', points: 48_150 }))
      .toEqual({ kind: 'today', text: 'MIA 21,300' });
  });

  it('shows the all-time record when nobody has played today', () => {
    expect(gameBest(null, null, { name: 'YAD', points: 48_150 }))
      .toEqual({ kind: 'record', text: 'YAD 48,150' });
  });

  it('keeps today’s score ahead of the all-time record label', () => {
    expect(gameBest(null, { name: 'KAI', points: 21_300 }, { name: 'YAD', points: 48_150 }))
      .toEqual({ kind: 'today', text: 'KAI 21,300' });
  });

  it('invites the first player when there are no scores', () => {
    expect(gameBest(null, null, null)).toEqual({ kind: 'first', text: 'Be the first' });
  });

  it('uses a local score when there is no world board', () => {
    expect(gameBest({ name: 'KAI', points: 21_300 }, undefined, undefined))
      .toEqual({ kind: 'today', text: 'KAI 21,300' });
  });

  it('shows a local score at once while the world board is waiting', () => {
    expect(gameBest({ name: 'KAI', points: 21_300 }, null, null, true))
      .toEqual({ kind: 'today', text: 'KAI 21,300' });
  });

  it('holds the record label while the world board is waiting', () => {
    expect(gameBest(null, null, null, true)).toEqual({ kind: 'waiting', text: '…' });
  });

  it('keeps a known record visible while the world board is waiting for a refresh', () => {
    expect(gameBest(null, null, { name: 'YAD', points: 48_150 }, true))
      .toEqual({ kind: 'record', text: 'YAD 48,150' });
  });

  it('cleans names before showing them', () => {
    expect(gameBest({ name: 'fuk', points: 21_300 }, null, null))
      .toEqual({ kind: 'today', text: 'YOU 21,300' });
  });

  it('shows the world player when today’s scores are tied', () => {
    expect(gameBest({ name: 'KAI', points: 21_300 }, { name: 'MIA', points: 21_300 }, null))
      .toEqual({ kind: 'today', text: 'MIA 21,300' });
  });
});
