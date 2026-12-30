import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air } from './air.ts';
import { NOISE } from './ink.ts';
import { erode } from './land.ts';
import { buildLeaves, type Leaf } from './leaves.ts';
import { END, GAP, GATE_H, GATE_W, LANES, WALL_H, WALL_W } from './layout.ts';
import { bake, dice, matter, noiseTile, shaded, wrapped, type MatterOptions } from './matter.ts';
import { Place, type Look } from './place.ts';
import { block } from './roofs.ts';
import { stormCheerRise } from './timing.ts';

const FRONT = 24, BACK = END - 4, SPANS = 5;
const step = THREE.MathUtils.smoothstep;
/** The banks open out around the giant. Measure each whole bank at its tallest columns. */
export const BANKS = { left: 7.5, right: 14.4, start: 25, full: 72, out: 32 };
type Point = [number, number, number];
type Parts = THREE.BufferGeometry[];

// Cloud shadows spread as they cross the rain. Use the same angles on the sky and the distant slopes.
const shafts = /* glsl */ `
  vec3 beamLight;
  {
    float line = (d.x + d.y * 0.61 + 0.31) / max(0.32, 0.68 - d.y);
    float drift = line * 14.0 - uTime * 0.12;
    float rays = noise2(vec2(drift, 2.0)) * 0.75 + noise2(vec2(drift * 3.73, 4.0)) * 0.25;
    float cut = 1.0 - smoothstep(0.01, 0.35, abs(line));
    float fall = smoothstep(-0.13, 0.21, d.y) * (1.0 - smoothstep(0.18, 0.3, d.y));
    vec3 glow = mix(vec3(1.0, 0.49, 0.17), vec3(0.4, 0.32, 0.94), smoothstep(0.2, 0.66, uLamp));
    beamLight = glow * cut * fall * (0.018 + 0.47 * smoothstep(0.32, 0.8, rays));
  }
`;

const STORM: Look = {
  floor: 0x5c6068,
  hours: [
    { sun: 0xffedd0, sunPower: 3.1, high: 0x587593, highPower: 0.52, low: 0x9eb4d3, lowPower: 0.55, glow: 0xffdda8, glowPower: 0.13,
      sky: 0xa4bce0, skyPower: 0.84, bounce: 0x8997b2, bouncePower: 0.22, thick: 0.0046, lamp: 0.2, tint: 0xe5edff, rim: 0xffdfae, haze: 0xb9b8ba, fire: 0 },
    { sun: 0xc3d6ff, sunPower: 3.5, high: 0x453a73, highPower: 0.34, low: 0xafa5db, lowPower: 0.48, glow: 0x9f92ff, glowPower: 0.24,
      sky: 0x979fda, skyPower: 0.98, bounce: 0x8876ab, bouncePower: 0.24, thick: 0.0062, lamp: 0.6, tint: 0xe3e2ff, rim: 0xb2caff, haze: 0x827fa8, fire: 0.16 },
    { sun: 0xdbcfff, sunPower: 4.9, high: 0x221b51, highPower: 0.2, low: 0x827ac9, lowPower: 0.46, glow: 0xb7a4ff, glowPower: 0.36,
      sky: 0x838ad8, skyPower: 1.02, bounce: 0x7b77b5, bouncePower: 0.2, thick: 0.005, lamp: 1, tint: 0xece6ff, rim: 0xe2deff, haze: 0x6d669d, fire: 1 },
  ],
  motes: { early: ['0.42, 0.54, 0.78', '0.77, 0.82, 0.96'], late: ['1.0, 0.45, 0.08', '0.8, 0.88, 1.0'], fall: [-18, -12] },
  // Two banks of cloud. The lower one cuts into the light coming through the one behind.
  sky: /* glsl */ `
    vec2 wind = vec2(d.x * 5.9 - uTime * 0.04, d.y * 13.5);
    float swell = noise2(wind * 0.51 + 14.0);
    vec2 fold = wind + vec2(swell, 0.7 * swell + 0.26 * noise2(wind * 2.3));
    float billow = noise2(fold * 1.7) * 0.49 + noise2(fold * 3.8) * 0.26 + noise2(fold * 8.3) * 0.125
                 + noise2(fold * 18.4) * 0.06 + n * 0.065;
    float storm = smoothstep(0.2, 1.0, uLamp), night = smoothstep(0.2, 0.66, uLamp);
    float west = 1.0 - smoothstep(0.0, 0.49, abs(d.x + 0.445));
    float shelf = d.y - 0.077 * west + (billow - 0.5) * 0.25 + (swell - 0.5) * 0.11 + storm * 0.04;
    float bank = smoothstep(0.038, 0.13, shelf);
    float edge = 1.0 - smoothstep(0.0, 0.13, abs(shelf - 0.082));
    float sides = smoothstep(0.085, 0.24, abs(d.x));
    vec3 horizon = mix(vec3(0.56, 0.23, 0.076), vec3(0.22, 0.135, 0.45), night);
    vec3 gap = mix(uLow, horizon, 0.27 + 0.73 * west) * (0.7 + 0.73 * west);
    float thin = smoothstep(0.28, 0.74, 1.0 - billow);
    vec3 cloud = uHigh * (0.23 + 1.27 * thin * thin) + uLow * edge * edge * 0.14;
    c = mix(gap, cloud, bank) + horizon * edge * (0.12 + west * 1.16) * (1.0 - bank * 0.9);
    c += vec3(0.45, 0.36, 0.96) * thin * thin * storm * sides * bank * 0.27;
    ${shafts}
    c += beamLight;
    // A fixed peak in each eligible slot keeps even consecutive flashes well apart.
    float slot = floor(uTime / 6.0), beat = mod(uTime, 6.0), chance = hash2(vec2(slot, 71.0));
    float flash = step(0.48, chance) * smoothstep(1.1, 1.36, beat) * (1.0 - smoothstep(1.36, 2.25, beat));
    float reach = 1.0 - smoothstep(0.0, 0.48, abs(d.x - (chance < 0.74 ? -0.29 : 0.29)));
    c += vec3(0.275, 0.26, 0.35) * flash * reach * bank * sides * (0.24 + thin * 0.76);
  `,
};

/** Water fills the shallow parts of the paving. Only the high spots stay rough. */
function paving() {
  const size = 512, roll = dice(712), grain = noiseTile(size, 85, 3, 801), wear = noiseTile(size, 9, 5, 17), pools = noiseTile(size, 5, 4, 61);
  const joints = Array.from({ length: 7 }, () => [0, 0.21 + roll() * 0.14, 0.42 + roll() * 0.16, 0.66 + roll() * 0.15, 1]);
  const stones = Array.from({ length: 28 }, () => 0.89 + roll() * 0.2);
  return bake(size, 2.6, (x, y, g) => {
    const i = y * size + x, n = grain[i]!, a = wear[i]!, pool = pools[i]!, chip = (n - 0.5) * 3 + (a - 0.5) * 5;
    const v = ((y + size + chip) % size) * 7 / size, row = Math.floor(v), seams = joints[row]!, u = (x + chip) / size;
    const col = u < seams[1]! ? 0 : u < seams[2]! ? 1 : u < seams[3]! ? 2 : 3;
    const side = Math.min(u - seams[col]!, seams[col + 1]! - u) * size, end = Math.min(v - row, row + 1 - v) * size / 7;
    const joint = step(Math.min(side, end, (side + end - 4) * 0.72), 0.4, 3.6);
    const crack = (1 - step(Math.abs(a + n * 0.055 - 0.52), 0, 0.023)) * step(pool, 0.49, 0.7);
    const wet = 1 - step(pool + n * 0.13, 0.46, 0.63);
    const frost = step(36 - Math.min(x, size - x) + (a - 0.6) * 91 + (n - 0.5) * 30, 5, 37);
    const stone = (0.31 + (a - 0.5) * 0.11 + (n - 0.5) * 0.13 - wet * 0.032) * stones[4 * row + col]!;
    const tone = stone * (0.46 + 0.54 * joint) * (1 - 0.6 * crack);
    g.r = tone + frost * 0.37; g.g = tone * 1.04 + frost * 0.46; g.b = tone * 1.11 + frost * 0.56;
    g.high = 0.35 * joint + (0.11 * n + 0.25 * a) * (1 - 0.72 * wet) + 0.19 * frost - 0.09 * crack;
    g.open = (0.5 + 0.5 * joint) * (1 - 0.48 * crack);
    g.rough = 0.19 + 0.26 * (1 - wet) + n * 0.09 + 0.32 * frost + 0.28 * (1 - joint);
  });
}

