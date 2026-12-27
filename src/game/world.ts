import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air, HOURS, setHour } from './air.ts';
import { paintOf, piecesOf } from './cast.ts';
import { canvasTexture, NOISE, press } from './ink.ts';
import { buildLand } from './land.ts';
import { buildLeaves, crown, type Leaf } from './leaves.ts';
import { dice, getSkins, matter, shaded, wrapped } from './matter.ts';
import { block, keep } from './roofs.ts';

/** Where the walkway stops and the giant begins. */
export const END = -76;
const LONG = 104;
const FRONT = 24;
const MIDDLE = FRONT - LONG / 2;
const SEAT = 1.95;
/** How many places along each row have a guard with a real body. A multiple of eight, like the pattern. */
const NEAR = 16;
/** Robe, vest, skin, linen, straw, lantern light, steel, hair, then three more robes. The order is the one in `models/guards.py`. */
const INKS = [0x3b3a80, 0x1d1938, 0xd89a78, 0xe6dccb, 0xc89a58, 0xffc24a, 0x8a90a8, 0x17131f, 0x6a3560, 0x2c5a86, 0x5a4a88].map((c) => new THREE.Color(c));
const MOTES = 150;
/** Galleries, lanterns and trees repeat after this many units, so sliding back by that much is invisible. */
const BAY = 4.5;
const GROVE = 27;
/**
 * Where the light that casts shadows comes from. It follows the sun around, but stands higher:
 * a sun this low would put the whole walkway in the shadow of the next wall.
 */
const LIGHT = new THREE.Vector3(-0.46, 0.56, -0.66).normalize();

/** Eight castle guards as they look from far away. */
function drawGuards(g: CanvasRenderingContext2D): void {
  g.lineJoin = g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    g.save();
    g.beginPath(); g.rect((i % 4) * 256 + 2, Math.floor(i / 4) * 256 + 2, 252, 252); g.clip();
    g.translate((i % 4) * 256 + 128, Math.floor(i / 4) * 256);
    const dark = '#2a2140', cloth = ['#5a4a86', '#8a4560', '#3f6484', '#6a5288'][i % 4]!, skin = '#c98a6c', straw = '#c79a5c';
    const arm = (pts: number[][]) => { g.lineWidth = 28; g.strokeStyle = cloth; g.beginPath(); for (const [x, y] of pts) g.lineTo(x!, y!); g.stroke(); const [x, y] = pts.at(-1)!; g.fillStyle = skin; g.beginPath(); g.arc(x!, y!, 12, 0, 7); g.fill(); };
    // Wide sleeves and shoulders, narrow belt.
    g.fillStyle = cloth; g.beginPath(); g.moveTo(-34, 142); g.lineTo(-74, 176); g.lineTo(-56, 262); g.lineTo(56, 262); g.lineTo(74, 176); g.lineTo(34, 142); g.fill();
    g.fillStyle = dark; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 66, 156); g.lineTo(s * 14, 142); g.lineTo(s * 16, 214); g.lineTo(s * 36, 214); g.fill(); }
    g.fillRect(-42, 206, 84, 14);
    g.fillStyle = '#e0d4c4'; g.beginPath(); g.moveTo(-14, 142); g.lineTo(0, 180); g.lineTo(14, 142); g.fill();
    g.fillStyle = skin; g.beginPath(); g.arc(0, 116, 25, 0, 7); g.fill();
    g.fillStyle = dark; g.beginPath(); g.arc(0, 111, 27, Math.PI, 0); g.fill();
    if (i % 4 === 0) g.fillStyle = straw;
    if (i % 4 === 0) { g.beginPath(); g.moveTo(-74, 108); g.quadraticCurveTo(0, 28, 74, 108); g.quadraticCurveTo(0, 92, -74, 108); g.fill(); }
    if (i % 4 === 1) { g.beginPath(); g.ellipse(0, 72, 11, 20, 0.3, 0, 7); g.fill(); }
    if (i % 4 === 2) { g.beginPath(); g.moveTo(-42, 104); g.quadraticCurveTo(0, 48, 42, 104); g.fill(); g.beginPath(); g.arc(0, 66, 12, 0, 7); g.fill(); }
    if (i === 0 || i === 5) {
      arm([[48, 172], [78, 130], [80, 84]]);
      // A round paper lantern held high.
      const glow = g.createRadialGradient(80, 50, 6, 80, 50, 44);
      glow.addColorStop(0, '#fffbe0'); glow.addColorStop(0.7, '#ffc24a'); glow.addColorStop(1, '#ff8a2e');
      g.fillStyle = glow; g.beginPath(); g.ellipse(80, 50, 34, 40, 0, 0, 7); g.fill();
      g.strokeStyle = dark; g.lineWidth = 4; for (const y of [-20, 0, 20]) { g.beginPath(); g.moveTo(80 - 32, 50 + y); g.lineTo(80 + 32, 50 + y); g.stroke(); }
    } else if (i === 3 || i === 6) {
      arm([[-46, 176], [-82, 150]]);
      g.lineWidth = 9; g.strokeStyle = dark; g.beginPath(); g.moveTo(-84, 262); g.lineTo(-84, 26); g.stroke();
      g.fillStyle = '#dfeaff'; g.beginPath(); g.moveTo(-94, 40); g.lineTo(-84, 2); g.lineTo(-74, 40); g.fill();
    } else if (i !== 2) { arm([[-46, 172], [-80, 122], [-70, 76]]); arm([[46, 172], [80, 126], [72, 80]]); }
    g.restore();
  }
  // Evening light catches one side of each of them.
  const edge = document.createElement('canvas'); edge.width = g.canvas.width; edge.height = g.canvas.height;
  const e = edge.getContext('2d')!;
  e.drawImage(g.canvas, 0, 0); e.globalCompositeOperation = 'destination-out'; e.drawImage(g.canvas, 5, 4);
  e.globalCompositeOperation = 'source-in'; e.fillStyle = '#ffb867'; e.fillRect(0, 0, edge.width, edge.height);
  g.drawImage(edge, 0, 0);
}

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


