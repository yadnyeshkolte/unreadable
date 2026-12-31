import { describe, expect, it } from 'vitest';
import { Run } from '../src/engine/run.ts';
import type { Gate } from '../src/engine/types.ts';
import { stopAt } from '../src/game/layout.ts';
import { Play, type PlayEvents } from '../src/game/play.ts';
import type { Stage } from '../src/game/stage.ts';

const LANES = [-3.5, 0, 3.5] as const;
const WALL = 27;
const quiet: PlayEvents = { open() {}, hand() {}, settle() {}, impact() {}, done() {}, abandoned() {} };

function surface(calm = false) {
  let resetWith: readonly unknown[] | undefined;
  const values = new Proxy({
    distance: 0,
    lane: 0,
    leap: 0,
    lift: 0,
    roll: 0,
    flip: 0,
    calm,
    slow: false,
    frozen: false,
    finish(speed: number) { return stopAt(Number(values.distance), speed); },
    reset(walls: readonly unknown[]) { resetWith = walls; },
  } as Record<string, unknown>, {
    get: (target, key: string) => key in target ? target[key] : () => {},
  });
  return {
    stage: values as unknown as Stage,
    values,
    resetWith: () => resetWith,
  };
}

function advance(play: Play, seconds: number, step: number): void {
  while (seconds > 1e-10) {
    const dt = Math.min(step, seconds);
    play.update(dt);
    seconds -= dt;
  }
}

function firstClearSeed(): number {
  for (let seed = 1; seed <= 100; seed++) {
    const mock = surface();
    const play = new Play(new Run(seed), mock.stage, quiet);
    advance(play, 1.1, 1 / 30);
    play.choose(2);
    if (play.way === null) return seed;
  }
  throw new Error('No fixed seed gave a clear first dash');
}

function dashAt(seed: number, step: number) {
  const mock = surface();
  const play = new Play(new Run(seed), mock.stage, quiet);
  advance(play, 1.1, step);
  expect(play.choosing).toBe(true);
  play.choose(2);
  expect(play.way).toBeNull();
  advance(play, 1 / 15, step);
  return { lane: mock.stage.lane, leap: mock.stage.leap, lift: mock.stage.lift };
}

type Snapshot = { distance: number; lane: number; leap: number; lift: number; roll: number; flip: number };
const snapshot = (stage: Stage): Snapshot => ({
  distance: stage.distance,
  lane: stage.lane,
  leap: stage.leap,
  lift: stage.lift,
  roll: stage.roll,
  flip: stage.flip,
});

/** `careless` never dodges at every third wall, and is thrown over it. */
function fullRun(seed: number, step: number, careless = false, calm = false) {
  const mock = surface(calm);
  let finished = false;
  const openings: Snapshot[] = [];
  const impacts: { outcome: string; distance: number; lane: number; expectedLane: number }[] = [];
  const distances: number[] = [];
  const green = new Map<number, Gate>();
  const thrown: number[] = [];
  const events: PlayEvents = {
    ...quiet,
    open: () => openings.push(snapshot(mock.stage)),
    impact: (run, reveal) => {
      const wall = run.index - 1;
      const gate = reveal.round.outcome === 'dodged' ? green.get(wall) : reveal.round.choice;
      impacts.push({
        outcome: reveal.round.outcome,
        distance: mock.stage.distance,
        lane: mock.stage.lane,
        expectedLane: LANES[gate as Gate],
      });
    },
    settle: (run, reveal) => { if (reveal.round.outcome === 'caught') thrown.push(run.index - 1); },
    done: () => { finished = true; },
  };
  const play = new Play(new Run(seed), mock.stage, events);

  for (let i = 0; i < 100_000 && !finished; i++) {
    if (play.choosing) play.choose(play.run.index === 0 ? 2 : 0);
    if (play.way !== null) {
      green.set(play.run.index, play.way);
      if (play.handTime >= 0.3 && !(careless && play.run.index % 3 === 1)) play.choose(play.way);
    }
    play.update(step);
    distances.push(mock.stage.distance);
  }
  expect(finished).toBe(true);

  const atFinish = snapshot(mock.stage);
  advance(play, 3, step);
  return {
    openings,
    impacts,
    distances,
    thrown,
    atFinish,
    afterRun: snapshot(mock.stage),
  };
}

