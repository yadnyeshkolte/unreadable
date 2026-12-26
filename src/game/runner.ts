import * as THREE from 'three';
import { canvasTexture, css, fuse, mixPaint, paint, part } from './ink.ts';
import { C } from './palette.ts';

const TAIL = 16;

/** Two joints: shoulder and elbow, or hip and knee. */
interface Limb { top: THREE.Group; mid: THREE.Group }

function limb(x: number, y: number, r: number, upper: number, lower: number, a: THREE.Material, b: THREE.Material, end: THREE.Object3D): Limb {
  const top = new THREE.Group();
  top.position.set(x, y, 0);
  const mid = new THREE.Group();
  mid.position.y = -upper;
  top.add(part(new THREE.CapsuleGeometry(r, upper, 6, 14), a, 0, -upper / 2, 0), mid);
  mid.add(part(new THREE.CapsuleGeometry(r * 0.86, lower, 6, 14), b, 0, -lower / 2, 0));
  end.position.y -= lower;
  mid.add(end);
  fuse(mid);
  fuse(top, [mid]);
  return { top, mid };
}

export class Runner {
  readonly root = new THREE.Group();
  /** The headband flies free of the body, so it lives beside it in the scene. */
  readonly tails = new THREE.Group();
  private body = new THREE.Group();
  private middlePart = new THREE.Group();
  private head = new THREE.Group();
  private legs: Limb[];
  private arms: Limb[];
  private readonly shirt: THREE.CanvasTexture;
  private shown = '';
  private streak = 0;
  private length = 1;
  private ribbons: { geometry: THREE.BufferGeometry; side: number; grow: number }[] = [];
  private trail: number[] = Array(TAIL).fill(0);
  private anchor = new THREE.Vector3();

  constructor() {
    const cloth = paint(0x3f4a9c, 0x1a1748), wrap = paint(0xf4ecff, 0x9a93d6), pink = paint(C.marker, C.markerShade), gold = paint(C.coin, C.coinShade), dark = paint(0x2a2a63, C.ink);
    const torso = part(new THREE.CapsuleGeometry(0.44, 0.52, 8, 24), cloth, 0, 1.62, 0);
    torso.scale.set(1.12, 1, 0.86);
    // Belt, then the skirt of a short jacket.
    const belt = part(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 24), wrap, 0, 1.3, 0);
    belt.scale.z = 0.88;
    const shorts = part(new THREE.CylinderGeometry(0.48, 0.64, 0.42, 24), dark, 0, 1.04, 0);
    shorts.scale.z = 0.88;
    const neck = part(new THREE.CylinderGeometry(0.2, 0.26, 0.3, 14), cloth, 0, 2.2, 0, 0);

