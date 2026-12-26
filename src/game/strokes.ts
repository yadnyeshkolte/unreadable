import * as THREE from 'three';
import { C } from './palette.ts';

/** Hand-drawn effects. Each is eight drawings on one sheet, shown twelve a second over a world that moves smoothly. */
const KINDS = ['smoke', 'burst', 'sweep', 'wings', 'dash', 'bolt'] as const;
export type Stroke = (typeof KINDS)[number];

const CELL = 256;
const FRAMES = 8;
const PER_SECOND = 12;
const POOL = 48;
/** The three inks of a drawing. The fourth is the outline. */
const MAIN = '#f00', SECOND = '#0f0', LIGHT = '#00f', INK = '#000';

type G = CanvasRenderingContext2D;
type Point = [number, number];

let seed = 1;
const roll = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const wide = (n: number) => (roll() - 0.5) * 2 * n;
const out = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** One flick of a brush: pointed where it starts, fat in the middle, dry at the end. */
function flick(g: G, a: Point, b: Point, fat: number, bend: number, color: string, edge = 7): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy) || 1, nx = -dy / long, ny = dx / long;
  const at = (k: number, side: number): Point => [a[0] + dx * k + nx * (side + bend * 4 * k * (1 - k)), a[1] + dy * k + ny * (side + bend * 4 * k * (1 - k))];
  const top: Point[] = [], low: Point[] = [];
  for (let i = 0; i <= 8; i++) {
    const k = i / 8, w = fat * Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.06)) ** 0.8 * (1 + wide(0.09));
    top.push(at(k, w)); low.unshift(at(k, -w));
  }
  blot(g, [...top, ...low], color, edge);
}

function blot(g: G, at: Point[], color: string, edge: number): void {
  g.beginPath();
  for (const [x, y] of at) g.lineTo(x, y);
  g.closePath();
  g.lineJoin = 'round';
  if (edge) { g.lineWidth = edge * 2; g.strokeStyle = INK; g.stroke(); }
  g.fillStyle = color;
  g.fill();
}

const round = (x: number, y: number, r: number): Point[] => Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2, k = r * (1 + wide(0.045)); return [x + Math.cos(a) * k, y + Math.sin(a) * k]; });

