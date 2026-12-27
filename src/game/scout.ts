import * as THREE from 'three';
import type { Hint } from '../engine/run.ts';
import type { Outcome } from '../engine/types.ts';
import { lookFor, type Look } from '../shared/looks.ts';
import { dressUp } from './cast.ts';
import { canvasTexture, css } from './ink.ts';
import { C } from './palette.ts';

export type Mouth = 'smirk' | 'laugh' | 'gasp';

const LOOKS: Record<Look, (g: CanvasRenderingContext2D) => void> = {
  eye: (g) => {
    const fire = g.createRadialGradient(128, 128, 30, 128, 128, 96);
    fire.addColorStop(0, '#5a1408'); fire.addColorStop(0.45, '#c8431a'); fire.addColorStop(0.85, '#ff9a34'); fire.addColorStop(1, '#5a1408');
    g.fillStyle = fire; g.beginPath(); g.arc(128, 128, 96, 0, 7); g.fill();
    g.lineWidth = 3;
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, r = 60 + ((i * 37) % 30); g.strokeStyle = i % 2 ? 'rgba(255,214,120,0.6)' : 'rgba(80,16,8,0.5)'; g.beginPath(); g.moveTo(128 + Math.cos(a) * 44, 128 + Math.sin(a) * 44); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.stroke(); }
    disc(g, 128, 128, 46, 0x0d0608); disc(g, 102, 98, 15, 0xfff6dc);
  },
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

/** How far the jaw drops. */
const JAW: Record<Mouth, number> = { smirk: 0.03, laugh: 0.4, gasp: 0.26 };
/** Where the jaw hangs. */
const HINGE = new THREE.Vector3(0, -0.42, 0.05);

/** An empty suit of armour with a light burning inside it. The head is one unit in radius. */
export class ScoutHead {
  readonly root = new THREE.Group();
  /** 0 to 1: how wide the eyes burn. */
  reach = 0;
  private eyes: THREE.Group[] = [];
  private pupils: THREE.Mesh[] = [];
  private readonly iris: THREE.MeshBasicMaterial;
  private readonly flare: THREE.MeshBasicMaterial;
  private brows: THREE.Group[] = [];
  private jaw = new THREE.Group();
  private mouth: Mouth = 'smirk';
  private open = 0;

  /** `size` is how many world units one unit of the head fills. */
  constructor(size: number) {
    const hang = new THREE.Group();
    hang.position.copy(HINGE).negate();
    this.jaw.position.copy(HINGE);
    this.jaw.add(hang);
    for (const s of [-1, 1]) {
      const brow = new THREE.Group();
      brow.position.set(s * 0.45, 0.27, 1.08);
      this.brows.push(brow);
    }
    this.root.add(this.jaw, ...this.brows);
    dressUp('head', { head: this.root, jaw: hang, browL: this.brows[0]!, browR: this.brows[1]! }, size, { air: 0.45 });

    // Its crest is an eye.
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTexture(128, 128, (g) => {
      g.fillStyle = css(C.ink); g.beginPath(); g.moveTo(8, 64); g.quadraticCurveTo(64, 14, 120, 64); g.quadraticCurveTo(64, 114, 8, 64); g.fill();
      g.fillStyle = css(C.ember); g.beginPath(); g.arc(64, 64, 21, 0, 7); g.fill();
      g.fillStyle = css(C.ink); g.beginPath(); g.arc(64, 64, 10, 0, 7); g.fill();
    }) }));
    sign.position.set(0, 0.98, 1.31);
    // The fire inside, seen through the teeth.
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshBasicMaterial({ fog: false, map: canvasTexture(64, 64, (g) => {
      const f = g.createLinearGradient(0, 22, 0, 46);
      f.addColorStop(0, '#ff7a22'); f.addColorStop(0.5, '#ffe08a'); f.addColorStop(1, '#ff7a22');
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
    this.iris = new THREE.MeshBasicMaterial({ map: lookTextures().eye, transparent: true, fog: false });
    this.flare = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, map: canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 18, 64, 64, 64);
      f.addColorStop(0, 'rgba(255,200,90,0.95)'); f.addColorStop(0.45, 'rgba(255,120,40,0.4)'); f.addColorStop(1, 'rgba(255,80,30,0)');
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    }) });
    const glass = new THREE.MeshBasicMaterial({ fog: false, map: canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 26, 64, 64, 64);
      f.addColorStop(0, '#fff6c8'); f.addColorStop(0.72, '#ffe08a'); f.addColorStop(1, '#ff8a2e');
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    }) });
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.44, -0.01, 0.84);
      const flare = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), this.flare);
      // In front of the nose, or the nose would cut the glow in two.
      flare.position.z = 0.78;
      const pupil = new THREE.Mesh(lens(0.29, 0.015), this.iris);
      g.add(flare, new THREE.Mesh(lens(0.36, 0), glass), pupil);
      this.eyes.push(g);
      this.pupils.push(pupil);
      this.root.add(g);
    }
  }

  see(look: Look): void {
    this.iris.map = lookTextures()[look];
  }

  say(mouth: Mouth): void {
    this.mouth = mouth;
  }

  /** `gaze` is where the runner is. `spin` turns the pupils, for a dizzy scout. `chatter` shakes the jaw while it laughs. */
  pose(gazeX: number, gazeY: number, spin: number, brow: number, chatter = 0): void {
    this.flare.opacity = 0.18 + this.reach * 0.6;
    this.open += (JAW[this.mouth] - this.open) * 0.3;
    this.jaw.rotation.x = this.open + (this.mouth === 'laugh' ? chatter * 0.1 : 0);
    for (const [i, e] of this.eyes.entries()) {
      e.scale.setScalar(1 + this.reach * 0.12);
      this.pupils[i]!.position.x = gazeX * 0.08;
      this.pupils[i]!.position.y = gazeY * 0.06;
      this.pupils[i]!.rotation.z = i ? spin : -spin;
      const s = i ? 1 : -1;
      this.brows[i]!.rotation.z = s * brow * 0.34;
      this.brows[i]!.position.y = 0.27 + Math.max(0, -brow) * 0.14;
    }
  }
}

