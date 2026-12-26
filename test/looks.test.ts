import { expect, test } from 'vitest';
import { Run } from '../src/engine/run.ts';
import type { Gate } from '../src/engine/types.ts';
import { lookFor, scoutFace } from '../src/shared/looks.ts';

test('the scout\'s eyes give away the habit it is watching and never the gate', () => {
  const guesses = new Map<string, Set<Gate>>();
  for (let seed = 1; seed <= 200; seed++) {
    const run = new Run(seed);
    for (let i = 0; !run.done; i++) {
      const last = run.rounds.at(-1)?.outcome ?? null;
      const hint = run.open();
      expect(Object.keys(hint).sort()).toEqual(['sureness', 'watching']);
      const look = lookFor(hint, last);
      run.pick(((seed * 7 + i * i + (i >> 1)) % 3) as Gate);
      const { round } = run.settle(null);
      (guesses.get(look) ?? guesses.set(look, new Set()).get(look)!).add(round.guess);
    }
  }
  // Whatever the lenses show, any of the three gates may be the guarded one.
  for (const [look, gates] of guesses) expect(gates.size, look).toBe(3);
  expect(guesses.size).toBeGreaterThan(3);
});

test('every look can be drawn', () => {
  for (const look of ['eye', 'coin', 'heart', 'cross', 'tick', 'swap', 'happy', 'dizzy'] as const) {
    expect(scoutFace(look)).toMatch(/^<svg.*<\/svg>$/s);
    expect(scoutFace(look)).not.toContain('NaN');
  }
});
