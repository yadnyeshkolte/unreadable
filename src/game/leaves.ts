import * as THREE from 'three';
import { AIR, air } from './air.ts';
import { canvasTexture } from './ink.ts';
import { dice } from './matter.ts';

export interface Leaf { x: number; y: number; z: number; size: number; tone: number; /** Outwards from the middle of the crown, for round shading. */ nx: number; ny: number; nz: number; /** How deep inside the crown, 0 outside. */ deep: number }

/** Four sprays of leaves and four plumes of grass on one sheet. White is lit by the shader. */
function sheet(): THREE.CanvasTexture {
  return canvasTexture(1024, 512, (g) => {
    const roll = dice(63);
    for (let k = 0; k < 4; k++) {
      g.save(); g.beginPath(); g.rect(k * 256, 0, 256, 256); g.clip(); g.translate(k * 256 + 128, 128);
      for (let i = 0; i < 46; i++) {
        const a = roll() * 6.28, r = Math.sqrt(roll()) * 92, s = 15 + roll() * 13, v = Math.floor(150 + roll() * 105);
        g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(roll() * 6.28); g.fillStyle = `rgb(${v},${v},${v})`;
        // A small maple leaf: five points.
        g.beginPath(); for (let p = 0; p < 10; p++) { const b = (p / 10) * Math.PI * 2 - Math.PI / 2, q = p % 2 ? s * 0.42 : s * (p === 0 ? 1.15 : p === 4 || p === 6 ? 0.7 : 1); g.lineTo(Math.cos(b) * q, Math.sin(b) * q); } g.closePath(); g.fill();
        g.restore();
      }
      g.restore();
      // Tall grass with feathery heads.
      g.save(); g.beginPath(); g.rect(k * 256, 256, 256, 256); g.clip(); g.translate(k * 256 + 128, 512); g.lineCap = 'round';
      for (let i = 0; i < 15; i++) {
        const lean = (roll() - 0.5) * 190, tall = 120 + roll() * 105, x = (roll() - 0.5) * 60, v = Math.floor(95 + roll() * 60);
        g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 4.5; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + lean * 0.15, -tall * 0.6, x + lean * 0.5, -tall); g.stroke();
        if (i % 2) continue;
        const w = 205 + Math.floor(roll() * 50); g.strokeStyle = `rgb(${w},${w},${w})`; g.lineWidth = 11; g.beginPath(); g.moveTo(x + lean * 0.36, -tall * 0.8); g.quadraticCurveTo(x + lean * 0.5, -tall, x + lean * 0.72, -tall * 1.03); g.stroke();
      }
      g.restore();
    }
  });
}

let picture: THREE.CanvasTexture | undefined;

