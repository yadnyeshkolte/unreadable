import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GAME } from '../engine/config.ts';
import type { Hint } from '../engine/run.ts';
import type { Gate, Outcome, Wall } from '../engine/types.ts';
import { canvasTexture, css, outline, paint, part, press } from './ink.ts';
import { C } from './palette.ts';
import { Runner } from './runner.ts';
import { Giant, SmallScout, star } from './scout.ts';
import { END, World } from './world.ts';

/** Distance between two walls. */
export const GAP = 27;
export const LANES = [-3.5, 0, 3.5] as const;
const GATE_W = 2.6;
const GATE_H = 3.8;
const WALL_W = 12.6;
const WALL_H = 5;
const VISIBLE = 4;
const FUSE = 11.6;
const BITS = 220;
const PUFFS = 26;
/** Walls spring up out of the court this far away. */
const RISE = 60;

const ARROWS = [-Math.PI / 2, 0, Math.PI / 2];
/** Each gate has its own colour, so it can be told apart from across a hall. */
const GATE_COLORS = [0x19c8ff, 0xffd21f, 0xff8a3c];

function gatePaper(gate: number): THREE.CanvasTexture {
  return canvasTexture(384, 560, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 384, 560);
    // Rays and print dots in the gate's own colour.
    g.fillStyle = css(GATE_COLORS[gate]!);
    for (let y = 0; y < 34; y++) for (let x = 0; x < 24; x++) {
      const px = x * 17 + (y % 2) * 8.5, py = y * 17;
      const away = Math.hypot((px - 192) / 192, (py - 280) / 280);
      g.beginPath(); g.arc(px, py, Math.max(0, Math.min(12.5, (away - 0.42) * 15)), 0, 7); g.fill();
    }
    // Low on the paper, so a coin above it never hides the arrow.
    g.translate(192, 344);
    g.rotate(ARROWS[gate]!);
    g.lineJoin = 'round';
    g.beginPath();
    for (const [x, y] of [[0, -142], [134, -6], [58, -6], [58, 136], [-58, 136], [-58, -6], [-134, -6]] as const) g.lineTo(x, y);
    g.closePath();
    g.lineWidth = 34; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = css(C.ink); g.fill();
    g.lineWidth = 10; g.strokeStyle = css(C.ink); g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.lineWidth = 16; g.strokeRect(0, 0, 384, 560);
  });
}

/** What is left hanging in the gate once somebody has gone through it. */
function tornEdge(): THREE.CanvasTexture {
  return canvasTexture(384, 560, (g) => {
    const rag: [number, number][] = [];
    const rnd = (i: number) => (Math.sin(i * 127.1) * 43758.5) % 1;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, r = i % 2 ? 0.7 : 0.92 + Math.abs(rnd(i)) * 0.12;
      const k = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.72;
      rag.push([192 + Math.cos(a) * k * 186, 280 + Math.sin(a) * k * 272]);
    }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 384, 560);
    g.beginPath(); for (const [x, y] of rag) g.lineTo(x, y); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = css(C.ink); g.stroke();
    g.globalCompositeOperation = 'destination-out'; g.fill();
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 16; g.strokeRect(0, 0, 384, 560);
  });
}

interface WallSet {
  root: THREE.Group;
  sheets: THREE.Mesh[];
  torn: THREE.Mesh[];
  coin: THREE.Group;
  bigCoin: THREE.Group;
  fuse: THREE.Group;
  index: number;
}

interface Bit { p: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; turn: THREE.Euler; life: number; size: number; fall: number }
interface Puff { p: THREE.Vector3; life: number; size: number }

