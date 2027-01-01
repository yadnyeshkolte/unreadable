import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { chooseSeconds } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import { loadCast } from '../src/game/cast.ts';
import { FOG_FRONT, GAP, LANES, WALL_H } from '../src/game/layout.ts';
import { Play } from '../src/game/play.ts';
import { Stage } from '../src/game/stage.ts';
import { BANKS } from '../src/game/storm.ts';

// Keep the actual models, geometry, camera and timeline. Skip painting pixels.
vi.mock('three', async (load) => ({
  ...await load<typeof import('three')>(),
  WebGLRenderer: class {
    shadowMap = {};
    domElement = { clientWidth: 1920, clientHeight: 1080 };
    setPixelRatio() {}
    setSize() {}
    getPixelRatio() { return 1; }
    compile() {}
    render(scene: THREE.Scene, camera: THREE.Camera) { scene.updateMatrixWorld(); camera.updateMatrixWorld(); }
    getClearColor() {}
    getClearAlpha() {}
    setClearColor() {}
    setRenderTarget() {}
  },
}));

const screens = [[1920, 1080], [1366, 768], [844, 390], [390, 844]] as const;
let stage: Stage;
beforeAll(async () => {
  const pen: object = new Proxy({}, { get: () => () => pen });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('fetch', (url: string) => new Response(readFileSync(new URL('../src/game/' + url.split('/').at(-1), import.meta.url))));
  await loadCast();
  stage = new Stage({ addEventListener() {} } as unknown as HTMLCanvasElement);
  stage.warm();
}, 20_000);
afterEach(() => stage.reset([]));
afterAll(() => vi.unstubAllGlobals());

const levels = ['castle', 'heist', 'storm'] as const;
const course = Array.from({ length: 8 }, (_, i) => ({ coin: 1 as const, big: i % 2 === 0 }));

function standingWalls() {
  return stage['sets'].filter(s => s.root.visible && s.root.position.z < 0 && s.root.scale.y === 1);
}

function checkStanding(walls: ReturnType<typeof standingWalls>) {
  for (const { root, index } of walls) {
    expect(root.visible).toBe(true);
    expect(root.position.z).toBe(stage.distance - (index + 1) * GAP);
    expect(root.position.y).toBe(0);
    expect(root.scale.y).toBe(1);
  }
}