/** Follow the view ray below the wet stone to the reflected height of the fire. */
function wetStone(hop: { value: number }): THREE.Material {
  const m = matter(paving(), { slide: [0, 1 / 13.5], gloss: true, baked: true });
  const compile = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    compile.call(m, shader, renderer);
    shader.uniforms.uHop = hop;
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float uHop;\nvoid main() {')
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (uDetail > 1.5 && abs(vAt.x) > 3.0) {
          vec2 ray = (vAt.xz - uEye.xz) / max(1.0, uEye.y);
          vec2 p = vAt.xz + ray * (2.4 + uHop * 0.18) + (form.rg - 0.5) * 1.45;
          float across = abs(p.x) - 7.0;
          float along = mod(p.y - uAlong - 6.0 + across * abs(ray.y) + 4.5, 9.0) - 4.5;
          vec2 delta = vec2(across, along / (1.0 + abs(ray.y) * 0.32));
          float pool = 1.0 / (1.0 + dot(delta, delta) * 5.4);
          float shine = pool * pool * open * (1.0 - form.b) * (0.39 + 0.12 * uHop);
          outgoingLight += vec3(1.0, 0.46, 0.085) * shine * (1.0 - smoothstep(26.0, 64.0, -p.y));
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key + 'Wet';
  return m;
}

function rockAndIce() {
  const size = 256, fine = noiseTile(size, 44, 3, 21), coarse = noiseTile(size, 6, 5, 113), grain = noiseTile(size, 18, 4, 241);
  const basalt = bake(size, 3, (x, y, g) => {
    const i = y * size + x, a = coarse[i]!, b = grain[i]!, n = fine[i]!;
    const fault = 1 - step(Math.abs(a + n * 0.065 - 0.47), 0, 0.026), ledge = Math.floor((a + b * 0.15) * 8) / 8;
    const tone = 0.15 + ledge * 0.19 + (n - 0.5) * 0.2 + b * 0.07 - fault * 0.08;
    g.r = tone; g.g = tone * 1.04; g.b = tone * 1.13;
    g.high = ledge + b * 0.25 + n * 0.19 - fault * 0.13; g.rough = 0.42 + b * 0.4; g.open = 1 - fault * 0.42;
  });
  const cliff = bake(size, 2.6, (x, y, g) => {
    const i = y * size + x, a = coarse[i]!, b = grain[i]!, n = fine[i]!;
    const rain = grain[(y >> 2) * size + ((3 * x + Math.floor(b * 10)) & 255)]!;
    const split = 1 - step(Math.abs(a * 0.55 + b * 0.32 + n * 0.13 - 0.54), 0, 0.024);
    const wet = step(rain + a * 0.34, 0.58, 0.84);
    const salt = step(a + n * 0.38 + rain * 0.28, 1, 1.23);
    const tone = 0.24 + Math.floor(b * 6) * 0.019 + n * 0.115 - wet * 0.087 - split * 0.046;
    g.r = tone + salt * 0.26; g.g = tone * 1.04 + salt * 0.34; g.b = tone * 1.17 + salt * 0.39;
    g.high = 0.34 * a + 0.34 * b + 0.19 * n - split * 0.09 + rain * 0.09;
    g.rough = 0.64 + 0.14 * b - wet * 0.43; g.open = 1 - 0.34 * split;
  });
  const ice = bake(size, 1.5, (x, y, g) => {
    const i = y * size + x, a = coarse[i]!, n = fine[i]!, stripe = grain[y * size + ((x * 3 + Math.floor(a * 40)) & 255)]!;
    const vein = 1 - step(Math.abs(a + stripe * 0.1 - 0.62), 0, 0.02), milk = step(a + stripe * 0.4, 0.48, 1);
    const bubble = step(n, 0.72, 0.86) * milk, fault = 1 - step(Math.abs(a + n * 0.039 - 0.49), 0, 0.011);
    const white = 0.38 * milk + 0.27 * vein + stripe * 0.13 + n * 0.09 + 0.46 * bubble + 0.25 * fault;
    g.r = 0.21 + white; g.g = 0.46 + white * 0.87; g.b = 0.73 + white * 0.56;
    g.high = stripe * 0.25 + a * 0.6 + vein * 0.12; g.rough = 0.24 + n * 0.2 + milk * 0.23;
  });
  const iron = bake(size, 2, (x, y, g) => {
    const i = y * size + x, n = fine[i]!, dent = grain[i]!, oxide = step(coarse[i]! + n * 0.19, 0.67, 0.89);
    const tone = 0.37 + n * 0.13 + dent * 0.12;
    g.r = tone * 0.9 + oxide * 0.08; g.g = tone - oxide * 0.13; g.b = tone * 1.13 - oxide * 0.26;
    g.high = dent * 0.39 + n * 0.12 - oxide * 0.13; g.rough = 0.29 + n * 0.19 + oxide * 0.23;
  });
  return { basalt, cliff, ice, iron };
}

/** Join uneven courses by their corners. Separate normals keep the fresh breaks sharp. */
function courses(rows: Point[][], light: (x: number, y: number, z: number, up: number) => number): THREE.BufferGeometry {
  const at: number[] = [], count = rows[0]!.length;
  for (let i = 1; i < rows.length; i++) {
    const low = rows[i - 1]!, high = rows[i]!;
    for (let k = 0; k < count; k++) {
      const j = (k + 1) % count;
      at.push(...low[k]!, ...high[k]!, ...low[j]!, ...low[j]!, ...high[k]!, ...high[j]!);
    }
  }
  const base = rows[0]!, top = rows[rows.length - 1]!;
  for (let k = 2; k < count; k++) at.push(...base[0]!, ...base[k - 1]!, ...base[k]!, ...top[0]!, ...top[k]!, ...top[k - 1]!);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  return shaded(wrapped(g), light);
}

/** Stones lose more from their corners than from the middle of a face. */
function cutStone(roll: () => number, w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const light = 0.72 + roll() * 0.28, cut = Math.min(w, h, d) * 0.14;
  const row = (height: number, inset: number): Point[] => {
    const a = w / 2 - inset, b = d / 2 - inset, py = y + height, chip = () => cut * (0.45 + roll());
    return [[x - a + chip(), py, z - b], [x + a - chip(), py, z - b], [x + a, py, z - b + chip()], [x + a, py, z + b - chip()],
      [x + a - chip(), py, z + b], [x - a + chip(), py, z + b], [x - a, py, z + b - chip()], [x - a, py, z - b + chip()]];
  };
  return courses([row(-h / 2, cut * 0.45), row(-h / 2 + cut, 0), row(h / 2 - cut, 0), row(h / 2, cut * 0.65)],
    (_, py, _z, up) => light * (up < -0.2 ? 0.44 : 0.69 + 0.38 * ((py - y) / h + 0.5)));
}

function icicle(x: number, y: number, z: number, r: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, 0.006, h, 5, 1, true).translate(x, y - h / 2, z);
  return shaded(wrapped(g), (_, py) => 0.6 + 0.4 * (y - py) / h);
}

/** The same fractures run all the way up a stack, even where the sea has cut under it. */
function crag(roll: () => number, x: number, z: number, rx: number, rz: number, lean: number, rise: number, layers: [number, number][]): THREE.BufferGeometry {
  const turn = roll() * 2, tone = 0.76 + roll() * 0.24;
  const ribs = Array.from({ length: 8 }, (_, i) => {
    const a = turn + (i + roll() * 0.26) * Math.PI / 4, r = 0.83 + roll() * 0.27;
    return [r * Math.cos(a), r * Math.sin(a), Math.sin(a + turn) * 0.75 + roll() * 0.5] as const;
  });
  const low = layers[0]![0], top = layers[layers.length - 1]![0];
  const rows = layers.map(([y, width]) => {
    const k = (y - low) / (top - low);
    return ribs.map(([a, b, c]): Point => {
      const r = width * (0.94 + 0.12 * roll());
      return [x + a * rx * r + lean * k, y + rise * (c + 0.2 * roll()) * k, z + b * rz * r];
    });
  });
  return courses(rows, (_, y, _z, up) => tone * (up < -0.1 ? 0.42 : 0.45 + 0.48 * step(y, low, top) + 0.22 * up));
}

/** Columns split along the grain. Horizontal breaks leave a dark notch below the lip. */
function stacks(rock: Parts, ice: Parts, side: number, center: number, tall: number): void {
  const roll = dice(598 + side);
  for (let i = 0; i < 18; i++) {
    const outer = i < 8, t = outer ? i - 3.5 : i - 12.5;
    const z = center + t * (outer ? 1.15 : 0.83) + roll() * 0.57;
    const x = (outer ? 18.4 : 16.6) + Math.abs(t) * 0.43 + roll() * 0.84;
    const h = tall - Math.abs(t) * (2.3 + roll() * 1.4) - (outer ? 0 : 3.4 + roll() * 7) + roll() * 2.4;
    const r = outer ? 1.07 + roll() * 0.64 : 0.55 + roll() * 0.53;
    const lean = 0.134 + roll() * 0.047, turn = roll() * 6, shade = 0.74 + roll() * 0.26;
    const ribs = Array.from({ length: 6 }, (_, j) => {
      const a = turn + (j + roll() * 0.13) * Math.PI / 3;
      return [Math.cos(a), Math.sin(a), roll() * 0.52 + Math.sin(a + turn) * 0.5] as const;
    });
    const low = Math.min(-6, h - 5), split = low + (h - low) * (0.33 + roll() * 0.44);
    const row = (y: number, width: number): Point[] => ribs.map(([a, b, c]) => {
      const rad = r * (width + roll() * 0.09);
      return [side * (x + lean * (10 - y)) + a * rad, y + r * c, z + b * rad + 0.03 * y];
    });
    const rows = [row(-30, 1.64), row(low, 0.97), row(split - 0.62, 1.08), row(split, 0.87),
      row(split + 0.16, 1), row(h - 0.52, 1.03), row(h, 0.81), row(h + 0.14, 0.64)];
    const g = courses(rows, (px, py, pz, up) => {
      const inset = (Math.abs(px) - x - lean * (10 - py) - (pz - z - py * 0.03) * 0.5) / r;
      return shade * (0.87 - 0.48 * step(inset, -0.6, 0.73)) * (up < -0.24 ? 0.48 : 1);
    });
    const color = g.getAttribute('color');
    for (let j = 0; j < color.count; j++) {
      const band = Math.floor(j / 36);
      if (band === 3) color.setX(j, color.getX(j) * 0.43);
      color.setY(j, band >= 6 ? 1 : band === 2 ? 0.48 : 0);
    }
    rock.push(g);
    if (!outer && h > -1) {
      const [px, py, pz] = rows[5]!.reduce((a, b) => side * a[0] < side * b[0] ? a : b);
      for (let j = -2; j <= 2; j++) ice.push(icicle(px + side * (0.04 + 0.054 * Math.abs(j)), py + 0.11,
        pz + j * 0.12, 0.067 + 0.013 * j, (1.7 - Math.abs(j) * 0.57) * (0.73 + 0.41 * Math.sin(i * 63 + j * 4))));
    }
  }
}

/** A split headland on each bank. The glacier ends in a shelf above the black columns. */
function pass(rock: Parts, ice: Parts): void {
  const roll = dice(213);
  for (const s of [-1, 1]) {
    const left = s < 0, pillar = left ? -BANKS.left : -BANKS.right, face = left ? -12 : -18.5, tall = left ? 12.5 : 10.2;
    stacks(rock, ice, s, pillar, tall);
    const lip = left ? 2.9 : 1.3;
    rock.push(crag(roll, s * 25, face, 5.6, 4.8, -s * 0.8, 1.5, [[-21, 0.94], [-3, 0.72], [lip, 0.91]]));
    for (let i = -4; i <= 4; i++) {
      const h = lip + 1 + 3 * Math.cos(i * 0.51) + roll() * 3, z = face + i * 1.08;
      const x = s * (24 + roll() * 2.1 + Math.abs(i)), r = 1.9 + roll();
      ice.push(crag(roll, x, z, r, 1.08, s * (1 + roll() * 3), 1.7, [[-12, 1.22], [lip, 1.05], [h - 2, 0.87], [h, 0.51]]));
    }
    for (let i = 0; i < 19; i++) {
      const x = s * (13.7 + roll() * 5.7), z = pillar + roll() * 12 - 6, r = 0.35 + roll() ** 2 * 1.52;
      const rubble = crag(roll, x, z, r, r * 0.72, roll() - 0.5, r * 0.6,
        [[-10, 1.45], [-6.7, 1.06], [-6 + r * 1.46, 0.61]]);
      (i % 4 ? rock : ice).push(rubble);
    }
    // Broken blocks lean out over the sea. Each has a snow cap and its own curtain of meltwater.
    for (let i = -4; i <= 4; i++) {
      const z = face + i * 1.26, x = 20.4 + Math.abs(i) * 0.71 + roll() * 1.3;
      const y = lip - 1.8 + roll() * 1.46, h = y + 1.6 + roll() * 3.3;
      ice.push(crag(roll, s * x, z, 2.56, 1.44, s * (roll() - 0.68) * 1.5, 0.85,
        [[y, 0.87], [y + 0.54, 1.06], [h - 0.35, 0.91], [h, 0.77]]));
      const run = 1.6 + roll() * 3.2;
      for (let j = -4; j <= 4; j++) {
        const length = (0.17 + roll() ** 2 * 0.9) * run;
        ice.push(icicle(s * (x - 1.96 + roll() * 0.64), y + 0.8, z + j * 0.16, 0.083 + length * 0.058, length + 0.6));
      }
    }
  }
}

/** Three watersheds share a rain map. Give most of the samples to the view down the bridge. */
function mountains(): THREE.Mesh {
  const n = 144, rows = 42, high = noiseTile(n, 11, 5, 613);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, ridge = 1 - Math.abs(2 * high[i]! - 1), k = (y % 48) / rows;
    const profile = Math.max(0, 1 - Math.abs(k - 0.28) * 1.55);
    high[i] = (0.51 + ridge ** 3 * 0.49) * profile;
  }
  const wet = erode(high, 12500, n), parts: Parts = [];
  for (let layer = 0; layer < 3; layer++) {
    const depth = [115, 186, 321][layer]!, g = new THREE.PlaneGeometry(1, 1, n - 1, rows);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let j = 0; j <= rows; j++) for (let x = 0; x < n; x++) {
      const i = j * n + x, index = i + layer * n * 48;
      const t = x / (n - 1) * 2 - 1, a = Math.abs(t), across = t * (0.62 + 1.15 * a * a);
      const saddle = step(Math.abs(across), 0.046, 0.27), k = j / rows;
      const gap = 1 - step(Math.abs(across + 0.48), 0.03, 0.24);
      const top = 0.232 + layer * 0.065 + 0.04 * Math.sin(19 * across + layer * 1.4) - gap * 0.12;
      const h = high[index]!, y = h * (top * saddle + 0.13) - 0.136 - k * (0.21 - 0.061 * layer);
      p.setXYZ(i, depth * (across + (h - 0.5) * 0.026), depth * y, depth * (-1.18 + k * 0.49));
      uv.setXY(i, Math.min(1, wet[index]! / 23), h);
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.ShaderMaterial({
    uniforms: { ...air },
    vertexShader: `varying vec3 vAt, vSlope; varying vec2 vRain;
      void main() {
        vAt = position; vSlope = normal; vRain = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `${AIR}${NOISE}
      varying vec3 vAt, vSlope; varying vec2 vRain;
      void main() {
        vec3 n = normalize(vSlope), d = normalize(vAt - uEye);
        vec2 st = vec2(vAt.x + vAt.z * 0.4, vAt.y * 0.49) * 0.69;
        float grit = noise2(st) * 0.64 + noise2(st * 3.7) * 0.36 - 0.5;
        vec3 face = normalize(cross(dFdx(vAt), dFdy(vAt)));
        n = normalize(mix(n, face, 0.39) + vec3(grit * 0.84, grit * 0.48, 0.0));
        float ice = smoothstep(0.08, 0.52, vRain.x + grit * 0.18);
        float snow = smoothstep(0.77, 1.05, n.y + vRain.y * 0.62 + grit * 0.64);
        float sun = max(dot(n, vec3(-0.85, 0.42, -0.29)), 0.0);
        vec3 rock = vec3(0.027, 0.039, 0.078) * (1.0 + grit);
        vec3 body = mix(mix(rock, vec3(0.14, 0.34, 0.61), ice), vec3(0.69, 0.78, 0.9), snow);
        float day = 1.0 - smoothstep(0.2, 0.64, uLamp);
        vec3 beam = mix(uSunColor * 0.17, vec3(1.14, 0.55, 0.19), day);
        vec3 light = body * (uSkyLight * (0.13 + 0.26 * n.y) + beam * sun) * (1.0 - vRain.x * 0.62);
        vec3 mist = skyAt(vec3(d.x, max(d.y * 0.54, 0.045), d.z)) * vec3(0.58, 0.72, 0.95);
        float west = 1.0 - smoothstep(0.012, 0.38, abs(d.x + 0.42));
        mist += vec3(0.52, 0.155, 0.02) * west * day;
        float haze = 1.0 - exp(vAt.z * uThick * (0.32 + 0.81 * exp(-max(vAt.y, 0.0) * 0.086)));
        ${shafts}
        light = mix(light, mist, haze) + beamLight * smoothstep(67.0, 208.0, -vAt.z);
        gl_FragColor = vec4(film(light), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 7;
  return mesh;
}

function floes(ice: Parts): void {
  const roll = dice(87);
  for (const s of [-1, 1]) {
    // The smaller pieces have broken off the seaward face.
    for (let i = 0; i < 15; i++) {
      const x = s * (22 + roll() * 76), z = -81 - roll() * 48, r = 2 + roll() * 8, h = -11 + r * (1.04 + roll() * 0.87);
      // Keep even the widest floe behind the shoulders.
      const back = Math.abs(x) > 42 + r * 2 ? z : Math.min(z, END - 30 - r * 1.4);
      ice.push(crag(roll, x, back, r, r * 0.84, s * (roll() - 0.58) * r, r * 0.63, [[-31, 1.3], [h - 6, 1], [h, 0.62]]));
    }
  }
}

/** Short wind waves break across the long swell. Foam trails away downwind. */
function sea(skin: ReturnType<typeof bake>): THREE.Mesh {
  const g = mergeGeometries([-1, 1].map((s) => {
    const half = new THREE.PlaneGeometry(1, 1, 41, 60).rotateX(-Math.PI / 2), p = half.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * s + 0.5, v = 0.5 - p.getZ(i);
      p.setXYZ(i, s * (6.52 + 32 * u + 164 * u ** 4), -6.6, 10 - 68 * v - 106 * v ** 4);
    }
    return half;
  }));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...air, uChop: { value: skin.form } },
    vertexShader: /* glsl */ `
      uniform float uTime, uAlong; varying vec3 vAt, vSlope; varying float vCrest;
      void main() {
        vAt = position;
        float z = (vAt.z - mod(uAlong, 27.0)) * 0.23271057;
        float a = vAt.x * 0.39 + 2.0 * z - 1.85 * uTime, b = vAt.x * 0.64 - z - 1.37 * uTime;
        vCrest = sin(a) + sin(b) * 0.61;
        vAt.y += vCrest * 0.83;
        vSlope = vec3(-0.32 * (cos(a) + cos(b)), 1.0, -0.39 * cos(a) + 0.12 * cos(b));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: /* glsl */ `${AIR}
      uniform sampler2D uChop;
      varying vec3 vAt, vSlope; varying float vCrest;
      void main() {
        float x = abs(vAt.x), z = vAt.z - mod(uAlong, 27.0);
        vec2 q = vec2(vAt.x * 0.068, z / 9.0) - vec2(uTime * 0.083, uTime * 0.048);
        vec3 ripples = texture2D(uChop, q).rgb;
        vec3 spray = texture2D(uChop, q * 2.0 + 0.14 * ripples.rg - uTime * 0.07).rgb;
        float wash = ripples.b + spray.g * 0.44 - 0.62;
        float gap = mod(z - (vAt.x < 0.0 ? 16.5 : 9.6) + 13.5, 27.0) - 13.5;
        float reef = length(vec2((x - 20.2) * 0.87, gap * 0.81)) - 4.9;
        float surge = min(reef, x - 7.0) + wash * 3.4 - vCrest * 0.68;
        float foam = 1.0 - smoothstep(0.46, 2.32, surge + spray.r);
        float wake = 1.0 - smoothstep(0.12, 0.54, abs(surge - 2.32));
        float cap = smoothstep(1.25, 1.72, vCrest + wash * 1.7 + foam * 0.91);
        vec3 n = normalize(vSlope + vec3((ripples.r + spray.g - 1.0) * 0.58, 0.0, (spray.r + ripples.g - 1.0) * 0.57));
        vec3 d = normalize(vAt - uEye), mirror = reflect(d, n);
        float rim = 1.0 - max(dot(n, -d), 0.0);
        vec3 water = uSkyLight * vec3(0.009, 0.066, 0.13) * (0.74 + wash + vCrest * 0.36);
        water += skyAt(mirror) * (0.048 + rim * rim * rim * 0.37) * smoothstep(-1.0, 4.0, surge);
        vec3 light = mix(water, uSkyLight * vec3(0.66, 0.85, 1.0), max(cap, foam * (0.56 + wash) + wake * 0.19));
        float sun = max(0.0, dot(mirror, uSun));
        light += vec3(0.84, 0.39, 0.085) * (1.0 - smoothstep(0.2, 0.61, uLamp)) * pow(sun, 51.0);
        gl_FragColor = vec4(film(veil(light, vAt)), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 6;
  return mesh;
}

/** One span goes a little beyond the end of the bridge. It sinks into the spray before it wraps. */
const sink = /* glsl */ `
  float endZ = modelMatrix[3].z + instanceMatrix[3].z + position.z;
  transformed.y -= smoothstep(65.0, 84.0, -endZ) * 62.0;
`;

function repeat(parts: Parts, m: THREE.Material, order: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts), m, SPANS), shift = new THREE.Matrix4();
  for (let i = 0; i < SPANS; i++) mesh.setMatrixAt(i, shift.makeTranslation(0, 0, FRONT - GAP * i));
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}

function sliding(skin: ReturnType<typeof bake>, options: MatterOptions, coat = '', bounce = ''): THREE.Material {
  // Both rock and hanging ice travel as one piece. The rails keep their old path.
  const move = options.far ? sink + `
    float bank = position.x < 0.0 ? ${BANKS.left} : ${BANKS.right};
    float along = bank - modelMatrix[3].z - instanceMatrix[3].z;
    transformed.x += sign(position.x) * ${BANKS.out.toFixed(1)} * smoothstep(${BANKS.start.toFixed(1)}, ${BANKS.full.toFixed(1)}, along);
  ` : sink;
  const m = matter(skin, { ...options, baked: true }), compile = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    compile.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + move);
    shader.fragmentShader = shader.fragmentShader
      .replace('vec3 around =', coat + '\nvec3 around =')
      .replace('outgoingLight = film(', bounce + '\noutgoingLight = film(');
  };
  m.customProgramCacheKey = () => key + 'Span' + coat + bounce;
  return m;
}

function basalt(skin: ReturnType<typeof bake>): THREE.Material {
  return sliding(skin, { scale: [0.21, 0.103], far: true }, /* glsl */ `
    float tidemark = 1.0 - smoothstep(0.1, 0.9, abs(vAt.y + 5.1 - 3.0 * skin.g));
    body = mix(body, vec3(0.24, 0.32, 0.43), tidemark * 0.74);
    float frost = smoothstep(0.22, 0.64, world.y + skin.g * 1.3) * vColor.g;
    open = mix(open, 1.0, frost);
    body = mix(body, vec3(0.55, 0.69, 0.84), frost);
    shade *= open;
  `, /* glsl */ `
    vec3 form = texture2D(uForm, vSkin).rgb;
    float sea = max(0.0, dot(world, vec3(-sign(vAt.x) * 0.92, -0.43, -0.13)) + (form.r - 0.5) * 0.42);
    float rim = 1.0 - abs(dot(world, normalize(vAt - uEye)));
    light *= 0.43 + 0.72 * sea + frost * 0.51;
    float lowSun = (1.0 - smoothstep(0.2, 0.6, uLamp)) * smoothstep(0.0, 9.0, vAt.y);
    light += vec3(0.52, 0.21, 0.061) * lowSun * open * rim * rim * (0.3 + world.y * 0.3);
    light += vec3(0.27, 0.45, 0.69) * open * (body * sea * sea + rim * rim * (0.8 - form.b) * 0.47);
  `);
}

function blueIce(skin: ReturnType<typeof bake>): THREE.Material {
  return sliding(skin, { scale: [0.2, 0.077], far: true, through: 0.46 }, /* glsl */ `
    float dust = smoothstep(0.56, 0.92, world.y + skin.r * 0.54);
    body *= vec3(0.43, 0.59, 0.94);
    body = mix(body, vec3(0.73, 0.83, 0.96), dust);
    shade *= open;
    open *= 0.84;
  `, /* glsl */ `
    float grazing = 1.0 - abs(dot(seen, world));
    float edge = grazing * grazing * open;
    light += vec3(0.17, 0.43, 0.72) * edge * (0.42 + skin.r);
    light += vec3(0.63, 0.31, 0.115) * edge * max(0.0, dot(seen, uSun)) * (1.0 - smoothstep(0.2, 0.6, uLamp));
  `);
}

/** The wind blows through gaps in the coping. A chain still joins every pair of posts. */
function parapet(stone: Parts, iron: Parts, coals: Parts, flames: Parts): void {
  const roll = dice(1337);
  const link = new THREE.TorusGeometry(0.15, 0.045, 4, 10).rotateZ(Math.PI / 10), p = link.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * 0.14);
  link.rotateY(Math.PI / 2);
  const pitch = GAP / 6;
  for (const s of [-1, 1]) {
    const heights = Array.from({ length: 6 }, () => 1.32 + roll() * 0.24);
    for (let i = 0; i < 6; i++) {
      const x = s * 7, z = -i * pitch, high = heights[i]!, next = heights[(i + 1) % 6]!, sag = 0.39 + roll() * 0.21;
      let used = 0;
      for (let j = 0; j < 3; j++) {
        const d = j === 2 ? pitch - used : 1.26 + roll() * 0.48, h = 0.21 + roll() * 0.48;
        const a = z - used - d / 2;
        stone.push(cutStone(roll, 0.7 + roll() * 0.14, h + 0.1, d - 0.03, x, h / 2 - 0.05, a));
        if (h > 0.44 && roll() < 0.67) stone.push(cutStone(roll, 0.87, 0.17, d, x, h + 0.075, a));
        used += d;
      }
      // Alternate the plane of each link and follow the slope of the hanging chain.
      for (let j = 0; j < 10; j++) {
        const k = (j + 0.5) / 10, y = high + (next - high) * k - sag * 4 * k * (1 - k);
        const angle = Math.atan((next - high + sag * 4 * (2 * k - 1)) / pitch);
        const ring = link.clone().rotateZ(0.26 + (j % 2) * Math.PI / 2 + roll() * 0.17).rotateX(angle);
        iron.push(shaded(wrapped(ring.translate(x, y, z - k * pitch)), (_, py) => 0.78 + (py - y)));
      }
      const post = (top: number, foot: number, h: number, y: number) => {
        const g = new THREE.CylinderGeometry(top, foot, h, 8).rotateY(roll() * 0.35);
        iron.push(shaded(wrapped(g.translate(x, y, z)), (_, py, _z, up) => up < -0.5 ? 0.35 : 0.64 + (py - y) / h * 0.54));
      };
      post(0.126, 0.19, high + 0.16, high / 2 + 0.08);
      post(0.2, 0.23, 0.14, high - 0.14);
      post(0.21, 0.22, 0.1, high + 0.14);
      if (i % 2) { post(0.07, 0.18, 0.19, high + 0.26); continue; }
      const y = high + 0.54, r = 0.47 + roll() * 0.08;
      post(r, 0.18, 0.36, y - 0.18);
      post(r + 0.036, r + 0.025, 0.074, y);
      coals.push(new THREE.SphereGeometry(r * 0.94, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.28, 1).translate(x, y + 0.03, z));
      flames.push(new THREE.PlaneGeometry(1.38, 3.7).rotateY(-s * 0.32).translate(x, y + 0.4, z + 0.1));
    }
  }
}

