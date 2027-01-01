import * as THREE from 'three';
import { AIR, air, floor, setHour, type Hour } from './air.ts';
import { NOISE, press } from './ink.ts';
import { bank } from './mist.ts';
import { resetCrowd, type CrowdState } from './timing.ts';

const MOTES = 150;
/**
 * Where the light that casts shadows comes from. It follows the sun around, but stands higher:
 * a sun this low would put the whole walkway in the shadow of the next wall.
 */
export const LIGHT = new THREE.Vector3(-0.46, 0.56, -0.66).normalize();

/** What one world tells the shared part of it. */
export interface Look {
  /** Three hours: the start of a run, its middle and its last twenty seconds. */
  hours: readonly [Hour, Hour, Hour];
  /** The colour of the walkway from a few steps away. Sunlight bounces off it onto everything beside it. */
  floor: number;
  /** More GLSL for the sky, after the clouds. `c` is the light so far, `d` the direction, `s` how close it is to the sun. */
  sky?: string;
  /** What drifts through the air: two colours early on, two late, and how fast it falls or rises then. */
  motes: { early: readonly [string, string]; late: readonly [string, string]; fall: readonly [number, number] };
}

/**
 * Everything that is not the run itself. The sky, the light, the hours and what floats in the air work the same in every
 * world. A world of its own adds what stands beside the walkway, and says how the walls are built.
 */
export abstract class Place {
  readonly root = new THREE.Group();
  /** 0 to 1: how excited everybody is. */
  heat = 0;
  private readonly rolled = { value: 0 };
  private readonly bank = bank(this.rolled);
  readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  protected readonly look: Look;
  private readonly motes = { uFire: { value: 0 }, uTime: press.uTime, uDrop: { value: 0 }, uAlong: { value: 0 }, uScale: { value: 1 } };
  private readonly cloud: THREE.Points;
  private from: Hour;
  private to: Hour;
  private blend = 1;
  private readonly crowd: CrowdState = { burst: 0, excited: 0 };
  private readonly shade = new THREE.Color();

