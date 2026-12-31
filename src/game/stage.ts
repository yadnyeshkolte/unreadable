import * as THREE from 'three';
import { GAME } from '../engine/config.ts';
import type { Hint } from '../engine/run.ts';
import type { Gate, Level, Outcome, Wall } from '../engine/types.ts';
import { canvasTexture, css, paint, part, press } from './ink.ts';
import { loadCast } from './cast.ts';
import { C } from './palette.ts';
import { doors, GATE_COLORS, GREEN, SCRAPS, type Door, type Doors } from './doors.ts';
import { air } from './air.ts';
import { END, FOG_FRONT, GAP, GATE_H, GATE_W, LANES, WALL_H } from './layout.ts';
import { RUNNER_SIZE } from './gait.ts';
import { Runner } from './runner.ts';
import { Giant, Hand, hole } from './scout.ts';
import { Strokes } from './strokes.ts';
import { wardrobeOf } from './wardrobe.ts';
import type { Place } from './place.ts';

const VISIBLE = 4;
const FUSE = 11.6;
const BITS = 220;
const GREEN_LIGHT = 0xd2ffdf;
/** Height of the middle of the palm, and how far from the runner it stops: the fingers lead, so they are there first. */
const PALM = 1.95;
const NEAR = 1.75;
/** Share of the throw after which the hand lets go. */
const LET_GO = 0.3;
/** Share of its way after which the hand stops creeping, opens wide and pounces. */
const POUNCE = 0.74;
/** The tips of the horns, in head sizes from the middle of the face. */
const HORNS = 2.05;
/** Size and height of the giant during a run. */
const GIANT = 7.9;
const GIANT_AT = 18.1;
const MOST_PIXELS = 3_700_000;
/** The short side of the picture never gets fewer pixels than this, or a phone shows blocks instead of a ninja. */
const LEAST_ACROSS = 560;
/** Walls spring up out of the court this far away. */
const RISE = 60;

interface WallSet {
  root: THREE.Group;
  sheets: THREE.Mesh[];
  torn: THREE.Mesh[];
  coin: THREE.Group;
  bigCoin: THREE.Group;
  fuse: THREE.Group;
  /** The same three gates as open ways: green paper, a frame and a strip on the floor. */
  green: THREE.Group[];
  shutters: THREE.Mesh[];
  index: number;
}

/** Everything on the stage that belongs to one of the three games. */
interface Troupe { world: Place; runner: Runner; hand: Hand; giant: Giant; sets: WallSet[]; door: Door; dust: readonly [number, number] }

interface GateParts extends Doors { frame: THREE.Material; strip: THREE.Material; shut: THREE.Material; dark: THREE.Material }

interface Bit { p: THREE.Vector3; v: THREE.Vector3; spin: THREE.Vector3; turn: THREE.Euler; life: number; size: number; fall: number }

const outCubic = (t: number) => 1 - (1 - Math.min(1, t)) ** 3;
const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
/** How far along its way the hand is: a slow creep, a short breath back, and a jump. */
const stalk = (t: number) => 0.66 * ease(t / POUNCE) - 0.07 * Math.sin(Math.min(1, Math.max(0, (t - POUNCE) / 0.16)) * Math.PI) + 0.34 * ease((t - 0.84) / 0.16);
const backOut = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/** Draws the run. It holds no rules: `play.ts` tells it what happened. */
export class Stage {
  /** How far the runner has come. */
  distance = 0;
  /** Sideways position, in world units. */
  lane = 0;
  /** 0 when running, 0 to 1 through a somersault. */
  flip = 0;
  /** One sideways turn of the body per unit, for the dodge. */
  roll = 0;
  /** 0 to 1 while diving at a gate. */
  leap = 0;
  /** Extra height, for a runner thrown over the wall. */
  lift = 0;
  calm = false;
  /** Everything except the runner and the hand runs at a sixth of its speed. */
  slow = false;
  /** One held frame on contact. */
  frozen = false;
  /** Seconds of black and white left. One drawn frame of pure contrast is what sells a hit. */
  impact = 0;

