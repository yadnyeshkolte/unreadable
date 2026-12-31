import * as THREE from 'three';
import type { Hint } from '../engine/run.ts';
import type { Outcome } from '../engine/types.ts';
import { lookFor, type Look } from '../shared/looks.ts';
import { dressUp, Joints, piecesOf } from './cast.ts';
import { canvasTexture, css } from './ink.ts';
import { C } from './palette.ts';
import { RAMPART, RIM } from './rampart.ts';
import { jawStep } from './timing.ts';

export type Mouth = 'smirk' | 'laugh' | 'gasp';

/** The light that burns inside a hunter. */
interface Soul {
  /** The iris: its dark edge, its middle, its bright ring, then bright and dark threads. */
  iris: readonly [string, string, string, string, string];
  /** The glass around it, from the middle out. */
  glass: readonly [string, string, string];
  /** The glow in the air, from the middle out. */
  flare: readonly [string, string, string];
  /** What is seen through the teeth. */
  mouth: readonly [string, string];
  /** The round window in the forehead, from the middle out, and how far it stands from the head. Darker than the eyes, so it never looks like a third one. */
  crest: readonly [string, string, string];
  crestAt: number;
}
const SOULS = {
  fire: { iris: ['#5a1408', '#c8431a', '#ff9a34', 'rgba(255,214,120,0.6)', 'rgba(80,16,8,0.5)'], glass: ['#fff6c8', '#ffe08a', '#ff8a2e'], flare: ['rgba(255,200,90,0.95)', 'rgba(255,120,40,0.4)', 'rgba(255,80,30,0)'], mouth: ['#ff7a22', '#ffe08a'], crest: ['#5a2a1c', '#3a1a18', '#1c0f14'], crestAt: 1.33 },
  /** Two searchlights. */
  lamp: { iris: ['#2a2440', '#8a6a3a', '#ffd98a', 'rgba(255,246,214,0.7)', 'rgba(60,40,40,0.45)'], glass: ['#ffffff', '#fff3cc', '#ffc860'], flare: ['rgba(255,244,214,0.95)', 'rgba(255,214,130,0.38)', 'rgba(255,190,90,0)'], mouth: ['#ff9a3a', '#fff0b8'], crest: ['#8fc0ff', '#3a78d8', '#16306e'], crestAt: 1.47 },
  ice: { iris: ['#0c1a52', '#2a5cd8', '#9ad4ff', 'rgba(230,246,255,0.7)', 'rgba(10,20,80,0.5)'], glass: ['#ffffff', '#d8f0ff', '#6aa8ff'], flare: ['rgba(214,238,255,0.95)', 'rgba(110,160,255,0.42)', 'rgba(80,110,255,0)'], mouth: ['#5a86ff', '#e4f4ff'], crest: ['#7ab8f0', '#2f62b8', '#142a66'], crestAt: 1.28 },
} as const satisfies Record<string, Soul>;
export type Light = keyof typeof SOULS;

function iris(g: CanvasRenderingContext2D, soul: Soul): void {
  const fire = g.createRadialGradient(128, 128, 30, 128, 128, 96);
  fire.addColorStop(0, soul.iris[0]); fire.addColorStop(0.45, soul.iris[1]); fire.addColorStop(0.85, soul.iris[2]); fire.addColorStop(1, soul.iris[0]);
  g.fillStyle = fire; g.beginPath(); g.arc(128, 128, 96, 0, 7); g.fill();
  g.lineWidth = 3;
  for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r = 60 + ((i * 37) % 30); g.strokeStyle = i % 2 ? soul.iris[3] : soul.iris[4]; g.beginPath(); g.moveTo(128 + Math.cos(a) * 44, 128 + Math.sin(a) * 44); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.stroke(); }
  disc(g, 128, 128, 46, 0x0d0608); disc(g, 102, 98, 15, 0xfff6dc);
}

