import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air, HOURS } from './air.ts';
import { Audience } from './audience.ts';
import { canvasTexture, NOISE } from './ink.ts';
import { END, GATE_H, GATE_W, LANES, WALL_H, WALL_W } from './layout.ts';
import { buildLand } from './land.ts';
import { buildLeaves, crown, type Leaf } from './leaves.ts';
import { dice, getSkins, matter, shaded, wrapped, type MatterOptions } from './matter.ts';
import { LIGHT, Place } from './place.ts';
import { block, eaves, keep } from './roofs.ts';

const LONG = 104;
const FRONT = 24;
const MIDDLE = FRONT - LONG / 2;
/** Galleries, lanterns and trees repeat after this many units, so sliding back by that much is invisible. */
const BAY = 4.5;
const GROVE = 27;
/** Lit paper screens between dark posts. */
function drawScreens(g: CanvasRenderingContext2D): void {
  const w = 1024, h = 256;
  const f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, '#c9682c'); f.addColorStop(0.5, '#ffb84f'); f.addColorStop(1, '#ffe39c');
  g.fillStyle = f; g.fillRect(0, 0, w, h);
  // Not every room is lit.
  g.fillStyle = 'rgba(38,24,72,0.72)';
  for (const i of [2, 3, 9]) g.fillRect(i * 85.33, 0, 85.33, h);
  g.fillStyle = 'rgba(48,24,48,0.8)';
  for (let i = 0; i < 48; i++) g.fillRect(i * 21.33, 0, 3, h);
  for (const y of [58, 112, 166]) g.fillRect(0, y, w, 4);
  g.fillStyle = '#1c1535';
  g.fillRect(0, 214, w, 42);
  for (let i = 0; i < 13; i++) g.fillRect(i * 85.33 - 5, 0, 10, h);
  for (let i = 0; i < 4; i++) g.fillRect(i * 256 - 13, 0, 26, h);
  g.fillRect(0, 0, w, 20);
}

const BEAM: MatterOptions = { tint: 0x8a6660, scale: [0.6, 0.3], bump: 0.9, rough: 0.8, baked: true };
/** Lanterns hang this far apart along both edges, from here. */
const LAMPS = { every: 9, x: 6.77, y: 4.05, hook: 4.6, from: 12 };

/** The nearest lantern on each side throws a warm pool on the boards, and a long soft streak where they are polished. */
function lanternLight(m: THREE.MeshLambertMaterial): THREE.Material {
  const setup = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, gl) => {
    setup.call(m, s, gl);
    s.fragmentShader = s.fragmentShader.replace('outgoingLight = film(', `
      if (uDetail > 0.5) {
        float apart = ${LAMPS.every.toFixed(1)}, across = abs(vAt.x) - ${LAMPS.x};
        float along = mod(vAt.z - uAlong - ${LAMPS.from.toFixed(1)} + apart * 0.5, apart) - apart * 0.5;
        float pool = 1.0 / (1.0 + (across * across + along * along) * 0.16);
        light += body * vec3(1.0, 0.43, 0.12) * uLamp * pool * pool * open * 1.6;
        // The mirror image lies where the look would meet the lantern if it went on below the floor.
        vec2 under = vAt.xz + (vAt.xz - uEye.xz) * (${LAMPS.y} / max(1.0, uEye.y)) + (form.rg - 0.5) * 1.6;
        vec2 off = vec2(abs(under.x) - ${LAMPS.x}, mod(under.y - uAlong - ${LAMPS.from.toFixed(1)} + apart * 0.5, apart) - apart * 0.5) * vec2(0.8, 0.34);
        float streak = 1.0 / (1.0 + dot(off, off) * 2.6);
        light += vec3(1.0, 0.45, 0.12) * uLamp * streak * streak * (1.0 - form.b) * open * 0.48 * smoothstep(-70.0, -20.0, under.y);
      }
      outgoingLight = film(`);
  };
  m.customProgramCacheKey = () => key + 'Lanterns';
  return m;
}

