import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air, type Hour } from './air.ts';
import { canvasTexture, NOISE } from './ink.ts';
import { END, GATE_H, GATE_W, LANES, WALL_H, WALL_W } from './layout.ts';
import { bake, dice, matter, noiseTile, shaded, wrapped, type Skin } from './matter.ts';
import { Place } from './place.ts';
import { block } from './roofs.ts';

const NIGHT: readonly [Hour, Hour, Hour] = [
  // Clear moonlight, with a little of the light from the rooms coming back off the street.
  { sun: 0xb6d6ff, sunPower: 1.65, high: 0x34498b, highPower: 0.28, low: 0x779ae0, lowPower: 0.34, glow: 0x90bcff, glowPower: 0.22, sky: 0x91b6ff, skyPower: 0.55, bounce: 0xc28e89, bouncePower: 0.14, thick: 0.0036, lamp: 0.46, tint: 0xe0eaff, rim: 0xaedcff, haze: 0x5d74a3, fire: 0 },
  { sun: 0xa8caff, sunPower: 1.28, high: 0x382e7d, highPower: 0.23, low: 0x868ed0, lowPower: 0.32, glow: 0x7ea3ff, glowPower: 0.15, sky: 0x889fff, skyPower: 0.51, bounce: 0xd09a84, bouncePower: 0.14, thick: 0.0062, lamp: 0.75, tint: 0xe5ddff, rim: 0xffca89, haze: 0x706caa, fire: 0.17 },
  // The low fog picks up the lights of the city. The tops of the roofs stay blue.
  { sun: 0xabcfff, sunPower: 1.62, high: 0x31458e, highPower: 0.32, low: 0xffaf76, lowPower: 0.23, glow: 0x689aff, glowPower: 0.27, sky: 0x80acff, skyPower: 0.58, bounce: 0xffaf74, bouncePower: 0.15, thick: 0.0051, lamp: 1, tint: 0xffeddf, rim: 0xffbb66, haze: 0xad8390, fire: 1 },
];

const FRONT = 24, LONG = 104, ROW = 36, SPACING = 9, POST = 7.72;
// Stagger the two pavements by half a lamp. The lamp lit later is different on each side.
const LEFT = { start: 18, late: 1 }, RIGHT = { start: 22.5, late: 3 };
const HALF = Math.PI / 2;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

/** The courses bow a little across the crown of the road. Water fills the joints first. */
function cobbles(): Skin {
  const n = 512, pool = noiseTile(n, 5, 4, 129), grain = noiseTile(n, 86, 3, 87), ripple = noiseTile(n, 22, 4, 12);
  const roll = dice(479), rows = 28;
  const courses = Array.from({ length: rows }, (_, i) => {
    const count = 21 + Math.floor(roll() * 5);
    return { count, offset: (i % 2) * 0.5 + roll() * 0.24, tones: Array.from({ length: count }, roll) };
  });
  return bake(n, 1.65, (x, y, g) => {
    const i = y * n + x, grit = grain[i]! - 0.5, wave = ripple[i]! - 0.5, across = x / n;
    const wet = smooth(0.44, 0.63, pool[i]! + wave * 0.26);
    const v = y / n * rows + 2 + Math.cos(across * Math.PI * 2) * 1.14 + wave * 0.16 + grit * 0.1;
    const row = courses[Math.floor(v) % rows]!, u = across * row.count + row.offset + wave * 0.12 + grit * 0.06 + 1;
    const tone = row.tones[Math.floor(u) % row.count]!, a = Math.abs(u % 1 - 0.5), b = Math.abs(v % 1 - 0.5);
    const dx = (0.5 - a) * 1.65, dy = 0.5 - b, edge = Math.min(dx, dy, (dx + dy - 0.058) * 0.72);
    const face = smooth(0.018, 0.145, edge), joint = smooth(0.005, 0.068, edge);
    const grey = (0.38 + 0.16 * tone + grit * 0.16 + wave * 0.09 - wet * 0.105) * (0.58 + 0.42 * joint);
    // Long broken amber streaks along the gutters, silver in the middle.
    const side = Math.abs(across - 0.5) * 2, streak = ripple[y * n + (x >> 2)]!;
    const gold = smooth(0.27, 0.02, Math.abs(side - 0.75 + wave * 0.24)) * (0.11 + wet * 0.12 + grit * 0.18) * (0.45 + streak);
    g.r = grey + gold; g.g = grey + gold * 0.31; g.b = grey * 1.04 - gold * 0.23;
    g.high = (face * 0.35 + (1 - a * a - b * b) * 0.12 + grit * 0.087 + tone * 0.065) * (1 - wet * 0.83) + wave * 0.06;
    g.open = 0.42 + 0.58 * Math.max(joint, wet * 0.8);
    g.rough = 0.53 - wet * 0.36 + grit * 0.17 + (1 - joint) * (1 - wet) * 0.3;
  });
}

function surfaces() {
  const n = 256, soft = noiseTile(n, 4, 5, 28), mid = noiseTile(n, 13, 4, 41), fine = noiseTile(n, 57, 3, 76);
  const at = (a: Float32Array, x: number, y: number) => a[(y & 255) * n + (x & 255)]!;
  const roll = dice(671), colour = Array.from({ length: 256 }, roll);
  // Mortar, cut flags and overlapping scales of slate all have staggered courses.
  const courses = (kind: 'brick' | 'flag' | 'slate', cols: number, rows: number) => bake(n, 2.2, (x, y, g) => {
    const grit = at(fine, x, y) - 0.5, stain = at(soft, x, y), chip = (at(mid, x, y) - 0.5) * 0.1 + grit * 0.055;
    const v = y / n * rows + chip + rows, u = x / n * cols + (Math.floor(v) % 2) * 0.5 + chip * 0.5 + cols;
    const t = colour[(Math.floor(v) % rows) * cols + Math.floor(u) % cols]!, a = Math.abs(u % 1 - 0.5), b = v % 1;
    const face = smooth(0.008, 0.086, Math.min((0.5 - a) * 1.8, b, 1 - b));
    const value = t * 0.17 + grit * 0.18 + stain * 0.1;
    if (kind === 'slate') {
      const end = smooth(0, 0.085, b - Math.max(0, a - 0.38) * 0.42);
      const k = (0.21 + value + (1 - b) * 0.08) * (0.43 + 0.57 * face);
      g.r = k * 0.8; g.g = k * 0.88; g.b = k * 1.1;
      g.high = end * 0.59 - b * 0.45 + t * 0.08 + face * 0.08; g.rough = 0.33 + stain * 0.32;
    } else {
      const brick = kind === 'brick', k = (brick ? 0.39 : 0.59) + value - (brick ? 0.025 : 0.25) * (1 - face);
      g.r = k; g.g = k * (brick ? 0.94 - face * 0.25 : 0.96); g.b = k * (brick ? 0.91 - face * 0.29 : 0.94);
      g.high = face * (brick ? 0.36 : 0.22) + value * 0.44; g.rough = (brick ? 0.73 : 0.46) + stain * 0.2;
    }
    g.open = 0.65 + face * 0.35;
  });
  const plaster = bake(n, 1.7, (x, y, g) => {
    const f = at(fine, x, y), s = at(soft, x, y), streak = at(soft, x * 6, y);
    const peel = smooth(0.68, 0.73, s + f * 0.07), k = 0.75 - 0.19 * peel + f * 0.12 - streak * 0.17;
    g.r = k; g.g = k * 0.92; g.b = k * 0.82; g.high = f * 0.23 + s * 0.25 - peel * 0.24; g.rough = 0.86;
  });
  const metal = bake(n, 1.4, (x, y, g) => {
    const p = at(mid, x, y), f = at(fine, x, y), scratch = smooth(0.76, 0.84, at(soft, x, y * 15));
    const k = 0.73 + f * 0.15 + p * 0.15 + scratch * 0.16;
    g.r = g.g = g.b = k; g.rough = 0.24 + p * 0.35; g.high = f * 0.1 - scratch * 0.1;
  });
  const linen = bake(n, 1.2, (x, y, g) => {
    const thread = ((x >> 1) + (y >> 1)) % 2, k = 0.71 + thread * 0.08 + at(soft, x, y) * 0.2;
    g.r = k; g.g = k * 0.96; g.b = k * 0.93; g.high = k; g.rough = 0.85;
  });
  return { brick: courses('brick', 8, 16), flag: courses('flag', 4, 8), slate: courses('slate', 8, 8), plaster, metal, linen };
}
type Skins = ReturnType<typeof surfaces>;
type Pieces = THREE.BufferGeometry[];

