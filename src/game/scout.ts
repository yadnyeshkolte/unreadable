import * as THREE from 'three';
import type { Hint } from '../engine/run.ts';
import type { Outcome } from '../engine/types.ts';
import { lookFor, type Look } from '../shared/looks.ts';
import { canvasTexture, css, paint, part } from './ink.ts';
import { C } from './palette.ts';

export type Mouth = 'smirk' | 'laugh' | 'gasp';

const LOOKS: Record<Look, (g: CanvasRenderingContext2D) => void> = {
  eye: (g) => { disc(g, 128, 128, 84, C.ink); disc(g, 100, 98, 24, C.paper); disc(g, 156, 160, 11, C.paper); },
  coin: (g) => { disc(g, 128, 128, 104, C.ink); disc(g, 128, 128, 88, C.coin); disc(g, 128, 128, 66, C.coinShade); disc(g, 128, 128, 56, C.coin); star(g, 128, 130, 46); },
  heart: (g) => {
    const heart = (s: number, color: number) => {
      g.save(); g.translate(128, 136); g.scale(s, s); g.fillStyle = css(color); g.beginPath();
      g.moveTo(0, 84); g.bezierCurveTo(-120, 0, -84, -96, -34, -88); g.bezierCurveTo(-14, -84, 0, -66, 0, -52);
      g.bezierCurveTo(0, -66, 14, -84, 34, -88); g.bezierCurveTo(84, -96, 120, 0, 0, 84); g.fill(); g.restore();
    };
    heart(1.22, C.ink); heart(0.98, C.marker);
  },
  cross: (g) => { bar(g, [[62, 62], [194, 194]], 62, C.ink); bar(g, [[194, 62], [62, 194]], 62, C.ink); bar(g, [[62, 62], [194, 194]], 36, C.marker); bar(g, [[194, 62], [62, 194]], 36, C.marker); },
  tick: (g) => { const p: [number, number][] = [[48, 136], [104, 190], [208, 70]]; bar(g, p, 62, C.ink); bar(g, p, 36, C.cobalt); },
  swap: (g) => {
    for (const [y, d] of [[88, 1], [168, -1]] as const) {
      g.save(); g.translate(128, y); g.scale(d, 1); g.fillStyle = css(C.ink); g.beginPath();
      g.moveTo(-100, -17); g.lineTo(26, -17); g.lineTo(26, -48); g.lineTo(104, 0); g.lineTo(26, 48); g.lineTo(26, 17); g.lineTo(-100, 17); g.fill(); g.restore();
    }
  },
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
export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: number = C.ink): void {
  g.fillStyle = css(color); g.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, k = i % 2 ? r * 0.44 : r; g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); }
  g.fill();
}

let looks: Record<Look, THREE.CanvasTexture> | null = null;
export function lookTextures(): Record<Look, THREE.CanvasTexture> {
  return (looks ??= Object.fromEntries(Object.entries(LOOKS).map(([k, draw]) => [k, canvasTexture(256, 256, draw)])) as Record<Look, THREE.CanvasTexture>);
}

/** Cap, binoculars and a face that cannot hide anything. The head is one unit in radius. */
export class ScoutHead {
  readonly root = new THREE.Group();
  /** 0 to 1: how far the binoculars reach out. */
  reach = 0;
  private barrels: THREE.Group[] = [];
  private pupils: THREE.Mesh[] = [];
  private iris: THREE.MeshBasicMaterial;
  private brows: THREE.Mesh[] = [];
  private mouths: Record<Mouth, THREE.Group>;

  constructor(line: number) {
    const skin = paint(C.skin, C.skinShade), pink = paint(C.marker, 0xa80f5e), ink = paint(0x2b1f7a, C.ink), steel = paint(0x4a5cff, 0x231c8c);
    const p = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, w = line) => part(g, m, x, y, z, w);
    const skull = p(new THREE.SphereGeometry(1, 36, 28), skin, 0, 0, 0);
    skull.scale.set(1.02, 1, 0.92);
    const chin = p(new THREE.SphereGeometry(0.72, 28, 20), skin, 0, -0.5, 0.16, 0);
    const ears = [-1, 1].map((s) => { const e = p(new THREE.SphereGeometry(0.24, 16, 12), skin, s * 1.02, -0.08, 0); e.scale.set(0.6, 1.1, 0.9); return e; });
    const hair = p(new THREE.SphereGeometry(1.03, 28, 14, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.26), ink, 0, 0, -0.1, 0);
    const cap = p(new THREE.SphereGeometry(1.1, 36, 16, 0, Math.PI * 2, 0, Math.PI * 0.46), pink, 0, 0.16, -0.03);
    cap.scale.set(1, 1.02, 1);
    const brim = p(new THREE.CylinderGeometry(0.92, 0.98, 0.1, 36, 1, false, -Math.PI / 2, Math.PI), pink, 0, 0.36, 0.56);
    brim.scale.set(1.05, 1, 1.05);
    brim.rotation.x = -0.12;
    const button = p(new THREE.SphereGeometry(0.12, 14, 10), paint(C.coin, C.coinShade), 0, 1.28, -0.03);
    this.root.add(skull, chin, ...ears, hair, cap, brim, button);

