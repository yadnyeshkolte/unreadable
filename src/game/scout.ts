import * as THREE from 'three';
import type { Hint } from '../engine/run.ts';
import type { Outcome } from '../engine/types.ts';
import { lookFor, type Look } from '../shared/looks.ts';
import { canvasTexture, css, fuse, mixPaint, paint, part } from './ink.ts';
import { C } from './palette.ts';

export type Mouth = 'smirk' | 'laugh' | 'gasp';

const LOOKS: Record<Look, (g: CanvasRenderingContext2D) => void> = {
  eye: (g) => { disc(g, 128, 128, 84, C.ink); disc(g, 100, 98, 24, C.paper); disc(g, 156, 160, 11, C.paper); },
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

const EMBER = () => new THREE.MeshBasicMaterial({ color: C.ember, fog: false });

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
  private readonly mouths: Record<Mouth, THREE.Group>;

  constructor(line: number) {
    const iron = paint(C.iron, C.ironShade), plate = mixPaint(0x353260, 0x120e28, THREE.DoubleSide).material, gold = paint(C.coin, 0xa8501c), mask = paint(0x575489, 0x1d1840), tuft = paint(0xf3f0ff, 0x8f93cf);
    const p = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, w = line) => part(g, m, x, y, z, w);
    // The bowl of the helmet, with raised ribs and a peak.
    const bowl = p(new THREE.SphereGeometry(1.16, 40, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), iron, 0, 0.3, -0.05);
    bowl.scale.set(1.02, 0.96, 1.02);
    this.root.add(bowl);
    for (let i = 0; i < 7; i++) {
      const rib = p(new THREE.TorusGeometry(1.165, 0.03, 6, 26, Math.PI), gold, 0, 0.3, -0.05, 0);
      rib.scale.y = 0.98;
      rib.rotation.y = (i / 7) * Math.PI;
      this.root.add(rib);
    }
    const band = p(new THREE.TorusGeometry(1.17, 0.085, 10, 44).rotateX(Math.PI / 2), gold, 0, 0.3, -0.05);
    const peak = p(new THREE.CylinderGeometry(1.12, 1.36, 0.12, 40, 1, false, -Math.PI * 0.36, Math.PI * 0.72), iron, 0, 0.36, 0.14);
    peak.rotation.x = 0.16;
    const knob = p(new THREE.SphereGeometry(0.15, 14, 10), gold, 0, 1.43, -0.05);
    // The neck guard: four flared rings, open at the front.
    for (let i = 0; i < 4; i++) {
      const ring = p(new THREE.CylinderGeometry(1.2 + i * 0.17, 1.42 + i * 0.19, 0.36, 40, 1, true, Math.PI * 0.27, Math.PI * 1.46), plate, 0, 0.12 - i * 0.29, -0.12, 0);
      const lace = p(new THREE.TorusGeometry(1.42 + i * 0.19, 0.04, 6, 44, Math.PI * 1.46).rotateX(Math.PI / 2), gold, 0, -0.06 - i * 0.29, -0.12, 0);
      lace.rotation.y = Math.PI * 1.23;
      this.root.add(ring, lace);
    }
    // Turned-back wings beside the face.
    for (const s of [-1, 1]) {
      const wing = p(new THREE.CapsuleGeometry(0.3, 0.26, 6, 20).scale(1, 1, 0.24), iron, s * 1.3, 0.2, 0.52);
      wing.rotation.set(0, s * 0.5, s * -0.32);
      const stud = p(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 18).rotateX(Math.PI / 2), gold, s * 1.36, 0.24, 0.62, 0);
      this.root.add(wing, stud);
      // Two great horns, wide at the root and thin at the tip.
      const horn = new THREE.Shape();
      horn.moveTo(0.2, 0.02);
      horn.bezierCurveTo(1.05, -0.06, 1.95, 0.3, 2.02, 1.25);
      horn.bezierCurveTo(1.66, 0.7, 1.05, 0.46, 0.16, 0.42);
      horn.closePath();
      const h = p(new THREE.ExtrudeGeometry(horn, { depth: 0.09, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 14 }), mixPaint(C.coin, 0xa8501c, THREE.DoubleSide).material, 0, 0.78, 0.96);
      h.scale.x = s;
      this.root.add(h);
    }
    // Its crest is an eye.
    const crest = p(new THREE.CylinderGeometry(0.33, 0.33, 0.12, 34).rotateX(Math.PI / 2), gold, 0, 0.98, 1.08);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTexture(128, 128, (g) => {
      g.fillStyle = css(C.ink); g.beginPath(); g.moveTo(8, 64); g.quadraticCurveTo(64, 14, 120, 64); g.quadraticCurveTo(64, 114, 8, 64); g.fill();
      g.fillStyle = css(C.ember); g.beginPath(); g.arc(64, 64, 21, 0, 7); g.fill();
      g.fillStyle = css(C.ink); g.beginPath(); g.arc(64, 64, 10, 0, 7); g.fill();
    }) }));
    sign.position.set(0, 0.98, 1.15);
    this.root.add(band, peak, knob, crest, sign);

    // Darkness where a face should be, and an iron half-mask below it.
    const dark = p(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshBasicMaterial({ color: 0x0d0a1e, fog: false }), 0, 0, 0);
    dark.scale.set(1.02, 0.95, 0.9);
    const jaw = p(new THREE.SphereGeometry(0.86, 34, 20, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.54), mask, 0, -0.2, 0.2);
    jaw.scale.set(1.04, 0.95, 0.95);
    const nose = p(new THREE.ConeGeometry(0.19, 0.5, 4).rotateY(Math.PI / 4), mask, 0, -0.18, 1.0);
    nose.rotation.x = -0.24;
    this.root.add(dark, jaw, nose);
    for (const s of [-1, 1]) {
      const cheek = p(new THREE.SphereGeometry(0.27, 18, 12), mask, s * 0.6, -0.46, 0.76, 0);
      cheek.scale.set(1.1, 0.72, 0.7);
      const whisker = p(new THREE.ConeGeometry(0.13, 0.74, 10), tuft, s * 0.44, -0.5, 1.06, line * 0.6);
      whisker.rotation.z = s * 1.98;
      whisker.scale.z = 0.6;
      this.root.add(cheek, whisker);
    }
    const beard = p(new THREE.ConeGeometry(0.2, 0.66, 12), tuft, 0, -1.28, 0.86, line * 0.6);
    beard.rotation.x = Math.PI - 0.16;
    this.root.add(beard);

    const glass = new THREE.CircleGeometry(0.36, 36);
    this.iris = new THREE.MeshBasicMaterial({ map: lookTextures().eye, transparent: true, fog: false });
    this.flare = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, map: canvasTexture(128, 128, (g) => {
      const f = g.createRadialGradient(64, 64, 18, 64, 64, 64);
      f.addColorStop(0, 'rgba(255,200,90,0.95)'); f.addColorStop(0.45, 'rgba(255,120,40,0.4)'); f.addColorStop(1, 'rgba(255,80,30,0)');
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    }) });
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.43, 0.02, 1.02);
      const flare = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), this.flare);
      flare.position.z = 0.02;
      const rim = new THREE.Mesh(new THREE.CircleGeometry(0.41, 36), new THREE.MeshBasicMaterial({ color: 0xff8a2e, fog: false }));
      rim.position.z = 0.04;
      const eye = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ color: 0xfff2b8, fog: false }));
      eye.position.z = 0.06;
      const pupil = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.58), this.iris);
      pupil.position.z = 0.08;
      g.add(flare, rim, eye, pupil);
      this.eyes.push(g);
      this.pupils.push(pupil);
      // Heavy iron brows cut the top off each eye.
      const brow = new THREE.Group();
      brow.position.set(s * 0.45, 0.32, 1.16);
      const lid = p(new THREE.CapsuleGeometry(0.13, 0.56, 6, 14).rotateZ(Math.PI / 2), mask, 0, 0, 0, line * 0.8);
      brow.add(lid);
      this.brows.push(brow);
      this.root.add(g, brow);
    }

    const inside = EMBER(), hot = new THREE.MeshBasicMaterial({ color: 0xff8a2e, fog: false }), teeth = new THREE.MeshBasicMaterial({ color: 0x0d0a1e, fog: false });
    const flat = (g: THREE.BufferGeometry, m: THREE.Material, z: number, x = 0, y = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); return q; };
    const group = (...m: THREE.Object3D[]) => { const g = new THREE.Group(); g.position.set(0, -0.78, 1.04); g.rotation.x = 0.2; g.add(...m); this.root.add(g); return g; };
    const half = (r: number) => new THREE.CircleGeometry(r, 32, Math.PI, Math.PI);
    const fang = (x: number, y: number, h: number) => { const t = new THREE.Shape(); t.moveTo(-0.075, 0); t.lineTo(0.075, 0); t.lineTo(0, h); return flat(new THREE.ShapeGeometry(t), teeth, 0.04, x, y); };
    const slot = (x: number) => flat(new THREE.PlaneGeometry(0.05, 0.2), teeth, 0.03, x);
    this.mouths = {
      smirk: group(flat(new THREE.PlaneGeometry(0.84, 0.19), hot, 0), flat(new THREE.PlaneGeometry(0.78, 0.11), inside, 0.01), ...[-0.28, -0.14, 0, 0.14, 0.28].map(slot)),
      laugh: group(flat(half(0.52), hot, 0, 0, 0.18), flat(half(0.43), inside, 0.01, 0, 0.13), ...[-0.33, -0.17, 0, 0.17, 0.33].map((x) => fang(x, 0.18, -0.2)), fang(-0.18, -0.24, 0.15), fang(0.18, -0.24, 0.15)),
      gasp: group(flat(new THREE.CircleGeometry(0.27, 28), hot, 0), flat(new THREE.CircleGeometry(0.2, 24), inside, 0.01)),
    };
    const mouths = Object.values(this.mouths);
    for (const m of mouths) fuse(m);
    for (const b of this.brows) fuse(b);
    fuse(this.root, [...this.eyes, ...this.brows, ...mouths]);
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
    this.flare.opacity = 0.25 + this.reach * 0.75;
    for (const [i, e] of this.eyes.entries()) {
      e.scale.setScalar(1 + this.reach * 0.22);
      this.pupils[i]!.position.x = gazeX * 0.08;
      this.pupils[i]!.position.y = gazeY * 0.06;
      this.pupils[i]!.rotation.z = i ? spin : -spin;
      const s = i ? 1 : -1;
      this.brows[i]!.rotation.z = s * brow * 0.44;
      this.brows[i]!.position.y = 0.34 + Math.max(0, -brow) * 0.16;
    }
  }
}

