import * as THREE from 'three';
import type { Gate, Wall } from '../engine/types.ts';
import { makeScout, Runner, toon } from './figures.ts';
import { C } from './palette.ts';

/** Distance between two walls. */
export const GAP = 27;
export const LANES = [-3.5, 0, 3.5] as const;
const GATE_W = 2.5;
const GATE_H = 3.7;
const WALL_W = 12.4;
const WALL_H = 5;
const VISIBLE = 4;
const BITS = 160;

const ARROWS = [-Math.PI / 2, 0, Math.PI / 2];

function paperTexture(gate: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 380;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 380);
  // Fold lines, so it reads as a paper banner and not a door.
  g.fillStyle = '#dfe8f5';
  for (const y of [95, 190, 285]) g.fillRect(0, y - 1.5, 256, 3);
  g.fillRect(126.5, 0, 3, 380);
  g.translate(128, 196);
  g.rotate(ARROWS[gate]!);
  g.fillStyle = '#141b41';
  g.beginPath();
  g.moveTo(0, -84);
  g.lineTo(76, -2);
  g.lineTo(32, -2);
  g.lineTo(32, 80);
  g.lineTo(-32, 80);
  g.lineTo(-32, -2);
  g.lineTo(-76, -2);
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

interface WallSet {
  root: THREE.Group;
  sheets: THREE.Mesh[];
  coin: THREE.Group;
  bigCoin: THREE.Group;
  scout: THREE.Group;
  index: number;
}

interface Bit {
  p: THREE.Vector3;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  turn: THREE.Euler;
  life: number;
  size: number;
}

