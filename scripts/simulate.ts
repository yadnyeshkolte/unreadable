/** Plays thousands of runs with bots and prints how well the scout reads each one. */
import { BOTS, playBot } from '../src/engine/bots.ts';
import { clearHabits } from '../src/engine/habits.ts';
import { makeRng } from '../src/engine/rng.ts';

const RUNS = Number(process.argv[2] ?? 2000);
console.log(`${RUNS} runs per bot, 45 walls per run. Blind guessing catches 33.3%.\n`);
console.log('| Bot | Caught | Average points | Runs with a clear habit |\n|---|---|---|---|');
for (const [name, bot] of Object.entries(BOTS)) {
  let caught = 0, points = 0, flagged = 0;
  for (let i = 0; i < RUNS; i++) {
    const run = playBot(bot, i * 7919 + 1, makeRng(i * 104729 + 13));
    caught += run.rounds.filter((r) => r.outcome === 'caught').length;
    points += run.points;
    if (clearHabits(run.rounds).length) flagged++;
  }
  console.log(`| ${name} | ${((100 * caught) / RUNS / 45).toFixed(1)}% | ${Math.round(points / RUNS).toLocaleString('en')} | ${((100 * flagged) / RUNS).toFixed(1)}% |`);
}