/** Frozen tussocks rooted in the joints along the edge of the bridge, pressed flat by the wind. */
function tussocks(): THREE.Mesh {
  const roll = dice(4127), tufts: Leaf[] = [];
  const bunch = Array.from({ length: 26 }, () => [roll() < 0.5 ? -1 : 1, roll() * GAP, 2 + Math.floor(roll() * 5)] as const);
  for (let span = 0; span < 4; span++) for (const [s, along, many] of bunch) for (let k = 0; k < many; k++) {
    const x = s * (6.62 + ((k * 0.37 + along) % 1) * 0.8), size = 0.62 + ((k * 0.61 + along * 1.7) % 1) * 0.66;
    tufts.push({ x, y: -0.04, z: FRONT - span * GAP - along - k * 0.24, size, tone: (k * 0.43 + along) % 1, nx: -s * 0.3, ny: 0.95, nz: 0.1, deep: 0 });
  }
  const mesh = buildLeaves(tufts, 0x4c3d36, 0xc9b994, true), m = mesh.material as THREE.ShaderMaterial;
  // A harder wind than in the castle, blowing one way. Far tufts shrink into the spray before the pattern starts again.
  m.vertexShader = m.vertexShader.replace('gust * 0.34 + shake * 0.05', '0.34 + gust * 0.42 + shake * 0.09')
    .replace('vec2 q = position.xy;', 'vec2 q = position.xy * smoothstep(-58.0, -46.0, root.z);');
  mesh.renderOrder = 4.5;
  return mesh;
}

