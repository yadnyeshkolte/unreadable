import type { Hint } from '../engine/run.ts';
import type { Level, Outcome } from '../engine/types.ts';

/** What fills the scout's lenses. Cartoon rules: it sees what it is thinking about. */
export type Look = 'eye' | 'coin' | 'heart' | 'cross' | 'tick' | 'swap' | 'happy' | 'dizzy';

/** The lenses may only show what the player is told: the kind of habit, never the gate. */
export function lookFor(hint: Hint, last: Outcome | null): Look {
  if (hint.sureness < 0.36) return 'eye';
  switch (hint.watching) {
    case 'coin': return 'coin';
    case 'favourite': return 'heart';
    case 'order': return 'swap';
    case 'after': return last === 'escaped' ? 'tick' : 'cross';
    default: return 'eye';
  }
}

const INK = '#120f26', RED = '#f0343f', GOLD = '#ffc43d', BRONZE = '#a8501c', IRON = '#3d3b6b', PLATE = '#2c2952', MASK = '#575489', EMBER = '#ffe9a6', HOT = '#ff8a2e', TUFT = '#f3f0ff';
const swirl = Array.from({ length: 80 }, (_, i) => `${(Math.cos(i * 0.22) * i * 0.26).toFixed(1)} ${(Math.sin(i * 0.22) * i * 0.26).toFixed(1)}`).join('L');

/** What each eye shows, centred on nought, about 44 across. */
const LENS: Record<Look, string> = {
  eye: `<circle r="17" fill="${INK}"/><circle cx="-6" cy="-6" r="5" fill="#fff"/><circle cx="6" cy="7" r="2.4" fill="#fff"/>`,
  coin: `<circle r="20" fill="${GOLD}" stroke="${INK}" stroke-width="4"/><circle r="13.5" fill="none" stroke="${BRONZE}" stroke-width="2.5"/><path fill="${INK}" d="M-5.5-5.5h11v11h-11z"/>`,
  heart: `<path fill="${RED}" stroke="${INK}" stroke-width="4" stroke-linejoin="round" d="M0 19C-28 0-20-22-8-20c5 0 8 5 8 9 0-4 3-9 8-9C20-22 28 0 0 19z"/>`,
  cross: `<path stroke="${INK}" stroke-width="14" stroke-linecap="round" d="M-12-12 12 12M12-12-12 12"/><path stroke="${RED}" stroke-width="8" stroke-linecap="round" d="M-12-12 12 12M12-12-12 12"/>`,
  tick: `<path fill="none" stroke="${INK}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" d="M-15 2-4 12 16-12"/><path fill="none" stroke="#2f6bd6" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" d="M-15 2-4 12 16-12"/>`,
  swap: `<path fill="${INK}" d="M-20-12H3v-7l17 11L3 3v-7h-23zM20 12H-3v7L-20 8-3-3v7h23z"/>`,
  happy: `<path fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round" d="M-16 8C-11-12 11-12 16 8"/>`,
  dizzy: `<path fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" d="M${swirl}"/>`,
};

const mirrored = (side: string) => side + `<g transform="matrix(-1 0 0 1 240 0)">${side}</g>`;
const eyes = (look: Look, glow: string, white: string) => [83, 157].map((x, i) => `<g transform="translate(${x} 130)"><circle r="35" fill="${glow}" opacity=".35"/><circle r="28" fill="${glow}" stroke="${INK}" stroke-width="5"/><circle r="23.5" fill="${white}"/><g class="lens-${'ab'[i]}">${LENS[look]}</g></g>`).join('');
const brows = (look: Look, color: string, wide = 11) => [[wide + 10, INK], [wide, color]].map(([w, c]) => `<path stroke="${c}" stroke-width="${w}" stroke-linecap="round" d="${look === 'dizzy' ? 'M58 100 96 88M182 100 144 88' : 'M58 98 102 114M182 98 138 114'}"/>`).join('');
const svg = (body: string) => `<svg class="scout-face" viewBox="0 0 240 232" aria-hidden="true">${body}</svg>`;

