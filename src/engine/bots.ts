import { GAME, HAND, LEVELS, PICTURES, SIMULATION, chooseSeconds } from './config.ts';
import type { Rng } from './rng.ts';
import { escapeValue, Run, type Hint } from './run.ts';
import { GATES, type Gate, type Level, type Round, type Wall } from './types.ts';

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
  // One choice is not a habit yet, so believe the scout when it says it is watching the coin.
  if (v.past.length === 1 && v.hint.watching === 'coin') return other(v.wall.coin, v.rng);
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
  const worth = (g: Gate) => escapeValue(v.wall, g, v.streak) * (1 + v.rng());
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

export function playBot(bot: Bot, seed: number, rng: Rng, walls = 50, level: Level = 'castle'): Run {
  const run = new Run(seed, level);
  while (!run.done && run.index < walls) {
    const hint = run.open();
    run.pick(bot({ wall: run.wall, past: run.rounds, streak: run.streak, hint, rng }));
    run.settle(null);
  }
  return run;
}

export type TimedHands = typeof SIMULATION.slow | typeof SIMULATION.usual | typeof SIMULATION.quick | typeof SIMULATION.masher;

function normal(mean: number, spread: number, rng: Rng): number {
  if (!spread) return Math.max(0, mean);
  const u = Math.max(Number.EPSILON, rng());
  return Math.max(0, mean + spread * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()));
}

/** A 60-second run with measured choice/reaction times, wrong presses and picture timing. */
export function playTimed(bot: Bot, hands: TimedHands, seed: number, rng: Rng, level: Level = 'castle'): Run {
  const run = new Run(seed, level), { penaltySeconds } = LEVELS[level];
  let secondsLeft = GAME.seconds;
  const spend = (seconds: number) => {
    const before = secondsLeft;
    secondsLeft -= seconds;
    if (before > GAME.doubleSeconds && secondsLeft <= GAME.doubleSeconds) run.doubleUp();
  };

  while (!run.done && secondsLeft > 0) {
    const choiceLimit = chooseSeconds(run.index, level);
    const choiceTime = normal(hands.chooseMean, hands.chooseSpread, rng);
    if (choiceTime > choiceLimit) {
      if (secondsLeft <= choiceLimit) break;
      run.open();
      run.pick(null);
      run.settle(null);
      spend(choiceLimit + penaltySeconds + PICTURES.grab);
      continue;
    }
    if (choiceTime >= secondsLeft) break;
    spend(choiceTime);
    const hint = run.open();
    const view: View = { wall: run.wall, past: run.rounds, streak: run.streak, hint, rng };
    const choice = bot(view);
    const picked = run.pick(choice);

    if (picked.hand) {
      let reaction: number;
      let reactionMs: number;
      if ('pressEvery' in hands) {
        reaction = rng() * hands.pressEvery;
        reactionMs = HAND.tooSoonSeconds * 1000 - 1;
        while (reaction * 1000 < picked.ms!) {
          const pressed = any(rng);
          if (pressed === choice) {
            reaction += hands.pressEvery;
            continue;
          }
          if (pressed === picked.open) reactionMs = reaction * 1000;
          else reactionMs = HAND.tooSoonSeconds * 1000 - 1;
          break;
        }
        if (reaction * 1000 >= picked.ms!) reaction = picked.ms! / 1000;
      } else {
        reaction = normal(hands.reactMean, hands.reactSpread, rng);
        reactionMs = reaction * 1000;
        if (rng() < hands.wrongPress) reactionMs = HAND.tooSoonSeconds * 1000 - 1;
        reaction = Math.min(reaction, picked.ms! / 1000);
      }
      spend(reaction);
      const reveal = run.settle(reactionMs);
      if (reveal.round.outcome === 'dodged') spend(PICTURES.dodge + PICTURES.pause);
      else spend(penaltySeconds + PICTURES.grab);
    } else {
      run.settle(null);
      spend(PICTURES.dash + PICTURES.pause);
    }
  }
  return run;
}
