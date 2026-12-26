import * as THREE from 'three';
import { canvasTexture, css, mixPaint, paint, part } from './ink.ts';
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
  private shirt: THREE.CanvasTexture;
  private shown = '';
  private streak = 0;
  private length = 1;
  private ribbons: { geometry: THREE.BufferGeometry; side: number; grow: number }[] = [];
  private trail: number[] = Array(TAIL).fill(0);
  private anchor = new THREE.Vector3();

  constructor() {
    const white = paint(C.paper, 0xa99bff), blue = paint(C.cobalt, C.cobaltShade), skin = paint(0xb96a3c, 0x7a2f45);
    const hair = paint(0x3a1fa0, C.ink), pink = paint(C.marker, 0xa80f5e), gold = paint(C.coin, C.coinShade);
    const torso = part(new THREE.CapsuleGeometry(0.44, 0.52, 8, 24), white, 0, 1.62, 0);
    torso.scale.set(1.08, 1, 0.86);
    const shorts = part(new THREE.CylinderGeometry(0.46, 0.56, 0.5, 24), blue, 0, 1.12, 0);
    shorts.scale.z = 0.88;
    const neck = part(new THREE.CylinderGeometry(0.16, 0.18, 0.3, 14), skin, 0, 2.2, 0, 0);

    this.head.position.y = 2.72;
    this.head.add(part(new THREE.SphereGeometry(0.5, 28, 20), skin, 0, 0, 0));
    for (const s of [-1, 1]) this.head.add(part(new THREE.SphereGeometry(0.13, 12, 10), skin, s * 0.5, -0.06, 0));
    const scalp = part(new THREE.SphereGeometry(0.545, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.6), hair, 0, 0.03, 0.05);
    scalp.rotation.x = 0.5;
    this.head.add(scalp);
    // A crown of spikes, swept back by the wind.
    const spike = new THREE.ConeGeometry(0.2, 0.62, 10);
    for (const [x, y, z, rx, rz, s] of [[0, 0.62, 0.02, 0.35, 0, 1.15], [-0.25, 0.54, 0.05, 0.4, 0.5, 1], [0.25, 0.54, 0.05, 0.4, -0.5, 1], [0, 0.44, 0.4, 1.05, 0, 1.1], [-0.3, 0.34, 0.36, 1.05, 0.55, 0.95], [0.3, 0.34, 0.36, 1.05, -0.55, 0.95], [0, 0.62, -0.28, -0.25, 0, 0.9]] as const) {
      const c = part(spike, hair, x, y, z);
      c.rotation.set(rx, 0, rz);
      c.scale.setScalar(s);
      this.head.add(c);
    }
    const band = part(new THREE.TorusGeometry(0.535, 0.075, 10, 36).rotateX(Math.PI / 2), pink, 0, 0.08, 0.02);
    band.rotation.x = -0.12;
    const knot = part(new THREE.SphereGeometry(0.13, 14, 10), pink, 0, 0.04, 0.58);
    this.head.add(band, knot);

    const shoe = () => {
      const g = new THREE.Group();
      const upper = part(new THREE.SphereGeometry(0.27, 18, 14), pink, 0, -0.06, -0.12);
      upper.scale.set(0.82, 0.72, 1.4);
      const sole = part(new THREE.CapsuleGeometry(0.2, 0.4, 5, 14).rotateX(Math.PI / 2).scale(1, 0.45, 1), white, 0, -0.2, -0.12, 2.6);
      g.add(upper, sole);
      return g;
    };
    const fist = () => { const g = new THREE.Group(); g.add(part(new THREE.SphereGeometry(0.19, 16, 12), gold, 0, -0.04, 0)); return g; };
    this.legs = [-1, 1].map((s) => limb(s * 0.24, 1.0, 0.17, 0.4, 0.36, skin, white, shoe()));
    this.arms = [-1, 1].map((s) => limb(s * 0.56, 1.98, 0.14, 0.38, 0.34, white, skin, fist()));

    this.shirt = canvasTexture(256, 256, () => {});
    const back = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.47, 0.78, 20, 1, true, -0.85, 1.7),
      new THREE.MeshBasicMaterial({ map: this.shirt, transparent: true }),
    );
    back.scale.set(1.09, 1, 0.9);
    back.position.set(0, 1.68, 0.015);

    this.body.add(torso, shorts, neck, back, this.head, ...this.legs.map((l) => l.top), ...this.arms.map((l) => l.top));
    // Turn about the middle of the body when flipping, not about the feet.
    this.body.position.y = -1.5;
    this.middlePart.position.y = 1.5;
    this.middlePart.add(this.body);
    this.root.add(this.middlePart);

    const cloth = mixPaint(C.marker, 0xa80f5e, THREE.DoubleSide).material;
    const edge = new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.DoubleSide });
    for (const side of [-1, 1]) for (const line of [false, true]) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 6), 3));
      const index: number[] = [];
      for (let i = 0; i < TAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, line ? edge : cloth);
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
    g.fillStyle = css(streak >= 6 ? C.coin : streak >= 3 ? C.marker : C.cobalt);
    g.fillText(text, 128, 136);
    this.shirt.needsUpdate = true;
  }

  /** Height of the middle of the body above the court, before the runner is scaled. */
  get middle(): number {
    return this.middlePart.position.y;
  }

  /** `flip` is 0 to 1 through a somersault, `leap` 0 to 1 through a dive, `roll` one sideways turn per unit, `lift` extra height. */
  pose(distance: number, flip: number, leap: number, lean: number, roll = 0, lift = 0): void {
    const phase = distance * 0.92;
    const air = Math.max(flip > 0 ? 1 : 0, leap);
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