const LOOKS: Record<Look, (g: CanvasRenderingContext2D) => void> = {
  eye: (g) => iris(g, SOULS.fire),
  coin: (g) => { disc(g, 128, 128, 104, C.ink); disc(g, 128, 128, 88, C.coin); disc(g, 128, 128, 66, C.coinShade); disc(g, 128, 128, 56, C.coin); hole(g, 128, 128, 25); },
  heart: (g) => {
    const heart = (s: number, color: number) => {
      g.save(); g.translate(128, 136); g.scale(s, s); g.fillStyle = css(color); g.beginPath();
      g.moveTo(0, 84); g.bezierCurveTo(-120, 0, -84, -96, -34, -88); g.bezierCurveTo(-14, -84, 0, -66, 0, -52);
      g.bezierCurveTo(0, -66, 14, -84, 34, -88); g.bezierCurveTo(84, -96, 120, 0, 0, 84); g.fill(); g.restore();
    };
    heart(1.22, C.ink); heart(0.98, C.marker);
  },
  cross: (g) => { bar(g, [[62, 62], [194, 194]], 62, C.ink); bar(g, [[194, 62], [62, 194]], 62, C.ink); bar(g, [[62, 62], [194, 194]], 36, C.marker); bar(g, [[194, 62], [62, 194]], 36, C.marker); },
  tick: (g) => { const p: [number, number][] = [[48, 136], [104, 190], [208, 70]]; bar(g, p, 62, C.ink); bar(g, p, 36, 0x2f6bd6); },
  swap: (g) => {
    for (const [y, d] of [[88, 1], [168, -1]] as const) {
      g.save(); g.translate(128, y); g.scale(d, 1); g.fillStyle = css(C.ink); g.beginPath();
      g.moveTo(-100, -17); g.lineTo(26, -17); g.lineTo(26, -48); g.lineTo(104, 0); g.lineTo(26, 48); g.lineTo(26, 17); g.lineTo(-100, 17); g.fill(); g.restore();
    }
  },
  // One arc in each eye: the two together laugh.
  happy: (g) => { g.lineCap = 'round'; g.lineWidth = 38; g.strokeStyle = css(C.ink); g.beginPath(); g.arc(128, 172, 78, Math.PI * 1.08, Math.PI * 1.92); g.stroke(); },
  dizzy: (g) => {
    g.lineCap = 'round'; g.lineWidth = 19; g.strokeStyle = css(C.ink); g.beginPath();
    for (let a = 0; a < 19; a += 0.15) g.lineTo(128 + Math.cos(a) * a * 5.3, 128 + Math.sin(a) * a * 5.3);
    g.stroke();
  },
};
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: number): void {
  g.fillStyle = css(color); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
}
function bar(g: CanvasRenderingContext2D, at: [number, number][], w: number, color: number): void {
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = w; g.strokeStyle = css(color); g.beginPath();
  for (const [x, y] of at) g.lineTo(x, y);
  g.stroke();
}
/** The square hole of an old coin. */
export function hole(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = css(C.ink); g.fillRect(x - r, y - r, r * 2, r * 2);
}

let looks: Record<Look, THREE.CanvasTexture> | null = null;
export function lookTextures(): Record<Look, THREE.CanvasTexture> {
  return (looks ??= Object.fromEntries(Object.entries(LOOKS).map(([k, draw]) => [k, canvasTexture(256, 256, draw)])) as Record<Look, THREE.CanvasTexture>);
}

/** The middle of the right eye, as in models/samurai.py, how far its glass turns outwards with the face, and how much of it shows. */
const EYE = { x: 0.46, y: -0.03, z: 0.8, turn: 0.28, r: 0.36 };
/** Where the brows sit, as in models/samurai.py. */
const BROW = 0.36;
/** How far the jaw drops. */
const JAW: Record<Mouth, number> = { smirk: 0.03, laugh: 0.4, gasp: 0.26 };
/** Where the jaw hangs. */
const HINGE = new THREE.Vector3(0, -0.42, 0.05);

/** An empty suit of armour with a light burning inside it. The head is one unit in radius. */
export class ScoutHead {
  readonly root = new THREE.Group();
  /** 0 to 1: how wide the eyes burn. */
  reach = 0;
  /** Both show what the giant is thinking of. */
  readonly eyes: THREE.Group[] = [];
  private pupils: THREE.Mesh[] = [];
  private readonly eye: THREE.Texture;
  private readonly iris: THREE.MeshBasicMaterial;
  private readonly flare: THREE.MeshBasicMaterial;
  private brows: THREE.Group[] = [];
  private jaw = new THREE.Group();
  private mouth: Mouth = 'smirk';
  private open = 0;

