import { describe, expect, it } from 'vitest';
import { chooseSeconds, GAME, PICTURES } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import { GAP, stopAt } from '../src/game/layout.ts';
import { Play } from '../src/game/play.ts';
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
    const world = Object.assign(Object.create(Place.prototype), { crowd, heat: 0, mood() {} });
    const stage = Object.assign(Object.create(Stage.prototype), {
      world, runner: { wear() {} }, hand: { root: { visible: true } },
      giant: { use() {}, calmDown() {} }, cracks: { visible: true }, ring: { visible: true },
      sets: [], bits: [], strokes: { clear() {} }, shade: { opacity: 1 },
    }) as Stage;

    stage.reset([]);

    expect(crowd).toEqual({ burst: 0, excited: 0 });
  });
});

/** Play straight through the gates, dodging every hand. */
function approach(wall: number, level: 'castle' | 'heist' | 'storm') {
  const stage = new Proxy({
    distance: 0, lane: 0, leap: 0, calm: true,
    finish: (speed: number) => stopAt(stage.distance, speed),
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as Stage;
  const play = new Play(new Run(2, level), stage, {
    open() {}, hand() {}, settle() {}, impact() {}, done() {}, abandoned() {},
  });
  play.update(1.1);
  for (let i = 0; i < wall; i++) {
    play.choose(0);
    if (play.way !== null) {
      play.update(0.25);
      play.choose(play.way!);
      play.update(PICTURES.dodge);
    } else play.update(PICTURES.dash);
    play.update(PICTURES.pause);
  }
  return { play, stage };
}

function checkStop(play: Play, stage: Stage, hz: number, speed: number) {
  const gate = (Math.floor(stage.distance / GAP) + 1) * GAP;
  for (let frame = 0; frame < 3 * hz; frame++) {
    const before = stage.distance;
    play.update(1 / hz);
    const next = (stage.distance - before) * hz;
    expect(next).toBeGreaterThanOrEqual(0);
    expect(next).toBeLessThanOrEqual(speed + 1e-8);
    expect(stage.distance).toBeLessThan(gate);
    speed = next;
    if (speed === 0) break;
  }
  expect(speed).toBe(0);
  const stop = stage.distance;
  expect(gate - stop).toBeGreaterThanOrEqual(4);
  expect(gate - stop).toBeLessThanOrEqual(14);
  play.update(10);
  expect(stage.distance).toBe(stop);
  expect(stage.lane).toBe(0);
  expect(stage.leap).toBe(0);
}

it('stops at the very next wall, including at a crossing and with no room to brake', () => {
  const at = 7 * GAP;
  expect(stopAt(at - 0.01, 24)).toBe(at - 0.01);
  expect(stopAt(at, 24)).toBeCloseTo(at + 24 * 0.55);
  expect(stopAt(at + 0.01, 8)).toBe(at + GAP - 14);
  expect(stopAt(at - 7.5, 22)).toBe(at - 4);
});

describe.each([30, 60, 144])('the end of a run at %i Hz', (hz) => {
  describe.each(['castle', 'heist', 'storm'] as const)('%s', (level) => {
    it('brakes from the approach speed all the way up to the brink', () => {
      for (const index of [0, 42]) for (let i = 1; i <= 20; i++) {
        const { play, stage } = approach(index, level);
        const time = chooseSeconds(index, level);
        const gate = (index + 1) * GAP;
        const speed = (gate - 7.5 - stage.distance) / time;
        play.update(time * i / 20 - 1 / hz - 1e-9);
        const before = stage.distance;
        play['seconds'] = 1 / hz;
        play.update(1 / hz);
        expect(play['phase']).toBe('over');
        expect((stage.distance - before) * hz).toBeCloseTo(speed, 7);
        const gap = Math.max(4, Math.min(14, gate - stage.distance - speed * 0.55));
        checkStop(play, stage, hz, speed);
        expect(stage.distance).toBeCloseTo(gate - gap, 8);
      }
    });

    it.each(['pass', 'dodge', 'grab'] as const)('keeps the landing speed after a %s', (ending) => {
      const { play, stage } = approach(0, level);
      play.choose(ending === 'pass' ? 0 : 2);
      play['seconds'] = 0.01;
      if (ending === 'dodge') {
        play.update(0.3);
        play.choose(play.way!);
      }
      const held = ending === 'grab' && level === 'storm';
      const phase = held ? 'kept' : 'over';
      let speed = 0;
      for (let i = 0; play['phase'] !== phase && i < hz * 3; i++) {
        const before = stage.distance;
        play.update(1 / hz);
        speed = (stage.distance - before) * hz;
      }
      expect(play['phase']).toBe(phase);
      expect(play.run.rounds[0]!.outcome).toBe({ pass: 'escaped', dodge: 'dodged', grab: 'caught' }[ending]);
      if (held) {
        expect(speed).toBe(0);
        play.update(10);
        expect(stage.distance).toBeCloseTo(GAP - 5.4);
        return;
      }
      // The toss can end partway through a frame, leaving time to brake.
      const landing = ending === 'grab' ? 19.5 : 24;
      expect(speed).toBeLessThanOrEqual(landing + 1e-8);
      expect(speed).toBeGreaterThan(landing - landing / (1.1 * hz));
      checkStop(play, stage, hz, speed);
    });

    it('carries the passage speed into braking within the first frame of the next approach', () => {
      const { play, stage } = approach(1, level);
      play['seconds'] = 0.5 / hz;
      const before = stage.distance;
      play.update(1 / hz);
      const speed = (stage.distance - before) * hz;
      expect(speed).toBeLessThanOrEqual(24);
      expect(speed).toBeGreaterThan(23.8);
      checkStop(play, stage, hz, speed);
    });

    it('stops at the first spare wall when the course runs out first', () => {
      const { play, stage } = approach(GAME.rounds, level);
      expect(play.run.done).toBe(true);
      expect(play.secondsLeft).toBeGreaterThan(0);
      checkStop(play, stage, hz, 24);
      expect(stage.distance).toBeCloseTo(GAME.rounds * GAP + 1.56 + 24 * 0.55, 8);
    });
  });
});