  protected constructor(look: Look) {
    this.look = look;
    this.from = this.to = look.hours[0];
    this.sun.target.position.set(0, 0, -14);
    this.sun.position.copy(this.sun.target.position).addScaledVector(LIGHT, 46);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 2.2;
    Object.assign(this.sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -19, near: 4, far: 92 });
    this.cloud = this.buildMotes();
    this.bank.visible = false;
    this.root.add(this.sun, this.sun.target, this.buildSky(), this.bank);
  }

  /** The solid parts of one wall: they stand around three openings of `GATE_W` by `GATE_H` at `LANES`, with their front at z = 0. Asked for once per wall, so share the shapes. */
  abstract wall(): THREE.Object3D[];
  /** The lamps have changed: 0 is day, 1 is when they are the main light. */
  protected abstract lamps(lamp: number): void;
  /** Moves what repeats along the walkway. `hop` is how excited everybody is right now, 0 when nothing may move. */
  protected abstract slide(distance: number, hop: number, dt: number, real: number): void;
  /** The light has settled, or the graphics chip lost its pictures: draw again what was drawn ahead of time. */
  protected relight(): void {}
  /** What has to be drawn before the picture itself. */
  prepare(_gl: THREE.WebGLRenderer): void {}

  private buildSky(): THREE.Mesh {
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthWrite: false, uniforms: { ...air },
      vertexShader: 'varying vec3 vDir; void main() { vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vDir = (inverse(viewMatrix) * vec4(far.xyz / far.w, 0.0)).xyz; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
      fragmentShader: `${AIR}${NOISE} varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir); float s = dot(d, uSun);
          vec3 c = skyAt(d);
          // Long evening clouds: dark in the body, on fire along the side that faces the sun.
          vec2 q = d.xz / (d.y + 0.16) * vec2(0.62, 1.15) + vec2(uTime * 0.006, 0.0);
          float n = noise2(q * 1.3) * 0.55 + noise2(q * 3.1 + 7.0) * 0.28 + noise2(q * 7.3) * 0.17, m = noise2((q + uSun.xz * 0.22) * 1.3) * 0.55 + noise2((q + uSun.xz * 0.22) * 3.1 + 7.0) * 0.28 + 0.085;
          float body = smoothstep(0.5, 0.74, n) * smoothstep(0.0, 0.12, d.y), rim = clamp((n - m) * 4.0 + 0.45, 0.0, 1.0);
          c = mix(c, mix(uHigh * 0.7 + uLow * 0.3, uLow * 0.9 + uGlow * (0.35 + 0.5 * max(s, 0.0)), rim), body * 0.8);
          c += uSunColor * (smoothstep(0.9994, 0.9997, s) * 3.0 + pow(max(s, 0.0), 900.0) * 0.35) * (1.0 - body * 0.75);
          ${this.look.sky ?? ''}
          gl_FragColor = vec4(film(c), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.frustumCulled = false;
    // Drawn after every solid thing, so only the sky you can see costs anything.
    sky.renderOrder = 10;
    return sky;
  }

  /** Leaves, rain or snow at first, sparks by the end. The graphics card moves them. */
  private buildMotes(): THREE.Points {
    const g = new THREE.BufferGeometry(), at = new Float32Array(MOTES * 3), seed = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) { at.set([(Math.random() - 0.5) * 34, Math.random() * 16, -Math.random() * 60], i * 3); seed[i] = Math.random(); }
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.motes,
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime, uFire, uDrop, uAlong, uScale; varying float vTurn, vSeed;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uDrop * (0.6 + aSeed), 16.0);
          p.z = mod(p.z + uAlong + uTime * 1.5, 60.0) - 54.0;
          p.x += sin(uTime * (0.7 + aSeed) + aSeed * 40.0) * 1.4;
          vTurn = uTime * (1.0 + aSeed * 2.0) + aSeed * 20.0; vSeed = aSeed;
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(uScale * mix(0.34, 0.2, uFire) * (0.6 + aSeed * 0.8) / max(1.0, -v.z), 1.5, 26.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFire; varying float vTurn, vSeed;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float c = cos(vTurn), s = sin(vTurn); q = mat2(c, -s, s, c) * q;
          float petal = length(q * vec2(1.0, 2.1 + sin(vTurn))) - 0.42, spark = length(q) - 0.36;
          if (mix(petal, spark, step(0.5, uFire)) > 0.0) discard;
          vec3 early = mix(vec3(${this.look.motes.early[0]}), vec3(${this.look.motes.early[1]}), vSeed), late = mix(vec3(${this.look.motes.late[0]}), vec3(${this.look.motes.late[1]}), vSeed);
          gl_FragColor = vec4(mix(early, late, uFire), 0.95);
          #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled = false;
    this.root.add(points);
    return points;
  }

  /** 0 to 1: how far the bank of fog has rolled in from the giant towards the runner. */
  get mist(): number {
    return this.rolled.value;
  }
  set mist(k: number) {
    this.rolled.value = k;
    this.bank.visible = k > 0;
  }

  shadows(size: number): void {
    const { shadow } = this.sun;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  /** 0 the start of a run, 1 its middle, 2 the last twenty seconds. */
  mood(index: number, now = false): void {
    const next = this.look.hours[index]!;
    if (next === this.to && !now) return;
    this.from = this.to;
    this.to = next;
    this.blend = now ? 1 : 0;
    this.paint(this.blend);
    if (now) this.relight();
  }

  protected paint(k: number): void {
    floor.value.set(this.look.floor);
    setHour(this.from, this.to, k);
    const mix = (a: number, b: number) => a + (b - a) * k, lamp = air.uLamp.value;
    this.motes.uFire.value = mix(this.from.fire, this.to.fire);
    press.uTint.value.set(this.from.tint).lerp(this.shade.set(this.to.tint), k);
    press.uRim.value.set(this.from.rim).lerp(this.shade.set(this.to.rim), k);
    press.uHaze.value.set(this.from.haze).lerp(this.shade.set(this.to.haze), k);
    this.lamps(lamp);
  }
  /** `real` is the player's time: a cheer does not slow down with the rest of the world. */
  update(dt: number, distance: number, still: boolean, real = dt): void {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt * 2.4);
      this.paint(this.blend);
      if (this.blend === 1) this.relight();
    }
    // Arms fly up fast, but not in one picture, and sink slowly.
    this.crowd.burst = Math.max(0, this.crowd.burst - real * 0.8);
    const want = Math.max(this.heat, Math.min(1, this.crowd.burst));
    this.crowd.excited += (want - this.crowd.excited) * Math.min(1, real * (this.crowd.excited > want ? 1.6 : 9));
    this.cloud.visible = !still;
    // When nothing may move, only the quiet bank is left of the fog.
    if (this.bank.visible) this.bank.children.forEach((part, i) => { part.visible = !i || !still; });
    if (!still) air.uTime.value += dt;
    // Added up bit by bit. Time multiplied by a changing speed would make every leaf jump when the hour changes.
    const [early, late] = this.look.motes.fall;
    if (!still) this.motes.uDrop.value = (this.motes.uDrop.value + dt * (early + (late - early) * this.motes.uFire.value)) % 9600;
    // Every sliding pattern repeats within this distance, so the number can stay small and exact.
    air.uAlong.value = distance % 27540;
    this.motes.uAlong.value = distance * 0.6;
    this.slide(distance, still ? 0 : this.crowd.excited, still ? 0 : dt, still ? 0 : real);
  }

  freshRun(): void {
    resetCrowd(this.crowd);
  }

  /** Everybody cheers at once, and then calms down again. */
  cheer(): void {
    // More than a full cheer, so the arms stay up for a moment.
    this.crowd.burst = 1.4;
  }

  /** The graphics chip was taken away and given back, so everything drawn earlier is gone. */
  restore(): void {
    this.relight();
  }

  /** Where the picture is taken from, and how tall it is in pixels. */
  seenFrom(eye: THREE.Vector3, tall: number): void {
    air.uEye.value.copy(eye);
    this.motes.uScale.value = tall;
  }
}
