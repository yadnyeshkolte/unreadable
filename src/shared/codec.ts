import { GAME } from '../engine/config.ts';
import { escapeValue } from '../engine/run.ts';
import type { Gate, Outcome, Round } from '../engine/types.ts';

/**
 * Packs a whole run into a short piece of text, so a QR code can carry it to a phone
 * with no server in between. Points are worked out again from the choices, never trusted.
 */
export interface Card {
  name: string;
  /** Day the run was played, as YYYY-MM-DD. */
  day: string;
  rounds: Round[];
}

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VERSION = '1';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Fill in outcome and points from the three gates of each wall. */
export function replay(raw: { choice: Gate | null; guess: Gate; coin: Gate; big: boolean }[]): Round[] {
  let streak = 0;
  return raw.map((r, i) => {
    const outcome: Outcome = r.choice === null ? 'froze' : r.choice === r.guess ? 'caught' : 'escaped';
    const points = outcome === 'escaped' ? escapeValue(r, r.choice!, streak, i) : 0;
    streak = outcome === 'escaped' ? streak + 1 : 0;
    return { ...r, outcome, points };
  });
}

export function encodeCard(card: Card): string {
  // 4 choices x 3 guesses x 3 coins x 2 sizes = 72 states, so two digits hold one wall with room to spare.
  const body = card.rounds
    .map((r) => {
      const n = (r.choice ?? 3) + 4 * (r.guess + 3 * (r.coin + 3 * (r.big ? 1 : 0)));
      return DIGITS[n >> 6]! + DIGITS[n & 63]!;
    })
    .join('');
  return `${VERSION}${card.name}${card.day.replaceAll('-', '')}${body}`;
}

export function decodeCard(text: string): Card | null {
  const m = /^1([A-Z]{3})(\d{4})(\d{2})(\d{2})([\w-]+)$/.exec(text);
  if (!m || m[5]!.length !== GAME.rounds * 2) return null;
  const raw = [];
  for (let i = 0; i < m[5]!.length; i += 2) {
    const n = DIGITS.indexOf(m[5]![i]!) * 64 + DIGITS.indexOf(m[5]![i + 1]!);
    if (n >= 72) return null;
    const choice = n % 4;
    const rest = Math.floor(n / 4);
    raw.push({
      choice: choice === 3 ? null : (choice as Gate),
      guess: (rest % 3) as Gate,
      coin: (Math.floor(rest / 3) % 3) as Gate,
      big: rest >= 9,
    });
  }
  const day = `${m[2]}-${m[3]}-${m[4]}`;
  return DAY.test(day) ? { name: m[1]!, day, rounds: replay(raw) } : null;
}