/** Small mouldings only need one face per side. Save the extra rows of shade for the big walls. */
function solid(g: THREE.BufferGeometry, tone = 1): THREE.BufferGeometry {
  return shaded(wrapped(g), (_x, _y, _z, up) => tone * (up < -0.4 ? 0.45 : up > 0.4 ? 1 : 0.87));
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, tone = 1): THREE.BufferGeometry {
  return solid(new THREE.BoxGeometry(w, h, d).translate(x, y, z), tone);
}
function shaft(top: number, base: number, h: number, x: number, y: number, z: number, sides = 8): THREE.BufferGeometry {
  return solid(new THREE.CylinderGeometry(top, base, h, sides).translate(x, y, z));
}
function add(parent: THREE.Group, parts: Pieces, material: THREE.Material, order: number): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.renderOrder = order;
  parent.add(mesh);
  return mesh;
}

/** Four lengths of the street. The last one runs behind the stone piers at the end. */
function repeat(parent: THREE.Group, parts: Pieces, material: THREE.Material, order: number): void {
  const mesh = new THREE.InstancedMesh(mergeGeometries(parts), material, 4), matrix = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, matrix.makeTranslation(0, 0, FRONT - i * ROW));
  mesh.renderOrder = order;
  parent.add(mesh);
}

function pave(root: THREE.Group, skins: Skins): void {
  const mid = FRONT - LONG / 2;
  const road = new THREE.PlaneGeometry(WALL_W, LONG, 24, 1).rotateX(-HALF).translate(0, 0, mid);
  const uv = road.getAttribute('uv'), at = road.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setY(i, -at.getZ(i) / SPACING);
  const wet = matter(cobbles(), { slide: [0, 1 / SPACING], gloss: true, baked: true });
  // A wet stone reflects the row of lamps as well as the sky. Follow its own bumpy mirror ray.
  const light = wet.onBeforeCompile;
  wet.onBeforeCompile = (shader, gl) => {
    light.call(wet, shader, gl);
    shader.fragmentShader = shader.fragmentShader.replace('vec3 above = skyAt(mirror);', `
      vec3 above = skyAt(mirror);
      vec2 hit = vAt.xz + mirror.xz * (4.25 / max(0.07, mirror.y));
      float side = step(0.0, hit.x);
      float start = mix(${LEFT.start.toFixed(1)}, ${RIGHT.start.toFixed(1)}, side);
      float gap = ${SPACING.toFixed(1)}, offset = (start - hit.y + uAlong) / gap;
      float post = floor(offset + 0.5), late = mix(${LEFT.late.toFixed(1)}, ${RIGHT.late.toFixed(1)}, side);
      float lit = mod(post, ${(ROW / SPACING).toFixed(1)}) == late ? smoothstep(0.49, 0.73, uLamp) : 1.0;
      vec2 error = vec2((abs(hit.x) - ${POST}) * 0.88, (offset - post) * gap * 0.51);
      float reflection = max(0.0, 1.0 - dot(error, error)) * lit;
      above += vec3(1.0, 0.43, 0.12) * reflection * reflection * (1.8 + 2.8 * uLamp);`);
  };
  wet.customProgramCacheKey = () => 'wetCobbles';
  const deck = new THREE.Mesh(shaded(road, (x) => 1 - smooth(4.4, 6.38, Math.abs(x)) * 0.59), wet);
  deck.receiveShadow = true;
  deck.renderOrder = 3;
  root.add(deck);

  // Gutter, bevel on the kerb and broad flags, darkening beneath the steps.
  const walk: Pieces = [];
  const line = [[6.3, 0, 0.52], [6.58, 0, 0.32], [6.58, 0.14, 0.72], [6.63, 0.19, 1], [6.98, 0.19, 1], [7, 0.17, 0.6], [7.9, 0.17, 0.9], [9.3, 0.17, 0.43], [18, 0.17, 0.25]] as const;
  for (const side of [-1, 1]) for (let i = 1; i < line.length; i++) {
    const [x, y, a] = line[i - 1]!, [x1, y1, b] = line[i]!, w = Math.hypot(x1 - x, y1 - y);
    const strip = new THREE.PlaneGeometry(w, LONG).rotateX(-HALF).rotateZ(Math.atan2(y1 - y, x1 - x));
    const uv = strip.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, strip.getAttribute('position').getZ(k) * side / 3, (x + uv.getX(k) * w) / 3);
    const g = shaded(strip, (px, py) => px * (x1 - x) + py * (y1 - y) > 0 ? b : a);
    if (side < 0) g.rotateY(Math.PI);
    walk.push(g.translate(side * (x + x1) / 2, (y + y1) / 2, mid));
  }
  add(root, walk, matter(skins.flag, { tint: 0x9498a9, slide: [-1 / 3, 0], gloss: true, baked: true }), 3.5).receiveShadow = true;
}

