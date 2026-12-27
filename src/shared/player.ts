import { LEVEL_IDS, type Level } from '../engine/types.ts';
import { decodeCard } from './codec.ts';
import type { Shelf } from './board.ts';

/** A record this player holds. The key lets them put an account beside it. */
export interface Crown { key: string; points: number; asked: boolean }
export type Crowns = Partial<Record<Level, Crown>>;

/** A report with more runs than this would be a list, not a report. */
export const KEEP_RUNS = 30;

/**
 * Who is playing: three letters, and everything kept under them (runs for the report, records on the world board).
 * On somebody's own phone or computer it stays, also after the page is closed. At a booth, `shared` is true: the next
 * visitor must not see it, so leaving deletes it.
 */
export class Player {
  private readonly shelf: Shelf;
  private readonly space: string;
  private readonly shared: boolean;
  /** Used when the browser refuses to store anything, so nothing is lost until the page closes. */
  private readonly spare = new Map<string, string>();

  constructor(shelf: Shelf, space: string, shared: boolean) {
    this.shelf = shelf;
    this.space = space;
    this.shared = shared;
  }

  get name(): string | null {
    const name = this.read('name');
    return name && /^[A-Z]{3}$/.test(name) ? name : null;
  }

  /** Letters that were used here before get their runs back. */
  sign(name: string): void { this.write('name', name); }

  leave(): void {
    if (this.shared && this.name) for (const what of ['runs', 'crowns']) this.write(`${what}.${this.name}`, null);
    this.write('name', null);
  }

  /** The runs of this player, packed by `encodeCard`, newest first. */
  get runs(): string[] {
    const list = this.name ? this.parse(`runs.${this.name}`) : null;
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && !!decodeCard(c)) : [];
  }

  keep(card: string): void {
    if (this.name) this.write(`runs.${this.name}`, JSON.stringify([card, ...this.runs].slice(0, KEEP_RUNS)));
  }

  get crowns(): Crowns {
    const all = this.name ? this.parse(`crowns.${this.name}`) as Crowns | null : null, good: Crowns = {};
    for (const l of LEVEL_IDS) {
      const c = all?.[l];
      if (c && typeof c.key === 'string' && Number.isFinite(c.points)) good[l] = { key: c.key, points: c.points, asked: !!c.asked };
    }
    return good;
  }

  crown(level: Level, crown: Crown): void {
    if (this.name) this.write(`crowns.${this.name}`, JSON.stringify({ ...this.crowns, [level]: crown }));
  }

  private parse(what: string): unknown {
    try { return JSON.parse(this.read(what) ?? 'null'); } catch { return null; }
  }

  private read(what: string): string | null {
    const key = this.key(what);
    if (this.spare.has(key)) return this.spare.get(key) || null;
    try { return this.shelf.getItem(key); } catch { return null; }
  }

  private write(what: string, value: string | null): void {
    const key = this.key(what);
    try {
      if (value === null) this.shelf.removeItem(key);
      else this.shelf.setItem(key, value);
      this.spare.delete(key);
    } catch {
      this.spare.set(key, value ?? '');
    }
  }

  private key(what: string): string { return `unreadable.player.${this.space}${what}`; }
}

/** Own device: kept in the browser. Booth: kept in this tab only. */
export function openPlayer(space: string, shared: boolean): Player {
  try {
    return new Player(shared ? window.sessionStorage : window.localStorage, space, shared);
  } catch {
    const none: Shelf = { getItem: () => { throw new Error('no storage'); }, setItem: () => { throw new Error('no storage'); }, removeItem: () => { throw new Error('no storage'); }, key: () => null, length: 0 };
    return new Player(none, space, shared);
  }
}
