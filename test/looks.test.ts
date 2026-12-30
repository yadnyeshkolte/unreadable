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

test('an unsure giant keeps its habit to itself until it is sure', () => {
  const unsure = lookFor({ sureness: 0.35, watching: 'favourite' }, null);
  const justSure = lookFor({ sureness: 0.36, watching: 'favourite' }, null);

  expect(unsure).toBe('eye');
  expect(justSure).toBe('heart');
  expect(scoutFace(unsure)).not.toBe(scoutFace(justSure));
});

test('the after habit remembers how the last wall went', () => {
  const hint = { sureness: 0.8, watching: 'after' } as const;
  const results = [
    ['escaped', 'tick'],
    ['caught', 'cross'],
    ['dodged', 'cross'],
  ] as const;

  for (const [last, look] of results) expect(lookFor(hint, last)).toBe(look);
  expect(scoutFace('tick')).not.toBe(scoutFace('cross'));
});

test('a giant that caught somebody does not look like one that was fooled', () => {
  for (const level of ['castle', 'heist', 'storm'] as const) {
    expect(scoutFace('happy', level)).not.toBe(scoutFace('dizzy', level));
  }
});

test('each game draws its own giant', () => {
  const faces = (['castle', 'heist', 'storm'] as const).map((level) => scoutFace('eye', level));
  expect(new Set(faces).size).toBe(3);
});

test('every game draws every face without broken numbers', () => {
  for (const level of ['castle', 'heist', 'storm'] as const) {
    for (const look of ['eye', 'coin', 'heart', 'cross', 'tick', 'swap', 'happy', 'dizzy'] as const) {
      const face = scoutFace(look, level);
      expect(face, `${level} ${look}`).toMatch(/^<svg.*<\/svg>$/s);
      expect(face, `${level} ${look}`).not.toMatch(/NaN|undefined/);
    }
  }
});