function fire(hop: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...air, uHop: hop },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vSeed;
      void main() {
        vec3 transformed = position;
        ${sink}
        vUv = uv; vSeed = floor(position.z + 0.5) + sign(position.x) * 4.0;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
      }`,
    fragmentShader: /* glsl */ `${NOISE}
      uniform float uLamp, uTime, uHop;
      varying vec2 vUv; varying float vSeed;
      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 1.38, vUv.y * 3.7 - 1.45);
        float t = uTime * 3.3 + vSeed;
        float gust = 0.89 + uHop * 0.37 + 0.09 * sin(t * 1.65);
        float h = p.y / gust, x = p.x - h * (0.13 + 0.08 * sin(t + 5.0 * h));
        float f = noise2(vec2(x * 7.0 + vSeed, h * 2.2 - t));
        float wick = abs(x + 0.19 * (f - 0.5)) * 2.2 + h * 0.68 + 0.56 * f;
        float flame = (1.0 - smoothstep(0.84, 1.06, wick)) * smoothstep(-0.02, 0.12, h);
        float halo = exp(-dot(p - vec2(0.0, 0.24), p - vec2(0.0, 0.24)) * 2.9);
        vec3 gold = mix(vec3(1.0, 0.48, 0.08), vec3(1.0, 0.92, 0.64), 1.0 - smoothstep(0.45, 0.82, wick));
        float fade = 1.0 - smoothstep(0.44, 0.69, abs(p.x));
        gl_FragColor = vec4(gold * flame + vec3(1.0, 0.5, 0.12) * halo * (0.27 + uLamp * 0.18), fade);
      }`,
  });
}

/** One hanging bank of sea fog, and veils of driven rain further back. */
function squall(): THREE.Mesh {
  const cards: Parts = [];
  for (const [z, w, h, y] of [[-77, 168, 19, -1], [-120, 268, 32, 4], [-202, 430, 53, 15]] as const) {
    cards.push(new THREE.PlaneGeometry(w, h).translate(0, y, z));
  }
  for (const s of [-1, 1]) for (const z of [-66, -105]) {
    cards.push(new THREE.PlaneGeometry(44, 61).translate(s * (z === -66 ? 39 : 53), 12, z));
  }
  const mist = new THREE.Mesh(mergeGeometries(cards), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air },
    vertexShader: `varying vec3 vAt; varying vec2 vUv; varying float vRain;
      void main() {
        vUv = uv; vAt = position;
        vRain = position.z == -66.0 || position.z == -105.0 ? 1.0 : 0.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `${AIR}${NOISE}
      varying vec3 vAt; varying vec2 vUv; varying float vRain;
      void main() {
        bool rain = vRain > 0.5;
        float wind = vAt.x - uTime * 1.8 + vAt.z;
        vec2 q = rain ? vec2((wind + vAt.y * 0.31) * 0.13, vAt.y * 0.014) : vec2(wind * 0.058, vUv.y * 3.0);
        float n = noise2(q) * 0.66 + noise2(q * vec2(4.8, 2.9)) * 0.34;
        vec2 rim = 1.0 - smoothstep(vec2(0.32, 0.22), vec2(0.5), abs(vUv - 0.5));
        float fog = smoothstep(0.23, 0.86, n) * (rain ? 0.21 + uLamp * 0.26 : 0.85);
        vec3 light = skyAt(normalize(vec3(vAt.x - uEye.x, 4.0, vAt.z - uEye.z)));
        gl_FragColor = vec4(film(light + uSkyLight * 0.15), fog * rim.x * rim.y);
        #include <colorspace_fragment>
      }`,
  }));
  mist.renderOrder = 10.5;
  return mist;
}

