import * as THREE from 'three';

/** The numbers behind every cloud: `hash2` in `ink.ts` for each whole point from -128 to 127, worked out once. */
function dots(): THREE.DataTexture {
  const f = Math.fround, fract = (x: number) => f(x - Math.floor(x)), data = new Uint8Array(65536);
  for (let i = 0; i < data.length; i++) {
    let x = fract(f((((i & 255) + 128) & 255) - 128) * f(123.34)), y = fract(f((((i >> 8) + 128) & 255) - 128) * f(456.21));
    const add = f(f(x * f(x + f(45.32))) + f(y * f(y + f(45.32))));
    x = f(x + add); y = f(y + add);
    data[i] = Math.round(fract(f(x * y)) * 255);
  }
  const t = new THREE.DataTexture(data, 256, 256, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

/**
 * The light of the hour, shared by every surface. Colours are linear light, not screen colours:
 * `film()` turns them into a picture at the very end.
 */
export const air = {
  /** Towards the sun as it hangs in the sky, low and to the left of the castle. */
  uSun: { value: v(-0.5, 0.2, -1) },
  uSunColor: { value: new THREE.Color() },
  uHigh: { value: new THREE.Color() },
  uLow: { value: new THREE.Color() },
  /** The bright air around the sun. */
  uGlow: { value: new THREE.Color() },
  /** Light that comes from the open sky, and light thrown back up by the ground. */
  uSkyLight: { value: new THREE.Color() },
  uBounce: { value: new THREE.Color() },
  /** Sunlight that the walkway throws back up at whatever stands beside it. */
  uFloor: { value: new THREE.Color() },
  /** How thick the air is. Far things take the colour of the sky behind them. */
  uThick: { value: 0.006 },
  /** 0 by day, 1 when the lanterns are the main light. */
  uLamp: { value: 0 },
  uEye: { value: new THREE.Vector3() },
  uTime: { value: 0 },
  uNoise: { value: dots() },
  /** How far the walkway has run, in world units. */
  uAlong: { value: 0 },
  /** 2 is everything. 1 leaves out reflections and leaf shadows, 0 also bumps and shine. For phones that cannot keep up. */
  uDetail: { value: 2 },
};

export const AIR = /* glsl */ `
uniform vec3 uSun, uSunColor, uHigh, uLow, uGlow, uSkyLight, uBounce, uFloor, uEye;
uniform float uThick, uLamp, uTime, uAlong, uDetail;
vec3 skyAt(vec3 d) {
  float s = max(dot(d, uSun), 0.0), s4 = s * s * s * s, s16 = s4 * s4 * s4 * s4;
  vec3 c = mix(uLow, uHigh, sqrt(clamp(d.y * 2.4, 0.0, 1.0)));
  return c + uGlow * (s4 * 0.2 + s16 * 0.5 + s16 * s16 * s4 * 0.8);
}
/** Aerial perspective: distance hides things in sky-coloured air, thickest near the ground and brightest towards the sun. */
vec3 veil(vec3 c, vec3 at) {
  vec3 d = at - uEye; float far = length(d); d /= far;
  float low = exp(-max(at.y, 0.0) * 0.022);
  return mix(c, skyAt(vec3(d.x, max(d.y, 0.03), d.z)), 1.0 - exp(-far * uThick * (0.25 + 0.75 * low)));
}
/** A gentle film curve. */
vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
`;

/** The colour of what each world's walkway is made of, seen from a few steps away. */
export const floor = { value: new THREE.Color(0x9a6a4c) };

/** One hour of the evening. */
export interface Hour {
  sun: number; sunPower: number; high: number; highPower: number; low: number; lowPower: number; glow: number; glowPower: number;
  sky: number; skyPower: number; bounce: number; bouncePower: number; thick: number; lamp: number;
  /** For the drawn characters: a cast over their colours, the light on their edges, and what far things fade to. */
  tint: number; rim: number; haze: number;
  /** 0 is falling leaves, 1 is sparks. */
  fire: number;
}

/** The castle's evening. */
export const HOURS: readonly [Hour, Hour, Hour] = [
  // Golden hour: warm light, blue shade.
  { sun: 0xffc27a, sunPower: 7.4, high: 0x2f6fd0, highPower: 0.8, low: 0xffd0a0, lowPower: 0.78, glow: 0xffa040, glowPower: 1.25, sky: 0x6c88f0, skyPower: 1.0, bounce: 0xd08a5c, bouncePower: 0.2, thick: 0.0034, lamp: 0.25, tint: 0xfff4e6, rim: 0xffd48a, haze: 0xe8bfa0, fire: 0 },
  // The sun is going: pink light, violet shade.
  { sun: 0xffb088, sunPower: 5.2, high: 0x3438a4, highPower: 0.55, low: 0xff9c98, lowPower: 0.7, glow: 0xff6a48, glowPower: 1.2, sky: 0x6072f0, skyPower: 1.0, bounce: 0x8a60a8, bouncePower: 0.2, thick: 0.004, lamp: 0.6, tint: 0xffeaf0, rim: 0xffb08a, haze: 0xc87a9a, fire: 0.25 },
  // Blue hour, with the last fire along the horizon.
  { sun: 0xffb078, sunPower: 2.3, high: 0x0a1f6a, highPower: 0.55, low: 0x4a52b8, lowPower: 0.46, glow: 0xff7a30, glowPower: 0.62, sky: 0x4a78f0, skyPower: 1.15, bounce: 0x7a5a9a, bouncePower: 0.2, thick: 0.0044, lamp: 1, tint: 0xf0e6ff, rim: 0xff9a50, haze: 0x5a3a86, fire: 1 },
];

const a = new THREE.Color(), b = new THREE.Color();
export function setHour(from: Hour, to: Hour, k: number): void {
  const mix = (into: THREE.Color, color: 'sun' | 'high' | 'low' | 'glow' | 'sky' | 'bounce', power: 'sunPower' | 'highPower' | 'lowPower' | 'glowPower' | 'skyPower' | 'bouncePower') =>
    into.copy(a.set(from[color]).multiplyScalar(from[power]).lerp(b.set(to[color]).multiplyScalar(to[power]), k));
  mix(air.uSunColor.value, 'sun', 'sunPower'); mix(air.uHigh.value, 'high', 'highPower'); mix(air.uLow.value, 'low', 'lowPower');
  mix(air.uGlow.value, 'glow', 'glowPower'); mix(air.uSkyLight.value, 'sky', 'skyPower'); mix(air.uBounce.value, 'bounce', 'bouncePower');
  // About a third of the walkway lies in the sun at any time, and it sends that light everywhere above it.
  air.uFloor.value.copy(air.uSunColor.value).multiply(floor.value).multiplyScalar(0.34 / Math.PI);
  air.uThick.value = from.thick + (to.thick - from.thick) * k;
  air.uLamp.value = from.lamp + (to.lamp - from.lamp) * k;
}
