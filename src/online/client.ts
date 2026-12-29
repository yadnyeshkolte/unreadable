import type { Run } from '../engine/run.ts';
import type { Level } from '../engine/types.ts';
import { proofOf } from './proof.ts';
import { worldDay, type Network, type World } from './world.ts';

const FRESH = 5 * 60_000, RETRY = 20_000, PATIENCE = 6000;

/** The world board, seen from the game. Without a network or a server it is simply not there, and nothing waits for it. */
export class WorldBoard {
  #world: World | null = null;
  #nextAttempt = -Infinity;
  #loading = false;
  #waiting = false;
  readonly #on: boolean;
  private readonly changed: () => void;

  constructor(on: boolean, changed: () => void) {
    this.#on = on;
    this.changed = changed;
  }

  /** The board, or null while there is none. Yesterday's list is not today's, but a slow clock here does not hide today's. */
  get now(): World | null {
    const w = this.#world;
    return w && w.day < worldDay(Date.now()) ? { ...w, today: { castle: [], heist: [], storm: [] } } : w;
  }

  get waiting(): boolean { return this.#waiting; }

  get enabled(): boolean { return this.#on; }

  /** Tries again five minutes after success, or twenty seconds after failure. */
  load(): void {
    if (!this.#on || !navigator.onLine) {
      if (this.#waiting) { this.#waiting = false; this.changed(); }
      return;
    }
    if (this.#loading || performance.now() < this.#nextAttempt) return;
    this.#loading = true;
    this.#waiting = this.#world === null;
    this.changed();
    void this.ask('/api/scores').then((r) => {
      const succeeded = this.take(r as World | null);
      this.#loading = false;
      this.#nextAttempt = performance.now() + (succeeded ? FRESH : RETRY);
    });
  }

  /** Sends a run to be played again. When it is the best ever, the answer holds the key to add an account. */
  async send(run: Run, seed: number, name: string): Promise<{ key: string; points: number } | null> {
    if (!this.#on || !navigator.onLine || !run.points) return null;
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replaceAll('+', '-').replaceAll('/', '_');
    const sent = { proof: proofOf(run, seed), name, key };
    // The answer can get lost on the way back. The same run with the same key counts once, so asking again is safe.
    const got = (await this.ask('/api/scores', sent) ?? await this.ask('/api/scores', sent)) as { world?: World; key?: string } | null;
    this.take(got?.world ?? null);
    return got?.key ? { key: got.key, points: run.points } : null;
  }

  /** Puts an account beside the champion's letters, or takes it off. False when it did not work. */
  async claim(level: Level, key: string, network: Network, handle: string | null): Promise<boolean> {
    const got = await this.ask('/api/champion', { level, key, network, handle }) as { world?: World } | null;
    this.take(got?.world ?? null);
    return !!got?.world;
  }

  private take(world: World | null): boolean {
    if (!this.#on) return false;
    this.#waiting = false;
    if (typeof world?.rev !== 'number' || !world.today || !world.champions || world.rev < (this.#world?.rev ?? -1)) {
      this.changed();
      return false;
    }
    this.#world = world;
    this.changed();
    return true;
  }

  private async ask(where: string, body?: unknown): Promise<unknown> {
    try {
      const r = await fetch(where, { signal: AbortSignal.timeout(PATIENCE), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      return r.status === 200 ? await r.json() : null;
    } catch {
      return null;
    }
  }
}