/** Everything that is not the run itself: sky, mountains, castle, galleries, trees and lanterns. */
export class World {
  readonly root = new THREE.Group();
  /** 0 to 1: how hard the guards are jumping. */
  heat = 0;
  readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  /** Surfaces the walls are built from. */
  readonly wood = matter(getSkins().timber, { tint: 0x5e5088, scale: [0.42, 0.24], bump: 1.1, baked: true });
  readonly beam = matter(getSkins().timber, { tint: 0x8a6660, scale: [0.6, 0.3], bump: 0.9, rough: 0.8, baked: true });
  readonly tile = matter(getSkins().tiles, { tint: 0xb8b4d8, bump: 1.15, gloss: true, baked: true });
  readonly brass = matter(getSkins().brass, { metal: 1, baked: true });
  private guards = { uHop: { value: 0.2 }, uTime: press.uTime };
  private motes = { uFire: { value: 0 }, uTime: press.uTime, uAlong: { value: 0 }, uScale: { value: 1 } };
  private cloud: THREE.Points;
  private seats = new THREE.Group();
  /** Posts, rafters and lanterns: they repeat every bay. */
  private bays = new THREE.Group();
  private lanterns = new THREE.Group();
  private grove = new THREE.Group();
  private readonly screens: THREE.Texture;
  private readonly lit: THREE.MeshBasicMaterial;
  private readonly glow: THREE.MeshBasicMaterial;
  private readonly rooms = new THREE.MeshBasicMaterial({ color: 0xffb04a, fog: false });
  private from = HOURS[0]!;
  private to = HOURS[0]!;
  private blend = 1;
  private hop = 0;

  constructor() {
    this.sun.target.position.set(0, 0, -14);
    this.sun.position.copy(this.sun.target.position).addScaledVector(LIGHT, 46);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 2.2;
    Object.assign(this.sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -19, near: 4, far: 92 });
    this.root.add(this.sun, this.sun.target, this.buildSky());

