import type { Level } from '../engine/types.ts';
import { hasFigure, type Cloth } from './cast.ts';
import type { Door } from './doors.ts';
import { Heist } from './heist.ts';
import type { Place } from './place.ts';
import type { Light } from './scout.ts';
import { Storm } from './storm.ts';
import { World } from './world.ts';

/** What the runner wears. Every runner has the same bones, so they all run, dive and get caught in the same way. */
export interface Outfit {
  figure: string;
  /** The loose cloth that grows with the streak. */
  ribbon: Cloth;
  /** How far the thing on the back swings with every step: a sword hardly, a full sack a lot. */
  swing: number;
}

/** Who and what one game is made of. */
export interface Wardrobe {
  place: () => Place;
  runner: Outfit;
  /** The hunter's head, its shoulders with resting hands, and the hand that strikes. */
  head: string;
  body: string;
  hand: string;
  /** What burns behind the hunter's eyes. */
  light: Light;
  /** What the three gates are filled with. */
  door: Door;
  /** The smoke at the heels of somebody on a streak. */
  dust: readonly [number, number];
}

const castle: Wardrobe = { place: () => new World(), runner: { figure: 'ninja', ribbon: 'silk', swing: 0.05 }, head: 'head', body: 'body', hand: 'hand', light: 'fire', door: 'paper', dust: [0xffc43d, 0xff7d3c] };
const heist: Wardrobe = { place: () => new Heist(), runner: { figure: 'thief', ribbon: 'amber', swing: 0.17 }, head: 'constable', body: 'constable-body', hand: 'constable-hand', light: 'lamp', door: 'glass', dust: [0xffc43d, 0xff7d3c] };
const storm: Wardrobe = { place: () => new Storm(), runner: { figure: 'stormer', ribbon: 'gale', swing: 0.09 }, head: 'rime', body: 'rime-body', hand: 'rime-hand', light: 'ice', door: 'ice', dust: [0xe6f8ff, 0x5fb4ff] };

const WARDROBE: Partial<Record<Level, Wardrobe>> = { castle, heist, storm };

/** A figure that is not made yet is played by the one from the castle, so a game can be built piece by piece. */
export function wardrobeOf(level: Level): Wardrobe {
  const own = WARDROBE[level] ?? castle, pick = (name: string, spare: string) => (hasFigure(name) ? name : spare);
  return {
    place: own.place,
    runner: hasFigure(own.runner.figure) ? own.runner : castle.runner,
    head: pick(own.head, castle.head),
    body: pick(own.body, castle.body),
    hand: pick(own.hand, castle.hand),
    light: own.light,
    door: own.door,
    dust: own.dust,
  };
}
