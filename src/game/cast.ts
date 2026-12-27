import * as THREE from 'three';
import type { Level } from '../engine/types.ts';
import castle from './cast.bin?url';
import { getSkins, matter, type MatterOptions } from './matter.ts';

/**
 * The ninja, the giant and the audience. They are shaped by the scripts in `models/`, which run in Blender,
 * and arrive here as one packed file: 16-bit places, 8-bit normals and baked light.
 */
interface Entry { group: string; material: Cloth | typeof BLANK; at: number; count: number; index: number; size: number; uv: number; bends?: true }
/** Parent, place, hinge, and 1 for a helper that turns half as far as the joint it sits in. */
type Bone = [number, number, number, number, number, number, number, number];
export interface Piece { group: string; material: Cloth | typeof BLANK; geometry: THREE.BufferGeometry; bends: boolean }

const PAINTS = {
  lacquer: { skin: 'lacquer', tint: 0x1a1838, worn: 0x8a7a70, gloss: true, rough: 0.9, bump: 0.5 },
  iron: { skin: 'iron', tint: 0x3e3e5c, worn: 0x8c8aa0, metal: 0.45, bump: 0.8 },
  gold: { skin: 'gold', tint: 0xfff2dc, metal: 0.72, bump: 0.5 },
  cord: { skin: 'thread', tint: 0x7a5cc8, bump: 0.8, through: 0.4 },
  cloth: { skin: 'cloth', tint: 0x3a3080, bump: 0.7, through: 0.5, scale: [2, 2] },
  linen: { skin: 'cloth', tint: 0xe4d8cc, bump: 0.9, through: 0.7, scale: [2, 2] },
  glove: { skin: 'buckskin', tint: 0xffffff, stain: 0x33284e, bump: 0.8, through: 0.3, rough: 1, scale: [1, 1] },
  seam: { skin: 'thread', tint: 0x4a3a6a, bump: 0.6 },
  // The ninja's own things, drawn finer because the runner is small and close.
  robe: { skin: 'cloth', tint: 0x44548c, rough: 1.2, bump: 0.45, through: 0.35, scale: [4, 4] },
  dusk: { skin: 'cloth', tint: 0x23233f, rough: 1.2, bump: 0.45, through: 0.1, scale: [4, 4] },
  silk: { skin: 'cloth', tint: 0xff3040, bump: 0.35, through: 1, rough: 0.6, scale: [3, 3] },
  hide: { skin: 'leather', tint: 0x4a3a58, worn: 0xa88878, bump: 0.6, scale: [2, 2] },
  plate: { skin: 'lacquer', tint: 0x262350, worn: 0xa09088, gloss: true, bump: 0.4, scale: [2, 2] },
  steel: { skin: 'iron', tint: 0x9aa0b8, worn: 0xe8e8f0, metal: 0.8, rough: 0.7, bump: 0.3, scale: [2, 2] },
  skin: { skin: 'leather', tint: 0xe0a080, bump: 0.2, through: 0.6, rough: 0.9 },
  crowd: { skin: 'cloth', tint: 0xffffff, bump: 0.3, scale: [2, 2] },
  leather: { skin: 'leather', tint: 0x5a3a68, worn: 0xb08a78, bump: 0.8 },
  hair: { skin: 'thread', tint: 0xe8e2f0, bump: 0.7, through: 0.8 },
} satisfies Record<string, MatterOptions & { skin: keyof ReturnType<typeof getSkins> }>;
export type Cloth = keyof typeof PAINTS;
/** A panel the game writes on. Whoever owns the figure paints it. */
export const BLANK = 'number';

const BULK = new Set<Cloth>(['glove', 'cloth', 'robe', 'dusk', 'linen']);
const cast = new Map<string, Piece[]>(), bones = new Map<string, Bone[]>();

/** One packed file for each game that has its own characters. */
const FILES: Partial<Record<Level, string>> = { castle };
const loads = new Map<Level, Promise<void>>();

/** Unpacks everyone in one game. Must finish before the stage can show it. */
export function loadCast(level: Level = 'castle'): Promise<void> {
  const url = FILES[level];
  if (!url) return Promise.resolve();
  let job = loads.get(level);
  // A failed download may be tried again.
  if (!job) loads.set(level, (job = unpack(url).catch((e) => { loads.delete(level); throw e; })));
  return job;
}