const DRAW: Record<Stroke, (g: G, t: number) => void> = {
  // A cloud that pops open into rings.
  smoke: (g, t) => {
    seed = 11;
    const puffs = Array.from({ length: 5 }, (_, i) => { const a = i * 1.4 + 0.5; return [Math.cos(a) * 46, Math.sin(a) * 34 + 8, 40 + roll() * 20, roll()] as const; });
    seed = 100 + Math.floor(t * 50);
    const grow = 0.45 + out(t * 1.6) * 0.62, open = Math.max(0, (t - 0.28) / 0.72);
    const all = puffs.map(([x, y, r, k]) => [x * grow * 1.15, y * grow * 1.1 - t * 26, r * grow * (1 - open * 0.25), k] as const);
    g.lineWidth = 15; g.strokeStyle = INK; g.lineJoin = 'round';
    for (const [x, y, r] of all) { g.beginPath(); for (const p of round(x, y, r)) g.lineTo(...p); g.closePath(); g.stroke(); }
    for (const [x, y, r] of all) blot(g, round(x, y, r), SECOND, 0);
    for (const [x, y, r] of all) blot(g, round(x - r * 0.12, y - r * 0.18, r * 0.8), MAIN, 0);
    if (!open) return;
    for (const [x, y, r, k] of all) {
      const hole = r * Math.min(1.25, open * (1 + k * 0.5)), hx = x + r * 0.2 * (1 - open), hy = y + r * 0.16;
      g.globalCompositeOperation = 'source-atop'; blot(g, round(hx, hy, hole + 7), INK, 0);
      g.globalCompositeOperation = 'destination-out'; blot(g, round(hx, hy, hole), INK, 0);
      g.globalCompositeOperation = 'source-over';
    }
  },
  // Strokes flying out from one point.
  burst: (g, t) => {
    for (let i = 0; i < 12; i++) {
      seed = 31 + i * 7; roll();
      const a = (i / 12) * Math.PI * 2 + wide(0.13), far = 78 + roll() * 40, from = 20 + out(t * 1.25) * far * 0.92, to = 34 + out(t * 2.4) * far, fat = (i % 3 ? 4 : 7) * (1 - t * 0.55);
      if (to - from < 5) continue;
      seed = 500 + i + Math.floor(t * 8) * 17;
      flick(g, [Math.cos(a) * from, Math.sin(a) * from], [Math.cos(a) * to, Math.sin(a) * to], fat, wide(5), i % 3 === 0 ? MAIN : i % 3 === 1 ? LIGHT : SECOND, 2.5);
    }
    if (t < 0.3) { seed = 9; const n = 18, r = 44 + t * 90; blot(g, Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, k = r * (i % 2 ? 0.62 : 1.08 + roll() * 0.2); return [Math.cos(a) * k, Math.sin(a) * k] as Point; }), LIGHT, 7); }
  },
  // A crescent cut through the air, from left to right.
  sweep: (g, t) => {
    const head = -1.25 + out(t * 2.2) * 2.5, tail = -1.25 + out((t - 0.2) * 1.3) * 2.5;
    if (head - tail < 0.05) return;
    const arc = (r: number, w: number, color: string, from: number, to: number, edge: number) => {
      const top: Point[] = [], low: Point[] = [];
      for (let i = 0; i <= 18; i++) { const k = i / 18, a = from + (to - from) * k - Math.PI / 2, f = w * Math.sin(Math.PI * Math.min(1, k * 0.8 + 0.02)) * (1 + wide(0.1)); top.push([Math.cos(a) * (r + f), Math.sin(a) * (r + f) + 62]); low.unshift([Math.cos(a) * (r - f), Math.sin(a) * (r - f) + 62]); }
      blot(g, [...top, ...low], color, edge);
    };
    seed = 40 + Math.floor(t * 8);
    arc(104, 19, MAIN, tail, head, 7);
    arc(107, 7, LIGHT, tail + (head - tail) * 0.25, head - 0.04, 0);
    // Dry bristles that come loose behind the brush.
    for (let i = 0; i < 4; i++) arc(74 + i * 21, 2.6, i % 2 ? SECOND : MAIN, tail - 0.2 - roll() * 0.25, tail + (head - tail) * (0.3 + roll() * 0.4), 4);
  },
  // A pair of wings: open, beat once, and lose their feathers.
  wings: (g, t) => {
    const open = out(t * 3.4), beat = Math.sin(t * 9) * 0.12, fall = Math.max(0, (t - 0.55) / 0.45);
    for (const s of [-1, 1]) {
      g.save(); g.scale(s, 1);
      for (let i = 6; i >= 0; i--) {
        seed = 70 + i * 13 + Math.floor(t * 8);
        const a = -0.98 + i * 0.2 * open + beat - (1 - open) * 0.5, long = (122 - i * 13) * (0.35 + 0.65 * open) * (1 - fall * 0.5), gone = fall * (18 + ((i * 5) % 7) * 7);
        const x = 4 + i * 1.5 + Math.cos(a) * gone, y = 34 + i * 5 + Math.sin(a) * gone + fall * fall * 30;
        flick(g, [x, y], [x + Math.cos(a) * long, y + Math.sin(a) * long], (11 - i * 0.7) * (1 - fall * 0.75), -13, i % 2 ? SECOND : MAIN, 4);
      }
      g.restore();
    }
  },
  // Three quick marks for speed.
  dash: (g, t) => {
    for (let i = 0; i < 3; i++) {
      seed = 21 + i + Math.floor(t * 8) * 5;
      const from = -100 + out(t * 1.3 - i * 0.1) * 190, to = -100 + out(t * 2.6 - i * 0.1) * 200;
      if (to - from > 6) flick(g, [(i - 1) * 40 + wide(3), to], [(i - 1) * 40 + wide(3), from], i === 1 ? 9 : 6, wide(4), i === 1 ? MAIN : SECOND, 5);
    }
  },
  // A jagged bolt, redrawn every frame.
  bolt: (g, t) => {
    seed = 900 + Math.floor(t * 8) * 31;
    const n = 6, cut = Math.max(0, (t - 0.45) / 0.55), mid: Point[] = Array.from({ length: n }, (_, i) => [(i % 2 ? 26 : -22) + wide(12), -108 + (i / (n - 1)) * 216]);
    const from = Math.floor(cut * n), fat = 15 * (1 - cut * 0.7);
    if (n - from < 2) return;
    const line = mid.slice(from), side = (k: number) => line.map(([x, y], i): Point => [x + k * fat * (i === 0 || i === line.length - 1 ? 0.15 : 1), y - k * fat * 0.35]);
    blot(g, [...side(1), ...side(-1).reverse()], MAIN, 7);
  },
};

function sheet(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * FRAMES; canvas.height = CELL * KINDS.length;
  const g = canvas.getContext('2d')!;
  KINDS.forEach((kind, row) => { for (let f = 0; f < FRAMES; f++) {
    g.save();
    g.beginPath(); g.rect(f * CELL + 1, row * CELL + 1, CELL - 2, CELL - 2); g.clip();
    g.translate((f + 0.5) * CELL, (row + 0.5) * CELL);
    DRAW[kind](g, f / FRAMES);
    g.restore();
  } });
  const t = new THREE.CanvasTexture(canvas);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.flipY = false;
  return t;
}