/** Eight rooms. Keeping the people in the glass lets them stay behind both curtains and bars. */
function rooms(g: CanvasRenderingContext2D): void {
  const roll = dice(501);
  for (let i = 0; i < 8; i++) {
    g.save();
    g.translate((i % 4) * 64, Math.floor(i / 4) * 128);
    g.beginPath(); g.rect(0, 0, 64, 128); g.clip();
    const light = g.createRadialGradient(18 + 32 * roll(), 88, 6, 32, 75, 94);
    light.addColorStop(0, '#ffefb2'); light.addColorStop(0.63, i % 2 ? '#ffbd66' : '#ffd286'); light.addColorStop(1, '#9b5837');
    g.fillStyle = light; g.fillRect(0, 0, 64, 128);
    // Different heights, shoulders, profiles and a raised arm.
    if (i === 1 || i === 3 || i === 4 || i === 6) {
      g.save();
      g.translate(i < 4 ? 21 : 44, i === 4 ? 77 : 53 + i * 2);
      g.rotate(i === 3 ? -0.18 : i === 4 ? 0.19 : 0);
      g.fillStyle = '#473040';
      g.beginPath(); g.ellipse(0, 0, 7.3, 10.4, 0, 0, 2 * Math.PI); g.fill();
      if (i === 3) { g.beginPath(); g.arc(-6, -6, 4.7, 0, 2 * Math.PI); g.fill(); }
      g.beginPath(); g.moveTo(-4, 6); g.lineTo(4, 6); g.lineTo(5, 13);
      g.quadraticCurveTo(15, 14, 16, 25); g.lineTo(19, 80); g.lineTo(-18, 80);
      g.lineTo(-15, 23); g.quadraticCurveTo(-14, 15, -5, 13); g.fill();
      if (i === 6) {
        g.lineWidth = 6; g.strokeStyle = '#473040'; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-9, 24); g.lineTo(-21, 12); g.lineTo(-23, -9); g.stroke();
      }
      g.restore();
    }
    for (const side of [0, 1]) {
      g.save();
      if (side) { g.translate(64, 0); g.scale(-1, 1); }
      const wide = 15 + roll() * 18;
      for (let k = 0; k < 3; k++) {
        g.fillStyle = 'rgba(91,47,58,0.38)';
        g.beginPath(); g.moveTo(0, 0); g.lineTo(wide - 6 * k, 0);
        g.quadraticCurveTo(wide - 8 * k, 48, 10 - 3 * k, 79);
        g.lineTo(wide * 0.64 - k * 4, 128); g.lineTo(0, 128); g.fill();
      }
      g.restore();
    }
    g.fillStyle = '#372939';
    for (const y of [0, 34, 121]) g.fillRect(0, y, 64, y === 34 ? 4 : 7);
    for (const x of [0, 30, 59]) g.fillRect(x, 0, 5, 128);
    if (i % 3 === 0) g.fillRect(0, 83, 64, 3);
    g.fillStyle = '#251e32'; g.fillRect(0, 0, 64, 5);
    g.restore();
  }
}

function glass(wake: { value: number }): THREE.MeshBasicMaterial {
  const map = canvasTexture(256, 256, rooms);
  map.anisotropy = 8;
  const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false });
  // One threshold per room, so a cheer can wake the neighbours in a single draw.
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWake: wake, uLamp: air.uLamp, uThick: air.uThick });
    s.vertexShader = 'varying float vDepth;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvDepth = -mvPosition.z;');
    s.fragmentShader = 'varying float vDepth; uniform float uLamp, uThick, uWake;\n' + s.fragmentShader.replace('#include <color_fragment>', `
      float on = smoothstep(vColor.x - 0.03, vColor.x + 0.03, uLamp + uWake);
      vec3 night = vec3(0.009, 0.014, 0.038) + vec3(0.03, 0.052, 0.092) * diffuseColor.r;
      vec3 lit = diffuseColor.rgb * vColor.y * vec3(1.0, 0.84 + vColor.z * 0.25, 0.63 + vColor.z * 0.45);
      float mist = 1.0 - exp(-uThick * vDepth * 2.1);
      diffuseColor.rgb = mix(mix(night, lit, on), vec3(0.072, 0.079, 0.15), mist);`);
  };
  m.customProgramCacheKey = () => 'rooms';
  return m;
}

function pane(w: number, h: number, x: number, y: number, z: number, roll: () => number, threshold = roll() * 1.45): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h).translate(x, y, z), uv = g.getAttribute('uv');
  const cell = Math.floor(roll() * 8), gain = 0.57 + roll() * 0.43, tint = roll();
  const c = new Float32Array(12);
  for (let i = 0; i < 4; i++) {
    uv.setXY(i, (cell % 4 * 64 + 2 + uv.getX(i) * 60) / 256, 1 - (Math.floor(cell / 4) * 128 + 2 + (1 - uv.getY(i)) * 124) / 256);
    c.set([threshold, gain, tint], i * 3);
  }
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3)).toNonIndexed();
}

type House = Record<'brick' | 'plaster' | 'flag' | 'slate' | 'iron' | 'wood' | 'white' | 'blue' | 'windows', Pieces>;
function houseParts(): House {
  return { brick: [], plaster: [], flag: [], slate: [], iron: [], wood: [], white: [], blue: [], windows: [] };
}

/** A triangular gable with a cap overhanging the cheeks. The ridge runs away from the viewer. */
function gable(walls: Pieces, slate: Pieces, w: number, d: number, height: number, x: number, y: number, z: number): void {
  const triangle = new THREE.Shape();
  triangle.moveTo(-w / 2, 0); triangle.lineTo(0, height); triangle.lineTo(w / 2, 0); triangle.closePath();
  walls.push(solid(new THREE.ExtrudeGeometry(triangle, { depth: d, bevelEnabled: false }).translate(x, y, z - d)));
  for (const s of [-1, 1]) {
    slate.push(box(Math.hypot(w / 2, height) + 0.26, 0.13, d + 0.35, 0, 0, 0).rotateZ(-s * Math.atan2(height, w / 2)).translate(x + s * w / 4, y + height / 2 + 0.06, z - d / 2));
  }
}

function roof(p: House, w: number, y: number, peaked: boolean, roll: () => number): void {
  const rise = 2.67 + roll() * 0.96 - 0.39 * Math.max(0, y - 10.1);
  p.wood.push(box(w + 0.25, 0.21, 0.62, 0, y - 0.14, 0.13));
  p.iron.push(box(w + 0.4, 0.15, 0.23, 0, y, 0.46));
  if (peaked) {
    gable(p.plaster, p.slate, w, 6.9, rise, 0, y, 0.04);
    p.windows.push(pane(1.04, 1.42, 0, y + 1.01, 0.08, roll));
    p.flag.push(box(1.36, 0.14, 0.36, 0, y + 0.27, 0.12));
  } else {
    // A steep lower pitch, a flatter top and a row of little gabled rooms set into the slate.
    const inset = 1.28 + roll() * 0.89;
    const mansard = new THREE.Shape();
    mansard.moveTo(0.48, 0); mansard.lineTo(0.48 - inset, rise); mansard.lineTo(-4.4, rise + 0.51);
    mansard.lineTo(-7, 0); mansard.closePath();
    const hat = new THREE.ExtrudeGeometry(mansard, { depth: w + 0.32, bevelEnabled: false });
    p.slate.push(solid(hat.translate(0, 0, -w / 2 - 0.16).rotateY(-HALF).translate(0, y, 0)));
    for (const k of [-1, 1]) {
      const x = k * w * 0.239, h = 1.25 + roll() * 0.35;
      p.plaster.push(box(1.36, h, 1.38, x, y + 0.31 + h / 2, -0.24, 0.92));
      p.windows.push(pane(1, h - 0.14, x, y + 0.31 + h / 2, 0.47, roll));
      p.flag.push(box(1.48, 0.1, 0.32, x, y + 0.31, 0.44));
      gable(p.plaster, p.slate, 1.46, 1.87, 0.68, x, y + h + 0.31, 0.48);
    }
  }
  const x = (roll() < 0.5 ? -1 : 1) * (w / 2 - 0.9), z = -3.55 - roll() * 1.82;
  const h = rise + 0.47 + roll() * 1.23, lean = roll() * 0.18 - 0.09;
  p.brick.push(box(0.84, h, 1.04, 0, h / 2, 0).rotateZ(lean).translate(x, y, z));
  const top = x - Math.sin(lean) * h;
  p.flag.push(box(1.04, 0.21, 1.23, top, y + h, z));
  for (const offset of [-0.23, 0.23]) {
    const pot = 0.39 + roll() * 0.46;
    p.brick.push(shaft(0.14, 0.195, pot, top, y + h + pot / 2, z + offset), shaft(0.2, 0.19, 0.1, top, y + h + pot, z + offset));
  }
}

