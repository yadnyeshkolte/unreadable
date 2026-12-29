import { GAME, LEVELS } from '../engine/config.ts';
import { wallPoints } from '../engine/run.ts';
import { LEVEL_IDS, type Gate, type Level, type Outcome, type Round } from '../engine/types.ts';

/**
 * Packs a whole run into a short piece of text, so a QR code can carry it to a phone
 * with no server in between. Points are worked out again from the choices, never trusted.
 */
export interface Card {
  /** Which of the three games it was. */
  level: Level;
  name: string;
  /** Day the run was played, as YYYY-MM-DD. */
  day: string;
  rounds: Round[];
}

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** Links from the castle look the way they did before there were three games, so old ones still open. */
const MARKS: Record<Level, string> = { castle: '2', heist: '3h', storm: '3s' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const calendarDay = (day: string) => {
  if (!DAY.test(day)) return false;
  const date = new Date(`${day}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
};

/** Fill in outcome and points from the three gates of each wall. */
export function replay(raw: { choice: Gate | null; guess: Gate; coin: Gate; big: boolean; doubled?: boolean; prize?: number }[]): Round[] {
  let streak = 0;
  return raw.map((r) => {
    const prize = r.prize ?? 0;
    const doubled = r.doubled ?? false;
    const outcome: Outcome = r.choice === null ? 'froze' : r.choice === r.guess ? prize ? 'dodged' : 'caught' : 'escaped';
    const points = outcome === 'escaped' || outcome === 'dodged'
      ? wallPoints(r, r.choice!, streak, doubled, prize)
      : 0;
    streak = outcome === 'escaped' || outcome === 'dodged' ? streak + 1 : 0;
    return { ...r, doubled, prize, outcome, points };
  });
}

export function encodeCard(card: Card): string {
  // 19 dodge prizes fit in the two-character wall code with the gate and double-points facts.
  const body = card.rounds
    .map((r) => {
      const d = r.prize ? (r.prize - 150) / 50 : 0;
      if (!Number.isInteger(d) || d < 0 || d > 19) throw new Error('Dodge prize cannot be stored in a card');
      const n = (r.choice ?? 3) + 4 * r.guess + 12 * r.coin + 36 * (r.big ? 1 : 0) + 72 * (r.doubled ? 1 : 0) + 144 * d;
      return DIGITS[n >> 6]! + DIGITS[n & 63]!;
    })
    .join('');
  return `${MARKS[card.level]}${card.name}${card.day.replaceAll('-', '')}${body}`;
}

export function decodeCard(text: string): Card | null {
  const m = /^(?:2|3[hs])([A-Z]{3})(\d{4})(\d{2})(\d{2})([\w-]+)$/.exec(text);
  if (!m || m[5]!.length < 2 || m[5]!.length > GAME.rounds * 2 || m[5]!.length % 2 !== 0) return null;
  const level = LEVEL_IDS.find((l) => text.startsWith(MARKS[l]))!;
  const raw = [];
  let doubledStarted = false;
  for (let i = 0; i < m[5]!.length; i += 2) {
    const n = DIGITS.indexOf(m[5]![i]!) * 64 + DIGITS.indexOf(m[5]![i + 1]!);
    if (n < 0 || n >= 2880) return null;
    const choice = n % 4;
    let rest = Math.floor(n / 4);
    const guess = rest % 3;
    rest = Math.floor(rest / 3);
    const coin = rest % 3;
    rest = Math.floor(rest / 3);
    const big = rest % 2 === 1;
    rest = Math.floor(rest / 2);
    const doubled = rest % 2 === 1;
    const d = Math.floor(rest / 2);
    if (d > 19 || (d > 0 && choice === 3) || (d > 0 && choice !== guess) || (doubledStarted && !doubled)) return null;
    if (doubled) doubledStarted = true;
    raw.push({
      choice: choice === 3 ? null : (choice as Gate),
      guess: guess as Gate,
      coin: coin as Gate,
      big,
      doubled,
      prize: d ? 150 + d * 50 : 0,
    });
  }
  const day = `${m[2]}-${m[3]}-${m[4]}`;
  const rounds = replay(raw);
  // Where one catch is the end, nothing can come after it.
  if (LEVELS[level].oneCatch && rounds.slice(0, -1).some((r) => r.outcome === 'caught' || r.outcome === 'froze')) return null;
  return calendarDay(day) ? { level, name: m[1]!, day, rounds } : null;
}

/** Several runs of one player in one link, newest first. Anything damaged, or signed by somebody else, is left out. */
export function decodeCards(text: string): Card[] {
  const cards = text.split('.').map(decodeCard).filter((c) => c !== null);
  return cards.filter((c) => c.name === cards[0]!.name);
}

export const cardPoints = (card: Card) => card.rounds.reduce((sum, r) => sum + r.points, 0);