    const tube = new THREE.CylinderGeometry(0.4, 0.27, 0.78, 32).rotateX(Math.PI / 2);
    const ringShape = new THREE.TorusGeometry(0.4, 0.075, 12, 36);
    const glass = new THREE.CircleGeometry(0.39, 36);
    this.iris = new THREE.MeshBasicMaterial({ map: lookTextures().eye, transparent: true, fog: false });
    const white = new THREE.MeshBasicMaterial({ color: 0xf4fdff, fog: false });
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.46, -0.03, 0.78);
      const eye = new THREE.Mesh(glass, white);
      eye.position.z = 0.4;
      const pupil = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), this.iris);
      pupil.position.z = 0.42;
      const glare = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.33, 24, 1, Math.PI * 0.55, Math.PI * 0.38), white);
      glare.position.z = 0.44;
      g.add(p(tube, steel, 0, 0, 0), p(ringShape, pink, 0, 0, 0.4), eye, pupil, glare);
      this.barrels.push(g);
      this.pupils.push(pupil);
      const brow = p(new THREE.CapsuleGeometry(0.075, 0.42, 4, 10).rotateZ(Math.PI / 2), ink, s * 0.46, 0.55, 1.3);
      this.brows.push(brow);
      this.root.add(g, brow);
    }
    this.root.add(p(new THREE.BoxGeometry(0.36, 0.16, 0.3), steel, 0, 0.02, 0.86), p(new THREE.SphereGeometry(0.17, 18, 14), skin, 0, -0.3, 0.94));

    const lips = new THREE.MeshBasicMaterial({ color: C.ink });
    const teeth = new THREE.MeshBasicMaterial({ color: C.paper });
    const tongue = new THREE.MeshBasicMaterial({ color: C.marker });
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, z: number, x = 0, y = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); return q; };
    const group = (...m: THREE.Object3D[]) => { const g = new THREE.Group(); g.position.set(0, -0.68, 0.94); g.rotation.x = 0.22; g.add(...m); this.root.add(g); return g; };
    const curve = new THREE.CatmullRomCurve3([[-0.36, 0.02, -0.05], [-0.12, -0.07, 0.03], [0.16, -0.05, 0.03], [0.42, 0.13, -0.08]].map((v) => new THREE.Vector3(...(v as [number, number, number]))));
    const bowl = (r: number) => new THREE.CircleGeometry(r, 32, Math.PI, Math.PI);
    this.mouths = {
      smirk: group(flat(new THREE.TubeGeometry(curve, 20, 0.045, 8), lips, 0)),
      laugh: group(flat(bowl(0.52), lips, 0, 0, 0.2), flat(new THREE.PlaneGeometry(0.84, 0.13), teeth, 0.01, 0, 0.115), flat(new THREE.CircleGeometry(0.2, 24), tongue, 0.01, 0, -0.12)),
      gasp: group(flat(new THREE.CircleGeometry(0.2, 28), lips, 0), flat(new THREE.CircleGeometry(0.1, 20), tongue, 0.01, 0, -0.06)),
    };
    this.say('smirk');
  }

  see(look: Look): void {
    this.iris.map = lookTextures()[look];
  }

  say(mouth: Mouth): void {
    for (const m of Object.keys(this.mouths) as Mouth[]) this.mouths[m].visible = m === mouth;
  }

  /** `gaze` is where the runner is. `spin` turns the pupils, for a dizzy scout. */
  pose(gazeX: number, gazeY: number, spin: number, brow: number): void {
    for (const [i, b] of this.barrels.entries()) {
      b.scale.set(1 + this.reach * 0.16, 1 + this.reach * 0.16, 1 + this.reach * 1.1);
      this.pupils[i]!.position.x = gazeX * 0.09;
      this.pupils[i]!.position.y = gazeY * 0.08;
      this.pupils[i]!.rotation.z = i ? spin : -spin;
      const s = i ? 1 : -1;
      this.brows[i]!.rotation.z = s * brow * 0.42;
      this.brows[i]!.position.y = 0.55 + Math.max(0, -brow) * 0.13;
    }
  }
}