/** The angled windows catch the eye much earlier than a window flush with the street. */
function bay(p: House, x: number, y: number, h: number, roll: () => number): void {
  const half = 0.65, depth = 0.73;
  p.wood.push(box(1.3, h + 0.23, depth, x, y, depth / 2));
  p.windows.push(pane(1.22, h, x, y, depth + 0.018, roll, 0.26));
  for (const s of [-1, 1]) {
    const wing = (g: THREE.BufferGeometry) => g.rotateY(s * Math.PI / 3).translate(x + s * (half + 0.21), y, depth / 2);
    p.wood.push(wing(box(0.88, h + 0.21, 0.09, 0, 0, -0.045)));
    p.windows.push(wing(pane(0.79, h, 0, 0, 0.014, roll, 0.26)));
  }
  for (const s of [-1, 1]) p.flag.push(box(2.23, 0.16, 0.96, x, y + s * (h / 2 + 0.09), 0.34));
  p.slate.push(box(2.35, 0.13, 1.05, 0, 0, 0).rotateX(0.32).translate(x, y + h / 2 + 0.34, 0.39));
}

function doorway(p: House, x: number, h: number, roll: () => number): void {
  p.flag.push(box(1.96, 0.16, 1.04, x, 0.25, 0.49), box(1.78, 0.17, 0.69, x, 0.4, 0.31));
  p.wood.push(box(1.42, h, 0.12, x, 0.46 + h / 2, 0.045, 0.65));
  for (const s of [-1, 1]) {
    p.flag.push(box(0.19, h, 0.29, x + s * 0.78, 0.46 + h / 2, 0.088));
    for (let i = 0; i < 2; i++) p.wood.push(box(0.51, h * 0.32, 0.053, x + s * 0.31, 0.5 + h * (0.2 + i * 0.38), 0.12));
  }
  p.iron.push(shaft(0.058, 0.058, 0.33, x + 0.47, 1.47, 0.18));
  p.windows.push(pane(1.22, h * 0.18, x, 0.44 + h * 0.89, 0.123, roll));
  p.flag.push(box(1.96, 0.23, 0.43, x, 0.56 + h, 0.14));
}

function awning(p: House, x: number, y: number, w: number): void {
  for (let i = 0; i < 9; i++) {
    const at = x + (i - 4) * w / 9, cloth = i % 2 ? p.white : p.blue;
    const fold = new THREE.PlaneGeometry(w / 9, 1, 1, 5), v = fold.getAttribute('position');
    for (let k = 0; k < v.count; k++) {
      const t = Math.floor(k / 2) / 5;
      v.setXYZ(k, at + v.getX(k), y - 0.67 * t - 0.17 * Math.sin(t * Math.PI), t * 1.39);
    }
    fold.computeVertexNormals();
    cloth.push(solid(fold), solid(new THREE.PlaneGeometry(w / 9, 0.22).translate(at, y - 0.78, 1.39), 0.85));
  }
  p.iron.push(box(w + 0.13, 0.064, 0.077, x, y - 0.73, 1.35));
  for (const s of [-1, 1]) p.iron.push(box(0.06, 0.06, 1.55, 0, 0, 0).rotateX(-0.45).translate(x + s * w * 0.48, y - 1.04, 0.66));
}

function balcony(p: House, x: number, y: number, w: number, wash: boolean, roll: () => number): void {
  p.flag.push(box(w + 0.31, 0.19, 1.18, x, y - 0.07, 0.53));
  for (const h of [0.17, 1]) p.iron.push(box(w + 0.12, 0.077, 0.08, x, y + h, 1.05));
  const bars = Math.round(w / 0.23);
  for (let i = 0; i <= bars; i++) p.iron.push(box(i % 4 ? 0.034 : 0.067, 1, 0.05, x + w * (i / bars - 0.5), y + 0.5, 1.05));
  for (const side of [-1, 1]) {
    p.flag.push(box(0.21, 0.24, 0.91, 0, 0, 0).rotateX(-0.55).translate(x + side * w * 0.4, y - 0.42, 0.34));
    p.iron.push(box(0.07, 0.075, 1.07, x + side * w / 2, y + 1, 0.53));
    for (let k = 1; k <= 3; k++) p.iron.push(box(0.037, 1, 0.037, x + side * w / 2, y + 0.5, 0.26 * k));
  }
  if (!wash) return;
  const line = (t: number) => y + 2.41 - 1.6 * t * (1 - t);
  for (let i = 0; i < 8; i++) {
    const a = line(i / 8), b = line((i + 1) / 8);
    p.iron.push(box(Math.hypot(w / 8, b - a), 0.026, 0.026, 0, 0, 0).rotateZ(Math.atan2(b - a, w / 8)).translate(x + w * ((i + 0.5) / 8 - 0.5), (a + b) / 2, 1.05));
  }
  for (const s of [-1, 1]) p.iron.push(box(0.05, 1.5, 0.05, x + s * w / 2, y + 1.71, 1.05));
  for (let i = 0; i < 5; i++) {
    const t = 0.12 + i * 0.188, len = 0.55 + roll() * 0.52, phase = roll() * 6;
    const sheet = new THREE.PlaneGeometry(w * (0.1 + roll() * 0.06), len, 6, 3), v = sheet.getAttribute('position');
    for (let j = 0; j < v.count; j++) {
      const u = v.getX(j), down = len / 2 - v.getY(j);
      v.setXYZ(j, x + w * (t - 0.5) + u + down * 0.08, line(t + u / w) - down, 1.05 + down * (0.23 + 0.1 * Math.sin(u * 15 + phase)));
    }
    sheet.computeVertexNormals();
    (i % 3 ? p.white : p.blue).push(solid(sheet, 0.75 + 0.25 * roll()));
  }
}

