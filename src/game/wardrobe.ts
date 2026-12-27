import type { Level } from '../engine/types.ts';
import { hasFigure, type Cloth } from './cast.ts';
import type { Place } from './place.ts';
import type { Light } from './scout.ts';
import { World } from './world.ts';

/** What the runner wears. Every runner has the same bones, so they all run, dive and get caught in the same way. */
export interface Outfit {
  figure: string;
  /** The loose cloth that grows with the streak. */
  ribbon: Cloth;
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
}

const castle: Wardrobe = { place: () => new World(), runner: { figure: 'ninja', ribbon: 'silk' }, head: 'head', body: 'body', hand: 'hand', light: 'fire' };
const heist: Wardrobe = { place: () => new World(), runner: { figure: 'thief', ribbon: 'amber' }, head: 'constable', body: 'constable-body', hand: 'constable-hand', light: 'lamp' };

const storm: Wardrobe = { place: () => new World(), runner: { figure: 'stormer', ribbon: 'gale' }, head: 'rime', body: 'rime-body', hand: 'rime-hand', light: 'ice' };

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
  };
}
