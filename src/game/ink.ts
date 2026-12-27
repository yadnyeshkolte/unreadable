import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { air } from './air.ts';
import { C } from './palette.ts';

/**
 * The drawn look, for coins and effects: three flat tones, a hard edge of evening light, and an ink line.
 * Everything with a body, and the world around it, has real light instead, in `matter.ts`.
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
uniform sampler2D uNoise;
// One look-up blends the four corners. Working them out here for every layer of cloud keeps a small graphics chip busy.
float noise2(vec2 p) { vec2 i = floor(p), f = p - i; return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r; }`;

const inks = new Map<string, THREE.MeshLambertMaterial>();

interface Paint { material: THREE.MeshLambertMaterial; base: THREE.Color; shade: THREE.Color }

/** A paint whose colours can be changed later, for things that follow the mood. */
function mixPaint(base: number, shade: number, side: THREE.Side = THREE.FrontSide): Paint {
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