/** Build each front facing +Z, then tip the whole house, including the fittings, towards the street. */
function house(w: number, h: number, style: number, roll: () => number): House {
  const p = houseParts(), front = style % 2 ? p.plaster : p.brick;
  const floors = h > 11.72 ? 4 : 3, ground = 3.43, storey = (h - ground) / (floors - 1);
  const bays = w < 7.55 ? 2 : 3, span = w / bays, door = roll() < 0.5 ? 0 : bays - 1;
  const tone = 0.79 + roll() * 0.21;
  const body = block(w, h - 0.17, 6.8, 0, (h + 0.17) / 2, -3.4, 0.43, 0.56);
  const c = body.getAttribute('color');
  for (let i = 0; i < c.count; i++) c.setX(i, c.getX(i) * tone);
  front.push(body);
  p.flag.push(box(w + 0.09, 0.72, 6.98, 0, 0.49, -3.4, 0.76), box(w + 0.17, 0.2, 7.12, 0, ground, -3.4));
  // Deep reveals under the lintels and thin light edges on the sills.
  const width = Math.min(span * 0.57, 1.53) + roll() * 0.11;
  const terrace = style === 1 || style === 4 || style === 6;
  for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
    const x = (b + 0.5 - bays / 2) * span;
    if (f === 0 && b === door) { doorway(p, x, 2.51 + roll() * 0.18, roll); continue; }
    const tall = terrace && f === 1, bottom = f ? ground + (f - 1) * storey + (tall ? 0.16 : 0.68) : 0.97;
    const height = f ? storey * 0.58 + (tall ? 0.51 : 0) : 1.84, y = bottom + height / 2;
    if (f === 1 && !terrace && b === bays - 1) { bay(p, x, y, height, roll); continue; }
    const wide = f ? width : span * 0.69;
    p.wood.push(box(wide + 0.19, height + 0.19, 0.14, x, y, 0.044));
    p.windows.push(pane(wide, height, x, y, 0.118, roll));
    p.flag.push(box(wide + 0.41, 0.14, 0.41, x, bottom - 0.066, 0.13));
    if (style % 3 !== 2) p.flag.push(box(wide + 0.32, 0.18, 0.28, x, bottom + height + 0.13, 0.072, 0.91));
    if (f && !tall && span - wide > 1.24 && roll() < 0.6) for (const s of [-1, 1]) {
      const turn = 0.17 + roll() * 0.8;
      p.wood.push(box(0.49, height, 0.057, s * 0.245, 0, 0).rotateY(-s * turn).translate(x + s * (wide / 2 + 0.1), y, 0.14));
    }
  }
  if (style === 0 || style === 3 || style === 5 || style === 6) awning(p, (door ? -1 : 1) * span / 2, 3.35, span * (bays - 1) - 0.28);
  if (terrace) balcony(p, 0, ground + 0.13, w - 1.16, style !== 4, roll);
  const drain = (door ? -1 : 1) * (w / 2 - 0.19);
  p.iron.push(shaft(0.079, 0.079, h - 0.51, drain, h / 2 - 0.06, 0.2),
    shaft(0.084, 0.084, 0.48, 0, 0, 0).rotateX(0.56).translate(drain, h - 0.19, 0.32),
    shaft(0.092, 0.092, 0.31, 0, 0, 0).rotateX(-0.96).translate(drain, 0.31, 0.31));
  for (let k = 0; k < floors; k++) p.iron.push(box(0.21, 0.107, 0.32, drain, 1.1 + k * 2.9, 0.139));
  roof(p, w, h, style === 1 || style === 5 || style === 7, roll);
  return p;
}

function houses(row: THREE.Group, skins: Skins, windows: THREE.Material): void {
  const all = houseParts(), roll = dice(2467);
  const fronts = [
    // Length of plot, distance from the road centre, height to the gutter.
    [[8, 10.18, 10.02], [10, 10.67, 11.78], [8.5, 10.5, 9.31], [9.5, 10.63, 10.58]],
    [[9.5, 9.72, 10.57], [8, 10.08, 9.14], [10.5, 10.91, 11.85], [8, 9.98, 10.34]],
  ] as const;
  fronts.forEach((plots, street) => {
    const side = street ? 1 : -1;
    let z = street ? 1.42 : -0.62;
    plots.forEach(([plot, setback, eave], i) => {
      const w = plot - (i === 2 ? 2.21 : 0.22 + roll() * 0.65);
      const parts = house(w, eave + roll() * 0.42, street * 4 + i, roll);
      const turn = -side * HALF + (roll() - 0.5) * 0.118;
      const lean = new THREE.Matrix4().makeShear(0, 0, (roll() - 0.5) * 0.038, roll() * 0.035, 0, 0);
      for (const key of Object.keys(parts) as (keyof House)[]) for (const g of parts[key]) {
        all[key].push(g.applyMatrix4(lean).rotateY(turn).translate(side * setback, 0, z - plot / 2));
      }
      z -= plot;
    });
    // A second row seen through the narrow breaks between houses.
    all.brick.push(box(2, 9.4, ROW, side * 17.4, 4.68, -ROW / 2, 0.56));
  });
  repeat(row, all.iron, matter(skins.metal, { tint: 0x485070, baked: true, metal: 0.39 }), 4);
  repeat(row, all.white, matter(skins.linen, { tint: 0xe3c9a6, baked: true, side: THREE.DoubleSide }), 4);
  repeat(row, all.blue, matter(skins.linen, { tint: 0x45548a, baked: true, side: THREE.DoubleSide }), 4);
  repeat(row, all.windows, windows, 4.1);
  repeat(row, all.wood, matter(skins.plaster, { tint: 0x725262, baked: true, scale: [0.6, 0.2] }), 4.2);
  repeat(row, all.flag, matter(skins.flag, { tint: 0xd2bec0, scale: [0.29, 0.29], baked: true }), 4.3);
  repeat(row, all.slate, matter(skins.slate, { scale: [0.37, 0.4], baked: true, gloss: true }), 4.4);
  repeat(row, all.brick, matter(skins.brick, { scale: [0.29, 0.29], baked: true }), 5);
  repeat(row, all.plaster, matter(skins.plaster, { scale: [0.19, 0.19], baked: true }), 5);
}

function halo(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    f.addColorStop(0, '#fff4bd'); f.addColorStop(0.17, 'rgba(255,196,94,0.68)');
    f.addColorStop(0.38, 'rgba(255,160,56,0.31)'); f.addColorStop(1, 'rgba(255,144,52,0)');
    g.fillStyle = f; g.fillRect(0, 0, 256, 256);
  });
}

