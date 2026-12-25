import type { Hint } from '../engine/run.ts';
import type { Outcome } from '../engine/types.ts';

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

const INK = '#150b3d', PINK = '#ff2e74', GOLD = '#ffd21f';
const star = (r: number) => Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2, k = i % 2 ? r * 0.44 : r;
  return `${(Math.cos(a) * k).toFixed(1)} ${(Math.sin(a) * k).toFixed(1)}`;
}).join('L');
const swirl = Array.from({ length: 80 }, (_, i) => `${(Math.cos(i * 0.22) * i * 0.32).toFixed(1)} ${(Math.sin(i * 0.22) * i * 0.32).toFixed(1)}`).join('L');

/** Each lens picture, centred on nought, about 50 across. */
const LENS: Record<Look, string> = {
  eye: `<circle r="21" fill="${INK}"/><circle cx="-7" cy="-7" r="6.5" fill="#fff"/><circle cx="8" cy="8" r="3" fill="#fff"/>`,
  coin: `<circle r="25" fill="${GOLD}" stroke="${INK}" stroke-width="4"/><circle r="18" fill="none" stroke="#ff8a00" stroke-width="3"/><path fill="${INK}" d="M${star(13)}Z"/>`,
  heart: `<path fill="${PINK}" stroke="${INK}" stroke-width="4" stroke-linejoin="round" d="M0 23C-34 0-24-26-9-24c6 0 9 6 9 10 0-4 3-10 9-10C24-26 34 0 0 23z"/>`,
  cross: `<path stroke="${INK}" stroke-width="16" stroke-linecap="round" d="M-15-15 15 15M15-15-15 15"/><path stroke="${PINK}" stroke-width="9" stroke-linecap="round" d="M-15-15 15 15M15-15-15 15"/>`,
  tick: `<path fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" d="M-18 3-5 15 19-14"/><path fill="none" stroke="#2f49ff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" d="M-18 3-5 15 19-14"/>`,
  swap: `<path fill="${INK}" d="M-24-14H4v-8l20 12L4 2v-8h-28zM24 14H-4v8L-24 10-4-2v8h28z"/>`,
  happy: `<path fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round" d="M-19 9C-13-14 13-14 19 9"/>`,
  dizzy: `<path fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round" d="M${swirl}"/>`,
};

/** The scout's face as flat art, for the crowd screen, the report and the phone page. */
export function scoutFace(look: Look): string {
  const mouth = look === 'happy' ? `<path fill="${INK}" d="M86 176h68c-3 26-16 36-34 36s-31-10-34-36z"/><path fill="#fff" d="M91 176h58l-2 9H93z"/><ellipse cx="120" cy="203" rx="14" ry="7" fill="${PINK}"/>`
    : look === 'dizzy' ? `<ellipse cx="120" cy="188" rx="13" ry="15" fill="${INK}"/><ellipse cx="120" cy="194" rx="7" ry="6" fill="${PINK}"/>`
    : `<path fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round" d="M97 182c14 10 32 8 48-6"/>`;
  const up = look === 'dizzy';
  const lens = (x: number, id: string) => `<g transform="translate(${x} 122)"><circle r="46" fill="${PINK}" stroke="${INK}" stroke-width="6"/><circle r="33" fill="#f4fdff" stroke="${INK}" stroke-width="5"/><g class="${id}">${LENS[look]}</g></g>`;
  return `<svg class="scout-face" viewBox="0 0 240 232" aria-hidden="true"><g stroke="${INK}" stroke-width="6" stroke-linejoin="round">
<ellipse cx="35" cy="130" rx="15" ry="21" fill="#ffc79e"/><ellipse cx="205" cy="130" rx="15" ry="21" fill="#ffc79e"/>
<path fill="#ffc79e" d="M40 100h160v44c0 52-34 82-80 82s-80-30-80-82z"/><circle cx="120" cy="14" r="9" fill="${GOLD}"/>
<path fill="${PINK}" d="M36 96C36 44 70 18 120 18s84 26 84 78c-54-13-114-13-168 0z"/><path fill="#a80f5e" d="M30 97c58-17 122-17 180 0 4 9 1 15-4 16-56-14-116-14-172 0-5-1-8-7-4-16z"/></g>
<path fill="#fff" opacity=".28" d="M58 72c6-22 20-34 40-40-14 12-22 24-26 38z"/>${mouth}${lens(76, 'lens-a')}${lens(164, 'lens-b')}
<g stroke="${INK}" stroke-width="14" stroke-linecap="round"><path d="${up ? 'M48 62 84 44' : 'M50 50 92 68'}"/><path d="${up ? 'M192 62 156 44' : 'M190 50 148 68'}"/></g></svg>`;
}
