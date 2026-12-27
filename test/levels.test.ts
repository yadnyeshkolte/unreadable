import { describe, expect, it } from 'vitest';
import { BOTS, playBot, playTimed, selfAware } from '../src/engine/bots.ts';
import { chooseSeconds, dodgeSeconds, HAND, LEVELS, SIMULATION } from '../src/engine/config.ts';
import { makeRng } from '../src/engine/rng.ts';
import { Run } from '../src/engine/run.ts';
import { LEVEL_IDS, type Gate, type Level } from '../src/engine/types.ts';
import { Play, type PlayEvents } from '../src/game/play.ts';
import type { Stage } from '../src/game/stage.ts';
import { Board, shelfOf, type Shelf } from '../src/shared/board.ts';
import { readChallenge } from '../src/shared/challenge.ts';
import { decodeCard, encodeCard, replay } from '../src/shared/codec.ts';

const random = BOTS['Random (no habits at all)']!;
const runs = (level: Level, hands: Parameters<typeof playTimed>[1], bot = random, n = 400) =>
  Array.from({ length: n }, (_, i) => playTimed(bot, hands, i * 7919 + 1, makeRng(i * 104729 + 13), level));
const mean = (list: Run[]) => list.reduce((sum, r) => sum + r.points, 0) / list.length;

describe.each(LEVEL_IDS)('the rules hold in %s', (level) => {
  it('reads random choices no better than luck', () => {
    let read = 0, choices = 0;
    // Walls are played without hands here, so a game that ends on a catch gets many short runs instead.
    for (let i = 0; i < 3000 && choices < 30_000; i++) for (const r of playBot(random, i * 7919 + 1, makeRng(i * 31 + 5), 50, level).rounds) { choices++; if (r.choice === r.guess) read++; }
    const slack = 3.5 * Math.sqrt(2 / 9 / choices);
    expect(Math.abs(read / choices - 1 / 3)).toBeLessThan(slack);
  });

  it('pays reacting far better than hammering keys', () => {
    expect(mean(runs(level, SIMULATION.usual))).toBeGreaterThan(mean(runs(level, SIMULATION.masher)) * 4);
  });

  it('pays knowing your own habits', () => {
    expect(mean(runs(level, SIMULATION.usual, selfAware(0)))).toBeGreaterThan(mean(runs(level, SIMULATION.usual, BOTS['Goes left after a catch']!)));
  });

  it('always leaves an ordinary reaction enough time', () => {
    for (let wall = 1; wall <= 110; wall++) expect(dodgeSeconds(1, wall, 9, level)).toBeGreaterThan(HAND.tooSoonSeconds + 0.1);
    expect(chooseSeconds(109, level)).toBeGreaterThan(0.8);
  });
});

it('gets harder from one game to the next', () => {
  for (const hands of [SIMULATION.slow, SIMULATION.usual]) {
    const [easy, middle, hard] = LEVEL_IDS.map((level) => mean(runs(level, hands)));
    expect(easy).toBeGreaterThan(middle!);
    expect(middle).toBeGreaterThan(hard!);
  }
});

describe('one catch ends the storm', () => {
  const FRAME = 1 / 60;
  const stage = () => {
    const calls: string[] = [];
    return { calls, stage: new Proxy({ distance: 0, lane: 0, leap: 0, lift: 0, flip: 0, roll: 0, calm: false } as Record<string, unknown>, {
      get: (at, key: string) => (key in at ? at[key] : () => { calls.push(key); }),
    }) as unknown as Stage };
  };
  const events = (log: string[]): PlayEvents => ({ open() {}, hand() {}, settle() {}, impact() {}, done() { log.push('done'); }, abandoned() { log.push('abandoned'); } });

  it('stops at the first grab, with the runner still in the hand, and never opens another wall', () => {
    const log: string[] = [], s = stage(), play = new Play(4, s.stage, events(log), 'storm');
    for (let i = 0; i < 6000 && !log.length; i++) {
      if (play.choosing) play.choose((play.run.index % 2) as Gate);
      play.update(FRAME);
    }
    expect(log).toEqual(['done']);
    expect(play.run.lost).toBe(true);
    expect(s.calls.at(-1)).toBe('keep');
    const walls = play.run.rounds.length, clock = play.secondsLeft;
    for (let i = 0; i < 300; i++) play.update(FRAME);
    expect(play.run.rounds).toHaveLength(walls);
    expect(play.secondsLeft).toBe(clock);
    expect(log).toEqual(['done']);
    expect(s.calls.slice(s.calls.lastIndexOf('keep'))).not.toContain('release');
  });

  it('sends a booth back to the title when nobody ever chose', () => {
    const log: string[] = [], play = new Play(4, stage().stage, events(log), 'storm');
    for (let i = 0; i < 600; i++) play.update(FRAME);
    expect(log).toEqual(['abandoned']);
  });
});

