import type { Level } from '../engine/types.ts';

/** Today's leaderboard, one for each game. It lives in this browser's storage, so it needs no server and no Wi-Fi. */
export interface Entry {
  id: string;
  name: string;
  points: number;
  caught: number;
  choices: number;
  bestStreak: number;
  /** Milliseconds since 1970. */
  at: number;
  /** The whole run, packed by `encodeCard`, for the playtest report. */
  card?: string;
}

export type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** The number goes up when the scoring changes, so old scores never sit beside new ones. */
const PREFIX = 'unreadable.board2.';
const KEEP_PER_DAY = 500;
const KEEP_DAYS = 14;

/** The local calendar day, so the board turns over at midnight where the booth is. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function valid(e: unknown): e is Entry {
  const x = e as Entry;
  return !!x && typeof x === 'object' && typeof x.id === 'string' && /^[A-Z]{3}$/.test(x.name)
    && [x.points, x.caught, x.choices, x.bestStreak, x.at].every(Number.isFinite);
}

export class Board {
  private shelf: Shelf;
  private readonly prefix: string;
  /** Used when the browser refuses to store anything, so the booth keeps running. */
  private spare = new Map<string, Entry[]>();
  storageWorks = true;

  constructor(shelf: Shelf, space = '') {
    this.shelf = shelf;
    this.prefix = `${PREFIX}${space}`;
  }

  /** Best first. Equal points: whoever got there first stays on top. */
  day(day: string): Entry[] {
    let list: unknown = this.spare.get(day);
    if (!list) {
      try {
        list = JSON.parse(this.shelf.getItem(this.prefix + day) ?? '[]');
      } catch {
        list = [];
      }
    }
    return (Array.isArray(list) ? list.filter(valid) : []).sort((a, b) => b.points - a.points || a.at - b.at);
  }

  /** Save a run and return its place, counting from 1. */
  add(entry: Entry): number {
    const day = dayOf(entry.at);
    const list = [...this.day(day).filter((e) => e.id !== entry.id), entry].sort((a, b) => b.points - a.points || a.at - b.at);
    const place = list.findIndex((e) => e.id === entry.id) + 1;
    const kept = list.slice(0, KEEP_PER_DAY);
    this.tidy(day);
    try {
      this.shelf.setItem(this.prefix + day, JSON.stringify(kept));
      this.spare.delete(day);
      this.storageWorks = true;
    } catch {
      this.spare.set(day, kept);
      this.storageWorks = false;
    }
    return place;
  }

  /** The place these points would take, without saving. */
  placeFor(points: number, day: string): number {
    return this.day(day).filter((e) => e.points >= points).length + 1;
  }

  clear(day: string): void {
    this.spare.delete(day);
    try {
      this.shelf.removeItem(this.prefix + day);
    } catch {
      this.storageWorks = false;
    }
  }

  private tidy(today: string): void {
    try {
      const days = Array.from({ length: this.shelf.length }, (_, i) => this.shelf.key(i) ?? '')
        .filter((k) => k.startsWith(this.prefix) && /^\d{4}-\d\d-\d\d$/.test(k.slice(this.prefix.length)) && k !== this.prefix + today)
        .sort()
        .reverse();
      for (const k of days.slice(KEEP_DAYS - 1)) this.shelf.removeItem(k);
    } catch {
      this.storageWorks = false;
    }
  }
}

/** Where a game keeps its scores. The castle has no name of its own, so scores from before the other two are still there. */
export const shelfOf = (space: string, level: Level) => `${space}${level === 'castle' ? '' : `${level}.`}`;

export function openBoard(space = '', level: Level = 'castle'): Board {
  space = shelfOf(space, level);
  try {
    return new Board(window.localStorage, space);
  } catch {
    const none: Shelf = { getItem: () => null, setItem: () => { throw new Error('no storage'); }, removeItem: () => {}, key: () => null, length: 0 };
    return new Board(none, space);
  }
}
