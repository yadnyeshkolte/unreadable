import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { loadCast } from '../src/game/cast.ts';
import { GAP, LANES, WALL_W } from '../src/game/layout.ts';
import { RIM } from '../src/game/rampart.ts';
import { Stage } from '../src/game/stage.ts';
import { BANKS } from '../src/game/storm.ts';
import { rampartRise } from '../src/game/timing.ts';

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

it('rises in half a second with a small overshoot, at any frame rate', () => {
  expect(rampartRise(0)).toBe(0);
  expect(rampartRise(0.1)).toBeGreaterThan(0.5);
  expect(rampartRise(0.3)).toBeGreaterThan(1);
  expect(rampartRise(0.5)).toBe(1);
  expect(rampartRise(2)).toBe(1);
  stage.calm = false;
  for (const hz of [30, 60, 144]) {
    stage.reset([]);
    stage.finish();
    for (let i = 0; i < hz / 6; i++) stage.render(1 / hz);
    const giant = stage['giant'].root;
    const top = stage['world'].rampart.getWorldPosition(new THREE.Vector3()).y;
    const up = rampartRise(1 / 6);
    expect(top).toBeCloseTo((giant.position.y + RIM.y * giant.scale.y) * up - stage['world'].rampart.below * (1 - up), 7);
  }
});

it.each(['castle', 'heist', 'storm'] as const)('%s covers the chin throughout the end card and clears on reset', async (level) => {
  await stage.change(level);
  const wall = stage['world'].rampart, giant = stage['giant'].root;
  expect(wall.visible).toBe(false);
  expect(wall.children).toHaveLength(2);
  const triangles = wall.children.reduce((sum, layer) => {
    const g = (layer as THREE.Mesh).geometry;
    return sum + (g.index ?? g.getAttribute('position')).count / 3;
  }, 0);
  expect(triangles).toBeLessThan(2500);
  const ray = new THREE.Raycaster(), box = new THREE.Box3();
  for (const [width, height] of screens) {
    Object.assign(stage['renderer'].domElement, { clientWidth: width, clientHeight: height });
    stage.resize();
    stage.reset([]);
    stage.calm = true;
    stage.pose(false, 0);
    if (level === 'storm') {
      stage.distance = GAP - 5.4;
      stage.strike(0, 1, null, null);
      stage.seize();
      stage.keep();
    } else stage.finish();
    stage.render(0);
    expect(wall.visible).toBe(true);
    expect(wall.position.y).toBeCloseTo(RIM.y);
    expect(wall.position.z).toBeCloseTo(RIM.z);
    stage.calm = false;
    stage.pose(true, width > 900 ? 0.215 : 0);
    for (let i = 0; i < 40; i++) {
      box.setFromObject(wall, true);
      expect(box.min.y).toBeLessThan(0);
      expect(box.max.x).toBeGreaterThan(WALL_W);
      expect(box.min.x).toBeLessThan(-WALL_W);
      const chin = giant.localToWorld(new THREE.Vector3(0, -1.5, 1));
      const camera = stage['camera'], screen = chin.clone().project(camera);
      expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThan(1);
      ray.setFromCamera(new THREE.Vector2(screen.x, screen.y), camera);
      ray.far = camera.position.distanceTo(chin);
      expect(ray.intersectObject(wall).length).toBeGreaterThan(0);
      stage.render(0.05);
    }
    // The palm meets the roof or coping. At least one finger curls down in front of it.
    const hand = stage['giant']['hands'][0]!.children[0] as THREE.Mesh;
    const p = hand.geometry.getAttribute('position'), v = new THREE.Vector3();
    const rim = wall.getWorldPosition(new THREE.Vector3());
    let touches = false, hooks = false;
    ray.far = Infinity;
    for (let i = 0; i < p.count && !(touches && hooks); i++) {
      if (p.getX(i) > 0.55) continue; // Leave out the thumb.
      v.fromBufferAttribute(p, i).applyMatrix4(hand.matrixWorld);
      if (v.z > rim.z && v.y < rim.y) hooks = true;
      if (v.y > rim.y) continue;
      ray.set(v, new THREE.Vector3(0, -1, 0));
      ray.ray.origin.y = rim.y + 1;
      if (ray.intersectObject(wall).some((hit) => hit.point.y >= v.y)) touches = true;
    }
    expect(touches).toBe(true);
    expect(hooks).toBe(true);
    stage.reset([]);
    stage.calm = true;
    stage.render(0);
    expect(wall.visible).toBe(false);
    expect(giant.scale.x).toBe(10);
    expect(giant.position.y).toBe(17);
    expect(stage['giant']['hands'][0]!.scale.x).toBe(1);
    stage.finish(true);
    stage.render(0.05);
    expect(wall.visible).toBe(false);
  }
}, 15_000);