const backOut = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/** Draws the run. It holds no rules: `play.ts` tells it what happened. */
export class Stage {
  /** How far the runner has come. */
  distance = 0;
  /** Sideways position, in world units. */
  lane = 0;
  /** 0 when running, 0 to 1 through a somersault. */
  flip = 0;
  /** 0 to 1 while diving at a gate. */
  leap = 0;
  calm = false;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
  private world = new World();
  private runner = new Runner();
  private giant = new Giant();
  private catcher = new SmallScout();
  private catcherAt = -1;
  private sets: WallSet[] = [];
  private studs: THREE.BufferGeometry | undefined;
  private walls: readonly Wall[] = [];
  private bits: Bit[] = [];
  private bitMesh: THREE.InstancedMesh;
  private nextBit = 0;
  private puffs: Puff[] = [];
  private puffMesh: THREE.InstancedMesh;
  private nextPuff = 0;
  private puffWait = 0;
  private rush: { uAmount: { value: number }; uInk: { value: THREE.Color }; uTime: { value: number }; uSize: { value: THREE.Vector2 } };
  private rushMesh: THREE.Mesh;
  private bang = new THREE.Group();
  private bangFor = 0;
  private bangAt = 0;
  private shake = 0;
  private kick = 0;
  private flash = 0;
  private streak = 0;
  private lastLane = 0;
  private clock = 0;
  private hero = 1;
  private wantHero = 1;
  private scratch = new THREE.Object3D();
  private point = new THREE.Vector3();
  private look = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private slide = 0;
  private wantSlide = 0;
  private lens = 50;
  private sharp = 2;
  private slow = 0;
  private frames = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog(0xffffff, 60, 190);
    this.scene.fog.color = press.uHaze.value;
    this.giant.root.position.set(0, 0, END - 7);
    this.runner.root.scale.setScalar(0.88);
    this.scene.add(this.world.root, this.runner.root, this.runner.tails, this.giant.root, this.catcher.root);
    this.catcher.root.visible = false;

    const papers = [0, 1, 2].map((g) => new THREE.MeshBasicMaterial({ map: gatePaper(g) }));
    const torn = new THREE.MeshBasicMaterial({ map: tornEdge(), alphaTest: 0.5, side: THREE.DoubleSide });
    for (let i = 0; i < VISIBLE; i++) this.sets.push(this.buildWall(papers, torn));

