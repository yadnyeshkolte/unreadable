import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { C } from './palette.ts';

/**
 * The woodblock look. Every surface has three flat tones, a thin edge of moonlight,
 * and an ink line that stays readable at any distance.
 */
export const press = {
  /** World units per CSS pixel, one unit from the camera. */
  uPx: { value: 0.001 },
  /** Moonlight that catches the edges of things. */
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
export function mixPaint(base: number, shade: number, side: THREE.Side = THREE.FrontSide, floor = false): Paint {
  const uBase = { value: new THREE.Color(base) };
  const uShade = { value: new THREE.Color(shade) };
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, side });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBase, uShade, uRim: press.uRim, uTint: press.uTint });
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `uniform vec3 uBase, uShade, uTint, uRim;\nvoid main() {`)
      .replace('#include <opaque_fragment>', `
        float lit = reflectedLight.directDiffuse.g;
        vec3 mid = mix(uShade, uBase, 0.55);
        vec3 tone = mix(uShade, mid, smoothstep(0.06, 0.1, lit));
        tone = mix(tone, uBase, smoothstep(0.5, 0.56, lit));
        // The moon is behind everything, so it shows on edges that face up and away.
        float edge = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        float up = smoothstep(-0.1, 0.7, normal.y);
        ${floor ? 'tone = mix(tone, uRim, smoothstep(0.35, 1.0, edge) * 0.4);' : 'tone = mix(tone, uRim, smoothstep(0.62, 0.7, edge) * up * 0.8);'}
        outgoingLight = tone * uTint;
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `woodblock${floor}`;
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