    const skins = getSkins();
    // The walkway: long cedar boards, polished by feet, darker where they meet the wall.
    const boards = new THREE.PlaneGeometry(12.6, LONG, 14, 1).rotateX(-Math.PI / 2).translate(0, 0, MIDDLE), uv = boards.getAttribute('uv'), at = boards.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setY(i, -at.getZ(i) / 13.5);
    const deck = new THREE.Mesh(shaded(boards, (x) => (Math.abs(x) > 6.2 ? 0.55 : Math.abs(x) > 5.3 ? 0.85 : 1)), matter(skins.planks, { slide: [0, 1 / 13.5], bump: 1, rough: 0.92, gloss: true, dapple: true, baked: true }));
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
    this.root.add(caster, this.seats, this.bays, this.lanterns, this.grove);
    this.buildGuards();
    this.buildBays();
    this.glow = this.buildLanterns();
    this.buildGrove();
    this.buildCastle();
    this.root.add(this.buildShafts());
    this.cloud = this.buildMotes();
    this.paint(1);
  }

  private buildSky(): THREE.Mesh {
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthWrite: false, uniforms: { ...air },
      vertexShader: 'varying vec3 vDir; void main() { vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vDir = (inverse(viewMatrix) * vec4(far.xyz / far.w, 0.0)).xyz; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
      fragmentShader: `${AIR}${NOISE} varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir); float s = dot(d, uSun);
          vec3 c = skyAt(d);
          // Long evening clouds: dark in the body, on fire along the side that faces the sun.
          vec2 q = d.xz / (d.y + 0.16) * vec2(0.62, 1.15) + vec2(uTime * 0.006, 0.0);
          float n = noise2(q * 1.3) * 0.55 + noise2(q * 3.1 + 7.0) * 0.28 + noise2(q * 7.3) * 0.17, m = noise2((q + uSun.xz * 0.22) * 1.3) * 0.55 + noise2((q + uSun.xz * 0.22) * 3.1 + 7.0) * 0.28 + 0.085;
          float body = smoothstep(0.5, 0.74, n) * smoothstep(0.0, 0.12, d.y), rim = clamp((n - m) * 4.0 + 0.45, 0.0, 1.0);
          c = mix(c, mix(uHigh * 0.7 + uLow * 0.3, uLow * 0.9 + uGlow * (0.35 + 0.5 * max(s, 0.0)), rim), body * 0.8);
          c += uSunColor * (smoothstep(0.9994, 0.9997, s) * 3.0 + pow(max(s, 0.0), 900.0) * 0.35) * (1.0 - body * 0.75);
          gl_FragColor = vec4(film(c), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.frustumCulled = false;
    // Drawn after every solid thing, so only the sky you can see costs anything.
    sky.renderOrder = 10;
    return sky;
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

  private buildGuards(): void {
    const rows = [[9.3, 2.45], [10.2, 2.72]] as const;
    const perRow = Math.floor((LONG - 14) / SEAT);
    const count = perRow * rows.length * 2;
    const g = new THREE.InstancedBufferGeometry();
    // The feet are always behind the rail, so they are not drawn.
    const plane = new THREE.PlaneGeometry(2.5, 2).translate(0, 0.1, 0);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.02 + uv.getY(i) * 0.98);
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.setAttribute('uv', plane.getAttribute('uv'));
    // Near ones have real bodies. Far away nobody can tell, so there the drawing is enough.
    const near: { matrix: THREE.Matrix4; robe: number; beat: number }[][] = [[], [], [], []], turn = new THREE.Object3D();
    const at = new Float32Array(count * 3), who = new Float32Array(count * 2);
    let n = 0;
    for (const s of [-1, 1]) rows.forEach(([x, y], r) => { for (let i = 0; i < perRow; i++, n++) {
      // The pattern repeats every eight places, so sliding back by eight is invisible.
      const k = (i % 8) * 5 + r * 3 + (s > 0 ? 4 : 0);
      const px = s * x + Math.sin(k * 7.7) * 0.25, pz = 12 - i * SEAT - (r % 2) * 0.95, beat = ((k * 0.37) % 1) * 6.28;
      if (i < NEAR) {
        turn.position.set(px, y, pz);
        turn.rotation.y = -s * (0.75 + Math.sin(k * 3.1) * 0.35);
        turn.scale.setScalar(1.06 + Math.sin(k * 5.3) * 0.06);
        turn.updateMatrix();
        near[[0, 1, 2, 3, 1, 0, 3, 2][k % 8]!]!.push({ matrix: turn.matrix.clone(), robe: k % 4, beat });
        n--;
        continue;
      }
      at.set([px, y, pz], n * 3);
      who.set([k % 8, beat], n * 2);
    } });
    const cheer = paintOf('crowd', 1, { crowd: { colours: INKS, hop: this.guards.uHop }, air: 1 });
    near.forEach((list, kind) => {
      for (const { geometry } of piecesOf(`guard${kind}`)) {
        geometry.setAttribute('aWho', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((g3) => [g3.robe, g3.beat])), 2));
        const mesh = new THREE.InstancedMesh(geometry, cheer, list.length);
        list.forEach((g3, i) => mesh.setMatrixAt(i, g3.matrix));
        mesh.frustumCulled = false;
        this.seats.add(mesh);
      }
    });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 2));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uFans: { value: canvasTexture(1024, 512, drawGuards) }, uHaze: press.uHaze, ...this.guards }, alphaToCoverage: true,
      vertexShader: /* glsl */ `
        attribute vec3 aAt; attribute vec2 aWho; uniform float uTime, uHop; varying vec2 vUv; varying float vFar;
        void main() {
          float jump = abs(sin(uTime * (3.0 + uHop * 5.0) + aWho.y));
          vec3 p = position * vec3(1.0, 0.95 + jump * 0.1, 1.0) + aAt;
          p.y += jump * (0.05 + uHop * 0.6);
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          vFar = -v.z;
          vUv = (uv + vec2(mod(aWho.x, 4.0), 1.0 - floor(aWho.x / 4.0))) / vec2(4.0, 2.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFans; uniform vec3 uHaze; varying vec2 vUv; varying float vFar;
        void main() {
          vec4 c = texture2D(uFans, vUv);
          float a = clamp((c.a - 0.5) / max(fwidth(c.a), 0.0001) + 0.5, 0.0, 1.0);
          if (a < 0.02) discard;
          gl_FragColor = vec4(mix(c.rgb, uHaze, smoothstep(40.0, 150.0, vFar) * 0.5), a);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false;
    this.seats.add(mesh);
  }

  shadows(size: number): void {
    const { shadow } = this.sun;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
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
      const x = s * 7.55, z = 12 - i * 9, hang = x - s * 0.78;
      posts.push(block(0.17, 3.4, 0.17, x, 3.2, z, 0.7, 1), block(1.15, 0.13, 0.15, x - s * 0.4, 4.78, z), block(0.34, 0.1, 0.34, hang, 4.6, z), block(0.34, 0.1, 0.34, hang, 3.5, z));
      shades.push(new THREE.SphereGeometry(0.42, 16, 12).scale(1, 1.25, 1).translate(hang, 4.05, z));
      glows.push(new THREE.PlaneGeometry(3.6, 3.6).translate(hang, 4.05, z + 0.5));
    }
    const halo = canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      f.addColorStop(0, 'rgba(255,190,90,0.75)'); f.addColorStop(0.4, 'rgba(255,140,50,0.24)'); f.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    });
    const glow = new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), cards = new THREE.Mesh(mergeGeometries(glows), glow);
    cards.renderOrder = 12;
    const stripes = canvasTexture(8, 64, (g) => { const f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, '#ff9a3c'); f.addColorStop(0.55, '#fff0b8'); f.addColorStop(1, '#ffa544'); g.fillStyle = f; g.fillRect(0, 0, 8, 64); g.fillStyle = 'rgba(190,84,24,0.55)'; for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 8, 1.6); });
    this.lanterns.add(new THREE.Mesh(mergeGeometries(posts), this.beam), new THREE.Mesh(mergeGeometries(shades), new THREE.MeshBasicMaterial({ map: stripes })), cards);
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

  /** Falling leaves at first, sparks by the end. The graphics card moves them. */
  private buildMotes(): THREE.Points {
    const g = new THREE.BufferGeometry(), at = new Float32Array(MOTES * 3), seed = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) { at.set([(Math.random() - 0.5) * 34, Math.random() * 16, -Math.random() * 60], i * 3); seed[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.motes,
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime, uFire, uAlong, uScale; varying float vTurn, vSeed;
        void main() {
          vec3 p = position;
          float rise = mix(-1.1, 2.6, uFire) * (0.6 + aSeed);
          p.y = mod(p.y + uTime * rise, 16.0);
          p.z = mod(p.z + uAlong + uTime * 1.5, 60.0) - 54.0;
          p.x += sin(uTime * (0.7 + aSeed) + aSeed * 40.0) * 1.4;
          vTurn = uTime * (1.0 + aSeed * 2.0) + aSeed * 20.0; vSeed = aSeed;
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(uScale * mix(0.34, 0.2, uFire) * (0.6 + aSeed * 0.8) / max(1.0, -v.z), 1.5, 26.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFire; varying float vTurn, vSeed;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float c = cos(vTurn), s = sin(vTurn); q = mat2(c, -s, s, c) * q;
          float petal = length(q * vec2(1.0, 2.1 + sin(vTurn))) - 0.42, spark = length(q) - 0.36;
          if (mix(petal, spark, step(0.5, uFire)) > 0.0) discard;
          vec3 pink = mix(vec3(0.95, 0.42, 0.06), vec3(1.0, 0.8, 0.34), vSeed), hot = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.85, 0.4), vSeed);
          gl_FragColor = vec4(mix(pink, hot, uFire), 0.95);
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    this.root.add(points);
    return points;
  }

  /** 0 golden hour, 1 the sun going down, 2 the castle on fire. */
  mood(index: number, now = false): void {
    const next = HOURS[index]!;
    if (next === this.to && !now) return;
    this.from = this.to;
    this.to = next;
    this.blend = now ? 1 : 0;
    this.paint(this.blend);
  }

  private paint(k: number): void {
    setHour(this.from, this.to, k);
    const mix = (a: number, b: number) => a + (b - a) * k, lamp = air.uLamp.value;
    this.motes.uFire.value = mix(this.from.fire, this.to.fire);
    press.uTint.value.set(this.from.tint).lerp(this.shade.set(this.to.tint), k);
    press.uRim.value.set(this.from.rim).lerp(this.shade.set(this.to.rim), k);
    press.uHaze.value.set(this.from.haze).lerp(this.shade.set(this.to.haze), k);
    this.lit.color.setScalar(0.62 + lamp * 0.38);
    this.glow.opacity = 0.3 + lamp * 0.7;
    this.rooms.color.setRGB(1, 0.52, 0.16).multiplyScalar(0.35 + lamp * 0.75);
  }
  private readonly shade = new THREE.Color();

  update(dt: number, distance: number, still: boolean): void {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt * 2.4);
      this.paint(this.blend);
    }
    this.hop += (this.heat - this.hop) * Math.min(1, dt * 4);
    this.guards.uHop.value = still ? 0 : this.hop;
    this.cloud.visible = !still;
    if (!still) air.uTime.value += dt;
    // Every sliding pattern repeats within this distance, so the number can stay small and exact.
    air.uAlong.value = distance % 27540;
    this.motes.uAlong.value = distance * 0.6;
    this.seats.position.z = distance % (SEAT * 8);
    this.bays.position.z = distance % BAY;
    this.lanterns.position.z = distance % 9;
    this.grove.position.z = distance % GROVE;
    this.screens.offset.x = -((distance / 13.5) % 1);
  }

  /** Where the picture is taken from, and how tall it is in pixels. */
  seenFrom(eye: THREE.Vector3, tall: number): void {
    air.uEye.value.copy(eye);
    this.motes.uScale.value = tall;
  }
}
