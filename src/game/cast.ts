import * as THREE from 'three';
import url from './cast.bin?url';
import { getSkins, matter, type MatterOptions } from './matter.ts';

/**
 * The ninja, the giant and the guards. They are shaped by the scripts in `models/`, which run in Blender,
 * and arrive here as one packed file: 16-bit places, 8-bit normals and baked light.
 */
interface Entry { group: string; material: Cloth; at: number; count: number; index: number; size: number; uv: number }
export interface Piece { group: string; material: Cloth; geometry: THREE.BufferGeometry }

const PAINTS = {
  lacquer: { skin: 'lacquer', tint: 0x1a1838, worn: 0x8a7a70, gloss: true, rough: 0.9, bump: 0.5 },
  iron: { skin: 'iron', tint: 0x3e3e5c, worn: 0x8c8aa0, metal: 0.45, bump: 0.8 },
  gold: { skin: 'gold', tint: 0xfff2dc, metal: 0.72, bump: 0.5 },
  cord: { skin: 'thread', tint: 0x7a5cc8, bump: 0.8, through: 0.4 },
  cloth: { skin: 'cloth', tint: 0x3a3080, bump: 0.7, through: 0.5, scale: [2, 2] },
  linen: { skin: 'cloth', tint: 0xe4d8cc, bump: 0.9, through: 0.7, scale: [2, 2] },
  glove: { skin: 'leather', tint: 0xe6dcec, bump: 0.45, through: 0.35, rough: 0.85, scale: [0.9, 0.9] },
  // The ninja's own things, drawn finer because the runner is small and close.
  robe: { skin: 'cloth', tint: 0x3f4a9c, bump: 0.6, through: 0.35, scale: [3, 3] },
  dusk: { skin: 'cloth', tint: 0x2a2c66, bump: 0.6, through: 0.3, scale: [3, 3] },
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

const BULK = new Set<Cloth>(['glove', 'cloth', 'robe', 'dusk', 'linen']);
const cast = new Map<string, Piece[]>();

/** Unpacks everyone. Must finish before the stage is built. */
export async function loadCast(): Promise<void> {
  // A booth's network can drop for a moment, so ask a second time before giving up.
  const get = async () => { const r = await fetch(url); if (!r.ok) throw new Error(`The characters did not load (${r.status})`); return r.blob(); };
  const packed = await get().catch(async () => { await new Promise((r) => setTimeout(r, 800)); return get(); });
  const data = await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const long = new DataView(data).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, long))) as Record<string, Entry[]>;
  for (const [name, entries] of Object.entries(head)) cast.set(name, entries.map((e) => {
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
    geometry.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(data, take(e.index * 2), e.index) : new Uint32Array(data, take(e.index * 4), e.index), 1));
    return { group: e.group, material: e.material, geometry };
  }));
}

export const piecesOf = (name: string): readonly Piece[] => cast.get(name) ?? [];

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

/** Puts every piece of a figure into the group it moves with. */
export function dressUp(name: string, groups: Record<string, THREE.Object3D>, size: number, over: MatterOptions = {}, shadow = false): void {
  for (const p of piecesOf(name)) {
    const mesh = new THREE.Mesh(p.geometry, paintOf(p.material, size, over));
    // Trims lie flat on something bigger, which already throws their shadow.
    mesh.castShadow = shadow && BULK.has(p.material);
    groups[p.group]!.add(mesh);
  }
}