  /** `size` is how many world units one unit of the head fills. */
  constructor(size: number, figure = 'head', light: Light = 'fire') {
    const soul: Soul = SOULS[light];
    this.eye = light === 'fire' ? lookTextures().eye : canvasTexture(256, 256, (g) => iris(g, soul));
    const hang = new THREE.Group();
    hang.position.copy(HINGE).negate();
    this.jaw.position.copy(HINGE);
    this.jaw.add(hang);
    for (const s of [-1, 1]) {
      const brow = new THREE.Group();
      brow.position.set(s * 0.45, BROW, 1.08);
      this.brows.push(brow);
    }
    this.root.add(this.jaw, ...this.brows);
    dressUp(figure, { head: this.root, jaw: hang, browL: this.brows[0]!, browR: this.brows[1]! }, size, { air: 0.45 });

    // The crest: an eye of ember on the war helmet, plain glass on the other two.
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.43, 40), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 56, 6, 64, 64, 63);
      f.addColorStop(0, soul.crest[0]); f.addColorStop(0.55, soul.crest[1]); f.addColorStop(1, soul.crest[2]);
      g.fillStyle = f; g.beginPath(); g.arc(64, 64, 63, 0, 7); g.fill();
      if (light !== 'fire') return;
      g.fillStyle = css(C.coinShade); g.beginPath(); g.moveTo(14, 64); g.quadraticCurveTo(64, 20, 114, 64); g.quadraticCurveTo(64, 108, 14, 64); g.fill();
      disc(g, 64, 64, 19, C.ink); disc(g, 64, 64, 8, C.ember);
    }) }));
    sign.position.set(0, 0.98, soul.crestAt);
    // The fire inside, seen through the teeth.
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshBasicMaterial({ fog: false, map: canvasTexture(64, 64, (g) => {
      const f = g.createLinearGradient(0, 22, 0, 46);
      f.addColorStop(0, soul.mouth[0]); f.addColorStop(0.5, soul.mouth[1]); f.addColorStop(1, soul.mouth[0]);
      g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    }) }));
    fire.scale.set(0.54, 0.3, 0.24);
    fire.position.set(0, -0.86, 0.66);
    this.root.add(sign, fire);

    // Glass that bulges a little, so the eyes sit in the mask and not on it.
    const lens = (r: number, z: number) => {
      const g = new THREE.CircleGeometry(r, 32, 0), flat = new THREE.PlaneGeometry(r * 2, r * 2, 8, 8), out = z ? flat : g, at = out.getAttribute('position');
      for (let i = 0; i < at.count; i++) at.setZ(i, z + 0.1 * (1 - (at.getX(i) ** 2 + at.getY(i) ** 2) / 0.13));
      return out;
    };
    this.iris = new THREE.MeshBasicMaterial({ map: this.eye, transparent: true, fog: false });
    this.flare = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, map: canvasTexture(128, 128, (g) => {
      // A ring of light round the eye. Over the eye itself it is thin, or it would wash out what the eye shows.
      const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      f.addColorStop(0, soul.flare[2]); f.addColorStop(0.34, soul.flare[2]); f.addColorStop(0.47, soul.flare[0]); f.addColorStop(0.62, soul.flare[1]); f.addColorStop(1, soul.flare[2]);
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    }) });
    const glass = new THREE.MeshBasicMaterial({ fog: false, map: canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 26, 64, 64, 64);
      f.addColorStop(0, soul.glass[0]); f.addColorStop(0.6, soul.glass[1]); f.addColorStop(0.82, soul.glass[2]); f.addColorStop(0.9, css(C.ink));
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    }) });
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * EYE.x, EYE.y, EYE.z);
      g.rotation.y = s * EYE.turn;
      const flare = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), this.flare);
      // In front of the nose, or the nose would cut the glow in two.
      flare.position.z = 0.82;
      const pupil = new THREE.Mesh(lens(0.3, 0.015), this.iris);
      g.add(flare, new THREE.Mesh(lens(0.4, 0), glass), pupil);
      this.eyes.push(g);
      this.pupils.push(pupil);
      this.root.add(g);
    }
  }

  see(look: Look): void {
    this.iris.map = look === 'eye' ? this.eye : lookTextures()[look];
  }

  say(mouth: Mouth): void {
    this.mouth = mouth;
  }

  /** `gaze` is where the runner is. `spin` turns the pupils, for a dizzy scout. `chatter` shakes the jaw while it laughs. */
  pose(gazeX: number, gazeY: number, spin: number, brow: number, chatter = 0, dt = 1 / 60): void {
    this.flare.opacity = 0.18 + this.reach * 0.6;
    this.open = jawStep(this.open, JAW[this.mouth], dt);
    this.jaw.rotation.x = this.open + (this.mouth === 'laugh' ? chatter * 0.1 : 0);
    for (const [i, p] of this.pupils.entries()) {
      p.scale.setScalar(1 + this.reach * 0.1);
      p.position.x = gazeX * 0.07;
      p.position.y = gazeY * 0.05;
      p.rotation.z = i ? spin : -spin;
      const s = i ? 1 : -1;
      this.brows[i]!.rotation.z = s * brow * 0.34;
      this.brows[i]!.position.y = BROW + Math.max(0, -brow) * 0.14;
    }
  }
}

