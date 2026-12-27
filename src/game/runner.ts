import * as THREE from 'three';
import type { Outfit } from './wardrobe.ts';
import { BLANK, dressUp, Joints, paintOf, piecesOf } from './cast.ts';
import { canvasTexture, css } from './ink.ts';
import { C } from './palette.ts';
import { Ribbon } from './ribbon.ts';

/** Bones, in the order `models/ninja.py` lists them. Each joint is a helper followed by the joint itself. */
const PELVIS = 0, SPINE = 1, NECK = 3, HEAD = 4;
const HIP = [5, 11], KNEE = [7, 13], ANKLE = [9, 15], SHOULDER = [17, 23], ELBOW = [19, 25], WRIST = [21, 27];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

/** Height the body turns about in a somersault. */
const PIVOT = 1.5;

/**
 * One leg through one full stride of a sprint: part of the stride, then hip, knee and ankle.
 * The foot lands at 0, pushes off at 0.28, folds up behind, and the knee drives forward.
 */
const STRIDE = [
  [0, 0.72, 0.38, 0.02], [0.12, 0.34, 0.52, 0.28], [0.28, -0.42, 0.22, -0.6], [0.42, -0.22, 1.35, -0.55],
  [0.56, 0.62, 2.1, -0.1], [0.72, 1.5, 1.7, 0.12], [0.88, 1.28, 0.7, 0.1],
] as const;
const PUSH = 0.28;

/** A smooth curve through the stride, which joins up with itself. */
function stride(at: number, joint: 1 | 2 | 3): number {
  const t = at - Math.floor(at), n = STRIDE.length;
  let i = n - 1;
  while (STRIDE[i]![0] > t) i--;
  const key = (k: number) => { const r = STRIDE[((k % n) + n) % n]!; return [r[0] + Math.floor(k / n), r[joint]] as const; };
  const [t0, a] = key(i - 1), [t1, b] = key(i), [t2, c] = key(i + 1), [t3, d] = key(i + 2);
  const k = (t - t1) / (t2 - t1), wide = t2 - t1, m1 = ((c - a) / (t2 - t0)) * wide, m2 = ((d - b) / (t3 - t1)) * wide;
  return (2 * k ** 3 - 3 * k ** 2 + 1) * b + (k ** 3 - 2 * k ** 2 + k) * m1 + (3 * k ** 2 - 2 * k ** 3) * c + (k ** 3 - k ** 2) * m2;
}