async function unpack(url: string): Promise<void> {
  // A booth's network can drop for a moment, so ask a second time before giving up.
  const get = async () => { const r = await fetch(url); if (!r.ok) throw new Error(`The characters did not load (${r.status})`); return r.blob(); };
  const packed = await get().catch(async () => { await new Promise((r) => setTimeout(r, 800)); return get(); });
  const data = await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const long = new DataView(data).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, long))) as Record<string, { parts: Entry[]; bones: Bone[] }>;
  for (const [name, figure] of Object.entries(head)) {
    bones.set(name, figure.bones);
    cast.set(name, figure.parts.map((e) => {
      const n = e.count, geometry = new THREE.BufferGeometry();
      let at = 4 + long + e.at;
      const take = (bytes: number) => { const from = at; at += bytes + (-bytes & 3); return from; };
      const place = new Int16Array(data, take(n * 8), n * 4), xyz = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) xyz[i * 3 + k] = (place[i * 4 + k]! / 32767) * e.size;
      geometry.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, take(n * 4), n * 4), 4, true));
      const flat = new Int16Array(data, take(n * 4), n * 2);
      geometry.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(flat, (x) => (x / 32767) * e.uv), 2));
      geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(data, take(n * 4), n * 4), 4, true));
      if (e.bends) {
        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(data, take(n * 4), n * 4), 4));
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(data, take(n * 4), n * 4), 4, true));
      }
      geometry.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(data, take(e.index * 2), e.index) : new Uint32Array(data, take(e.index * 4), e.index), 1));
      return { group: e.group, material: e.material, geometry, bends: !!e.bends };
    }));
  }
}

export const hasFigure = (name: string) => cast.has(name);
export const piecesOf = (name: string): readonly Piece[] => cast.get(name) ?? [];

/** Where the joints of a figure are. */
export const placesOf = (name: string): THREE.Vector3[] => (bones.get(name) ?? []).map(([, x, y, z]) => new THREE.Vector3(x, y, z));

const paints = new Map<string, THREE.Material>();
/** `size` is how large one unit of the model ends up, so thread and scratches keep their own size. */
export function paintOf(name: Cloth, size: number, over: MatterOptions = {}): THREE.Material {
  const key = `${name}${size}${JSON.stringify(over)}`;
  let m = paints.get(key);
  if (!m) {
    const { skin, scale = [1, 1], ...o } = PAINTS[name] as MatterOptions & { skin: keyof ReturnType<typeof getSkins> };
    paints.set(key, (m = matter(getSkins()[skin], { baked: true, alive: true, ...o, ...over, scale: [size * scale[0], size * scale[1]] })));
  }
  return m;
}

/** Joints of a body with one skin. At rest nothing is turned, so every hinge is given in the body's own directions. */
export class Joints {
  readonly skeleton: THREE.Skeleton;
  private readonly hinges: THREE.Vector3[];
  private readonly turn = new THREE.Quaternion();

  constructor(name: string, into: THREE.Object3D) {
    const list = bones.get(name)!, made = list.map(() => new THREE.Bone());
    this.hinges = list.map((b) => new THREE.Vector3(b[4], b[5], b[6]));
    list.forEach(([parent, x, y, z], i) => {
      const p = list[parent];
      made[i]!.position.set(x - (p?.[1] ?? 0), y - (p?.[2] ?? 0), z - (p?.[3] ?? 0));
      (made[parent] ?? into).add(made[i]!);
    });
    this.skeleton = new THREE.Skeleton(made, list.map(([, x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z)));
  }

  /** Turns a joint about its hinge, away from rest, after an optional swing about another line. Its helper goes half as far. */
  bend(helper: number, angle: number, swing = 0, about?: THREE.Vector3): void {
    for (const [i, k] of [[helper, 0.5], [helper + 1, 1]] as const) {
      const q = this.skeleton.bones[i]!.quaternion.setFromAxisAngle(this.hinges[i]!, angle * k);
      if (about) q.premultiply(this.turn.setFromAxisAngle(about, swing * k));
    }
  }
}

/** Puts every piece of a figure into the group it moves with. */
export function dressUp(name: string, groups: Record<string, THREE.Object3D>, size: number, over: MatterOptions = {}, shadow = false, joints?: Joints): void {
  for (const p of piecesOf(name)) {
    if (p.material === BLANK) continue;
    const paint = paintOf(p.material, size, over), mesh = p.bends ? new THREE.SkinnedMesh(p.geometry, paint) : new THREE.Mesh(p.geometry, paint);
    if (mesh instanceof THREE.SkinnedMesh) {
      // Its box is the box at rest, which says nothing about where it is now.
      mesh.frustumCulled = false;
      mesh.bind(joints!.skeleton, new THREE.Matrix4());
    }
    // Trims lie flat on something bigger, which already throws their shadow.
    mesh.castShadow = shadow && BULK.has(p.material);
    groups[p.group]!.add(mesh);
  }
}