type Finger = readonly [knuckle: number, middle: number, tip: number, swing: number];
/**
 * What the hand can do: first finger to little finger, then the thumb. Angles are measured from the half closed pose the
 * hand was shaped in, and the last one swings a finger sideways.
 */
const GRIPS = {
  /** Punching through the paper. */
  fist: [[0.95, 1.1, 0.7, 0], [1, 1.1, 0.7, 0], [1.02, 1.1, 0.7, 0], [1.05, 1.05, 0.7, 0], [0.5, 0.5, 0.55, 0.25]],
  /** Reaching: knuckles back, fingertips hooked. */
  claw: [[-0.5, 0.35, 0.35, -0.17], [-0.42, 0.42, 0.4, -0.05], [-0.4, 0.45, 0.4, 0.07], [-0.44, 0.4, 0.4, 0.22], [-0.2, 0.05, 0.25, -0.1]],
  /** The moment before it closes. */
  wide: [[-0.52, -0.22, -0.02, -0.2], [-0.5, -0.24, -0.04, -0.06], [-0.5, -0.24, -0.04, 0.08], [-0.52, -0.2, -0.02, 0.26], [-0.34, -0.2, -0.15, -0.2]],
  /** Wrapped around somebody. */
  hold: [[0.42, 0.72, 0.42, 0.03], [0.5, 0.76, 0.46, 0], [0.56, 0.8, 0.5, 0], [0.66, 0.84, 0.5, 0], [0.42, 0.42, 0.45, 0.3]],
  /** Letting go, and at ease. */
  loose: [[-0.3, -0.05, 0.05, -0.1], [-0.2, 0.05, 0.1, -0.03], [-0.14, 0.1, 0.12, 0.04], [-0.1, 0.12, 0.14, 0.14], [-0.15, -0.05, 0, 0]],
} as const satisfies Record<string, readonly [Finger, Finger, Finger, Finger, Finger]>;
export type Grip = keyof typeof GRIPS;
/** Seconds between one finger and the next. The first finger leads, and the thumb locks over them last. */
const RIPPLE = 0.014;
const PALM_WAY = new THREE.Vector3(0, 0, 1), WRIST = new THREE.Vector3(-0.0158, -0.8848, -0.0474);
/** Which way the forearm leaves the hand at rest, and its bone. */
const ARM = new THREE.Vector3(0, -0.94, -0.34).normalize(), WRIST_BONE = 31, BACK = new THREE.Vector3(0, 0, -1);
// The last full ring of rock in models/rime.py. The rounded end goes inside the shoulder.
const ARM_LENGTH = 16.2, CUFF = 4.15;
// Bake the normals near full extension. The morph adds one unit of reach per unit of weight.
const REACH = 70;
const ACROSS = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0);

/** The giant's hand. It punches through the paper of the gate the scout chose, looking for you. */
export class Hand {
  readonly root = new THREE.Group();
  /** The glove and its plate without the sleeve: the part that must stay clear of the green gate. */
  readonly fist = new THREE.Group();
  /** The sleeve. It turns on the wrist and always points back to where the arm comes from. */
  private readonly arm = new THREE.Group();
  private sleeve?: THREE.Mesh;
  private longSleeve?: THREE.Mesh;
  /** 1 for the hand on the left of the screen, whose thumb is on the right, and -1 for the other one. */
  side = 1;
  /** Where the fingers point: 0 is straight up, a quarter turn is straight at the runner. */
  pitch = 0;
  /** How far the palm has turned from facing down to facing the runner from the side, with the thumb on top. */
  roll = 0;
  /** Turns the fingers inwards, across the walkway. */
  yaw = 0;
  private readonly turn = new THREE.Quaternion();
  private readonly way = new THREE.Vector3();
  private readonly joints: Joints;
  private grip: Grip = 'loose';
  private readonly from = new Float32Array(20);
  private readonly now = new Float32Array(20);
  private since = 9;
  private takes = 0;
  private restless = 0;

