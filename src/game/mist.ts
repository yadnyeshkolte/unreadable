import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air } from './air.ts';
import { NOISE } from './ink.ts';

/** How far away each sheet hangs. Each one is as high as it takes to reach the same line under the giant's nose. */
const SHEETS = [-24, -32, -41, -51, -61, -71];
/** The eye the heights are worked out for, and the height of the fog where the giant stands. */
const EYE = { y: 4.6, z: 9.2 }, TOP = 8.6, AT = -72;
/** Room above the line for the billows. */
const ROOM = 1.7;

/**
 * A bank of fog across the end of the road. It hides where the road stops and what the giant stands on, so there is
 * nothing solid that would have to come nearer while the runner runs on. `rolled` is 0 with no fog and 1 when it is all there.
 */
export function bank(rolled: { value: number }): THREE.Mesh {
  const sheets = SHEETS.map((z, i) => {
    const line = EYE.y + (TOP - EYE.y) * (EYE.z - z) / (EYE.z - AT), high = line * ROOM + 2, wide = (EYE.z - z) * 3.4;
    const g = new THREE.PlaneGeometry(wide, high).translate(0, high / 2 - 2, z);
    const layer = new Float32Array(g.getAttribute('position').count * 2);
    for (let v = 0; v < layer.length; v += 2) { layer[v] = i / (SHEETS.length - 1); layer[v + 1] = line; }
    return g.setAttribute('aSheet', new THREE.BufferAttribute(layer, 2));
  });
  // Farthest first, because they lie over each other.
  const mesh = new THREE.Mesh(mergeGeometries(sheets.reverse()), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air, uRolled: rolled },
    vertexShader: `attribute vec2 aSheet; varying vec2 vSheet; varying vec3 vAt;
      void main() { vAt = position; vSheet = aSheet; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${AIR}${NOISE}
      uniform float uRolled; varying vec2 vSheet; varying vec3 vAt;
      void main() {
        float near = 1.0 - vSheet.x, far = ${EYE.z.toFixed(1)} - vAt.z, turn = near * 17.0;
        // Measured in how big it looks, so near billows are not huge.
        vec2 q = vec2(vAt.x, vAt.y * 1.5) / far * 17.0;
        float drift = uTime * (0.1 + near * 0.12);
        float big = noise2(q * 0.55 + vec2(turn + drift, turn * 0.7 - uTime * 0.05));
        float small = noise2(q * 1.5 + vec2(turn * 1.7 - drift * 1.4, uTime * 0.09)), fine = noise2(q * 3.9 + vec2(drift, turn));
        float puff = big * 0.55 + small * 0.31 + fine * 0.14;
        // The far sheets come first.
        float here = smoothstep(vSheet.x * 0.55, vSheet.x * 0.55 + 0.45, uRolled);
        float h = vAt.y / vSheet.y + (1.0 - here) * 0.8;
        float body = 1.0 - smoothstep(-0.2, 0.17, h - 0.5 - puff * 0.86);
        // It thins out above the ground, so no sheet draws a line across the road.
        float a = body * here * mix(0.96, 0.42, near) * smoothstep(-0.2, 2.2, vAt.y);
        vec3 d = normalize(vec3(vAt.x, 3.0, vAt.z));
        vec3 c = skyAt(d) * 1.05 + uSkyLight * 0.16 + uGlow * 0.05;
        // Light catches the upper side of each billow. Deep down it is dimmer.
        float crest = smoothstep(0.2, 0.75, small * 0.6 + fine * 0.4) * smoothstep(0.15, 0.95, h);
        c *= mix(0.66, 1.45, crest);
        gl_FragColor = vec4(film(c), a);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 11.6;
  return mesh;
}