/** The giant's hand. It punches through the paper of the gate the scout chose, looking for you. */
export class Hand {
  readonly root = new THREE.Group();
  /** Palm, fingers and thumb without the sleeve: the part that must stay clear of the green gate. */
  readonly fist = new THREE.Group();
  private fingers: { base: THREE.Group; tip: THREE.Group }[] = [];

  constructor() {
    const iron = paint(C.iron, C.ironShade), gold = paint(C.coin, 0xa8501c), skin = paint(C.ghost, C.ghostShade), cloth = paint(0x5a4fa8, 0x231a55);
    const palm = part(new THREE.SphereGeometry(0.72, 28, 20), skin, 0, 0, 0, 5);
    palm.scale.set(1.08, 1, 0.62);
    const pad = part(new THREE.SphereGeometry(0.46, 20, 14), paint(0xffffff, 0xb7c2f2), 0, -0.1, 0.22, 0);
    pad.scale.set(1.1, 0.9, 0.55);
    // Two creases, so an open hand reads as a palm and not as a pancake.
    const crease = new THREE.MeshBasicMaterial({ color: 0x4b57ad });
    for (const pts of [[[-0.52, 0.2], [-0.18, 0.02], [0.2, 0.06], [0.5, 0.24]], [[-0.06, 0.34], [-0.2, 0.05], [-0.16, -0.26], [0.02, -0.5]]]) {
      const line = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0.43 + Math.max(0, 0.09 - (x! * x! + (y! + 0.1) ** 2) * 0.32))));
      this.fist.add(new THREE.Mesh(new THREE.TubeGeometry(line, 18, 0.022, 6), crease));
    }
    // Gold cuff, then plates of iron that widen up the arm.
    const cuff = part(new THREE.TorusGeometry(0.66, 0.17, 12, 30), gold, 0, 0, -0.62, 5);
    const sleeve = part(new THREE.CylinderGeometry(0.64, 1.05, 16, 26).rotateX(Math.PI / 2), cloth, 0, 0, -8.7, 5);
    const plates = [-1.3, -2.3, -3.3, -4.3].map((z, i) => part(new THREE.CylinderGeometry(0.84 + i * 0.05, 0.98 + i * 0.05, 0.72, 26).rotateX(-Math.PI / 2), iron, 0, 0, z, 4));
    const bands = [-0.96, -1.96, -2.96].map((z, i) => part(new THREE.TorusGeometry(0.97 + i * 0.05, 0.05, 8, 30), gold, 0, 0, z, 0));
    this.fist.add(palm, pad);
    this.root.add(this.fist, cuff, sleeve, ...plates, ...bands);
    // Four fingers over the top and a thumb underneath, all pointing outwards and then in.
    for (const [a, len, thumb] of [[2.55, 0.62, false], [1.95, 0.8, false], [1.3, 0.84, false], [0.68, 0.68, false], [-0.75, 0.6, true]] as const) {
      const spoke = new THREE.Group();
      spoke.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.08);
      spoke.rotation.z = a - Math.PI / 2;
      const base = new THREE.Group(), tip = new THREE.Group();
      const r = thumb ? 0.24 : 0.215;
      base.add(part(new THREE.CapsuleGeometry(r, len, 6, 16), skin, 0, len / 2, 0, 4.5), tip);
      tip.position.y = len + 0.04;
      tip.add(part(new THREE.CapsuleGeometry(r * 0.92, len * 0.72, 6, 16), skin, 0, len * 0.4, 0, 4.5));
      spoke.add(base);
      this.fist.add(spoke);
      this.fingers.push({ base, tip });
    }
    for (const { base, tip } of this.fingers) { fuse(tip); fuse(base, [tip]); }
    fuse(this.fist, this.fist.children.filter((o) => o instanceof THREE.Group));
    fuse(this.root, [this.fist]);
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
  private head = new ScoutHead(9);
  private hands: THREE.Group[] = [];
  private shoulders = new THREE.Group();
  private mood: 'watch' | 'laugh' | 'shock' = 'watch';
  private moodFor = 0;
  private next: Look = 'eye';
  private gaze = 0;
  private spin = 0;

  constructor() {
    const iron = paint(C.iron, C.ironShade), gold = paint(C.coin, 0xa8501c), skin = paint(C.ghost, C.ghostShade), cloth = paint(0x4a4192, 0x1a1342), plate = paint(0x2f2c58, 0x0f0c24);
    const L = 7;
    const trunk = part(new THREE.SphereGeometry(1, 36, 24), plate, 0, -2.45, -0.35, L);
    trunk.scale.set(2.1, 1.5, 1.05);
    this.shoulders.add(trunk);
    // Chest: rows of laced plates.
    for (let i = 0; i < 4; i++) {
      const row = part(new THREE.CylinderGeometry(1.24 + i * 0.13, 1.32 + i * 0.13, 0.3, 40, 1, false, -1.3, 2.6), iron, 0, -1.5 - i * 0.32, -0.25, 3);
      const lace = part(new THREE.TorusGeometry(1.33 + i * 0.13, 0.035, 6, 44, Math.PI).rotateX(Math.PI / 2), gold, 0, -1.65 - i * 0.32, -0.25, 0);
      lace.rotation.y = Math.PI;
      this.shoulders.add(row, lace);
    }
    // Big square shoulder guards, stepped like roof tiles.
    for (const s of [-1, 1]) {
      const guard = new THREE.Group();
      guard.position.set(s * 2.02, -1.2, 0.1);
      guard.rotation.set(0.06, s * 0.42, s * -0.24);
      for (let i = 0; i < 5; i++) {
        guard.add(part(new THREE.BoxGeometry(1.34 + i * 0.05, 0.34, 0.16), i % 2 ? plate : iron, 0, -i * 0.3, i * 0.055, 4));
        guard.add(part(new THREE.BoxGeometry(1.36 + i * 0.05, 0.055, 0.18), gold, 0, -0.14 - i * 0.3, i * 0.055 + 0.02, 0));
      }
      this.shoulders.add(guard);
    }
    this.root.add(this.shoulders, this.head.root);

    // Two huge hands holding on to the end of the walkway.
    for (const s of [-1, 1]) {
      const hand = new THREE.Group();
      const palm = part(new THREE.SphereGeometry(0.42, 24, 18), skin, 0, 0, 0, L);
      palm.scale.set(1.15, 0.72, 0.9);
      const back = part(new THREE.SphereGeometry(0.44, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), iron, 0, 0.02, -0.08, 5);
      back.scale.set(1.2, 0.86, 0.95);
      const cuff = part(new THREE.CylinderGeometry(0.44, 0.62, 0.62, 24), cloth, s * 0.12, 0.1, -0.55, L);
      cuff.rotation.x = 1.1;
      hand.add(cuff, palm, back);
      for (let f = 0; f < 4; f++) {
        const finger = part(new THREE.CapsuleGeometry(0.135, 0.42, 6, 14), skin, (f - 1.5) * 0.26, -0.1 - Math.abs(f - 1.5) * 0.02, 0.42, 6);
        finger.rotation.x = 0.7;
        hand.add(finger);
      }
      hand.position.set(s * 1.72, -0.94, 1.1);
      fuse(hand);
      this.hands.push(hand);
      this.root.add(hand);
    }
    fuse(this.shoulders);
    // It stands outside the light that throws shadows.
    this.root.traverse((o) => { o.castShadow = false; });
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
    this.head.pose(this.gaze, -0.55, this.spin, this.mood === 'shock' ? -1.2 : 0.25 + this.sure * 0.85);
  }
}