function lanyard(scale: number, line: number): THREE.Group {
  const g = new THREE.Group();
  const cord = new THREE.CatmullRomCurve3([[-0.62, 0.52, 0.5], [-0.3, -0.1, 1.02], [0, -0.42, 1.1], [0.3, -0.1, 1.02], [0.62, 0.52, 0.5]].map((v) => new THREE.Vector3(...(v as [number, number, number]))));
  g.add(part(new THREE.TubeGeometry(cord, 24, 0.05, 6), paint(C.coin, C.coinShade), 0, 0, 0, line * 0.7));
  const whistle = part(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 18).rotateX(Math.PI / 2), paint(C.coin, C.coinShade), 0, -0.6, 1.14, line);
  g.add(whistle, part(new THREE.BoxGeometry(0.26, 0.12, 0.16), paint(C.coin, C.coinShade), 0.2, -0.5, 1.14, line));
  g.scale.setScalar(scale);
  return g;
}

/** The one that jumps out from behind the paper. */
export class SmallScout {
  readonly root = new THREE.Group();
  private head = new ScoutHead(2.6);
  private arms: THREE.Group[];
  private body = new THREE.Group();
  /** Whether it caught the runner. */
  got = false;
  /** Seconds since it was revealed. */
  since = 0;

  constructor() {
    const suit = paint(0x3a2bb0, C.ink), pink = paint(C.marker, 0xa80f5e), skin = paint(C.skin, C.skinShade);
    const torso = part(new THREE.CapsuleGeometry(0.62, 0.5, 8, 24), suit, 0, 1.5, 0);
    const limb = (x: number, y: number, len: number, r: number, end: THREE.Mesh) => {
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      g.add(part(new THREE.CapsuleGeometry(r, len, 6, 14), suit, 0, -len / 2, 0), end);
      return g;
    };
    const shoe = () => { const m = part(new THREE.SphereGeometry(0.27, 16, 12), pink, 0, -0.86, 0.1); m.scale.set(0.95, 0.7, 1.4); return m; };
    const hand = () => part(new THREE.SphereGeometry(0.25, 16, 12), skin, 0, -1.08, 0);
    const legs = [limb(-0.36, 0.95, 0.6, 0.2, shoe()), limb(0.36, 0.95, 0.6, 0.2, shoe())];
    legs[0]!.rotation.z = -0.28;
    legs[1]!.rotation.z = 0.28;
    this.arms = [limb(-0.58, 1.95, 0.8, 0.17, hand()), limb(0.58, 1.95, 0.8, 0.17, hand())];
    const stripe = part(new THREE.BoxGeometry(0.13, 1, 0.08), pink, 0, 1.5, 0.6, 1.4);
    const cord = lanyard(0.62, 1.6);
    cord.position.set(0, 1.75, 0.02);
    this.head.root.scale.setScalar(0.62);
    this.head.root.position.y = 2.72;
    this.body.add(torso, stripe, cord, ...legs, ...this.arms, this.head.root);
    this.root.add(this.body);
  }

  /** `caught` is true when the runner ran straight into it. */
  appear(caught: boolean): void {
    this.since = 0;
    this.got = caught;
    this.head.see(caught ? 'happy' : 'eye');
    this.head.say(caught ? 'laugh' : 'gasp');
    this.head.reach = caught ? 0 : 0.5;
  }

