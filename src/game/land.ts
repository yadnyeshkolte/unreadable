import * as THREE from 'three';
import { AIR, air } from './air.ts';
import { dice, noiseTile } from './matter.ts';

/** Points across and along the land. */
const N = 176;
/** World units: across, towards the horizon, and up. */
const WIDE = 620, DEEP = 380, TALL = 118;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * Mountains shaped by rain. Thousands of drops run downhill one at a time: fast water picks up rock,
 * slow water lets it fall. That is what cuts the valleys and fans out the slopes.
 * `high` is a square map with `N` points on a side, in heights of about 0 to 1. Returns how much water ran over each point.
 */
export function erode(high: Float32Array, drops: number, N = 176): Float32Array {
  const wet = new Float32Array(N * N), roll = dice(4242);
  for (let d = 0; d < drops; d++) {
    let x = roll() * (N - 2), y = roll() * (N - 2), dx = 0, dy = 0, speed = 1, water = 1, load = 0;
    for (let life = 0; life < 34; life++) {
      const cx = x | 0, cy = y | 0, u = x - cx, v = y - cy, i = cy * N + cx;
      const a = high[i]!, b = high[i + 1]!, c = high[i + N]!, e = high[i + N + 1]!;
      const gx = (b - a) * (1 - v) + (e - c) * v, gy = (c - a) * (1 - u) + (e - b) * u, here = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v;
      dx = dx * 0.08 - gx * 0.92; dy = dy * 0.08 - gy * 0.92;
      const long = Math.hypot(dx, dy);
      if (long < 1e-7) break;
      dx /= long; dy /= long;
      x += dx; y += dy;
      if (x < 1 || y < 1 || x >= N - 2 || y >= N - 2) break;
      const nx = x | 0, ny = y | 0, nu = x - nx, nv = y - ny, j = ny * N + nx;
      const next = high[j]! * (1 - nu) * (1 - nv) + high[j + 1]! * nu * (1 - nv) + high[j + N]! * (1 - nu) * nv + high[j + N + 1]! * nu * nv, fall = next - here;
      const room = Math.max(-fall, 0.0004) * speed * water * 7;
      wet[i]! += water;
      const move = load > room || fall > 0 ? -(fall > 0 ? Math.min(fall, load) : (load - room) * 0.3) : Math.min((room - load) * 0.32, -fall);
      load += move;
      high[i]! -= move * (1 - u) * (1 - v); high[i + 1]! -= move * u * (1 - v); high[i + N]! -= move * (1 - u) * v; high[i + N + 1]! -= move * u * v;
      speed = Math.sqrt(Math.max(0, speed * speed - fall * 5));
      water *= 0.985;
    }
  }
  return wet;
}

/** The mountains behind the castle. Everything that stays the same is worked out once, here; only the light of the hour changes. */
export function buildLand(): THREE.Mesh {
  const soft = noiseTile(256, 3, 6, 17), high = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = soft[y * 256 + x]!, ridge = 1 - Math.abs(n * 2 - 1), far = y / N;
    // A valley up the middle, where the castle and the giant are, and one great peak to the right of it.
    const valley = smooth(0.03, 0.3, Math.abs(x / N - 0.47)), peak = Math.max(0, 1 - Math.hypot((x / N - 0.7) * 1.5, (far - 0.7) * 1.1) / 0.4);
    high[y * N + x] = (ridge ** 2.2 * 0.5 + n * 0.16) * (0.16 + far * 0.6) * (0.3 + valley * 0.8) + peak ** 1.5 * 0.62;
  }
  const wet = erode(high, 20000);

  const g = new THREE.PlaneGeometry(WIDE, DEEP, N - 1, N - 1).rotateX(-Math.PI / 2), at = g.getAttribute('position') as THREE.BufferAttribute;
  // The rows of a plane run from the back to the front.
  const h = (x: number, y: number) => high[Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x))]!;
  for (let row = 0, i = 0; row < N; row++) for (let x = 0; x < N; x++, i++) at.setY(i, h(x, N - 1 - row) * TALL);
  g.computeVertexNormals();
  const color = new Float32Array(N * N * 3), light = new Float32Array(N * N * 2), up = g.getAttribute('normal'), sun = air.uSun.value, c = new THREE.Color(), rock = new THREE.Color(0x7a6a72), wood = new THREE.Color(0xa8622a), gold = new THREE.Color(0xd9962e), snow = new THREE.Color(0xf4ecf2), dirt = new THREE.Color(0xa07a5a);
  for (let row = 0, i = 0; row < N; row++) for (let x = 0; x < N; x++, i++) {
    const y = N - 1 - row, here = h(x, y), steep = 1 - up.getY(i), n = soft[((row * 5) % 256) * 256 + ((x * 5) % 256)]!, water = clamp(wet[y * N + x]! / 60);
    // How much sky it can see, and whether a ridge stands between it and the sun.
    let hidden = 0, lit = 1;
    for (let a = 0; a < 6; a++) { let top = 0; for (const s of [1, 3, 7]) top = Math.max(top, (h(x + Math.round(Math.cos(a * 1.047) * s), y + Math.round(Math.sin(a * 1.047) * s)) - here) * TALL / (s * 2.4)); hidden += top / Math.hypot(1, top); }
    for (let s = 1; s < 26; s++) { const over = (h(x + Math.round(sun.x * s * 1.4), y - Math.round(sun.z * s * 1.4)) - here) * TALL - s * 1.4 * 2.6 * sun.y; if (over > 0) lit = Math.min(lit, 1 - clamp(over / 3)); }
    c.copy(wood).lerp(gold, smooth(0.42, 0.62, n)).lerp(dirt, water * 0.6).lerp(rock, smooth(0.16, 0.42, steep + here * 0.2)).lerp(snow, smooth(0.5, 0.64, here + (n - 0.5) * 0.2) * smooth(0.6, 0.25, steep));
    c.toArray(color, i * 3);
    light[i * 2] = clamp(1 - hidden / 6 * 1.25); light[i * 2 + 1] = lit;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  g.setAttribute('aLight', new THREE.BufferAttribute(light, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...air },
    vertexShader: 'attribute vec3 aColor; attribute vec2 aLight; varying vec3 vColor, vNormal2, vAt; varying vec2 vLight; void main() { vColor = aColor; vLight = aLight; vNormal2 = normal; vec4 p = modelMatrix * vec4(position, 1.0); vAt = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `${AIR} varying vec3 vColor, vNormal2, vAt; varying vec2 vLight;
      void main() {
        vec3 n = normalize(vNormal2);
        vec3 light = uSunColor * max(dot(n, normalize(uSun + vec3(0.0, 0.25, 0.35))), 0.0) * vLight.y * 0.32 + mix(uBounce, uSkyLight, n.y * 0.5 + 0.5) * vLight.x;
        // Far away the air is much thicker than along the walkway, or a small world would look small.
        vec3 d = vAt - uEye; float far = length(d); d /= far;
        float haze = 1.0 - exp(-far * uThick * (0.12 + 0.62 * exp(-vAt.y * 0.03)));
        gl_FragColor = vec4(film(mix(vColor * light, skyAt(vec3(d.x, max(d.y, 0.03), d.z)), haze)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
