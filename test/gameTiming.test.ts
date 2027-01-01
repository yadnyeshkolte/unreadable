import { describe, expect, it } from 'vitest';
import { chooseSeconds, GAME, PICTURES } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import { GAP } from '../src/game/layout.ts';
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
    const world = Object.assign(Object.create(Place.prototype), { crowd, heat: 0, mood() {}, rolled: { value: 1 }, bank: { visible: true } });
    const stage = Object.assign(Object.create(Stage.prototype), {
      world, runner: { wear() {} }, hand: { root: { visible: true } },
      giant: { use() {}, calmDown() {} }, cracks: { visible: true }, ring: { visible: true },
      sets: [], bits: [], strokes: { clear() {} }, shade: { opacity: 1 },
    }) as Stage;

    stage.reset([]);

    expect(crowd).toEqual({ burst: 0, excited: 0 });
    expect(world.mist).toBe(0);
    expect(world.bank.visible).toBe(false);
  });

  it('keeps only the quiet part of the fog when nothing may move', () => {
    const fog = { visible: true, children: [{ visible: true }, { visible: true }, { visible: true }] };
    const world = Object.assign(Object.create(Place.prototype), {
      crowd: { burst: 0, excited: 0 }, heat: 0, blend: 1, bank: fog, cloud: { visible: true }, slide() {},
      look: { motes: { fall: [1, 1] } }, motes: { uFire: { value: 0 }, uDrop: { value: 0 }, uAlong: { value: 0 } },
    }) as Place;

    world.update(1 / 60, 5, true);
    expect(fog.children.map((part) => part.visible)).toEqual([true, false, false]);

    world.update(1 / 60, 6, false);
    expect(fog.children.map((part) => part.visible)).toEqual([true, true, true]);
  });
});

/** Play straight through the gates, dodging every hand. */
function approach(wall: number, level: 'castle' | 'heist' | 'storm') {
  const stage = new Proxy({
    distance: 0, lane: 0, leap: 0, calm: true,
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

function checkSpeed(play: Play, stage: Stage, hz: number, speed: number) {
  const { points, streak, rounds } = play.run;
  const saved = rounds.slice();
  for (let frame = 0; frame <= hz / 2; frame++) {
    const before = stage.distance;
    play.update(1 / hz);
    const next = (stage.distance - before) * hz;
    expect(Math.abs(next - speed)).toBeLessThan(30 / hz);
    expect(Math.abs(next - 16)).toBeLessThanOrEqual(Math.abs(speed - 16) + 1e-8);
    speed = next;
  }
  expect(speed).toBeCloseTo(16, 7);
  const before = stage.distance;
  play.update(10);
  expect(stage.distance - before).toBeCloseTo(160, 8);
  expect(stage.lane).toBe(0);
  expect(stage.leap).toBe(0);
  expect(play.run.points).toBe(points);
  expect(play.run.streak).toBe(streak);
  expect(play.run.rounds).toEqual(saved);
}

describe.each([30, 60, 144])('the end of a run at %i Hz', (hz) => {
  describe.each(['castle', 'heist', 'storm'] as const)('%s', (level) => {
    it('eases from the approach speed anywhere up to the brink', () => {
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
        checkSpeed(play, stage, hz, speed);
      }
    });

    const endings = ['dash', 'pause', 'lunge', 'roll', 'hold', 'toss', 'miss'] as const;
    it.each(endings.filter(p => level !== 'storm' || p !== 'toss'))('runs out of time during %s', (ending) => {
      const phase = ending === 'miss' ? 'lunge' : ending;
      const { play, stage } = approach(0, level);
      const pass = phase === 'dash' || phase === 'pause';
      const dodge = phase === 'roll';
      const held = !pass && !dodge && level === 'storm';
      if (ending === 'miss') play.update(chooseSeconds(0, level));
      else play.choose(pass ? 0 : 2);
      if (dodge) {
        play.update(0.3);
        play.choose(play.way!);
      }
      for (let i = 0; play['phase'] !== phase && i < 3 * hz; i++) play.update(1 / hz);
      expect(play['phase']).toBe(phase);
      play['seconds'] = 0.5 / hz;
      const end = held ? 'kept' : 'over';
      let speed = 0;
      for (let i = 0; play['phase'] !== end && i < hz * 3; i++) {
        const before = stage.distance;
        play.update(1 / hz);
        speed = (stage.distance - before) * hz;
      }
      expect(play['phase']).toBe(end);
      const outcome = pass ? 'escaped' : dodge ? 'dodged' : ending === 'miss' ? 'froze' : 'caught';
      expect(play.run.rounds[0]!.outcome).toBe(outcome);
      if (held) {
        expect(speed).toBe(0);
        play.update(10);
        expect(stage.distance).toBeCloseTo(GAP - 5.4);
        return;
      }
      expect(speed).toBeCloseTo(pass || dodge ? 24 : 19.5, 1);
      checkSpeed(play, stage, hz, speed);
    });

    it('carries the passage speed through the first frame of the next approach', () => {
      const { play, stage } = approach(1, level);
      play['seconds'] = 0.5 / hz;
      const before = stage.distance;
      play.update(1 / hz);
      const speed = (stage.distance - before) * hz;
      expect(speed).toBeLessThanOrEqual(24);
      expect(speed).toBeGreaterThan(23.8);
      checkSpeed(play, stage, hz, speed);
    });

    it('runs on when the course runs out first', () => {
      const { play, stage } = approach(GAME.rounds, level);
      expect(play.run.done).toBe(true);
      expect(play.secondsLeft).toBeGreaterThan(0);
      checkSpeed(play, stage, hz, 24);
    });
  });
});
