import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Ribbon } from '../src/game/ribbon.ts';

const make = () => new Ribbon(new THREE.MeshBasicMaterial(), 1, 0.13, 0.66);
const long = (r: Ribbon) => {
  let sum = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 1; i <= Ribbon.last; i++) sum += r.middle(i - 1, a).distanceTo(r.middle(i, b));
  return sum;
};

describe('the headband', () => {
  it('neither stretches nor shrinks much while it flies', () => {
    const r = make(), at = new THREE.Vector3(0, 3, 0);
    for (let i = 0; i < 240; i++) {
      r.fly(1 / 60, at.set(Math.sin(i / 9), 3 + Math.sin(i / 4) * 0.2, 0), 1.5, 1);
      if (i < 30) continue;
      expect(long(r)).toBeGreaterThan(1.25);
      expect(long(r)).toBeLessThan(1.6);
    }
  });

  it('streams out behind the runner', () => {
    const r = make(), at = new THREE.Vector3(0, 3, 0), end = new THREE.Vector3();
    for (let i = 0; i < 240; i++) r.fly(1 / 60, at, 1.5, 1);
    expect(r.middle(Ribbon.last, end).z).toBeGreaterThan(0.4);
  });

  it('stays near the runner while it is tucked in, whatever the runner does', () => {
    const r = make(), at = new THREE.Vector3(), end = new THREE.Vector3();
    for (let i = 0; i < 300; i++) {
      r.fly(1 / 60, at.set(i % 60 < 30 ? -0.6 : 0.6, 3, 0), 0.6, 1);
      expect(Math.abs(r.middle(Ribbon.last, end).x - at.x)).toBeLessThan(0.7);
    }
  });

  it('survives long pauses, no time at all and being put somewhere else', () => {
    const r = make(), at = new THREE.Vector3(0, 3, 0), end = new THREE.Vector3();
    for (const dt of [0, 4, 0.0001, 1, 0]) r.fly(dt, at.set(at.x + 40, 3, 0), 3, 1);
    r.middle(Ribbon.last, end);
    expect(end.toArray().every(Number.isFinite)).toBe(true);
    expect(end.distanceTo(at)).toBeLessThan(4);
  });
});