/** The wind-up constable: an enamel face, a big moustache and a cap with a lamp in it. */
function constable(look: Look): string {
  const BLUE = '#2a4fc4', DARK = '#1b2f86', FACE = '#f5e6d3', BLUSH = '#eeb49c';
  const jaw = look === 'happy' ? 12 : look === 'dizzy' ? 8 : 0;
  return svg(`<g stroke="${INK}" stroke-width="5.5" stroke-linejoin="round">
<path fill="${DARK}" d="M20 232c4-30 32-44 62-46h76c30 2 58 16 62 46z"/>${mirrored(`<path fill="${GOLD}" d="M18 206c10-14 26-20 44-22l4 14c-20 2-34 8-44 20z"/>`)}
<path fill="${FACE}" d="M52 86h136v66c0 36-30 58-68 58s-68-22-68-58z"/>
<path fill="${INK}" stroke="none" d="M94 184h52v${10 + jaw}H94z"/><path fill="${TUFT}" stroke-width="3.5" d="M97 186h46v8H97z"/><path stroke-width="3" d="M108 186v8M120 186v8M132 186v8"/>
<path fill="${FACE}" d="M94 ${194 + jaw}h52l-5 24H99z"/></g>${mirrored(`<circle cx="64" cy="168" r="10" fill="${BLUSH}"/>`)}
${eyes(look, GOLD, '#fff6d6')}
<g stroke="${INK}" stroke-width="5" stroke-linejoin="round"><path fill="#3a2b3a" d="M120 172c-16-14-44-4-52 8-6 8-16 8-22 2 4 18 30 22 46 14 12-6 22-8 28-8s16 2 28 8c16 8 42 4 46-14-6 6-16 6-22-2-8-12-36-22-52-8z"/>
<ellipse cx="120" cy="158" rx="17" ry="14" fill="${BLUSH}"/></g>${brows(look, '#3a2b3a')}
<g stroke="${INK}" stroke-width="5.5" stroke-linejoin="round"><path fill="${BLUE}" d="M12 46C20 18 70 6 120 6s100 12 108 40c2 10-14 20-40 26H52C26 66 10 56 12 46z"/><path fill="${INK}" d="M46 68h148v18H46z"/>
<path fill="${IRON}" d="M36 98c26-18 142-18 168 0 4 6-2 10-8 8-46-10-106-10-152 0-6 2-12-2-8-8z"/><path fill="none" stroke="${GOLD}" stroke-width="6" d="M50 78h140"/>
<circle cx="120" cy="48" r="25" fill="${GOLD}"/><circle cx="120" cy="48" r="16" fill="#8fc4ff"/></g><circle cx="120" cy="48" r="9" fill="#fff"/>`);
}

/** The ice giant: five great splinters for a crown and icicles for a beard. */
function rime(look: Look): string {
  const ICE = '#3f86ea', PALE = '#a9dcff', DEEP = '#1f4aa8', ROCK = '#4a4672';
  const mouth = look === 'happy' ? 'M88 182h64c-4 20-16 26-32 26s-28-6-32-26z' : look === 'dizzy' ? 'M106 186a14 12 0 1 0 28 0 14 12 0 1 0-28 0z' : 'M94 184h52v8H94z';
  return svg(`<g stroke="${INK}" stroke-width="5.5" stroke-linejoin="round">
${mirrored(`<path fill="${ROCK}" d="M50 150 14 168 4 206l20 24 44-6z"/><path fill="${PALE}" d="M14 168 22 140l14 18zM36 158l12-26 8 22z"/>`)}
${mirrored(`<path fill="${ICE}" d="M56 84 6 30l22 76zM92 66 54 4l2 80z"/><path fill="${PALE}" stroke="none" d="M50 82 14 40l20 58zM84 66 60 18l4 58z"/>`)}<path fill="${ICE}" d="M94 66 120 0l26 66z"/><path fill="${PALE}" stroke="none" d="M112 62l8-46 4 46z"/>
<path fill="${ICE}" d="M46 92 66 64l54-8 54 8 20 28 2 60-26 46-50 22-50-22-26-46z"/></g>
<path fill="${DEEP}" opacity=".55" d="M46 150l32 18 42 48-50-20zM194 150l-32 18-42 48 50-20z"/><path fill="${PALE}" opacity=".75" d="M72 72l46-8 2 22-40 6z"/>
<path fill="#eafaff" stroke="${INK}" stroke-width="5" stroke-linejoin="round" d="${mouth}"/>
${eyes(look, PALE, '#ffffff')}
<g fill="#f4fbff" stroke="${INK}" stroke-width="4" stroke-linejoin="round">${mirrored('<path d="M120 160c-22-8-46 0-60 18l8 16 8-8 4 14 10-14 6 12 8-14 6 8 10-14z"/>')}<path d="M100 206l8 26 6-16 6 16 6-16 6 16 8-26-20 6z"/></g>
<path fill="${ICE}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" d="M120 122l14 34-14 8-14-8z"/>${brows(look, ROCK, 14)}`);
}

