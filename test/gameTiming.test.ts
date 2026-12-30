import { describe, expect, it } from 'vitest';
import { Place } from '../src/game/place.ts';
import { Stage } from '../src/game/stage.ts';
import { stormCheerRise, jawStep } from '../src/game/timing.ts';

function jawAfter(target: number, fps: number, seconds = 0.1): number {
  let open = 0;
  for (let frame = 0; frame < fps * seconds; frame++) open = jawStep(open, target, 1 / fps);
  return open;
}

function flashes(fps: number): number {
  const dt = 1 / fps;
  let last = 0.6, since = 6, count = 0;
  for (let frame = 1; frame <= fps / 2; frame++) {
    const hop = 0.6 + (0.8 * frame) / fps;
    since += dt;
    if (stormCheerRise(hop, last, dt) && since > 5) { count++; since = 0; }
    last = hop;
  }
  return count;
}

describe('frame-rate independent picture timing', () => {
  it('moves the jaw the same amount in 0.1 seconds at 60 and 240 Hz', () => {
    expect(jawAfter(0.4, 240)).toBeCloseTo(jawAfter(0.4, 60), 8);
    expect(jawAfter(0.4, 60)).toBeGreaterThan(0.1);
    expect(jawStep(0.17, 0.4, 0)).toBe(0.17);
  });

  it('finds a rising cheer at 60, 144 and 240 Hz', () => {
    expect(flashes(60)).toBeGreaterThan(0);
    expect(flashes(144)).toBe(flashes(60));
    expect(flashes(240)).toBe(flashes(60));
  });

  it('starts the crowd at the same excitement as a fresh world', () => {
    const crowd = { burst: 1.4, excited: 0.8 };
    // The real reset of a place, without its pictures.
    const world = Object.assign(Object.create(Place.prototype), { crowd, rampart: { visible: true }, heat: 0, mood() {} });
    const stage = Object.assign(Object.create(Stage.prototype), {
      world, runner: { wear() {} }, hand: { root: { visible: true } },
      giant: { use() {}, calmDown() {} }, cracks: { visible: true }, ring: { visible: true },
      sets: [], bits: [], strokes: { clear() {} }, shade: { opacity: 1 },
    }) as Stage;

    stage.reset([]);

    expect(crowd).toEqual({ burst: 0, excited: 0 });
    expect(world.rampart.visible, 'the wall of the last run is still there').toBe(false);
  });
});