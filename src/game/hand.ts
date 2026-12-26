import * as THREE from 'three';
import { paint, part } from './ink.ts';
import { C } from './palette.ts';

/** Long enough to reach back through the wall wherever the hand is. */
const ARM = 18;
const LINE = 5;

interface Finger { base: THREE.Group; tip: THREE.Group; fan: number }

function finger(r: number, first: number, second: number, skin: THREE.Material): Finger {
  const base = new THREE.Group(), tip = new THREE.Group();
  tip.position.y = first + r;
  base.add(part(new THREE.CapsuleGeometry(r, first, 6, 14), skin, 0, first / 2 + r * 0.4, 0, LINE), tip);
  tip.add(part(new THREE.CapsuleGeometry(r * 0.94, second, 6, 14), skin, 0, second / 2 + r * 0.3, 0, LINE));
  return { base, tip, fan: 0 };
}

/**
 * The giant's hand and sleeve. It points along +z, at the runner, with the palm centre at the origin.
 * Everything is built once, before the first wall, so the first burst costs nothing.
 */
export class GiantHand {
  readonly root = new THREE.Group();
  /** Palm, fingers and thumb without the sleeve: the part that must stay clear of the green gate. */
  readonly fist = new THREE.Group();
  private fingers: Finger[] = [];
  private thumb: Finger;

  constructor() {
    const skin = paint(C.skin, C.skinShade), suit = paint(0x3a2bb0, C.ink), white = paint(C.paper, 0xb7a8ff);
    const sleeve = part(new THREE.CylinderGeometry(0.74, 0.74, ARM, 20).rotateX(Math.PI / 2), suit, 0, -0.05, -ARM / 2 - 0.7, LINE);
    const cuff = part(new THREE.CylinderGeometry(0.86, 0.86, 0.5, 20).rotateX(Math.PI / 2), white, 0, -0.05, -0.62, LINE);
    this.root.add(sleeve, cuff, this.fist);

    const palm = part(new THREE.SphereGeometry(1, 28, 20), skin, 0, 0, 0, LINE);
    palm.scale.set(0.9, 0.92, 0.46);
    this.fist.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = finger(0.2, i === 0 || i === 3 ? 0.42 : 0.56, 0.4, skin);
      f.fan = (1.5 - i) * 0.16;
      f.base.position.set((i - 1.5) * 0.43, 0.7 - Math.abs(i - 1.5) * 0.07, 0.06);
      this.fingers.push(f);
      this.fist.add(f.base);
    }
    this.thumb = finger(0.22, 0.34, 0.3, skin);
    this.thumb.base.position.set(-0.72, -0.2, 0.1);
    this.fist.add(this.thumb.base);
    this.root.visible = false;
    this.shape(0, 1);
  }

  /** `grip` is 0 for an open hand and 1 for a fist. `flare` spreads the fingers. */
  shape(grip: number, flare: number): void {
    for (const f of this.fingers) {
      f.base.rotation.set(0.28 + grip * 1.1, 0, f.fan * flare * (1 - grip));
      f.tip.rotation.x = 0.4 + grip * 1.25;
    }
    this.thumb.base.rotation.set(0.25 + grip * 0.9, -grip * 0.9, 0.62 * (0.6 + 0.4 * flare) + grip * 0.5);
    this.thumb.tip.rotation.x = 0.3 + grip * 0.9;
  }
}