  constructor(figure = 'hand') {
    this.root.add(this.fist, this.arm);
    this.joints = new Joints(figure, this.fist);
    dressUp(figure, { arm: this.arm, fist: this.fist, skin: this.fist }, 1.1, { air: 0 }, true, this.joints);
    // The ice giant keeps the runner. Give its basalt sleeve a second shape for the long reach.
    const rock = piecesOf(figure).find((p) => p.group === 'arm' && p.material === 'basalt');
    const sleeve = this.arm.children.find((m) => m instanceof THREE.Mesh && m.geometry === rock?.geometry);
    if (sleeve instanceof THREE.Mesh) {
      this.sleeve = sleeve;
      const long = this.longSleeve = sleeve.clone();
      long.geometry = sleeve.geometry.clone();
      const p = long.geometry.getAttribute('position'), stretch = new Float32Array(3 * p.count);
      for (let i = 0; i < p.count; i++) {
        // Keep the wrist, bands and shards intact. The elbow bows out over the rail,
        // then the upper arm turns back in and narrows into the shoulder.
        const t = THREE.MathUtils.clamp((-p.getZ(i) - CUFF) / (ARM_LENGTH - CUFF), 0, 1);
        const arc = 4 * t * (1 - t), width = 1 + 0.21 * arc - 0.28 * t;
        p.setXY(i, p.getX(i) * width - 0.8 * arc, p.getY(i) * width + 2.7 * arc);
        p.setZ(i, p.getZ(i) - (REACH - ARM_LENGTH) * t);
        stretch[i * 3 + 2] = -t;
      }
      long.geometry.morphTargetsRelative = true;
      long.geometry.morphAttributes.position = [new THREE.BufferAttribute(stretch, 3)];
      long.geometry.deleteAttribute('normal');
      long.geometry.computeVertexNormals();
      long.updateMorphTargets();
      long.visible = false;
      this.arm.add(long);
    }
    this.be('loose');
  }

  /** Both sleeves are drawn once at warm-up. After that only one is ever on show. */
  extend(length: number, warm = false): void {
    if (!this.sleeve || !this.longSleeve) return;
    this.sleeve.visible = !length || warm;
    this.longSleeve.visible = length > 0 || warm;
    this.longSleeve.morphTargetInfluences![0] = length ? length - REACH : 0;
  }

  /** Starts to change from whatever the fingers are doing now. Asking for the same thing twice changes nothing. */
  to(grip: Grip, seconds: number): void {
    if (grip === this.grip) return;
    this.grip = grip;
    this.from.set(this.now);
    this.since = 0;
    this.takes = seconds;
  }

  /** Is there at once. */
  be(grip: Grip): void {
    this.grip = grip;
    this.now.set(GRIPS[grip].flat());
    this.from.set(this.now);
    this.since = 9;
    this.restless = 0;
    this.pose(0, 0, true);
  }

  pose(dt: number, clock: number, still: boolean): void {
    this.since += dt;
    const want = GRIPS[this.grip], shutting = this.grip === 'hold' || this.grip === 'fist';
    // While it reaches, the fingers feel for the runner one after the other.
    this.restless += ((this.grip === 'claw' && !still ? 1 : 0) - this.restless) * Math.min(1, dt * 14);
    for (let i = 0; i < 5; i++) {
      const thumb = i === 4, feel = Math.sin(clock * 7 - i * 0.95) * this.restless, first = 1 + i * 6;
      for (let j = 0; j < 4; j++) {
        // The tips follow the knuckles a little later, as in a real hand.
        const t = Math.min(1, Math.max(0, (this.since - i * RIPPLE - (j === 2 ? RIPPLE : 0)) / Math.max(0.001, this.takes)));
        // Shutting, it squeezes a little too hard and then settles.
        const k = shutting ? 1 - (1 - t) ** 3 + Math.sin(Math.min(1, Math.max(0, (this.since - this.takes * 0.7) / 0.16)) * Math.PI) * 0.09 : t * t * (3 - 2 * t);
        const at = i * 4 + j;
        this.now[at] = this.from[at]! + (want[i]![j]! - this.from[at]!) * k;
      }
      const [a, b, c, swing] = this.now.subarray(i * 4, i * 4 + 4) as unknown as Finger, bend = thumb ? 0.07 : 0.14;
      this.joints.bend(first, a + feel * bend * 0.6, swing, PALM_WAY);
      this.joints.bend(first + 2, b + feel * bend);
      this.joints.bend(first + 4, c + feel * bend * 0.7);
    }
  }