/** Use the shared particles and their stillness switch. Hail falls past the sparks rising from the bowls. */
function rain(points: THREE.Points, motes: Look['motes']): void {
  const material = points.material as THREE.ShaderMaterial, p = points.geometry.getAttribute('position'), seed = points.geometry.getAttribute('aSeed');
  const roll = dice(177);
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, (i % 2 ? 1 : -1) * (1 + roll() * 18), roll() * 18, roll() * 81);
    seed.setX(i, roll());
  }
  material.uniforms.uRun = air.uAlong;
  material.vertexShader = /* glsl */ `
    attribute float aSeed; uniform float uTime, uFire, uDrop, uAlong, uRun, uScale;
    varying float vSeed, vSpark, vAlpha;
    void main() {
      float side = sign(position.x), speed = (0.8 + aSeed * 0.5);
      float t = uDrop * speed;
      vec3 p = vec3(side * (6.75 + mod(abs(position.x) - side * t * 0.31, 18.0)),
                    mod(position.y + t, 18.0), mod(position.z + uAlong, 81.0) - 76.0);
      vSeed = aSeed;
      vSpark = step(0.7, uFire) * step(aSeed, 0.27);
      vAlpha = smoothstep(6.75, 7.65, abs(p.x)) * (1.0 - smoothstep(22.0, 24.75, abs(p.x)));
      if (vSpark > 0.5) {
        float k = fract(uTime * speed + position.y);
        p = vec3(side * 7.0 + k * 0.46, 2.3 + k * (1.5 + aSeed * 7.0),
                 mod(105.0 + uRun - floor(position.z / 6.75) * 9.0, 108.0) - 81.0);
        vAlpha = sin(k * 3.14159) * smoothstep(0.7, 1.0, uFire);
      }
      vec4 v = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = clamp(uScale * mix(0.69, 0.106, smoothstep(0.44, 1.0, uFire)) * speed / max(1.0, -v.z), 1.6, 46.0);
      gl_Position = projectionMatrix * v;
    }`;
  material.fragmentShader = /* glsl */ `
    uniform float uFire; varying float vSeed, vSpark, vAlpha;
    void main() {
      vec2 q = gl_PointCoord - 0.5;
      float hail = smoothstep(0.44, 0.96, uFire);
      float streak = length(vec2((q.x - q.y * 0.31) * 9.0, q.y));
      float a = 1.0 - smoothstep(0.16, 0.48, mix(streak, length(q), hail));
      vec3 drop = mix(vec3(${motes.early[0]}), vec3(${motes.early[1]}), vSeed);
      vec3 late = mix(vec3(${motes.late[1]}), vec3(${motes.late[0]}), vSpark);
      gl_FragColor = vec4(mix(drop, late, hail), a * vAlpha * (0.4 + 0.53 * hail));
      #include <colorspace_fragment>
    }`;
  points.renderOrder = 13;
}

