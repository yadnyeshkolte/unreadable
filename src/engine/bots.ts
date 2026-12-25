import type { Rng } from './rng.ts';
import { escapeValue, Run, type Hint } from './run.ts';
import { GATES, type Gate, type Round, type Wall } from './types.ts';

/** Everything a bot is allowed to use. It is what a player sees on screen, never the locked guess. */
export interface View {
  wall: Wall;
  past: readonly Round[];
  streak: number;
  hint: Hint;
  rng: Rng;
}
export type Bot = (v: View) => Gate;

const any = (rng: Rng) => Math.floor(rng() * 3) as Gate;
const other = (g: Gate, rng: Rng) => ((g + 1 + Math.floor(rng() * 2)) % 3) as Gate;
const lastOf = (v: View) => v.past.at(-1);

/** Mostly follows a rule, sometimes does anything. Real people are not perfectly regular. */
const mostly = (chance: number, rule: Bot): Bot => (v) => (v.rng() < chance ? rule(v) : any(v.rng));

/**
 * A player who knows their own habits. They read what the scout is watching ("the coin"),
 * remember what they themselves usually do there over their last ten or so choices, assume the
 * scout expects the same again, and take the best prize at one of the other gates.
 * `slips` is how often they lose track and just pick something.
 */
export const selfAware = (slips: number): Bot => (v) => {
  const last = lastOf(v);
  if (!last || last.choice === null || v.rng() < slips) return any(v.rng);
  const tally = [0, 0, 0];
  const recent = v.past.slice(-10);
  recent.forEach((r, i) => {
    const prev = recent[i - 1];
    if (r.choice === null) return;
    switch (v.hint.watching) {
      case 'favourite': tally[r.choice]!++; break;
      case 'coin': tally[(v.wall.coin + r.choice - r.coin + 3) % 3]!++; break;
      case 'after': if (prev?.outcome === last.outcome) tally[r.choice]!++; break;
      case 'order': if (prev?.choice != null) tally[(last.choice! + r.choice - prev.choice + 3) % 3]!++; break;
    }
  });
  const expected = tally.indexOf(Math.max(...tally));
  const rest = GATES.filter((g) => g !== expected);
  const worth = (g: Gate) => escapeValue(v.wall, g, v.streak, v.past.length) * (1 + v.rng());
  return worth(rest[0]!) > worth(rest[1]!) ? rest[0]! : rest[1]!;
};

export const BOTS: Record<string, Bot> = {
  'Random (no habits at all)': (v) => any(v.rng),
  'Knows own habits, never slips': selfAware(0),
  'Knows own habits, slips 1 in 4': selfAware(0.25),
  'Knows own habits, slips 1 in 2': selfAware(0.5),
  'Chases the coin 7 in 10': mostly(0.55, (v) => v.wall.coin),
  'Never repeats a gate': (v) => { const l = lastOf(v)?.choice; return l == null ? any(v.rng) : other(l, v.rng); },
  'Goes left after a catch': (v) => (lastOf(v)?.outcome === 'caught' ? 0 : any(v.rng)),
  'Stays after an escape, moves after a catch': mostly(0.7, (v) => {
    const r = lastOf(v);
    return r?.choice == null ? any(v.rng) : r.outcome === 'escaped' ? r.choice : other(r.choice, v.rng);
  }),
  'Rotates left, middle, right': mostly(0.7, (v) => (((lastOf(v)?.choice ?? 2) + 1) % 3) as Gate),
};

export function playBot(bot: Bot, seed: number, rng: Rng): Run {
  const run = new Run(seed);
  while (!run.done) {
    const hint = run.open();
    run.commit(bot({ wall: run.wall, past: run.rounds, streak: run.streak, hint, rng }));
  }
  return run;
}
