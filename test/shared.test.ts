import { beforeEach, describe, expect, it } from 'vitest';
import { BOTS, playBot } from '../src/engine/bots.ts';
import { makeRng } from '../src/engine/rng.ts';
import { watchingText } from '../src/engine/words.ts';
import { Board, dayOf, type Entry, type Shelf } from '../src/shared/board.ts';
import { decodeCard, encodeCard } from '../src/shared/codec.ts';
import { cleanName } from '../src/shared/names.ts';

function shelf(full = false): Shelf & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { if (full) throw new Error('QuotaExceeded'); map.set(k, v); },
    removeItem: (k) => void map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}
const at = new Date(2027, 0, 5, 12).getTime();
const entry = (id: string, points: number, more: Partial<Entry> = {}): Entry =>
  ({ id, name: 'ABC', points, caught: 10, choices: 45, bestStreak: 4, at, ...more });

describe('card', () => {
  it('survives the trip through a QR code', () => {
    for (let i = 0; i < 200; i++) {
      const run = playBot(Object.values(BOTS)[i % 7]!, i, makeRng(i));
      const card = { name: 'KAI', day: '2027-01-05', rounds: run.rounds };
      const text = encodeCard(card);
      expect(text).toMatch(/^[\w-]{102}$/);
      expect(decodeCard(text)).toEqual(card);
      expect(decodeCard(text)!.rounds.reduce((a, r) => a + r.points, 0)).toBe(run.points);
    }
  });

  it('rejects damaged text', () => {
    for (const bad of ['', '1', 'hello', '1KAI20270105', `1KAI20270105${'_'.repeat(90)}`, '<script>']) expect(decodeCard(bad)).toBeNull();
  });
});

describe('board', () => {
  let s: ReturnType<typeof shelf>, board: Board;
  beforeEach(() => { s = shelf(); board = new Board(s); });

  it('ranks by points and keeps the earlier run on top of a tie', () => {
    expect(board.add(entry('a', 500))).toBe(1);
    expect(board.add(entry('b', 900))).toBe(1);
    expect(board.add(entry('c', 500, { at: at + 1 }))).toBe(3);
    expect(board.day(dayOf(at)).map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(board.placeFor(500, dayOf(at))).toBe(4);
  });

  it('starts empty the next day', () => {
    board.add(entry('a', 500));
    expect(board.day(dayOf(at + 86_400_000))).toEqual([]);
  });

  it('ignores damaged storage', () => {
    s.map.set('unreadable.board.2027-01-05', '{oops');
    expect(board.day('2027-01-05')).toEqual([]);
    s.map.set('unreadable.board.2027-01-05', '[{"name":"<b>"},null,3]');
    expect(board.day('2027-01-05')).toEqual([]);
  });

  it('keeps working when storage is full', () => {
    const b = new Board(shelf(true));
    b.add(entry('a', 1)); b.add(entry('b', 2));
    expect(b.storageWorks).toBe(false);
    expect(b.day(dayOf(at)).map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('forgets old days and does not touch other keys', () => {
    s.map.set('something.else', 'x');
    for (let d = 0; d < 30; d++) board.add(entry(`e${d}`, d, { at: at + d * 86_400_000 }));
    expect([...s.map.keys()].filter((k) => k.startsWith('unreadable'))).toHaveLength(14);
    expect(s.map.get('something.else')).toBe('x');
  });
});

it('keeps rude names off the big screen', () => {
  expect(cleanName('fuk')).toBe('YOU');
  expect(cleanName('kai')).toBe('KAI');
  expect(cleanName('<1')).toBe('AAA');
});

it('never names a gate before the choice', () => {
  for (const watching of ['coin', 'favourite', 'after', 'order'] as const)
    for (const last of ['escaped', 'caught', 'froze', null] as const)
      expect(watchingText({ sureness: 0.9, watching }, last)).not.toMatch(/left|middle|right/);
});