/** Each fork is a narrow white core with violet light dying away on either side. */
function lightning(side: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const roll = dice(179 + side), at: number[] = [], colors: number[] = [], index: number[] = [];
  const fork = (x: number, y: number, count: number, drift: number, width: number) => {
    for (let i = 0; i <= count; i++) {
      const start = at.length / 3, k = i / count, r = width * (1.2 - k * 0.96), light = step(k, 0, 0.14) * (1 - k * k);
      for (const a of [-13, -1.5, -0.85, 0.85, 1.5, 13]) {
        at.push(side * (x + a * r), y, -119);
        if (Math.abs(a) < 1) colors.push(light * 0.87, light * 0.85, light);
        else if (Math.abs(a) < 2) colors.push(light * 0.012, light * 0.009, light * 0.046);
        else colors.push(0, 0, 0);
      }
      if (i) for (let j = start; j < start + 5; j++) index.push(j - 6, j, j + 1, j - 6, j + 1, j - 5);
      x = Math.max(18, x + drift + (roll() - 0.5) * 3.6);
      y -= 0.6 + roll() * 1.18;
    }
  };
  const root = side < 0 ? 31 : 37;
  fork(root, 46, 35, -0.15, 0.105);
  // Branch from points on the channel itself.
  for (const i of [9, 16, 20]) fork(side * at[18 * i + 6]!, at[18 * i + 7]!, 10 + (i % 8), i === 16 ? -0.87 : 1.15, 0.052);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  mesh.material.forceSinglePass = true;
  mesh.visible = false;
  mesh.renderOrder = 11;
  return mesh;
}

