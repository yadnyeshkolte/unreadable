import { describe, expect, it } from 'vitest';
import { playBot } from '../src/engine/bots.ts';
import { allHabits, atLeast, clearHabits, summarise } from '../src/engine/habits.ts';
import { makeRng } from '../src/engine/rng.ts';
import type { Gate } from '../src/engine/types.ts';
import type { Bot } from '../src/engine/bots.ts';
import type { Shelf } from '../src/shared/board.ts';
import { readChallenge } from '../src/shared/challenge.ts';
import { decodeCards, encodeCard, replay } from '../src/shared/codec.ts';
import { KEEP_RUNS, Player } from '../src/shared/player.ts';

function shelf(full = false): Shelf & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map, getItem: (k) => map.get(k) ?? null, removeItem: (k) => void map.delete(k),
    setItem: (k, v) => { if (full) throw new Error('QuotaExceeded'); map.set(k, v); },
    key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; },
  };
}
const run = (choices: number[]) => replay(choices.map((c) => ({ choice: c as Gate, guess: ((c + 1) % 3) as Gate, coin: ((c + 2) % 3) as Gate, big: false })));
const card = (n: number, name = 'KAI') => encodeCard({ level: 'castle', name, day: '2026-12-27', rounds: run(Array.from({ length: n }, (_, i) => i % 3)) });

describe('the player', () => {
  it('stays after the page is closed, with every run and record', () => {
    const at = shelf(), kai = new Player(at, '', false);
    kai.sign('KAI');
    kai.keep(card(3)); kai.keep(card(4));
    kai.crown('storm', { key: 'k', points: 900, asked: false });
    const again = new Player(at, '', false);
    expect(again.name).toBe('KAI');
    expect(again.runs).toEqual([card(4), card(3)]);
    expect(again.crowns).toEqual({ storm: { key: 'k', points: 900, asked: false } });
  });

  it('gives the runs back to the same letters, and never to others', () => {
    const p = new Player(shelf(), '', false);
    p.sign('KAI'); p.keep(card(3));
    p.leave();
    expect([p.name, p.runs, p.crowns]).toEqual([null, [], {}]);
    p.sign('MIA');
    expect(p.runs).toEqual([]);
    p.sign('KAI');
    expect(p.runs).toEqual([card(3)]);
  });

  it('leaves nothing behind at a booth', () => {
    const at = shelf(), p = new Player(at, '', true);
    p.sign('KAI'); p.keep(card(3)); p.crown('castle', { key: 'k', points: 1, asked: true }); p.reach('castle', 9);
    p.leave();
    expect(at.map.size).toBe(0);
  });

  it('compares a score with the same player only, and keeps what was reached before signing', () => {
    const p = new Player(shelf(), '', false);
    p.reach('castle', 500); p.reach('castle', 300);
    expect([p.best('castle'), p.best('storm')]).toEqual([500, 0]);
    p.sign('KAI');
    expect(p.best('castle')).toBe(500);
    p.leave();
    expect(p.best('castle')).toBe(0);
    p.reach('castle', 100);
    p.sign('MIA');
    expect(p.best('castle')).toBe(100);
    p.sign('KAI');
    expect(p.best('castle')).toBe(500);
  });

  it('works without storage, ignores damage and keeps a sensible number of runs', () => {
    const p = new Player(shelf(true), '', false);
    p.sign('KAI');
    for (let i = 1; i <= KEEP_RUNS + 5; i++) p.keep(card(i));
    expect(p.runs).toHaveLength(KEEP_RUNS);
    expect(p.runs[0]).toBe(card(KEEP_RUNS + 5));
    p.leave();
    expect(p.name).toBeNull();
    const at = shelf();
    at.setItem('unreadable.player.name', 'KAI');
    at.setItem('unreadable.player.runs.KAI', `["nonsense", 4, "${card(3)}"]`);
    at.setItem('unreadable.player.crowns.KAI', '{oops');
    const q = new Player(at, '', false);
    expect([q.runs, q.crowns]).toEqual([[card(3)], {}]);
  });
});

it('never drops the best run of a game, however old it is', () => {
  const p = new Player(shelf(), '', false);
  p.sign('KAI');
  p.keep(card(20)); p.keep(card(5));
  for (let i = 0; i < KEEP_RUNS + 3; i++) p.keep(card(2));
  expect(p.runs).toHaveLength(KEEP_RUNS + 1);
  expect(p.runs.at(-1)).toBe(card(20));
});

it('works out luck for one run and for hundreds of walls', () => {
  expect(atLeast(1, 2, 0.5)).toBeCloseTo(0.75, 10);
  expect(atLeast(20, 40, 1 / 3)).toBeCloseTo(0.0214, 3);
  expect(atLeast(280, 840, 1 / 3)).toBeCloseTo(0.51, 1);
  expect(atLeast(840, 840, 1 / 3)).toBeLessThan(1e-9);
});

const randomBot: Bot = (v) => Math.floor(v.rng() * 3) as Gate;

describe('one report for many runs', () => {
  it('adds the runs up, and does not count the step from one run to the next', () => {
    const a = run([0, 0, 0]), b = run([1, 1, 1]);
    const changed = (...runs: Parameters<typeof allHabits>) => allHabits(...runs).find((h) => h.id === 'never-repeat')!;
    expect(changed(a, b)).toMatchObject({ hits: 0, chances: 4 });
    expect(changed([...a, ...b])).toMatchObject({ hits: 1, chances: 5 });
    expect(summarise(a, b).choices).toBe(6);
  });

  it('does not invent habits in five random runs together', () => {
    let told = 0;
    for (let i = 0; i < 600; i++) {
      const runs = Array.from({ length: 5 }, (_, k) => playBot(randomBot, i * 5 + k, makeRng(i * 5 + k + 1)).rounds);
      if (clearHabits(...runs).length) told++;
    }
    expect(told / 600).toBeLessThan(0.05);
  });

  it('travels in one link, and a friend plays against the newest run', () => {
    const link = [card(4), card(3)].join('.');
    expect(decodeCards(link).map((c) => c.rounds.length)).toEqual([4, 3]);
    expect(decodeCards(`${card(4)}.broken`)).toHaveLength(1);
    expect(decodeCards(`${card(4)}.${card(3, 'MIA')}`)).toHaveLength(1);
    expect(readChallenge(`#${link}`)?.card).toBe(card(4));
  });
});