function lampPosts(row: THREE.Group, skins: Skins) {
  const posts: Pieces = [], trim: Pieces = [], roll = dice(974);
  const frost = canvasTexture(256, 256, (g) => {
    const f = g.createLinearGradient(0, 0, 0, 256);
    f.addColorStop(0, '#d17932'); f.addColorStop(0.4, '#fff3bf'); f.addColorStop(0.7, '#ffe597'); f.addColorStop(1, '#e0893c');
    g.fillStyle = f; g.fillRect(0, 0, 256, 256);
  });
  const glow = halo();
  const groups = [0, 1].map(() => ({
    panes: [] as Pieces, cards: [] as Pieces,
    bulb: new THREE.MeshBasicMaterial({ map: frost, fog: false }),
    light: new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  }));
  for (const side of [-1, 1]) for (let i = 0; i < ROW / SPACING; i++) {
    const run = side < 0 ? LEFT : RIGHT;
    const x = side * POST, z = run.start - FRONT - i * SPACING;
    const y = 4.18 + roll() * 0.21, turn = roll() * Math.PI, tone = 0.76 + roll() * 0.24;
    const set = groups[i === run.late ? 1 : 0]!;
    const profile = [[0.23, 0.17], [0.23, 0.31], [0.173, 0.37], [0.156, 0.91], [0.1, 1.13], [0.068, y - 0.84], [0.126, y - 0.75], [0.082, y - 0.59], [0.29, y - 0.44], [0.29, y - 0.39]] as const;
    posts.push(solid(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 8).translate(x, 0, z), tone));
    trim.push(shaft(0.18, 0.18, 0.09, x, 0.89, z), shaft(0.151, 0.151, 0.07, x, y - 0.78, z));
    set.panes.push(new THREE.CylinderGeometry(0.363, 0.235, 0.83, 6, 1, true).rotateY(turn).translate(x, y, z));
    for (let k = 0; k < 6; k++) {
      posts.push(box(0.042, 0.88, 0.051, 0, 0, 0).rotateX(0.15).translate(0, 0, 0.303).rotateY(turn + k * Math.PI / 3).translate(x, y, z));
    }
    posts.push(shaft(0.46, 0.46, 0.093, x, y + 0.444, z), shaft(0.115, 0.46, 0.28, x, y + 0.62, z),
      shaft(0.018, 0.106, 0.27, x, y + 0.88, z));
    set.cards.push(new THREE.PlaneGeometry(2.62, 3.38).rotateY(-side * 0.41).translate(x - side * 0.18, y, z + 0.39),
      new THREE.PlaneGeometry(2.73, 4.7).rotateX(-HALF).translate(x, 0.2, z));
  }
  repeat(row, posts, matter(skins.metal, { tint: 0x484362, baked: true, metal: 0.48 }), 3.1);
  repeat(row, trim, brass(skins), 3.1);
  for (const set of groups) {
    repeat(row, set.panes, set.bulb, 3.2);
    repeat(row, set.cards, set.light, 12);
  }
  return groups;
}

function brass(skins: Skins): THREE.Material {
  return matter(skins.metal, { tint: 0xffb74c, metal: 0.59, rough: 0.78, baked: true });
}

function dial(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    g.translate(128, 128);
    const light = g.createRadialGradient(0, -21, 8, 0, 0, 125);
    light.addColorStop(0, '#fff0bc'); light.addColorStop(0.8, '#ffc67a'); light.addColorStop(1, '#b57b55');
    g.fillStyle = light; g.fillRect(-128, -128, 256, 256);
    g.fillStyle = g.strokeStyle = '#47334a';
    g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.stroke();
    for (let k = 0; k < 60; k++) {
      if (k % 5) g.fillRect(-1.3, -109, 2.6, 7);
      else g.fillRect(-4, -109, 8, 21);
      g.rotate(Math.PI / 30);
    }
    g.lineCap = 'round'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(-45, -42); g.lineTo(0, 0); g.lineTo(38, -77); g.stroke();
    g.beginPath(); g.arc(0, 0, 10, 0, Math.PI * 2); g.fill();
  });
}