it.each(levels)('%s tears each visible middle gate at the crossing and leaves the score alone', async (level) => {
  await stage.change(level);
  stage.calm = false;
  for (const hz of [30, 60, 144]) for (const ending of [0.05, 0.5, 0.99, 'pass', 'dodge', 'toss'] as const) {
    if (ending === 'toss' && level === 'storm') continue; // The Storm hand never lets go.
    const dt = 1 / hz;
    const run = new Run(2, level);
    const index = typeof ending === 'number' ? 0 : 1;
    run.walls[index]!.big = index === 1;
    const impact = vi.fn();
    const play = new Play(run, stage, {
      open() {}, hand() {}, settle() {}, impact, done() { stage.pose(true, 0); }, abandoned() {},
    });
    stage.pose(false, 0);
    play.update(1.1);
    if (typeof ending === 'number') {
      play.update(chooseSeconds(0, level) * ending);
      play['seconds'] = 0;
    } else {
      play.choose(ending === 'pass' ? 0 : 2);
      play['seconds'] = dt;
      const phase = ending === 'toss' ? 'toss' : 'pause';
      for (let i = 0; play['phase'] !== phase && i < 3 * hz; i++) {
        if (ending === 'dodge' && play.handTime >= 0.3) play.choose(play.way!);
        play.update(dt);
        stage.render(dt);
      }
      expect(play['phase']).toBe(phase);
    }

    stage.render(0);
    const ahead = stage['sets'].filter(s => s.root.visible && s.index >= index);
    const up = standingWalls().filter(s => s.index >= index);
    const front = ahead.find(s => s.index === index)!;
    expect(front.fuse.visible).toBe(index === 0);
    expect(up).toContain(front);
    const papers = ahead.map(s => s.sheets.map(sheet => sheet.material));
    const hidden = new Set<number>();
    const crossed = new Set<number>();
    const { points, streak } = run, rounds = structuredClone(run.rounds);
    impact.mockClear();
    for (let frame = 0; frame <= 3 * hz; frame++) {
      const elapsed = frame ? dt : 0;
      const before = stage.distance;
      play.update(elapsed);
      stage.render(elapsed);
      const mist = stage['world'].mist;
      const edge = -(76 - (76 - FOG_FRONT) * mist);
      ahead.forEach((s, i) => {
        const at = (s.index + 1) * GAP;
        const z = stage.distance - at;
        if (mist >= 0.6 && z < edge) hidden.add(s.index);
        if (hidden.has(s.index)) {
          expect(s.root.visible).toBe(false);
          expect(s.torn.some(t => t.visible)).toBe(false);
          return;
        }
        expect(s.fuse.visible).toBe(false);
        if (z < 0) {
          expect(s.root.visible).toBe(true);
          expect(s.root.position.z).toBe(z);
          expect(s.root.position.y).toBe(0);
          if (up.includes(s)) expect(s.root.scale.y).toBe(1);
          expect(s.sheets.every((sheet, j) => sheet.visible && sheet.material === papers[i]![j])).toBe(true);
          expect(s.torn.some(t => t.visible)).toBe(false);
        } else {
          if (before < at) {
            expect(Math.abs(stage.lane)).toBeLessThan(0.5);
            expect(s.root.visible).toBe(true);
            expect(stage['bits'].some(b => b.life > 0)).toBe(true);
            crossed.add(s.index);
          }
          expect(s.torn.every((t, j) => t.visible === (j === 1))).toBe(true);
          expect(s.sheets.every((sheet, j) => sheet.visible === (j !== 1))).toBe(true);
          if (z > 0.7) expect(s.root.position.y).toBeLessThan(0);
        }
      });
    }
    expect(play['phase']).toBe('over');
    expect(crossed.has(index)).toBe(true);
    if (ending === 0.99) expect(crossed.has(index + 1)).toBe(true);
    expect(stage['sets'].some(s => s.root.visible)).toBe(false);
    expect(run.points).toBe(points);
    expect(run.streak).toBe(streak);
    expect(run.rounds).toEqual(rounds);
    expect(impact).not.toHaveBeenCalled();
  }
  const giant = stage['giant'];
  expect(giant.root.scale.x).toBeCloseTo(10, 2);
  expect(giant.root.position.y).toBeCloseTo(17, 2);
  expect(giant['hands'][0]!.scale.x).toBe(1);
}, 15_000);

it('rolls mist in over 0.8 seconds and shrinks both coins over 0.2 seconds', async () => {
  await stage.change('castle');
  stage.reset(course);
  stage.calm = false;
  stage.burn(0, 0.5);
  stage.render(0);
  const world = stage['world'];
  const [near, far] = stage['sets'];
  const coins = [near!.bigCoin, far!.coin];
  expect(FOG_FRONT).toBe(30);
  expect(world.mist).toBe(0);
  expect(near!.fuse.visible).toBe(true);
  stage.finish();
  expect(near!.fuse.visible).toBe(false);
  for (let i = 0; i <= 16; i++) {
    stage.render(i ? 0.05 : 0);
    const t = i / 16;
    expect(world.mist).toBeCloseTo(t * t * (3 - 2 * t), 8);
    expect(near!.root.visible).toBe(true);
    expect(far!.root.visible).toBe(world.mist < 0.6);
    for (const coin of coins) {
      expect(coin.visible).toBe(i < 4);
      if (i === 2) expect(coin.scale.x).toBeCloseTo(0.5, 1);
      if (i >= 4) expect(coin.scale.x).toBe(0);
    }
  }
  stage.reset(course);
  expect(world.mist).toBe(0);
  stage.render(0);
  expect(coins.every(c => c.visible && c.scale.x > 0.9)).toBe(true);
  stage.calm = true;
  stage.finish();
  stage.render(0);
  expect(world.mist).toBe(1);
  expect(far!.root.visible).toBe(false);
  await stage.change('heist');
  expect(stage['world'].mist).toBe(0);
  await stage.change('castle');
  expect(stage['world'].mist).toBe(0);
});

it.each([false, true])('tears once, with a burst only in full motion (calm %s)', (calm) => {
  stage.reset(course);
  stage.calm = calm;
  stage.render(0);
  stage.finish();
  const stroke = vi.spyOn(stage['strokes'], 'add');
  const wall = stage['sets'][0]!;
  for (const z of [-0.01, 0, 0.01, 1]) {
    stage.distance = GAP + z;
    stage.render(1 / 60);
    expect(wall.torn[1]!.visible).toBe(z >= 0);
    expect(stroke.mock.calls.filter(([name]) => name === 'burst')).toHaveLength(!calm && z >= 0 ? 1 : 0);
  }
  stroke.mockRestore();
});

