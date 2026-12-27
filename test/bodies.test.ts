import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Ribbon } from '../src/game/ribbon.ts';

interface Figure { parts: { material: string; index: number; bends?: true }[]; bones: number[][] }
const figure = (file: string, name: string): Figure => {
  const data = gunzipSync(readFileSync(new URL(`../src/game/${file}.bin`, import.meta.url)));
  return (JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0)).toString()) as Record<string, Figure>)[name]!;
};
const RUNNERS = [['cast', 'ninja'], ['heist', 'thief'], ['storm', 'stormer']] as const;

describe('the bodies of the runners', () => {
  const ninja = figure('cast', 'ninja').bones;

  it.each(RUNNERS)('%s: the %s has the bones that the run cycle moves', (file, name) => {
    const { bones } = figure(file, name);
    expect(bones).toHaveLength(31);
    // Everything but the gear on the back is the same in all three, so they all run in the same way.
    expect(bones.slice(0, 29)).toEqual(ninja.slice(0, 29));
    // The gear hangs from the body, never from an arm or a leg, and swings backwards and forwards.
    for (const gear of bones.slice(29)) {
      expect(gear[0]).toBeLessThanOrEqual(2);
      expect(gear.slice(4, 7)).toEqual([1, 0, 0]);
      expect(gear[3]).toBeGreaterThan(0.1);
    }
  });

  it.each(RUNNERS)('%s: the %s has eyes, a number and not too many triangles', (file, name) => {
    const { parts } = figure(file, name);
    expect(parts.map((p) => p.material)).toEqual(expect.arrayContaining(['pupil', 'skin', 'number']));
    expect(parts.every((p) => p.bends)).toBe(true);
    expect(parts.reduce((sum, p) => sum + p.index / 3, 0)).toBeLessThan(44_000);
  });
});

describe('how the headband is drawn', () => {
  it('has no corners: neighbouring places face almost the same way, and it starts where it is sewn on', () => {
    const r = new Ribbon(new THREE.MeshBasicMaterial(), 1, 0.13, 0.66), at = new THREE.Vector3(0, 3, 0), first = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let turn = 0, count = 0;
    for (let i = 0; i < 240; i++) {
      r.fly(1 / 60, at, 1.5, 1);
      if (i < 60) continue;
      const n = r.mesh.geometry.getAttribute('normal'), p = r.mesh.geometry.getAttribute('position'), wide = 7;
      expect(first.fromBufferAttribute(p, 3).distanceTo(at)).toBeLessThan(0.02);
      for (let k = wide; k < n.count; k++) { turn += a.fromBufferAttribute(n, k).angleTo(b.fromBufferAttribute(n, k - wide)); count++; }
    }
    expect((turn / count) * (180 / Math.PI)).toBeLessThan(16);
  });
});