describe('scores stay apart', () => {
  const rounds = (level: Level) => replay([{ choice: 0, guess: 1, coin: 0, big: false }, { choice: 1, guess: 1, coin: 0, big: false, prize: 0 }].slice(0, level === 'storm' ? 2 : 1) as Parameters<typeof replay>[0]);

  it('keeps the game in the link, and a challenge opens the same game', () => {
    for (const level of LEVEL_IDS) {
      const text = encodeCard({ level, name: 'KAI', day: '2027-01-05', rounds: rounds(level) });
      expect(decodeCard(text)!.level).toBe(level);
      expect(readChallenge(`#${text}`)!.level).toBe(level);
    }
  });

  it('still opens links made before there were three games', () => {
    expect(decodeCard('2KAI20270105AA')!.level).toBe('castle');
  });

  it('refuses a storm that goes on after a catch', () => {
    const more = replay([{ choice: 1, guess: 1, coin: 0, big: false }, { choice: 0, guess: 1, coin: 0, big: false }]);
    expect(decodeCard(encodeCard({ level: 'storm', name: 'KAI', day: '2027-01-05', rounds: more }))).toBeNull();
    expect(decodeCard(encodeCard({ level: 'castle', name: 'KAI', day: '2027-01-05', rounds: more }))).not.toBeNull();
  });

  it('gives every game a board of its own, and clearing one leaves the others', () => {
    const map = new Map<string, string>();
    const shelf: Shelf = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; } };
    const at = new Date(2027, 0, 5, 12).getTime(), day = '2027-01-05';
    const boards = LEVEL_IDS.map((level) => new Board(shelf, shelfOf('', level)));
    // More days than a board keeps, so its tidying gets the chance to reach into the others.
    for (let d = 0; d < 20; d++) boards.forEach((b, i) => b.add({ id: `${i}-${d}`, name: 'KAI', points: 100 * (i + 1), caught: 0, choices: 1, bestStreak: 1, at: at + d * 86_400_000 }));
    for (const [i, b] of boards.entries()) expect(b.day('2027-01-24').map((e) => e.points)).toEqual([100 * (i + 1)]);
    expect(map.size).toBe(14 * 3);
    boards[0]!.clear('2027-01-24');
    expect(boards[0]!.day('2027-01-24')).toEqual([]);
    expect(boards[1]!.day('2027-01-24')).toHaveLength(1);
    expect(boards[0]!.day(day)).toEqual([]);
  });
});

it('leaves the castle exactly as it was', () => {
  expect(LEVELS.castle).toEqual({ choose: [2.8, 1.8, 1], dodge: 1, protectedSeconds: 1.25, penaltySeconds: 3, oneCatch: false });
});

it.each(LEVEL_IDS)('rewards knowing your own habits in the %s, even for a player who never dodges', (level) => {
  const mean = (bot: Parameters<typeof playBot>[0]) => Array.from({ length: 1000 }, (_, i) => playBot(bot, i * 7919 + 1, makeRng(i * 104729 + 13), 50, level).points).reduce((a, b) => a + b) / 1000;
  expect(mean(selfAware(0))).toBeGreaterThan(mean(random) * 1.35);
});
