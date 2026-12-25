import { describe, expect, it } from 'vitest';
import { BOTS, playBot, selfAware, type Bot } from '../src/engine/bots.ts';
import { GAME, chooseSeconds } from '../src/engine/config.ts';
import { allHabits, atLeast, clearHabits, summarise } from '../src/engine/habits.ts';
import { makeRng } from '../src/engine/rng.ts';
import { multiplier, Run } from '../src/engine/run.ts';
import type { Gate } from '../src/engine/types.ts';

const RUNS = 2000;
function many(bot: Bot) {
  let caught = 0, points = 0, flagged = 0;
  for (let i = 0; i < RUNS; i++) {
    const run = playBot(bot, i * 7919 + 1, makeRng(i * 104729 + 13));
    caught += run.rounds.filter((r) => r.outcome === 'caught').length;
    points += run.points;
    if (clearHabits(run.rounds).length) flagged++;
  }
  return { caught: caught / RUNS / GAME.rounds, points: points / RUNS, flagged: flagged / RUNS };
}
const random = many(BOTS['Random (no habits at all)']!);

describe('fairness', () => {
  it('refuses a choice before the scout has locked its guess', () => {
    expect(() => new Run(1).commit(0)).toThrow(/locked/);
  });

  it('guesses the same gate whatever the player then does', () => {
    for (let seed = 0; seed < 200; seed++) {
      const guesses = ([0, 1, 2] as Gate[]).map((choice) => {
        const run = new Run(seed);
        for (let i = 0; i < 10; i++) { run.open(); run.commit((i % 3) as Gate); }
        run.open();
        return run.commit(choice).round.guess;
      });
      expect(new Set(guesses).size).toBe(1);
    }
  });

  it('never tells the player or the crowd which gate is guarded', () => {
    expect(Object.keys(new Run(3).open()).sort()).toEqual(['sureness', 'watching']);
  });

  it('keeps its guess when a wall is opened twice', () => {
    const a = new Run(5), b = new Run(5);
    a.open(); b.open(); b.open(); b.open();
    expect(a.commit(1).round).toEqual(b.commit(1).round);
  });

  it('catches a random player at the rate of blind luck', () => {
    expect(random.caught).toBeGreaterThan(0.325);
    expect(random.caught).toBeLessThan(0.342);
  });
});

describe('reading people', () => {
  it.each(Object.keys(BOTS).filter((n) => !/Random|Knows/.test(n)))('reads "%s" far better than luck', (name) => {
    const r = many(BOTS[name]!);
    expect(r.caught).toBeGreaterThan(0.45);
    expect(r.flagged).toBeGreaterThan(0.95);
  });

  it('rewards knowing your own habits over mashing keys', () => {
    expect(many(selfAware(0)).points).toBeGreaterThan(random.points * 1.35);
    expect(many(selfAware(0.5)).points).toBeGreaterThan(random.points * 1.1);
  });
});

describe('the report', () => {
  it('finds no clear habit for about 95 in 100 random players', () => {
    expect(random.flagged).toBeLessThan(0.055);
  });

  it('has the right expected rate for every habit', () => {
    const sums = new Map<string, { hits: number; expected: number; chances: number }>();
    for (let i = 0; i < RUNS; i++) {
      for (const h of allHabits(playBot(BOTS['Random (no habits at all)']!, i + 7, makeRng(i * 31 + 5)).rounds)) {
        const s = sums.get(h.id) ?? { hits: 0, expected: 0, chances: 0 };
        s.hits += h.hits; s.expected += h.expected * h.chances; s.chances += h.chances;
        sums.set(h.id, s);
      }
    }
    for (const [id, s] of sums) expect(Math.abs(s.hits - s.expected) / s.chances, id).toBeLessThan(0.02);
  });

  it('computes binomial tails', () => {
    expect(atLeast(0, 10, 1 / 3)).toBe(1);
    expect(atLeast(10, 10, 0.5)).toBeCloseTo(1 / 1024, 10);
    expect(atLeast(7, 9, 1 / 3)).toBeCloseTo(0.00828, 4);
  });

  it('copes with a player who never presses anything', () => {
    const run = new Run(9);
    while (!run.done) { run.open(); run.commit(null); }
    expect(summarise(run.rounds)).toMatchObject({ choices: 0, caught: 0, frozen: GAME.rounds, habits: [] });
    expect(run.points).toBe(0);
  });
});

describe('scoring and pace', () => {
  it('raises the multiplier every three escapes, up to five', () => {
    expect([0, 2, 3, 6, 12, 40].map(multiplier)).toEqual([1, 1, 2, 3, 5, 5]);
  });

  it('spots a player who walked away', () => {
    const run = new Run(2);
    for (let i = 0; i < GAME.abandonAfter; i++) { expect(run.abandoned).toBe(false); run.open(); run.commit(null); }
    expect(run.abandoned).toBe(true);
  });

  it('keeps a full run under three minutes even when every choice takes all the time', () => {
    const choosing = Array.from({ length: GAME.rounds }, (_, i) => chooseSeconds(i)).reduce((a, b) => a + b);
    expect(choosing + GAME.rounds * 0.95).toBeLessThan(150);
  });
});
