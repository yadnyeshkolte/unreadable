import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shaded, wrapped } from './matter.ts';

/**
 * A hipped roof that sags like cloth and turns up at its corners.
 * It hangs between a small rectangle at `top` and a wide one at `low`.
 */
export function eaves(inW: number, inD: number, outW: number, outD: number, top: number, low: number, lift: number, tile = 1.3, along = 14): THREE.BufferGeometry {
  const at: number[] = [], uv: number[] = [], open: number[] = [], index: number[] = [], down = 5;
  for (let side = 0; side < 4; side++) {
    const wide = side % 2 === 0, a = (side * Math.PI) / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
    const start = at.length / 3, slope = Math.hypot((wide ? outD - inD : outW - inW) / 2, top - low);
    for (let j = 0; j <= down; j++) for (let i = 0; i <= along; i++) {
      const u = (i / along) * 2 - 1, v = j / down;
      const x = (u * ((wide ? inW : inD) + ((wide ? outW : outD) - (wide ? inW : inD)) * v)) / 2, z = ((wide ? inD : inW) + ((wide ? outD : outW) - (wide ? inD : inW)) * v) / 2;
      const y = low + (top - low) * (1 - v) ** 1.45 + lift * Math.abs(u) ** 5 * v * v;
      at.push(x * c + z * s, y, z * c - x * s);
      uv.push(x / tile, (v * slope) / tile);
      open.push(0.45 + 0.55 * Math.min(1, v * 2.2));
    }
    for (let j = 0; j < down; j++) for (let i = 0; i < along; i++) { const k = start + j * (along + 1) + i; index.push(k, k + along + 1, k + 1, k + 1, k + along + 1, k + along + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(open.flatMap((o) => [o, o, o]), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/** A plain box with its shading already worked out: dark where it stands on something, or under an eave. */
export function block(w: number, h: number, d: number, x: number, y: number, z: number, foot = 1, head = 1): THREE.BufferGeometry {
  return shaded(wrapped(new THREE.BoxGeometry(w, h, d, 1, 3, 1).translate(x, y, z)), (_, py) => { const k = (py - y) / h + 0.5; return k < 0.2 ? foot : k > 0.8 ? head : 1; });
}

export interface Keep { stone: THREE.BufferGeometry; plaster: THREE.BufferGeometry; tiles: THREE.BufferGeometry; timber: THREE.BufferGeometry; brass: THREE.BufferGeometry; windows: THREE.BufferGeometry }

/** A castle tower, built storey by storey the way a carpenter would: curved stone foot, white walls, a roof over each floor. */
export function keep(x: number, z: number, unit: number, storeys: number): Keep {
  const stone: THREE.BufferGeometry[] = [], plaster: THREE.BufferGeometry[] = [], tiles: THREE.BufferGeometry[] = [], timber: THREE.BufferGeometry[] = [], brass: THREE.BufferGeometry[] = [], windows: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry) => g.translate(x, 0, z);
  // The foot leans inwards and steepens towards the top.
  const foot = 3.2 * unit, w0 = 6.4 * unit;
  const curve = new THREE.CylinderGeometry(1, 1, foot, 4, 7, true, Math.PI / 4), p = curve.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const k = Math.max(0, 0.5 - p.getY(i) / foot), r = (w0 * 0.5 + k ** 2.2 * unit * 1.7) * Math.SQRT2; p.setXYZ(i, Math.sign(Math.round(p.getX(i) * 9)) * r * Math.SQRT1_2, p.getY(i) + foot / 2, Math.sign(Math.round(p.getZ(i) * 9)) * r * Math.SQRT1_2); }
  const base = wrapped(curve); base.computeVertexNormals();
  stone.push(put(shaded(base, (_x, y) => 0.5 + 0.5 * Math.min(1, y / foot + 0.2))));
  let y = foot, w = w0 * 0.92;
  for (let s = 0; s < storeys; s++) {
    const h = unit * (1.55 - s * 0.12), last = s === storeys - 1;
    plaster.push(put(block(w, h, w * 0.86, 0, y + h / 2, 0, 0.7, 0.4)));
    timber.push(put(block(w * 1.012, h * 0.3, w * 0.87, 0, y + h * 0.15, 0, 0.7, 0.9)));
    const n = 5 - Math.min(3, s);
    for (let i = 0; i < n; i++) { const at = (i - (n - 1) / 2) * w * 0.86 / n; windows.push(put(new THREE.PlaneGeometry(w * 0.5 / n, h * 0.36).translate(at, y + h * 0.52, w * 0.432 + unit * 0.03))); }
    y += h;
    const next = w * 0.79, over = unit * 1.25;
    tiles.push(put(eaves(last ? w * 0.62 : next, last ? unit * 0.2 : next * 0.86, w + over * 2, w * 0.86 + over * 2, y + unit * (last ? 1.5 : 0.95), y - unit * 0.22, unit * 0.42, unit * 1.5)));
    // The dark underside of the eave.
    timber.push(put(shaded(wrapped(new THREE.PlaneGeometry(w + over * 1.8, w * 0.86 + over * 1.8).rotateX(Math.PI / 2).translate(0, y - unit * 0.16, 0)), () => 0.35)));
    // A pointed gable on every other floor.
    if (s % 2 === 0 && !last) {
      const g = new THREE.Shape(); g.moveTo(-1.5 * unit, 0); g.quadraticCurveTo(-0.5 * unit, 0.24 * unit, 0, 1.25 * unit); g.quadraticCurveTo(0.5 * unit, 0.24 * unit, 1.5 * unit, 0);
      plaster.push(put(shaded(wrapped(new THREE.ShapeGeometry(g).translate(0, y + unit * 0.05, w * 0.43 + over * 0.72)), () => 0.75)));
      for (const d of [-1, 1]) {
        const roof = new THREE.PlaneGeometry(1.95 * unit, 1.7 * unit, 4, 1).rotateX(-Math.PI / 2), q = roof.getAttribute('position');
        for (let i = 0; i < q.count; i++) { const k = Math.max(0, q.getX(i) / (1.95 * unit) + 0.5); q.setXYZ(i, d * (1 - k) * 1.72 * unit, k ** 1.5 * 1.36 * unit + y + unit * 0.12, q.getZ(i) + w * 0.43 + over * 0.34); }
        roof.computeVertexNormals();
        const flat = roof.toNonIndexed(); if (d > 0) flat.scale(1, 1, 1);
        tiles.push(put(shaded(flat, () => 0.95)));
      }
    }
    if (last) {
      tiles.push(put(block(w * 0.7, unit * 0.28, unit * 0.34, 0, y + unit * 1.55, 0)));
      // Golden tails at both ends of the ridge.
      for (const d of [-1, 1]) brass.push(put(shaded(wrapped(new THREE.ConeGeometry(unit * 0.2, unit * 0.95, 6).rotateZ(d * 0.5).translate(d * w * 0.34, y + unit * 2.05, 0)), () => 1)));
    }
    w = next; y += unit * 0.72;
  }
  const join = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  return { stone: join(stone), plaster: join(plaster), tiles: join(tiles), timber: join(timber), brass: join(brass), windows: join(windows) };
}