it('never builds another wall beyond the course', () => {
  stage.reset(course);
  stage.distance = course.length * GAP + 2.4;
  stage.render(0);
  stage.finish();
  for (let frame = 0; frame < 90; frame++) {
    stage.distance += 16 / 30;
    stage.render(1 / 30);
    expect(stage['sets'].some(s => s.root.visible && s.index >= course.length)).toBe(false);
  }
});

it('runs for five minutes without bringing back any walls', () => {
  stage.calm = false;
  const play = new Play(new Run(2), stage, {
    open() {}, hand() {}, settle() {}, impact() {}, done() { stage.pose(true, 0); }, abandoned() {},
  });
  play.update(1.1);
  play.update(1);
  play['seconds'] = 0;
  play.update(0);
  const start = stage.distance;
  const giant = stage['giant'].root;
  const sets = stage['sets'];
  let steps = 0;
  for (let i = 1; i <= 300 * 30; i++) {
    play.update(1 / 30);
    stage.render(1 / 30);
    if (i < 90) continue;
    expect(sets.some(s => s.root.visible)).toBe(false);
    if (i === 90) steps = stage['runner'].steps;
    expect(stage['world'].mist).toBe(1);
    expect(giant.position.z).toBe(-83);
  }
  expect(stage.distance - start).toBeCloseTo(300 * 16 + (19.5 / 2.8 - 16) * 0.25, 6);
  expect(stage['runner'].steps).toBeGreaterThan(steps + 300);
  expect(stage['runner']['joints'].skeleton.bones.every(b => b.matrixWorld.elements.every(Number.isFinite))).toBe(true);
  expect(giant.scale.x).toBeCloseTo(10);
  expect(giant.position.y).toBeCloseTo(17);
}, 20_000);

it('drops every wall at the end of the lesson', () => {
  stage.reset([{ coin: 0, big: false }]);
  stage.render(0);
  expect(stage['sets'][0]!.root.visible).toBe(true);
  stage.finish(true);
  stage.render(0.3);
  expect(stage['world'].mist).toBe(0);
  expect(stage['sets'].some(s => s.root.visible)).toBe(false);
});

function checkEyes(wall: THREE.Group) {
  const camera = stage['camera'];
  for (const eye of [0, 1]) {
    const target = stage['giant'].eyeAt(new THREE.Vector3(), eye);
    const screen = target.clone().project(camera);
    expect(Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z))).toBeLessThan(1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(screen.x, screen.y), camera);
    ray.far = camera.position.distanceTo(target);
    const crossing = ray.ray.at((wall.position.z - camera.position.z) / ray.ray.direction.z, new THREE.Vector3());
    expect(crossing.y).toBeGreaterThan(WALL_H);
    expect(ray.intersectObject(wall)).toHaveLength(0);
  }
}

it.each(screens)('uses the title camera even near a gate at %i x %i', async (width, height) => {
  Object.assign(stage['renderer'].domElement, { clientWidth: width, clientHeight: height });
  stage.resize();
  for (const level of levels) {
    await stage.change(level);
    stage.reset(course);
    stage.calm = true;
    stage.pose(true, width > 900 ? 0.215 : 0);
    stage.distance = GAP - 4;
    stage.finish();
    stage.render(1);
    expect(stage['hero']).toBe(1);
    expect(stage['camera'].position.y).toBeCloseTo(width < height ? 5.1 : 4.1);
    expect(stage['sets'][0]!.root.visible).toBe(true);
  }
});

