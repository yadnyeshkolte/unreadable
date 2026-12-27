import * as THREE from 'three';
import { canvasTexture, css } from './ink.ts';
import { C } from './palette.ts';

/** The way out while the hand is out. Nothing else in the game is green. */
export const GREEN = 0x3dff7c;
/** Each door has its own colour, so it can be told apart from across a hall. The key caps in `game.css` match. */
export const GATE_COLORS = [0x35b6d6, 0xffc43d, 0xff7d3c];

/** What a door is filled with. The arrow, the colours and the size never change, so the three games read the same. */
export type Door = 'paper' | 'glass' | 'ice';
export interface Doors { papers: THREE.Material[]; torn: THREE.Material; open: THREE.Material[] }

/** The two colours of the pieces that fly when somebody goes through. The third is the door's own. */
export const SCRAPS: Record<Door, readonly [number, number]> = { paper: [C.paper, C.paper], glass: [0xeaf4ff, 0xffe2a0], ice: [0xe9f8ff, 0x9fd4f5] };
/** The middle of the light, halfway out, the bars that hold it, and what is left hanging in the frame. */
const FILL: Record<Door, { core: string; mid: string; bar: string; rag: string }> = {
  paper: { core: '#fffdf0', mid: '#ffeec0', bar: '#5a2f38', rag: '#ffe9b8' },
  glass: { core: '#fffdf0', mid: '#ffe9ae', bar: '#1f1b36', rag: '#ffe7ae' },
  ice: { core: '#ffffff', mid: '#d3efff', bar: '#ffffff', rag: '#cdeaff' },
};
const ARROWS = [-Math.PI / 2, 0, Math.PI / 2];
type Pen = CanvasRenderingContext2D;

const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function lattice(g: Pen, w: number): void {
  for (const x of [96, 192, 288]) g.fillRect(x - w, 0, w * 2, 560);
  for (const y of [84, 168, 476]) g.fillRect(0, y - w, 384, w * 2);
}

/** Lead between small panes of old glass, all of them a little different. */
function leaded(g: Pen, w: number, panes: boolean): void {
  const roll = dice(11), a = 96, b = 80;
  if (panes) for (let y = -1; y < 8; y++) for (let x = -1; x < 5; x++) for (const half of [0, 0.5]) {
    const cx = (x + half) * a, cy = (y + half) * b, light = roll();
    g.fillStyle = light > 0.5 ? `rgba(255,255,255,${(light - 0.5) * 0.55})` : `rgba(120,70,40,${(0.5 - light) * 0.34})`;
    g.beginPath(); g.moveTo(cx, cy - b / 2); g.lineTo(cx + a / 2, cy); g.lineTo(cx, cy + b / 2); g.lineTo(cx - a / 2, cy); g.fill();
  }
  g.lineWidth = w; g.beginPath();
  for (let k = -8; k < 12; k++) { g.moveTo(k * a, 0); g.lineTo(k * a + 560 * (a / b), 560); g.moveTo(k * a, 0); g.lineTo(k * a - 560 * (a / b), 560); }
  g.stroke();
}

/** Cracks from two old blows, and frost creeping in from the frame. */
function frozen(g: Pen, w: number, frost: boolean): void {
  const roll = dice(23);
  g.lineCap = 'round';
  for (const [x, y] of [[92, 74], [318, 508]] as const) for (let i = 0; i < 9; i++) {
    let a = (i / 9) * Math.PI * 2 + roll() * 0.5, px = x, py = y;
    g.lineWidth = w * (0.5 + roll() * 0.7); g.beginPath(); g.moveTo(px, py);
    for (let k = 0; k < 5; k++) { a += (roll() - 0.5) * 0.9; px += Math.cos(a) * (24 + roll() * 30); py += Math.sin(a) * (24 + roll() * 30); g.lineTo(px, py); }
    g.stroke();
  }
  if (!frost) return;
  for (let i = 0; i < 260; i++) {
    const side = i % 4, t = roll(), deep = roll() ** 2 * 64 + 14, x = side === 0 ? 0 : side === 1 ? 384 : t * 384, y = side === 2 ? 0 : side === 3 ? 560 : t * 560;
    const dx = side === 0 ? 1 : side === 1 ? -1 : 0, dy = side === 2 ? 1 : side === 3 ? -1 : 0, lean = (roll() - 0.5) * 0.9;
    g.strokeStyle = `rgba(255,255,255,${0.35 + roll() * 0.4})`; g.lineWidth = 2 + roll() * 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (dx + dy * lean) * deep, y + (dy + dx * lean) * deep); g.stroke();
  }
}

