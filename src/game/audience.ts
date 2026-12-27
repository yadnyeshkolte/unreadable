import * as THREE from 'three';
import { AIR, air } from './air.ts';
import { paintOf, piecesOf, placesOf } from './cast.ts';
import { dice } from './matter.ts';

/** Distance from one place to the next. */
const SEAT = 1.95;
/** After this many places the same people sit there again, so sliding back by as much cannot be seen. */
const ROUND = 8;
/** The place nearest to the player. Even on a very wide screen, nobody closer would be in the picture. */
const NEAREST = 2.25;
/** How many places along each row have somebody with a real body. A multiple of eight. */
const NEAR = 16, ALL = 40;
/** The floor of the galleries. */
const FLOOR = 1.36;
/** Who sits where, along the front and the back row on the left, then on the right. Numbers are the people in `models/people.py`; a dash is an empty place. */
const PLACES = [[9.25, '0123-102'], [10.3, '4150-243'], [9.25, '31-20132'], [10.3, '25-04351']] as const;
/** The order is the one in `models/people.py`: robe, dark cloth, skin, linen, straw, lantern light, steel, hair, grey hair. Then more colours of robe. */
const INKS = [0x44429a, 0x1f1b3a, 0xd89a78, 0xe6dccb, 0xc89a58, 0xffc24a, 0x8a90a8, 0x17131f, 0xb8b4bc, 0x74385f, 0x2c5e8c, 0x7a5236, 0x5f4fa0, 0x5c5a78, 0x2b3f66].map((c) => new THREE.Color(c));
const ROBES = INKS.length - 8;

/** How each of them moves: how far the arms turn about X, Y and Z, how much higher they go when it gets loud, how fast, and how much they care. */
const MANNERS = [
  { arms: [-0.12, 0, 0], raise: 4.2, pace: 1.7, keen: 0.7 },
  // Clapping.
  { arms: [0, 0.34, 0], raise: 0.6, pace: 11, keen: 1 },
  { arms: [0.55, 0, 0.12], raise: 0.12, pace: 6.4, keen: 1 },
  // Fanning.
  { arms: [0.1, 0, 0.26], raise: 0.9, pace: 4.6, keen: 0.45 },
  { arms: [0, 0, 0], raise: 0, pace: 0.9, keen: 0.12 },
  { arms: [0, 0, 0.3], raise: 1.5, pace: 2.6, keen: 0.8 },
] as const;

/** One picture in the sheet of far away people: how much of the world it shows, and how many pixels it gets. */
const WIDE = 2.5, TALL = 4, PIXELS = [112, 176] as const;

interface Guest { kind: number; at: THREE.Vector3; turn: number; size: number; robe: number; beat: number }

