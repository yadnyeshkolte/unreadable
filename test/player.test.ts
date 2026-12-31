import { afterEach, describe, expect, it, vi } from 'vitest';
import { playBot } from '../src/engine/bots.ts';
import { allHabits, atLeast, clearHabits, summarise } from '../src/engine/habits.ts';
import { makeRng } from '../src/engine/rng.ts';
import type { Gate } from '../src/engine/types.ts';
import type { Bot } from '../src/engine/bots.ts';
import type { Shelf } from '../src/shared/board.ts';
import { readChallenge } from '../src/shared/challenge.ts';
import { decodeCards, encodeCard, replay } from '../src/shared/codec.ts';
import { KEEP_RUNS, openPlayer, Player } from '../src/shared/player.ts';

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

afterEach(() => { vi.unstubAllGlobals(); });

describe('the player', () => {
  it('does not save a run before a visitor has chosen a name', () => {
    const at = shelf(), visitor = new Player(at, '', false);

    visitor.keep(card(3));

    expect(visitor.runs).toEqual([]);
    expect(at.map.size).toBe(0);
    visitor.sign('KAI');
    expect(visitor.runs).toEqual([]);
  });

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

  it('does not remember a timer signature as a hand signature, even on a new page', () => {
    const at = shelf(), timer = new Player(at, '', true);
    timer.sign('AAA', false);
    timer.keep(card(3, 'AAA'));
    expect([timer.name, timer.signedByHand, timer.runs]).toEqual(['AAA', false, [card(3, 'AAA')]]);

    const again = new Player(at, '', true);
    expect([again.name, again.signedByHand, again.runs]).toEqual(['AAA', false, [card(3, 'AAA')]]);
    again.sign('KAI');
    expect([again.name, again.signedByHand]).toEqual(['KAI', true]);
    expect(new Player(at, '', true).signedByHand).toBe(true);
  });

  it('moves borrowed bests to a hand-signed name and clears them before the next booth visitor', () => {
    const at = shelf(), first = new Player(at, '', true);
    first.sign('AAA', false);
    first.keep(card(3, 'AAA'));
    first.reach('castle', 9000);
    first.crown('castle', { key: 'borrowed', points: 9000, asked: false });

    const reloaded = new Player(at, '', true);
    reloaded.sign('KAI');
    expect.soft(reloaded.best('castle')).toBe(9000);
    expect.soft(reloaded.runs).toEqual([]);
    expect.soft(at.map.has('unreadable.player.runs.AAA')).toBe(false);
    expect.soft(at.map.has('unreadable.player.best.AAA')).toBe(false);
    expect.soft(at.map.has('unreadable.player.crowns.AAA')).toBe(false);

    reloaded.leave();
    const third = new Player(at, '', true);
    third.sign('AAA', false);
    third.keep(card(2, 'AAA'));
    expect.soft([third.runs.length, third.best('castle')]).toEqual([1, 0]);
    third.leave();
    expect.soft(at.map.size).toBe(0);
  });

  it('keeps borrowed runs when the player hand-signs the same letters', () => {
    const at = shelf(), p = new Player(at, '', true);
    p.sign('AAA', false);
    p.keep(card(3, 'AAA'));
    p.reach('castle', 9000);
    p.sign('AAA');
    expect([p.signedByHand, p.runs, p.best('castle')]).toEqual([true, [card(3, 'AAA')], 9000]);
  });

  it('keeps borrowed records when the booth timer signs twice during one visit', () => {
    const at = shelf(), p = new Player(at, '', true);
    p.sign('AAA', false);
    p.keep(card(3, 'AAA'));
    p.reach('castle', 9000);
    p.sign('AAA', false);
    expect([p.runs, p.best('castle'), p.signedByHand]).toEqual([[card(3, 'AAA')], 9000, false]);
    p.leave();
    expect(at.map.size).toBe(0);
  });

  it('does not lower an existing hand-signed best when borrowed scores follow the new signature', () => {
    const at = shelf(), p = new Player(at, '', true);
    p.sign('KAI');
    p.keep(card(4));
    p.reach('castle', 12_000);
    p.sign('AAA', false);
    p.reach('castle', 9000);
    p.sign('KAI');
    expect([p.best('castle'), p.runs]).toEqual([12_000, [card(4)]]);
    expect(at.map.has('unreadable.player.best.AAA')).toBe(false);
  });

  it('clears a timer signature on leave, and does not treat stored names as hand-signed', () => {
    const at = shelf(), timer = new Player(at, '', true);
    timer.sign('AAA', false);
    timer.leave();
    expect([at.map.size, new Player(at, '', true).name, new Player(at, '', true).signedByHand]).toEqual([0, null, false]);

    at.setItem('unreadable.player.name', 'KAI');
    expect(new Player(at, '', false).signedByHand).toBe(false);
  });

  it('keeps runs, best scores and crowns when a stored name signs the same letters again', () => {
    const at = shelf(), oldRuns = [card(4), card(3)];
    at.setItem('unreadable.player.name', 'KAI');
    at.setItem('unreadable.player.runs.KAI', JSON.stringify(oldRuns));
    at.setItem('unreadable.player.best.KAI', JSON.stringify({ castle: 9200, heist: 4100 }));
    at.setItem('unreadable.player.crowns.KAI', JSON.stringify({ storm: { key: 'old', points: 9200, asked: true } }));

    const p = new Player(at, '', false);
    expect([p.signedByHand, p.runs, p.best('castle'), p.crowns]).toEqual([false, oldRuns, 9200, { storm: { key: 'old', points: 9200, asked: true } }]);
    p.sign('KAI');
    expect([p.signedByHand, p.runs, p.best('castle'), p.crowns]).toEqual([true, oldRuns, 9200, { storm: { key: 'old', points: 9200, asked: true } }]);
  });

  it('keeps a legacy name’s records when the player signs different letters at home', () => {
    const at = shelf(), oldRun = card(3);
    at.setItem('unreadable.player.name', 'KAI');
    at.setItem('unreadable.player.runs.KAI', JSON.stringify([oldRun]));
    at.setItem('unreadable.player.best.KAI', JSON.stringify({ castle: 5000 }));
    at.setItem('unreadable.player.crowns.KAI', JSON.stringify({ castle: { key: 'old', points: 5000, asked: false } }));

    const p = new Player(at, '', false);
    p.sign('MIA');
    expect([at.getItem('unreadable.player.runs.KAI'), at.getItem('unreadable.player.best.KAI'), at.getItem('unreadable.player.crowns.KAI')]).toEqual([
      JSON.stringify([oldRun]), JSON.stringify({ castle: 5000 }), JSON.stringify({ castle: { key: 'old', points: 5000, asked: false } }),
    ]);
    const returned = new Player(at, '', false);
    returned.sign('KAI');
    expect([returned.runs, returned.best('castle'), returned.crowns]).toEqual([
      [oldRun], 5000, { castle: { key: 'old', points: 5000, asked: false } },
    ]);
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

  it('ignores a saved name with a digit in it', () => {
    const at = shelf();
    at.getItem = () => 'K1I';
    expect(new Player(at, '', false).name).toBeNull();
  });

  it('does not pass a score on to the next name after signing', () => {
    const p = new Player(shelf(), '', false);
    p.reach('castle', 500);
    p.sign('KAI');
    p.sign('MIA');
    expect(p.best('castle')).toBe(0);
  });

  it('forgets the score when a visitor leaves without signing', () => {
    const p = new Player(shelf(), '', true);
    p.reach('castle', 700);
    p.leave();
    p.sign('MIA');
    expect(p.best('castle')).toBe(0);
  });

  it('ignores a saved score too large to be a finite number', () => {
    const at = shelf(), p = new Player(at, '', false);
    p.sign('KAI');
    p.reach('castle', 500);
    at.getItem = (k) => at.map.get(k)?.replace('500', '1e400') ?? null;
    expect(new Player(at, '', false).best('castle')).toBe(0);
  });

  it('keeps runs for this visit when the browser blocks storage', () => {
    vi.stubGlobal('window', { get localStorage() { throw new Error('Storage blocked'); } });
    const p = openPlayer('', false);
    p.sign('KAI');
    p.keep(card(3));
    p.reach('castle', 1200);
    expect([p.name, p.runs, p.best('castle')]).toEqual(['KAI', [card(3)], 1200]);
  });

  it('shares runs across tabs at home and keeps them in one tab at a booth', () => {
    const localStorage = shelf();
    vi.stubGlobal('window', { localStorage, sessionStorage: shelf() });
    const home = openPlayer('', false), booth = openPlayer('', true);
    home.sign('KAI'); home.keep(card(3));
    booth.sign('MIA'); booth.keep(card(4, 'MIA'));
    expect(openPlayer('', true).runs).toEqual([card(4, 'MIA')]);

    vi.stubGlobal('window', { localStorage, sessionStorage: shelf() });
    expect(openPlayer('', false).runs).toEqual([card(3)]);
    expect(openPlayer('', true).name).toBeNull();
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

  it('does not invent habits in five random runs together', { timeout: 30_000 }, () => {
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