  pose(dt: number): void {
    this.since += dt;
    const t = this.since;
    // Springs up with an overshoot, like a pop-up book.
    const pop = 1 + Math.exp(-t * 9) * Math.sin(t * 26) * 0.45 - Math.exp(-t * 26);
    this.body.scale.set(2 - pop, pop, 2 - pop).clampScalar(0.25, 1.5);
    const wave = Math.sin(t * 22) * 0.24;
    this.arms[0]!.rotation.z = -2.15 + wave;
    this.arms[1]!.rotation.z = 2.15 + wave;
    this.head.root.rotation.z = wave * 0.35;
    this.head.pose(0, 0, 0, this.head.reach ? -1 : 0.4);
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
  private head = new ScoutHead(9);
  private hands: THREE.Group[] = [];
  private shoulders = new THREE.Group();
  private mood: 'watch' | 'laugh' | 'shock' = 'watch';
  private moodFor = 0;
  private next: Look = 'eye';
  private gaze = 0;
  private spin = 0;

  constructor() {
    const suit = paint(0x3a2bb0, C.ink), pink = paint(C.marker, 0xa80f5e), skin = paint(C.skin, C.skinShade), white = paint(C.paper, 0xb7a8ff);
    const L = 9;
    const trunk = part(new THREE.SphereGeometry(1, 36, 24), suit, 0, -2.35, -0.35, L);
    trunk.scale.set(2.35, 1.5, 1.05);
    const collar = part(new THREE.TorusGeometry(0.72, 0.2, 12, 32).rotateX(Math.PI / 2.3), white, 0, -1, 0.05, L);
    const cord = lanyard(1.15, 6);
    cord.position.set(0, -1.72, -0.15);
    this.shoulders.add(trunk, collar, cord);
    for (const s of [-1, 1]) {
      const stripe = part(new THREE.TorusGeometry(1.02, 0.075, 8, 30, Math.PI * 0.8), pink, s * 1.25, -2.3, -0.2, 6);
      stripe.rotation.set(0.1, s * 0.55, s * -0.5 + 0.3);
      stripe.scale.set(0.9, 1.3, 1);
      this.shoulders.add(stripe);
    }
    this.root.add(this.shoulders, this.head.root);

    // Two huge hands holding on to the end of the court.
    for (const s of [-1, 1]) {
      const hand = new THREE.Group();
      const palm = part(new THREE.SphereGeometry(0.42, 24, 18), skin, 0, 0, 0, L);
      palm.scale.set(1.15, 0.72, 0.9);
      const cuff = part(new THREE.CylinderGeometry(0.4, 0.52, 0.55, 24), suit, s * 0.12, 0.1, -0.55, L);
      cuff.rotation.x = 1.1;
      hand.add(cuff, palm);
      for (let f = 0; f < 4; f++) {
        const finger = part(new THREE.CapsuleGeometry(0.135, 0.42, 6, 14), skin, (f - 1.5) * 0.26, -0.1 - Math.abs(f - 1.5) * 0.02, 0.42, 7);
        finger.rotation.x = 0.7;
        hand.add(finger);
      }
      hand.position.set(s * 1.72, -1.02, 1.1);
      this.hands.push(hand);
      this.root.add(hand);
    }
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

  react(outcome: Outcome): void {
    const caught = outcome !== 'escaped';
    this.mood = caught ? 'laugh' : 'shock';
    this.moodFor = caught ? 0.75 : 0.42;
    this.head.see(caught ? 'happy' : 'dizzy');
    this.head.say(caught ? 'laugh' : 'gasp');
  }

  calmDown(): void {
    this.wanted = 0;
    this.next = 'eye';
    this.moodFor = 0;
    this.watch();
  }

  private watch(): void {
    this.mood = 'watch';
    this.head.see(this.next);
    this.head.say('smirk');
  }

  pose(dt: number, clock: number, lane: number, still: boolean): void {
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
    // Leans in over the court as it gets surer.
    h.position.set(this.gaze * 0.14, Math.sin(clock * 1.3) * 0.035 * move + shake - this.sure * 0.16, this.sure * 0.75 - back * 0.4);
    h.rotation.set(0.14 + this.sure * 0.1 - back * 0.16 - (this.mood === 'laugh' ? 0.12 : 0), this.gaze * 0.16, Math.sin(clock * 0.9) * 0.035 * move - this.gaze * 0.05);
    this.shoulders.position.y = shake * 0.8 + Math.sin(clock * 1.3) * 0.02 * move;
    this.hands.forEach((g, i) => {
      g.position.y = -1.02 + (this.mood === 'laugh' ? Math.abs(Math.sin(clock * 17 + i * 1.5)) * 0.35 * move : 0);
    });
    this.head.pose(this.gaze, -0.55, this.spin, this.mood === 'shock' ? -1.2 : 0.25 + this.sure * 0.85);
  }
}