interface Mark { kind: number; age: number; speed: number; p: THREE.Vector3; v: THREE.Vector3; size: number; turn: number; tall: number; big: boolean; follow: boolean }
export interface MarkOptions {
  main: number; second?: number; light?: number;
  size: number; turn?: number;
  /** Stretch upwards. */
  tall?: number;
  /** Drawings per second, if not twelve. */
  speed?: number;
  v?: [number, number, number];
  /** Big drawings are wiped away when the next choice opens, so they can never cover a gate. */
  big?: boolean;
  /** Stays with the runner. */
  follow?: boolean;
}

/** All drawings on screen, in one draw call. */
export class Strokes {
  readonly mesh: THREE.Mesh;
  private marks: Mark[] = [];
  private next = 0;
  private at = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4);
  private how = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4);
  private main = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
  private second = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
  private light = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
  private tint = new THREE.Color();

  constructor() {
    const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1);
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    for (const [name, a] of [['aAt', this.at], ['aHow', this.how], ['aMain', this.main], ['aSecond', this.second], ['aLight', this.light]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
    g.instanceCount = POOL;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uSheet: { value: sheet() }, uInk: { value: new THREE.Color(C.ink) } },
      vertexShader: /* glsl */ `
        attribute vec4 aAt, aHow; attribute vec3 aMain, aSecond, aLight;
        varying vec2 vUv; varying vec3 vMain, vSecond, vLight;
        void main() {
          // aHow: drawing, row, turn, stretch.
          float c = cos(aHow.z), s = sin(aHow.z);
          vec2 q = mat2(c, s, -s, c) * (position.xy * vec2(1.0, aHow.w)) * aAt.w;
          vec4 p = modelViewMatrix * vec4(aAt.xyz, 1.0);
          p.xy += q;
          vUv = (vec2(position.x + 0.5, 0.5 - position.y) + aHow.xy) / vec2(${FRAMES}.0, ${KINDS.length}.0);
          vMain = aMain; vSecond = aSecond; vLight = aLight;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSheet; uniform vec3 uInk; varying vec2 vUv; varying vec3 vMain, vSecond, vLight;
        // Hard edges at any size, one pixel soft.
        float cut(float a) { return clamp((a - 0.5) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0); }
        void main() {
          vec4 c = texture2D(uSheet, vUv);
          float a = cut(c.a);
          if (a < 0.02) discard;
          vec3 k = uInk;
          k = mix(k, vSecond, cut(c.g)); k = mix(k, vMain, cut(c.r)); k = mix(k, vLight, cut(c.b));
          gl_FragColor = vec4(k, a);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    for (let i = 0; i < POOL; i++) this.marks.push({ kind: 0, age: 99, speed: 12, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 0, turn: 0, tall: 1, big: false, follow: false });
  }

  add(kind: Stroke, x: number, y: number, z: number, o: MarkOptions): void {
    const i = this.next, m = this.marks[i]!;
    this.next = (i + 1) % POOL;
    m.kind = KINDS.indexOf(kind); m.age = 0; m.speed = o.speed ?? PER_SECOND;
    m.p.set(x, y, z); m.v.set(...(o.v ?? [0, 0, 0]));
    m.size = o.size; m.turn = o.turn ?? 0; m.tall = o.tall ?? 1; m.big = o.big ?? false; m.follow = o.follow ?? false;
    this.tint.set(o.main).toArray(this.main.array, i * 3);
    this.tint.set(o.second ?? o.main).toArray(this.second.array, i * 3);
    this.tint.set(o.light ?? C.paper).toArray(this.light.array, i * 3);
    this.main.needsUpdate = this.second.needsUpdate = this.light.needsUpdate = true;
  }

  /** Wipe the big drawings, or all of them. */
  clear(all = false): void {
    for (const m of this.marks) if (all || m.big) m.age = 99;
  }

  /** Large drawings on screen right now, for the browser check. */
  get big(): number {
    return this.marks.filter((m) => m.big && m.age * m.speed < FRAMES).length;
  }

  update(dt: number, moved: number, still: boolean): void {
    let any = false;
    this.marks.forEach((m, i) => {
      m.age += dt;
      const frame = Math.floor(m.age * m.speed), on = frame < FRAMES && !(still && m.kind === KINDS.indexOf('dash'));
      any ||= on;
      if (on) { m.p.addScaledVector(m.v, dt); if (m.follow) m.p.x += moved; }
      this.at.setXYZW(i, m.p.x, m.p.y, m.p.z, on ? m.size : 0);
      // With reduced motion a drawing is one still picture.
      this.how.setXYZW(i, still ? 2 : Math.min(frame, FRAMES - 1), m.kind, m.turn, m.tall);
    });
    this.mesh.visible = any;
    this.at.needsUpdate = this.how.needsUpdate = true;
  }
}
