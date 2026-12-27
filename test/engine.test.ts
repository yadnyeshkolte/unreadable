import { describe, expect, it } from 'vitest';
import { BOTS, playBot, playTimed, selfAware, type Bot } from '../src/engine/bots.ts';
import { GAME, HAND, SIMULATION, chooseSeconds, dodgeSeconds } from '../src/engine/config.ts';
import { allHabits, atLeast, clearHabits, summarise } from '../src/engine/habits.ts';
import { makeRng } from '../src/engine/rng.ts';
import { multiplier, Run } from '../src/engine/run.ts';
import type { Gate } from '../src/engine/types.ts';

const RUNS = 2000;
function many(bot: Bot, walls = 50) {
  let read = 0, choices = 0, points = 0, flagged = 0;
  for (let i = 0; i < RUNS; i++) {
    const run = playBot(bot, i * 7919 + 1, makeRng(i * 104729 + 13), walls);
    const summary = summarise(run.rounds);
    read += summary.read;
    choices += summary.choices;
    points += run.points;
    if (clearHabits(run.rounds).length) flagged++;
  }
  return { read: read / choices, points: points / RUNS, flagged: flagged / RUNS };
}
function timed(bot: Bot, hands: typeof SIMULATION.slow | typeof SIMULATION.usual | typeof SIMULATION.masher) {
  let points = 0;
  for (let i = 0; i < 800; i++) points += playTimed(bot, hands, i * 7919 + 1, makeRng(i * 104729 + 13)).points;
  return points / 800;
}
const randomBot = BOTS['Random (no habits at all)']!;
const random = many(randomBot);