/** Everybody in the galleries. Near ones have bodies. Of the others the game takes a photograph, whenever the light changes. */
export class Audience {
  readonly root = new THREE.Group();
  /** How excited they are. */
  readonly hop = { value: 0 };
  private readonly studio = new THREE.Scene();
  private readonly views = new THREE.ArrayCamera();
  private readonly asPhoto = { value: 0 };
  private readonly sheet = new THREE.WebGLRenderTarget(PIXELS[0] * ROUND, PIXELS[1] * PLACES.length, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  private stale = true;

  constructor() {
    const roll = dice(4117), rows = PLACES.map(([x, line], r) => [...line].map((who, i): Guest | null => {
      const side = r < 2 ? -1 : 1, back = r % 2, a = roll(), b = roll(), c = roll(), d = roll(), e = roll();
      if (who === '-') return null;
      // They sit half turned to where the runner comes from.
      return { kind: Number(who), at: new THREE.Vector3(side * (x + (a - 0.5) * 0.24), FLOOR, NEAREST - (i + back * 0.5 + (b - 0.5) * 0.4) * SEAT), turn: -side * (0.72 + (c - 0.5) * 0.7), size: 0.86 + d * 0.08, robe: (i * 5 + r * 3 + Math.floor(e * 2)) % ROBES, beat: e * 6.28 };
    }));
    const near: Guest[] = [], far: number[] = [];
    rows.forEach((row, r) => { for (let i = 0; i < ALL; i++) {
      const g = row[i % ROUND], back = Math.floor(i / ROUND) * ROUND * SEAT;
      if (!g) continue;
      const at = g.at.clone().setZ(g.at.z - back);
      if (i < NEAR) near.push({ ...g, at });
      else far.push(at.x, at.y, at.z, i % ROUND, r, g.beat);
    } });
    this.root.add(...this.bodies(near), this.cards(far));

    // The photographer stands about where the player will see them from. Each row has a view of its own, all taken in one go.
    this.studio.add(new THREE.DirectionalLight(0xffffff, Math.PI));
    this.views.layers.enableAll();
    const [w, h] = PIXELS;
    rows.forEach((row, r) => {
      const view = new THREE.OrthographicCamera(-WIDE * ROUND / 2, WIDE * ROUND / 2, TALL, 0, 1, 90);
      view.position.set(r < 2 ? 13 : -13, FLOOR + 5, 50);
      view.lookAt(0, FLOOR, 0);
      view.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(view.matrixWorld, 0);
      const posed = this.bodies(row.flatMap((g, i) => (g ? [{ ...g, at: right.clone().multiplyScalar((i + 0.5 - ROUND / 2) * WIDE).setY(FLOOR) }] : [])));
      for (const mesh of posed) mesh.layers.set(r + 1);
      view.layers.set(r + 1);
      // The renderer only asks a view for its place, its shape and its part of the picture.
      this.views.cameras.push(Object.assign(view, { viewport: new THREE.Vector4(0, r * h, w * ROUND, h) }) as unknown as THREE.PerspectiveCamera);
      this.studio.add(...posed);
    });
  }

  private bodies(guests: readonly Guest[]): THREE.InstancedMesh[] {
    const paint = paintOf('crowd', 1, { crowd: { colours: INKS, hop: this.hop, asPhoto: this.asPhoto }, air: 1 }), stand = new THREE.Object3D();
    return MANNERS.flatMap((m, kind) => {
      const list = guests.filter((g) => g.kind === kind), [hip, shoulder] = placesOf(`guest${kind}`) as [THREE.Vector3, THREE.Vector3];
      if (!list.length) return [];
      return piecesOf(`guest${kind}`).map((piece) => {
        // The shape is shared; only who is who differs.
        const geometry = new THREE.BufferGeometry().setIndex(piece.geometry.index), each = (name: string, size: number, of: (g: Guest) => readonly number[]) => geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(of)), size));
        for (const [name, a] of Object.entries(piece.geometry.attributes)) geometry.setAttribute(name, a);
        each('aWho', 4, (g) => [g.robe, g.beat, m.keen, m.pace]);
        each('aArms', 4, () => [...m.arms, m.raise]);
        each('aJoint', 4, () => [shoulder.x, shoulder.y, shoulder.z, hip.y]);
        const mesh = new THREE.InstancedMesh(geometry, paint, list.length);
        list.forEach((g, i) => {
          stand.position.copy(g.at);
          stand.rotation.y = g.turn;
          stand.scale.setScalar(g.size);
          stand.updateMatrix();
          mesh.setMatrixAt(i, stand.matrix);
        });
        mesh.frustumCulled = false;
        return mesh;
      });
    });
  }

  private cards(places: readonly number[]): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(WIDE, TALL).translate(0, TALL / 2, 0), data = new THREE.InstancedInterleavedBuffer(new Float32Array(places), 6);
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.setAttribute('uv', plane.getAttribute('uv'));
    g.setAttribute('aAt', new THREE.InterleavedBufferAttribute(data, 3, 0));
    g.setAttribute('aCell', new THREE.InterleavedBufferAttribute(data, 3, 3));
    g.instanceCount = places.length / 6;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...air, uSheet: { value: this.sheet.texture }, uHop: this.hop }, alphaToCoverage: true,
      vertexShader: /* glsl */ `
        attribute vec3 aAt, aCell; uniform float uTime, uHop; varying vec2 vUv; varying vec3 vAt;
        void main() {
          vec3 p = position + aAt;
          p.x += position.y * 0.02 * sin(uTime * 1.3 + aCell.z);
          p.y += uHop * 0.1 * position.y * abs(sin(uTime * 5.0 + aCell.z));
          vec4 at = modelMatrix * vec4(p, 1.0);
          vAt = at.xyz;
          vUv = (uv + aCell.xy) / vec2(${ROUND}.0, ${PLACES.length}.0);
          gl_Position = projectionMatrix * viewMatrix * at;
        }`,
      fragmentShader: /* glsl */ `${AIR}
        uniform sampler2D uSheet; varying vec2 vUv; varying vec3 vAt;
        void main() {
          vec4 c = texture2D(uSheet, vUv);
          float a = clamp((c.a - 0.5) / max(fwidth(c.a), 0.0001) + 0.5, 0.0, 1.0);
          if (a < 0.02) discard;
          // The sheet keeps square roots, so that dark cloth does not turn into bands.
          vec3 light = c.rgb / max(c.a, 0.05); light *= light * 4.0;
          gl_FragColor = vec4(film(veil(light, vAt)), a);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The light has changed, or the photographs are lost. */
  relight(): void {
    this.stale = true;
  }

  /** Takes the photographs again, if they are out of date. */
  photograph(gl: THREE.WebGLRenderer): void {
    if (!this.stale) return;
    this.stale = false;
    const clear = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha(), hop = this.hop.value, shadows = gl.shadowMap.autoUpdate;
    gl.setClearColor(0x000000, 0);
    gl.shadowMap.autoUpdate = false;
    this.asPhoto.value = 1;
    // The far ones are caught in the middle of a cheer.
    this.hop.value = 0.5;
    gl.setRenderTarget(this.sheet);
    gl.render(this.studio, this.views);
    gl.setRenderTarget(null);
    gl.setClearColor(clear, alpha);
    gl.shadowMap.autoUpdate = shadows;
    this.asPhoto.value = 0;
    this.hop.value = hop;
  }

  slide(distance: number): void {
    this.root.position.z = distance % (SEAT * ROUND);
  }
}