function skyline(root: THREE.Group, skins: Skins) {
  const stone: Pieces = [], roofs: Pieces = [], city: Pieces = [], lights: Pieces = [], roll = dice(7512);
  const light = (x: number, y: number, z: number, w: number, h: number, value: number) => {
    const g = new THREE.PlaneGeometry(w, h).translate(x, y, z), c = new Float32Array(12);
    for (let k = 0; k < 4; k++) c.set([value, value * (0.43 + roll() * 0.18), value * 0.24], k * 3);
    lights.push(g.setAttribute('color', new THREE.BufferAttribute(c, 3)));
  };
  // The last stretch slides out of sight behind two stone abutments.
  for (const s of [-1, 1]) {
    const x = s * 13.9, z = END - 5;
    city.push(block(15, 15.6, 8, x, 7.8, z, 0.52, 0.61), block(3.2, 7.3, 6, s * 5.4, 3.65, z, 0.63, 0.55));
    stone.push(box(15.2, 0.6, 8.4, x, 15.85, z), box(15.12, 0.55, 8.26, x, 13.5, z),
      box(3.46, 0.34, 6.5, s * 5.4, 7.43, z), box(1.13, 13.5, 8.34, s * 7.13, 6.75, z, 0.7));
  }
  // The bank. Strips of light between the columns show up even through the fog.
  const bank = -27.85, back = -140;
  stone.push(block(24, 29, 16.8, bank, 14.5, back, 0.64, 0.37), box(26, 1.1, 22, bank, 21.4, back));
  for (let k = 0; k < 8; k++) {
    const x = bank + (k - 3.5) * 3.14;
    stone.push(shaft(0.56, 0.76, 7.7, x, 25.65, back + 10.1, 12), box(1.76, 0.56, 1.86, x, 22.13, back + 10.1),
      shaft(0.96, 0.61, 0.67, x, 29.04, back + 10.1, 12), box(1.86, 0.41, 1.86, x, 29.46, back + 10.1));
    if (k < 7) light(x + 1.57, 25.23, back + 8.44, 1.38, 4.89, 0.47);
  }
  stone.push(box(25.6, 1.4, 22.6, bank, 30.16, back), box(26.3, 0.43, 23, bank, 31, back));
  gable(stone, roofs, 25.73, 5.4, 3.41, bank, 31.1, back + 11.2);
  stone.push(shaft(9, 9.41, 4.5, bank, 33, back - 0.8, 32), shaft(9.45, 9.45, 0.59, bank, 35.16, back - 0.8, 32));
  for (let i = -6; i <= 6; i++) {
    const a = i * Math.PI / 13;
    light(bank + Math.sin(a) * 9.32, 33.49, back - 0.8 + Math.cos(a) * 9.32, 0.86, 2.19, 0.53);
  }
  const dome = new THREE.SphereGeometry(9.27, 32, 10, 0, 2 * Math.PI, 0, HALF);
  roofs.push(solid(dome.scale(1, 0.73, 1).translate(bank, 35.33, back - 0.8)));
  for (let i = -5; i <= 5; i++) {
    const rib = new THREE.TorusGeometry(9.32, 0.094, 4, 12, HALF);
    stone.push(solid(rib.scale(1, 0.73, 1).rotateY(i * Math.PI / 10 - HALF).translate(bank, 35.33, back - 0.8)));
  }
  stone.push(shaft(1.26, 1.69, 2.2, bank, 42.71, back - 0.8, 12));
  roofs.push(shaft(0.08, 1.71, 1.82, bank, 44.64, back - 0.8));
  // A square clock tower across the street, with an open belfry and a steep lead cap.
  const x = 22.63, z = -115;
  city.push(block(8.53, 34.6, 8.53, x, 17.3, z, 0.74, 0.95));
  for (const h of [19.5, 25.3, 34.6, 37.31]) stone.push(box(9.6, 0.58, 9.6, x, h, z));
  for (const s of [-1, 1]) {
    stone.push(box(0.71, 17.9, 9.11, x + s * 4.01, 25.47, z));
    for (const t of [-1, 1]) stone.push(box(1.05, 2.71, 1.05, x + s * 3.63, 36, z + t * 3.63));
    light(x + s * 1.54, 22.62, z + 4.31, 1.08, 3.73, 0.59);
  }
  roofs.push(box(5.43, 2.7, 5.43, x, 36, z));
  for (let i = -1; i <= 1; i++) light(x + i * 1.91, 36, z + 2.74, 1.1, 1.87, 0.61);
  roofs.push(shaft(3.62, 7.42, 1.18, 0, 0, 0, 4).rotateY(Math.PI / 4).translate(x, 38.17, z),
    shaft(0.03, 3.64, 2.36, 0, 0, 0, 4).rotateY(Math.PI / 4).translate(x, 39.91, z));
  stone.push(shaft(0.05, 0.17, 1.08, x, 41.28, z));
  const face = new THREE.Mesh(new THREE.CircleGeometry(3.46, 48).translate(x, 30, z + 4.41), new THREE.MeshBasicMaterial({ map: dial(), color: 0xd1d1e0, fog: false }));
  face.renderOrder = 6;
  root.add(face);
  stone.push(solid(new THREE.TorusGeometry(3.61, 0.25, 6, 48).translate(x, 30, z + 4.42)));
  // Leave a low saddle of quiet roofs behind the hunter.
  for (const s of [-1, 1]) for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 12; i++) {
      const x = s * (9.4 + i * (8.2 + layer * 4)), z = -102 - roll() * 11 - layer * 69;
      const w = (6.45 + roll() * 3.66) * (1 + 0.49 * layer), h = 8 + roll() * 6 + layer * 9 + Math.min(i * 1.31, 6.3);
      const ridge = 2 + roll() * 3, angle = roll() * 0.46 - 0.23;
      city.push(box(w, h, 8, 0, h / 2, 0, 0.58 + roll() * 0.39).rotateY(angle).translate(x, 0, z));
      roofs.push(shaft(1.8, 7.3, ridge, 0, 0, 0, 4).rotateY(Math.PI / 4).scale(w / 9.6, 1, 0.9).rotateY(angle).translate(x, h + ridge / 2, z));
      const stack = 2 + roll() * 4;
      city.push(box(0.91, stack, 1.25, 0, stack / 2, 0).rotateZ(roll() * 0.18 - 0.09).translate(x + w * 0.23, h, z));
      if (i > 0) for (let j = 0; j < 4; j++) if (roll() < 0.61) {
        const u = w * (j - 1.5) * 0.22;
        light(x + u * Math.cos(angle) + 4.17 * Math.sin(angle), h - 2.12, z - u * Math.sin(angle) + 4.17 * Math.cos(angle), 0.92, 1.72, 0.41);
      }
    }
  }
  add(root, stone, matter(skins.flag, { scale: [0.09, 0.09], baked: true, far: true }), 6.1);
  add(root, roofs, matter(skins.slate, { scale: [0.12, 0.12], baked: true, far: true }), 6.2);
  add(root, city, matter(skins.plaster, { tint: 0x918da4, scale: [0.08, 0.08], baked: true, far: true }), 6.3);

  const hills: Pieces = [];
  for (let layer = 0; layer < 2; layer++) {
    const depth = 224 + layer * 118, h = new THREE.PlaneGeometry(depth * 2, 1, 128, 5);
    const v = h.getAttribute('position');
    for (let i = 0; i <= 128; i++) {
      const u = i / 64 - 1, x = u * depth, z = -depth + Math.sin(i * 0.27) * 16;
      const high = depth * (0.055 + smooth(0.038, 0.19, Math.abs(u)) * (0.118 + layer * 0.057 + 0.026 * Math.cos(i * 0.42 + layer * 4) + 0.021 * roll()));
      for (let j = 0; j <= 5; j++) {
        const y = high * (1 - j * 0.2) - 4, d = z + j * 8 + roll() * 4;
        v.setXYZ(i + j * 129, x, y, d);
        if (j > 0 && j < 4 && Math.abs(u) > 0.12 && Math.abs(u) < 0.47 && roll() < 0.54) {
          for (let k = 0; k < 4; k++) light(x + roll() * 6, y + roll() * 1.93, d + 6, 0.34 + roll() * 0.48, 0.46, 0.26 + roll() * 0.26);
        }
      }
    }
    h.computeVertexNormals();
    hills.push(shaded(wrapped(h), (_x, y) => 0.56 + 0.42 * clamp(y / 48)));
  }
  add(root, hills, matter(skins.plaster, { tint: 0x444064, scale: [0.04, 0.04], baked: true, far: true }), 8);
  const dots = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  add(root, lights, dots, 6);
  return dots;
}

/** A low bank of mist in each gap between roofs. */
function fog(root: THREE.Group): void {
  const layers: Pieces = [];
  for (const [z, high] of [[-87, 20], [-153, 34], [-211, 51]] as const) {
    layers.push(new THREE.PlaneGeometry(-z * 2.5, high + 12).translate(0, high / 2 - 6, z));
  }
  add(root, layers, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air },
    vertexShader: 'varying vec3 vAt; varying vec2 vUv; void main() { vAt = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${AIR}${NOISE}
      varying vec3 vAt; varying vec2 vUv;
      void main() {
        float n = noise2(vec2(vAt.x * 0.055 + uTime * 0.046, vAt.z + vUv.y * 3.2));
        float a = 1.0 - smoothstep(0.33, 1.0, vUv.y + (n - 0.35) * 0.35);
        vec3 color = skyAt(normalize(vec3(vAt.x - uEye.x, 4.0, vAt.z - uEye.z)));
        gl_FragColor = vec4(film(color), a * uThick * 119.0);
        #include <colorspace_fragment>
      }`,
  }), 11);
}

function searchlights(root: THREE.Group) {
  const strength = { value: 0 };
  const light = new THREE.ShaderMaterial({
    uniforms: { uPower: strength }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uPower; varying vec2 vUv;
      void main() {
        float t = vUv.y, r = abs(vUv.x - 0.5) * 2.0 / (0.042 + t);
        float a = (1.0 - smoothstep(0.09, 1.0, r)) * (1.0 - smoothstep(0.0, 0.98, t));
        gl_FragColor = vec4(0.61, 0.79, 1.0, a * uPower * 0.52);
      }`,
  });
  const fan = new THREE.PlaneGeometry(13, 53).translate(0, 26.5, 0);
  const beam = (x: number, y: number, z: number) => {
    const m = new THREE.Mesh(fan, light);
    m.position.set(x, y, z);
    m.renderOrder = 11.5;
    root.add(m);
    return m;
  };
  return { strength, left: beam(-16.6, 16, -121), right: beam(15.5, 17, -120), cross: beam(46, 20, -149) };
}

