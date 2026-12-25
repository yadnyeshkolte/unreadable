import * as THREE from 'three';
import { C } from './palette.ts';

let ramp: THREE.DataTexture | null = null;
/** Flat three-step shading, shared by everything in the scene. */
export function toon(color: number, extra: Partial<THREE.MeshToonMaterialParameters> = {}): THREE.MeshToonMaterial {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([165, 215, 255]), 3, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  return new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
}

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** A limb that swings from its top end. */
function limb(radius: number, length: number, material: THREE.Material, x: number, y: number): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  pivot.add(part(new THREE.CapsuleGeometry(radius, length, 4, 10), material, 0, -length / 2 - radius * 0.4, 0));
  return pivot;
}

export class Runner {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private middle: THREE.Group;
  private legs: THREE.Group[];
  private arms: THREE.Group[];
  private shirt: CanvasRenderingContext2D;
  private shirtTexture: THREE.CanvasTexture;
  private shown = '';

  constructor() {
    const white = toon(0xffffff);
    const ink = toon(C.ink);
    const band = toon(C.marker);
    const torso = part(new THREE.CapsuleGeometry(0.46, 0.6, 6, 16), white, 0, 1.55, 0);
    const head = part(new THREE.SphereGeometry(0.42, 20, 16), white, 0, 2.62, 0);
    const headband = part(new THREE.TorusGeometry(0.41, 0.075, 8, 24), band, 0, 2.7, 0);
    headband.rotation.x = Math.PI / 2;
    const tailA = part(new THREE.BoxGeometry(0.1, 0.42, 0.05), band, 0.08, 2.52, 0.47);
    const tailB = part(new THREE.BoxGeometry(0.1, 0.34, 0.05), band, -0.08, 2.55, 0.47);
    tailA.rotation.set(-0.5, 0, 0.35);
    tailB.rotation.set(-0.6, 0, -0.35);
    const shorts = part(new THREE.CylinderGeometry(0.48, 0.5, 0.42, 16), ink, 0, 1.1, 0);
    this.legs = [limb(0.16, 0.62, ink, -0.23, 0.98), limb(0.16, 0.62, ink, 0.23, 0.98)];
    this.arms = [limb(0.13, 0.56, white, -0.58, 1.98), limb(0.13, 0.56, white, 0.58, 1.98)];

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    this.shirt = canvas.getContext('2d')!;
    this.shirtTexture = new THREE.CanvasTexture(canvas);
    this.shirtTexture.colorSpace = THREE.SRGBColorSpace;
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.72),
      new THREE.MeshBasicMaterial({ map: this.shirtTexture, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    back.position.set(0, 1.72, 0.48);

    this.body.add(torso, head, headband, tailA, tailB, shorts, back, ...this.legs, ...this.arms);
    // Turn about the middle of the body when flipping, not about the feet.
    this.body.position.y = -1.4;
    const middle = new THREE.Group();
    middle.position.y = 1.4;
    middle.add(this.body);
    this.root.add(middle);
    this.middle = middle;
    this.wear(0);
  }

  /** The shirt number is the current streak. */
  wear(streak: number): void {
    const text = String(streak);
    if (text === this.shown) return;
    this.shown = text;
    const g = this.shirt;
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#141b41';
    g.font = `900 ${text.length > 1 ? 82 : 104}px "Anybody Variable", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 70);
    this.shirtTexture.needsUpdate = true;
  }

  /** `distance` drives the legs, `flip` is 0 to 1 through a somersault. */
  pose(distance: number, flip: number, lean: number): void {
    const stride = distance * 1.05;
    const swing = Math.sin(stride) * (flip > 0 ? 0.3 : 1);
    this.legs[0]!.rotation.x = swing * 1.05;
    this.legs[1]!.rotation.x = -swing * 1.05;
    this.arms[0]!.rotation.set(flip > 0 ? 2.4 : -swing * 0.95, 0, -0.25);
    this.arms[1]!.rotation.set(flip > 0 ? 2.4 : swing * 0.95, 0, 0.25);
    this.middle.rotation.set(-0.16 + flip * Math.PI * 2, 0, -lean * 0.35);
    this.middle.position.y = 1.4 + Math.abs(Math.cos(stride)) * 0.14 + Math.sin(Math.min(1, flip) * Math.PI) * 3.6;
  }
}

/** The scout: dark tracksuit, cap, and binoculars that never leave its face. */
export function makeScout(): THREE.Group {
  const root = new THREE.Group();
  const ink = toon(C.ink);
  const pink = toon(C.marker);
  const skin = toon(0xffd9bd);
  const steel = toon(0x3a4278);
  const legL = limb(0.2, 0.7, ink, -0.34, 1.05);
  const legR = limb(0.2, 0.7, ink, 0.34, 1.05);
  legL.rotation.z = -0.22;
  legR.rotation.z = 0.22;
  const armL = limb(0.16, 0.8, ink, -0.62, 2.1);
  const armR = limb(0.16, 0.8, ink, 0.62, 2.1);
  armL.rotation.z = -2.1;
  armR.rotation.z = 2.1;
  const handL = part(new THREE.SphereGeometry(0.2, 12, 10), skin, 0, -1.05, 0);
  const handR = handL.clone();
  armL.add(handL);
  armR.add(handR);
  const cap = part(new THREE.SphereGeometry(0.47, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), pink, 0, 2.86, 0);
  const brim = part(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 20), pink, 0, 2.88, 0.3);
  const eyeL = part(new THREE.CylinderGeometry(0.17, 0.13, 0.36, 14), steel, -0.18, 2.66, 0.52);
  const eyeR = part(new THREE.CylinderGeometry(0.17, 0.13, 0.36, 14), steel, 0.18, 2.66, 0.52);
  eyeL.rotation.x = eyeR.rotation.x = Math.PI / 2;
  const glass = new THREE.MeshBasicMaterial({ color: 0xbfe6f7 });
  const lensL = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), glass);
  lensL.position.set(-0.18, 2.66, 0.705);
  const lensR = lensL.clone();
  lensR.position.x = 0.18;
  root.add(
    part(new THREE.CapsuleGeometry(0.55, 0.62, 6, 16), ink, 0, 1.68, 0),
    part(new THREE.BoxGeometry(0.1, 0.95, 0.06), pink, 0, 1.75, 0.55),
    part(new THREE.SphereGeometry(0.44, 20, 16), skin, 0, 2.68, 0),
    cap, brim, eyeL, eyeR, lensL, lensR, legL, legR, armL, armR,
  );
  return root;
}
