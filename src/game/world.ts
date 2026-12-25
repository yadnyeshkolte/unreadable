import * as THREE from 'three';
import { canvasTexture, css, DOTS, hull, lineMaterial, mixPaint, press } from './ink.ts';
import { C, MOODS, type Mood } from './palette.ts';
import { star } from './scout.ts';

/** Where the court stops and the giant begins. */
export const END = -76;
const PERIOD = 27;
const LONG = 104;
const ROWS = 6;
const SEAT = 1.9;
const SKINS = ['#ffc79e', '#b96a3c', '#8a4a2f', '#f3ad7c'];
const SHIRTS = ['#ff2e74', '#ffd21f', '#19c8ff', '#ffffff', '#ff7a2b', '#7a4dff'];

/** One fan per cell. They are drawn once and then hop about on the graphics card. */
function drawFans(g: CanvasRenderingContext2D): void {
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = css(C.ink);
  for (let i = 0; i < 8; i++) {
    g.save();
    g.beginPath(); g.rect((i % 4) * 256 + 2, Math.floor(i / 4) * 256 + 2, 252, 252); g.clip();
    g.translate((i % 4) * 256 + 128, Math.floor(i / 4) * 256);
    const shirt = SHIRTS[i % 6]!, skin = SKINS[(i * 3 + 1) % 4]!;
    const line = (w: number, color: string, pts: number[][]) => {
      for (const [width, c] of [[w + 18, css(C.ink)], [w, color]] as const) {
        g.lineWidth = width; g.strokeStyle = c; g.beginPath();
        for (const [x, y] of pts) g.lineTo(x!, y!);
        g.stroke();
      }
    };
    const up = i % 3 !== 2;
    line(24, skin, up ? [[-44, 178], [-82, 118], [-70, 62]] : [[-46, 182], [-84, 214]]);
    line(24, skin, up || i === 5 ? [[44, 178], [82, 122], [74, 58]] : [[46, 182], [84, 214]]);
    g.strokeStyle = css(C.ink); g.lineWidth = 10; g.fillStyle = shirt;
    g.beginPath(); g.roundRect(-52, 150, 104, 130, 34); g.fill(); g.stroke();
    if (i % 2) { g.fillStyle = css(C.ink); g.fillRect(-46, 196, 92, 16); }
    g.fillStyle = skin; g.beginPath(); g.arc(0, 108, 45, 0, 7); g.fill(); g.stroke();
    g.fillStyle = ['#2b1f7a', '#ff7a2b', '#150b3d', '#ffd21f'][i % 4]!;
    g.beginPath(); g.arc(0, 100, 47, Math.PI * 1.02, Math.PI * 1.98); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = css(C.ink);
    for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 16, 112, 6.5, 0, 7); g.fill(); }
    g.beginPath(); g.arc(0, 126, i % 2 ? 13 : 9, 0, i % 2 ? Math.PI : 7); g.fill();
    if (i === 6) {
      g.fillStyle = css(C.coin); g.lineWidth = 9;
      g.beginPath(); g.roundRect(-76, 8, 152, 52, 6); g.fill(); g.stroke();
      g.fillStyle = css(C.ink); g.font = '900 34px "Anybody Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('Run!', 0, 36);
    }
    g.restore();
  }
}

function drawBoards(g: CanvasRenderingContext2D): void {
  const words: [string, number, number, number][] = [['Unreadable', C.ink, C.coin, 720], ['eyes', C.coin, C.ink, 300], ['Be nobody’s habit', C.marker, C.paper, 1010], ['arrows', C.paper, C.ink, 330], ['It saw that coming', C.cobalt, C.paper, 1010], ['stars', C.coin, C.marker, 342]];
  let x = 0;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  for (const [word, back, ink, w] of words) {
    g.fillStyle = css(back); g.fillRect(x, 0, w, 128);
    const mid = x + w / 2;
    g.fillStyle = css(ink);
    if (word === 'eyes') for (const s of [-1, 1]) {
      g.fillStyle = css(ink); g.beginPath(); g.arc(mid + s * 52, 64, 46, 0, 7); g.fill();
      g.fillStyle = css(C.paper); g.beginPath(); g.arc(mid + s * 52, 64, 35, 0, 7); g.fill();
      g.fillStyle = css(ink); g.beginPath(); g.arc(mid + s * 52 + 10, 66, 19, 0, 7); g.fill();
    } else if (word === 'arrows') for (const s of [-1, 0, 1]) {
      g.save(); g.translate(mid + s * 92, 64); g.rotate((s * Math.PI) / 2); g.beginPath();
      for (const [px, py] of [[0, -40], [38, 0], [16, 0], [16, 38], [-16, 38], [-16, 0], [-38, 0]] as const) g.lineTo(px, py);
      g.fill(); g.restore();
    } else if (word === 'stars') for (const s of [-1, 0, 1]) star(g, mid + s * 96, 66, 44, ink);
    else { g.font = '900 88px "Anybody Variable", sans-serif'; g.fillText(word, mid, 70, w - 60); }
    x += w;
  }
  g.fillStyle = css(C.ink);
  g.fillRect(0, 0, x, 8);
  g.fillRect(0, 120, x, 8);
}