it.each(screens)('keeps the broken Storm gate below both eyes at %i x %i', async (width, height) => {
  await stage.change('storm');
  Object.assign(stage['renderer'].domElement, { clientWidth: width, clientHeight: height });
  stage.resize();
  const walls = Array.from({ length: 6 }, () => ({ coin: 1 as const, big: true }));
  const sets = stage['sets'], giant = stage['giant'];
  const visible = () => sets.filter(s => s.root.visible).map(s => s.index);
  for (const [index, gate, way, shut] of [[0, 1, 2, 0], [1, 2, 0, 1], [2, 0, 1, 2]] as const) {
    stage.reset(walls);
    stage.calm = true;
    stage.pose(false, 0);
    stage.render(0);
    stage.calm = false;
    const at = (index + 1) * GAP;
    stage.lane = LANES[gate];
    stage.distance = at - 5.4;
    stage.leap = 0.55;
    stage.render(0);
    const wall = sets.find(s => s.index === index)!;
    const papers = wall.sheets.map(s => s.material);
    stage.burn(index, 1);
    stage.strike(index, gate, way, shut);
    stage.reach(1, 1, false);
    stage.render(0.1);
    expect(wall.green[way]!.visible && wall.shutters[shut]!.visible).toBe(true);
    stage.seize();
    stage.lift = 1.5;
    for (let i = 0; i < 11; i++) stage.render(0.05);
    const busy = gate === 0 ? 0 : 1;
    expect(giant['hands'][busy]!.visible).toBe(false);
    expect(giant['shoulders'].rotation.z).toBeCloseTo(busy === 0 ? 0.09 : -0.09);

    const up = standingWalls(), before = visible();
    stage.keep();
    stage.pose(true, width > 900 ? 0.215 : 0);
    for (let i = 0; i <= 80; i++) {
      stage.render(i === 0 ? 0 : 0.05);
      expect(stage['world'].mist).toBe(0);
      expect(visible()).toEqual(before);
      checkStanding(up);
      expect(stage.distance - wall.root.position.z).toBe(at);
      expect(wall.root.position.y).toBe(0);
      expect(wall.root.scale.y).toBe(1);
      expect(wall.torn.every((t, j) => t.visible === (j === gate))).toBe(true);
      expect(wall.sheets.every((s, j) => s.visible === (j !== gate) && s.material === papers[j])).toBe(true);
      expect([wall.fuse, wall.coin, wall.bigCoin, ...wall.green, ...wall.shutters].every(o => !o.visible)).toBe(true);
      expect(stage['hand'].root.visible).toBe(true);
    }

    // The forearm points through the torn paper and reaches behind it.
    const arm = stage['hand']['arm'];
    const wrist = arm.getWorldPosition(new THREE.Vector3());
    const along = new THREE.Vector3(0, 0, -1).transformDirection(arm.matrixWorld);
    expect(new THREE.Raycaster(wrist, along).intersectObject(wall.torn[gate]!).length).toBeGreaterThan(0);
    expect(new THREE.Box3().setFromObject(arm, true).min.z).toBeLessThan(wall.root.position.z);

    checkEyes(wall.root);

    stage.reset(walls);
    stage.render(0);
    expect(visible()).toEqual([0, 1]);
    expect(stage.handOnScreen).toBeNull();
    expect(giant.holding).toBe(false);
    expect(giant['hands'].every(h => h.visible)).toBe(true);
    expect(giant['shoulders'].rotation.z).toBe(0);
    expect(wall.sheets.every((s, i) => s.visible && s.material === papers[i])).toBe(true);
    expect(wall.bigCoin.visible).toBe(true);
    expect([...wall.torn, ...wall.green, ...wall.shutters, wall.fuse].every(o => !o.visible)).toBe(true);
  }
});

it('keeps every moving rock and icicle clear over the whole repeat, including the wrap', async () => {
  await stage.change('storm');
  const banks: THREE.InstancedMesh[] = [];
  stage['world'].root.traverse((o) => {
    if (o instanceof THREE.InstancedMesh && o.renderOrder === 5 && o.count === 5) banks.push(o);
  });
  expect(banks).toHaveLength(2);
  // The fingertips, elbows and shoulders at their largest, including the tilt during a grab.
  for (const [front, width] of [[-53, 25], [-62, 31], [-71, 41]] as const) for (const bank of banks) {
    const p = bank.geometry.getAttribute('position');
    let clearance = Infinity;
    for (let j = 0; j < p.count; j += 3) {
      const centre = p.getX(j) < 0 ? BANKS.left : BANKS.right;
      const x = Math.min(Math.abs(p.getX(j)), Math.abs(p.getX(j + 1)), Math.abs(p.getX(j + 2)));
      const z = Math.min(p.getZ(j), p.getZ(j + 1), p.getZ(j + 2));
      // The bank only widens with distance. The tightest fit is when the first corner crosses this plane.
      const out = BANKS.out * THREE.MathUtils.smoothstep(centre + z - front, BANKS.start, BANKS.full);
      clearance = Math.min(clearance, x + out - width);
    }
    expect(clearance).toBeGreaterThan(0);
  }
});