/** Everything below its hook swings in the wind. A gust runs along the row, so no two lanterns move together. */
function swinging<M extends THREE.Material>(m: M, card = false): M {
  const setup = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, gl) => {
    setup.call(m, s, gl);
    s.uniforms.uTime = air.uTime;
    s.uniforms.uAlong = air.uAlong;
    const named = (name: string) => (new RegExp(`uniform[^;]*\\b${name}\\b`).test(s.vertexShader) ? '' : `uniform float ${name};\n`);
    s.vertexShader = named('uTime') + named('uAlong') + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float hung = floor((modelMatrix[3].z + position.z - uAlong) / ${LAMPS.every.toFixed(1)} + 0.17) + step(0.0, position.x) * 3.3;
        float swing = 0.085 * sin(uTime * 1.9 + hung * 0.9) + 0.045 * sin(uTime * 3.1 + hung * 2.3) + 0.03;
        float below = ${card ? (LAMPS.hook - LAMPS.y).toFixed(2) : `position.y < ${(LAMPS.hook + 0.06).toFixed(2)} && abs(position.x) < 7.3 ? ${(LAMPS.hook + 0.06).toFixed(2)} - position.y : 0.0`};
        transformed.x += swing * below;
      }`);
  };
  m.customProgramCacheKey = () => key + 'Swing' + card;
  return m;
}

/** The castle town: mountains, castle, galleries, trees and lanterns. */
export class World extends Place {
  /** Surfaces the walls are built from. */
  private readonly wood = matter(getSkins().timber, { tint: 0x5e5088, scale: [0.42, 0.24], bump: 1.1, baked: true });
  private readonly beam = matter(getSkins().timber, BEAM);
  private readonly tile = matter(getSkins().tiles, { tint: 0xb8b4d8, bump: 1.15, gloss: true, baked: true });
  private readonly brass = matter(getSkins().brass, { metal: 1, baked: true });
  private readonly audience = new Audience();
  /** Posts, rafters and lanterns: they repeat every bay. */
  private bays = new THREE.Group();
  private lanterns = new THREE.Group();
  private grove = new THREE.Group();
  private readonly screens: THREE.Texture;
  private readonly lit: THREE.MeshBasicMaterial;
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly rooms = new THREE.MeshBasicMaterial({ color: 0xffb04a, fog: false });
  private kit: THREE.BufferGeometry[] | undefined;

  constructor() {
    super({ hours: HOURS, floor: 0x9a6a4c, motes: { early: ['0.95, 0.42, 0.06', '1.0, 0.8, 0.34'], late: ['1.0, 0.42, 0.1', '1.0, 0.85, 0.4'], fall: [-1.1, 2.6] } });
    const skins = getSkins();
    // The walkway: long cedar boards, polished by feet, darker where they meet the wall.
    const boards = new THREE.PlaneGeometry(12.6, LONG, 14, 1).rotateX(-Math.PI / 2).translate(0, 0, MIDDLE), uv = boards.getAttribute('uv'), at = boards.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setY(i, -at.getZ(i) / 13.5);
    const deck = new THREE.Mesh(shaded(boards, (x) => (Math.abs(x) > 6.2 ? 0.55 : Math.abs(x) > 5.3 ? 0.85 : 1)), lanternLight(matter(skins.planks, { slide: [0, 1 / 13.5], bump: 1, rough: 0.92, gloss: true, dapple: true, baked: true })));
    deck.receiveShadow = true;
    deck.renderOrder = 3;
    this.root.add(deck);
    const stone = matter(skins.stone, { tint: 0xd8ccd4, slide: [-1 / 3, 0], bump: 1.2, baked: true, side: THREE.DoubleSide }), earth = matter(skins.stone, { tint: 0x8f6a4a, slide: [-1 / 5, 0], bump: 0.6, baked: true, side: THREE.DoubleSide });
    const rail = matter(skins.timber, { tint: 0x7a5650, slide: [0, 1 / 4], bump: 0.8, rough: 0.75, baked: true, side: THREE.DoubleSide }), floor = matter(skins.timber, { tint: 0x4d3f35, slide: [0, 1 / 4], baked: true, side: THREE.DoubleSide });
    const tiles = matter(skins.tiles, { tint: 0xb4b2d6, slide: [-1 / 1.7, 0], bump: 1.2, gloss: true, baked: true, side: THREE.DoubleSide });

    // Lit paper screens along the back of each gallery.
    this.screens = canvasTexture(1024, 256, drawScreens);
    this.screens.wrapS = THREE.RepeatWrapping;
    this.screens.anisotropy = 8;
    this.lit = new THREE.MeshBasicMaterial({ map: this.screens, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      // From the edge of the walkway outwards, as one cross-section: [x, y, how open to the sky].
      const run = (m: THREE.Material, period: number, line: [number, number, number][], turned = false) => this.root.add(this.band(s, line, m, period, turned));
      run(earth, 5, [[6.3, -0.05, 0.6], [7.3, 0.02, 0.5]]);
      run(stone, 3, [[7.2, 0, 0.45], [7.32, 0.75, 0.95], [7.4, 1.25, 1]]);
      run(rail, 4, [[7.28, 1.25, 0.5], [7.28, 1.5, 1], [7.86, 1.5, 0.9], [7.86, 1.2, 0.4]], true);
      run(floor, 4, [[7.8, 1.36, 0.75], [9.2, 1.36, 0.45], [11, 1.36, 0.25]], true);
      run(this.lit, 13.5, [[11, 1.36, 1], [11, 5.5, 1]]);
      run(floor, 4, [[8.35, 5.02, 0.4], [11, 5.5, 0.2]], true);
      run(rail, 4, [[8.3, 4.95, 0.6], [8.3, 5.2, 0.9]], true);
      // The roof sags a little, like cloth over a rope.
      run(tiles, 1.7, [[8.05, 5.12, 1], [9, 5.42, 1], [10.2, 5.96, 0.95], [11.5, 6.78, 0.9], [12.6, 7.7, 0.75]]);
      run(rail, 4, [[12.45, 7.62, 0.7], [12.45, 8.02, 1], [13, 8.02, 1]], true);
    }
    // One thin roof edge is enough to throw the shadow of the whole gallery.
    const caster = new THREE.Mesh(new THREE.PlaneGeometry(3.4, LONG).rotateX(-Math.PI / 2).translate(-11.4, 6.9, MIDDLE), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    caster.castShadow = true;
    this.root.add(caster, this.audience.root, this.bays, this.lanterns, this.grove);
    this.buildBays();
    this.glow = this.buildLanterns();
    this.buildGrove();
    this.buildCastle();
    this.root.add(this.buildShafts());
    this.paint(1);
  }

  /** A cross-section pulled along the whole walkway. Every period is a whole number of texture turns. */
  private band(s: number, line: [number, number, number][], m: THREE.Material, period: number, turned: boolean): THREE.Mesh {
    const at: number[] = [], uv: number[] = [], open: number[] = [], normal: number[] = [];
    let far = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [x0, y0, o0] = line[i]!, [x1, y1, o1] = line[i + 1]!, long = Math.hypot(x1 - x0, y1 - y0), nx = -((y1 - y0) / long), ny = (x1 - x0) / long;
      const up = ny < -0.01 ? -1 : 1, v0 = far / (m === this.lit ? long : period), v1 = (far + long) / (m === this.lit ? long : period);
      const corner = (x: number, y: number, z: number, v: number, o: number) => { at.push(s * x, y, z); normal.push(s * nx * up, ny * up, 0); open.push(o, o, o); uv.push(...(turned ? [v, -z / period] : [z / period, v])); };
      const a = FRONT, b = FRONT - LONG;
      corner(x0, y0, a, v0, o0); corner(x0, y0, b, v0, o0); corner(x1, y1, a, v1, o1); corner(x0, y0, b, v0, o0); corner(x1, y1, b, v1, o1); corner(x1, y1, a, v1, o1);
      // Corners run the same way round as the light expects, on both sides of the walkway.
      if (s > 0) { for (const list of [at, normal, open]) { const t = list.splice(-18); for (const k of [0, 2, 1, 3, 5, 4]) list.push(...t.slice(k * 3, k * 3 + 3)); } const t = uv.splice(-12); for (const k of [0, 2, 1, 3, 5, 4]) uv.push(...t.slice(k * 2, k * 2 + 2)); }
      far += long;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(open, 3));
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = m !== this.lit;
    mesh.renderOrder = m === this.lit ? 5 : 4;
    return mesh;
  }

  /** Posts, brackets and rafter ends. */
  private buildBays(): void {
    const wood: THREE.BufferGeometry[] = [], ends: THREE.BufferGeometry[] = [];
    for (let i = 0; i < Math.floor(LONG / BAY); i++) for (const s of [-1, 1]) {
      const z = FRONT - 8 - i * BAY;
      wood.push(block(0.26, 3.6, 0.26, s * 8.42, 3.16, z, 0.6, 0.5), block(0.2, 0.2, 1.5, s * 8.42, 4.72, z, 0.6, 0.6));
      for (let k = 0; k < 4; k++) wood.push(block(0.7, 0.12, 0.13, s * 8.2, 5, z + k * (BAY / 4), 0.7, 0.5));
      // Round tile ends along the edge of the roof.
      for (let k = 0; k < 10; k++) ends.push(shaded(new THREE.CircleGeometry(0.14, 7).rotateY(-s * Math.PI / 2).rotateZ(s * 0.3).translate(s * 8.02, 5.14, z + k * (BAY / 10)).toNonIndexed(), () => 1));
    }
    const posts = new THREE.Mesh(mergeGeometries(wood), matter(getSkins().timber, { tint: 0x7a5650, scale: [0.8, 0.4], rough: 0.8, baked: true })), rims = new THREE.Mesh(mergeGeometries(ends), matter(getSkins().tiles, { tint: 0xe0dcf0, scale: [0.12, 0.12], bump: 0.3, baked: true, side: THREE.DoubleSide }));
    posts.receiveShadow = true;
    posts.frustumCulled = rims.frustumCulled = false;
    this.bays.add(posts, rims);
  }

  /** Paper lanterns on posts along both edges, with a soft card of light around each. */
  private buildLanterns(): THREE.MeshBasicMaterial {
    const posts: THREE.BufferGeometry[] = [], shades: THREE.BufferGeometry[] = [], glows: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
      const x = s * 7.55, z = LAMPS.from - i * LAMPS.every, hang = x - s * 0.78;
      posts.push(block(0.17, 3.4, 0.17, x, 3.2, z, 0.7, 1), block(1.15, 0.13, 0.15, x - s * 0.4, 4.78, z), block(0.34, 0.1, 0.34, hang, 4.6, z), block(0.34, 0.1, 0.34, hang, 3.5, z));
      shades.push(new THREE.SphereGeometry(0.42, 16, 12).scale(1, 1.25, 1).translate(hang, 4.05, z));
      glows.push(new THREE.PlaneGeometry(3.6, 3.6).translate(hang, 4.05, z + 0.5));
    }
    const halo = canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      f.addColorStop(0, 'rgba(255,190,90,0.75)'); f.addColorStop(0.4, 'rgba(255,140,50,0.24)'); f.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    });
    const glow = new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), cards = new THREE.Mesh(mergeGeometries(glows), swinging(glow, true));
    cards.renderOrder = 12;
    const stripes = canvasTexture(8, 64, (g) => { const f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, '#ff9a3c'); f.addColorStop(0.55, '#fff0b8'); f.addColorStop(1, '#ffa544'); g.fillStyle = f; g.fillRect(0, 0, 8, 64); g.fillStyle = 'rgba(190,84,24,0.55)'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 8, 1.6); });
    this.lanterns.add(new THREE.Mesh(mergeGeometries(posts), swinging(matter(getSkins().timber, BEAM))), new THREE.Mesh(mergeGeometries(shades), swinging(new THREE.MeshBasicMaterial({ map: stripes }))), cards);
    for (const m of this.lanterns.children) m.frustumCulled = false;
    return glow;
  }

  /** Autumn trees behind the galleries, and tall silver grass along the foot of the walls. */
  private buildGrove(): void {
    const gold: Leaf[] = [], grass: Leaf[] = [], trunks: THREE.BufferGeometry[] = [], roll = dice(88);
    for (let turn = 0; turn < 4; turn++) for (const s of [-1, 1]) {
      const z0 = 16 - turn * GROVE;
      // One stretch of trees, repeated, so the grove can slide back without a jump.
      for (const [k, dx, dz, high, wide] of [[0, 15.4, 0, 8.6, 3], [1, 15, -14.5, 7.9, 2.5]] as const) {
        const x = s * (dx + (s > 0 ? 0.8 : 0)), z = z0 + dz + (s > 0 ? -4 : 0), tall = high + (s > 0 ? 0.8 : 0);
        crown(x, tall, z, wide, 115, k + (s > 0 ? 5 : 0), gold);
        const trunk = new THREE.CylinderGeometry(0.16, 0.36, tall, 7, 4), p = trunk.getAttribute('position');
        for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) * 0.5 + k) * 0.35);
        trunks.push(shaded(wrapped(trunk.translate(x, tall / 2 - 0.4, z)), () => 0.5));
      }
    }
    for (let i = 0; i < 46; i++) { const s = i % 2 ? 1 : -1, x = s * (6.62 + roll() * 0.5), z = roll() * GROVE, size = 0.95 + roll() * 0.75, tone = roll(); for (let turn = 0; turn < 4; turn++) grass.push({ x, y: -0.05, z: 12 - z - turn * GROVE, size, tone, nx: 0, ny: 1, nz: 0, deep: 0 }); }
    const trunk = new THREE.Mesh(mergeGeometries(trunks), matter(getSkins().timber, { tint: 0x5a4038, scale: [0.5, 0.2], baked: true }));
    trunk.frustumCulled = false;
    this.grove.add(trunk, buildLeaves(gold, 0xb8420e, 0xffb52e), buildLeaves(grass, 0xb8803c, 0xffe3a0, true));
    for (const m of this.grove.children) m.renderOrder = 6;
    this.scatter();
  }

  /** Maple leaves that have come down on the walkway: drifts along the walls, and a few that blew into the lanes. */
  private scatter(): void {
    const roll = dice(41), shape = new THREE.Shape(), fallen: THREE.BufferGeometry[][] = [[], []], turn = new THREE.Object3D();
    // Five points with cuts between them, and a stem.
    for (let i = 0; i <= 10; i++) { const a = -2.35 + (i / 10) * 4.7, r = i % 2 ? 0.42 : 1 - Math.abs(a) * 0.14, x = Math.sin(a) * r, y = Math.cos(a) * r; if (i) shape.lineTo(x, y); else shape.moveTo(x, y); }
    shape.lineTo(0.05, -0.3); shape.lineTo(0, -0.95); shape.lineTo(-0.05, -0.3);
    const flat = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    for (let i = 0; i < 170; i++) {
      const s = roll() < 0.5 ? -1 : 1, z = roll() * GROVE;
      // Wind heaps them in some places and sweeps others clean.
      const heap = 0.5 + 0.5 * Math.sin((z / GROVE) * Math.PI * 2 * 3 + s * 1.4) * Math.sin((z / GROVE) * Math.PI * 2 * 5 + s), out = roll() ** (1.4 + heap * 3.2);
      const leaf = flat.clone(), p = leaf.getAttribute('position'), curl = 0.15 + roll() * 0.5;
      for (let k = 0; k < p.count; k++) p.setY(k, (p.getX(k) ** 2 + p.getZ(k) ** 2 * 0.6) * curl);
      leaf.computeVertexNormals();
      turn.position.set(s * (6.75 - out * 5.6), 0.02 + roll() * 0.03, 12 - z);
      turn.rotation.set((roll() - 0.5) * 0.5, roll() * 6.28, (roll() - 0.5) * 0.5);
      turn.scale.setScalar(0.13 + roll() * 0.1);
      turn.updateMatrix();
      fallen[roll() < 0.6 ? 0 : 1]!.push(shaded(leaf.applyMatrix4(turn.matrix).toNonIndexed(), () => 0.95));
    }
    [0xc4481a, 0xe89a30].forEach((tint, i) => {
      const one = mergeGeometries(fallen[i]!), every = [0, 1, 2, 3].map((k) => one.clone().translate(0, 0, -k * GROVE));
      const mesh = new THREE.Mesh(mergeGeometries(every), matter(getSkins().cloth, { tint, bump: 0.3, baked: true, side: THREE.DoubleSide }));
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // Before the boards, so nothing under a leaf is painted twice.
      mesh.renderOrder = 2.5;
      this.grove.add(mesh);
    });
  }

  /** The castle and the mountains behind it. They are too far away to move. */
  private buildCastle(): void {
    const land = buildLand();
    land.position.set(-30, -16, END - 270);
    // Nearest first: what stands in front is already there, so the hidden parts cost nothing.
    land.renderOrder = 8;
    this.root.add(land);
    const parts = [keep(-47, END - 74, 3.9, 5), keep(-76, END - 92, 2.5, 3), keep(69, END - 66, 3.3, 4), keep(100, END - 90, 2.7, 3), keep(-24, END - 104, 2.3, 3), keep(30, END - 104, 1.8, 2)], skins = getSkins();
    const stand = (key: keyof (typeof parts)[number], m: THREE.Material) => { const mesh = new THREE.Mesh(mergeGeometries(parts.map((p) => p[key])), m); mesh.position.y = 5; mesh.renderOrder = 7; mesh.frustumCulled = false; this.root.add(mesh); };
    stand('stone', matter(skins.stone, { tint: 0xc8bcc6, scale: [0.12, 0.12], far: true, baked: true }));
    stand('plaster', matter(skins.plaster, { tint: 0xfff2e6, scale: [0.1, 0.1], far: true, baked: true, side: THREE.DoubleSide }));
    stand('tiles', matter(skins.tiles, { tint: 0x9a9cc8, far: true, baked: true, side: THREE.DoubleSide }));
    stand('timber', matter(skins.timber, { tint: 0x4a3844, scale: [0.2, 0.2], far: true, baked: true, side: THREE.DoubleSide }));
    stand('brass', matter(skins.brass, { metal: 1, baked: true }));
    stand('windows', this.rooms);
    // Valley mist: soft cards in the colour of the air behind them.
    const mist = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...air },
      vertexShader: 'varying vec3 vAt; varying vec2 vUv; void main() { vUv = uv; vAt = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0); }',
      fragmentShader: `${AIR}${NOISE} varying vec3 vAt; varying vec2 vUv; void main() { float n = noise2(vec2(vAt.x * 0.05 + uTime * 0.04, vUv.y * 2.0)) * 0.35; gl_FragColor = vec4(film(skyAt(normalize(vec3(vAt.x - uEye.x, 3.0, vAt.z - uEye.z)))), (1.0 - smoothstep(0.3, 1.0, vUv.y + n)) * 0.92); \n#include <colorspace_fragment>\n }` });
    for (const [z, w, h, y] of [[END - 0.5, 200, 15, 1], [END - 56, 360, 26, 4], [END - 118, 460, 36, 6]] as const) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, y, z), mist); m.renderOrder = 10.5; m.frustumCulled = false; this.root.add(m); }
  }

  /** Slanted light between the trees, always parallel, always from the side of the sun. */
  private buildShafts(): THREE.Mesh {
    const at: number[] = [], uv: number[] = [], seed: number[] = [], roll = dice(5), way = LIGHT.clone().negate(), side = new THREE.Vector3().crossVectors(way, new THREE.Vector3(0, 0.25, 1)).normalize(), p = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      const x = -14 + roll() * 7, y = 12 + roll() * 3, z = -6 - i * 7, wide = 0.8 + roll() * 1.6, long = 17 + roll() * 5, k = roll();
      for (const [a, b] of [[0, 0], [0, 1], [1, 0], [0, 1], [1, 1], [1, 0]] as const) { p.set(x, y, z).addScaledVector(way, a * long).addScaledVector(side, (b - 0.5) * wide * (1 + a * 0.6)); at.push(p.x, p.y, p.z); uv.push(b, a); seed.push(k); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...air },
      vertexShader: 'attribute float aSeed; varying vec2 vUv; varying float vSeed; void main() { vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uGlow; uniform float uTime; varying vec2 vUv; varying float vSeed; void main() { float a = sin(vUv.x * 3.1416); a *= a * smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y)) * (0.62 + 0.38 * sin(uTime * 0.35 + vSeed * 30.0)); gl_FragColor = vec4(uGlow * a * 0.17, 1.0); }',
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    return mesh;
  }

  protected lamps(lamp: number): void {
    this.lit.color.setScalar(0.62 + lamp * 0.38);
    this.glow.opacity = 0.3 + lamp * 0.7;
    this.rooms.color.setRGB(1, 0.52, 0.16).multiplyScalar(0.35 + lamp * 0.75);
  }

  protected slide(distance: number, hop: number): void {
    this.audience.hop.value = hop;
    this.audience.slide(distance);
    this.bays.position.z = distance % BAY;
    this.lanterns.position.z = distance % LAMPS.every;
    this.grove.position.z = distance % GROVE;
    this.screens.offset.x = -((distance / 13.5) % 1);
  }

  protected override relight(): void {
    this.audience.relight();
  }

  override prepare(gl: THREE.WebGLRenderer): void {
    this.audience.photograph(gl);
  }

  /** A town gate: cedar boards, posts with brass feet, and a tiled roof with turned-up ends. */
  wall(): THREE.Object3D[] {
    const shape = new THREE.Shape();
    shape.moveTo(-WALL_W / 2, 0);
    // One outline that steps around the three openings.
    for (const x of LANES) {
      shape.lineTo(x - GATE_W / 2, 0);
      shape.lineTo(x - GATE_W / 2, GATE_H);
      shape.lineTo(x + GATE_W / 2, GATE_H);
      shape.lineTo(x + GATE_W / 2, 0);
    }
    shape.lineTo(WALL_W / 2, 0);
    shape.lineTo(WALL_W / 2, WALL_H);
    shape.lineTo(-WALL_W / 2, WALL_H);
    shape.closePath();
    if (!this.kit) {
      const wood = [shaded(wrapped(new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -1)), (_x, y, _z, up) => (up < -0.5 ? 0.35 : y > WALL_H - 0.1 ? 0.55 : y < 0.1 ? 0.6 : 0.85))];
      const posts: THREE.BufferGeometry[] = [], caps: THREE.BufferGeometry[] = [], ends: THREE.BufferGeometry[] = [];
      // A beam for the burning cord, the posts beside every door, and brass caps on their feet.
      posts.push(block(WALL_W + 0.5, 0.55, 1.5, 0, WALL_H + 0.2, -0.5, 0.8, 0.5));
      for (const x of [-5.95, -4.98, -1.98, -1.52, 1.52, 1.98, 4.98, 5.95]) {
        posts.push(block(0.24, WALL_H - 0.1, 0.24, x, WALL_H / 2, 0.07, 0.7, 0.55));
        caps.push(block(0.32, 0.42, 0.3, x, 0.21, 0.06, 0.7), block(0.32, 0.16, 0.3, x, GATE_H + 0.14, 0.06));
      }
      for (const x of LANES) posts.push(block(GATE_W + 0.3, 0.2, 0.28, x, GATE_H + 0.13, 0.06));
      // Bracket arms carry the eave.
      for (let i = 0; i < 9; i++) posts.push(block(0.22, 0.24, 0.9, (i - 4) * 1.5, WALL_H + 0.56, 0.35, 0.6, 0.4));
      const roof = [eaves(WALL_W - 2.4, 0.2, WALL_W + 1.7, 3.5, WALL_H + 1.5, WALL_H + 0.66, 0.46, 1.12, 20).translate(0, 0, -0.5), block(WALL_W - 2, 0.3, 0.42, 0, WALL_H + 1.56, -0.5)];
      for (let i = 0; i < 45; i++) { const x = (i - 22) * 0.28, k = Math.abs(x) / 7.15; ends.push(shaded(new THREE.CircleGeometry(0.125, 12).translate(x * 1.12, WALL_H + 0.67 + 0.46 * k ** 5, 1.27).toNonIndexed(), () => 1)); }
      for (const s of [-1, 1]) caps.push(shaded(wrapped(new THREE.ConeGeometry(0.17, 0.75, 8).rotateZ(s * 0.5).translate(s * (WALL_W / 2 - 1.05), WALL_H + 1.94, -0.5)), () => 1));
      this.kit = [wood, posts, caps, roof, ends].map((g) => mergeGeometries(g.map((k) => (k.index ? k.toNonIndexed() : k))));
    }
    const skins = [this.wood, this.beam, this.brass, this.tile, this.tile];
    return this.kit!.map((g, i) => {
      const m = new THREE.Mesh(g, skins[i]);
      m.castShadow = i === 0 || i === 3;
      m.receiveShadow = i < 2;
      return m;
    });
  }
}