    // The hood: a smooth cowl pulled to a soft point at the back.
    this.head.position.y = 2.72;
    const cowl = part(new THREE.SphereGeometry(0.55, 30, 22), cloth, 0, 0, 0);
    cowl.scale.set(1, 1.04, 1.02);
    const point = part(new THREE.ConeGeometry(0.3, 0.6, 18), cloth, 0, 0.4, 0.3);
    point.rotation.x = 0.85;
    const drape = part(new THREE.CylinderGeometry(0.4, 0.62, 0.34, 26), cloth, 0, -0.5, 0.02);
    this.head.add(cowl, point, drape);
    // A short sword worn flat across the small of the back.
    const sword = new THREE.Group();
    sword.add(
      part(new THREE.CapsuleGeometry(0.075, 1.15, 6, 12), dark, 0, -0.18, 0, 3),
      part(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 18), gold, 0, 0.5, 0, 2.4),
      part(new THREE.CapsuleGeometry(0.07, 0.4, 6, 12), wrap, 0, 0.78, 0, 3),
      part(new THREE.SphereGeometry(0.09, 10, 8), gold, 0, -0.84, 0, 2),
    );
    sword.position.set(0.04, 1.28, 0.5);
    sword.rotation.z = -1.2;
    const band = part(new THREE.TorusGeometry(0.56, 0.08, 10, 36).rotateX(Math.PI / 2), pink, 0, 0.08, 0.02);
    band.rotation.x = -0.12;
    const knot = part(new THREE.SphereGeometry(0.13, 14, 10), pink, 0, 0.04, 0.58);
    this.head.add(band, knot);

    const shoe = () => {
      const g = new THREE.Group();
      const upper = part(new THREE.SphereGeometry(0.25, 18, 14), dark, 0, -0.08, -0.12);
      upper.scale.set(0.82, 0.68, 1.35);
      g.add(upper);
      return g;
    };
    const fist = () => { const g = new THREE.Group(); g.add(part(new THREE.SphereGeometry(0.18, 16, 12), dark, 0, -0.04, 0)); return g; };
    // Pale wraps on shins and forearms flash as they swing, so the run reads from far away.
    this.legs = [-1, 1].map((s) => limb(s * 0.24, 1.0, 0.19, 0.4, 0.36, cloth, wrap, shoe()));
    this.arms = [-1, 1].map((s) => limb(s * 0.58, 1.98, 0.16, 0.38, 0.34, cloth, wrap, fist()));

    this.shirt = canvasTexture(256, 256, () => {});
    const back = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.47, 0.78, 20, 1, true, -0.85, 1.7),
      new THREE.MeshBasicMaterial({ map: this.shirt, transparent: true }),
    );
    back.scale.set(1.09, 1, 0.9);
    back.position.set(0, 1.68, 0.015);

    this.body.add(torso, shorts, neck, belt, sword, back, this.head, ...this.legs.map((l) => l.top), ...this.arms.map((l) => l.top));
    fuse(this.head);
    fuse(this.body, [this.head, ...this.legs.map((l) => l.top), ...this.arms.map((l) => l.top)]);
    // Turn about the middle of the body when flipping, not about the feet.
    this.body.position.y = -1.5;
    this.middlePart.position.y = 1.5;
    this.middlePart.add(this.body);
    this.root.add(this.middlePart);

    const silk = mixPaint(C.marker, C.markerShade, THREE.DoubleSide).material;
    const edge = new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.DoubleSide });
    for (const side of [-1, 1]) for (const line of [false, true]) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 6), 3));
      const index: number[] = [];
      for (let i = 0; i < TAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, line ? edge : silk);
      mesh.frustumCulled = false;
      mesh.castShadow = !line;
      this.ribbons.push({ geometry, side, grow: line ? 0.05 : 0 });
      this.tails.add(mesh);
    }
    this.wear(0);
  }

  /** The shirt number is the current streak, and the headband grows with it. */
  wear(streak: number): void {
    this.streak = streak;
    const text = String(streak);
    if (text === this.shown) return;
    this.shown = text;
    const g = (this.shirt.image as HTMLCanvasElement).getContext('2d')!;
    g.clearRect(0, 0, 256, 256);
    g.font = `900 ${text.length > 1 ? 150 : 196}px "Anybody Variable", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 26;
    g.strokeStyle = css(C.ink);
    g.strokeText(text, 128, 136);
    g.fillStyle = css(streak >= 6 ? C.coin : C.paper);
    g.fillText(text, 128, 136);
    this.shirt.needsUpdate = true;
  }

  /** Height of the middle of the body above the walkway, before the runner is scaled. */
  get middle(): number {
    return this.middlePart.position.y;
  }

  /**
   * `flip` is 0 to 1 through a somersault, `leap` 0 to 1 through a dive, `roll` one sideways turn per unit, `lift` extra height.
   * `kick` is time spent in the giant's fist, where the legs run on nothing.
   */
  pose(distance: number, flip: number, leap: number, lean: number, roll = 0, lift = 0, kick = 0): void {
    const phase = distance * 0.92 + kick * 38;
    const air = Math.max(flip > 0 ? 1 : 0, kick > 0 ? 0 : leap);
    for (const [i, l] of this.legs.entries()) {
      const a = phase + i * Math.PI;
      const hip = Math.sin(a) * 1.05 + 0.18, knee = -Math.max(0, Math.cos(a + 0.5)) * 1.75 - 0.15;
      const tuck = flip > 0 ? 1.9 : i ? 0.9 : -0.75, bend = flip > 0 ? -2.1 : i ? -1.5 : -0.35;
      l.top.rotation.x = hip + (tuck - hip) * air;
      l.mid.rotation.x = knee + (bend - knee) * air;
    }
    for (const [i, l] of this.arms.entries()) {
      const s = i ? 1 : -1;
      const swing = -Math.sin(phase + i * Math.PI) * 1.05;
      const up = flip > 0 ? 2.5 : 2.75;
      l.top.rotation.set(swing + (up - swing) * air, 0, s * (0.2 + air * 0.42));
      l.mid.rotation.x = 1.55 * (1 - air) + 0.25 * air;
    }
    const bob = Math.abs(Math.cos(phase));
    this.middlePart.rotation.set(-0.2 - leap * 0.5 + flip * Math.PI * 2, -lean * 0.2, -lean * 0.42 - roll * Math.PI * 2);
    this.middlePart.position.y = 1.5 + bob * 0.18 * (1 - air) + Math.sin(Math.min(1, flip) * Math.PI) * 3.9 + leap * 0.9 + lift;
    const squash = 1 + (bob - 0.5) * 0.09 * (1 - air) + leap * 0.12;
    this.body.scale.set(2 - squash, squash, 2 - squash);
    this.head.rotation.set(0.12, lean * 0.3, Math.sin(phase) * 0.05);
  }

  /** The cloth remembers where the runner was a moment ago. `short` tucks it in, so it cannot hide the green gate. */
  fly(dt: number, clock: number, still: boolean, short = false): void {
    const want = short ? 0.6 : 0.75 + Math.min(12, this.streak) * 0.24;
    this.length += (want - this.length) * Math.min(1, dt * (want < this.length ? 14 : 4));
    this.head.updateWorldMatrix(true, false);
    this.anchor.set(0, 0.04, 0.6).applyMatrix4(this.head.matrixWorld);
    this.trail.unshift(this.anchor.x);
    this.trail.length = TAIL;
    // It lags behind a sidestep, but never far enough to cover a gate.
    for (let i = 1; i < TAIL; i++) this.trail[i] = Math.max(this.trail[i - 1]! - 0.1, Math.min(this.trail[i - 1]! + 0.1, this.trail[i]!));
    const wind = still ? 0.25 : 1;
    for (const r of this.ribbons) {
      const at = r.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < TAIL; i++) {
        const k = i / (TAIL - 1);
        const wave = Math.sin(clock * 15 - i * 0.75 + r.side) * 0.24 * k * wind;
        const x = this.trail[i]! + r.side * (0.1 + k * this.length * 0.62) + wave * 0.6;
        const y = this.anchor.y + k * this.length * 0.42 + Math.sin(clock * 12 - i * 0.6 + r.side * 2) * 0.2 * k * wind;
        const z = this.anchor.z + k * this.length * 0.5;
        const half = (0.13 + 0.07 * Math.sin(k * 3)) * (i === TAIL - 1 ? 0.45 : 1) + r.grow;
        at.setXYZ(i * 2, x, y + half, z - r.grow * 0.6);
        at.setXYZ(i * 2 + 1, x + 0.05, y - half, z - r.grow * 0.6);
      }
      at.needsUpdate = true;
      if (!r.grow) r.geometry.computeVertexNormals();
    }
  }
}