/** Long wings bent back in the wind, with a short fan of tail feathers. */
function bird(): THREE.BufferGeometry {
  const at: number[] = [];
  for (const s of [-1, 1]) {
    const wing = [[0, 0, 0.32, -0.33], [0.54, 0.2, 0.4, -0.19], [0.87, 0.17, 0.31, -0.14], [1.25, 0.06, 0.09, -0.21], [1.62, -0.16, -0.32, -0.38]] as const;
    for (let i = 1; i < wing.length; i++) {
      const [x, y, front, back] = wing[i - 1]!, [a, b, f, t] = wing[i]!;
      at.push(s * x, y, front, s * a, b, f, s * a, b - 0.07, t, s * x, y, front, s * a, b - 0.07, t, s * x, y - 0.07, back);
    }
    at.push(0, 0, -0.16, s * 0.23, 0.09, -0.7, 0, 0.04, -0.61);
  }
  const wings = new THREE.BufferGeometry();
  wings.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  const body = new THREE.SphereGeometry(1, 7, 5).scale(0.14, 0.13, 0.53);
  const head = new THREE.SphereGeometry(0.11, 6, 4).translate(0, 0.055, 0.47);
  return mergeGeometries([wings, body, head].map((g) => shaded(wrapped(g), () => 0.84)));
}

/** Leave a solid core behind the split faces, so no daylight shows between the stones. */
function gate(): Parts {
  const rock: Parts = [], iron: Parts = [], ice: Parts = [], roll = dice(92);
  const edges = [-WALL_W / 2, ...LANES.flatMap((x) => [x - GATE_W / 2, x + GATE_W / 2]), WALL_W / 2];
  for (let i = 0; i < edges.length; i += 2) {
    const w = edges[i + 1]! - edges[i]!, x = edges[i]! + w / 2;
    rock.push(block(w, GATE_H, 0.6, x, GATE_H / 2, -0.7, 0.5, 0.52));
    for (let j = 0; j < 5; j++) {
      const h = GATE_H / 5;
      rock.push(cutStone(roll, w - 0.012, h - 0.009, 0.52, x, (j + 0.5) * h, -0.25 + roll() * 0.026));
    }
    // The straps turn the corners inside the jambs. Keep even the rings behind the open gate frame.
    for (const y of [0.38, 2.71, 3.51]) {
      iron.push(block(w - 0.005, 0.2, 0.51, x, y, -0.175, 0.44, 0.96));
      for (const s of [-1, 1]) {
        const rivet = new THREE.CylinderGeometry(0.045, 0.069, 0.062, 6).rotateX(Math.PI / 2);
        iron.push(shaded(wrapped(rivet.translate(x + s * (w / 2 - 0.14), y, 0.105)), () => 0.94));
      }
    }
    const radius = Math.min(0.36, w * 0.31);
    iron.push(block(0.22, 0.21, 0.2, x, 2.7, 0.092, 0.58));
    iron.push(shaded(wrapped(new THREE.TorusGeometry(radius, 0.057, 7, 20).translate(x, 2.66 - radius, 0.138)), (_, y) => y > 2.54 ? 0.56 : 1));
    // Thin seams of frozen runoff on the windward edges.
    for (const s of [-1, 1]) {
      const side = x + s * (w / 2 - 0.094);
      for (let j = 0; j < 3; j++) {
        const y = 0.54 + j * 1.02 + roll() * 0.16;
        ice.push(crag(roll, side, 0.044, 0.06, 0.052, -s * 0.014, 0.04, [[y, 0.23], [y + 0.47, 1.03], [y + 0.9, 0.63]]));
      }
    }
  }
  const h = WALL_H - GATE_H;
  rock.push(block(WALL_W, h, 0.6, 0, GATE_H + h / 2, -0.7, 0.44, 0.63));
  for (let i = 0; i < 7; i++) {
    const w = WALL_W / 7;
    rock.push(cutStone(roll, w - 0.01, h - 0.014, 0.54, (i - 3) * w, GATE_H + h / 2, -0.23));
  }
  iron.push(block(WALL_W, 0.14, 0.19, 0, WALL_H - 0.27, 0, 0.63));
  // A continuous, undecorated beam behind the burning cord.
  rock.push(block(WALL_W, 0.56, 1.24, 0, WALL_H + 0.2, -0.46, 0.64, 0.74));
  rock.push(cutStone(roll, WALL_W, 0.77, 1.25, 0, WALL_H + 0.84, -0.51));
  for (let i = 0; i < 9; i++) {
    const w = WALL_W / 9, x = (i - 4) * w, h = 0.16 + roll() * 0.35;
    ice.push(cutStone(roll, w, h, 1.29, x, WALL_H + 1.17 + h / 2, -0.37));
    for (let j = 0; j < 6; j++) {
      const a = x + (roll() - 0.5) * (w - 0.2);
      ice.push(icicle(a, WALL_H + 1.24, 0.222, 0.027 + roll() * 0.048, 0.17 + roll() ** 2 * 0.57));
    }
  }
  return [rock, iron, ice].map((parts) => mergeGeometries(parts));
}

/** The last crossing, high above the water. */
export class Storm extends Place {
  private readonly spans = new THREE.Group();
  private readonly kit = gate();
  private readonly surfaces: THREE.Material[];
  private readonly coals = new THREE.MeshBasicMaterial();
  private readonly heatOfFire = { value: 0 };
  private readonly bolts = [lightning(-1), lightning(1)];
  private bolt = 0;
  private since = 6;
  private lastHop = 0;
  private readonly flock: THREE.InstancedMesh;
  private readonly turn = new THREE.Object3D();
  private readonly flights: { x: number; y: number; z: number; phase: number; size: number }[] = [];