describe('fairness', () => {
  it('refuses a choice before the scout has locked its guess', () => {
    expect(() => new Run(1).pick(0)).toThrow(/locked/);
    expect(() => new Run(1).settle(null)).toThrow(/picked/);
  });

  it('fixes the guess before each choice across 200 seeds and all gates', () => {
    for (let seed = 0; seed < 200; seed++) {
      const guesses = ([0, 1, 2] as Gate[]).map((choice) => {
        const run = new Run(seed);
        const hint = run.open();
        expect(Object.keys(hint).sort()).toEqual(['sureness', 'watching']);
        const picked = run.pick(choice);
        run.settle(null);
        return picked.read.guess;
      });
      expect(new Set(guesses).size).toBe(1);
    }
  });

  it('keeps the guess and open gate fixed after 12 mixed walls across 200 seeds and all gates', () => {
    for (let seed = 0; seed < 200; seed++) {
      const history: { choice: Gate; dodge: boolean }[] = [];
      for (let wall = 0; wall < 12; wall++) {
        const probe = new Run(seed);
        for (const previous of history) {
          probe.open();
          const pick = probe.pick(previous.choice);
          probe.settle(previous.dodge ? pick.ms : null);
        }
        probe.open();
        const guess = probe.pick(0).read.guess;
        const dodge = wall % 3 === 2;
        const choice = wall % 3 === 0 ? ((guess + 1) % 3) as Gate : guess;
        history.push({ choice, dodge });
      }

      const outcomes = new Set<string>();
      const answers = ([0, 1, 2] as Gate[]).map((choice) => {
        const run = new Run(seed);
        for (const previous of history) {
          run.open();
          const pick = run.pick(previous.choice);
          outcomes.add(run.settle(previous.dodge ? pick.ms : null).round.outcome);
        }
        run.open();
        const pick = run.pick(choice);
        return { guess: pick.read.guess, open: pick.open };
      });
      expect(outcomes).toEqual(new Set(['escaped', 'caught', 'dodged']));
      expect(new Set(answers.map((answer) => answer.guess)).size).toBe(1);
      expect(new Set(answers.map((answer) => answer.open)).size).toBe(1);
    }
  });

  it('chooses an open gate independently of the choice and never the guessed gate', () => {
    let first = 0;
    const samples = 10_000;
    for (let seed = 1; seed <= samples; seed++) {
      const answers = ([0, 1, 2] as Gate[]).map((choice) => {
        const run = new Run(seed);
        run.open();
        const result = run.pick(choice);
        expect(result.open).not.toBe(result.read.guess);
        return result;
      });
      expect(new Set(answers.map((answer) => answer.open)).size).toBe(1);
      expect(new Set(answers.map((answer) => answer.read.guess)).size).toBe(1);
      if (answers[0]!.open === ((answers[0]!.read.guess + 1) % 3)) first++;
    }
    expect(first / samples).toBeGreaterThanOrEqual(0.47);
    expect(first / samples).toBeLessThanOrEqual(0.53);
  });

  it('keeps the pick response fixed if pick is called again', () => {
    const run = new Run(17);
    run.open();
    const first = run.pick(0);
    expect(run.pick(2)).toBe(first);
  });

  it('never tells the player or the crowd which gate is guarded before pick', () => {
    expect(Object.keys(new Run(3).open()).sort()).toEqual(['sureness', 'watching']);
  });

  it('keeps its guess when a wall is opened twice', () => {
    const a = new Run(5), b = new Run(5);
    a.open(); b.open(); b.open(); b.open();
    a.pick(1); b.pick(1);
    expect(a.settle(null).round).toEqual(b.settle(null).round);
  });

  it('reads random choices at the rate of blind luck', () => {
    expect(random.read).toBeGreaterThanOrEqual(0.325);
    expect(random.read).toBeLessThanOrEqual(0.342);
  });

  it('settles only reactions from 0.2 seconds through the exact allowed limit as dodges', () => {
    const forHand = (seed: number) => {
      const probe = new Run(seed);
      probe.open();
      const guess = probe.pick(0).read.guess;
      const run = new Run(seed);
      run.open();
      const pick = run.pick(guess);
      expect(pick.hand).toBe(true);
      return { run, pick };
    };
    let early = forHand(9);
    expect(early.run.settle(190).round.outcome).toBe('caught');
    let exact = forHand(9);
    expect(exact.run.settle(HAND.tooSoonSeconds * 1000).round.outcome).toBe('dodged');
    let limit = forHand(9);
    expect(limit.run.settle(limit.pick.ms).round.outcome).toBe('dodged');
    let late = forHand(9);
    expect(late.run.settle(late.pick.ms! + 1).round.outcome).toBe('caught');
  });

  it('keeps the first two hands at least 1.25 seconds and then applies the shortening formula', () => {
    expect(dodgeSeconds(1, 45, 0)).toBeGreaterThanOrEqual(1.25);
    expect(dodgeSeconds(1, 45, 1)).toBeGreaterThanOrEqual(1.25);
    expect(dodgeSeconds(1, 45, 2)).toBeLessThan(1.25);
  });
});

describe('reading people', () => {
  it.each(Object.keys(BOTS).filter((n) => !/Random|Knows/.test(n)))('reads "%s" far better than luck', (name) => {
    const r = many(BOTS[name]!);
    expect(r.read).toBeGreaterThan(0.45);
    expect(r.flagged).toBeGreaterThan(0.95);
  });

  it('rewards knowing your own habits over mashing keys', () => {
    expect(many(selfAware(0)).points).toBeGreaterThan(random.points * 1.35);
    expect(many(selfAware(0.5)).points).toBeGreaterThan(random.points * 1.1);
  });
});