    // Paper scraps.
    const scrap = new THREE.BufferGeometry();
    const rim = [[-0.5, -0.34], [0.12, -0.5], [0.52, -0.18], [0.36, 0.42], [-0.22, 0.5]] as const;
    const at: number[] = [], tone: number[] = [];
    // An ink edge with the coloured paper sitting just in front of it, on both sides.
    for (const [z, k, light] of [[0, 1, 0.012], [0.02, 0.72, 1], [-0.02, 0.72, 1]] as const) for (let i = 1; i < 4; i++) for (const j of [0, i, i + 1]) {
      at.push(rim[j]![0] * k, rim[j]![1] * k, z);
      tone.push(light, light, light * (light < 1 ? 4 : 1));
    }
    scrap.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    scrap.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
    this.bitMesh = new THREE.InstancedMesh(scrap, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }), BITS);
    this.bitMesh.frustumCulled = false;
    for (let i = 0; i < BITS; i++) {
      this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: new THREE.Vector3(), turn: new THREE.Euler(), life: 0, size: 0, fall: 15 });
      this.bitMesh.setColorAt(i, new THREE.Color(C.paper));
    }
    const puff = new THREE.SphereGeometry(0.5, 12, 9);
    this.puffMesh = new THREE.InstancedMesh(puff, paint(C.paper, 0xffc79e), PUFFS);
    this.puffMesh.frustumCulled = false;
    const puffLine = new THREE.InstancedMesh(puff, new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide }), PUFFS);
    puffLine.frustumCulled = false;
    puffLine.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 16), 16);
    this.puffMesh.add(puffLine);
    for (let i = 0; i < PUFFS; i++) this.puffs.push({ p: new THREE.Vector3(), life: 0, size: 0 });

    // Ink speed lines around the edge of the picture. The middle, where the gates are, stays clear.
    this.rush = { uAmount: { value: 0 }, uInk: { value: new THREE.Color(C.paper) }, uTime: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) } };
    this.rushMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: this.rush,
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uAmount, uTime; uniform vec3 uInk; uniform vec2 uSize; varying vec2 vAt;
        float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
        void main() {
          vec2 p = vAt * vec2(uSize.x / uSize.y, 1.0);
          float d = length(vAt * vec2(0.86, 1.0));
          float a = atan(p.y, p.x) * 34.0;
          float id = floor(a) + floor(uTime * 16.0) * 57.0;
          float width = (d - (1.28 - uAmount * 0.55 + hash(id) * 0.5)) * (0.9 + hash(id + 7.0));
          float line = step(abs(fract(a) - 0.5), clamp(width, 0.0, 0.42)) * step(0.35, hash(id + 3.0));
          if (line < 0.5) discard;
          gl_FragColor = vec4(uInk, 0.92);
          #include <colorspace_fragment>
        }`,
    }));
    this.rushMesh.frustumCulled = false;
    this.rushMesh.renderOrder = 20;
    // The impact star behind a catch.
    const spikes = new THREE.Shape();
    for (let i = 0; i < 26; i++) {
      const r = i % 2 ? 2.1 : 3.1 + ((i * 7) % 5) * 0.24, a = (i / 26) * Math.PI * 2;
      spikes[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    const flat = new THREE.ShapeGeometry(spikes);
    [[1.1, C.ink], [1.02, C.marker], [0.8, C.coin], [0.56, C.paper]].forEach(([size, color], i) => {
      const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ color }));
      m.scale.setScalar(size!);
      m.position.z = i * 0.03;
      this.bang.add(m);
    });
    this.bang.visible = false;
    this.scene.add(this.bang, this.bitMesh, this.puffMesh, this.rushMesh);
    this.resize();
  }

  /** Put up a fresh set of walls and send the runner back to the start. */
  reset(walls: readonly Wall[]): void {
    this.walls = walls;
    this.distance = 0;
    this.lane = this.lastLane = 0;
    this.flip = this.leap = 0;
    this.shake = this.kick = this.flash = this.bangFor = 0;
    this.catcherAt = -1;
    this.catcher.root.visible = false;
    for (const b of this.bits) b.life = 0;
    for (const p of this.puffs) p.life = 0;
    this.sets.forEach((s, i) => this.dress(s, i));
    this.world.mood(0, true);
    this.world.heat = 0.15;
    this.giant.calmDown();
    this.wear(0);
  }

  /** Draw every mood once, so nothing has to be prepared in the middle of a run. */
  warm(): void {
    this.catcher.root.visible = this.rushMesh.visible = this.bang.visible = true;
    for (const m of [2, 1, 0]) {
      this.world.mood(m, true);
      this.renderer.compile(this.scene, this.camera);
    }
    this.catcher.root.visible = false;
  }

  /** The giant hears what the player hears: how sure, and which habit. Never which gate. */
  think(index: number, hint: Hint, last: Outcome | null): void {
    this.world.mood(index < GAME.rounds / 3 ? 0 : index < (GAME.rounds * 2) / 3 ? 1 : 2);
    this.giant.think(hint, last);
  }

  wear(streak: number): void {
    this.streak = streak;
    this.runner.wear(streak);
    this.world.heat = Math.min(1, 0.15 + streak * 0.075);
  }

  /** The scout was behind this gate all along. Rip its paper away and show it. */
  revealScout(index: number, guess: Gate, caught: boolean): void {
    const set = this.setFor(index);
    if (!set) return;
    this.catcherAt = index;
    this.catcher.root.visible = true;
    this.catcher.root.position.set(LANES[guess], 0, this.zOf(index) - 0.9);
    this.catcher.appear(caught);
    // A coin at the guarded gate is the scout's now, and it must not hide the scout's face.
    if (set.coin.position.x === LANES[guess]) set.coin.visible = set.bigCoin.visible = false;
    this.tear(set, guess, 16);
  }

  burst(index: number, gate: Gate, coin: 'none' | 'small' | 'big'): void {
    const set = this.setFor(index);
    this.giant.react('escaped');
    this.kick = coin === 'big' ? 1 : 0.7;
    if (!set) return;
    this.tear(set, gate, 34);
    if (coin !== 'none') {
      set.coin.visible = set.bigCoin.visible = false;
      this.spray(LANES[gate], 2.4, -1, coin === 'big' ? 60 : 20, [C.coin, C.coinShade, C.paper], 12);
    }
  }

  /** 1 down to 0 while choosing. */
  burn(index: number, left: number): void {
    for (const s of this.sets) {
      const mine = s.index === index && left > 0;
      s.fuse.visible = mine;
      if (mine) s.fuse.children[1]!.scale.x = Math.max(0.001, left);
    }
  }

  crash(index: number, gate: Gate | null): void {
    this.shake = 1;
    this.flash = 1;
    this.world.heat = 0;
    this.giant.react('caught');
    this.spray(gate === null ? this.lane : LANES[gate], 2, 0, 26, [C.marker, C.coin, C.paper], 15);
    this.bang.position.set(gate === null ? this.lane : LANES[gate], 2.7, 0);
    this.bangAt = index;
    this.bangFor = 0.5;
  }

  /** Where a gate is on screen, in CSS pixels, with a size to draw around it. */
  gateOnScreen(index: number, gate: Gate): { x: number; y: number; size: number } | null {
    const z = this.zOf(index);
    if (z > 1) return null;
    this.point.set(LANES[gate], GATE_H / 2, z).project(this.camera);
    const x = (this.point.x * 0.5 + 0.5) * this.width;
    const y = (0.5 - this.point.y * 0.5) * this.height;
    this.point.set(LANES[gate], GATE_H, z).project(this.camera);
    return { x, y, size: y - (0.5 - this.point.y * 0.5) * this.height };
  }

  resize(): void {
    const el = this.renderer.domElement;
    this.width = el.clientWidth || 1;
    this.height = el.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.sharp));
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    // Tall phones need a wider lens, or the outer gates fall off the sides.
    const needed = (Math.atan(6.4 / 15.5 / aspect) * 360) / Math.PI;
    this.camera.aspect = aspect;
    this.lens = Math.min(88, Math.max(48, needed));
    press.uDot.value = Math.max(3.4, (this.height * this.renderer.getPixelRatio()) / 210);
    this.rush.uSize.value.set(this.width, this.height);
    this.frame();
  }

  /** On the title the giant comes closer, and the picture moves over to leave room for words. */
  pose(hero: boolean, slide: number): void {
    this.wantHero = hero ? 1 : 0;
    this.wantSlide = slide;
  }

  private frame(): void {
    const s = this.slide * this.width;
    // A tall phone title keeps its words at the top instead, so everything moves down.
    const down = this.camera.aspect < 1 ? this.hero * this.height * 0.13 : 0;
    if (Math.abs(s) > 0.5 || down > 0.5) this.camera.setViewOffset(this.width, this.height, -s, -down, this.width, this.height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    press.uPx.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.height * Math.max(0.75, Math.min(1.5, this.height / 900));
  }

  render(dt: number): void {
    this.clock += dt;
    press.uTime.value = this.rush.uTime.value = this.clock;
    this.watchSpeed(dt);
    const ease = Math.min(1, dt * 3.2);
    this.hero += (this.wantHero - this.hero) * ease;
    this.slide += (this.wantSlide - this.slide) * ease;

    for (const s of this.sets) {
      // A wall that is well behind the camera becomes the next one in the distance.
      if (this.zOf(s.index) > 14) this.dress(s, s.index + VISIBLE);
      const z = this.zOf(s.index);
      s.root.position.z = z;
      s.root.visible = z > -RISE && s.index < this.walls.length;
      // It springs up in the distance, and drops away once passed so the next one is in plain sight.
      const up = Math.min(1, Math.max(0, (z + RISE) / 9));
      const passed = z - 0.7;
      s.root.position.y = passed > 0 ? -Math.min(8, passed * passed * 0.9) : 0;
      s.root.scale.y = Math.max(0.01, this.calm ? up : backOut(up));
      // Coins sway and never turn edge-on, so they can always be seen.
      const sway = Math.sin(this.clock * 3.4 + s.index) * 0.75;
      s.coin.rotation.y = s.bigCoin.rotation.y = sway;
      s.coin.position.y = 3.35 + Math.sin(this.clock * 4) * 0.1;
      s.bigCoin.scale.setScalar(1 + (this.calm ? 0 : Math.sin(this.clock * 7) * 0.06));
    }
    if (this.catcher.root.visible) {
      const z = this.zOf(this.catcherAt);
      // It leans out of the gate to see you coming, and jumps right out when it has you.
      this.catcher.root.position.z = z - 0.45 + (this.catcher.got ? Math.max(0, Math.min(1.9, z + 1.9)) : 0);
      this.catcher.root.position.y = z > 1.6 ? -((z - 1.6) ** 2) * 0.7 : 0;
      this.catcher.pose(dt);
      if (z > 9) this.catcher.root.visible = false;
    }
    this.world.update(dt, this.distance, this.calm);

    const lean = this.calm ? 0 : Math.max(-1, Math.min(1, (this.lane - this.lastLane) / Math.max(dt, 0.001) / 14));
    this.lastLane = this.lane;
    this.runner.root.position.x = this.lane;
    this.runner.pose(this.distance, this.flip, this.leap, lean);
    this.runner.fly(dt, this.clock, this.calm);
    this.bangFor -= dt;
    this.bang.visible = this.bangFor > 0;
    if (this.bang.visible) {
      const t = 1 - this.bangFor / 0.5;
      this.bang.scale.setScalar(this.calm ? 0.8 : 0.84 * Math.min(1, backOut(Math.min(1, t * 4))) * (t > 0.7 ? 1 - (t - 0.7) * 3.2 : 1));
      this.bang.rotation.z = this.calm ? 0 : t * 0.5;
      this.bang.position.z = this.zOf(this.bangAt) + 0.2;
    }
    this.moveBits(dt);
    this.movePuffs(dt);
    this.aimCamera(dt, lean);
    this.renderer.render(this.scene, this.camera);
  }

  /** Numbers for the soak check. */
  get memory() {
    return { ...this.renderer.info.memory };
  }

  private aimCamera(dt: number, lean: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.kick = Math.max(0, this.kick - dt * 2.6);
    this.flash = Math.max(0, this.flash - dt * 3);
    const s = this.calm ? 0 : this.shake * this.shake * 0.5;
    const tall = this.camera.aspect < 0.8 ? 1 : 0;
    const lift = this.flip > 0 ? Math.sin(this.flip * Math.PI) * 1.2 : 0;
    const h = this.hero;
    this.camera.position.set(this.lane * 0.32 + (Math.random() - 0.5) * s, 5.6 + tall + lift - h * 1.5 + (Math.random() - 0.5) * s, 9.2 - this.leap * 0.5);
    this.look.set(this.lane * 0.2, 3.2 - tall * 0.6 + h * 0.15, -9);
    this.camera.up.set(this.calm ? 0 : lean * 0.045, 1, 0);
    this.camera.lookAt(this.look);
    const punch = this.calm ? 0 : this.kick * this.kick * 7 + this.leap * 3 - this.flash * this.flash * 5;
    this.camera.fov = this.lens + punch;
    this.frame();

    const size = 10.7 + h * 3.9;
    this.giant.root.scale.setScalar(size);
    this.giant.root.position.y = size * 1.02 + 6.4 - h * 1.5;
    this.giant.pose(dt, this.clock, this.lane, this.calm);

    this.point.copy(this.giant.root.position).project(this.camera);
    const r = this.renderer.getPixelRatio();
    this.world.burstFrom((this.point.x * 0.5 + 0.5) * this.width * r, (this.point.y * 0.5 + 0.5) * this.height * r, this.height * r);

    const hot = Math.max(0, Math.min(1, (this.streak - 5) / 7)) * 0.42;
    const rush = this.calm ? 0 : Math.max(hot, this.kick * 0.95, this.leap * 0.6, this.flash * 1.1) * (1 - h);
    this.rush.uAmount.value += (rush - this.rush.uAmount.value) * Math.min(1, dt * 16);
    this.rushMesh.visible = this.rush.uAmount.value > 0.04;
    this.rush.uInk.value.set(this.flash > 0.05 ? C.marker : this.streak >= 6 ? C.coin : C.paper);
  }

  /** A slow machine gets a slightly softer picture instead of a slower game. */
  private watchSpeed(dt: number): void {
    this.frames++;
    this.slow += (dt - this.slow) * 0.02;
    if (this.frames > 240 && this.slow > 0.0215 && this.renderer.getPixelRatio() > 0.7) {
      this.sharp = this.renderer.getPixelRatio() * 0.85;
      this.frames = 0;
      this.slow = 0.0166;
      this.resize();
    }
  }

  private zOf(index: number): number {
    return this.distance - (index + 1) * GAP;
  }

  private setFor(index: number): WallSet | undefined {
    return this.sets.find((s) => s.index === index);
  }

  private dress(set: WallSet, index: number): void {
    const wall = this.walls[index];
    set.index = index;
    set.root.position.set(0, 0, this.zOf(index));
    for (const s of set.sheets) s.visible = true;
    for (const s of set.torn) s.visible = false;
    if (!wall) return;
    set.coin.visible = !wall.big;
    set.bigCoin.visible = wall.big;
    set.coin.position.x = set.bigCoin.position.x = LANES[wall.coin];
  }

  private buildWall(papers: THREE.Material[], torn: THREE.Material): WallSet {
    const root = new THREE.Group();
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
    const body = part(new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }), this.world.wall.material, 0, 0, -1, 4.5);
    body.receiveShadow = true;
    const cap = part(new THREE.BoxGeometry(WALL_W + 0.7, 0.55, 1.6), this.world.trim.material, 0, WALL_H + 0.2, -0.5, 4.5);
    root.add(body, cap);
    // Bolts, so the wall has a scale.
    const bolt = new THREE.CylinderGeometry(0.17, 0.17, 0.14, 12).rotateX(Math.PI / 2);
    const bolts: THREE.BufferGeometry[] = [];
    for (const x of [-5.75, -1.75, 1.75, 5.75]) for (const y of [0.5, 4.4]) bolts.push(bolt.clone().translate(x, y, 0.04));
    const studs = new THREE.Mesh(this.studs ??= mergeGeometries(bolts), this.world.trim.material);
    root.add(outline(studs, 2.4));

    const sheet = new THREE.PlaneGeometry(GATE_W, GATE_H);
    const hang = (m: THREE.Material, x: number) => {
      const mesh = new THREE.Mesh(sheet, m);
      mesh.position.set(x, GATE_H / 2, -0.12);
      root.add(mesh);
      return mesh;
    };
    const sheets = LANES.map((x, i) => hang(papers[i]!, x));
    const rags = LANES.map((x) => hang(torn, x));
    const coin = this.buildCoin(0.66, false);
    const bigCoin = this.buildCoin(0.84, true);
    bigCoin.position.y = 3.85;
    coin.position.z = bigCoin.position.z = 0.95;
    root.add(coin, bigCoin);
    this.scene.add(root);
    // The time left, burning down along the top of the wall, right where the player is looking.
    const fuse = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(FUSE, 0.3, 0.1), new THREE.MeshBasicMaterial({ color: C.marker }));
    const slot = new THREE.Mesh(new THREE.BoxGeometry(FUSE + 0.24, 0.52, 0.1), new THREE.MeshBasicMaterial({ color: C.ink }));
    bar.position.z = 0.06;
    fuse.position.set(0, WALL_H + 0.2, 0.33);
    fuse.add(slot, bar);
    root.add(fuse);
    return { root, sheets, torn: rags, coin, bigCoin, fuse, index: 0 };
  }

  private buildCoin(radius: number, big: boolean): THREE.Group {
    const group = new THREE.Group();
    const gold = paint(C.coin, C.coinShade);
    group.add(
      part(new THREE.CylinderGeometry(radius, radius, 0.24, 36).rotateX(Math.PI / 2), gold, 0, 0, 0, 5),
      part(new THREE.TorusGeometry(radius * 0.8, 0.055, 8, 36), paint(C.coinShade, 0xd9541a), 0, 0, 0.12, 0),
    );
    const mark = canvasTexture(128, 128, (g) => star(g, 64, 68, 52));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(radius * 1.3, radius * 1.3), new THREE.MeshBasicMaterial({ map: mark, transparent: true }));
    face.position.z = 0.135;
    group.add(face);
    if (big) {
      // A jagged burst behind the big one. It is worth crossing the court for.
      const burst = new THREE.Shape();
      for (let i = 0; i < 24; i++) {
        const r = radius * (i % 2 ? 1.18 : 1.5), a = (i / 24) * Math.PI * 2;
        burst[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      const flat = new THREE.ShapeGeometry(burst);
      const back = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ color: C.marker }));
      const edge = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ color: C.ink }));
      back.position.z = -0.22;
      edge.position.z = -0.25;
      edge.scale.setScalar(1.09);
      group.add(back, edge);
    }
    return group;
  }

  private tear(set: WallSet, gate: Gate, amount: number): void {
    const sheet = set.sheets[gate]!;
    if (!sheet.visible) return;
    sheet.visible = false;
    set.torn[gate]!.visible = true;
    this.spray(LANES[gate], GATE_H / 2, set.root.position.z, amount, [C.paper, C.paper, GATE_COLORS[gate]!], 9);
  }

  private spray(x: number, y: number, z: number, amount: number, colors: readonly number[], speed: number): void {
    const tint = new THREE.Color();
    for (let i = 0; i < amount; i++) {
      const b = this.bits[this.nextBit]!;
      b.p.set(x + (Math.random() - 0.5) * 2.2, y + (Math.random() - 0.5) * 3, z);
      b.v.set((Math.random() - 0.5) * speed * 1.3, Math.random() * speed * 0.9, Math.random() * speed * 0.8);
      b.spin.set(Math.random() * 11, Math.random() * 11, Math.random() * 11);
      b.life = 0.7 + Math.random() * 0.7;
      b.size = 0.2 + Math.random() * 0.55;
      this.bitMesh.setColorAt(this.nextBit, tint.set(colors[i % colors.length]!));
      this.nextBit = (this.nextBit + 1) % BITS;
    }
    if (this.bitMesh.instanceColor) this.bitMesh.instanceColor.needsUpdate = true;
  }

  private moveBits(dt: number): void {
    for (let i = 0; i < BITS; i++) {
      const b = this.bits[i]!;
      if (b.life > 0) {
        b.life -= dt;
        b.v.y -= b.fall * dt;
        b.p.addScaledVector(b.v, dt);
        b.turn.set(b.turn.x + b.spin.x * dt, b.turn.y + b.spin.y * dt, b.turn.z + b.spin.z * dt);
      }
      this.scratch.position.copy(b.p);
      this.scratch.rotation.copy(b.turn);
      this.scratch.scale.setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 3) : 0);
      this.scratch.updateMatrix();
      this.bitMesh.setMatrixAt(i, this.scratch.matrix);
    }
    this.scratch.rotation.set(0, 0, 0);
    this.bitMesh.instanceMatrix.needsUpdate = true;
  }

  /** Little clouds kicked up by the runner's heels. */
  private movePuffs(dt: number): void {
    const line = this.puffMesh.children[0] as THREE.InstancedMesh;
    this.puffWait -= dt;
    if (this.puffWait <= 0 && this.flip === 0 && this.leap < 0.2) {
      const p = this.puffs[this.nextPuff]!;
      this.puffWait = 0.085;
      p.p.set(this.lane + (this.nextPuff % 2 ? 0.28 : -0.28), 0.18, 0.7);
      p.life = 1;
      p.size = 0.3 + Math.random() * 0.3;
      this.nextPuff = (this.nextPuff + 1) % PUFFS;
    }
    this.puffs.forEach((p, i) => {
      if (p.life > 0) {
        p.life -= dt * 2.4;
        p.p.z += dt * 7;
        p.p.y += dt * 0.8;
      }
      const size = p.life > 0 ? p.size * Math.sin(Math.min(1, p.life * 1.15) * Math.PI * 0.9 + 0.25) : 0;
      this.scratch.position.copy(p.p);
      this.scratch.scale.setScalar(Math.max(0, size));
      this.scratch.updateMatrix();
      this.puffMesh.setMatrixAt(i, this.scratch.matrix);
      this.scratch.scale.setScalar(size > 0.02 ? size + 0.09 : 0);
      this.scratch.updateMatrix();
      line.setMatrixAt(i, this.scratch.matrix);
    });
    this.scratch.scale.setScalar(1);
    this.puffMesh.instanceMatrix.needsUpdate = line.instanceMatrix.needsUpdate = true;
  }
}