function calmGrab(step: number) {
  for (let seed = 1; seed <= 100; seed++) {
    const mock = surface(true);
    let caught = false;
    let nextWall = false;
    const events: PlayEvents = {
      ...quiet,
      settle: (_run, reveal) => { if (reveal.round.outcome === 'caught') caught = true; },
      open: (run) => { if (run.index > 0) nextWall = true; },
    };
    const play = new Play(new Run(seed), mock.stage, events);
    advance(play, 1.1, step);
    play.choose(0);
    if (play.way === null) continue;

    const trace: Snapshot[] = [];
    for (let i = 0; i < 1000 && !nextWall; i++) {
      play.update(step);
      if (caught) trace.push(snapshot(mock.stage));
    }
    expect(nextWall).toBe(true);
    expect(trace.length).toBeGreaterThan(10);
    expect(trace.every((frame) => frame.roll === 0 && frame.flip === 0)).toBe(true);
    const held = trace.filter((frame) => frame.distance === trace[0]!.distance);
    expect(held.length).toBeGreaterThan(5);
    expect(held.every((frame) => frame.lift === 0)).toBe(true);
    const lanes = trace.map((frame) => frame.lane);
    expect(Math.max(...lanes) - Math.min(...lanes)).toBeLessThan(1e-9);
    return;
  }
  throw new Error('No fixed seed gave a first-wall grab');
}

describe('the way the runner moves', () => {
  const seed = firstClearSeed();
  const slow = fullRun(seed, 1 / 30), fast = fullRun(seed, 1 / 144);

  it('starts behind the line and is at the first wall when the choice begins', () => {
    const start = surface();
    const play = new Play(new Run(seed), start.stage, quiet);
    expect(start.resetWith()).toBe(play.run.walls);
    expect(start.stage.distance).toBe(-9);
    play.update(0.55);
    expect(start.stage.distance).toBeCloseTo(-4.5, 10);
    play.update(0.55);
    expect(play.choosing).toBe(true);
    expect(start.stage.distance).toBeCloseTo(0, 10);
  });

  it('looks the same on a slow and on a fast screen', () => {
    const at30 = dashAt(seed, 1 / 30), at144 = dashAt(seed, 1 / 144);
    expect(at30.lane).toBeGreaterThan(0.5);
    expect(at30.lane).toBeCloseTo(at144.lane, 9);
    expect(at30.leap).toBeCloseTo(at144.leap, 9);
    expect(at30.lift).toBeCloseTo(at144.lift, 9);
    for (const { distances, afterRun, atFinish } of [slow, fast]) {
      expect(distances[0]).toBeLessThan(0);
      expect(afterRun.distance).toBeGreaterThan(atFinish.distance);
      const gap = (Math.floor(atFinish.distance / WALL) + 1) * WALL - afterRun.distance;
      expect(gap).toBeGreaterThanOrEqual(4);
      expect(gap).toBeLessThanOrEqual(14);
    }
    expect(slow.afterRun.lane).toBeCloseTo(fast.afterRun.lane, 1);
  });

  it('goes through the chosen gate, and through the green one after a dodge', () => {
    expect(slow.impacts.length).toBeGreaterThan(10);
    expect(slow.impacts.some((i) => i.outcome === 'dodged')).toBe(true);
    for (const impact of slow.impacts) {
      expect(impact.lane).toBeCloseTo(impact.expectedLane, 10);
      expect(impact.distance).toBeCloseTo(Math.round(impact.distance / WALL) * WALL - 0.6, 8);
    }
  });

  it('never runs backwards', () => {
    for (const { distances } of [slow, fast]) expect(distances.findIndex((d, i) => i > 0 && d < distances[i - 1]! - 1e-9)).toBe(-1);
  });

  it('stands on the ground again when the next wall begins', () => {
    for (const { lift, roll, flip } of slow.openings) expect([lift, roll, flip]).toEqual([0, 0, 0]);
  });

  it('throws a caught runner over the wall and onto the ground, wild or calm', () => {
    for (const calm of [false, true]) {
      const { openings, distances, thrown } = fullRun(seed, 1 / 30, true, calm);
      expect(thrown.length).toBeGreaterThan(3);
      for (const wall of thrown) {
        const next = openings[wall + 1];
        if (!next) continue;
        expect(next.distance).toBeCloseTo((wall + 1) * WALL + 2.4, 8);
        expect([next.lift, next.roll, next.flip]).toEqual([0, 0, 0]);
      }
      expect(distances.findIndex((d, i) => i > 0 && d < distances[i - 1]! - 1e-9)).toBe(-1);
    }
  });

  it('stops in the middle and lands when the time is up', () => {
    const { afterRun } = slow;
    expect(Math.abs(afterRun.lane)).toBeLessThan(0.1);
    expect([afterRun.leap, afterRun.lift, afterRun.roll, afterRun.flip]).toEqual([0, 0, 0, 0]);
  });

  it('does not shake, roll or flip a caught runner when somebody asked for less motion', () => {
    calmGrab(1 / 30);
    calmGrab(1 / 144);
  });
});
