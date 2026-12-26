import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, hull, lineMaterial, mixPaint, NOISE, press } from './ink.ts';
import { C, MOODS, type Mood } from './palette.ts';

/** Where the walkway stops and the giant begins. */
export const END = -76;
const PERIOD = 27;
const LONG = 104;
const FRONT = 24;
const SEAT = 1.95;
const MOTES = 150;

/** Eight castle guards, seen as shadows against lit paper. */
function drawGuards(g: CanvasRenderingContext2D): void {
  g.lineJoin = g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    g.save();
    g.beginPath(); g.rect((i % 4) * 256 + 2, Math.floor(i / 4) * 256 + 2, 252, 252); g.clip();
    g.translate((i % 4) * 256 + 128, Math.floor(i / 4) * 256);
    const dark = '#191433', cloth = ['#3b3270', '#5a2f5c', '#2c4377', '#4a3a6e'][i % 4]!;
    const arm = (pts: number[][]) => { g.lineWidth = 26; g.strokeStyle = dark; g.beginPath(); for (const [x, y] of pts) g.lineTo(x!, y!); g.stroke(); };
    // Wide sleeves and shoulders, narrow belt.
    g.fillStyle = dark; g.beginPath(); g.moveTo(-34, 142); g.lineTo(-74, 176); g.lineTo(-56, 262); g.lineTo(56, 262); g.lineTo(74, 176); g.lineTo(34, 142); g.fill();
    g.fillStyle = cloth; g.beginPath(); g.moveTo(-24, 146); g.lineTo(0, 196); g.lineTo(24, 146); g.lineTo(40, 262); g.lineTo(-40, 262); g.fill();
    g.fillStyle = dark; g.beginPath(); g.arc(0, 116, 33, 0, 7); g.fill();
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

/** Rows of round roof tiles, drawn in greys so the mood can colour them. */
function drawTiles(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#8f8f9c'; g.fillRect(0, 0, 512, 256);
  for (let x = 0; x < 16; x++) {
    const f = g.createLinearGradient(x * 32, 0, x * 32 + 32, 0);
    f.addColorStop(0, '#3a3a48'); f.addColorStop(0.3, '#b9bccb'); f.addColorStop(0.5, '#ffffff'); f.addColorStop(0.7, '#8c8e9e'); f.addColorStop(1, '#3a3a48');
    g.fillStyle = f; g.fillRect(x * 32, 0, 32, 256);
  }
  g.fillStyle = 'rgba(20,16,40,0.6)';
  for (let y = 0; y < 8; y++) g.fillRect(0, y * 32, 512, 6);
  g.fillStyle = '#15112c'; g.fillRect(0, 236, 512, 20);
  for (let x = 0; x < 16; x++) { g.fillStyle = '#e8ecf6'; g.beginPath(); g.arc(x * 32 + 16, 240, 11, 0, 7); g.fill(); g.fillStyle = '#4a4a5c'; g.beginPath(); g.arc(x * 32 + 16, 240, 5, 0, 7); g.fill(); }
}

/** Overlapping wave scales along the low walls. */
function drawWaves(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#17204e'; g.fillRect(0, 0, 512, 128);
  for (let r = 0; r < 6; r++) for (let i = -1; i < 9; i++) {
    const x = i * 64 + (r % 2) * 32, y = r * 24 + 24;
    for (const [rad, color] of [[32, '#17204e'], [29, '#d8e6ee'], [25, '#2c4a96'], [17, '#d8e6ee'], [14, '#2c4a96'], [6, '#d8e6ee']] as const) { g.fillStyle = color; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
  }
  g.fillStyle = '#17132e'; g.fillRect(0, 0, 512, 9); g.fillRect(0, 119, 512, 9);
}

/** One storey of a castle keep, with its curved roof, from the bottom up. */
function drawKeep(g: CanvasRenderingContext2D, x: number, base: number, unit: number, storeys: number, seed: number, windows = false): void {
  let y = base, w = unit * 5.4;
  g.fillStyle = windows ? 'rgba(0,0,0,0)' : '#ffffff';
  g.beginPath(); g.moveTo(x - w * 0.78, y + unit * 1.6); g.quadraticCurveTo(x - w * 0.56, y + unit * 0.6, x - w * 0.5, y); g.lineTo(x + w * 0.5, y); g.quadraticCurveTo(x + w * 0.56, y + unit * 0.6, x + w * 0.78, y + unit * 1.6); g.fill();
  for (let s = 0; s < storeys; s++) {
    const h = unit * (0.95 - s * 0.06);
    g.fillStyle = windows ? 'rgba(0,0,0,0)' : '#e4e4f0'; g.fillRect(x - w * 0.42, y - h, w * 0.84, h + 1);
    const n = Math.max(2, Math.round(5 - s));
    for (let i = 0; i < n; i++) if (windows && (i * 7 + s * 3 + seed) % 4) { g.fillStyle = '#ffd76a'; g.shadowColor = '#ff9a2e'; g.shadowBlur = unit * 0.35; g.fillRect(x - w * 0.33 + (i / (n - 1)) * w * 0.66 - unit * 0.12, y - h * 0.72, unit * 0.24, h * 0.42); }
    y -= h;
    const o = w * 0.62, r = unit * 0.62;
    g.shadowBlur = 0; g.fillStyle = windows ? 'rgba(0,0,0,0)' : '#ffffff'; g.beginPath(); g.moveTo(x - o, y - r * 0.12); g.quadraticCurveTo(x - w * 0.42, y + r * 0.1, x - w * 0.3, y - r); g.lineTo(x + w * 0.3, y - r); g.quadraticCurveTo(x + w * 0.42, y + r * 0.1, x + o, y - r * 0.12); g.lineTo(x + w * 0.46, y + r * 0.22); g.lineTo(x - w * 0.46, y + r * 0.22); g.fill();
    y -= r * 0.8; w *= 0.8;
  }
  g.fillStyle = windows ? 'rgba(0,0,0,0)' : '#ffffff'; g.beginPath(); g.moveTo(x - w * 0.34, y); g.lineTo(x, y - unit * 0.7); g.lineTo(x + w * 0.34, y); g.fill();
}

const KEEPS: [number, number, number, number, number][] = [
  [770, 500, 58, 5, 1],
  [1310, 515, 50, 4, 2],
  [480, 560, 40, 3, 3],
  [1600, 560, 42, 3, 0],
  [960, 585, 30, 2, 2],
  [1130, 585, 30, 2, 1],
];

/** Everything that is not the run itself: sky, moon, castle, galleries, guards and lanterns. */
export class World {
  readonly root = new THREE.Group();
  /** 0 to 1: how hard the guards are jumping. */
  heat = 0;
  readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  readonly wall = mixPaint(MOODS[0]!.wall, MOODS[0]!.wallShade);
  readonly trim = mixPaint(MOODS[0]!.trim, C.ink);
  private sky = { uHigh: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uMoon: { value: new THREE.Color() }, uAt: { value: new THREE.Vector2() }, uTall: { value: 1 }, uDrift: { value: 0 } };
  private court = mixPaint(MOODS[0]!.court, MOODS[0]!.courtShade, THREE.FrontSide, true);
  private stand = new THREE.MeshBasicMaterial({ color: MOODS[0]!.stand, side: THREE.DoubleSide });
  private readonly tiles: THREE.MeshBasicMaterial;
  private guards = { uHop: { value: 0.2 }, uTime: press.uTime };
  private motes = { uFire: { value: 0 }, uTime: press.uTime, uAlong: { value: 0 }, uScale: { value: 1 } };
  private cloud: THREE.Points;
  private seats = new THREE.Group();
  private lanterns = new THREE.Group();
  private readonly planks: THREE.Texture;
  /** Textures that slide past with the walkway. */
  private passing: THREE.Texture[] = [];
  private readonly far: THREE.MeshBasicMaterial;
  private readonly mist: THREE.MeshBasicMaterial;
  private from = MOODS[0]!;
  private to = MOODS[0]!;
  private blend = 1;
  private a = new THREE.Color();
  private b = new THREE.Color();
  private hop = 0;

  constructor() {
    this.sun.position.set(-8, 16, 11);
    this.sun.target.position.set(0, 0, -8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 22, bottom: -18, near: 1, far: 64 });
    this.root.add(this.sun, this.sun.target);

    // Sky: one long fade of ink, a moon behind the giant's head, and flat bands of cloud.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthWrite: false, uniforms: this.sky,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.99999, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uHigh, uLow, uMoon; uniform vec2 uAt; uniform float uTall, uDrift;
        ${NOISE}
        void main() {
          vec2 p = (gl_FragCoord.xy - uAt) / uTall;
          float h = clamp((p.y + 0.2) / 0.52, 0.0, 1.0);
          vec3 c = mix(uLow, uHigh, pow(h, 0.72));
          float d = length(p - vec2(0.0, 0.015));
          c = mix(c, uMoon, 0.22 * smoothstep(0.55, 0.3, d));
          float disc = smoothstep(0.302, 0.3, d);
          float sea = smoothstep(0.52, 0.56, noise2(p * 9.0 + 3.0)) * 0.1;
          c = mix(c, uMoon * (1.0 - sea), disc);
          // Two layers of cloud, each cut out flat with an ink edge, like a second woodblock.
          for (int i = 0; i < 2; i++) {
            float k = float(i);
            vec2 q = vec2(p.x * (1.5 + k) + uDrift * (0.4 + k * 0.5) + k * 7.3, p.y * (8.0 + k * 4.0));
            float n = noise2(q) * 0.68 + noise2(q * vec2(2.1, 1.6) + 4.0) * 0.32;
            float t = 0.6 + 0.16 * smoothstep(0.0, 0.34, abs(p.y + 0.1 - k * 0.24));
            float in_ = smoothstep(t, t + 0.012, n);
            float edge = in_ * (1.0 - smoothstep(t + 0.02, t + 0.045, n));
            vec3 puff = mix(mix(uLow, uMoon, 0.2), uHigh, 0.08 + 0.34 * smoothstep(t + 0.02, t + 0.26, n) + h * 0.2);
            c = mix(c, puff, in_ * 0.92);
            c = mix(c, uHigh * 0.7, edge * 0.55);
          }
          // Grain of the paper.
          c *= 0.965 + 0.07 * noise2(gl_FragCoord.xy * vec2(0.09, 0.5));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.frustumCulled = false;
    // Drawn after every solid thing, so only the sky you can see costs anything.
    sky.renderOrder = 10;
    this.root.add(sky);

    // The walkway: long polished planks.
    this.planks = canvasTexture(512, 1024, (g) => {
      const wide = 512 / 7;
      for (let i = 0; i < 7; i++) {
        g.fillStyle = `rgba(${i % 2 ? '255,236,214' : '30,16,48'},${[0.1, 0.12, 0.05, 0.16, 0.12, 0.08, 0.14][i]})`;
        g.fillRect(i * wide, 0, wide, 1024);
        g.fillStyle = 'rgba(24,14,42,0.6)';
        g.fillRect(i * wide - 2, 0, 4, 1024);
        const cut = (i * 397) % 1024;
        g.fillRect(i * wide, cut, wide, 6);
        g.beginPath(); for (const x of [0.2, 0.8]) for (const y of [-16, 22]) { g.moveTo(i * wide + wide * x, cut + y); g.arc(i * wide + wide * x, cut + y, 4, 0, 7); } g.fill();
        g.strokeStyle = 'rgba(24,14,42,0.2)'; g.lineWidth = 2;
        for (let k = 0; k < 3; k++) { g.beginPath(); const x = i * wide + wide * (0.25 + k * 0.25); g.moveTo(x, 0); g.bezierCurveTo(x + 9, 300, x - 9, 700, x, 1024); g.stroke(); }
      }
      g.fillStyle = 'rgba(255,240,210,0.75)';
      for (const x of [8, 498]) g.fillRect(x, 0, 6, 1024);
    });
    this.planks.wrapT = THREE.RepeatWrapping;
    this.planks.repeat.y = LONG / PERIOD;
    this.planks.anisotropy = 8;
    const middle = FRONT - LONG / 2;
    const deck = this.box(12.6, 1.4, LONG, this.court.material, 0, -0.7, middle, 5);
    deck.receiveShadow = true;
    const lines = new THREE.Mesh(new THREE.PlaneGeometry(12.4, LONG).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.planks, transparent: true, depthWrite: false }));
    lines.position.set(0, 0.015, middle);
    this.root.add(deck, lines);

    // Lit galleries down each side.
    const waves = this.slider(512, 128, drawWaves), screens = this.slider(1024, 256, drawScreens), roof = this.slider(512, 256, drawTiles);
    this.tiles = new THREE.MeshBasicMaterial({ map: roof, side: THREE.DoubleSide });
    const wave = new THREE.MeshBasicMaterial({ map: waves, side: THREE.DoubleSide });
    const lit = new THREE.MeshBasicMaterial({ map: screens, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const strip = (x0: number, y0: number, x1: number, y1: number, m: THREE.Material, period: number) => this.root.add(this.strip(s * x0, y0, s * x1, y1, m, period));
      strip(7.28, 0, 7.28, 1.5, wave, 6);
      this.root.add(this.box(0.5, 0.26, LONG, this.trim.material, s * 7.5, 1.6, middle, 3.4), this.box(1.2, 1, LONG, this.stand, s * 6.9, -0.8, middle, 0));
      strip(7.5, 1.35, 11, 1.35, this.stand, 27);
      strip(11, 1.35, 11, 5.4, lit, 13.5);
      strip(8.5, 5.05, 12.6, 6.9, this.tiles, 9);
      this.root.add(this.box(0.6, 0.5, LONG, this.stand, s * 12.7, 7, middle, 4));
      strip(8.5, 5.05, 12.8, 5.05, this.stand, 27);
    }
    this.root.add(this.seats, this.lanterns);
    this.buildGuards();
    this.buildLanterns();

    // The castle itself, behind the giant, and a bank of mist at its feet.
    this.far = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, map: canvasTexture(2048, 640, (g) => {
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.moveTo(0, 640); g.lineTo(0, 430); g.lineTo(180, 330); g.lineTo(330, 410); g.lineTo(560, 250); g.lineTo(760, 420); g.lineTo(1160, 440); g.lineTo(1430, 270); g.lineTo(1640, 400); g.lineTo(1850, 300); g.lineTo(2048, 430); g.lineTo(2048, 640); g.fill();
      for (const keep of KEEPS) drawKeep(g, ...keep);
      g.fillStyle = '#ffffff'; g.fillRect(0, 588, 2048, 52);
    }) });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(250, 78), this.far);
    back.position.set(0, 30, END - 34);
    back.renderOrder = -5;
    const windows = new THREE.Mesh(back.geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, map: canvasTexture(2048, 640, (g) => { for (const keep of KEEPS) drawKeep(g, ...keep, true); }) }));
    windows.position.copy(back.position);
    windows.renderOrder = -4;
    this.root.add(windows);
    this.mist = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, opacity: 0.85, map: canvasTexture(4, 128, (g) => {
      const f = g.createLinearGradient(0, 0, 0, 128);
      f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.6, 'rgba(255,255,255,0.8)'); f.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = f; g.fillRect(0, 0, 4, 128);
    }) });
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(260, 24), this.mist);
    bank.position.set(0, 0, END - 0.5);
    this.root.add(back, bank);
    this.cloud = this.buildMotes();
    this.paintMood(MOODS[0]!, MOODS[0]!, 1);
  }

  private slider(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
    const t = canvasTexture(w, h, draw);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    this.passing.push(t);
    return t;
  }

  /** A band running the whole length of the walkway, from one edge line to another. Every period divides 27. */
  private strip(x0: number, y0: number, x1: number, y1: number, m: THREE.Material, period: number): THREE.Mesh {
    const g = new THREE.BufferGeometry(), a = FRONT, b = FRONT - LONG;
    // The texture slides one whole turn per period, so all bands share one offset per 27 units.
    const u = (z: number) => z / period;
    g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, a, x0, y0, b, x1, y1, a, x1, y1, b], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u(a), 0, u(b), 0, u(a), 1, u(b), 1], 2));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.period = period;
    const map = (m as THREE.MeshBasicMaterial).map;
    if (map) map.userData.period = period;
    return mesh;
  }

  private box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, line: number): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    if (line) mesh.add(new THREE.Mesh(hull(mesh.geometry), lineMaterial(line)));
    return mesh;
  }

  private buildGuards(): void {
    const rows = [[9.1, 2.45], [10.1, 2.7]] as const;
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
    const at = new Float32Array(count * 3), who = new Float32Array(count * 2);
    let n = 0;
    for (const s of [-1, 1]) rows.forEach(([x, y], r) => { for (let i = 0; i < perRow; i++, n++) {
      // The pattern repeats every eight places, so sliding back by eight is invisible.
      const k = (i % 8) * 5 + r * 3 + (s > 0 ? 4 : 0);
      at.set([s * x + Math.sin(k * 7.7) * 0.25, y, 12 - i * SEAT - (r % 2) * 0.95], n * 3);
      who.set([k % 8, ((k * 0.37) % 1) * 6.28], n * 2);
    } });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 2));
    g.instanceCount = count;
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

  /** Paper lanterns on posts along both edges, with a soft card of light around each. */
  private buildLanterns(): void {
    const posts: THREE.BufferGeometry[] = [], shades: THREE.BufferGeometry[] = [], glows: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
      const x = s * 7.5, z = 12 - i * 9;
      posts.push(new THREE.CylinderGeometry(0.09, 0.12, 3.2, 8).translate(x, 3.2, z), new THREE.BoxGeometry(1.1, 0.12, 0.14).translate(x - s * 0.4, 4.75, z));
      shades.push(new THREE.SphereGeometry(0.42, 14, 10).scale(1, 1.25, 1).translate(x - s * 0.78, 4.05, z));
      posts.push(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12).translate(x - s * 0.78, 4.6, z), new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12).translate(x - s * 0.78, 3.52, z));
      glows.push(new THREE.PlaneGeometry(3.6, 3.6).translate(x - s * 0.78, 4.05, z + 0.5));
    }
    const wood = mergeGeometries(posts), paper = mergeGeometries(shades);
    const halo = canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      f.addColorStop(0, 'rgba(255,190,90,0.75)'); f.addColorStop(0.4, 'rgba(255,140,50,0.24)'); f.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    });
    const glow = new THREE.Mesh(mergeGeometries(glows), new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    glow.renderOrder = 6;
    const stripes = canvasTexture(8, 64, (g) => { g.fillStyle = '#ffe9a8'; g.fillRect(0, 0, 8, 64); g.fillStyle = '#ff9d3a'; for (let y = 0; y < 64; y += 9) g.fillRect(0, y, 8, 3); });
    this.lanterns.add(new THREE.Mesh(wood, this.stand), new THREE.Mesh(paper, new THREE.MeshBasicMaterial({ map: stripes })), new THREE.Mesh(hull(paper), lineMaterial(3)), glow);
    for (const m of this.lanterns.children) m.frustumCulled = false;
  }

  /** Petals at first, sparks by the end. The graphics card moves them. */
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
          vec3 pink = mix(vec3(1.0, 0.78, 0.86), vec3(1.0, 0.94, 0.95), vSeed), hot = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.85, 0.4), vSeed);
          gl_FragColor = vec4(mix(pink, hot, uFire), 0.92);
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    this.root.add(points);
    return points;
  }

  /** 0 moonrise, 1 the violet hour, 2 the castle on fire. */
  mood(index: number, now = false): void {
    const next = MOODS[index]!;
    if (next === this.to && !now) return;
    this.from = this.to;
    this.to = next;
    this.blend = now ? 1 : 0;
    this.paintMood(this.from, next, this.blend);
  }

  private paintMood(from: Mood, to: Mood, k: number): void {
    const mix = (into: THREE.Color, key: Exclude<keyof Mood, 'fire'>) => into.copy(this.a.set(from[key]).lerp(this.b.set(to[key]), k));
    mix(this.sky.uHigh.value, 'high'); mix(this.sky.uLow.value, 'low'); mix(this.sky.uMoon.value, 'moon');
    mix(this.court.base, 'court'); mix(this.court.shade, 'courtShade');
    mix(this.wall.base, 'wall'); mix(this.wall.shade, 'wallShade');
    mix(this.trim.base, 'trim'); mix(this.stand.color, 'stand'); mix(this.tiles.color, 'trim');
    mix(press.uTint.value, 'tint'); mix(press.uHaze.value, 'low'); mix(press.uRim.value, 'rim');
    mix(this.far.color, 'far'); mix(this.mist.color, 'low');
    this.motes.uFire.value = from.fire + (to.fire - from.fire) * k;
  }

  update(dt: number, distance: number, still: boolean): void {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt * 2.4);
      this.paintMood(this.from, this.to, this.blend);
    }
    this.hop += (this.heat - this.hop) * Math.min(1, dt * 4);
    this.guards.uHop.value = still ? 0 : this.hop;
    this.cloud.visible = !still;
    this.motes.uAlong.value = distance * 0.6;
    this.seats.position.z = distance % (SEAT * 8);
    this.lanterns.position.z = distance % 9;
    this.planks.offset.y = distance / PERIOD;
    for (const t of this.passing) t.offset.x = -((distance / (t.userData.period as number)) % 1);
    if (!still) this.sky.uDrift.value += dt * 0.05;
  }

  /** The moon hangs behind the giant's head, wherever that is on screen. */
  burstFrom(x: number, y: number, tall: number): void {
    this.sky.uAt.value.set(x, y);
    this.sky.uTall.value = tall;
    this.motes.uScale.value = tall;
  }
}
