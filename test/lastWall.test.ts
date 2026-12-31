import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { chooseSeconds } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import { loadCast } from '../src/game/cast.ts';
import { GAP, LANES, WALL_H } from '../src/game/layout.ts';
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

it.each(levels)('%s keeps every wall, arrow and coin as the runner stops', async (level) => {
  await stage.change(level);
  stage.calm = false;
  for (const hz of [30, 60, 144]) for (const ending of [0.05, 0.5, 0.99, 'pass', 'dodge', 'toss'] as const) {
    if (ending === 'toss' && level === 'storm') continue; // The Storm hand never lets go.
    const dt = 1 / hz;
    const run = new Run(2, level);
    const index = typeof ending === 'number' ? 0 : 1;
    run.walls[index]!.big = index === 1;
    const play = new Play(run, stage, {
      open() {}, hand() {}, settle() {}, impact() {}, done() { stage.pose(true, 0); }, abandoned() {},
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
    const scales = ahead.map(s => s.root.scale.y);
    const gate = (index + 1) * GAP;
    for (let frame = 0; frame <= 3 * hz; frame++) {
      const elapsed = frame ? dt : 0;
      play.update(elapsed);
      stage.render(elapsed);
      expect(stage.distance).toBeLessThan(gate);
      checkStanding(up);
      ahead.forEach((s, i) => {
        expect(s.root.visible).toBe(true);
        if (!frame) expect(s.root.scale.y).toBe(scales[i]);
        expect(s.fuse.visible).toBe(false);
        expect(s.sheets.every((sheet, j) => sheet.visible && sheet.material === papers[i]![j])).toBe(true);
        const wall = run.walls[s.index]!;
        expect(s.bigCoin.visible).toBe(wall.big);
        expect(s.coin.visible).toBe(!wall.big);
        expect((wall.big ? s.bigCoin : s.coin).position.x).toBe(LANES[wall.coin]);
      });
    }
    expect(play['phase']).toBe('over');
    checkStanding(ahead);
    expect(gate - stage.distance).toBeGreaterThanOrEqual(4);
    expect(gate - stage.distance).toBeLessThanOrEqual(14);
  }
  const giant = stage['giant'];
  expect(giant.root.scale.x).toBeCloseTo(10, 2);
  expect(giant.root.position.y).toBeCloseTo(17, 2);
  expect(giant['hands'][0]!.scale.x).toBe(1);
});

it('springs up one plain closed wall after the last scored gate', () => {
  for (const count of [1, 110]) {
    stage.reset(Array.from({ length: count }, () => ({ coin: 1 as const, big: false })));
    stage.calm = false;
    stage.distance = count * GAP + 2.4;
    stage.render(0);
    const wall = stage['sets'].find(s => s.index === count)!;
    expect(wall.root.visible).toBe(false);
    const stop = stage.finish(19.5)!;
    stage.render(0);
    expect(wall.root.scale.y).toBeLessThan(0.02);
    stage.render(0.05);
    expect(wall.root.scale.y).toBeGreaterThan(0.1);
    stage.distance = stop;
    for (let i = 0; i < 10; i++) stage.render(0.05);
    expect(standingWalls().map(s => s.index)).toEqual([count]);
    expect(wall.sheets.every(s => s.visible)).toBe(true);
    expect([wall.fuse, wall.coin, wall.bigCoin, ...wall.torn, ...wall.green, ...wall.shutters].every(o => !o.visible)).toBe(true);
    expect(wall.root.position.z).toBeCloseTo(-13.875);
  }
});

it('plants both feet, catches breath and stays still in reduced motion', () => {
  stage.calm = false;
  const stop = stage.finish(24)!;
  const runner = stage['runner'], bones = runner['joints'].skeleton.bones;
  const shoulder = () => bones[18]!.getWorldPosition(new THREE.Vector3()).y;
  const feet = () => [10, 16].flatMap(i => [-0.3, 0.12].map(z => {
    const foot = bones[i]!.localToWorld(new THREE.Vector3(0, -0.19, z));
    expect(foot.y).toBeCloseTo(0, 6);
    return foot.z - stage.distance;
  }));
  stage.distance = stop - 0.25;
  stage.render(1 / 30);
  const planted = feet();
  stage.distance = stop;
  const range = () => {
    const heights = [];
    for (let i = 0; i < 90; i++) {
      stage.render(1 / 30);
      heights.push(shoulder());
      feet().forEach((z, j) => expect(z).toBeCloseTo(planted[j]!, 6));
    }
    return Math.max(...heights) - Math.min(...heights);
  };
  const first = range();
  expect(first).toBeGreaterThan(0.01);
  expect(range()).toBeLessThan(first);
  stage.calm = true;
  expect(range()).toBeLessThan(1e-8);
});

it('drops every wall at the end of the lesson', () => {
  stage.reset([{ coin: 0, big: false }]);
  stage.render(0);
  expect(stage['sets'][0]!.root.visible).toBe(true);
  expect(stage.finish(24, true)).toBeNull();
  stage.render(0.3);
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

it.each(screens)('sees both eyes over a standing wall at %i x %i', async (width, height) => {
  Object.assign(stage['renderer'].domElement, { clientWidth: width, clientHeight: height });
  stage.resize();
  for (const level of levels) {
    await stage.change(level);
    for (const gap of [4, 9, 14]) {
      stage.reset(course);
      stage.calm = true;
      stage.pose(true, width > 900 ? 0.215 : 0);
      stage.distance = GAP - gap - 11;
      stage.distance = stage.finish(20)!;
      stage.render(1);
      expect(stage['hero']).toBe(1);
      const near = Math.min(1, (20 - gap) / 14.6);
      expect(stage['camera'].position.y).toBeCloseTo((width < height ? 6.6 : 5.6) - (1.5 - 2.1 * near));
      const wall = stage['sets'][0]!.root;
      expect(wall.position.z).toBe(-gap);
      expect(wall.visible).toBe(true);
      checkEyes(wall);
    }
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