  private readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.3, 760);
  private readonly troupes = new Map<Level, Troupe>();
  private playing: Level = 'castle';
  private wish: Level = 'castle';
  private world!: Place;
  private runner!: Runner;
  private hand!: Hand;
  private giant!: Giant;
  private sets: WallSet[] = [];
  private readonly parts: Omit<GateParts, keyof Doors>;
  private walls: readonly Wall[] = [];
  private bits: Bit[] = [];
  private dust: Troupe['dust'] = [C.coin, 0xff7d3c];
  private readonly bitMesh: THREE.InstancedMesh;
  private nextBit = 0;
  private strokes = new Strokes();
  private step = 0;
  private stepWait = 0;
  private readonly rush: { uAmount: { value: number }; uInk: { value: THREE.Color }; uTime: { value: number }; uSize: { value: THREE.Vector2 } };
  private readonly rushMesh: THREE.Mesh;
  private bang = new THREE.Group();
  private bangFor = 0;
  private shake = 0;
  private kick = 0;
  private flash = 0;
  private streak = 0;
  private lastLane = 0;
  private clock = 0;
  private worldClock = 0;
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
  private lag = 0.0166;
  private frames = 0;
  /** What was given up so far without the game getting faster. */
  private cuts: { lag: number; sharp: number; detail: number }[] = [];
  private settled = false;
  /** The wall the hand came through, or -1 when it is away. */
  private strikeAt = -1;
  private strikeGate: Gate = 1;
  private strikeWay: Gate | null = null;
  /** A wrong guess: the hand grabs at nothing behind this wall, one gate over. It never slows or moves the picture. */
  private missAt = -1;
  private missGate: Gate = 1;
  /** Seconds since the hand, right or wrong, came out. */
  private handFor = 0;
  /** 0 to 1 as the hand closes in. */
  private near = 0;
  /** Cracks and a shock ring where the hand came through, and the streak a dodge leaves in the air. */
  private readonly cracks: THREE.Mesh;
  private ring = new THREE.Group();
  private slash = new THREE.Group();
  private slashFor = 0;
  /** Where the palm is: across, up, and how far along the court. */
  private palm = new THREE.Vector3();
  private palmFrom = new THREE.Vector3();
  private snatch = 0;
  private held = false;
  /** Seconds since it got hold of the runner. */
  private heldFor = 0;
  /** Where the arm that strikes comes from. */
  private readonly shoulder = new THREE.Vector3();
  /** How big the hand is, and which way it keeps clear of the green gate. */
  private aside = 0;
  private bulk = 1;
  private dark = false;
  private darkAt = 0;
  private openPaint: THREE.MeshBasicMaterial[] = [];
  private tint = new THREE.Color();
  private frameShape: THREE.BufferGeometry | undefined;
  private shade = new THREE.MeshBasicMaterial({ color: 0x060412, transparent: true, opacity: 0, fog: false, depthWrite: false });
  private readonly shadeMesh: THREE.Mesh;
  private loom = 0;
  private ending: 'timed' | 'caught' | 'lesson' | null = null;
  private endFor = 0;
  private eye = new THREE.PerspectiveCamera();
  /** Left edge of the giant's face in CSS pixels, as far left as it ever comes during a run. */
  faceLeft = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog(0xffffff, 55, 230);
    this.scene.fog.color = press.uHaze.value;
    canvas.addEventListener('webglcontextrestored', () => { for (const t of this.troupes.values()) t.world.restore(); });

    const parts = this.parts = {
      frame: new THREE.MeshBasicMaterial({ color: GREEN, fog: false }),
      strip: new THREE.MeshBasicMaterial({ color: GREEN, fog: false, transparent: true, opacity: 0.85, depthWrite: false }),
      shut: new THREE.MeshBasicMaterial({ map: canvasTexture(256, 384, (g) => {
        g.fillStyle = '#2b1d33'; g.fillRect(0, 0, 256, 384);
        g.fillStyle = css(C.ink); for (let y = 0; y < 384; y += 48) g.fillRect(0, y, 256, 9);
        g.lineCap = 'round';
        for (const [w, c] of [[70, css(C.ink)], [42, css(C.marker)]] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.moveTo(62, 120); g.lineTo(194, 264); g.moveTo(194, 120); g.lineTo(62, 264); g.stroke(); }
        g.lineWidth = 16; g.strokeStyle = css(C.ink); g.strokeRect(0, 0, 256, 384);
    }) }),
      dark: new THREE.MeshBasicMaterial({ color: C.ink }),
    };
    this.openPaint = [parts.frame as THREE.MeshBasicMaterial, parts.strip as THREE.MeshBasicMaterial];
    this.enter('castle');

    // Behind the wall it goes dark while the hand is out, so the green gate is the brightest thing there is.
    this.shadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 140).translate(0, 20, 0), this.shade);
    this.shadeMesh.visible = false;
    this.scene.add(this.shadeMesh);

    this.cracks = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, map: canvasTexture(640, 640, (g) => {
      g.translate(320, 320);
      g.fillStyle = css(C.ink);
      let seed = 5;
      const roll = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 17; i++) {
        const a = (i / 17) * Math.PI * 2 + roll() * 0.2, far = 215 + roll() * 95, kink = (roll() - 0.5) * 0.34;
        const at = (r: number, w: number) => g.lineTo(Math.cos(a + w) * r, Math.sin(a + w) * r);
        g.beginPath(); at(118, -0.1); at(178, kink - 0.05); at(far, kink * 0.3); at(178, kink + 0.05); at(118, 0.1); g.fill();
      }
    }) }));
    for (const [w, color, z] of [[0.2, C.ink, 0], [0.11, C.paper, 0.02]] as const) {
      const m = new THREE.Mesh(new THREE.RingGeometry(1 - w, 1, 40), new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }));
      m.position.z = z;
      this.ring.add(m);
    }
    // A crescent one unit wide, pointed at the start and fat where the runner is.
    for (const [fat, color, z] of [[0.62, C.ink, 0], [0.44, GREEN, 0.02], [0.17, C.paper, 0.04]] as const) {
      const s = new THREE.Shape();
      s.moveTo(-0.03, 0.1);
      s.quadraticCurveTo(0.45, 1.15 + fat * 0.7, 1, fat * 0.62);
      s.quadraticCurveTo(1.1, 0, 1, -fat * 0.62);
      s.quadraticCurveTo(0.5, 1.02 - fat * 0.6, -0.03, 0.1);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 20), new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }));
      m.position.z = z;
      this.slash.add(m);
    }
    this.cracks.visible = this.ring.visible = this.slash.visible = false;
    this.scene.add(this.cracks, this.ring, this.slash);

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
    this.scene.add(this.bang, this.bitMesh, this.strokes.mesh, this.rushMesh);
    this.resize();
  }

  /** Whether this game is the one on show. */
  shows(level: Level): boolean {
    return this.playing === level;
  }

  /** The graphics chip was taken away, so nothing can be seen until it comes back. */
  get blind(): boolean {
    return this.renderer.getContext().isContextLost();
  }

  /** Whether a game can start at once. */
  has(level: Level): boolean {
    return this.troupes.has(level);
  }

  /** Changes to another game. The first time it is built and drawn once, which takes a moment. */
  async change(level: Level): Promise<void> {
    this.wish = level;
    if (!this.troupes.has(level)) await loadCast(level);
    // Somebody may have moved on, or gone back, while this one was loading. Only the last wish counts.
    if (this.wish !== level || this.playing === level) return;
    const fresh = !this.troupes.has(level);
    this.enter(level);
    if (fresh) this.warm();
    this.resize();
  }

  private enter(level: Level): void {
    const old = this.troupes.get(this.playing);
    if (old) {
      old.world.mist = 0;
      this.scene.remove(...this.onStage(old));
    }
    let next = this.troupes.get(level);
    if (!next) {
      const w = wardrobeOf(level);
      next = { world: w.place(), runner: new Runner(w.runner), hand: new Hand(w.hand), giant: new Giant(w.head, w.body, w.light), sets: [], door: w.door, dust: w.dust };
      next.giant.root.position.set(0, 0, END - 7);
      next.runner.root.scale.setScalar(RUNNER_SIZE);
      next.hand.root.visible = false;
      this.troupes.set(level, next);
      const parts = { ...this.parts, ...doors(w.door) };
      for (let i = 0; i < VISIBLE; i++) next.sets.push(this.buildWall(parts, next.world));
    }
    this.playing = level;
    ({ world: this.world, runner: this.runner, hand: this.hand, giant: this.giant, sets: this.sets } = next);
    this.ending = null;
    this.world.mist = 0;
    this.endFor = 0;
    this.scene.add(...this.onStage(next));
    this.dust = next.dust;
    this.world.shadows(air.uDetail.value > 0 ? 1024 : 512);
    this.world.mood(0, true);
  }

  private onStage(t: Troupe): THREE.Object3D[] {
    return [t.world.root, t.runner.root, t.runner.tails, t.giant.root, t.hand.root, ...t.sets.map((s) => s.root)];
  }

  /** Put up a fresh set of walls and send the runner back to the start. */
  reset(walls: readonly Wall[]): void {
    this.walls = walls;
    this.distance = 0;
    this.lane = this.lastLane = 0;
    this.flip = this.roll = this.leap = this.lift = 0;
    this.shake = this.kick = this.flash = this.bangFor = 0;
    this.release();
    this.shade.opacity = this.loom = this.endFor = this.impact = this.slashFor = 0;
    this.ending = null;
    this.world.mist = 0;
    this.slow = this.frozen = false;
    for (const b of this.bits) b.life = 0;
    this.strokes.clear(true);
    this.sets.forEach((s, i) => this.dress(s, i));
    this.world.freshRun();
    this.world.mood(0, true);
    this.world.heat = 0.15;
    this.giant.calmDown();
    this.wear(0);
  }

  /** Draw every mood and every hidden thing once, so nothing has to be prepared in the middle of a run. */
  warm(): void {
    const extras = (on: boolean) => {
      this.world.mist = on ? 1 : 0;
      for (const o of [this.hand.root, this.rushMesh, this.bang, this.shadeMesh, this.cracks, this.ring, this.slash]) o.visible = on;
      if (on) this.strokes.add('smoke', 0, 2, -5, { main: C.paper, size: 1 });
      for (const set of this.sets) for (const o of [...set.torn, ...set.green, ...set.shutters, set.coin, set.bigCoin, set.fuse]) o.visible = on;
    };
    extras(true);
    this.hand.root.position.set(0, 2, -5);
    this.shadeMesh.position.set(0, 0, -30);
    for (const m of [2, 1, 0]) {
      this.world.mood(m, true);
      this.renderer.compile(this.scene, this.camera);
    }
    // One real picture sends every shape and paper to the graphics card. The first frame draws over it.
    this.aimCamera(0, 0, 0);
    this.world.prepare(this.renderer);
    this.renderer.render(this.scene, this.camera);
    extras(false);
    this.strokes.clear(true);
  }

  /** The giant hears what the player hears: how sure, and which habit. Never which gate. */
  think(hint: Hint, last: Outcome | null): void {
    // Nothing of the last wall's hand may be in sight while the next gates are open.
    this.release();
    this.strokes.clear();
    this.giant.think(hint, last);
  }

  /** Golden hour for the first 20 seconds, the sun going down for the next 20, the castle on fire for the last. */
  light(seconds: number): void {
    this.world.mood(seconds > (GAME.seconds * 2) / 3 ? 0 : seconds > GAME.seconds / 3 ? 1 : 2);
  }

  wear(streak: number): void {
    this.streak = streak;
    this.runner.wear(streak);
    this.world.heat = Math.min(1, 0.15 + streak * 0.075);
  }

  /** The scout was wrong. Its hand comes through the gate it guessed and grabs at nothing. */
  revealScout(index: number, guess: Gate): void {
    const set = this.setFor(index);
    this.missAt = index;
    this.missGate = guess;
    this.show(guess, index, 0);
    this.moveHand(0, 0);
    if (!set) return;
    // A coin at the guarded gate must not hide the hand.
    if (set.coin.position.x === LANES[guess]) set.coin.visible = set.bigCoin.visible = false;
    this.tear(set, guess, 14);
  }

  /**
   * The left gate gets the hand on the left of the screen, and the other two the hand on the right. The arm never crosses
   * the giant's own body. `green` is the side of the way out, which the hand keeps clear of.
   */
  private show(gate: Gate, index: number, green: number): void {
    this.hand.side = gate === 0 ? 1 : -1;
    this.aside = gate === 1 ? -green * 0.5 : -this.hand.side * 0.5;
    this.handFor = 0;
    // It comes through as a fist, knuckles first, in line with its arm.
    [this.hand.pitch, this.hand.roll, this.hand.yaw] = [1.35, 0.2, 0];
    this.bulk = 1;
    this.hand.be('fist');
    this.hand.root.visible = this.cracks.visible = this.ring.visible = true;
    this.cracks.rotation.z = index * 1.3;
    this.giant.use(gate === 0 ? 0 : 1);
  }

  /**
   * The scout was right: its hand comes through `gate`. `way` turns green and `shut` closes.
   * Both are null when no gate was chosen in time.
   */
  strike(index: number, gate: Gate, way: Gate | null, shut: Gate | null): void {
    const set = this.setFor(index);
    this.strikeAt = this.darkAt = index;
    this.strikeGate = gate;
    this.strikeWay = way;
    this.missAt = -1;
    this.held = false;
    this.dark = true;
    this.show(gate, index, way === null ? 0 : Math.sign(LANES[way] - LANES[gate]));
    this.shake = 0.75;
    this.kick = 0.9;
    this.giant.pounce();
    this.reach(0, 0, way === null);
    // At its place before anybody can see it, not one picture later.
    this.moveHand(0, 0);
    if (!set) return;
    set.coin.visible = set.bigCoin.visible = false;
    this.tear(set, gate, 18, 12);
    if (!this.calm) this.strokes.add('smoke', LANES[gate], PALM, this.zOf(index) + 0.35, { main: C.paper, second: 0xb9b0e6, size: 4.4, speed: 18, big: true });
    // Scraps from the last wall must not hang in front of the way out.
    for (const b of this.bits) if (b.p.z > this.zOf(index) + 1) b.life = Math.min(b.life, 0.02);
    if (way !== null) {
      set.sheets[way]!.visible = false;
      set.green[way]!.visible = true;
    }
    if (shut !== null) {
      set.shutters[shut]!.visible = true;
      set.shutters[shut]!.scale.y = 0.02;
    }
  }

  /**
   * `out` runs 0 to 1 while the hand bursts through the paper, then `close` 0 to 1 while it closes in: it creeps up on
   * the runner with hooked fingers, draws back a little with the hand wide open, and pounces.
   * `direct` sends it straight at a runner who never chose a gate.
   */
  reach(out: number, close: number, direct: boolean): void {
    const wall = (this.strikeAt + 1) * GAP, gate = LANES[this.strikeGate];
    const punch = this.calm ? out : backOut(out);
    // Out over the runner's outer shoulder, then down.
    const high = PALM + 0.1 + 0.5 * Math.sin(Math.min(1, close / 0.9) * Math.PI * 0.75), side = this.aside * Math.min(1, out + close);
    if (direct) this.palm.set(gate + (this.lane + this.aside - gate) * out, PALM + 0.2, wall + 2.4 + (this.distance + 2.2 - wall - 2.4) * out);
    else this.palm.set(gate + side, high, wall + 2.4 - punch * 4.6 + (this.distance + NEAR - wall + 2.2) * (this.calm ? close ** 1.5 : stalk(close)));
    if (close > POUNCE || (direct && out > 0.5)) this.hand.to('wide', 0.09);
    else if (out > 0.55) this.hand.to('claw', 0.13);
    this.near = close;
    const down = 1 - (1 - out) ** 3;
    for (const shutter of this.setFor(this.strikeAt)?.shutters ?? []) if (shutter.visible) shutter.scale.y = Math.max(0.02, down);
  }

  /** The runner got away. A bigger prize makes a bigger scene. */
  dodge(points: number): void {
    const big = Math.min(1, Math.sqrt(points / 4000));
    this.dark = false;
    this.shake = 0.55 + big * 0.45;
    this.kick = 1 + big * 0.7;
    this.giant.react('escaped', true);
    this.world.cheer();
    this.palmFrom.copy(this.palm);
    this.hand.to('wide', 0.05);
    this.snatch = this.distance + 1.1;
    this.impact = 0.055;
    if (this.strikeWay !== null) {
      this.slashFor = 0.3;
      this.slash.position.x = this.lane;
      this.slash.scale.x = LANES[this.strikeWay] - this.lane;
    }
    const side = Math.sign((this.strikeWay === null ? 0 : LANES[this.strikeWay]) - this.lane) || 1;
    // The mess stays with the hand, on the far side: this moment belongs to the ninja.
    this.spray(this.palm.x - side * 0.9, 2.5, this.distance - this.palm.z - 0.6, Math.round(8 + big * 30), [0x5dff8f, C.coin, C.paper], 11 + big * 8);
    if (this.calm) return;
    this.strokes.add('sweep', this.lane + side * 1.5, 1.9, -0.5, { main: GREEN, second: C.paper, size: 5.4 + big * 1.6, turn: side * -0.25, speed: 16, big: true });
    this.strokes.add('burst', this.palm.x - side * 0.5, PALM, this.distance - this.palm.z - 0.8, { main: C.coin, second: C.paper, size: 5.4 + big * 2.2, turn: this.clock * 7, big: true });
    this.strokes.add('wings', this.lane, 2.2, -0.5, { main: C.paper, second: 0x9fd8ff, size: 4.6 + big * 1.4, speed: 11, big: true, follow: true });
  }

  /** 0 to 1 through the roll: the hand closes on nothing, then goes back the way it came. */
  slip(k: number): void {
    const wall = (this.strikeAt + 1) * GAP;
    const grab = Math.min(1, k / 0.35), back = Math.max(0, (k - 0.45) / 0.55);
    if (back > 0.4) this.hand.to('loose', 0.2);
    else if (grab > 0.55) this.hand.to('fist', 0.09);
    const at = this.palmFrom.z + (this.snatch - this.palmFrom.z) * grab;
    this.palm.z = at + (wall + 3 - at) * back * back;
  }

  /** The hand has the runner. */
  seize(): void {
    this.held = true;
    this.heldFor = 0;
    this.palmFrom.copy(this.palm);
    this.dark = false;
    this.shake = 1;
    this.flash = 1;
    this.impact = 0.085;
    this.world.heat = 0;
    this.giant.react('caught');
    this.spray(this.lane, 2.2, -0.3, 30, [C.marker, C.coin, C.paper], 15);
    this.bangFor = 0.42;
    if (this.calm) return;
    for (const [x, turn] of [[-2.6, 0.7], [2.6, -0.7], [-1.7, 2.3], [1.8, -2.2]] as const) this.strokes.add('bolt', this.lane + x, 2.6 + Math.abs(x) * 0.2, -0.9, { main: C.coin, size: 2.7, turn, speed: 14, big: true });
  }

  /** 0 to 1 through the throw: a flick upwards, then the hand lets go and goes back through its gate. */
  toss(k: number): void {
    if (k < LET_GO) return;
    if (this.held) {
      this.held = false;
      this.palmFrom.copy(this.palm);
      this.hand.to('wide', 0.1);
    }
    const back = (k - LET_GO) / (1 - LET_GO);
    if (back > 0.45) this.hand.to('loose', 0.25);
    this.palm.set(
      this.palmFrom.x + (LANES[this.strikeGate] - this.palmFrom.x) * back,
      this.palmFrom.y + (PALM - this.palmFrom.y) * back,
      this.palmFrom.z + ((this.strikeAt + 1) * GAP + 3 - this.palmFrom.z) * back * back,
    );
  }

  /** The hand is gone. */
  release(): void {
    this.strikeAt = this.missAt = -1;
    this.held = this.dark = false;
    this.near = 0;
    this.hand.root.visible = this.cracks.visible = this.ring.visible = false;
    this.giant.use(-1);
  }

  burst(index: number, gate: Gate, coin: 'none' | 'small' | 'big'): void {
    const set = this.setFor(index);
    this.giant.react('escaped');
    this.kick = Math.max(this.kick, coin === 'big' ? 1 : 0.7);
    if (!set) return;
    this.breakPaper(set, gate);
    if (coin !== 'none') {
      set.coin.visible = set.bigCoin.visible = false;
      this.spray(LANES[gate], 2.4, -1, coin === 'big' ? 60 : 20, [C.coin, C.coinShade, C.paper], 12);
    }
  }

  private breakPaper(set: WallSet, gate: Gate): void {
    this.tear(set, gate, 34);
    if (!this.calm) this.strokes.add('burst', LANES[gate], 2.1, -0.9, { main: GATE_COLORS[gate]!, second: C.coin, size: 5.6, turn: gate * 2 + set.index, speed: 15, big: true });
  }

  /** 1 down to 0 while choosing. */
  burn(index: number, left: number): void {
    for (const s of this.sets) {
      const mine = s.index === index && left > 0;
      s.fuse.visible = mine;
      if (mine) s.fuse.children[1]!.scale.x = Math.max(0.001, left);
    }
  }

  finish(lesson = false): void {
    this.release();
    this.slow = this.frozen = false;
    this.ending = lesson ? 'lesson' : 'timed';
    this.world.mist = !lesson && this.calm ? 1 : 0;
    if (lesson) return;

    // Only walls already on the road can still be reached.
    for (const s of this.sets) {
      this.placeWall(s);
      s.fuse.visible = false;
    }
  }

  /** The run is over and the hand keeps what it caught. The broken wall stays, with the arm through it. */
  keep(): void {
    this.ending = 'caught';
    this.slow = this.frozen = this.dark = false;
    const set = this.setFor(this.strikeAt);
    if (set) this.closeGates(set);
    this.cracks.visible = this.ring.visible = false;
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

  /** The box around the open hand, without its sleeve, in CSS pixels. */
  get handOnScreen(): { x: number; y: number; width: number; height: number } | null {
    if (!this.hand.root.visible) return null;
    this.hand.root.updateWorldMatrix(true, false);
    // Not `updateWorldMatrix` for the children: only this one also tells a glove where its bones have gone.
    this.hand.root.updateMatrixWorld(true);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    // Point by point: a plain box around a tilted hand is a good deal bigger than the hand.
    this.hand.fist.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const points = part.geometry.getAttribute('position');
      // Asks the mesh, because a glove is wherever its bones have taken it. Its corners sit so close that every sixth one will do.
      for (let i = 0; i < points.count; i += part instanceof THREE.SkinnedMesh ? 6 : 1) {
        part.getVertexPosition(i, this.point).applyMatrix4(part.matrixWorld).project(this.camera);
        left = Math.min(left, this.point.x); right = Math.max(right, this.point.x);
        top = Math.min(top, -this.point.y); bottom = Math.max(bottom, -this.point.y);
      }
    });
    return { x: (left + 1) / 2 * this.width, y: (top + 1) / 2 * this.height, width: (right - left) / 2 * this.width, height: (bottom - top) / 2 * this.height };
  }

  /** The boxes around the giant's two eyes, in CSS pixels. */
  get eyesOnScreen(): { x: number; y: number; width: number; height: number }[] {
    this.giant.root.updateWorldMatrix(true, true);
    return [0, 1].map((eye) => {
      this.giant.eyeAt(this.point, eye).project(this.camera);
      const x = (this.point.x * 0.5 + 0.5) * this.width, y = (0.5 - this.point.y * 0.5) * this.height;
      this.giant.eyeAt(this.point, eye, 1).project(this.camera);
      const r = Math.hypot((this.point.x * 0.5 + 0.5) * this.width - x, (0.5 - this.point.y * 0.5) * this.height - y);
      return { x: x - r, y: y - r, width: r * 2, height: r * 2 };
    });
  }

  /** The box around the giant's head, in CSS pixels. */
  get faceOnScreen(): { x: number; y: number; width: number; height: number } {
    const size = this.giant.root.scale.x, at = this.giant.face(this.point);
    return this.boxOnScreen(new THREE.Vector3(at.x - size * HORNS, at.y - size * 1.3, at.z), new THREE.Vector3(at.x + size * HORNS, at.y + size * 2.05, at.z));
  }

  private boxOnScreen(low: THREE.Vector3, high: THREE.Vector3): { x: number; y: number; width: number; height: number } {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const x of [low.x, high.x]) for (const y of [low.y, high.y]) for (const z of [low.z, high.z]) {
      this.point.set(x, y, z).project(this.camera);
      const px = (this.point.x * 0.5 + 0.5) * this.width, py = (0.5 - this.point.y * 0.5) * this.height;
      left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  resize(): void {
    const el = this.renderer.domElement;
    this.width = el.clientWidth || 1;
    this.height = el.clientHeight || 1;
    // A dense screen can ask for four times the pixels. Start where a laptop's own graphics can follow.
    const enough = Math.max(0.8, Math.sqrt(MOST_PIXELS / (this.width * this.height)));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.sharp, enough));
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    // Tall phones need a wider lens, or the outer gates fall off the sides.
    const needed = (Math.atan(6.4 / 15.5 / aspect) * 360) / Math.PI;
    this.camera.aspect = aspect;
    this.lens = Math.min(88, Math.max(48, needed));
    this.rush.uSize.value.set(this.width, this.height);
    this.frame();
    // The giant leans furthest left when it is sure and the runner is in the left lane.
    const tall = aspect < 0.8 ? 1 : 0;
    this.eye.fov = this.lens;
    this.eye.aspect = aspect;
    this.eye.position.set(LANES[0] * 0.32, 5.6 + tall, 9.2);
    this.eye.lookAt(LANES[0] * 0.2, 3.2 - tall * 0.6, -9);
    this.eye.updateMatrixWorld();
    this.eye.updateProjectionMatrix();
    this.point.set(-GIANT * (HORNS + 0.14), GIANT_AT + GIANT * 0.9, END - 7 + GIANT * 0.75).project(this.eye);
    this.faceLeft = (this.point.x * 0.5 + 0.5) * this.width;
  }

  /** On the title the giant comes closer, and the picture moves over to leave room for words. */
  pose(hero: boolean, slide: number): void {
    this.wantHero = hero ? 1 : 0;
    this.wantSlide = slide;
  }

  get frameTarget(): { hero: number; slide: number } {
    return { hero: this.wantHero, slide: this.wantSlide };
  }

  private frame(): void {
    const s = this.slide * this.width;
    // On a tall phone the words are at the top, so everything moves down: past the logo, or until the horns show under the bubble.
    // The bubble keeps its size on a short phone, so there the giant has to stand lower to look out from under it.
    const short = Math.max(0, 760 - this.height) * 0.27 * (1 - this.hero);
    const down = this.camera.aspect < 0.8 ? (0.085 + this.hero * 0.045) * this.height + short : this.camera.aspect < 1 ? this.hero * this.height * 0.13 : 0;
    if (Math.abs(s) > 0.5 || down > 0.5) this.camera.setViewOffset(this.width, this.height, -s, -down, this.width, this.height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    press.uPx.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.height * Math.max(0.75, Math.min(1.5, this.height / 900));
  }

  render(dt: number): void {
    // The runner and the hand keep real time. The rest of the world can slow down around them.
    const real = this.frozen ? 0 : dt;
    const slowed = this.slow ? real / 6 : real;
    this.clock += real;
    this.worldClock += slowed;
    press.uTime.value = this.rush.uTime.value = this.worldClock;
    this.watchSpeed(dt);
    // Counted in real time, or the held frame would keep the picture black and white.
    this.impact = Math.max(0, this.impact - dt);
    const follow = this.calm ? 1 : Math.min(1, dt * 3.2);
    this.hero += (this.wantHero - this.hero) * follow;
    this.slide += (this.wantSlide - this.slide) * follow;
    const timed = this.ending === 'timed';
    if (this.ending !== null) this.endFor = Math.min(1, this.endFor + real);
    const mist = this.world.mist = timed ? (this.calm ? 1 : ease(this.endFor / 0.8)) : 0;
    const front = END + (-FOG_FRONT - END) * mist;
    const coinSize = timed ? 1 - ease(this.endFor / 0.2) : 1;
    const sunk = this.ending === 'lesson' ? Math.min(1, this.endFor * 3.5) : 0;

    // The green gate beats in real time, because the player is waiting for it.
    const beat = 0.5 + 0.5 * Math.sin(this.clock * 17);
    this.openPaint[0]!.color.set(GREEN).lerp(this.tint.set(GREEN_LIGHT), beat * 0.75);
    this.openPaint[1]!.opacity = 0.5 + beat * 0.45;
    for (const s of this.sets) {
      if (timed) {
        // A wall lost in the fog never comes back.
        if (!s.root.visible && !s.coin.visible && !s.bigCoin.visible) continue;
        const before = s.root.position.z;
        const z = s.root.position.z = this.zOf(s.index);
        if (s.root.visible && before < 0 && z >= 0) this.breakPaper(s, 1);
        if (mist >= 0.6 && z < front) s.root.visible = false;
      } else {
        this.placeWall(s);
        if (sunk === 1) s.root.visible = false;
      }
      const z = s.root.position.z;
      const up = Math.min(1, Math.max(0, (z + RISE) / 9));
      const passed = z - 0.7;
      s.root.position.y = (passed > 0 ? -Math.min(10, passed * 1.6 + passed * passed * 1.7) : 0) - sunk * sunk * 9;
      if (timed && s.root.position.y <= -10) s.root.visible = false;
      s.root.scale.y = Math.max(0.01, this.calm ? up : backOut(up));
      // Coins sway and never turn edge-on, so they can always be seen.
      const sway = Math.sin(this.worldClock * 3.4 + s.index) * 0.75;
      s.coin.rotation.y = s.bigCoin.rotation.y = sway;
      s.coin.position.y = 3.35 + Math.sin(this.worldClock * 4) * 0.1;
      s.coin.scale.setScalar(coinSize);
      s.bigCoin.scale.setScalar(coinSize * (1 + (this.calm ? 0 : Math.sin(this.worldClock * 7) * 0.06)));
      if (!coinSize) s.coin.visible = s.bigCoin.visible = false;
      for (const g of s.green) if (g.visible) g.children[1]!.scale.setScalar(this.calm ? 1 : 1 + beat * 0.035);
    }
    this.world.update(slowed, this.distance, this.calm, real);

    const lean = this.calm ? 0 : Math.max(-1, Math.min(1, (this.lane - this.lastLane) / Math.max(real, 0.001) / 14));
    const was = this.lastLane;
    this.lastLane = this.lane;
    this.runner.root.position.x = this.lane;
    this.runner.pose({
      dt: real, distance: this.distance, flip: this.flip, leap: this.leap, lean: this.strikeAt < 0 ? lean : 0,
      roll: this.roll, lift: this.lift, caught: this.held ? this.heldFor : null,
    });
    this.runner.fly(real, this.calm, this.strikeAt >= 0);

    this.aimCamera(real, slowed, lean);
    this.moveHand(real, dt);
    this.bangFor -= slowed;
    this.bang.visible = this.bangFor > 0;
    if (this.bang.visible) {
      const t = 1 - this.bangFor / 0.42;
      this.bang.scale.setScalar(this.calm ? 0.8 : 0.84 * Math.min(1, backOut(Math.min(1, t * 4))) * (t > 0.7 ? 1 - (t - 0.7) * 3.2 : 1));
      this.bang.rotation.z = this.calm ? 0 : t * 0.5;
      this.bang.position.set(this.lane, 2.5 + this.lift, -1.7);
    }
    this.moveBits(slowed);
    this.kickUp(slowed);
    this.strokes.update(real, this.lane - was, this.calm);
    this.world.prepare(this.renderer);
    this.renderer.render(this.scene, this.camera);
  }

  /** `dt` is real time: the hand is the one thing that slow motion does not slow. `always` runs on while the picture is held still, so that is when the fingers shut. */
  private moveHand(dt: number, always: number): void {
    const h = this.hand.root, missed = this.missAt >= 0, hand = this.hand;
    this.handFor += dt;
    const t = this.handFor, wall = this.zOf(missed ? this.missAt : this.strikeAt), gate = LANES[missed ? this.missGate : this.strikeGate];
    const follow = (rate: number) => Math.min(1, always * rate);
    // Set in the giant's own terms: up, towards the runner, and inwards across the walkway.
    const bend = (pitch: number, roll: number, yaw: number, rate: number) => {
      const k = rate ? follow(rate) : 1;
      hand.pitch += (pitch - hand.pitch) * k;
      hand.roll += (roll - hand.roll) * k;
      hand.yaw += (yaw - hand.yaw) * k;
    };
    // Aim the arm low through the gate, closer to its edge as the hand lifts the runner.
    const comeFrom = (at: THREE.Vector3) => this.shoulder.set(gate - hand.side * 0.35, PALM + 0.75, Math.min(wall, at.z - 1.7) - 0.3 - 6 * (1 - ease((at.y - PALM - 0.5) / 1.2)));
    if (missed) {
      // Out, snatch, and it is behind the runner already.
      const reach = outCubic(t / 0.14);
      this.point.set(gate - hand.side * 0.25, PALM + 0.35 - reach * 0.2, wall - 1.4 + reach * 3.1);
      hand.to(t < 0.07 ? 'wide' : 'fist', t < 0.07 ? 0.05 : 0.08);
      bend(1.05 + 0.35 * ease((t - 0.05) / 0.12), 0.35 + 0.8 * ease((t - 0.05) / 0.12), 0, 0);
      hand.hold(this.point, comeFrom(this.point), 1.15);
      if (wall > 2.6) this.release();
    } else if (this.strikeAt >= 0) {
      const size = this.held ? 1.3 : 1 + this.near * 0.16;
      if (this.held) {
        this.heldFor += always;
        // The palm meets the runner's side. Then the fingers go round the back and the thumb over the shoulder.
        const k = ease(this.heldFor / 0.08);
        this.point.set(this.lane - hand.side * 0.72, this.runner.middle * RUNNER_SIZE + 0.02, this.distance + 0.72);
        this.palm.lerpVectors(this.palmFrom, this.point, k);
        if (this.heldFor > 0.03) hand.to('hold', 0.11);
        bend(1.5, 1.4, 0.12, 22);
      } else if (this.near > POUNCE) bend(1.18, 0.95, 0.1, 14);
      else if (this.near > 0) bend(0.86, 0.5, 0.06, 12);
      this.bulk += (size - this.bulk) * follow(this.held ? 30 : 12);
      this.point.set(this.palm.x, this.palm.y, this.distance - this.palm.z);
      // It swells only a little on the way in: any bigger and it hides the arrow of the green gate.
      hand.hold(this.point, comeFrom(this.point), this.bulk);
      // Once the runner is past the wall, so is the hand.
      if (wall > 1.2) h.visible = false;
    }
    if (h.visible) hand.pose(always, this.clock, this.calm);
    if (this.cracks.visible) {
      this.cracks.position.set(gate, PALM, wall + 0.05);
      this.cracks.scale.setScalar(missed ? 0.72 : outCubic(t / 0.07));
      if (wall > 2) this.cracks.visible = false;
    }
    if (this.ring.visible) {
      const blast = outCubic(t / 0.18);
      this.ring.position.set(gate, PALM, wall + 0.4 + blast);
      this.ring.scale.setScalar(0.6 + blast * 1.5);
      if (t > 0.15 || this.calm || wall > 1) this.ring.visible = false;
    }
    this.slashFor -= dt;
    this.slash.visible = this.slashFor > 0 && !this.calm;
    if (this.slash.visible) {
      this.slash.position.y = 1.5;
      this.slash.position.z = -0.9;
      this.slash.scale.y = Math.min(1, (this.slashFor / 0.3) * 1.7) * 1.25;
    }
    this.shade.opacity += ((this.dark ? 0.84 : 0) - this.shade.opacity) * Math.min(1, dt * (this.dark ? 26 : 12));
    this.shadeMesh.visible = this.shade.opacity > 0.02;
    this.shadeMesh.position.set(0, 0, this.zOf(this.darkAt) - 1.9);
  }

  /** Large drawings on screen. There must be none while a gate can be chosen. */
  get bigStrokes(): number {
    return this.strokes.big;
  }

  /** Numbers for the soak check. */
  get memory() {
    return { ...this.renderer.info.memory };
  }

  /** Place the camera and giant before moving the hand. */
  private aimCamera(dt: number, slowed: number, lean: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.kick = Math.max(0, this.kick - dt * 2.6);
    this.flash = Math.max(0, this.flash - dt * 3);
    const prize = this.ending === 'caught' ? ease(this.endFor) : 0;
    const drop = 1.5 - prize * 1.5;
    const beside = this.lane * (0.32 + prize * 0.4);
    // While the hand is out the camera drops down beside the runner and tips over, so the hand fills the picture.
    this.loom += ((this.strikeAt >= 0 && !this.calm && !prize ? 1 : 0) - this.loom) * Math.min(1, dt * (prize ? 5 : 10));
    const s = this.calm ? 0 : this.shake * this.shake * 0.5;
    const tall = this.camera.aspect < 0.8 ? 1 : 0;
    const lift = this.calm ? 0 : (this.flip > 0 ? Math.sin(this.flip * Math.PI) * 1.2 : 0) + this.lift * 0.12;
    const h = this.hero;
    // A dive pulls the camera along. Hanging in front of the hand does not.
    const dive = this.strikeAt >= 0 ? 0 : this.leap;
    const push = this.calm ? 0 : dive * 0.5 + (this.camera.aspect >= 1 ? this.loom * 0.9 : 0);
    this.camera.position.set(beside + (Math.random() - 0.5) * s, 5.6 + tall + lift - this.loom * 1.5 - h * drop + (Math.random() - 0.5) * s, 9.2 - push);
    this.look.set(this.lane * (0.2 + prize * 0.5), 3.2 - tall * 0.6 + h * 0.15, -9);
    this.camera.up.set(this.calm ? 0 : lean * 0.045 - this.loom * Math.sign(LANES[this.strikeGate] || 0.6) * 0.07, 1, 0);
    this.camera.lookAt(this.look);
    const punch = this.calm ? 0 : this.kick * this.kick * 7 + dive * 3 - this.flash * this.flash * 5;
    this.camera.fov = this.lens + punch;
    this.frame();

    this.giant.root.scale.setScalar(GIANT + h * 2.1);
    this.giant.root.position.y = GIANT_AT - h * 1.1;
    this.giant.holding = this.held;
    this.giant.reach(dt);
    this.giant.pose(slowed, this.worldClock, this.lane, this.calm, dt);

    this.world.seenFrom(this.camera.position, this.height * this.renderer.getPixelRatio());

    const hot = Math.max(0, Math.min(1, (this.streak - 5) / 7)) * 0.42;
    const rush = this.calm ? 0 : Math.max(this.strikeAt >= 0 ? 0 : hot, this.kick * 0.95, dive * 0.6, this.flash * 1.1) * (1 - h);
    this.rush.uAmount.value += (rush - this.rush.uAmount.value) * Math.min(1, dt * 16);
    this.rushMesh.visible = this.rush.uAmount.value > 0.04;
    this.rush.uInk.value.set(this.flash > 0.05 ? C.marker : this.streak >= 6 ? C.coin : C.paper);
  }

  /**
   * A slow machine gets a simpler picture instead of a slower game. Each cut takes a little sharpness, down to a
   * picture that is still clear, and one level of detail: first reflections and leaf shadows, then bumps and shine.
   */
  private watchSpeed(dt: number): void {
    this.frames++;
    this.lag += (dt - this.lag) * 0.02;
    if (this.settled || this.frames < 120) return;
    // Some phones hold every page at 30 frames a second to save power. If three cuts in a row gain nothing, that is why: put it all back.
    // Only at 30, because a computer that gets hot slows down as well, and that one needs the cuts.
    if (this.cuts.length >= 3 && this.lag > 0.0315 && this.lag < 0.0355 && this.lag > this.cuts[0]!.lag * 0.94) {
      const { sharp, detail } = this.cuts[0]!;
      this.settled = true;
      this.simplify(sharp, detail);
    } else if (this.lag > 0.0185) {
      const ratio = this.renderer.getPixelRatio(), least = Math.min(window.devicePixelRatio, Math.max(0.6, LEAST_ACROSS / Math.min(this.width, this.height))), detail = air.uDetail.value;
      if (this.cuts.length && this.lag < this.cuts[0]!.lag * 0.94) this.cuts = [];
      this.cuts.push({ lag: this.lag, sharp: this.sharp, detail });
      if (ratio > least * 1.01 || detail > 0) this.simplify(Math.max(least, ratio * 0.85), Math.max(0, detail - 1));
      else this.settled = true;
    }
  }

  private simplify(sharp: number, detail: number): void {
    this.sharp = sharp;
    if (air.uDetail.value !== detail) { air.uDetail.value = detail; this.world.shadows(detail > 0 ? 1024 : 512); }
    this.frames = 0;
    this.lag = 0.0166;
    this.resize();
  }

  /** What the picture has settled on, for `?stats`. */
  get quality(): string {
    const g = this.renderer.getContext(), card = g.getExtension('WEBGL_debug_renderer_info');
    return `${Math.round(1 / this.lag)} fps, sharpness ${this.renderer.getPixelRatio().toFixed(2)} of ${window.devicePixelRatio.toFixed(2)}, detail ${air.uDetail.value}, ${this.width}x${this.height}, ${this.renderer.info.render.triangles} triangles, ${card ? g.getParameter(card.UNMASKED_RENDERER_WEBGL) : 'unknown card'}`;
  }

  /** A wall well behind the camera becomes the next one in the distance. */
  private placeWall(s: WallSet): void {
    while (this.zOf(s.index) > 14) this.dress(s, s.index + VISIBLE);
    const z = this.zOf(s.index);
    s.root.position.z = z;
    s.root.visible = z > -RISE && s.index < this.walls.length;
  }

  private zOf(index: number): number {
    return this.distance - (index + 1) * GAP;
  }

  private setFor(index: number): WallSet | undefined {
    return this.sets.find((s) => s.index === index);
  }

  /** Put the arrows back wherever the paper is still whole. */
  private closeGates(set: WallSet): void {
    set.sheets.forEach((sheet, i) => { sheet.visible = !set.torn[i]!.visible; });
    for (const o of [...set.green, ...set.shutters]) o.visible = false;
    set.fuse.visible = set.coin.visible = set.bigCoin.visible = false;
  }

  private dress(set: WallSet, index: number): void {
    const wall = this.walls[index];
    set.index = index;
    set.root.position.set(0, 0, this.zOf(index));
    for (const s of set.torn) s.visible = false;
    this.closeGates(set);
    if (!wall) return;
    set.coin.visible = !wall.big;
    set.bigCoin.visible = wall.big;
    set.coin.position.x = set.bigCoin.position.x = LANES[wall.coin];
  }

  private buildWall(parts: GateParts, world: Place): WallSet {
    const root = new THREE.Group();
    root.add(...world.wall());

    const sheet = new THREE.PlaneGeometry(GATE_W, GATE_H);
    const hang = (m: THREE.Material, x: number) => {
      const mesh = new THREE.Mesh(sheet, m);
      mesh.position.set(x, GATE_H / 2, -0.12);
      root.add(mesh);
      return mesh;
    };
    const sheets = LANES.map((x, i) => hang(parts.papers[i]!, x));
    const rags = LANES.map((x) => hang(parts.torn, x));
    // The open way: green paper, a green frame with an ink edge, and arrows on the floor leading in.
    if (!this.frameShape) {
      const w = GATE_W / 2, arch = new THREE.Shape(), hole = new THREE.Path();
      arch.moveTo(-w - 0.42, 0); arch.lineTo(-w - 0.42, GATE_H + 0.42); arch.lineTo(w + 0.42, GATE_H + 0.42); arch.lineTo(w + 0.42, 0);
      hole.moveTo(-w, 0); hole.lineTo(-w, GATE_H); hole.lineTo(w, GATE_H); hole.lineTo(w, 0);
      arch.holes.push(hole);
      this.frameShape = new THREE.ShapeGeometry(arch);
    }
    const lead = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const y = 0.5 + i * 1.25;
      lead.moveTo(-1, y); lead.lineTo(0, y + 0.75); lead.lineTo(1, y); lead.lineTo(1, y + 0.55); lead.lineTo(0, y + 1.3); lead.lineTo(-1, y + 0.55); lead.closePath();
    }
    const arrows = new THREE.ShapeGeometry(lead).rotateX(-Math.PI / 2);
    const green = LANES.map((x, i) => {
      const way = new THREE.Group();
      const paper = new THREE.Mesh(sheet, parts.open[i]!);
      paper.position.set(x, GATE_H / 2, -0.12);
      const frame = new THREE.Mesh(this.frameShape, parts.frame);
      // In front of the posts, or they would cut it in half.
      frame.position.set(x, 0, 0.24);
      const edge = new THREE.Mesh(this.frameShape, parts.dark);
      edge.position.set(x, 0, 0.22);
      edge.scale.set(1.06, 1.03, 1);
      const floor = new THREE.Mesh(arrows, parts.strip);
      floor.position.set(x, 0.05, 4.6);
      way.add(paper, frame, edge, floor);
      way.visible = false;
      root.add(way);
      return way;
    });
    // The shutter hangs from the top of the gate and comes down like a roller blind.
    const board = new THREE.PlaneGeometry(GATE_W, GATE_H).translate(0, -GATE_H / 2, 0);
    const shutters = LANES.map((x) => {
      const shutter = new THREE.Mesh(board, parts.shut);
      shutter.position.set(x, GATE_H, 0.05);
      shutter.visible = false;
      root.add(shutter);
      return shutter;
    });
    const coin = this.buildCoin(0.66, false);
    const bigCoin = this.buildCoin(0.84, true);
    bigCoin.position.y = 3.85;
    coin.position.z = bigCoin.position.z = 0.95;
    root.add(coin, bigCoin);
    // The time left, burning down along the top of the wall, right where the player is looking.
    const fuse = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(FUSE, 0.26, 0.1), new THREE.MeshBasicMaterial({ color: 0xffb03a }));
    const slot = new THREE.Mesh(new THREE.BoxGeometry(FUSE + 0.24, 0.52, 0.1), new THREE.MeshBasicMaterial({ color: C.ink }));
    bar.position.z = 0.06;
    fuse.position.set(0, WALL_H + 0.2, 0.33);
    fuse.add(slot, bar);
    root.add(fuse);
    return { root, sheets, torn: rags, coin, bigCoin, fuse, green, shutters, index: 0 };
  }

  private buildCoin(radius: number, big: boolean): THREE.Group {
    const group = new THREE.Group();
    const gold = paint(C.coin, C.coinShade);
    group.add(
      part(new THREE.CylinderGeometry(radius, radius, 0.24, 36).rotateX(Math.PI / 2), gold, 0, 0, 0, 5),
      part(new THREE.TorusGeometry(radius * 0.8, 0.055, 8, 36), paint(C.coinShade, 0xd9541a), 0, 0, 0.12, 0),
    );
    const mark = canvasTexture(128, 128, (g) => hole(g, 64, 64, 30));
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
      const back = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
      const edge = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ color: C.ink }));
      back.position.z = -0.22;
      edge.position.z = -0.25;
      edge.scale.setScalar(1.09);
      group.add(back, edge);
    }
    return group;
  }

  private tear(set: WallSet, gate: Gate, amount: number, speed = 9): void {
    const sheet = set.sheets[gate]!, open = set.green[gate]!;
    if (!sheet.visible && !open.visible) return;
    const colour = open.visible ? GREEN : GATE_COLORS[gate]!;
    sheet.visible = open.visible = false;
    set.torn[gate]!.visible = true;
    this.spray(LANES[gate], GATE_H / 2, set.root.position.z, amount, [...SCRAPS[this.troupes.get(this.playing)!.door], colour], speed);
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

  /** Drawn smoke from the runner's heels, and quick marks behind a runner on a streak. */
  private kickUp(dt: number): void {
    this.stepWait -= dt;
    // One puff as each foot leaves the ground, behind that foot, so the feet themselves stay in sight.
    const step = Math.floor(this.runner.steps * 2 - 0.45);
    if (step === this.step) return;
    this.step = step;
    if (this.stepWait > 0 || this.flip > 0 || this.leap > 0.2 || this.lift > 0.1 || this.held) return;
    this.stepWait = this.calm ? 0.4 : 0.1;
    const side = step % 2 ? 0.2 : -0.2, hot = this.streak >= 6;
    this.strokes.add('smoke', this.lane + side, 0.2, 1.25, {
      main: hot ? this.dust[0] : 0xf6f0ff, second: hot ? this.dust[1] : 0xa9a0dc, size: 0.62 + Math.random() * 0.3 + Math.min(8, this.streak) * 0.05,
      turn: Math.random() * 6, speed: 15, v: this.calm ? [0, 0, 0] : [side * 2, 0.6, 7.5],
    });
    if (hot && !this.calm && this.step % 3 === 0) this.strokes.add('dash', this.lane - side * 5.4, 0.9, 1, { main: C.paper, second: this.dust[0], size: 1.5, speed: 18, v: [0, 0, 5] });
  }
}