/** The hunter's face as flat art, for the report and the phone page. */
export function scoutFace(look: Look, level: Level = 'castle'): string {
  return level === 'heist' ? constable(look) : level === 'storm' ? rime(look) : samurai(look);
}

/** The same empty armour as in the game. */
function samurai(look: Look): string {
  const fang = (x: number, y: number, h: number) => `M${x - 5} ${y}h10l-5 ${h}z`;
  const mouth = look === 'happy' ? `<path fill="${EMBER}" stroke="${HOT}" stroke-width="5" d="M90 177h60c-3 19-14 27-30 27s-27-8-30-27z"/><path fill="${INK}" d="${[100, 113, 127, 140].map((x) => fang(x, 178, 11)).join('')}${fang(110, 201, -9)}${fang(130, 201, -9)}"/>`
    : look === 'dizzy' ? `<circle cx="120" cy="187" r="13" fill="${EMBER}" stroke="${HOT}" stroke-width="5"/>`
    : `<path fill="${EMBER}" stroke="${HOT}" stroke-width="4" d="M92 180h56v10H92z"/><path stroke="${INK}" stroke-width="4" d="M102 179v12M111 179v12M120 179v12M129 179v12M138 179v12"/>`;
  const up = look === 'dizzy';
  const lens = (x: number, id: string) => `<g transform="translate(${x} 130)"><circle r="35" fill="${HOT}" opacity=".35"/><circle r="28" fill="${HOT}" stroke="${INK}" stroke-width="5"/><circle r="23.5" fill="${EMBER}"/><g class="${id}">${LENS[look]}</g></g>`;
  const both = (side: string) => side + `<g transform="matrix(-1 0 0 1 240 0)">${side}</g>`;
  return `<svg class="scout-face" viewBox="0 0 240 232" aria-hidden="true"><g stroke="${INK}" stroke-width="5.5" stroke-linejoin="round">
${both(`<path fill="${PLATE}" d="M42 100 6 184c-3 9 2 15 11 14l49-7 6-91z"/><path fill="none" stroke="${GOLD}" stroke-width="3.5" d="M34 128 72 122M25 150l45-6M16 173l52-7"/>`)}
<path fill="${INK}" d="M52 98h136v52c0 40-30 66-68 66s-68-26-68-66z"/>
<path fill="${MASK}" d="M55 152c18 6 40 2 53-9l12-23 12 23c13 11 35 15 53 9-1 44-30 71-65 71s-64-27-65-71z"/></g>
${mouth}<g fill="${TUFT}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"><path d="M112 164c-16-3-34 0-48 12 17-2 33 0 46-2zM128 164c16-3 34 0 48 12-17-2-33 0-46-2zM110 214h20l-10 18z"/></g>
${lens(83, 'lens-a')}${lens(157, 'lens-b')}
<g stroke="${INK}" stroke-width="5.5" stroke-linejoin="round"><path fill="${IRON}" d="M40 98C40 50 74 30 120 30s80 20 80 68c-52-12-108-12-160 0z"/><path fill="none" stroke="${GOLD}" stroke-width="3.5" d="M120 33v54M96 35C82 50 74 68 72 90M144 35c14 15 22 33 24 55"/>
<path fill="${GOLD}" d="M34 96c56-17 116-17 172 0 4 9 1 15-4 15-54-13-110-13-164 0-5 0-8-6-4-15z"/><circle cx="120" cy="27" r="8" fill="${GOLD}"/>
${both(`<path fill="${IRON}" d="M46 98C28 84 20 98 22 114c2 14 12 20 24 16z"/><path fill="${GOLD}" d="M104 88C64 92 22 66 20 6c18 34 50 50 88 52z"/>`)}
<circle cx="120" cy="72" r="19" fill="${GOLD}"/></g><path fill="${INK}" d="M103 72c10-14 24-14 34 0-10 14-24 14-34 0z"/><circle cx="120" cy="72" r="6.5" fill="${EMBER}"/><circle cx="120" cy="72" r="3" fill="${INK}"/>
<g stroke-linecap="round"><path stroke="${INK}" stroke-width="19" d="${up ? 'M58 100 96 88M182 100 144 88' : 'M58 98 102 114M182 98 138 114'}"/><path stroke="${MASK}" stroke-width="9" d="${up ? 'M58 100 96 88M182 100 144 88' : 'M58 98 102 114M182 98 138 114'}"/></g></svg>`;
}
