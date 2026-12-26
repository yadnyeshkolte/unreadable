import * as THREE from 'three';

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
  /** How thick the air is. Far things take the colour of the sky behind them. */
  uThick: { value: 0.006 },
  /** 0 by day, 1 when the lanterns are the main light. */
  uLamp: { value: 0 },
  uEye: { value: new THREE.Vector3() },
  uTime: { value: 0 },
  /** How far the walkway has run, in world units. */
  uAlong: { value: 0 },
};

export const AIR = /* glsl */ `
uniform vec3 uSun, uSunColor, uHigh, uLow, uGlow, uSkyLight, uBounce, uEye;
uniform float uThick, uLamp, uTime, uAlong;
vec3 skyAt(vec3 d) {
  float s = max(dot(d, uSun), 0.0), s4 = s * s * s * s, s16 = s4 * s4 * s4 * s4;
  vec3 c = mix(uLow, uHigh, sqrt(clamp(d.y * 1.7, 0.0, 1.0)));
  return c + uGlow * (s4 * 0.3 + s16 * 0.5 + s16 * s16 * s4 * 0.8);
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

/** One hour of the evening. */
export interface Hour {
  sun: number; sunPower: number; high: number; highPower: number; low: number; lowPower: number; glow: number; glowPower: number;
  sky: number; skyPower: number; bounce: number; bouncePower: number; thick: number; lamp: number;
  /** For the drawn characters: a cast over their colours, the light on their edges, and what far things fade to. */
  tint: number; rim: number; haze: number;
  /** 0 is falling leaves, 1 is sparks. */
  fire: number;
}

export const HOURS: readonly Hour[] = [
  // Golden hour: warm light, blue shade.
  { sun: 0xffc27a, sunPower: 7.4, high: 0x3a72c8, highPower: 0.72, low: 0xffd0a0, lowPower: 0.78, glow: 0xffa040, glowPower: 1.25, sky: 0x6c88f0, skyPower: 1.0, bounce: 0xd08a5c, bouncePower: 0.2, thick: 0.0034, lamp: 0.25, tint: 0xfff4e6, rim: 0xffd48a, haze: 0xe8bfa0, fire: 0 },
  // The sun is going: pink light, violet shade.
  { sun: 0xffa070, sunPower: 5.6, high: 0x3438a4, highPower: 0.55, low: 0xff9c98, lowPower: 0.7, glow: 0xff6a48, glowPower: 1.2, sky: 0x6072f0, skyPower: 1.0, bounce: 0xa8558e, bouncePower: 0.2, thick: 0.004, lamp: 0.6, tint: 0xffeaf0, rim: 0xffb08a, haze: 0xc87a9a, fire: 0.25 },
  // Blue hour, with the last fire along the horizon.
  { sun: 0xff8f50, sunPower: 3.2, high: 0x0a1c5c, highPower: 0.5, low: 0x5c4aa8, lowPower: 0.42, glow: 0xff6224, glowPower: 0.85, sky: 0x3a62e0, skyPower: 0.85, bounce: 0xc05a30, bouncePower: 0.24, thick: 0.0044, lamp: 1, tint: 0xf0e6ff, rim: 0xff9a50, haze: 0x5a3a86, fire: 1 },
];

const a = new THREE.Color(), b = new THREE.Color();
export function setHour(from: Hour, to: Hour, k: number): void {
  const mix = (into: THREE.Color, color: 'sun' | 'high' | 'low' | 'glow' | 'sky' | 'bounce', power: 'sunPower' | 'highPower' | 'lowPower' | 'glowPower' | 'skyPower' | 'bouncePower') =>
    into.copy(a.set(from[color]).multiplyScalar(from[power]).lerp(b.set(to[color]).multiplyScalar(to[power]), k));
  mix(air.uSunColor.value, 'sun', 'sunPower'); mix(air.uHigh.value, 'high', 'highPower'); mix(air.uLow.value, 'low', 'lowPower');
  mix(air.uGlow.value, 'glow', 'glowPower'); mix(air.uSkyLight.value, 'sky', 'skyPower'); mix(air.uBounce.value, 'bounce', 'bouncePower');
  air.uThick.value = from.thick + (to.thick - from.thick) * k;
  air.uLamp.value = from.lamp + (to.lamp - from.lamp) * k;
}
