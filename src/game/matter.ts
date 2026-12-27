import * as THREE from 'three';
import { AIR, air } from './air.ts';

/** A small seeded generator, so every load makes the same world. */
export function dice(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** Layered noise that repeats exactly after one tile, in the range 0 to 1. */
export function noiseTile(size: number, cells: number, layers: number, seed: number): Float32Array {
  const out = new Float32Array(size * size), roll = dice(seed);
  let gain = 0.5, total = 0;
  for (let l = 0; l < layers; l++, gain *= 0.5) {
    const n = cells * 2 ** l, grid = Float32Array.from({ length: n * n }, roll);
    total += gain;
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = (y0 % n) * n, r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), c0 = x0 % n, c1 = (x0 + 1) % n;
        const top = grid[r0 + c0]! + (grid[r0 + c1]! - grid[r0 + c0]!) * sx, low = grid[r1 + c0]! + (grid[r1 + c1]! - grid[r1 + c0]!) * sx;
        out[y * size + x]! += (top + (low - top) * sy) * gain;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}

/** What one point of a surface is made of. Colour channels and the rest run 0 to 1. */
export interface Grit { r: number; g: number; b: number; rough: number; /** Height, for bumps. */ high: number; /** How open to the sky: 0 in a crack. */ open: number }
export interface Skin { color: THREE.DataTexture; form: THREE.DataTexture }

function texture(data: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Bakes a surface: colour with its own shading of cracks, and a second picture with slopes and roughness. */
export function bake(size: number, bump: number, at: (x: number, y: number, into: Grit) => void): Skin {
  const color = new Uint8Array(size * size * 4), form = new Uint8Array(size * size * 4), high = new Float32Array(size * size);
  const g: Grit = { r: 0, g: 0, b: 0, rough: 1, high: 0, open: 1 };
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    g.open = 1;
    at(x, y, g);
    high[i] = g.high;
    color[i * 4] = Math.max(0, Math.min(255, g.r * 255)); color[i * 4 + 1] = Math.max(0, Math.min(255, g.g * 255)); color[i * 4 + 2] = Math.max(0, Math.min(255, g.b * 255));
    color[i * 4 + 3] = Math.max(0, Math.min(255, g.open * 255));
    form[i * 4 + 2] = Math.max(10, Math.min(255, g.rough * 255));
    form[i * 4 + 3] = 255;
  }
  const h = (x: number, y: number) => high[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    form[i * 4] = Math.max(0, Math.min(255, 127.5 - (h(x + 1, y) - h(x - 1, y)) * bump * 127.5));
    form[i * 4 + 1] = Math.max(0, Math.min(255, 127.5 - (h(x, y + 1) - h(x, y - 1)) * bump * 127.5));
  }
  return { color: texture(color, size, true), form: texture(form, size, false) };
}

export interface MatterOptions {
  tint?: number;
  /** Tiles of the skin per unit of UV. */
  scale?: [number, number];
  bump?: number;
  /** Multiplies roughness: below 1 is polished. */
  rough?: number;
  metal?: number;
  /** The skin slides along V or U with the walkway: units of UV per world unit. */
  slide?: [number, number];
  /** Mirrors the sky at a flat angle. Only worth its cost on polished things. */
  gloss?: boolean;
  /** Too far away for its bumps or shine to be seen. */
  far?: boolean;
  /** Leaf shadows dance on it. */
  dapple?: boolean;
  /** The geometry carries its own baked light: how open each corner is to the sky. */
  baked?: boolean;
  side?: THREE.Side;
  /** For the cast. The sun hangs behind the castle, so they get what a film crew would add: a soft lamp beside the camera and a hot edge. */
  alive?: boolean;
  /** Paint rubbed off along the edges, down to this colour. Needs the edges baked into the green vertex colour. */
  worn?: number;
  /** A second colour of leather, sewn on where the blue vertex colour is over 0.6. Below that it is dirt. */
  stain?: number;
  /** Knitted in bands of `tint` and `stain`: this many of them over the range of the blue vertex colour. */
  bands?: number;
  /** Shines by itself, in its own colour. */
  glow?: number;
  /** How much sunlight comes through from behind: cloth, paper, ice, thin leather. */
  through?: number;
  /** Less air in front of it than its distance asks for. 1 is honest, 0 is none. */
  air?: number;
  /** Many people at once: their colours by number (the fourth vertex colour), how excited they are, and whether this is a photograph for later. */
  crowd?: { colours: readonly THREE.Color[]; hop: { value: number }; asPhoto: { value: number } };
}

/**
 * How somebody in the audience moves. The third vertex colour says how much of an arm a corner is, and which:
 * 0.5 is the body, 1 the right hand, 0 the left one.
 */
const CROWD = /* glsl */ `
  attribute vec4 aWho, aArms, aJoint; uniform float uHop, uTime; varying vec3 vWho;
  vec3 turned(vec3 p, vec3 by) { float a = length(by); if (a < 0.0001) return p; vec3 n = by / a; return p * cos(a) + cross(n, p) * sin(a) + n * dot(n, p) * (1.0 - cos(a)); }
  void act(inout vec3 p, inout vec3 n) {
    float t = uTime * aWho.w + aWho.y, heat = uHop * aWho.z, wave = 0.5 + 0.5 * sin(t), arm = (color.b - 0.502) * 2.0, slow = uTime * 0.4 + aWho.y * 3.0;
    if (abs(arm) > 0.02) {
      float side = sign(arm);
      vec3 joint = vec3(side * aJoint.x, aJoint.yz), by = (vec3(aArms.x, aArms.yz * side) * wave - vec3(aArms.w * smoothstep(0.35, 1.0, uHop) * aWho.z, 0.0, 0.0)) * abs(arm);
      p = joint + turned(p - joint, by); n = turned(n, by);
    } else if (length(p.xz - vec2(0.0, aJoint.z)) < 0.6) {
      // Heads turn, each in its own time.
      vec3 by = vec3(0.07 * sin(slow * 1.7), 0.34 * sin(slow) * sin(slow * 0.37), 0.05 * sin(slow * 1.3)) * smoothstep(aJoint.y + 0.08, aJoint.y + 0.3, p.y), neck = vec3(0.0, aJoint.y + 0.15, aJoint.z);
      p = neck + turned(p - neck, by); n = turned(n, by);
    }
    // They sway from the hips and lean in.
    float above = max(0.0, p.y - aJoint.w);
    p.x += above * 0.035 * sin(slow * 1.9); p.z += above * (0.025 * sin(slow * 1.4) + 0.1 * heat);
  }`;

/** Leaf shadows, drawn once and moved by the wind. */
let leafShade: THREE.DataTexture | undefined;
function leaves(): THREE.DataTexture {
  if (leafShade) return leafShade;
  const n = noiseTile(128, 5, 3, 77), data = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < n.length; i++) data.fill(Math.max(0, Math.min(255, (n[i]! - 0.4) * 5 * 255)), i * 4, i * 4 + 4);
  return (leafShade = texture(data, 128, false));
}

