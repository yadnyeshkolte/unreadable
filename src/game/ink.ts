import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { C } from './palette.ts';

/**
 * The printed-comic look. Colour is flat, shadow is a screen of print dots,
 * and every shape carries an ink line that stays readable at any distance.
 */
export const press = {
  /** Size of a print dot, in real pixels. */
  uDot: { value: 7 },
  /** World units per CSS pixel, one unit from the camera. */
  uPx: { value: 0.001 },
  /** Colour cast of the current mood. */
  uTint: { value: new THREE.Color(0xffffff) },
  /** Far things fade towards the horizon. */
  uHaze: { value: new THREE.Color(0xffffff) },
  uTime: { value: 0 },
};

/** Turns "how much ink" (0 to 1) into a screen of dots. */
export const DOTS = /* glsl */ `
float dots(vec2 at, float size, float amount) {
  vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * at / size;
  float d = length(fract(p) - 0.5);
  float r = amount * 0.76;
  float soft = 0.75 / size;
  return amount <= 0.0 ? 0.0 : 1.0 - smoothstep(r - soft, r + soft, d);
}`;

const inks = new Map<string, THREE.MeshLambertMaterial>();

export interface Paint { material: THREE.MeshLambertMaterial; base: THREE.Color; shade: THREE.Color }

/** A paint whose colours can be changed later, for things that follow the mood. */
export function mixPaint(base: number, shade: number, side: THREE.Side = THREE.FrontSide): Paint {
  const uBase = { value: new THREE.Color(base) };
  const uShade = { value: new THREE.Color(shade) };
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, side });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBase, uShade, uDot: press.uDot, uTint: press.uTint });
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `uniform vec3 uBase, uShade, uTint; uniform float uDot;\n${DOTS}\nvoid main() {`)
      .replace('#include <opaque_fragment>', `
        float lit = reflectedLight.directDiffuse.g;
        float want = 1.0 - smoothstep(0.02, 0.62, lit);
        outgoingLight = mix(uBase, uShade, dots(gl_FragCoord.xy, uDot, want)) * uTint;
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'ink';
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
