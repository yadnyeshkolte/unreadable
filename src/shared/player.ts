import { LEVEL_IDS, type Level } from '../engine/types.ts';
import { cardPoints, decodeCard } from './codec.ts';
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
  /** Best scores of somebody who has not signed yet. */
  private guest: Partial<Record<Level, number>> = {};

  constructor(shelf: Shelf, space: string, shared: boolean) {
    this.shelf = shelf;
    this.space = space;
    this.shared = shared;
  }

  get name(): string | null {
    const name = this.read('name');
    return name && /^[A-Z]{3}$/.test(name) ? name : null;
  }

  /** Whether somebody chose these letters, rather than the booth timer. Old stored names were chosen by hand. */
  get signedByHand(): boolean {
    return !!this.name && this.read('hand') !== '0';
  }

  /** Bests from borrowed letters follow a hand signature; their other records do not. */
  sign(name: string, byHand = true): void {
    const from = this.name, borrowed = from && !this.signedByHand && from !== name ? from : null;
    const before = this.guest;
    const bests = Object.fromEntries(LEVEL_IDS.map((l) => [l, Math.max(before[l] ?? 0, this.bestFor(name, l), borrowed ? this.bestFor(borrowed, l) : 0)]));
    if (borrowed) this.clearRecords(borrowed);
    this.write('name', name);
    this.write('hand', byHand ? '1' : '0');
    this.guest = {};
    for (const l of LEVEL_IDS) this.reach(l, bests[l] ?? 0);
  }

  leave(): void {
    if (this.shared && this.name) this.clearRecords(this.name);
    this.write('name', null);
    this.write('hand', null);
    this.guest = {};
  }

  /** This player's own best score in a game, or 0. */
  best(level: Level): number {
    return this.bestFor(this.name, level);
  }

  private bestFor(name: string | null, level: Level): number {
    const all = name ? this.parse(`best.${name}`) as Record<string, unknown> | null : this.guest, n = all?.[level];
    return typeof n === 'number' && Number.isFinite(n) ? n : 0;
  }

  private clearRecords(name: string): void {
    for (const what of ['runs', 'crowns', 'best']) this.write(`${what}.${name}`, null);
  }

  /** Remembers a score when it is better than the last best. */
  reach(level: Level, points: number): void {
    if (points <= this.best(level)) return;
    const all = { ...Object.fromEntries(LEVEL_IDS.map((l) => [l, this.best(l)])), [level]: points };
    if (this.name) this.write(`best.${this.name}`, JSON.stringify(all));
    else this.guest = all;
  }

  /** The runs of this player, packed by `encodeCard`, newest first. */
  get runs(): string[] {
    const list = this.name ? this.parse(`runs.${this.name}`) : null;
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && !!decodeCard(c)) : [];
  }

  /** The newest runs stay, and so does the best one of each game, however old it is. */
  keep(card: string): void {
    if (!this.name) return;
    const all = [card, ...this.runs], best = new Map<Level, { at: number; points: number }>();
    all.forEach((packed, at) => {
      const run = decodeCard(packed)!, points = cardPoints(run);
      if (points > (best.get(run.level)?.points ?? -1)) best.set(run.level, { at, points });
    });
    const old = new Set([...best.values()].map((b) => b.at).filter((at) => at >= KEEP_RUNS));
    this.write(`runs.${this.name}`, JSON.stringify(all.filter((_, at) => at < KEEP_RUNS || old.has(at))));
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