  constructor() {
    super(STORM);
    const skins = rockAndIce();
    this.surfaces = [matter(skins.basalt, { scale: [0.57, 0.57], baked: true }), matter(skins.iron, { metal: 0.84, baked: true }),
      matter(skins.ice, { scale: [0.75, 0.5], through: 0.27, gloss: true, baked: true })];
    const cloud = this.root.children.find((child) => child instanceof THREE.Points);
    if (cloud) rain(cloud, this.look.motes);
    this.bridge(skins);
    this.buildRampart();
    const ice: Parts = [], cliffs: Parts = [], glacier: Parts = [];
    pass(cliffs, glacier);
    this.spans.add(repeat(cliffs, basalt(skins.cliff), 5),
      repeat(glacier, blueIce(skins.ice), 5));
    floes(ice);
    const peaks = mountains();
    const bergs = new THREE.Mesh(mergeGeometries(ice), matter(skins.ice, { far: true, baked: true, scale: [0.12, 0.08], through: 0.43 }));
    bergs.renderOrder = 6;
    this.flock = new THREE.InstancedMesh(bird(), matter(skins.basalt, { tint: 0x292234, baked: true, side: THREE.DoubleSide, far: true }), 7);
    const roll = dice(78);
    for (let i = 0; i < this.flock.count; i++) {
      const s = i < 4 ? -1 : 1;
      this.flights.push({ x: s * (15 + roll() * 8), y: 13 + roll() * 10, z: -52 - roll() * 36, phase: roll() * Math.PI * 2, size: 1.04 + roll() * 0.52 });
      this.flock.setColorAt(i, new THREE.Color().setScalar(0.63 + roll() * 0.37));
    }
    this.flock.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flock.frustumCulled = false;
    this.flock.renderOrder = 5;
    this.root.add(this.spans, this.flock, peaks, bergs, sea(skins.ice), squall(), ...this.bolts);
    this.paint(1);
    this.slide(0, 0, 0, 0);
  }

  private bridge(skins: ReturnType<typeof rockAndIce>): void {
    const long = FRONT - BACK, mid = (FRONT + BACK) / 2;
    const slabs = new THREE.PlaneGeometry(WALL_W, long, 28, 1).rotateX(-Math.PI / 2).translate(0, 0, mid);
    const uv = slabs.getAttribute('uv'), p = slabs.getAttribute('position');
    for (let i = 0; i < p.count; i++) uv.setY(i, -p.getZ(i) / 13.5);
    const deck = new THREE.Mesh(shaded(slabs, (x) => 1 - 0.38 * step(Math.abs(x), 5.1, 6.3)), wetStone(this.heatOfFire));
    deck.receiveShadow = true;
    deck.renderOrder = 3;
    const edge = mergeGeometries([-1, 1].map((s) => block(1.16, 1.4, long, s * 6.88, -0.7, mid, 0.28, 0.67)));
    const at = edge.getAttribute('position'), map = edge.getAttribute('uv');
    for (let i = 0; i < at.count; i++) map.setXY(i, -at.getZ(i) / 3, (at.getX(i) + at.getY(i)) / 3);
    const foot = new THREE.Mesh(edge, matter(skins.basalt, { slide: [1 / 3, 0], baked: true }));
    foot.receiveShadow = true;
    foot.renderOrder = 4;
    this.root.add(deck, foot);
    const stone: Parts = [], iron: Parts = [], coals: Parts = [], flames: Parts = [];
    parapet(stone, iron, coals, flames);
    const posts = repeat(iron, sliding(skins.iron, { metal: 0.82 }), 4);
    const rail = repeat(stone, sliding(skins.basalt, { scale: [0.58, 0.58] }), 4);
    posts.receiveShadow = rail.receiveShadow = true;
    const hot = this.coals;
    hot.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + sink); };
    this.spans.add(posts, rail, repeat(coals, hot, 4), repeat(flames, fire(this.heatOfFire), 12), tussocks());
  }

  /** Two courses of black stone. The broken ice lies flat only under the palms. */
  private buildRampart(): void {
    const roll = dice(492), ice: Parts = [];
    const rock = [block(112, 24, 3, 0, -13, -2.5, 0.32, 0.42)];
    for (let i = -5; i < 5; i++) {
      const x = (i + 0.5) * 10.2;
      for (let j = 0; j < 2; j++) {
        rock.push(cutStone(roll, 10.12, 4.9, 1.8, x + j * 4.7, -4 - j * 5, -1.04 - roll() * 0.22));
      }
      const seat = Math.abs(x) > 10 && Math.abs(x) < 20;
      const h = seat ? 1.75 : 1.9 + roll() * (Math.abs(x) < 10 ? 0.55 : 1.9);
      ice.push(cutStone(roll, 10.22, h, 4.3, 0, h / 2, 0)
        .rotateZ(seat ? 0 : (roll() - 0.5) * 0.22).translate(x, -1.75, -1.94));
      // A long tooth with shorter ones frozen to it. Leave gaps between clusters.
      const start = x - 3.7 + roll() * 4.6;
      for (let j = 0; j < 4; j++) {
        ice.push(icicle(start + j * 0.94, -1.05, 0.05, 0.36 + roll() * 0.29, j === 1 ? 3.8 + roll() * 2 : 1.2 + roll() * 2));
      }
    }
    // The ends stay bedded in rock even when the gap between two banks goes by.
    for (const s of [-1, 1]) {
      rock.push(crag(roll, s * 56, -2, 8, 5, s * 1.5, 1.8, [[-26, 1.6], [-4, 1], [3, 0.82]]));
      ice.push(crag(roll, s * 59, -1, 3, 3, s * 2, 1.5, [[-9, 1.2], [2, 0.95], [6, 0.43]]));
    }
    this.rampart.below = 16; // Even the highest ice starts under the waves.
    this.rampart.layer(this.surfaces[0]!, rock);
    this.rampart.layer(this.surfaces[2]!, ice);
  }

  wall(): THREE.Object3D[] {
    return this.kit.map((g, i) => {
      const m = new THREE.Mesh(g, this.surfaces[i]);
      m.castShadow = i === 0;
      m.receiveShadow = true;
      m.renderOrder = 2;
      return m;
    });
  }

  protected lamps(lamp: number): void {
    this.coals.color.setRGB(1, 0.48, 0.095).multiplyScalar(0.78 + lamp * 0.42);
  }

  protected slide(distance: number, hop: number, dt: number, real: number): void {
    this.spans.position.z = distance % GAP;
    this.heatOfFire.value = hop;
    const t = air.uTime.value, turn = this.turn;
    for (let i = 0; i < this.flights.length; i++) {
      const f = this.flights[i]!, a = t * (0.23 + i * 0.014) + f.phase;
      turn.position.set(f.x + 3.7 * Math.sin(a), f.y + 1.5 * Math.cos(a * 1.7) + hop * 3, f.z + Math.cos(a) * 5);
      turn.rotation.set(-0.1 * Math.cos(a), a + Math.PI / 2, Math.sin(a * 1.8) * 0.29 + hop * 0.54);
      turn.scale.setScalar(f.size);
      turn.updateMatrix();
      this.flock.setMatrixAt(i, turn.matrix);
    }
    this.flock.instanceMatrix.needsUpdate = true;
    // One discharge on the rising part of a cheer, even if the streak stays hot.
    this.since += dt;
    if (stormCheerRise(hop, this.lastHop, real) && this.since > 5) {
      this.since = 0;
      this.bolt = 1 - this.bolt;
    }
    this.lastHop = hop;
    if (!hop) this.since = 6;
    for (let i = 0; i < this.bolts.length; i++) {
      const m = this.bolts[i]!;
      m.visible = i === this.bolt && this.since < 0.78 && hop > 0;
      if (m.visible) m.material.opacity = hop * step(this.since, 0, 0.17) * (1 - step(this.since, 0.17, 0.78));
    }
  }
}