/** Leave the front of the jambs clear at z = 0.22 for the frame on the open way. */
function vault(skins: Skins) {
  const stone: Pieces = [], steel: Pieces = [], gold: Pieces = [];
  const half = GATE_W / 2, edge = WALL_W / 2;
  const stud = new THREE.CylinderGeometry(0.049, 0.072, 0.049, 7).rotateX(HALF);
  const bolt = (x: number, y: number) => gold.push(solid(stud.clone().translate(x, y, 0.143)));
  let last = -edge;
  for (const lane of LANES) {
    const left = lane - half;
    stone.push(block(left - last, WALL_H, 1, (left + last) / 2, WALL_H / 2, -0.5, 0.54, 0.71));
    last = lane + half;
    stone.push(block(GATE_W, WALL_H - GATE_H, 1, lane, (WALL_H + GATE_H) / 2, -0.5, 0.61, 0.72));
    steel.push(box(GATE_W + 0.81, 0.41, 0.19, lane, GATE_H + 0.205, 0.032),
      box(GATE_W + 0.69, 0.55, 0.11, lane, GATE_H + 0.701, 0.019, 0.81));
    gold.push(box(GATE_W + 0.18, 0.065, 0.12, lane, GATE_H + 0.045, 0.105));
    for (let i = -3; i <= 3; i++) bolt(lane + i * 0.49, GATE_H + 0.252);
    for (const side of [-1, 1]) {
      const jamb = lane + side * (half + 0.205);
      steel.push(box(0.41, GATE_H, 0.19, jamb, GATE_H / 2, 0.032),
        box(0.416, 0.32, 0.21, jamb, 0.16, 0.053, 0.72));
      gold.push(box(0.065, GATE_H, 0.12, jamb - side * 0.16, GATE_H / 2, 0.105));
      for (const y of [0.46, 1.4, 1.9, 2.4, 3.47]) bolt(jamb + side * 0.057, y);
      for (const y of [0.94, 2.94]) {
        steel.push(box(0.26, 0.39, 0.08, jamb + side * 0.064, y, 0.137),
          shaft(0.088, 0.088, 0.57, jamb - side * 0.036, y, 0.121, 10));
        for (const s of [-1, 1]) gold.push(shaft(0.095, 0.095, 0.078, jamb - side * 0.036, y + s * 0.25, 0.121));
      }
    }
  }
  stone.push(block(edge - last, WALL_H, 1, (last + edge) / 2, WALL_H / 2, -0.5, 0.54, 0.71));
  for (const s of [-1, 1]) {
    const x = s * (edge - 0.54);
    stone.push(box(0.83, 4.2, 0.21, x, 2.44, 0.012), box(1.04, 0.5, 0.38, x, 0.25, 0.008),
      box(1.04, 0.39, 0.38, x, 4.59, 0.008));
    gold.push(box(0.96, 0.085, 0.29, x, 0.53, 0.059), box(0.96, 0.085, 0.29, x, 4.35, 0.059));
  }
  // A plain beam behind the fuse, then a projecting course of cut stone.
  steel.push(box(WALL_W, 0.61, 1.2, 0, WALL_H + 0.2, -0.445));
  gold.push(box(WALL_W, 0.082, 0.26, 0, WALL_H - 0.151, 0.052));
  stone.push(box(WALL_W, 0.21, 1.27, 0, WALL_H + 0.61, -0.428), box(WALL_W, 0.32, 1.15, 0, WALL_H + 0.87, -0.48));
  for (let i = -5; i <= 5; i++) stone.push(box(WALL_W / 11 - 0.018, 0.19, 1.36, i * WALL_W / 11, WALL_H + 1.115, -0.416));
  return [
    { shape: mergeGeometries(stone), material: matter(skins.flag, { tint: 0xb5b8cc, baked: true, scale: [0.31, 0.31] }) },
    { shape: mergeGeometries(steel), material: matter(skins.metal, { tint: 0x7283a3, metal: 0.51, baked: true }) },
    { shape: mergeGeometries(gold), material: brass(skins) },
  ];
}

export class Heist extends Place {
  private readonly row = new THREE.Group();
  private readonly wake = { value: 0 };
  private readonly posts: ReturnType<typeof lampPosts>;
  private readonly beams: ReturnType<typeof searchlights>;
  private readonly distant: THREE.MeshBasicMaterial;
  private readonly kit: ReturnType<typeof vault>;
  private time = 0;

  constructor() {
    super({
      floor: 0x5a5660, hours: NIGHT,
      motes: { early: ['0.18, 0.26, 0.46', '0.4, 0.52, 0.72'], late: ['0.65, 0.29, 0.06', '1.0, 0.73, 0.28'], fall: [-2.8, 1.86] },
      // A few pinpricks through the gaps in the clouds. Soften the moon behind them.
      sky: `
        vec2 p = d.xy / max(0.2, -d.z) * 74.0;
        float star = smoothstep(0.972, 1.0, hash2(floor(p))) * (1.0 - smoothstep(0.0, 0.11, length(fract(p) - 0.5)));
        c = mix(c, skyAt(d) + uSunColor * 0.22, smoothstep(0.998, 0.9995, s));
        c += vec3(0.22, 0.28, 0.4) * star * (1.0 - body) * smoothstep(0.12, 0.34, d.y);`,
    });
    const skins = surfaces();
    pave(this.root, skins);
    this.root.add(this.row);
    houses(this.row, skins, glass(this.wake));
    this.posts = lampPosts(this.row, skins);
    this.distant = skyline(this.root, skins);
    fog(this.root);
    this.beams = searchlights(this.root);
    this.kit = vault(skins);
    this.paint(1);
  }

  protected lamps(lamp: number): void {
    for (let i = 0; i < this.posts.length; i++) {
      const set = this.posts[i]!, lit = i ? smooth(0.49, 0.73, lamp) : 1;
      set.bulb.color.setScalar(0.045 + lit * (0.66 + lamp * 0.39));
      set.light.opacity = (0.48 + lamp * 0.44) * lit;
    }
    this.distant.color.setScalar(0.41 + lamp * 0.49);
    const power = smooth(0.75, 1, lamp);
    this.beams.strength.value = power;
    this.beams.left.visible = this.beams.right.visible = this.beams.cross.visible = power > 0;
  }

  protected slide(distance: number, hop: number, dt: number): void {
    this.row.position.z = distance % ROW;
    this.wake.value = 0.32 * smooth(0.4, 0.53, hop);
    this.time += dt;
    this.beams.left.rotation.z = 0.52 + 0.43 * Math.sin(this.time * 0.54);
    this.beams.right.rotation.z = -0.43 + 0.36 * Math.sin(this.time * 0.47 + 1.2);
    this.beams.cross.rotation.z = 0.59 + 0.25 * Math.sin(this.time * 0.69 + 2.8);
  }

  wall(): THREE.Object3D[] {
    return this.kit.map(({ shape, material }, i) => {
      const mesh = new THREE.Mesh(shape, material);
      mesh.castShadow = i === 0;
      mesh.receiveShadow = i < 2;
      mesh.renderOrder = 2 - i * 0.1;
      return mesh;
    });
  }
}