/** How far under the hip joint the lowest part of a foot is, for a body that leans. */
function reach(lean: number, hip: number, knee: number, ankle: number): number {
  const down = (y: number, z: number, a: number) => y * Math.cos(a) - z * Math.sin(a);
  const thigh = lean + hip, shin = thigh - knee, foot = shin + ankle;
  return -(down(-0.74, -0.06, thigh) + down(-0.74, 0.12, shin) + Math.min(down(-0.19, 0.12, foot), down(-0.19, -0.3, foot)));
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const soft = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

export class Runner {
  readonly root = new THREE.Group();
  /** Loose cloth flies free of the body, so it lives beside it in the scene. */
  readonly tails = new THREE.Group();
  private body = new THREE.Group();
  private middlePart = new THREE.Group();
  private readonly joints: Joints;
  private readonly shirt: THREE.CanvasTexture;
  private shown = '';
  private streak = 0;
  private length = 1;
  private readonly band: Ribbon[];
  private readonly sash: Ribbon[];
  private sewn = new THREE.Vector3();

  constructor(outfit: Outfit) {
    const { figure } = outfit;
    this.joints = new Joints(figure, this.body);
    dressUp(figure, { skin: this.body }, 1, { air: 0 }, true, this.joints);

    // The number is a panel of its own on the back of the jacket, so it folds with the cloth.
    this.shirt = canvasTexture(256, 256, () => {});
    const ink = new THREE.MeshLambertMaterial({ map: this.shirt, emissive: 0xffffff, emissiveMap: this.shirt, emissiveIntensity: 0.5, transparent: true });
    for (const { geometry } of piecesOf(figure).filter((p) => p.material === BLANK)) {
      const at = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) - min.x) / (max.x - min.x), (at.getY(i) - min.y) / (max.y - min.y));
      const back = new THREE.SkinnedMesh(geometry, ink);
      back.frustumCulled = false;
      back.bind(this.joints.skeleton, new THREE.Matrix4());
      this.body.add(back);
    }
    this.body.position.y = -PIVOT;
    this.middlePart.position.y = PIVOT;
    this.middlePart.add(this.body);
    this.root.add(this.middlePart);

    const silk = paintOf(outfit.ribbon, 1, { air: 0, through: 1.6, side: THREE.DoubleSide });
    this.band = [-1, 1].map((s) => new Ribbon(silk, s, 0.13, 0.66));
    this.sash = [-1, 1].map((s) => new Ribbon(silk, s, 0.085, 0.4, 11, 3));
    this.tails.add(...[...this.band, ...this.sash].map((r) => r.mesh));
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
    const at = (distance * 0.92 + kick * 24) / (Math.PI * 2), held = kick > 0;
    const tuck = flip > 0 ? soft(flip / 0.16) * soft((1 - flip) / 0.2) : 0, dive = held ? 0 : leap * (1 - tuck), run = 1 - Math.max(tuck, dive);
    const tilt = -0.24 - dive * 0.46;
    const j = this.joints;

    let low = 0;
    for (const i of [0, 1] as const) {
      const t = at + i * 0.5, s = i ? 1 : -1;
      const hip = mix(mix(stride(t, 1), 2.05, tuck), i ? 0.95 : -0.4, dive), knee = mix(mix(stride(t, 2), 2.2, tuck), i ? 1.6 : 0.3, dive), ankle = mix(stride(t, 3), -0.5, Math.max(tuck, dive));
      j.bend(HIP[i]!, hip);
      j.bend(KNEE[i]!, knee);
      j.bend(ANKLE[i]!, ankle);
      low = Math.max(low, reach(tilt, hip, knee, ankle));

      // Each arm goes with the other leg. The elbow opens behind and shuts in front.
      const swing = Math.cos((t + 0.5 - 0.77) * Math.PI * 2);
      j.bend(SHOULDER[i]!, mix(mix(0.42, 0.2, tuck), -0.1, dive), mix(mix(swing * 0.88 - 0.22, 1.25, tuck), 2.35, dive), X);
      j.bend(ELBOW[i]!, mix(mix(1.02 + swing * 0.38, 0.85, tuck), -0.25, dive));
      j.bend(WRIST[i]!, mix(-0.12 * swing, 0, 1 - run), s * 0.1, Y);
    }

    // The hips turn with the leading leg, the shoulders turn against them, and the head stays on the gates.
    const twist = Math.cos((at - 0.75) * Math.PI * 2) * run, sink = Math.sin((at - 0.02) * Math.PI * 2) * run;
    j.skeleton.bones[PELVIS]!.rotation.set(0, -twist * 0.2, sink * 0.07);
    j.bend(SPINE, -0.1 * run - tuck * 0.75 + dive * 0.3, twist * 0.5, Y);
    j.bend(NECK, 0.3 * run - tuck * 0.5 + dive * 0.55, -twist * 0.27 + lean * 0.3, Y);

    // One foot stands on the walkway while it pushes. Between pushes the runner is in the air.
    const step = (at * 2 - Math.floor(at * 2)) / 2;
    const hop = step > PUSH ? Math.sin(((step - PUSH) / (0.5 - PUSH)) * Math.PI) * 0.2 : 0;
    const stand = low - 0.17 * Math.cos(tilt) + hop;
    this.middlePart.rotation.set(tilt + flip * Math.PI * 2, -lean * 0.2, -lean * 0.42 - roll * Math.PI * 2);
    this.middlePart.position.y = PIVOT + (held ? 0 : (stand - PIVOT) * run) + Math.sin(Math.min(1, flip) * Math.PI) * 3.9 + leap * 0.9 + lift;
  }

  /** Moves the loose cloth. `short` tucks it in, so it cannot hide the green gate. */
  fly(dt: number, still: boolean, short = false): void {
    const want = short ? 0.6 : 0.75 + Math.min(12, this.streak) * 0.24;
    this.length += (want - this.length) * Math.min(1, dt * (want < this.length ? 14 : 4));
    const wind = still ? 0.35 : 1, bones = this.joints.skeleton.bones;
    bones[HEAD]!.updateWorldMatrix(true, false);
    for (const r of this.band) r.fly(dt, bones[HEAD]!.localToWorld(this.sewn.set(r.side * 0.05, 0.38, 0.29)), this.length * (r.side > 0 ? 0.76 : 1), wind);
    for (const r of this.sash) r.fly(dt, bones[PELVIS]!.localToWorld(this.sewn.set(0.2 + r.side * 0.03, 0.17, 0.27)), r.side > 0 ? 0.72 : 0.9, wind * 0.7);
  }
}
