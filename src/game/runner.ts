import * as THREE from 'three';
import { dressUp, paintOf } from './cast.ts';
import { canvasTexture, css } from './ink.ts';
import { C } from './palette.ts';

const TAIL = 20;
/** Points across the headband's tails, so they can curl. */
const WIDE = 5;

/** Heights of the joints. `models/ninja.py` has the same numbers. */
const HIP = 1.42, KNEE = 0.68, SHOULDER = 2.36, ELBOW = 0.5, HEAD = 2.98;

/** Two joints: shoulder and elbow, or hip and knee. */
interface Limb { top: THREE.Group; mid: THREE.Group }

function limb(x: number, y: number, upper: number): Limb {
  const top = new THREE.Group(), mid = new THREE.Group();
  top.position.set(x, y, 0);
  mid.position.y = -upper;
  top.add(mid);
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
  private ribbons: { geometry: THREE.BufferGeometry; side: number }[] = [];
  private trail: number[] = Array(TAIL).fill(0);
  private anchor = new THREE.Vector3();

  constructor() {
    this.head.position.y = HEAD;
    this.legs = [-1, 1].map((s) => limb(s * 0.17, HIP, KNEE));
    this.arms = [-1, 1].map((s) => limb(s * 0.46, SHOULDER, ELBOW));
    this.body.add(this.head, ...this.legs.map((l) => l.top), ...this.arms.map((l) => l.top));
    dressUp('ninja', {
      body: this.body, head: this.head, thigh0: this.legs[0]!.top, thigh1: this.legs[1]!.top, shin0: this.legs[0]!.mid, shin1: this.legs[1]!.mid,
      upper0: this.arms[0]!.top, upper1: this.arms[1]!.top, fore0: this.arms[0]!.mid, fore1: this.arms[1]!.mid,
    }, 1, { air: 0 }, true);

    // The number is sewn on, so it bends with the back.
    this.shirt = canvasTexture(256, 256, () => {});
    const cloth = new THREE.PlaneGeometry(0.62, 0.62, 14, 10), at = cloth.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i);
      at.setZ(i, 0.292 * Math.sqrt(Math.max(0.05, 1 - (x / 0.46) ** 2)) - 0.16 * Math.max(0, -y) - 0.3 * Math.max(0, y - 0.12) ** 1.5);
    }
    const back = new THREE.Mesh(cloth, new THREE.MeshBasicMaterial({ map: this.shirt, transparent: true }));
    back.position.set(0, 2.03, 0.012);
    this.body.add(back);
    // Turn about the middle of the body when flipping, not about the feet.
    this.body.position.y = -1.5;
    this.middlePart.position.y = 1.5;
    this.middlePart.add(this.body);
    this.root.add(this.middlePart);

    const silk = paintOf('silk', 1, { air: 0, through: 1.6, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const geometry = new THREE.BufferGeometry(), count = TAIL * WIDE, uv = new Float32Array(count * 2), color = new Float32Array(count * 3);
      const index: number[] = [];
      for (let i = 0; i < TAIL; i++) for (let k = 0; k < WIDE; k++) {
        const n = i * WIDE + k;
        uv[n * 2] = k * 0.1; uv[n * 2 + 1] = i * 0.14; color[n * 3] = 1;
        if (i < TAIL - 1 && k < WIDE - 1) index.push(n, n + 1, n + WIDE, n + 1, n + WIDE + 1, n + WIDE);
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
      geometry.setIndex(index);
      const mesh = new THREE.Mesh(geometry, silk);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.ribbons.push({ geometry, side });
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
    this.anchor.set(0, 0.1, 0.46).applyMatrix4(this.head.matrixWorld);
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
        // It widens, thins out to a point, and curls across its width like a real strip of cloth.
        const half = (0.075 + 0.1 * Math.sin(Math.min(1, k * 1.5) * Math.PI * 0.5)) * (k > 0.86 ? 1 - (k - 0.86) * 5.5 : 1), curl = Math.sin(clock * 10 - i * 0.55 + r.side) * 0.9 * wind;
        for (let j = 0; j < WIDE; j++) {
          const c = (j / (WIDE - 1)) * 2 - 1;
          at.setXYZ(i * WIDE + j, x - c * half * 0.25 * r.side, y - c * half * Math.cos(curl * 0.5), z + c * half * Math.sin(curl * 0.5) + (1 - c * c) * 0.05 * Math.sin(clock * 8 - i * 0.7));
        }
      }
      at.needsUpdate = true;
      r.geometry.computeVertexNormals();
    }
  }
}
