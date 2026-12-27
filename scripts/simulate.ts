/** Plays thousands of simulated runs with bots and prints their results. */
import { BOTS, playBot, playTimed } from '../src/engine/bots.ts';
import { GAME, SIMULATION } from '../src/engine/config.ts';
import { clearHabits } from '../src/engine/habits.ts';
import { makeRng } from '../src/engine/rng.ts';
import { LEVEL_IDS } from '../src/engine/types.ts';
import { THEMES } from '../src/shared/themes.ts';

const RUNS = Number(process.argv[2] ?? 2000);
const WALLS = 50;
console.log(`Simulated — ${RUNS} runs per bot, ${WALLS} walls per run. Blind guessing is read 33.3% of the time.\n`);
console.log('| Bot | Read | Average points | Runs with a clear habit |\n|---|---:|---:|---:|');
for (const [name, bot] of Object.entries(BOTS)) {
  let read = 0, choices = 0, points = 0, flagged = 0;
  for (let i = 0; i < RUNS; i++) {
    const run = playBot(bot, i * 7919 + 1, makeRng(i * 104729 + 13), WALLS);
    for (const round of run.rounds) if (round.choice !== null) {
      choices++;
      if (round.choice === round.guess) read++;
    }
    points += run.points;
    if (clearHabits(run.rounds).length) flagged++;
  }
  console.log(`| ${name} | ${((100 * read) / choices).toFixed(1)}% | ${Math.round(points / RUNS).toLocaleString('en')} | ${((100 * flagged) / RUNS).toFixed(1)}% |`);
}

const timed = [
  { name: 'Masher', bot: BOTS['Random (no habits at all)']!, hands: SIMULATION.masher },
  { name: 'Slow hands, coin chaser', bot: BOTS['Chases the coin 7 in 10']!, hands: SIMULATION.slow },
  { name: 'Usual hands', bot: BOTS['Random (no habits at all)']!, hands: SIMULATION.usual },
  { name: 'Quick hands', bot: BOTS['Random (no habits at all)']!, hands: SIMULATION.quick },
];
console.log(`\nSimulated — full ${GAME.seconds}-second runs, with choice, reaction and picture timing.`);
for (const level of LEVEL_IDS) {
  console.log(`\n${THEMES[level].name} (${THEMES[level].difficulty.toLowerCase()}): ${THEMES[level].stakes.toLowerCase()}`);
  console.log('| Player | Choose time | React time | Wrong press | Read | Dodged / run | Grabbed / run | Walls passed, middle run | Average points |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const player of timed) {
    let read = 0, choices = 0, dodged = 0, caught = 0, points = 0;
    const passed: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const run = playTimed(player.bot, player.hands, i * 7919 + 1, makeRng(i * 104729 + 13), level);
      for (const round of run.rounds) if (round.choice !== null) {
        choices++;
        if (round.choice === round.guess) read++;
      }
      passed.push(run.rounds.filter((round) => round.outcome === 'escaped' || round.outcome === 'dodged').length);
      dodged += run.rounds.filter((round) => round.outcome === 'dodged').length;
      caught += run.rounds.filter((round) => round.outcome === 'caught').length;
      points += run.points;
    }
    const choose = `${player.hands.chooseMean.toFixed(2)} ± ${player.hands.chooseSpread.toFixed(2)} s`;
    const react = 'pressEvery' in player.hands
      ? `random key every ${player.hands.pressEvery.toFixed(2)} s`
      : `${player.hands.reactMean.toFixed(2)} ± ${player.hands.reactSpread.toFixed(2)} s`;
    console.log(`| ${player.name} | ${choose} | ${react} | ${(100 * player.hands.wrongPress).toFixed(0)}% | ${((100 * read) / choices).toFixed(1)}% | ${(dodged / RUNS).toFixed(1)} | ${(caught / RUNS).toFixed(1)} | ${passed.sort((a, b) => a - b)[RUNS >> 1]} | ${Math.round(points / RUNS).toLocaleString('en')} |`);
  }
}