it.each(['castle', 'heist'] as const)('%s leaves the face clear and the fingers above the street', async (level) => {
  await stage.change(level);
  const camera = stage['camera'], giant = stage['giant'], wall = stage['world'].rampart;
  const v = new THREE.Vector3(), rim = new THREE.Vector3();
  for (const [width, height] of screens) {
    Object.assign(stage['renderer'].domElement, { clientWidth: width, clientHeight: height });
    stage.resize();
    stage.reset([]);
    stage.pose(false, 0);
    stage.calm = true;
    stage.finish();
    stage.render(0);
    stage.calm = false;
    stage.pose(true, width > 900 ? 0.215 : 0);
    let hang = 0, gap = Infinity, clearance = Infinity;
    for (let i = 0; i < 36; i++) {
      wall.getWorldPosition(rim);
      const top = v.copy(rim).project(camera).y, foot = v.copy(rim).setY(0).project(camera).y;
      for (const hand of giant['hands']) {
        const glove = hand.children[0] as THREE.Mesh, p = glove.geometry.getAttribute('position');
        const side = Math.sign(hand.position.x);
        const cheek = v.set(side * 1.05, -0.5, 1).applyMatrix4(giant.root.matrixWorld).project(camera).x;
        for (let j = 0; j < p.count; j++) {
          v.fromBufferAttribute(p, j).applyMatrix4(glove.matrixWorld);
          if (v.z < rim.z) continue;
          // The gas lamps stand inside the houses. In the castle the roof slopes up from the gallery.
          const x = Math.abs(v.x);
          if (level === 'heist') clearance = Math.min(clearance, 7.26 - x);
          else if (x > 6.3) clearance = Math.min(clearance, v.y - Math.max(4.85, 5.28 + (x - 8) * 0.55));
          v.project(camera);
          gap = Math.min(gap, side * (v.x - cheek) * width / 2);
          hang = Math.max(hang, (top - v.y) / (top - foot));
        }
      }
      stage.render(0.05);
    }
    expect(gap).toBeGreaterThan(0);
    expect(clearance).toBeGreaterThan(0);
    expect(hang).toBeGreaterThan(0.1);
    expect(hang).toBeLessThan(1 / 3);
  }
});