/** Everything that is not the run itself: sky, court, stands, crowd and lights. */
export class World {
  readonly root = new THREE.Group();
  /** 0 to 1: how hard the crowd is jumping. */
  heat = 0;
  readonly sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  readonly wall = mixPaint(MOODS[0]!.wall, MOODS[0]!.wallShade);
  readonly trim = mixPaint(MOODS[0]!.trim, C.coinShade);
  private sky: Record<'uHigh' | 'uLow' | 'uRay', { value: THREE.Color }> & { uAt: { value: THREE.Vector2 }; uTall: { value: number }; uTurn: { value: number } };
  private court = mixPaint(MOODS[0]!.court, MOODS[0]!.courtShade);
  /** Mostly hidden behind the crowd, so it is drawn last and without any lighting. */
  private stand = new THREE.MeshBasicMaterial({ color: MOODS[0]!.stand });
  private crowd: { uHop: { value: number }; uDim: { value: number }; uTime: { value: number } };
  private seats = new THREE.Group();
  private towers = new THREE.Group();
  private paintwork: THREE.Texture;
  private boards: THREE.Texture[];
  private lamp = new THREE.MeshBasicMaterial({ color: 0x6f79c9 });
  private beam: THREE.MeshBasicMaterial;
  private from = MOODS[0]!;
  private to = MOODS[0]!;
  private blend = 1;
  private far: THREE.MeshBasicMaterial;
  private a = new THREE.Color();
  private b = new THREE.Color();
  private hop = 0;

  constructor() {
    this.sun.position.set(-8, 16, 11);
    this.sun.target.position.set(0, 0, -8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 22, bottom: -18, near: 1, far: 64 });
    this.root.add(this.sun, this.sun.target);