/** Draws the run. It holds no rules: `play.ts` tells it what happened. */
export class Stage {
  /** How far the runner has come. */
  distance = 0;
  /** Sideways position, in world units. */
  lane = 0;
  /** 0 when running, 0 to 1 through a somersault. */
  flip = 0;
  calm = false;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 160);
  private runner = new Runner();
  private sets: WallSet[] = [];
  private walls: readonly Wall[] = [];
  private stripes = new THREE.Group();
  private clouds: THREE.Group[] = [];
  private bits: Bit[] = [];
  private bitMesh: THREE.InstancedMesh;
  private nextBit = 0;
  private shake = 0;
  private lastLane = 0;
  private clock = 0;
  private scratch = new THREE.Object3D();
  private point = new THREE.Vector3();
  private width = 1;
  private slide = 0;
  private height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = this.skyTexture();
    this.scene.fog = new THREE.Fog(C.sky, 55, 105);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xffd2b0, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3);
    sun.position.set(-7, 15, 9);
    sun.target.position.set(0, 0, -7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 20, bottom: -14, near: 1, far: 60 });
    this.scene.add(sun, sun.target, this.runner.root);

    this.buildCourt();
    this.buildClouds();
    const papers = [0, 1, 2].map(paperTexture);
    for (let i = 0; i < VISIBLE; i++) this.sets.push(this.buildWall(papers));

    this.bitMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), BITS);
    this.bitMesh.frustumCulled = false;
    for (let i = 0; i < BITS; i++) {
      this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), spin: new THREE.Vector3(), turn: new THREE.Euler(), life: 0, size: 0 });
      this.bitMesh.setColorAt(i, new THREE.Color(C.paper));
    }
    this.scene.add(this.bitMesh);
    this.resize();
  }

  /** Put up a fresh set of walls and send the runner back to the start. */
  reset(walls: readonly Wall[]): void {
    this.walls = walls;
    this.distance = 0;
    this.lane = this.lastLane = 0;
    this.flip = 0;
    this.shake = 0;
    for (const b of this.bits) b.life = 0;
    this.sets.forEach((s, i) => this.dress(s, i));
    this.wear(0);
  }

  wear(streak: number): void {
    this.runner.wear(streak);
  }

  /** The scout was behind this gate all along. Rip its paper away and show it. */
  revealScout(index: number, guess: Gate): void {
    const set = this.setFor(index);
    if (!set) return;
    set.scout.visible = true;
    set.scout.position.x = LANES[guess];
    // A coin at the guarded gate is the scout's now, and it must not hide the scout's face.
    if (set.coin.position.x === LANES[guess]) set.coin.visible = set.bigCoin.visible = false;
    this.tear(set, guess, 12);
  }

  burst(index: number, gate: Gate, coin: 'none' | 'small' | 'big'): void {
    const set = this.setFor(index);
    if (!set) return;
    this.tear(set, gate, 26);
    if (coin !== 'none') {
      set.coin.visible = set.bigCoin.visible = false;
      this.spray(LANES[gate], 2.2, -1, coin === 'big' ? 40 : 14, C.coin, 9);
    }
  }

  crash(gate: Gate | null): void {
    this.shake = 1;
    this.spray(gate === null ? this.lane : LANES[gate], 2, 0, 18, C.marker, 10);
  }

  /** Where a gate is on screen, in CSS pixels, with a size to draw around it. */
  gateOnScreen(index: number, gate: Gate): { x: number; y: number; size: number } | null {
    const z = this.zOf(index);
    if (z > 1) return null;
    this.point.set(LANES[gate], GATE_H / 2, z).project(this.camera);
    const x = (this.point.x * 0.5 + 0.5) * this.width;
    const y = (0.5 - this.point.y * 0.5) * this.height;
    this.point.set(LANES[gate], GATE_H, z).project(this.camera);
    return { x, y, size: y - (0.5 - this.point.y * 0.5) * this.height };
  }

  resize(): void {
    const el = this.renderer.domElement;
    this.width = el.clientWidth || 1;
    this.height = el.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    // Tall phones need a wider lens, or the outer gates fall off the sides.
    const needed = (Math.atan(6.6 / 15.5 / aspect) * 360) / Math.PI;
    this.camera.aspect = aspect;
    this.camera.fov = Math.min(88, Math.max(46, needed));
    // On the title screen the court moves over, so the words have the left side to themselves.
    if (this.slide) this.camera.setViewOffset(this.width, this.height, -this.slide * this.width, 0, this.width, this.height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Move the picture right by a share of the screen width. */
  slideOver(share: number): void {
    this.slide = share;
    this.resize();
  }

  render(dt: number): void {
    this.clock += dt;
    for (const s of this.sets) {
      // A wall that is well behind the camera becomes the next one in the distance.
      if (this.zOf(s.index) > 14) this.dress(s, s.index + VISIBLE);
      s.root.position.z = this.zOf(s.index);
      // A wall drops away once it is passed, so the next one is in plain sight straight away.
      const passed = this.zOf(s.index) - 0.7;
      s.root.position.y = passed > 0 ? -Math.min(8, passed * passed * 0.9) : 0;
      // Coins sway and never turn edge-on, so they can always be seen.
      const sway = Math.sin(this.clock * 3.4) * 0.8;
      s.coin.rotation.y = s.bigCoin.rotation.y = sway;
      s.coin.position.y = 3.15 + Math.sin(this.clock * 4) * 0.1;
      if (s.scout.visible) s.scout.position.z += (0.2 - s.scout.position.z) * Math.min(1, dt * 14);
    }
    this.stripes.position.z = this.distance % 9;
    for (const c of this.clouds) {
      c.position.z += dt * 2.2;
      if (c.position.z > 20) c.position.z -= 150;
    }

    const lean = this.calm ? 0 : Math.max(-1, Math.min(1, (this.lane - this.lastLane) / Math.max(dt, 0.001) / 14));
    this.lastLane = this.lane;
    this.runner.root.position.x = this.lane;
    this.runner.pose(this.distance, this.flip, lean);
    this.moveBits(dt);

    this.shake = Math.max(0, this.shake - dt * 2.6);
    const s = this.calm ? 0 : this.shake * this.shake * 0.45;
    const tall = this.camera.aspect < 0.8 ? 1.2 : 0;
    const lift = this.flip > 0 ? Math.sin(this.flip * Math.PI) * 1.6 : 0;
    this.camera.position.set(this.lane * 0.3 + (Math.random() - 0.5) * s, 5 + tall + lift + (Math.random() - 0.5) * s, 9.4);
    this.camera.lookAt(this.lane * 0.22, 1.9, -9);
    this.renderer.render(this.scene, this.camera);
  }

  /** Numbers for the soak check. */
  get memory() {
    return { ...this.renderer.info.memory };
  }

  private zOf(index: number): number {
    return this.distance - (index + 1) * GAP;
  }

  private setFor(index: number): WallSet | undefined {
    return this.sets.find((s) => s.index === index);
  }

  private dress(set: WallSet, index: number): void {
    const wall = this.walls[index];
    set.index = index;
    set.root.visible = !!wall;
    set.root.position.set(0, 0, this.zOf(index));
    set.scout.visible = false;
    set.scout.position.z = -1.1;
    for (const s of set.sheets) s.visible = true;
    if (!wall) return;
    set.coin.visible = !wall.big;
    set.bigCoin.visible = wall.big;
    set.coin.position.x = set.bigCoin.position.x = LANES[wall.coin];
  }

  private buildWall(papers: THREE.Texture[]): WallSet {
    const root = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(-WALL_W / 2, 0);
    // One outline that steps around the three openings.
    for (const x of LANES) {
      shape.lineTo(x - GATE_W / 2, 0);
      shape.lineTo(x - GATE_W / 2, GATE_H);
      shape.lineTo(x + GATE_W / 2, GATE_H);
      shape.lineTo(x + GATE_W / 2, 0);
    }
    shape.lineTo(WALL_W / 2, 0);
    shape.lineTo(WALL_W / 2, WALL_H);
    shape.lineTo(-WALL_W / 2, WALL_H);
    shape.closePath();
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false }), toon(C.wall));
    body.position.z = -0.9;
    body.castShadow = body.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(WALL_W + 0.5, 0.4, 1.3), toon(C.paper));
    cap.position.set(0, WALL_H + 0.2, -0.45);
    cap.castShadow = true;
    root.add(body, cap);

    const sheets = LANES.map((x, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(GATE_W, GATE_H), new THREE.MeshBasicMaterial({ map: papers[i]! }));
      m.position.set(x, GATE_H / 2, -0.12);
      root.add(m);
      return m;
    });
    const coin = this.buildCoin(0.62, false);
    const bigCoin = this.buildCoin(1.02, true);
    bigCoin.position.y = 3.3;
    coin.position.z = bigCoin.position.z = 0.95;
    const scout = makeScout();
    root.add(coin, bigCoin, scout);
    this.scene.add(root);
    return { root, sheets, coin, bigCoin, scout, index: 0 };
  }

  private buildCoin(radius: number, big: boolean): THREE.Group {
    const group = new THREE.Group();
    const face = new THREE.CylinderGeometry(radius, radius, 0.16, 32);
    face.rotateX(Math.PI / 2);
    const rim = new THREE.TorusGeometry(radius, 0.09, 8, 32);
    const disc = new THREE.Mesh(face, toon(C.coin));
    disc.castShadow = true;
    group.add(disc, new THREE.Mesh(rim, toon(0xf5a800)));
    if (big) {
      const star = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? radius * 0.28 : radius * 0.66;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      const front = new THREE.Mesh(new THREE.ShapeGeometry(star), new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.DoubleSide }));
      front.position.z = 0.1;
      const back = front.clone();
      back.position.z = -0.1;
      group.add(front, back);
    }
    return group;
  }

  private buildCourt(): void {
    const court = new THREE.Mesh(new THREE.BoxGeometry(12.4, 1.2, 150), toon(C.court));
    court.position.set(0, -0.6, -55);
    court.receiveShadow = true;
    const under = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.7, 150), toon(C.courtEdge));
    under.position.set(0, -1.1, -55);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const x of [-5.9, 5.9]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 150), white);
      line.position.set(x, 0.012, -55);
      this.scene.add(line);
    }
    const dash = new THREE.BoxGeometry(0.14, 0.02, 3.4);
    const cross = new THREE.BoxGeometry(11.8, 0.02, 0.1);
    const dashes = new THREE.InstancedMesh(dash, white, 34);
    const crosses = new THREE.InstancedMesh(cross, new THREE.MeshBasicMaterial({ color: 0xf7ab78 }), 17);
    for (let i = 0; i < 17; i++) {
      this.scratch.position.set(-1.75, 0.012, 14 - i * 9);
      this.scratch.updateMatrix();
      dashes.setMatrixAt(i * 2, this.scratch.matrix);
      this.scratch.position.x = 1.75;
      this.scratch.updateMatrix();
      dashes.setMatrixAt(i * 2 + 1, this.scratch.matrix);
      this.scratch.position.set(0, 0.008, 9.5 - i * 9);
      this.scratch.updateMatrix();
      crosses.setMatrixAt(i, this.scratch.matrix);
    }
    dashes.frustumCulled = crosses.frustumCulled = false;
    this.stripes.add(dashes, crosses);
    this.scene.add(court, under, this.stripes);
  }

  private buildClouds(): void {
    const puff = new THREE.SphereGeometry(1, 28, 20);
    const white = toon(C.cloud, { emissive: 0xd8ecfa, emissiveIntensity: 0.3 });
    for (let i = 0; i < 16; i++) {
      const cloud = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(puff, white);
        m.position.set((k - 1.5) * 1.5, Math.sin(k * 2.1 + i) * 0.4, Math.cos(k * 1.7 + i) * 0.6);
        m.scale.setScalar(1 + 0.55 * Math.sin(k * 1.3 + i * 0.7) ** 2);
        cloud.add(m);
      }
      const side = i % 2 ? 1 : -1;
      cloud.position.set(side * (17 + ((i * 7.3) % 20)), -6 + ((i * 3.7) % 13), 15 - i * 9.4);
      cloud.scale.setScalar(1.1 + ((i * 1.9) % 1.7));
      this.clouds.push(cloud);
      this.scene.add(cloud);
    }
  }

  private skyTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 256;
    const g = canvas.getContext('2d')!;
    const fade = g.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, '#6fbfe8');
    fade.addColorStop(0.55, '#bfe6f7');
    fade.addColorStop(1, '#e6f6fc');
    g.fillStyle = fade;
    g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private tear(set: WallSet, gate: Gate, amount: number): void {
    const sheet = set.sheets[gate]!;
    if (!sheet.visible) return;
    sheet.visible = false;
    this.spray(LANES[gate], GATE_H / 2, set.root.position.z, amount, C.paper, 7);
  }

  private spray(x: number, y: number, z: number, amount: number, color: number, speed: number): void {
    const tint = new THREE.Color(color);
    for (let i = 0; i < amount; i++) {
      const b = this.bits[this.nextBit]!;
      b.p.set(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2.4, z);
      b.v.set((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, Math.random() * speed * 0.7);
      b.spin.set(Math.random() * 9, Math.random() * 9, Math.random() * 9);
      b.life = 0.7 + Math.random() * 0.5;
      b.size = 0.16 + Math.random() * 0.42;
      this.bitMesh.setColorAt(this.nextBit, tint);
      this.nextBit = (this.nextBit + 1) % BITS;
    }
    if (this.bitMesh.instanceColor) this.bitMesh.instanceColor.needsUpdate = true;
  }

  private moveBits(dt: number): void {
    for (let i = 0; i < BITS; i++) {
      const b = this.bits[i]!;
      if (b.life > 0) {
        b.life -= dt;
        b.v.y -= 15 * dt;
        b.p.addScaledVector(b.v, dt);
        b.turn.set(b.turn.x + b.spin.x * dt, b.turn.y + b.spin.y * dt, b.turn.z + b.spin.z * dt);
      }
      this.scratch.position.copy(b.p);
      this.scratch.rotation.copy(b.turn);
      this.scratch.scale.setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 3) : 0);
      this.scratch.updateMatrix();
      this.bitMesh.setMatrixAt(i, this.scratch.matrix);
    }
    this.scratch.rotation.set(0, 0, 0);
    this.scratch.scale.setScalar(1);
    this.bitMesh.instanceMatrix.needsUpdate = true;
  }
}
