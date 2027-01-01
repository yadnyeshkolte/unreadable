import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, air } from './air.ts';
import { NOISE } from './ink.ts';

/** Sheets of billows between the giant and the runner. They all drift nearer, one place after the other. */
const SHEETS = 4, BACK = -73, FRONT = -19;
/** The eye the heights are worked out for, and the height of the fog where the giant stands. */
const EYE = { y: 4.6, z: 9.2 }, TOP = 8.6, AT = -72;
/** Room above the line for the billows. */
const ROOM = 1.75;
/** Low fog comes nearer more slowly than the road does, or it would race past. */
const DRIFT = 0.4;
/** Rags of fog torn off the bank. They come towards the runner and part to both sides. */
const RAGS = 16, STRETCH = 48;

/**
 * Billows. Every sheet moves one place nearer and then hands its picture to the place in front of it, so the bank keeps
 * rolling towards the runner for ever, and the farthest is always drawn first.
 */
function billows(rolled: { value: number }): THREE.Mesh {
  const sheets = Array.from({ length: SHEETS }, (_, i) => {
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), place = new Float32Array(g.getAttribute('position').count).fill(i);
    return g.setAttribute('aPlace', new THREE.BufferAttribute(place, 1));
  });
  return new THREE.Mesh(mergeGeometries(sheets), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air, uRolled: rolled },
    vertexShader: /* glsl */ `
      attribute float aPlace; uniform float uTime; varying vec3 vAt; varying vec3 vSheet;
      void main() {
        float roll = uTime * 0.16, near = (aPlace + fract(roll)) / ${SHEETS.toFixed(1)}, far;
        vAt.z = mix(${BACK.toFixed(1)}, ${FRONT.toFixed(1)}, near);
        far = ${EYE.z.toFixed(1)} - vAt.z;
        // Each one is as high as it takes to reach the same line under the giant's nose.
        float line = ${EYE.y.toFixed(1)} + far * ${((TOP - EYE.y) / (EYE.z - AT)).toFixed(5)};
        vAt.x = position.x * far * 3.4;
        vAt.y = position.y * (line * ${ROOM.toFixed(2)} + 2.0) - 2.0;
        // The picture belongs to the sheet and not to the place.
        vSheet = vec3(near, line, mod(aPlace - floor(roll), 64.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: /* glsl */ `${AIR}${NOISE}
      uniform float uRolled; varying vec3 vAt, vSheet;
      void main() {
        float near = vSheet.x, h = vAt.y / vSheet.y;
        // The far sheets come first, and rise out of the ground.
        float here = smoothstep(near * 0.5, near * 0.5 + 0.5, uRolled);
        h += (1.0 - here) * 0.9;
        if (h > 1.62) discard;
        // No wind from the side. The sheets come nearer, and the billows pour down their front, towards the runner.
        vec2 q = vec2(vAt.x, vAt.y * 1.08 + uTime * (0.45 + near * 0.35)) * 0.29 + vSheet.z * vec2(17.0, 5.0);
        // Folds: slow eddies carry the small billows round.
        vec2 eddy = vec2(noise2(q * 0.42 + uTime * 0.05), noise2(q * 0.42 + 31.0 - uTime * 0.05)) - 0.5;
        q += eddy * 1.7;
        float big = noise2(q * 0.62), small = noise2(q * 1.5 + 9.0), puff = big * 0.47 + small * 0.37 + noise2(q * 3.9 + vec2(0.0, uTime * 0.12)) * 0.16;
        // Thick enough to hide the road below, torn open along the top.
        float body = 1.0 - smoothstep(-0.07, 0.15, h - 0.3 - puff * 1.25);
        float a = body * here * mix(0.98, 0.68, near) * smoothstep(0.0, 0.16, near) * (1.0 - smoothstep(0.78, 1.0, near));
        // It thins out above the ground, so no sheet draws a line across the road.
        a *= smoothstep(-0.2, 2.4, vAt.y);
        if (a < 0.012) discard;
        // Compare how thick it is here and a step towards the light: that side of each billow is bright, the other lies in its shadow.
        float lit = clamp(((big - noise2(q * 0.62 + vec2(-0.22, 0.285))) * 1.9 + (small - 0.5) * 0.9 + (puff - 0.5) * 0.5 + 0.48), 0.0, 1.0), deep = smoothstep(0.1, 1.05, h);
        vec3 d = normalize(vec3(vAt.x, 3.0, vAt.z));
        vec3 sky = skyAt(d), c = sky * mix(0.86, 1.04, deep) + uSkyLight * 0.17;
        c *= mix(0.74, 1.36, lit);
        c += (uGlow * 0.16 + uSunColor * 0.018) * lit * deep * (0.35 + 0.65 * pow(max(dot(d, uSun), 0.0), 3.0));
        // The two rows of lamps light the fog around them.
        vec2 lamp = vec2((abs(vAt.x) - 7.2) * 0.3, (vAt.y - 3.7) * 0.42);
        c += vec3(1.0, 0.44, 0.13) * uLamp * exp(-dot(lamp, lamp)) * (0.3 + 0.55 * puff);
        gl_FragColor = vec4(film(c), a);
        #include <colorspace_fragment>
      }`,
  }));
}

/** Fog that lies on the road and streams past below the knees. The runner cuts a wake in it. */
function stream(rolled: { value: number }): THREE.Mesh {
  const layers = [0.14, 0.5].map((y) => new THREE.PlaneGeometry(13.6, 44, 1, 1).rotateX(-Math.PI / 2).translate(0, y, -15));
  return new THREE.Mesh(mergeGeometries(layers), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air, uRolled: rolled },
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `${AIR}${NOISE}
      uniform float uRolled; varying vec3 vAt;
      void main() {
        // It comes straight along the road.
        vec2 q = vec2(vAt.x * 0.34, (vAt.z - uAlong * ${DRIFT} - uTime * 0.6) * 0.15) + vAt.y * vec2(1.7, 0.6);
        // Behind the runner the fog closes again in two curls.
        float behind = max(vAt.z + 0.9, 0.0), wide = 0.5 + behind * 0.16, side = abs(vAt.x) / wide;
        float wake = exp(-side * side) * smoothstep(-1.1, 0.4, vAt.z) * exp(-behind * 0.22);
        q += vec2(sign(vAt.x), 1.0) * wake * 0.5;
        q += (noise2(q * 0.6 + 4.0) - 0.5) * 1.3;
        float n = noise2(q) * 0.6 + noise2(q * 2.7 + 3.0) * 0.27 + noise2(q * 6.1) * 0.13;
        // More and more of it towards the bank.
        float thick = 1.0 - smoothstep(-27.0, 9.0, vAt.z);
        float a = smoothstep(0.47 - thick * 0.4, 0.74 - thick * 0.14, n) * (0.38 + thick * 0.44) * (1.0 - wake * 0.9);
        a *= (1.0 - smoothstep(4.6, 6.8, abs(vAt.x))) * (1.0 - smoothstep(2.5, 6.8, vAt.z)) * smoothstep(-37.0, -30.0, vAt.z);
        a *= smoothstep(0.45, 1.0, uRolled);
        if (a < 0.012) discard;
        vec3 d = normalize(vec3(vAt.x, 5.0, vAt.z - 9.0));
        vec3 c = (skyAt(d) * 1.0 + uSkyLight * 0.2 + uGlow * 0.06) * (0.7 + n * 0.7);
        gl_FragColor = vec4(film(c), a);
        #include <colorspace_fragment>
      }`,
  }));
}

/** Torn rags to the left and right of the road. They never cross the middle, where the runner is. */
function rags(rolled: { value: number }): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1), seed = new Float32Array(RAGS);
  g.index = plane.index;
  g.setAttribute('position', plane.getAttribute('position'));
  for (let i = 0; i < RAGS; i++) seed[i] = i;
  g.setAttribute('aRag', new THREE.InstancedBufferAttribute(seed, 1));
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air, uRolled: rolled },
    vertexShader: /* glsl */ `
      attribute float aRag; uniform float uTime, uAlong; varying vec2 vUv; varying vec3 vRag, vAt;
      void main() {
        float a = fract(aRag * 0.618), b = fract(aRag * 0.381 + 0.2), side = mod(aRag, 2.0) * 2.0 - 1.0;
        float along = mod(aRag * ${(STRETCH / RAGS).toFixed(2)} + a * 2.0 + uAlong * ${DRIFT} + uTime * 0.6, ${STRETCH.toFixed(1)});
        float wide = 5.0 + b * 4.5;
        vec3 at = vec3(side * (5.0 + a * 3.4), 0.9 + b * 1.5 + 0.3 * sin(uTime * 0.7 + aRag), along - 42.0);
        vUv = position.xy; vRag = vec3(aRag, smoothstep(0.0, 12.0, along) * (1.0 - smoothstep(38.0, 46.0, along)), wide);
        vec4 p = viewMatrix * vec4(at, 1.0);
        p.xy += position.xy * vec2(wide, wide * 0.42);
        vAt = at;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `${AIR}${NOISE}
      uniform float uRolled; varying vec2 vUv; varying vec3 vRag, vAt;
      void main() {
        vec2 q = vUv * vec2(vRag.z * 0.5, 1.9) + vRag.x * 7.3 + vec2(-sign(vAt.x) * uTime * 0.12, uTime * 0.08);
        q += (noise2(q * 0.7 + uTime * 0.08) - 0.5) * 1.6;
        float n = noise2(q) * 0.6 + noise2(q * 2.6) * 0.28 + noise2(q * 5.7) * 0.12, r = length(vUv * vec2(2.0, 2.15));
        float a = smoothstep(0.1, 0.62, n + 0.34 - r * 0.72) * (1.0 - smoothstep(0.6, 1.0, r)) * vRag.y * 0.6 * smoothstep(0.55, 1.0, uRolled);
        vec3 c = skyAt(normalize(vec3(vAt.x, 4.0, vAt.z - 9.0))) * (0.68 + n * 0.62) + uSkyLight * 0.12 + uGlow * 0.05;
        gl_FragColor = vec4(film(c), a);
        #include <colorspace_fragment>
      }`,
  }));
}

/**
 * A bank of fog across the end of the road. It hides where the road stops and what the giant stands on, so there is
 * nothing solid that would have to come nearer while the runner runs on. `rolled` is 0 with no fog and 1 when it is all there.
 */
export function bank(rolled: { value: number }): THREE.Group {
  const group = new THREE.Group();
  group.add(billows(rolled), stream(rolled), rags(rolled));
  // After the glow of the lamps, so a lamp far down the road sinks into the fog with everything else.
  group.children.forEach((part, i) => { part.frustumCulled = false; part.renderOrder = 12.5 + i * 0.05; });
  return group;
}