/**
 * A physically based surface: sunlight with real shadows, light from the sky above and the warm ground below,
 * a sharp highlight and a sky reflection that both grow at a flat angle (Fresnel), and air in front of it all.
 */
export function matter(skin: Skin, o: MatterOptions = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: o.side ?? THREE.FrontSide, vertexColors: !!o.baked });
  const own = {
    uColor: { value: skin.color }, uForm: { value: skin.form }, uTint: { value: new THREE.Color(o.tint ?? 0xffffff) },
    uScale: { value: new THREE.Vector4(...(o.scale ?? [1, 1]), ...(o.slide ?? [0, 0])) },
    uGrain: { value: new THREE.Vector3(o.bump ?? 1, o.rough ?? 1, o.metal ?? 0) },
    ...(o.dapple ? { uLeaves: { value: leaves() } } : {}),
    ...(o.crowd ? { uInks: { value: o.crowd.colours }, uHop: o.crowd.hop, uPhoto: o.crowd.asPhoto } : {}),
    ...(o.stain === undefined ? {} : { uStain: { value: new THREE.Color(o.stain) } }),
    ...(o.alive ? { uWorn: { value: new THREE.Color(o.worn ?? 0) }, uAlive: { value: new THREE.Vector3(o.worn === undefined ? 0 : 1, o.through ?? 0, o.air ?? 1) } } : {}),
  };
  m.userData.tint = own.uTint.value;
  m.fog = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, air, own);
    s.vertexShader = s.vertexShader
      .replace('void main() {', `uniform vec4 uScale; uniform float uAlong; varying vec2 vSkin; varying vec3 vAt;
        ${o.crowd ? CROWD : ''}
        void main() {`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        ${o.crowd ? 'vec3 acted = position; act(acted, objectNormal); vWho = vec3(color.a * 255.0, aWho.xy);' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${o.crowd ? 'transformed = acted;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 placed = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
        #endif
        vAt = (modelMatrix * placed).xyz;
        vSkin = uv * uScale.xy + uScale.zw * uAlong;`);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `${AIR}
        uniform sampler2D uColor, uForm; uniform vec3 uTint, uGrain; varying vec2 vSkin; varying vec3 vAt;
        ${o.dapple ? 'uniform sampler2D uLeaves;' : ''}
        ${o.alive ? 'uniform vec3 uWorn, uAlive;' : ''}
        ${o.stain === undefined ? '' : 'uniform vec3 uStain;'}
        ${o.crowd ? `uniform vec3 uInks[${o.crowd.colours.length}]; uniform float uPhoto; varying vec3 vWho;` : ''}
        void main() {`)
      // Vertex colours carry baked openness, not colour.
      .replace('#include <color_fragment>', '')
      .replace('#include <normal_fragment_maps>', o.far ? 'vec4 skin = texture2D(uColor, vSkin);' : `
        vec4 skin = texture2D(uColor, vSkin); vec3 form = texture2D(uForm, vSkin).rgb;
        // Slopes have to be taken outside the branch.
        vec2 ux = dFdx(vSkin), uy = dFdy(vSkin); vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
        if (uDetail > 0.5) {
          vec3 cy = cross(py, normal), cx = cross(normal, px);
          vec3 t = cy * ux.x + cx * uy.x, b = cy * ux.y + cx * uy.y;
          float k = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-12));
          vec2 slope = (form.rg * 2.0 - 1.0) * uGrain.x;
          normal = normalize(normal + (t * slope.x + b * slope.y) * k);
        }`)
      .replace('#include <opaque_fragment>', `
        vec3 sunV = directionalLights[0].direction;
        float nl = max(dot(normal, sunV), 0.0), shade = nl > 0.002 ? clamp(reflectedLight.directDiffuse.g / nl, 0.0, 1.0) : 0.0;
        ${o.dapple ? 'if (uDetail > 1.5) shade *= mix(1.0, texture2D(uLeaves, vec2(vAt.x + sin(uTime * 0.7) * 0.25, vAt.z - uAlong + sin(uTime * 0.9 + 1.0) * 0.2) * 0.06).r, 0.62);' : ''}
        float open = skin.a;
        #ifdef USE_COLOR
          open *= vColor.r;
        #endif
        vec3 body = skin.rgb * uTint;
        ${o.stain === undefined ? '' : o.bands ? `float band = vColor.b * ${o.bands.toFixed(1)}, soft0 = fwidth(band) + 0.01; body = mix(body, uStain * (0.5 + skin.g), smoothstep(0.25 - soft0, 0.25 + soft0, abs(fract(band) - 0.5)));` : 'float sewn = smoothstep(0.6, 0.64, vColor.b); body = mix(body * (1.0 - min(vColor.b, 0.5) * vec3(0.7, 0.85, 0.95)), uStain * (0.5 + skin.g), sewn);'}
        ${o.crowd ? `
        // Robes come in many colours, and no two of one colour are quite alike. Under the roof there is no sun, only paper windows behind and lanterns in front.
        int ink = int(vWho.x + 0.5); body *= uInks[ink == 0 && vWho.y > 0.5 ? int(vWho.y + 8.5) : ink] * (0.84 + 0.32 * fract(vWho.z * 3.7)); shade = 0.0;` : ''}
        ${o.alive ? `
        // Edges lose their paint first, and unevenly.
        float bare = uAlive.x * smoothstep(0.3, 0.75, vColor.g * (0.4 + skin.g * 0.9)) * 0.8;
        body = mix(body, uWorn, bare);
        shade *= smoothstep(0.05, 0.45, open);` : ''}
        vec3 world = inverseTransformDirection(normal, viewMatrix);
        // Light from everywhere: cool from the sky, warm from the ground, a wash of glow on the side of the sun.
        vec3 around = mix(uBounce, uSkyLight, world.y * 0.5 + 0.5) + uGlow * 0.09 * max(dot(world, uSun) * 0.5 + 0.5, 0.0);
        // The sunlit walkway lights what stands beside it from below: a first bounce of global illumination.
        around += uFloor * (0.5 - 0.5 * world.y) * exp(-max(vAt.y, 0.0) * 0.2);
        around += vec3(1.0, 0.45, 0.14) * uLamp * 0.34 * exp(-abs(vAt.y - 3.6) * 0.5);
        vec3 light = body * (1.0 - uGrain.z * (uDetail > 0.5 ? 1.0 : 0.35)) * (uSunColor * nl * shade / 3.14159 + around * open * open);
        ${o.through && !o.alive ? `
        // Light that has come through from the other side: ice, paper, cloth. Strongest when you look towards the sun.
        vec3 seen = normalize(vAt - uEye);
        light += body * sqrt(body + 0.001) * uSunColor * ${o.through.toFixed(2)} * (max(-dot(normal, sunV) * 0.6 + 0.4, 0.0) * 0.16 + pow(max(dot(seen, uSun), 0.0), 4.0) * 0.22) * open;` : ''}
        ${o.alive ? `
        vec3 lampV = vec3(-0.36, 0.62, 0.7), eyeV = normalize(vViewPosition);
        vec3 lamp = mix(vec3(dot(uSkyLight, vec3(0.3333))), uSkyLight, 0.35) * vec3(1.12, 1.0, 0.92) + uGlow * 0.12;
        float nv0 = max(dot(normal, eyeV), 0.0), soft = max(dot(normal, lampV) * 0.62 + 0.38, 0.0), rim = 1.0 - max(dot(normal, eyeV), 0.0);
        light += body * (1.0 - uGrain.z * 0.75) * lamp * soft * soft * open * 1.5;
        // Sun through thin cloth, and the hot edge.
        light += body * uAlive.y * uSunColor * max(-dot(normal, sunV) * 0.6 + 0.4, 0.0) * 0.16;
        light += (body * 0.65 + 0.06) * uSunColor * rim * rim * rim * smoothstep(-0.35, 0.5, dot(normal, sunV)) * 0.55 * open;` : ''}
        ${o.crowd ? 'light += vec3(1.0, 0.5, 0.18) * (body + 0.05) * (0.5 + uLamp) * (rim * rim * 1.5 + 0.2 * open); if (ink == 5) light = vec3(1.5, 0.62, 0.14) * (0.7 + 0.6 * nv0);' : ''}
        ${o.far ? '' : `
        if (uDetail > 0.5) {
        vec3 toEye = normalize(vViewPosition), h = normalize(sunV + toEye), f0 = mix(vec3(0.04), body, uGrain.z);
        float rough = clamp(form.b * uGrain.y, 0.08, 1.0), a2 = rough * rough * rough * rough;
        float nh = max(dot(normal, h), 0.0), nv = max(dot(normal, toEye), 0.02), d = nh * nh * (a2 - 1.0) + 1.0;
        float glance = 1.0 - max(dot(h, toEye), 0.0), edge = 1.0 - nv; glance *= glance * glance * glance * glance; edge *= edge * edge * edge * edge;
        light += uSunColor * nl * shade * (f0 + (1.0 - f0) * glance) * min(a2 / (3.14159 * d * d) * ${o.alive ? '0.5 / max(mix(2.0 * nl * nv, nl + nv, rough * rough), 0.1)' : '0.25 / max(nl * nv, 0.05)'}, 24.0);
        ${o.alive ? `
        vec3 half2 = normalize(lampV + toEye); float nh2 = max(dot(normal, half2), 0.0), d2 = nh2 * nh2 * (a2 - 1.0) + 1.0;
        light += lamp * f0 * min(a2 / (3.14159 * d2 * d2), 9.0) * 0.5 * open;` : ''}`}
        ${(o.gloss || o.metal) && !o.far ? `
        if (uDetail > ${o.metal ? '0.5' : '1.5'}) {
        vec3 mirror = reflect(normalize(vAt - uEye), world); mirror.y = abs(mirror.y);
        vec3 above = skyAt(mirror);
        ${o.metal ? '// Blue sky in yellow brass would look green, and green only ever means the way out.\n        above = dot(above, vec3(0.3333)) * vec3(1.15, 0.95, 0.85);' : ''}
        light += above * (f0 + (max(vec3(1.0 - rough), f0) - f0) * edge) * open * (1.0 - rough * 0.6);
        }` : ''}
        ${o.far ? '' : '}'}
        ${o.glow ? `light += body * ${o.glow.toFixed(2)};` : ''}
        outgoingLight = film(${o.alive ? 'mix(light, veil(light, vAt), uAlive.z)' : 'veil(light, vAt)'});
        ${o.crowd ? 'if (uPhoto > 0.5) outgoingLight = sqrt(light * 0.25);' : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `matter${!!o.dapple}${!!o.far}${!!o.gloss}${!!o.metal}${!!o.alive}${!!o.crowd}${o.stain !== undefined}${o.bands ?? 0}/${o.glow ?? 0}/${o.alive ? 0 : o.through ?? 0}`;
  return m;
}

/** Lays skin over any shape by looking at it from its three sides, one unit of UV per world unit. */
export function wrapped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  if (!flat.getAttribute('normal')) flat.computeVertexNormals();
  const p = flat.getAttribute('position'), n = flat.getAttribute('normal'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += Math.abs(n.getX(i + k)); y += Math.abs(n.getY(i + k)); z += Math.abs(n.getZ(i + k)); }
    for (let k = i; k < i + 3; k++) {
      const [u, w] = x >= y && x >= z ? [p.getZ(k), p.getY(k)] : y >= z ? [p.getX(k), p.getZ(k)] : [p.getX(k), p.getY(k)];
      uv[k * 2] = u; uv[k * 2 + 1] = w;
    }
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}

/** Bakes how open each corner is to the sky. */
export function shaded(g: THREE.BufferGeometry, open: (x: number, y: number, z: number, ny: number) => number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(Math.max(0, Math.min(1, open(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)))), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let skins: ReturnType<typeof makeSkins> | undefined;
export const getSkins = () => (skins ??= makeSkins());

/** Every surface in the castle, with the wear and dirt of three hundred years. */
function makeSkins() {
  const S = 256, fine = noiseTile(S, 32, 3, 3), soft = noiseTile(S, 4, 4, 5), mid = noiseTile(S, 12, 3, 9);
  const at = (n: Float32Array, x: number, y: number) => n[(y & 255) * S + (x & 255)]!;

  // Cedar planks worn by feet, running along V. One tile is seven boards.
  const planks = bake(512, 7, (x, y, g) => {
    // The grain runs up and back again, so one tile flows into the next.
    const flow = y < 256 ? y : 511 - y;
    const wide = 512 / 7, board = Math.floor(x / wide), u = (x / wide) % 1, joint = (board * 397) % 512;
    const grain = at(fine, Math.floor(x * 1.7 + at(soft, x >> 1, flow >> 2) * 26), Math.floor(flow / 7 + board * 61)), knot = at(mid, x + board * 40, (flow >> 1) + board * 90);
    const gap = step(0, 0.035, Math.min(u, 1 - u)) * step(0, 5, Math.abs(((y - joint + 768) % 512) - 256) < 251 ? 5 : 256 - Math.abs(((y - joint + 768) % 512) - 256));
    const tone = 0.62 + ((board * 37) % 10) * 0.025 + (grain - 0.5) * 0.42 - step(0.62, 0.8, knot) * 0.2, worn = at(soft, x >> 1, y >> 1);
    const nail = Math.min(...[0.2, 0.8].map((k) => Math.hypot((u - k) * wide, ((y - joint - 16 + 1024) % 512)))) < 2.2 ? 0.35 : 1;
    g.r = 0.66 * tone * nail; g.g = 0.5 * tone * nail; g.b = 0.41 * tone * nail;
    g.high = gap * 0.8 + grain * 0.12 + (1 - Math.abs(u * 2 - 1) ** 6) * 0.1; g.open = 0.25 + gap * 0.75;
    g.rough = 0.3 + worn * 0.42 + (1 - gap) * 0.4 - grain * 0.1;
  });

  // Fitted stones, each cut a little differently, with lichen on top.
  const roll = dice(21), cells = 7, seeds = Array.from({ length: cells * cells }, () => [roll(), roll(), roll()] as const);
  const stone = bake(S, 5, (x, y, g) => {
    const px = (x / S) * cells, py = (y / S) * cells, cx = Math.floor(px), cy = Math.floor(py);
    let d1 = 9, d2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells), s = seeds[k]!;
      const d = Math.abs(cx + i + 0.15 + s[0] * 0.7 - px) ** 1.6 + (Math.abs(cy + j + 0.15 + s[1] * 0.7 - py) * 1.25) ** 1.6;
      if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d;
    }
    const seam = step(0.02, 0.2, d2 - d1), n = at(fine, x, y), s = at(soft, x, y), tone = (0.42 + seeds[id]![2] * 0.24) * (0.7 + n * 0.6) * (0.35 + seam * 0.65), lichen = step(0.58, 0.72, s) * seam;
    g.r = lerp(tone * 1.02, 0.62, lichen * 0.5); g.g = lerp(tone * 0.96, 0.52, lichen * 0.5); g.b = lerp(tone * 0.92, 0.34, lichen * 0.5);
    g.high = seam * 0.8 + n * 0.2; g.open = 0.2 + seam * 0.8; g.rough = 0.8 + n * 0.2;
  });

  // Lime plaster with hair cracks and rain streaks.
  const plaster = bake(S, 2.4, (x, y, g) => {
    const n = at(fine, x, y), s = at(soft, x, y), streak = step(0.5, 0.75, at(mid, x * 2, y >> 3)) * 0.18, crack = 1 - step(0, 0.012, Math.abs(at(soft, x + 90, y + 40) - 0.5));
    const tone = 0.86 - s * 0.14 - streak + n * 0.06 - crack * 0.22;
    g.r = tone; g.g = tone * 0.95; g.b = tone * 0.87; g.high = n * 0.3 + s * 0.4 - crack * 0.5; g.open = 1 - crack * 0.4; g.rough = 0.85 + n * 0.15;
  });

  // Rows of round clay tiles: U runs across the rows, V down the slope.
  const tiles = bake(S, 7, (x, y, g) => {
    const u = (x / S) * 4 % 1, v = (y / S) * 4 % 1, n = at(fine, x, y), s = at(soft, x, y), round = Math.sqrt(Math.max(0, 1 - ((u - 0.5) * 2.7) ** 2)), pan = 0.22 * Math.abs(u < 0.5 ? u : 1 - u);
    const lip = step(0, 0.1, v), tone = (0.3 + ((Math.floor((x / S) * 4) * 5 + Math.floor((y / S) * 4) * 3) % 7) * 0.02) * (0.7 + n * 0.6), dust = step(0.55, 0.8, s) * 0.3;
    g.r = lerp(tone * 0.9, 0.55, dust); g.g = lerp(tone * 0.96, 0.47, dust); g.b = lerp(tone * 1.16, 0.42, dust);
    g.high = Math.max(round, pan) * 0.9 + lip * 0.35 - v * 0.25; g.open = (0.35 + 0.65 * Math.max(round, 0.25)) * (0.55 + 0.45 * lip); g.rough = 0.42 + n * 0.3 + dust * 0.5;
  });

  // Charred and oiled timber, grain along V.
  const timber = bake(S, 4, (x, y, g) => {
    const n = at(fine, x * 2 + Math.floor(at(soft, x, y >> 2) * 30), y >> 4), s = at(mid, x, y), crack = step(0.7, 0.8, at(fine, x, (y >> 5) + 60));
    const tone = 0.5 + n * 0.55 - crack * 0.32;
    g.r = tone; g.g = tone * 0.96; g.b = tone * 0.94; g.high = n * 0.6 - crack * 0.6; g.open = 1 - crack * 0.6; g.rough = 0.45 + n * 0.25 + s * 0.2;
  });

  // Hammered brass, tarnished in the hollows.
  const brass = bake(128, 3, (x, y, g) => {
    const s = at(mid, x * 2, y * 2), n = at(fine, x * 2, y * 2), tarnish = step(0.5, 0.75, s);
    g.r = lerp(1, 0.5, tarnish); g.g = lerp(0.76, 0.38, tarnish); g.b = lerp(0.34, 0.22, tarnish); g.high = s * 0.6; g.rough = 0.26 + tarnish * 0.35 + n * 0.12;
  });

  // Gold leaf on armour, cared for: only a little dark in the hollows.
  const gold = bake(128, 1.6, (x, y, g) => {
    const s = at(mid, x * 2, y * 2), n = at(fine, x * 2, y * 2), dull = step(0.55, 0.85, s) * 0.4;
    g.r = 1 - dull * 0.3; g.g = 0.74 - dull * 0.3; g.b = 0.3 - dull * 0.14; g.high = s * 0.4 + n * 0.1; g.rough = 0.3 + dull * 0.4 + n * 0.12;
  });
  // What the cast wears. One tile of each is small, so the thread and the scratches stay fine.
  const cloth = bake(128, 2.2, (x, y, g) => {
    const over = (x >> 2) + (y >> 2) & 1, u = (x % 4) / 3 - 0.5, w = (y % 4) / 3 - 0.5, thread = 1 - (over ? u * u : w * w) * 2.4, n = at(fine, x * 2, y * 2), s = at(soft, x * 2, y * 2);
    g.r = g.g = g.b = 0.62 + thread * 0.16 + n * 0.16 + s * 0.16; g.high = thread * 0.5 + n * 0.2; g.open = 0.8 + thread * 0.2; g.rough = 0.86 + n * 0.14;
  });
  // Lacquer over iron: deep, polished, with fine scratches and dust that settled years ago.
  const lacquer = bake(S, 1.4, (x, y, g) => {
    const s = at(soft, x, y), scratch = Math.max(step(0.76, 0.8, at(fine, x >> 3, y * 2)), step(0.77, 0.81, at(fine, (x + y) * 2, (x - y + 512) >> 3))) * step(0.45, 0.6, s), dust = step(0.55, 0.85, at(mid, x, y)) * 0.12;
    const tone = 0.72 + s * 0.3 + scratch * 0.5 + dust; g.r = tone + dust; g.g = tone + dust * 0.6; g.b = tone; g.high = s * 0.3 - scratch * 0.3; g.rough = 0.2 + s * 0.16 + dust * 1.6 + scratch * 0.3; g.open = 1;
  });
  // Cast iron with rust in the pores.
  const iron = bake(S, 2.6, (x, y, g) => {
    const n = at(fine, x, y), s = at(soft, x, y), pit = step(0.62, 0.78, at(mid, x * 2, y * 2)), rust = step(0.5, 0.8, s) * 0.22, tone = 0.8 + n * 0.3 - pit * 0.25;
    g.r = lerp(tone, 0.95, rust * 0.5); g.g = lerp(tone * 0.97, 0.6, rust * 0.5); g.b = lerp(tone, 0.42, rust * 0.5); g.high = n * 0.35 - pit * 0.6; g.rough = 0.38 + n * 0.2 + rust * 0.6 + pit * 0.2; g.open = 1 - pit * 0.35;
  });
  const leather = bake(S, 3.2, (x, y, g) => {
    const n = at(fine, x, y), m = at(mid, x * 2, y * 2), s = at(soft, x, y), line = 1 - step(0, 0.05, Math.abs(m - 0.5)), tone = 0.8 + s * 0.14 + n * 0.1 - line * 0.05;
    g.r = tone; g.g = tone * 0.98; g.b = tone * 0.96; g.high = n * 0.3 - line * 0.16; g.rough = 0.5 + n * 0.2 + line * 0.2; g.open = 1 - line * 0.25;
  });
  // Smoked deer hide: nearly even, with a soft nap and the odd scar.
  const buckskin = bake(S, 2.4, (x, y, g) => {
    const n = at(fine, x, y), m = at(mid, x * 2, y * 2), s = at(soft, x, y), pore = 1 - step(0, 0.045, Math.abs(m - 0.5)), scar = step(0.79, 0.82, at(fine, (x + y) >> 2, (x - y + 512) * 2)) * step(0.55, 0.7, s), tone = 0.9 + s * 0.16 + (n - 0.5) * 0.05 - pore * 0.02 + scar * 0.08;
    g.r = 0.82 * tone; g.g = 0.64 * tone; g.b = 0.46 * tone; g.high = n * 0.3 - pore * 0.22 - scar * 0.2; g.rough = 0.52 + n * 0.16 + pore * 0.2; g.open = 1 - pore * 0.2;
  });
  // Hair and silk cord: fine lines along V.
  const thread = bake(128, 3, (x, y, g) => {
    const n = at(fine, x * 3, y >> 4), k = at(fine, x * 2 + 40, (y >> 3) + (x >> 3)), tone = 0.62 + n * 0.5; g.r = g.g = g.b = tone; g.high = n * 0.7 + k * 0.2; g.rough = 0.5 + k * 0.3; g.open = 0.7 + n * 0.3;
  });
  // Only the storm needs these two, so they are made when somebody asks.
  let frozen: Skin | undefined, rough: Skin | undefined;
  return {
    planks, stone, plaster, tiles, timber, brass, gold, cloth, lacquer, iron, leather, buckskin, thread,
    /** Old ice: clear and dark inside, white where it has cracked, with frost on top. */
    get ice() {
      return (frozen ??= bake(S, 3, (x, y, g) => {
        const m = at(mid, x, y), s = at(soft, x, y), n = at(fine, x, y), crack = 1 - step(0, 0.035, Math.abs(m - 0.5)), vein = 1 - step(0, 0.02, Math.abs(at(soft, x * 2 + 60, y * 2) - 0.48)), frost = step(0.5, 0.8, s + (n - 0.5) * 0.4);
        const tone = 0.5 + s * 0.25 + crack * 0.3 + vein * 0.22 + frost * 0.4;
        g.r = tone * lerp(0.74, 1, frost); g.g = tone * lerp(0.88, 1, frost); g.b = tone * 1.06; g.high = n * 0.2 * frost + s * 0.7 - crack * 0.4; g.rough = 0.16 + frost * 0.6 + n * 0.1; g.open = 1 - crack * 0.12;
      }));
    },
    /** Black rock, broken and never worn smooth. */
    get rock() {
      return (rough ??= bake(S, 6, (x, y, g) => {
        const m = at(mid, x, y), s = at(soft, x, y), n = at(fine, x, y), ledge = Math.abs(((s * 7 + m * 1.5) % 1) - 0.5) * 2, crack = 1 - step(0, 0.05, Math.abs(m - 0.47)), tone = 0.42 + s * 0.35 + n * 0.28 + ledge * 0.12 - crack * 0.24;
        g.r = tone * 0.98; g.g = tone * 0.98; g.b = tone * 1.05; g.high = ledge * 0.45 + n * 0.3 - crack * 0.6; g.rough = 0.62 + n * 0.25 - ledge * 0.12; g.open = 1 - crack * 0.5;
      }));
    },
  };
}
