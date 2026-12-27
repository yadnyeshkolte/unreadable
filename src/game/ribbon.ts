import * as THREE from 'three';

const STEP = 1 / 120;
/** Drawn finer than it is worked out: this many pieces between two points along the strip, and this many across all of it. */
const FINE = 3, ACROSS = 7;

/** Where a smooth curve passes between points: for each place on it, four points and how much each one counts. The curve starts and ends on the first and the last. */
function curve(points: number, places: number): { from: Int16Array; share: Float32Array } {
  const from = new Int16Array(places), share = new Float32Array(places * 4);
  for (let n = 0; n < places; n++) {
    const x = (n / (places - 1)) * (points - 1), i = Math.min(points - 2, Math.floor(x)), t = x - i, u = 1 - t;
    const w = [u * u * u / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * u * u * u - 6 * u * u + 4) / 6, t * t * t / 6];
    // Outside the strip there is no point: it is guessed by going straight on.
    if (i === 0) { w[1]! += 2 * w[0]!; w[2]! -= w[0]!; w[0] = 0; }
    if (i === points - 2) { w[2]! += 2 * w[3]!; w[1]! -= w[3]!; w[3] = 0; }
    from[n] = i - 1;
    share.set(w, n * 4);
  }
  return { from, share };
}

/**
 * A strip of cloth, simulated: every point keeps its speed, air pushes on whatever faces it, and threads hold neighbours at their distance.
 * One end is sewn to the runner. The runner stays put and the town moves, so running is a wind.
 */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  private readonly now: Float32Array;
  private readonly old: Float32Array;
  /** Points along the strip, and across it. */
  private readonly long: number;
  private readonly wide: number;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly drawn: Float32Array;
  private readonly faces: Float32Array;
  private readonly rows: Float32Array;
  private readonly alongIt: ReturnType<typeof curve>;
  private readonly acrossIt: ReturnType<typeof curve>;
  private readonly pin = new THREE.Vector3(NaN);
  private left = 0;
  private time = 0;
  readonly side: number;
  private readonly half: number;
  private readonly spread: number;

  /** `side` is -1 or 1. `spread` is how far the end may drift sideways for each unit of length. */
  constructor(paint: THREE.Material, side: number, half: number, spread: number, long = 20, wide = 4) {
    this.long = long;
    this.wide = wide;
    this.now = new Float32Array(long * wide * 3);
    this.old = new Float32Array(long * wide * 3);
    this.side = side;
    this.half = half;
    this.spread = spread;
    const LONG = (long - 1) * FINE + 1, WIDE = ACROSS, count = LONG * WIDE;
    this.drawn = new Float32Array(count * 3);
    this.faces = new Float32Array(count * 3);
    this.rows = new Float32Array(LONG * wide * 3);
    this.alongIt = curve(long, LONG);
    this.acrossIt = curve(wide, WIDE);
    const uv = new Float32Array(count * 2), color = new Float32Array(count * 3), index: number[] = [];
    for (let i = 0; i < LONG; i++) for (let k = 0; k < WIDE; k++) {
      const n = i * WIDE + k;
      uv[n * 2] = k * 0.065; uv[n * 2 + 1] = i * 0.17 / FINE; color[n * 3] = 1;
      if (i < LONG - 1 && k < WIDE - 1) index.push(n, n + 1, n + WIDE, n + 1, n + WIDE + 1, n + WIDE);
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.drawn, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.faces, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(this.geometry, paint);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /** Where point `i` along the middle of the strip is now. */
  middle(i: number, into: THREE.Vector3): THREE.Vector3 {
    return into.fromArray(this.now, (i * this.wide + (this.wide >> 1)) * 3);
  }

  get last(): number { return this.long - 1; }

  private width(i: number): number {
    const k = i / this.last;
    return this.half * (0.55 + 0.45 * Math.min(1, k * 3)) * (k > 0.85 ? 1 - (k - 0.85) * 4 : 1);
  }

  /** `length` may change while it flies. `wind` is 0 to 1. */
  fly(dt: number, sewn: THREE.Vector3, length: number, wind: number): void {
    const p = this.now, o = this.old, d = this.pin, LONG = this.long, WIDE = this.wide;
    const jump = Math.hypot(sewn.x - d.x, sewn.y - d.y, sewn.z - d.z);
    if (!(jump < 1.5)) {
      // First time, or the runner was put somewhere else: hang it out again instead of whipping it across.
      for (let i = 0; i < LONG; i++) for (let k = 0; k < WIDE; k++) {
        const n = (i * WIDE + k) * 3, s = (i / (LONG - 1)) * length, c = (k / (WIDE - 1)) * 2 - 1;
        p[n] = o[n] = sewn.x + this.side * s * 0.5;
        p[n + 1] = o[n + 1] = sewn.y + s * 0.3 - c * this.width(i);
        p[n + 2] = o[n + 2] = sewn.z + s * 0.75;
      }
    }
    const from = jump < 1.5 ? d.clone() : sewn.clone();
    this.left = Math.min(this.left + dt, STEP * 6);
    const steps = Math.floor(this.left / STEP);
    this.left -= steps * STEP;
    for (let n = 1; n <= steps; n++) this.step(from.lerp(sewn, 1 / (steps - n + 1)), length, wind);
    d.copy(steps ? sewn : from);
    this.draw();
  }

  /** Lays a smooth surface through the points, so the cloth shows folds and not triangles. */
  private draw(): void {
    const { now, rows: h, drawn: d, faces: f, alongIt: a, acrossIt: c, wide } = this, LONG = a.from.length;
    for (let i = 0; i < LONG; i++) for (let m = 0; m < wide * 3; m++) {
      let sum = 0;
      for (let q = 0; q < 4; q++) { const w = a.share[i * 4 + q]!; if (w) sum += w * now[(a.from[i]! + q) * wide * 3 + m]!; }
      h[i * wide * 3 + m] = sum;
    }
    for (let i = 0; i < LONG; i++) for (let k = 0; k < ACROSS; k++) for (let m = 0; m < 3; m++) {
      let sum = 0;
      for (let q = 0; q < 4; q++) { const w = c.share[k * 4 + q]!; if (w) sum += w * h[(i * wide + c.from[k]! + q) * 3 + m]!; }
      d[(i * ACROSS + k) * 3 + m] = sum;
    }
    for (let i = 0; i < LONG; i++) for (let k = 0; k < ACROSS; k++) {
      const n = (i * ACROSS + k) * 3, l = k ? n - 3 : n, r = k < ACROSS - 1 ? n + 3 : n, up = i ? n - ACROSS * 3 : n, down = i < LONG - 1 ? n + ACROSS * 3 : n;
      const ax = d[r]! - d[l]!, ay = d[r + 1]! - d[l + 1]!, az = d[r + 2]! - d[l + 2]!, bx = d[down]! - d[up]!, by = d[down + 1]! - d[up + 1]!, bz = d[down + 2]! - d[up + 2]!;
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, size = Math.hypot(x, y, z) || 1;
      f[n] = x / size; f[n + 1] = y / size; f[n + 2] = z / size;
    }
    this.geometry.getAttribute('position').needsUpdate = this.geometry.getAttribute('normal').needsUpdate = true;
  }

  private step(sewn: THREE.Vector3, length: number, wind: number): void {
    const LONG = this.long, WIDE = this.wide, p = this.now, o = this.old, gap = length / (LONG - 1), t = (this.time += STEP);
    for (let i = 1; i < LONG; i++) {
      // Gusts roll down the strip.
      const gust = Math.sin(t * 13 - i * 0.7 + this.side * 1.3) + 0.6 * Math.sin(t * 21.7 - i * 1.1 + this.side);
      const wx = (this.side * 7 * this.spread + gust * 3.8) * wind, wy = (3.2 + Math.sin(t * 9.1 - i * 0.5 + this.side * 2) * 4) * wind, wz = 11 * wind;
      for (let k = 0; k < WIDE; k++) {
        const n = (i * WIDE + k) * 3, up = n - WIDE * 3, a = k ? n - 3 : n, b = k < WIDE - 1 ? n + 3 : n;
        // Which way the cloth faces here.
        const ax = p[n]! - p[up]!, ay = p[n + 1]! - p[up + 1]!, az = p[n + 2]! - p[up + 2]!;
        const bx = p[b]! - p[a]!, by = p[b + 1]! - p[a + 1]!, bz = p[b + 2]! - p[a + 2]!;
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const size = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= size; ny /= size; nz /= size;
        const vx = (p[n]! - o[n]!) / STEP, vy = (p[n + 1]! - o[n + 1]!) / STEP, vz = (p[n + 2]! - o[n + 2]!) / STEP;
        const rx = wx - vx, ry = wy - vy, rz = wz - vz, push = (rx * nx + ry * ny + rz * nz) * 9;
        const x = p[n]!, y = p[n + 1]!, z = p[n + 2]!;
        p[n] = x + (vx + (push * nx + rx * 2.6) * STEP) * STEP;
        p[n + 1] = y + (vy + (push * ny + ry * 2.6 - 7) * STEP) * STEP;
        p[n + 2] = z + (vz + (push * nz + rz * 2.6) * STEP) * STEP;
        o[n] = x; o[n + 1] = y; o[n + 2] = z;
      }
    }
    for (let round = 0; round < 3; round++) {
      for (let k = 0; k < WIDE; k++) {
        const c = (k / (WIDE - 1)) * 2 - 1;
        p[k * 3] = sewn.x; p[k * 3 + 1] = sewn.y - c * this.width(0); p[k * 3 + 2] = sewn.z;
      }
      for (let i = 0; i < LONG; i++) for (let k = 0; k < WIDE; k++) {
        const n = i * WIDE + k;
        if (i) this.hold(n - WIDE, n, gap, i === 1);
        if (k) this.hold(n - 1, n, (this.width(i) * 2) / (WIDE - 1), false);
        if (i && k) this.hold(n - WIDE - 1, n, Math.hypot(gap, (this.width(i) * 2) / (WIDE - 1)), i === 1);
      }
    }
    // However hard the runner sidesteps, it may not lie across a gate.
    for (let i = 1; i < LONG; i++) {
      const far = 0.14 + (i / (LONG - 1)) * length * this.spread;
      for (let k = 0; k < WIDE; k++) {
        const n = (i * WIDE + k) * 3;
        p[n] = Math.min(sewn.x + far, Math.max(sewn.x - far, p[n]!));
      }
    }
    // The threads above give a little under a strong wind, and cloth does not: from the sewn end out, nothing ends up more than 5% too long.
    for (let n = WIDE * 3; n < p.length; n += 3) {
      const up = n - WIDE * 3, x = p[n]! - p[up]!, y = p[n + 1]! - p[up + 1]!, z = p[n + 2]! - p[up + 2]!, much = (gap * 1.05) / Math.sqrt(x * x + y * y + z * z);
      if (much < 1) { p[n] = p[up]! + x * much; p[n + 1] = p[up + 1]! + y * much; p[n + 2] = p[up + 2]! + z * much; }
    }
  }

  private hold(a: number, b: number, want: number, fixed: boolean): void {
    const p = this.now, i = a * 3, j = b * 3;
    const x = p[j]! - p[i]!, y = p[j + 1]! - p[i + 1]!, z = p[j + 2]! - p[i + 2]!, long = Math.sqrt(x * x + y * y + z * z) || 1e-6;
    const off = (long - want) / long, mine = fixed ? 0 : 0.5, yours = fixed ? 1 : 0.5;
    p[i] = p[i]! + x * off * mine; p[i + 1] = p[i + 1]! + y * off * mine; p[i + 2] = p[i + 2]! + z * off * mine;
    p[j] = p[j]! - x * off * yours; p[j + 1] = p[j + 1]! - y * off * yours; p[j + 2] = p[j + 2]! - z * off * yours;
  }
}