    // Sky: a sunburst of print dots, spinning slowly behind the giant's head.
    this.sky = { uHigh: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uRay: { value: new THREE.Color() }, uAt: { value: new THREE.Vector2() }, uTall: { value: 1 }, uTurn: { value: 0 } };
    const sky = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        depthWrite: false, depthTest: false,
        uniforms: { ...this.sky, uDot: press.uDot },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uHigh, uLow, uRay; uniform vec2 uAt; uniform float uTall, uTurn, uDot;
          ${DOTS}
          void main() {
            vec2 p = gl_FragCoord.xy - uAt;
            float d = length(p) / uTall;
            float turn = atan(p.y, p.x) * 11.0 / 3.14159 + uTurn;
            float edge = abs(fract(turn) - 0.5);
            float soft = 11.0 / (3.14159 * max(length(p), 1.0));
            float ray = smoothstep(0.25 - soft, 0.25 + soft, edge);
            vec3 c = mix(uHigh, uLow, dots(gl_FragCoord.xy, uDot * 2.6, 1.05 - d * 1.25));
            c = mix(c, uRay, ray * (0.2 + 0.7 * dots(gl_FragCoord.xy, uDot * 2.6, 0.85 - d * 0.85)));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.root.add(sky);

    this.paintwork = canvasTexture(512, 1024, (g) => {
      const k = 512 / 12.4;
      g.fillStyle = 'rgba(255,255,255,0.13)';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#ffffff';
      for (const x of [0.1, 12.06]) g.fillRect(x * k, 0, 0.24 * k, 1024);
      for (let y = 0; y < 6; y++) for (const x of [4.45, 7.95]) g.fillRect((x - 0.09) * k, y * 170.7 + 30, 0.18 * k, 95);
      g.globalAlpha = 0.5;
      for (const x of [2.7, 6.2, 9.7]) for (const y of [600, 690, 780]) {
        g.beginPath();
        for (const [px, py] of [[-1, 34], [0, -10], [1, 34], [1, 70], [0, 26], [-1, 70]] as const) g.lineTo((x + px) * k, y + py);
        g.fill();
      }
    });
    this.paintwork.wrapT = THREE.RepeatWrapping;
    this.paintwork.repeat.y = LONG / PERIOD;
    this.paintwork.anisotropy = 8;
    const middle = 18 - LONG / 2 + 6;
    const deck = this.box(12.6, 1.4, LONG, this.court.material, 0, -0.7, middle, 5);
    deck.receiveShadow = true;
    const lines = new THREE.Mesh(new THREE.PlaneGeometry(12.4, LONG).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.paintwork, transparent: true, depthWrite: false }));
    lines.position.set(0, 0.015, middle);
    this.root.add(deck, lines);

    const strip = canvasTexture(3712, 128, drawBoards);
    strip.wrapS = THREE.RepeatWrapping;
    strip.anisotropy = 8;
    this.boards = [strip, strip.clone()];
    this.boards.forEach((map, i) => {
      const s = i ? 1 : -1;
      map.repeat.x = LONG / 43.5;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(LONG, 1.5), new THREE.MeshBasicMaterial({ map }));
      face.rotation.y = -s * Math.PI / 2;
      face.position.set(s * 7.28, 0.75, middle);
      this.root.add(face, this.box(0.5, 1.6, LONG, this.trim.material, s * 7.56, 0.78, middle, 4), this.box(1.2, 1, LONG, this.stand, s * 6.9, -0.8, middle, 0));
      // One stepped block per side, seen end-on and pulled out along the court.
      const steps = new THREE.Shape();
      steps.moveTo(s * 7.85, -8);
      for (let r = 0; r < ROWS; r++) {
        steps.lineTo(s * (7.85 + r * 2.4), 1.1 + r * 1.55);
        steps.lineTo(s * (10.25 + r * 2.4), 1.1 + r * 1.55);
      }
      steps.lineTo(s * (7.85 + ROWS * 2.4), -8);
      const block = new THREE.Mesh(new THREE.ExtrudeGeometry(steps, { depth: LONG, bevelEnabled: false }), this.stand);
      block.position.z = middle - LONG / 2;
      block.renderOrder = 5;
      this.root.add(block);
    });

    this.crowd = { uHop: { value: 0.2 }, uDim: { value: 0.42 }, uTime: press.uTime };
    this.root.add(this.seats, this.towers);
    this.buildCrowd();

    // The far end of the stadium, behind the giant.
    const bowl = canvasTexture(1024, 256, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1024, 256);
      for (let r = 0; r < 9; r++) for (let i = 0; i < 52; i++) {
        g.fillStyle = ['#8f86e6', '#b8b1ff', '#5f55c9', '#cfcaff', '#6f64dc'][(i * 7 + r * 3) % 5]!;
        g.beginPath(); g.arc(i * 20 + (r % 2) * 10, 30 + r * 27, 10, 0, 7); g.fill();
      }
      g.fillStyle = css(C.ink); g.fillRect(0, 0, 1024, 10);
    });
    bowl.wrapS = THREE.RepeatWrapping;
    bowl.repeat.x = 4;
    this.far = new THREE.MeshBasicMaterial({ map: bowl, fog: false });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(260, 17), this.far);
    back.position.set(0, 1.5, END - 26);
    this.root.add(back);

    const glow = canvasTexture(4, 128, (g) => {
      const f = g.createLinearGradient(0, 0, 0, 128);
      f.addColorStop(0, 'rgba(255,255,255,0.75)'); f.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = f; g.fillRect(0, 0, 4, 128);
    });
    this.beam = new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0, fog: false });
    this.buildTowers();
    this.paintMood(MOODS[0]!, MOODS[0]!, 1);
  }

  private box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, line: number): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    if (line) mesh.add(new THREE.Mesh(hull(mesh.geometry), lineMaterial(line)));
    return mesh;
  }

  private buildCrowd(): void {
    const perRow = Math.floor((LONG - 14) / SEAT);
    const count = perRow * ROWS * 2;
    const g = new THREE.InstancedBufferGeometry();
    // The feet are always behind the row in front, so they are not drawn.
    const plane = new THREE.PlaneGeometry(2.5, 2);
    plane.translate(0, 0.25, 0);
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.2 + uv.getY(i) * 0.8);
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.setAttribute('uv', plane.getAttribute('uv'));
    const at = new Float32Array(count * 3), who = new Float32Array(count * 2);
    let n = 0;
    for (const s of [-1, 1]) for (let r = 0; r < ROWS; r++) for (let i = 0; i < perRow; i++, n++) {
      // The pattern repeats every eight seats, so sliding back by eight seats is invisible.
      const k = (i % 8) * 5 + r * 3 + (s > 0 ? 4 : 0);
      at.set([s * (8.9 + r * 2.4) + Math.sin(k * 7.7) * 0.25, 2 + r * 1.55, 12 - i * SEAT - (r % 2) * 0.9], n * 3);
      who.set([k % 8, ((k * 0.37) % 1) * 6.28], n * 2);
    }
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 2));
    g.instanceCount = count;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uFans: { value: canvasTexture(1024, 512, drawFans) }, uTint: press.uTint, uHaze: press.uHaze, uStand: { value: this.stand.color }, ...this.crowd },
      vertexShader: /* glsl */ `
        attribute vec3 aAt; attribute vec2 aWho; uniform float uTime, uHop; varying vec2 vUv; varying float vFar;
        void main() {
          float jump = abs(sin(uTime * (4.0 + uHop * 4.0) + aWho.y));
          vec3 p = position * vec3(1.0, 0.94 + jump * 0.12, 1.0) + aAt;
          p.y += jump * (0.1 + uHop * 0.85);
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          vFar = -v.z;
          vUv = (uv + vec2(mod(aWho.x, 4.0), 1.0 - floor(aWho.x / 4.0))) / vec2(4.0, 2.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFans; uniform float uDim; uniform vec3 uTint, uHaze, uStand; varying vec2 vUv; varying float vFar;
        void main() {
          vec4 c = texture2D(uFans, vUv);
          if (c.a < 0.5) discard;
          gl_FragColor = vec4(mix(mix(c.rgb * uTint, uStand * 1.25, uDim), uHaze, smoothstep(30.0, 110.0, vFar) * 0.5), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false;
    this.seats.add(mesh);
  }

  private buildTowers(): void {
    const pole = new THREE.CylinderGeometry(0.34, 0.5, 26, 10), head = new THREE.BoxGeometry(6.4, 4, 0.8), disc = new THREE.CircleGeometry(0.78, 20);
    const steel = mixPaint(0x4a5cff, 0x231c8c).material;
    // Cut to the shape of the beam and stopped where it fades out, so no empty pixels are blended.
    const cone = new THREE.PlaneGeometry(17, 34).translate(0, -17, 0);
    const corners = cone.getAttribute('position');
    corners.setX(0, -2.1);
    corners.setX(1, 2.1);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const t = new THREE.Group();
      t.position.set(s * 25, 0, 4 - i * PERIOD);
      const mast = new THREE.Mesh(pole, steel), panel = new THREE.Mesh(head, steel);
      mast.position.y = 8;
      panel.position.y = 21;
      mast.add(new THREE.Mesh(hull(pole), lineMaterial(4)));
      panel.add(new THREE.Mesh(hull(head), lineMaterial(4)));
      for (let k = 0; k < 6; k++) {
        const d = new THREE.Mesh(disc, this.lamp);
        d.position.set(((k % 3) - 1) * 1.95, k < 3 ? 0.95 : -0.95, 0.42);
        panel.add(d);
      }
      panel.rotation.y = -s * 0.5;
      const beam = new THREE.Mesh(cone, this.beam);
      beam.position.set(0, 21, 1);
      beam.rotation.z = -s * 0.85;
      t.add(mast, panel, beam);
      this.towers.add(t);
    }
  }

  /** 0 day, 1 golden hour, 2 floodlit. */
  mood(index: number, now = false): void {
    const next = MOODS[index]!;
    if (next === this.to && !now) return;
    this.from = this.to;
    this.to = next;
    this.blend = now ? 1 : 0;
    this.paintMood(this.from, next, this.blend);
  }

  private paintMood(from: Mood, to: Mood, k: number): void {
    const mix = (into: THREE.Color, key: keyof Mood) => into.copy(this.a.set(from[key]).lerp(this.b.set(to[key]), k));
    mix(this.sky.uHigh.value, 'high'); mix(this.sky.uLow.value, 'low'); mix(this.sky.uRay.value, 'ray');
    mix(this.court.base, 'court'); mix(this.court.shade, 'courtShade');
    mix(this.wall.base, 'wall'); mix(this.wall.shade, 'wallShade');
    mix(this.trim.base, 'trim'); mix(this.stand.color, 'stand');
    mix(press.uTint.value, 'tint'); mix(press.uHaze.value, 'low');
    mix(this.far.color, 'low');
    const lamps = from.lamps + (to.lamps - from.lamps) * k;
    this.lamp.color.set(0x7f86d8).lerp(this.b.set(0xfffbe0), lamps);
    this.beam.opacity = lamps * 0.13;
    this.crowd.uDim.value = 0.42 + lamps * 0.2;
    this.beam.visible = lamps > 0.01;
  }

  update(dt: number, distance: number, still: boolean): void {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt * 2.4);
      this.paintMood(this.from, this.to, this.blend);
    }
    this.hop += (this.heat - this.hop) * Math.min(1, dt * 4);
    this.crowd.uHop.value = still ? 0 : this.hop;
    this.seats.position.z = distance % (SEAT * 8);
    this.towers.position.z = distance % PERIOD;
    this.paintwork.offset.y = distance / PERIOD;
    this.boards[0]!.offset.x = distance / 43.5;
    this.boards[1]!.offset.x = -distance / 43.5;
    if (!still) this.sky.uTurn.value += dt * (0.12 + this.hop * 0.5);
  }

  /** The burst comes out from behind the giant's head, wherever that is on screen. */
  burstFrom(x: number, y: number, tall: number): void {
    this.sky.uAt.value.set(x, y);
    this.sky.uTall.value = tall;
  }
}