/** A lit door: light in the middle, the door's colour soaking in from the edges, and what holds it together. */
function gate(kind: Door, way: number, go = false): THREE.CanvasTexture {
  return canvasTexture(384, 560, (g) => {
    const light = g.createRadialGradient(192, 300, 60, 192, 290, 400), f = FILL[kind];
    const edge = go ? GREEN : GATE_COLORS[way]!;
    light.addColorStop(0, go ? '#f0fff2' : f.core); light.addColorStop(0.42, go ? '#b8ffce' : f.mid); light.addColorStop(0.95, css(edge));
    g.fillStyle = light; g.fillRect(0, 0, 384, 560);
    g.fillStyle = g.strokeStyle = go ? '#0e5a30' : f.bar;
    if (kind === 'paper') {
      // Fibres in the paper.
      g.strokeStyle = 'rgba(150,100,60,0.16)'; g.lineWidth = 2;
      for (let i = 0; i < 46; i++) { const x = (i * 137) % 384, y = (i * 211) % 560; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y + 10, x + 30, y - 6 + (i % 5) * 4); g.stroke(); }
      lattice(g, 3);
    } else if (kind === 'glass') leaded(g, 5, !go);
    else frozen(g, 6, !go);
    // Low on the door, so a coin above it never hides the arrow.
    g.lineCap = 'butt';
    g.translate(192, go ? 290 : 344);
    g.rotate(ARROWS[way]!);
    if (go) g.scale(1.22, 1.22);
    // A round patch of clean paper, then the arrow in brush ink.
    g.fillStyle = go ? '#f0fff2' : '#fffaf0'; g.beginPath(); g.arc(0, 0, 158, 0, 7); g.fill();
    g.lineWidth = 7; g.strokeStyle = go ? '#0e5a30' : css(edge); g.beginPath(); g.arc(0, 0, 154, 0, 7); g.stroke();
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0, -134); g.quadraticCurveTo(62, -88, 124, -4); g.quadraticCurveTo(88, -14, 50, -14); g.quadraticCurveTo(44, 60, 52, 126);
    g.quadraticCurveTo(6, 112, -48, 130); g.quadraticCurveTo(-42, 50, -50, -14); g.quadraticCurveTo(-88, -14, -124, -4); g.quadraticCurveTo(-62, -88, 0, -134);
    g.fillStyle = css(C.ink); g.fill(); g.lineWidth = 9; g.strokeStyle = css(C.ink); g.stroke();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.lineWidth = 30; g.strokeStyle = css(C.ink); g.strokeRect(0, 0, 384, 560);
    g.lineWidth = 7; g.strokeStyle = css(edge); g.strokeRect(17, 17, 350, 526);
  });
}

/** What is left hanging in the door once somebody has gone through it. */
function torn(kind: Door): THREE.CanvasTexture {
  return canvasTexture(384, 560, (g) => {
    const rag: [number, number][] = [], f = FILL[kind], sharp = kind === 'paper' ? 0 : 0.14;
    const rnd = (i: number) => (Math.sin(i * 127.1) * 43758.5) % 1;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, r = i % 2 ? 0.7 - Math.abs(rnd(i + 3)) * sharp : 0.92 + Math.abs(rnd(i)) * 0.12;
      const k = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.72;
      rag.push([192 + Math.cos(a) * k * 186, 280 + Math.sin(a) * k * 272]);
    }
    g.fillStyle = f.rag; g.fillRect(0, 0, 384, 560);
    g.fillStyle = g.strokeStyle = f.bar;
    if (kind === 'paper') lattice(g, 5); else if (kind === 'glass') leaded(g, 7, false); else frozen(g, 7, false);
    g.beginPath(); for (const [x, y] of rag) g.lineTo(x, y); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 20; g.strokeStyle = css(C.ink); g.stroke();
    g.globalCompositeOperation = 'destination-out'; g.fill();
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 24; g.strokeRect(0, 0, 384, 560);
  });
}

export function doors(kind: Door): Doors {
  return {
    papers: GATE_COLORS.map((_, way) => new THREE.MeshBasicMaterial({ map: gate(kind, way) })),
    torn: new THREE.MeshBasicMaterial({ map: torn(kind), alphaTest: 0.5, side: THREE.DoubleSide }),
    open: GATE_COLORS.map((_, way) => new THREE.MeshBasicMaterial({ map: gate(kind, way, true), fog: false })),
  };
}