it('hides the whole end of the Storm arm inside the moving shoulder from the catch onwards', async () => {
  await stage.change('storm');
  const hand = stage['hand'], sleeve = hand['longSleeve']!, shoulder = stage['giant']['shoulders'];
  const p = hand['sleeve']!.geometry.getAttribute('position'), cap: number[] = [];
  const v = new THREE.Vector3(), screen = new THREE.Vector2(), ray = new THREE.Raycaster();
  // The last full ring and rounded cap of the original sleeve.
  for (let i = 0; i < p.count; i++) if (p.getZ(i) <= -16.2) cap.push(i);
  expect(cap.length).toBeGreaterThan(8);
  // Compare the projected width of the arm just past the cuff with its width at the shoulder.
  const forearm: number[] = [];
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) + 4.2) < 0.2) forearm.push(i);
  const bounds = new THREE.Box3(), span = new THREE.Box3();
  const widthOf = (vertices: number[]) => {
    span.makeEmpty();
    for (const i of vertices) span.expandByPoint(sleeve.getVertexPosition(i, v).applyMatrix4(sleeve.matrixWorld).project(stage['camera']));
    return span.max.x - span.min.x;
  };
  let margin = Infinity, taper = 0;
  for (const [width, height] of screens) for (const gate of [0, 1, 2] as const) {
    Object.assign(stage['renderer'].domElement, { clientWidth: width, clientHeight: height });
    stage.resize();
    stage.reset([]);
    stage.calm = true;
    stage.pose(false, 0);
    stage.render(0);
    stage.calm = false;
    stage.lane = LANES[gate];
    stage.distance = GAP - 5.4;
    stage.leap = 0.55;
    stage.strike(0, gate, null, null);
    stage.reach(1, 1, false);
    stage.render(0.1);
    expect(sleeve.visible).toBe(false);
    stage.seize();
    for (let frame = 0; frame < 80; frame++) {
      stage.lift = Math.min(1, frame / 3) * 1.5;
      if (frame === 11) stage.keep();
      if (frame === 37) stage.pose(true, width > 900 ? 0.215 : 0);
      stage.render(0.05);
      // Sample the catch, hoist, falling gates, camera move and settled card.
      if (![0, 1, 3, 10, 11, 13, 16, 19, 21, 36, 37, 39, 42, 46, 53, 79].includes(frame)) continue;
      expect(sleeve.visible && hand.root.visible).toBe(true);
      expect(hand['sleeve']!.visible).toBe(false);
      taper = Math.max(taper, widthOf(cap) / widthOf(forearm));
      // Cast through the corners of a box enclosing the entire deformed cap.
      bounds.makeEmpty();
      for (const j of cap) bounds.expandByPoint(sleeve.getVertexPosition(j, v).applyMatrix4(sleeve.matrixWorld));
      // A projection alone would also pass for a sleeve sticking out behind the giant.
      const joint = shoulder.localToWorld(v.set(gate === 0 ? -2.05 : 2.05, -1.6, -0.85));
      expect(bounds.getCenter(new THREE.Vector3()).distanceTo(joint)).toBeLessThan(stage['giant'].root.scale.x * 0.5);
      const { min, max } = bounds;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        v.set(x, y, z);
        const camera = stage['camera'], distance = camera.position.distanceTo(v);
        v.project(camera);
        ray.setFromCamera(screen.set(v.x, v.y), camera);
        const hit = ray.intersectObject(shoulder.children[0]!)[0];
        margin = Math.min(margin, distance - (hit?.distance ?? Infinity));
      }
    }
  }
  expect(margin).toBeGreaterThan(5);
  expect(taper).toBeGreaterThan(0);
  expect(taper).toBeLessThan(0.25);
}, 15_000);

it('keeps the Storm sleeve behind the wall from either side, then puts it away', async () => {
  await stage.change('storm');
  stage.calm = true;
  for (const gate of [0, 1, 2] as const) {
    stage.reset([]);
    stage.lane = LANES[gate];
    stage.distance = GAP - 5.4;
    stage.strike(0, gate, null, null);
    stage.seize();
    stage.render(0.1);
    stage.keep();
    stage.render(0.05);
    const wall = stage['world'].rampart, arm = new THREE.Box3();
    stage['hand'].root.traverseVisible((m) => { if (m instanceof THREE.Mesh) arm.expandByObject(m, true); });
    expect(wall.visible).toBe(true);
    expect(arm.min.z).toBeLessThan(new THREE.Box3().setFromObject(wall).min.z);
    stage.reset([]);
    expect(stage.handOnScreen).toBeNull();
    expect(wall.visible).toBe(false);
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