  /**
   * Places the open hand, with the middle of the palm at `at` and the arm running back to `from`. The forearm goes its own
   * way and the wrist makes up the difference, as in a real arm. A left hand is a right one in a mirror.
   */
  hold(at: THREE.Vector3, from: THREE.Vector3, size: number, keep = false): void {
    this.root.position.copy(at);
    this.root.scale.set(size * this.side, size, size);
    const q = this.fist.quaternion.setFromAxisAngle(UP, this.yaw);
    q.multiply(this.turn.setFromAxisAngle(ACROSS, this.pitch)).multiply(this.turn.setFromAxisAngle(UP, this.roll));
    this.arm.position.copy(WRIST).applyQuaternion(q);
    this.way.copy(from).sub(at).divideScalar(size);
    this.way.x *= this.side;
    this.way.sub(this.arm.position);
    if (keep) this.extend(this.way.length());
    this.way.normalize();
    this.arm.quaternion.setFromUnitVectors(BACK, this.way);
    this.joints.skeleton.bones[WRIST_BONE]!.quaternion.setFromUnitVectors(ARM, this.way.applyQuaternion(this.turn.copy(q).invert()));
  }
}

/**
 * The giant that leans over the end of the arena. Before a choice it reacts to three things only:
 * how sure the scout is, what it is watching, and where the runner stands. It is never told the gate.
 */
export class Giant {
  readonly root = new THREE.Group();
  /** Follows the scout's real sureness: 0 is blind luck, 1 is certain. */
  sure = 0;
  private wanted = 0;
  private readonly head: ScoutHead;
  private hands: THREE.Group[] = [];
  private shoulders = new THREE.Group();
  private mood: 'watch' | 'laugh' | 'shock' = 'watch';
  private moodFor = 0;
  private next: Look = 'eye';
  private gaze = 0;
  private spin = 0;
  private busy = -1;
  /** How far each hand has left the wall. */
  private readonly gone = [0, 0];

  constructor(head = 'head', body = 'body', light: Light = 'fire') {
    this.head = new ScoutHead(8, head, light);
    this.root.add(this.shoulders, this.head.root);
    // Two huge hands holding on to the end of the walkway.
    for (const s of [-1, 1]) {
      const hand = new THREE.Group();
      hand.position.set(s * 1.72, -0.94, 1.1);
      this.hands.push(hand);
      this.root.add(hand);
    }
    dressUp(body, { shoulders: this.shoulders, handL: this.hands[0]!, handR: this.hands[1]! }, 8, { air: 0.45 });
  }

  /** The middle of one eye, or its rim: `rim` is 1 for the right edge. */
  eyeAt(into: THREE.Vector3, eye: number, rim = 0): THREE.Vector3 {
    return this.head.eyes[eye]!.localToWorld(into.set(rim * EYE.r, 0, 0));
  }

  /** Inside the ice giant's shoulder, including the tilt when it reaches (models/rime.py). */
  shoulder(into: THREE.Vector3, side: number): THREE.Vector3 {
    return this.shoulders.localToWorld(into.set(-side * 2.05, -1.32, -0.85));
  }

  /** Where the middle of the head is in the world. */
  face(into: THREE.Vector3): THREE.Vector3 {
    return this.head.root.getWorldPosition(into);
  }

  think(hint: Hint, last: Outcome | null): void {
    this.wanted = Math.max(0, Math.min(1, (hint.sureness - 1 / 3) / 0.5));
    this.next = lookFor(hint, last);
    if (this.moodFor <= 0) this.watch();
  }

  /** It still has somebody in its fist, so it goes on being pleased. */
  holding = false;

