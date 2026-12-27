import { LEVEL_IDS, type Level } from '../engine/types.ts';
import { cleanName } from '../shared/names.ts';

/** The world board: today's ten best of each game, and one champion of each game who stays until somebody does better. */
export type Network = 'instagram' | 'x';
export interface Score { name: string; points: number }
export interface Champion extends Score { day: string; network?: Network; handle?: string }
export interface World {
  /** Goes up with every change, so an old copy never replaces a newer one. */
  rev: number;
  /** The day in UTC. The day board starts again at midnight UTC. */
  day: string;
  today: Record<Level, Score[]>;
  champions: Record<Level, Champion | null>;
}
/** What is stored: the board, the runs already on it, and a mark that lets only the champion's own browser add a name. */
export interface Stored extends World {
  /** `game:seed` of every run on today's boards. */
  seeds: string[];
  keys: Partial<Record<Level, string>>;
}

export const SHOWN = 10;
export const NETWORKS: Record<Network, { label: string; at: string; rule: RegExp }> = {
  instagram: { label: 'Instagram', at: 'https://www.instagram.com/', rule: /^(?!.*\.\.)(?!\.)[a-z0-9._]{1,30}(?<!\.)$/i },
  x: { label: 'X', at: 'https://x.com/', rule: /^[a-z0-9_]{1,15}$/i },
};

/** A username of that network, without the @, or null. Never an address, so nobody can put a link of their own on the page. */
export function cleanHandle(network: unknown, text: unknown): string | null {
  if (typeof text !== 'string' || (network !== 'instagram' && network !== 'x')) return null;
  const handle = text.trim().replace(/^@/, '');
  return NETWORKS[network].rule.test(handle) ? handle : null;
}

export const worldDay = (at: number) => new Date(at).toISOString().slice(0, 10);
const each = <T>(make: () => T) => Object.fromEntries(LEVEL_IDS.map((l) => [l, make()])) as Record<Level, T>;

export function emptyWorld(day: string): Stored {
  return { rev: 0, day, today: each<Score[]>(() => []), champions: each(() => null), seeds: [], keys: {} };
}

/** A new day empties the day boards. Champions stay. A slow request from yesterday never empties today's. */
export function onDay(world: Stored, day: string): Stored {
  return world.day >= day ? world : { ...world, day, today: each<Score[]>(() => []), seeds: [] };
}

/** Adds a run that has been played again and found true. Null when it changes nothing, so nothing has to be stored. */
export function addScore(world: Stored, level: Level, seed: number, name: string, points: number, key: string): { world: Stored; champion: boolean } | null {
  const id = `${level}:${seed}`;
  if (points <= 0 || world.seeds.includes(id)) return null;
  const score: Score = { name: cleanName(name), points }, list = world.today[level];
  const at = list.filter((s) => s.points >= points).length, best = world.champions[level], champion = !best || points > best.points;
  if (at >= SHOWN && !champion) return null;
  return {
    champion,
    world: {
      ...world,
      rev: world.rev + 1,
      today: { ...world.today, [level]: [...list.slice(0, at), score, ...list.slice(at)].slice(0, SHOWN) },
      champions: champion ? { ...world.champions, [level]: { ...score, day: world.day } } : world.champions,
      seeds: [...world.seeds, id].slice(-200),
      keys: champion ? { ...world.keys, [level]: key } : world.keys,
    },
  };
}

/** The champion puts an account beside their letters, changes it, or takes it off again with no handle. */
export function nameChampion(world: Stored, level: Level, key: string, network: Network | null, handle: string | null): Stored | null {
  const champion = world.champions[level];
  if (!champion || !key || world.keys[level] !== key) return null;
  const { name, points, day } = champion;
  return { ...world, rev: world.rev + 1, champions: { ...world.champions, [level]: { name, points, day, ...(network && handle ? { network, handle } : {}) } } };
}

/** What everybody may see. */
export const visible = ({ rev, day, today, champions }: Stored): World => ({ rev, day, today, champions });