/** Direction and length of each finger. `models/samurai.py` has the same list. */
const FINGERS = [[2.55, 0.62], [1.95, 0.8], [1.3, 0.84], [0.68, 0.68], [-0.75, 0.6]] as const;

/** The giant's hand. It punches through the paper of the gate the scout chose, looking for you. */
export class Hand {
  readonly root = new THREE.Group();
  /** Palm, fingers and thumb without the sleeve: the part that must stay clear of the green gate. */
  readonly fist = new THREE.Group();
  private fingers: { base: THREE.Group; tip: THREE.Group }[] = [];

  constructor() {
    const groups: Record<string, THREE.Object3D> = { arm: this.root, fist: this.fist };
    this.root.add(this.fist);
    // Four fingers over the top and a thumb underneath, all pointing outwards and then in.
    FINGERS.forEach(([a, len], i) => {
      const spoke = new THREE.Group(), base = new THREE.Group(), tip = new THREE.Group();
      spoke.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.08);
      spoke.rotation.z = a - Math.PI / 2;
      tip.position.y = len + 0.04;
      base.add(tip);
      spoke.add(base);
      this.fist.add(spoke);
      this.fingers.push({ base, tip });
      groups[`base${i}`] = base; groups[`tip${i}`] = tip;
    });
    dressUp('hand', groups, 1.1, { air: 0 }, true);
  }

  /** `curl` is 0 for a wide open hand and 1 for a fist. `nervous` makes the fingers tremble. */
  shape(curl: number, clock: number, nervous: number): void {
    this.fingers.forEach((f, i) => {
      const wiggle = Math.sin(clock * 26 + i * 1.7) * 0.13 * nervous;
      f.base.rotation.x = 0.3 + curl * 1.2 + wiggle;
      f.tip.rotation.x = 0.35 + curl * 1.05 + wiggle;
    });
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
  private head = new ScoutHead(8);
  private hands: THREE.Group[] = [];
  private shoulders = new THREE.Group();
  private mood: 'watch' | 'laugh' | 'shock' = 'watch';
  private moodFor = 0;
  private next: Look = 'eye';
  private gaze = 0;
  private spin = 0;

  constructor() {
    this.root.add(this.shoulders, this.head.root);
    // Two huge hands holding on to the end of the walkway.
    for (const s of [-1, 1]) {
      const hand = new THREE.Group();
      hand.position.set(s * 1.72, -0.94, 1.1);
      this.hands.push(hand);
      this.root.add(hand);
    }
    dressUp('body', { shoulders: this.shoulders, handL: this.hands[0]!, handR: this.hands[1]! }, 8, { air: 0.45 });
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

  /** One of its hands is busy, so it is no longer resting on the court. */
  use(side: number): void {
    this.hands.forEach((h, i) => (h.visible = i !== side));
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
      g.position.y = -0.94 + (this.mood === 'laugh' ? Math.abs(Math.sin(clock * 17 + i * 1.5)) * 0.35 * move : 0);
    });
    this.head.pose(this.gaze, -0.55, this.spin, this.mood === 'shock' ? -1.2 : 0.25 + this.sure * 0.85, Math.sin(clock * 34) * move);
  }
}