describe('the report', () => {
  it.each([30, 50, 80, 110])('finds no clear habit for at least 94.5% of random %i-wall runs', (walls) => {
    expect(many(randomBot, walls).flagged).toBeLessThan(0.055);
  });

  it('has the right expected rate for every habit', () => {
    const sums = new Map<string, { hits: number; expected: number; chances: number }>();
    for (let i = 0; i < RUNS; i++) {
      for (const h of allHabits(playBot(randomBot, i + 7, makeRng(i * 31 + 5)).rounds)) {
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
    while (!run.done) { run.open(); run.pick(null); run.settle(null); }
    expect(summarise(run.rounds)).toMatchObject({ choices: 0, read: 0, caught: 0, dodged: 0, frozen: GAME.rounds, habits: [] });
    expect(run.points).toBe(0);
  });
});

describe('scoring and pace', () => {
  it('raises the multiplier every three escapes, up to five', () => {
    expect([0, 2, 3, 6, 12, 40].map(multiplier)).toEqual([1, 1, 2, 3, 5, 5]);
  });

  it('spots a player who walked away', () => {
    const run = new Run(2);
    for (let i = 0; i < GAME.abandonAfter; i++) { expect(run.abandoned).toBe(false); run.open(); run.pick(null); run.settle(null); }
    expect(run.abandoned).toBe(true);
  });

  it('uses the 60-second run and the new choice-time schedule', () => {
    expect(GAME.seconds).toBe(60);
    expect(GAME.rounds).toBe(110);
    expect([0, 1, 2].map((wall) => chooseSeconds(wall))).toEqual([2.8, 2.8, 2.8]);
    expect(chooseSeconds(3)).toBe(1.8);
    expect(chooseSeconds(42)).toBe(1);
    expect(chooseSeconds(100)).toBe(1);
  });

  it('awards dodge and escape points with their streak and double-up rules', () => {
    const seed = 91;
    const run = new Run(seed);
    const history: { choice: Gate | null; dodge: boolean }[] = [];
    const nextGuess = () => {
      const probe = new Run(seed);
      for (const previous of history) {
        probe.open();
        const pick = probe.pick(previous.choice);
        probe.settle(previous.dodge ? pick.ms : null);
      }
      probe.open();
      return probe.pick(0).read.guess;
    };
    const play = (choice: Gate | null, dodge = false) => {
      run.open();
      const pick = run.pick(choice);
      const reveal = run.settle(dodge ? pick.ms : null);
      history.push({ choice, dodge: reveal.round.outcome === 'dodged' });
      return { pick, reveal };
    };

    let result = play(nextGuess(), true);
    expect(result.reveal.round.outcome).toBe('dodged');
    expect(result.reveal.round.prize).toBe(result.pick.prize);
    expect(result.reveal.round.dodgeMs).toBe(result.pick.ms);
    expect(result.reveal.round.points).toBe(result.pick.prize);
    expect(run.streak).toBe(1);

    let gate = ((nextGuess() + 1) % 3) as Gate;
    let wall = run.wall;
    let base = GAME.escape + (gate === wall.coin ? wall.big ? GAME.bigCoin : GAME.coin : 0);
    result = play(gate);
    expect(result.reveal.round.points).toBe(base);
    expect(result.reveal.round.doubled).toBe(false);
    expect(run.streak).toBe(2);

    run.doubleUp();
    gate = ((nextGuess() + 1) % 3) as Gate;
    wall = run.wall;
    base = GAME.escape + (gate === wall.coin ? wall.big ? GAME.bigCoin : GAME.coin : 0);
    result = play(gate);
    expect(result.reveal.round.points).toBe(base * multiplier(run.streak - 1) * 2);
    expect(result.reveal.round.doubled).toBe(true);
    expect(run.streak).toBe(3);

    result = play(nextGuess(), true);
    expect(result.reveal.round.outcome).toBe('dodged');
    expect(result.reveal.round.points).toBe(result.pick.prize * multiplier(3) * 2);
    expect(run.streak).toBe(4);

    result = play(nextGuess());
    expect(result.reveal.round.outcome).toBe('caught');
    expect(run.streak).toBe(0);
    result = play(null);
    expect(result.reveal.round.outcome).toBe('froze');
    expect(run.streak).toBe(0);
  });

  it('always scores a player who knows their own habits higher than random choices without dodges', () => {
    expect(many(selfAware(0)).points).toBeGreaterThan(random.points);
  });

  it('makes reacting beat hammering, including when a masher hits one key', () => {
    const masher = timed(randomBot, SIMULATION.masher);
    expect(timed(randomBot, SIMULATION.usual)).toBeGreaterThanOrEqual(masher * 4);
    expect(timed(BOTS['Chases the coin 7 in 10']!, SIMULATION.slow)).toBeGreaterThanOrEqual(masher * 1.4);
    expect(timed(() => 0, SIMULATION.masher)).toBeLessThan(masher);
  });
});
