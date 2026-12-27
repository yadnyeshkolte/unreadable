import { createHash, randomBytes } from 'node:crypto';
import { LEVEL_IDS, type Level } from '../engine/types.ts';
import { replayProof } from './proof.ts';
import { addScore, cleanHandle, emptyWorld, nameChampion, onDay, visible, worldDay, type Stored } from './world.ts';

/** Where the board is kept. `save` fails with `Conflict` when somebody else saved first. */
export interface Store {
  load(): Promise<{ world: Stored | null; tag: string | null }>;
  save(world: Stored, tag: string | null): Promise<void>;
}
export class Conflict extends Error {}

const LARGEST = 6000;
/** No store: the game then plays with the board on this computer, as it always did. */
const OFF = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
const no = (status: number, why: string) => Response.json({ why }, { status, headers: { 'cache-control': 'no-store' } });
const mark = (key: string) => createHash('sha256').update(key).digest('hex');

/** A few tries a minute from one address. The addresses stay in memory and are never stored. */
const tries = new Map<string, { n: number; until: number }>();
function tooMany(request: Request, now: number): boolean {
  const from = request.headers.get('x-real-ip') ?? 'local', seen = tries.get(from);
  if (tries.size > 5000) tries.clear();
  if (!seen || seen.until < now) { tries.set(from, { n: 1, until: now + 60_000 }); return false; }
  return ++seen.n > 20;
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  // A page on another site must not post here with somebody's browser.
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || !request.headers.get('content-type')?.startsWith('application/json')) return null;
  const text = await request.text();
  if (text.length > LARGEST) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Reads, changes and saves the board. When two people save at once the later one starts again from the new board. */
async function change<T>(store: Store, now: number, edit: (world: Stored) => { world: Stored | null; result: T }): Promise<{ world: Stored; result: T }> {
  for (let left = 4; ; left--) {
    const { world: old, tag } = await store.load();
    const world = onDay(old ?? emptyWorld(worldDay(now)), worldDay(now));
    const next = edit(world);
    if (!next.world) return { world, result: next.result };
    try {
      await store.save(next.world, tag);
      return { world: next.world, result: next.result };
    } catch (e) {
      if (!(e instanceof Conflict) || left <= 1) throw e;
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 160));
    }
  }
}

/** GET: the board. POST: one run to put on it. */
export async function scores(request: Request, store: Store | null, now = Date.now()): Promise<Response> {
  if (!store) return OFF();
  if (request.method === 'GET') {
    const { world } = await store.load();
    // One stored copy serves everybody for five minutes. The player who changes the board gets the new one straight away.
    return Response.json(visible(onDay(world ?? emptyWorld(worldDay(now)), worldDay(now))), { headers: { 'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600' } });
  }
  if (request.method !== 'POST') return no(405, 'GET or POST');
  if (tooMany(request, now)) return no(429, 'too many tries');
  const sent = await body(request), run = sent && replayProof(sent['proof']);
  if (!sent || !run || typeof sent['name'] !== 'string') return no(400, 'this run does not add up');
  const seed = (sent['proof'] as { seed: number }).seed, name = sent['name'].slice(0, 3);
  // The browser makes the key, so a champion whose answer got lost can send the same run again and still own the record.
  const own = sent['key'], key = typeof own === 'string' && /^[\w-]{24}$/.test(own) ? own : randomBytes(18).toString('base64url');
  const { world, result } = await change(store, now, (old) => {
    const added = addScore(old, run.level, seed, name, run.points, mark(key));
    return { world: added?.world ?? null, result: added ? added.champion : old.keys[run.level] === mark(key) };
  });
  return Response.json({ world: visible(world), points: run.points, ...(result ? { key } : {}) }, { headers: { 'cache-control': 'no-store' } });
}

/** POST: the champion's own browser adds an account, or takes it off. */
export async function champion(request: Request, store: Store | null, now = Date.now()): Promise<Response> {
  if (!store) return OFF();
  if (request.method !== 'POST') return no(405, 'POST');
  if (tooMany(request, now)) return no(429, 'too many tries');
  const sent = await body(request);
  if (!sent || !LEVEL_IDS.includes(sent['level'] as Level) || typeof sent['key'] !== 'string') return no(400, 'not understood');
  const network = sent['network'] === 'x' ? 'x' : 'instagram', wanted = sent['handle'], handle = cleanHandle(network, wanted);
  if (wanted !== null && !handle) return no(400, 'that is not a username');
  const { world, result } = await change(store, now, (old) => {
    const next = nameChampion(old, sent['level'] as Level, mark(sent['key'] as string), network, handle);
    return { world: next, result: !!next };
  });
  return result ? Response.json({ world: visible(world) }, { headers: { 'cache-control': 'no-store' } }) : no(409, 'somebody has beaten this score');
}

/** Kept in memory, for the checks on this computer. */
export function memoryStore(): Store & { world: Stored | null } {
  let tag = 0;
  return {
    world: null,
    async load() { return { world: this.world && structuredClone(this.world), tag: String(tag) }; },
    async save(world, was) {
      if (was !== String(tag)) throw new Conflict();
      tag++;
      this.world = structuredClone(world);
    },
  };
}
