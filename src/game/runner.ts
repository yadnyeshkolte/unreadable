import * as THREE from 'three';
import type { Outfit } from './wardrobe.ts';
import { BLANK, dressUp, Joints, paintOf, piecesOf } from './cast.ts';
import { fightOf, hipHeight, legAt, paceOf, plant, STANDING_HIP } from './gait.ts';
import { canvasTexture, css } from './ink.ts';
import { C } from './palette.ts';
import { Ribbon } from './ribbon.ts';

/** Bones, in the order `models/ninja.py` lists them. Each joint is a helper followed by the joint itself. */
const PELVIS = 0, SPINE = 1, NECK = 3, HEAD = 4;
const HIP = [5, 11], KNEE = [7, 13], ANKLE = [9, 15], SHOULDER = [17, 23], ELBOW = [19, 25], WRIST = [21, 27], GEAR = 29;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/** Height the body turns about in a somersault. */
const PIVOT = 1.5;

/** What the runner is doing right now. */
export interface Motion {
  /** Seconds since the last picture. 0 while the picture is held still. */
  dt: number;
  /** How far along the walkway. */
  distance: number;
  /** 0 to 1 through a somersault. */
  flip: number;
  /** 0 to 1 through a dive. */
  leap: number;
  /** -1 to 1: how hard the runner is moving sideways. */
  lean: number;
  /** One sideways turn per unit. */
  roll: number;
  /** Extra height. */
  lift: number;
  /** Seconds in the giant's fist, or null. */
  caught: number | null;
  /** Road left to cover while braking, otherwise null. */
  remaining: number | null;
  calm: boolean;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const soft = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

/** The dark patch where a body keeps the light off the ground: one spot under each foot that comes near it, and a wide one under the rest. */
function contact(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 4.6).rotateX(-Math.PI / 2).translate(0, 0.035, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uFeet: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uBody: { value: 1 } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uFeet[2]; uniform float uBody; varying vec2 vAt;
      float spot(vec3 f) { vec2 d = (vAt - f.xz) * vec2(3.4, 1.9); float near = 1.0 / (1.0 + max(f.y, 0.0) * 5.0); return exp(-dot(d, d) * (0.35 + near * 0.95)) * near * near * 0.62; }
      void main() {
        vec2 d = vAt * vec2(1.35, 0.9);
        float open = (1.0 - spot(uFeet[0])) * (1.0 - spot(uFeet[1])) * (1.0 - exp(-dot(d, d) * 1.6) * 0.34 * uBody), edge = 1.0 - smoothstep(0.7, 1.0, max(abs(vAt.x) / 1.6, abs(vAt.y) / 2.3));
        gl_FragColor = vec4(0.035, 0.025, 0.06, (1.0 - open) * edge);
      }`,
  }));
  // After the walkway, before anything that stands on it.
  mesh.renderOrder = 3.5;
  return mesh;
}

export class Runner {
  readonly root = new THREE.Group();
  /** Loose cloth flies free of the body, so it lives beside it in the scene. */
  readonly tails = new THREE.Group();
  private body = new THREE.Group();
  private middlePart = new THREE.Group();
  private readonly joints: Joints;
  private readonly swing: number;
  private readonly ground = contact();
  private readonly shirt: THREE.CanvasTexture;
  private shown = '';
  private streak = 0;
  private length = 1;
  private readonly band: Ribbon[];
  private readonly sash: Ribbon[];
  private sewn = new THREE.Vector3();
  /** Strides run so far. Only the part after the point matters to the legs. */
  private at = 0;
  private was = NaN;
  /** World units per second, evened out. */
  private speed = 0;
  private resting = 0;
  /** Wind on the cloth dies away in the fist and at a stand. */
  private wind = 1;

  constructor(outfit: Outfit) {
    const { figure } = outfit;
    this.swing = outfit.swing;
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
    this.root.add(this.middlePart, this.ground);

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

  pose({ dt, distance, flip, leap, lean, roll, lift, caught, remaining, calm }: Motion): void {
    const held = caught !== null, limp = held ? 1 - fightOf(caught) : 0;
    // A new run starts somewhere else. That is not a step.
    const gone = distance - this.was, far = gone >= 0 && gone < 6 ? gone : 0;
    this.was = distance;
    if (dt > 0) this.speed += (Math.min(26, far / dt) - this.speed) * Math.min(1, dt * 9);
    const pace = paceOf(this.speed);
    // Only the end of a run calls for a stand. A lesson can creep almost to a halt.
    const rest = remaining === null ? 0 : soft(1 - (remaining - 0.28) / Math.max(0.8, this.speed * 0.16));
    this.resting = remaining === 0 ? this.resting + dt : 0;
    const tired = Math.exp(-this.resting / 3);
    const breath = calm || !this.resting ? 0 : (0.02 + 0.075 * tired) * Math.sin(this.resting * 2.4 + 10 * (1 - tired));
    lean *= 1 - rest;
    this.wind = (1 - limp) * (1 - rest);
    // Legs that touch nothing run on the spot, slower and slower, and then not at all.
    this.at = (this.at + (held ? dt * 3.4 * (1 - limp) : far / pace.stride)) % 4096;
    const at = this.at, sprint = held ? 0.7 : pace.sprint;
    const tuck = flip > 0 ? soft(flip / 0.16) * soft((1 - flip) / 0.2) : 0, dive = held ? 0 : leap * (1 - tuck);
    const moving = (1 - Math.max(tuck, dive)) * (1 - limp), run = moving * (1 - rest);
    // The faster, the further forward. No two strides are quite the same.
    const tilt = mix(mix(-(0.1 + sprint * 0.13) - dive * 0.6, 0.06, limp), -0.08, rest), alive = Math.sin(at * 2.3) * 0.5 + Math.sin(at * 3.9 + 1) * 0.5;
    const j = this.joints, height = hipHeight(at, pace);

    for (const i of [0, 1] as const) {
      const t = at + i * 0.5, s = i ? 1 : -1, step = legAt(t, pace);
      const leg = remaining !== null && rest > 0 ? plant(step, height, remaining, rest) : step;
      // Hanging, one leg a little in front of the other.
      const hip = mix(mix(mix(leg.thigh - tilt, 2.05, tuck), i ? 0.95 : -0.4, dive), i ? 0.42 : 0.12, limp);
      const knee = mix(mix(mix(leg.knee, 2.2, tuck), i ? 1.6 : 0.3, dive), i ? 0.72 : 0.34, limp);
      j.bend(HIP[i]!, hip);
      j.bend(KNEE[i]!, knee);
      j.bend(ANKLE[i]!, mix(mix(leg.ankle, -0.5, Math.max(tuck, dive)), -0.5, limp));

      // Each arm goes with the other leg: the hand drives from beside the chin to behind the hip, and the elbow opens on the way back.
      const swing = Math.cos((t - 0.3) * Math.PI * 2) * (1 + alive * 0.06), wide = mix(0.62, 0.95, sprint), late = Math.cos((t - 0.36) * Math.PI * 2);
      const out = mix(0.3 + swing * 0.08, 0.46, rest), drive = mix(swing * wide - 0.2, 0.06 - breath, rest);
      const bend = mix(1.2 + late * mix(0.3, 0.42, sprint), -0.24, rest);
      j.bend(SHOULDER[i]!, mix(mix(mix(out, 0.2, tuck), -0.1, dive), 0.24, limp), mix(mix(mix(drive, 1.25, tuck), 2.35, dive), 0.3, limp), X);
      j.bend(ELBOW[i]!, mix(mix(mix(bend, 0.85, tuck), -0.25, dive), 0.12, limp));
      j.bend(WRIST[i]!, mix(mix(-0.16 * late, 0, 1 - run), 0.35, limp), s * 0.1, Y);
    }

    // The hips turn with the leading leg and drop on the side that is in the air. The shoulders turn against them, and the head stays on the gates.
    const twist = Math.cos((at - 0.78) * Math.PI * 2) * run, sink = Math.cos((at - pace.stand / 2) * Math.PI * 2) * run;
    // The back gives a little each time a foot takes the weight.
    const give = Math.cos((at - pace.stand / 2 - 0.05) * Math.PI * 4) * run;
    j.skeleton.bones[PELVIS]!.rotation.set(-0.04 * give, -twist * mix(0.13, 0.2, sprint), -sink * 0.075);
    j.bend(SPINE, (-0.14 + breath) * rest - 0.1 * run - give * 0.05 - tuck * 0.75 + dive * 0.3 - limp * 0.22, twist * mix(0.36, 0.5, sprint), Y);
    j.bend(NECK, (0.4 - breath * 0.75) * rest + 0.26 * run + give * 0.05 - tuck * 0.5 + dive * 0.55 - limp * 0.62, -twist * mix(0.2, 0.27, sprint) + lean * 0.3 + limp * 0.18, Y);

    // What hangs on the back lags behind: it lifts off as the body drops, and slaps back a moment after the foot lands.
    const late = 0.11 + sprint * 0.05, slap = 0.5 - 0.5 * Math.cos((at - pace.stand / 2 - late) * Math.PI * 4), { swing } = this;
    j.bend(GEAR, -swing * (slap * run + tuck * 1.6 + dive * 0.8 + limp * 0.4), Math.cos((at - 0.78 - late) * Math.PI * 2) * swing * 0.55 * run + lean * swing, Z);

    // Hips ride at the height the standing leg asks for.
    const stand = mix(height, STANDING_HIP, rest) - 0.17 * Math.cos(tilt);
    this.middlePart.rotation.set(tilt + flip * Math.PI * 2, -lean * 0.2, -lean * 0.42 - roll * Math.PI * 2);
    this.middlePart.position.x = held ? 0 : -sink * 0.03;
    this.middlePart.position.y = PIVOT + (held ? 0 : (stand - PIVOT) * moving) + Math.sin(Math.min(1, flip) * Math.PI) * 3.9 + leap * 0.9 + lift;

    const spots = this.ground.material.uniforms, up = Math.max(0, this.middlePart.position.y - 1.5);
    this.ground.visible = !held && up < 1.6;
    spots.uBody!.value = Math.max(0, 1 - up / 1.6);
    if (this.ground.visible) for (const i of [0, 1] as const) {
      const foot = j.skeleton.bones[ANKLE[i]! + 1]!, spot = (spots.uFeet!.value as THREE.Vector3[])[i]!;
      foot.updateWorldMatrix(true, false);
      this.root.worldToLocal(foot.localToWorld(spot.set(0, 0, -0.08)));
      spot.y -= 0.2;
    }
  }

  /** Where the feet are in their stride, for whatever they kick up: the left one lands at 0, the right one at 0.5. */
  get steps(): number {
    return this.at;
  }

  /** Moves the loose cloth. `short` tucks it in, so it cannot hide the green gate. */
  fly(dt: number, still: boolean, short = false): void {
    const want = short ? 0.6 : 0.75 + Math.min(12, this.streak) * 0.24;
    this.length += (want - this.length) * Math.min(1, dt * (want < this.length ? 14 : 4));
    const wind = (still ? 0.35 : 1) * (0.12 + 0.88 * this.wind), bones = this.joints.skeleton.bones;
    bones[HEAD]!.updateWorldMatrix(true, false);
    for (const r of this.band) r.fly(dt, bones[HEAD]!.localToWorld(this.sewn.set(r.side * 0.046, 0.352, 0.268)), this.length * (r.side > 0 ? 0.76 : 1), wind);
    for (const r of this.sash) r.fly(dt, bones[PELVIS]!.localToWorld(this.sewn.set(0.2 + r.side * 0.03, 0.17, 0.27)), r.side > 0 ? 0.72 : 0.9, wind * 0.7);
  }
}
