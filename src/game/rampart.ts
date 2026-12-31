import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The giant's wall, in head radii. Distance is to the front edge, measured from the giant's centre. */
export const RAMPART = {
  aboveChin: 0.34, distance: 2.04, depth: 0.48,
  handSize: 0.68, handDepth: 0.84, palmX: 1.54,
  // End card only. Fit is the fraction of the distance to the giant along the camera's line of sight.
  growth: 1.2,
  castle: { fit: 0.48, lift: 2.4 },
  heist: { fit: 0.38, lift: -0.4 },
  storm: { fit: 1, lift: -0.4 },
};
/** Where the fingers curl over the front of the wall, relative to the giant. */
export const RIM = { y: -1.5 + RAMPART.aboveChin, z: RAMPART.distance };

/** Build at ten units per head radius, with the top front edge at the origin. */
export class Rampart extends THREE.Group {
  /** How far below the road the wall starts. */
  below = 0;

  constructor() {
    super();
    this.visible = false;
    this.scale.set(0.1, 0.1, RAMPART.depth / 4);
    this.position.set(0, RIM.y, RIM.z);
  }

  layer(material: THREE.Material, parts: THREE.BufferGeometry[]): void {
    this.add(new THREE.Mesh(mergeGeometries(parts), material));
  }

  /** The blue channel tells matter() which pieces take the second colour. */
  masonry(material: THREE.Material, face: THREE.BufferGeometry, trim: THREE.BufferGeometry[]): void {
    const colour = face.getAttribute('color');
    for (let i = 0; i < colour.count; i++) colour.setZ(i, 0);
    for (const piece of trim) {
      const c = piece.getAttribute('color');
      for (let i = 0; i < c.count; i++) c.setZ(i, 1);
    }
    this.layer(material, [face, ...trim]);
  }

  /** Once up, the wall moves with the shoulders, even as the giant steps closer. */
  rise(giant: THREE.Group, up: number): void {
    this.visible = true;
    const foot = -(giant.position.y + this.below) / giant.scale.y;
    this.position.y = THREE.MathUtils.lerp(foot, RIM.y, up);
  }
}