  /** One of its hands is busy: 0 is the one on the left of the screen, 1 the other, -1 neither. It leaves the wall and that shoulder goes down with it. */
  use(side: number): void {
    this.busy = side;
  }

  /** Real time, because the hand that strikes does not slow down either. */
  reach(dt: number): void {
    this.gone.forEach((g, i) => { this.gone[i] = g + ((this.busy === i ? 1 : 0) - g) * Math.min(1, dt * (this.busy === i ? 22 : 7)); });
  }

  /** It has you. It thinks. */
  pounce(): void {
    this.mood = 'watch';
    this.moodFor = 1.4;
    this.head.see('happy');
    this.head.say('laugh');
  }

  react(outcome: Outcome, long = false): void {
    const caught = outcome === 'caught' || outcome === 'froze';
    this.mood = caught ? 'laugh' : 'shock';
    this.moodFor = caught ? 1 : long ? 0.8 : 0.42;
    this.head.see(caught ? 'happy' : 'dizzy');
    this.head.say(caught ? 'laugh' : 'gasp');
  }

  calmDown(): void {
    this.holding = false;
    this.gone.fill(0);
    this.wanted = 0;
    this.next = 'eye';
    this.moodFor = 0;
    this.watch();
  }

  private watch(): void {
    this.mood = 'watch';
    this.head.see(this.holding ? 'happy' : this.next);
    this.head.say(this.holding ? 'laugh' : 'smirk');
  }

  pose(dt: number, clock: number, lane: number, still: boolean, real = dt, rest = 0): void {
    if (this.moodFor > 0 && (this.moodFor -= dt) <= 0) this.watch();
    const k = Math.min(1, dt * 5);
    this.sure += (this.wanted - this.sure) * k;
    this.gaze += (lane / 3.5 - this.gaze) * k;
    this.head.reach += (this.sure - this.head.reach) * k;
    const move = still ? 0 : 1;
    const h = this.head.root;
    const shake = this.mood === 'laugh' ? Math.sin(clock * 34) * 0.07 * move : 0;
    const back = this.mood === 'shock' ? 1 : 0;
    this.spin = this.mood === 'shock' ? this.spin + dt * 11 * move : 0;
    // Leans in as it gets surer. Ease back at the end so the beard stays behind the wall.
    const lean = this.sure * (1 - rest * 0.75);
    h.position.set(this.gaze * 0.14, Math.sin(clock * 1.3) * 0.035 * move + shake - lean * 0.16, lean * 0.75 - back * 0.4);
    h.rotation.set(0.14 + lean * 0.1 - back * 0.16 - (this.mood === 'laugh' ? 0.12 : 0), this.gaze * 0.16, Math.sin(clock * 0.9) * 0.035 * move - this.gaze * 0.05);
    this.shoulders.position.y = shake * 0.8 + Math.sin(clock * 1.3) * 0.02 * move;
    // Bring the busy shoulder back up above the ice as the gates fall.
    const lift = this.holding ? rest : 0;
    this.shoulders.position.y += lift * 0.24;
    this.shoulders.rotation.z = (this.gone[0]! - this.gone[1]!) * 0.09 * (1 - lift);
    // Keep the curl pinned to the front edge as the palms draw back.
    const size = THREE.MathUtils.lerp(1, RAMPART.handSize, rest), depth = THREE.MathUtils.lerp(1, RAMPART.handDepth, rest);
    const x = THREE.MathUtils.lerp(1.72, RAMPART.palmX, rest);
    const y = THREE.MathUtils.lerp(-0.94, RIM.y + 0.12 * size, rest), z = THREE.MathUtils.lerp(1.1, RIM.z - 0.94 * depth, rest);
    this.hands.forEach((g, i) => {
      const gone = this.gone[i]!, side = i ? 1 : -1;
      const tap = this.mood === 'laugh' ? Math.abs(Math.sin(clock * 17 + i * 1.5)) * 0.35 * move : 0;
      g.scale.set(size, size, depth);
      g.position.set(side * x, y + tap * (1 - rest) - gone * 1.5, z + gone * 0.3);
      g.visible = gone < 0.97;
    });
    this.head.pose(this.gaze, -0.55, this.spin, this.mood === 'shock' ? -1.2 : 0.25 + this.sure * 0.85, Math.sin(clock * 34) * move, real);
  }
}
