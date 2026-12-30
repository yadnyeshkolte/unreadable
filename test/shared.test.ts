import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import jsQR from 'jsqr';
import { qrSvg } from '../src/shared/qr.ts';
import { BOTS, playBot } from '../src/engine/bots.ts';
import { makeRng } from '../src/engine/rng.ts';
import { watchingText } from '../src/engine/words.ts';
import { Board, dayOf, openBoard, type Entry, type Shelf } from '../src/shared/board.ts';
import { crowdSender, onCrowdMessage } from '../src/shared/channel.ts';
import { decodeCard, encodeCard, replay } from '../src/shared/codec.ts';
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

afterEach(() => { vi.unstubAllGlobals(); });

describe('card', () => {
  it('survives the trip through a QR code', () => {
    for (let i = 0; i < 200; i++) {
      const run = playBot(Object.values(BOTS)[i % 7]!, i, makeRng(i));
      const card = {
        level: 'castle' as const, name: 'KAI', day: '2027-01-05',
        rounds: run.rounds.map(({ dodgeMs: _dodgeMs, ...round }) => round),
      };
      const text = encodeCard(card);
      expect(text).toMatch(/^[\w-]{112}$/);
      expect(decodeCard(text)).toEqual(card);
      expect(decodeCard(text)!.rounds.reduce((a, r) => a + r.points, 0)).toBe(run.points);
    }
  });

  it('rebuilds every wall and score, and the full 110-wall link reads from the QR code', () => {
    const raw = Array.from({ length: 110 }, (_, i) => {
      const guess = (i % 3) as 0 | 1 | 2;
      const doubled = i >= 90;
      if (i % 7 === 0) return { choice: guess, guess, coin: ((i + 1) % 3) as 0 | 1 | 2, big: i % 2 === 0, doubled, prize: 200 + 50 * (i % 19) };
      if (i % 11 === 0) return { choice: null, guess, coin: ((i + 1) % 3) as 0 | 1 | 2, big: false, doubled, prize: 0 };
      return { choice: i % 3 === 0 ? guess : ((guess + 1) % 3) as 0 | 1 | 2, guess, coin: ((i + 1) % 3) as 0 | 1 | 2, big: i % 2 === 0, doubled, prize: 0 };
    });
    const rounds = replay(raw);
    const card = { level: 'castle' as const, name: 'KAI', day: '2027-01-05', rounds };
    const text = encodeCard(card);
    const decoded = decodeCard(text)!;
    expect(text).toHaveLength(232);
    expect(decoded).toEqual(card);
    expect(decoded.rounds.some((r) => r.outcome === 'escaped')).toBe(true);
    expect(decoded.rounds.some((r) => r.outcome === 'dodged')).toBe(true);
    expect(decoded.rounds.some((r) => r.outcome === 'caught')).toBe(true);
    expect(decoded.rounds.some((r) => r.outcome === 'froze')).toBe(true);
    expect(decoded.rounds.some((r) => r.doubled)).toBe(true);
    expect('dodgeMs' in decoded.rounds[0]!).toBe(false);
    expect(decoded.rounds.reduce((sum, r) => sum + r.points, 0)).toBe(rounds.reduce((sum, r) => sum + r.points, 0));
    expect(readQr(qrSvg(text))).toBe(text);
  });

  it('does not add double points to an ordinary escape', () => {
    expect(replay([{ choice: 0, guess: 1, coin: 2, big: false }])).toEqual([
      { choice: 0, guess: 1, coin: 2, big: false, doubled: false, prize: 0, outcome: 'escaped', points: 100 },
    ]);
  });

  it('rejects damaged, old, out-of-range and impossible links', () => {
    for (const bad of ['', '2', 'hello', '2KAI20270105', `2KAI20270105${'_'.repeat(222)}`, '<script>', '1KAI20270105AA', '2KAI20270105tA'])
      expect(decodeCard(bad)).toBeNull();

    const impossibleDodge = encodeCard({
      level: 'castle' as const, name: 'KAI', day: '2027-01-05',
      rounds: replay([{ choice: 0, guess: 1, coin: 0, big: false, prize: 200 }]),
    });
    expect(decodeCard(impossibleDodge)).toBeNull();
    const turnedOff = encodeCard({
      level: 'castle' as const, name: 'KAI', day: '2027-01-05',
      rounds: replay([
        { choice: 0, guess: 1, coin: 0, big: false, doubled: true },
        { choice: 1, guess: 2, coin: 0, big: false, doubled: false },
      ]),
    });
    expect(decodeCard(turnedOff)).toBeNull();
  });

  it('rejects days outside the calendar but keeps leap days', () => {
    expect(decodeCard('2KAI20261340AA')).toBeNull();
    expect(decodeCard('2KAI20260230AA')).toBeNull();
    expect(decodeCard('2KAI20230229AA')).toBeNull();
    expect(decodeCard('2KAI20240229AA')?.day).toBe('2024-02-29');
  });

  it('accepts a grab only at the end of a storm run', () => {
    const card = { level: 'storm' as const, name: 'KAI', day: '2027-01-05' };
    const grab = { choice: 0, guess: 0, coin: 1, big: false } as const;
    const escape = { choice: 1, guess: 2, coin: 0, big: false } as const;
    const valid = { ...card, rounds: replay([escape, grab]) };
    expect(decodeCard(encodeCard(valid))).toEqual(valid);
    expect(decodeCard(encodeCard({ ...card, rounds: replay([grab, escape]) }))).toBeNull();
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

  it('puts the earlier run first in a tie even if it was saved last', () => {
    board.add(entry('late', 500, { at: at + 1000 }));
    expect(board.add(entry('early', 500))).toBe(1);
    expect(board.day(dayOf(at)).map((e) => e.id)).toEqual(['early', 'late']);
  });

  it('starts empty the next day', () => {
    board.add(entry('a', 500));
    expect(board.day(dayOf(at + 86_400_000))).toEqual([]);
  });

  it('ignores damaged storage', () => {
    s.map.set('unreadable.board2.2027-01-05', '{oops');
    expect(board.day('2027-01-05')).toEqual([]);
    s.map.set('unreadable.board2.2027-01-05', '[{"name":"<b>"},null,3]');
    expect(board.day('2027-01-05')).toEqual([]);
  });

  it('keeps working when storage is full', () => {
    const b = new Board(shelf(true));
    b.add(entry('a', 1)); b.add(entry('b', 2));
    expect(b.storageWorks).toBe(false);
    expect(b.day(dayOf(at)).map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('keeps the board when storage fails, then saves again when it recovers', () => {
    const recovering = shelf();
    const save = recovering.setItem;
    let refuses = true;
    recovering.setItem = (key, value) => {
      if (refuses) throw new Error('Storage blocked');
      save(key, value);
    };
    const b = new Board(recovering);

    expect(b.storageWorks).toBe(true);
    b.add(entry('old', 500));
    expect(b.storageWorks).toBe(false);
    expect(b.day(dayOf(at)).map((e) => e.id)).toEqual(['old']);

    refuses = false;
    b.add(entry('new', 900));
    expect(b.storageWorks).toBe(true);
    expect(b.day(dayOf(at)).map((e) => e.id)).toEqual(['new', 'old']);
    expect(new Board(recovering).day(dayOf(at)).map((e) => e.id)).toEqual(['new', 'old']);
  });

  it('keeps scores for this visit when the browser blocks storage', () => {
    vi.stubGlobal('window', { get localStorage() { throw new Error('Storage blocked'); } });
    const b = openBoard();
    b.add(entry('a', 500));
    b.add(entry('b', 900));
    expect(b.storageWorks).toBe(false);
    expect(b.day(dayOf(at)).map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('keeps each game on its own board after reopening', () => {
    vi.stubGlobal('window', { localStorage: s });
    const castle = openBoard('', 'castle');
    castle.add(entry('a', 500));
    expect(castle.storageWorks).toBe(true);
    openBoard('', 'heist').add(entry('b', 900));
    openBoard('', 'storm').add(entry('c', 700));
    expect(openBoard('', 'castle').day(dayOf(at)).map((e) => e.id)).toEqual(['a']);
    expect(openBoard('', 'heist').day(dayOf(at)).map((e) => e.id)).toEqual(['b']);
    expect(openBoard('', 'storm').day(dayOf(at)).map((e) => e.id)).toEqual(['c']);
  });

  it('forgets old days and does not touch other keys', () => {
    s.map.set('something.else', 'x');
    for (let d = 0; d < 30; d++) board.add(entry(`e${d}`, d, { at: at + d * 86_400_000 }));
    expect([...s.map.keys()].filter((k) => k.startsWith('unreadable'))).toHaveLength(14);
    expect(s.map.get('something.else')).toBe('x');
  });
});

describe('crowd messages', () => {
  it('reaches both crowd screens and keeps automatic runs separate', () => {
    const channels: Channel[] = [];
    class Channel {
      name: string;
      onmessage?: (event: { data: unknown }) => void;

      constructor(name: string) {
        this.name = name;
        channels.push(this);
      }

      postMessage(data: unknown) {
        for (const other of channels) {
          if (other !== this && other.name === this.name) other.onmessage?.({ data });
        }
      }
    }
    vi.stubGlobal('BroadcastChannel', Channel);
    const first = vi.fn(), second = vi.fn(), soak = vi.fn();
    onCrowdMessage(first);
    onCrowdMessage(second);
    onCrowdMessage(soak, 'soak.');
    crowdSender()({ type: 'board', level: 'heist' });
    crowdSender('soak.')({ type: 'start', level: 'storm' });
    expect(first).toHaveBeenCalledExactlyOnceWith({ type: 'board', level: 'heist' });
    expect(second).toHaveBeenCalledExactlyOnceWith({ type: 'board', level: 'heist' });
    expect(soak).toHaveBeenCalledExactlyOnceWith({ type: 'start', level: 'storm' });
  });

  it('does nothing when the browser has no broadcast channel', () => {
    // Let Vitest restore the original property after we remove it.
    vi.stubGlobal('BroadcastChannel', undefined);
    Reflect.deleteProperty(globalThis, 'BroadcastChannel');
    expect(() => crowdSender()({ type: 'board', level: 'castle' })).not.toThrow();
    expect(() => onCrowdMessage(() => {})).not.toThrow();
  });
});

it('keeps rude names off the big screen', () => {
  expect(cleanName('fuk')).toBe('YOU');
  expect(cleanName('kai')).toBe('KAI');
  expect(cleanName('<1')).toBe('AAA');
});

it('never names a gate before the choice', () => {
    for (const watching of ['coin', 'favourite', 'after', 'order'] as const)
    for (const last of ['escaped', 'dodged', 'caught', 'froze', null] as const)
      expect(watchingText({ sureness: 0.9, watching }, last)).not.toMatch(/left|middle|right/);
});

function readQr(svg: string): string | null {
  const moduleCount = Number(svg.match(/viewBox="-2 -2 (\d+) \d+"/)?.[1]) - 4;
  const scale = 6;
  const width = (moduleCount + 4) * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  const path = svg.match(/<path fill="#141b41" d="([^"]*)"/)?.[1] ?? '';
  const marks = /M(\d+) (\d+)h1v1h-1z/g;
  for (const match of path.matchAll(marks)) {
    const x = Number(match[1]) + 2, y = Number(match[2]) + 2;
    for (let py = y * scale; py < (y + 1) * scale; py++) {
      for (let px = x * scale; px < (x + 1) * scale; px++) {
        const offset = (py * width + px) * 4;
        pixels[offset] = 20; pixels[offset + 1] = 27; pixels[offset + 2] = 65; pixels[offset + 3] = 255;
      }
    }
  }
  return jsQR(pixels, width, width)?.data ?? null;
}