/** Thousands of leaves or grass clumps in one draw call. Light shines through them, and the wind moves them. */
export function buildLeaves(leaves: readonly Leaf[], inside: number, outside: number, grass = false): THREE.Mesh {
  picture ??= sheet();
  const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1);
  if (grass) plane.translate(0, 0.5, 0);
  g.index = plane.index;
  g.setAttribute('position', plane.getAttribute('position'));
  g.setAttribute('uv', plane.getAttribute('uv'));
  const at = new Float32Array(leaves.length * 4), out = new Float32Array(leaves.length * 4), kind = new Float32Array(leaves.length * 2);
  leaves.forEach((l, i) => { at.set([l.x, l.y, l.z, l.size], i * 4); out.set([l.nx, l.ny, l.nz, l.deep], i * 4); kind.set([i % 4, l.tone], i * 2); });
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute('aOut', new THREE.InstancedBufferAttribute(out, 4));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 2));
  g.instanceCount = leaves.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true,
    uniforms: { ...air, uSheet: { value: picture }, uIn: { value: new THREE.Color(inside) }, uOut: { value: new THREE.Color(outside) } },
    vertexShader: /* glsl */ `
      attribute vec4 aAt, aOut; attribute vec2 aKind; uniform float uTime; varying vec2 vUv; varying vec3 vOut, vAt; varying vec2 vLook;
      void main() {
        vec3 root = (modelMatrix * vec4(aAt.xyz, 1.0)).xyz;
        // Slow gusts travel along the walkway, and every leaf trembles on top of them.
        float gust = 0.5 + 0.5 * sin(uTime * 0.9 + aAt.z * 0.16 + aAt.x * 0.2), shake = sin(uTime * (3.2 + aKind.y * 2.5) + aKind.y * 40.0);
        vec2 q = position.xy;
        ${grass ? 'root.x += q.y * q.y * aAt.w * (gust * 0.34 + shake * 0.05); vec4 p = viewMatrix * vec4(root + vec3(0.0, q.y * aAt.w, 0.0), 1.0); p.x += q.x * aAt.w;' : `
        float turn = aKind.y * 6.28 + shake * 0.1 + gust * 0.12, c = cos(turn), s = sin(turn);
        root += vec3(gust * 0.3 + shake * 0.04, shake * 0.05, 0.0);
        vec4 p = viewMatrix * vec4(root, 1.0); p.xy += mat2(c, s, -s, c) * q * aAt.w;`}
        vUv = (uv + vec2(aKind.x, ${grass ? '0.0' : '1.0'})) / vec2(4.0, 2.0);
        vOut = aOut.xyz; vAt = root; vLook = vec2(aKind.y, ${grass ? '1.0 - q.y' : 'aOut.w'});
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `${AIR} uniform sampler2D uSheet; uniform vec3 uIn, uOut; varying vec2 vUv; varying vec3 vOut, vAt; varying vec2 vLook;
      void main() {
        vec4 t = texture2D(uSheet, vUv);
        float a = clamp((t.a - 0.45) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0);
        if (a < 0.05) discard;
        vec3 to = normalize(vAt - uEye), body = mix(uIn, uOut, clamp(vLook.x * 0.9 + (0.5 - vLook.y) * 0.5, 0.0, 1.0)) * (0.55 + t.r * 0.6);
        float open = 1.0 - vLook.y * 0.72, face = max(dot(vOut, uSun), 0.0);
        // Light that has passed through the leaf: strongest when you look towards the sun, and richer in colour.
        float through = pow(max(dot(to, uSun), 0.0), 3.0) * 0.75 + 0.22;
        vec3 light = body * mix(uBounce, uSkyLight, vOut.y * 0.5 + 0.5) * open + body * uSunColor * face * 0.2 * open + body * body * uSunColor * through * open * 0.62;
        light += body * vec3(1.0, 0.45, 0.14) * uLamp * 0.3 * exp(-abs(vAt.y - 4.0) * 0.35);
        gl_FragColor = vec4(film(veil(light, vAt)), a);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** The leaves of one tree: a few round clouds of them. */
export function crown(x: number, y: number, z: number, wide: number, count: number, seed: number, into: Leaf[]): void {
  const roll = dice(seed * 7919 + 13), lumps = Array.from({ length: 6 }, (_, i) => { const a = i * 1.05 + roll(); return [Math.cos(a) * wide * 0.52, (roll() - 0.3) * wide * 0.5, Math.sin(a) * wide * 0.52, wide * (0.42 + roll() * 0.2)] as const; });
  for (let i = 0; i < count; i++) {
    const [lx, ly, lz, r] = lumps[i % 6]!, up = roll() * 2 - 1, a = roll() * 6.283, flat = Math.sqrt(1 - up * up), k = 0.55 + roll() * 0.45;
    const nx = Math.cos(a) * flat, nz = Math.sin(a) * flat;
    into.push({ x: x + lx + nx * r * k, y: y + ly + up * r * k * 0.72, z: z + lz + nz * r * k, size: 1.75 + roll() * 0.8, tone: roll(), nx, ny: up, nz, deep: Math.max(0, Math.min(1, (1 - k) * 1.1 + (0.35 - up) * 0.4)) });
  }
}
