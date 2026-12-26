import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { air } from './air.ts';
import { C } from './palette.ts';

/**
 * The drawn look, for whatever is alive: the ninja, the giant, its hand and the coins. Three flat tones,
 * a hard edge of evening light, and an ink line. The world around them is painted with real light instead, in `matter.ts`.
 */
export const press = {
  /** World units per CSS pixel, one unit from the camera. */
  uPx: { value: 0.001 },
  /** Evening light that catches the edges of things. */
  uRim: { value: new THREE.Color(0xffffff) },
  /** Colour cast of the current mood. */
  uTint: { value: new THREE.Color(0xffffff) },
  /** Far things fade towards the horizon. */
  uHaze: { value: new THREE.Color(0xffffff) },
  uTime: { value: 0 },
};

/** Value noise, for clouds and the grain of the paper. */
export const NOISE = /* glsl */ `
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}`;

const inks = new Map<string, THREE.MeshLambertMaterial>();

export interface Paint { material: THREE.MeshLambertMaterial; base: THREE.Color; shade: THREE.Color }

/** A paint whose colours can be changed later, for things that follow the mood. */
export function mixPaint(base: number, shade: number, side: THREE.Side = THREE.FrontSide): Paint {
  const uBase = { value: new THREE.Color(base) };
  const uShade = { value: new THREE.Color(shade) };
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, side });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBase, uShade, uRim: press.uRim, uTint: press.uTint, uSun: air.uSun });
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `uniform vec3 uBase, uShade, uTint, uRim, uSun;\nvoid main() {`)
      .replace('#include <opaque_fragment>', `
        // A drawing has its own light: soft from the front, so the shapes always read, and the sun hard along the edges.
        float lit = max(dot(normal, normalize((viewMatrix * vec4(-0.42, 0.8, 0.55, 0.0)).xyz)), 0.0);
        vec3 mid = mix(uShade, uBase, 0.55);
        vec3 tone = mix(uShade, mid, smoothstep(0.1, 0.14, lit));
        tone = mix(tone, uBase, smoothstep(0.52, 0.57, lit));
        float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        vec3 sunny = normalize((viewMatrix * vec4(uSun.x, uSun.y + 0.55, uSun.z * 0.4, 0.0)).xyz);
        tone = mix(tone, uRim, smoothstep(0.5, 0.56, edge) * smoothstep(0.18, 0.3, dot(normal, sunny)));
        outgoingLight = tone * uTint;
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'drawn';
  return { material, base: uBase.value, shade: uShade.value };
}

export function paint(base: number, shade: number): THREE.MeshLambertMaterial {
  const key = `${base},${shade}`;
  let m = inks.get(key);
  if (!m) inks.set(key, (m = mixPaint(base, shade).material));
  return m;
}

const lines = new Map<number, THREE.ShaderMaterial>();
/** Draws the inside of a slightly swollen copy, which leaves a line around the shape. */
export function lineMaterial(width: number): THREE.ShaderMaterial {
  let m = lines.get(width);
  if (!m) {
    m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uWidth: { value: width }, uInk: { value: new THREE.Color(C.ink) }, uPx: press.uPx, uHaze: press.uHaze },
      vertexShader: /* glsl */ `
        uniform float uWidth, uPx; varying float vFar;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          float far = -p.z;
          p.xyz += normalize(normalMatrix * normal) * uWidth * clamp(17.0 / far, 0.42, 1.5) * uPx * far;
          vFar = far;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uInk, uHaze; varying float vFar;
        void main() {
          gl_FragColor = vec4(mix(uInk, uHaze, smoothstep(95.0, 200.0, vFar) * 0.4), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    lines.set(width, m);
  }
  return m;
}

const hulls = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** Corners must share one normal, or the line splits open at every edge. */
export function hull(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  let h = hulls.get(geometry);
  if (!h) {
    const bare = geometry.clone();
    for (const name of Object.keys(bare.attributes)) if (name !== 'position') bare.deleteAttribute(name);
    h = mergeVertices(bare, 1e-3);
    h.computeVertexNormals();
    hulls.set(geometry, h);
  }
  return h;
}

export function outline(mesh: THREE.Mesh, width = 3.2): THREE.Mesh {
  mesh.add(new THREE.Mesh(hull(mesh.geometry), lineMaterial(width)));
  return mesh;
}

/** One inked, shadow-casting part of something. */
export function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, width = 3.2): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return width ? outline(m, width) : m;
}

/**
 * Joins every part that never moves on its own into one shape per paint. Sending a part to the graphics card
 * costs the same whether it is a finger or a castle, so a giant of 140 parts is slower than a mountain range.
 * Anything in `moving` is left alone, with all it carries.
 */
export function fuse(root: THREE.Object3D, moving: readonly THREE.Object3D[] = []): void {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), piles = new Map<string, { material: THREE.Material; cast: boolean; list: THREE.BufferGeometry[] }>(), used: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (moving.includes(o)) return;
    if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) {
      const material = o.material as THREE.Material, bare = material instanceof THREE.ShaderMaterial, key = `${material.uuid}${o.castShadow}`;
      let g = (o.geometry as THREE.BufferGeometry).clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && (bare || name !== 'uv')) g.deleteAttribute(name);
      if (g.index) g = g.toNonIndexed();
      const place = home.clone().multiply(o.matrixWorld);
      g.applyMatrix4(place);
      // A mirrored part would be inside out.
      if (place.determinant() < 0) for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k++) { const x = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, x); }
      const pile = piles.get(key) ?? { material, cast: o.castShadow, list: [] };
      pile.list.push(g); piles.set(key, pile); used.push(o);
    }
    for (const child of [...o.children]) visit(child);
  };
  for (const child of [...root.children]) visit(child);
  for (const o of used) {
    // Something moving or see-through may hang from a joined part: it keeps its place.
    for (const child of [...o.children]) if (!used.includes(child as THREE.Mesh)) root.attach(child);
  }
  for (const o of used) o.removeFromParent();
  for (const { material, cast, list } of piles.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = cast;
    root.add(mesh);
  }
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
