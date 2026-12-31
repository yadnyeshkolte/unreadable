import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import { playTimed, selfAware } from '../src/engine/bots.ts';
import { GAME, SIMULATION } from '../src/engine/config.ts';
import { makeRng } from '../src/engine/rng.ts';
import { Run } from '../src/engine/run.ts';
import { GATES, LEVEL_IDS, type Gate, type Level } from '../src/engine/types.ts';
import { Play } from '../src/game/play.ts';
import type { Stage } from '../src/game/stage.ts';
import { proofOf, replayProof } from '../src/online/proof.ts';

function visit(level: Level, seed: number) {
  const rng = makeRng(seed ^ 0xa5a5a5a5);
  const run = new Run(seed, level);
  const where = `${level}, seed ${seed}`;
  let end: 'done' | 'abandoned' | undefined;
  const guesses: Gate[] = [];
  const stage: Partial<Stage> = {
    lane: 0, leap: 0, calm: false,
    reset() {}, light() {}, burn() {}, think() {}, revealScout() {}, strike() {}, reach() {},
    dodge() {}, wear() {}, slip() {}, release() {}, burst() {}, seize() {}, toss() {}, keep() {}, finish() { return null; },
  };
  const play = new Play(run, stage as Stage, {
    open(_run, hint) {
      assert.equal(play.guessed, null, where);
      assert.ok(!('guess' in hint), where);
    },
    hand(_run, way) { assert.equal(play.way, way, where); },
    settle() {}, impact() {},
    done() { end = 'done'; },
    abandoned() { end = 'abandoned'; },
  });

  let seconds: number = GAME.seconds, points = 0, walls = 0;
  function check() {
    assert.ok(play.secondsLeft >= 0 && play.secondsLeft <= seconds, `${where}, clock`);
    assert.ok(run.rounds.length >= walls && run.rounds.length <= GAME.rounds, `${where}, walls`);
    assert.ok(run.points >= points, `${where}, score fell`);
    assert.equal(run.points, run.rounds.reduce((sum, round) => sum + round.points, 0), where);
    seconds = play.secondsLeft;
    points = run.points;
    walls = run.rounds.length;

    const shown = play.guessed;
    if (play.choosing) assert.equal(shown, null, where);
    if (shown) {
      const previous = guesses[shown.wall];
      if (previous !== undefined) assert.equal(shown.gate, previous, where);
      guesses[shown.wall] = shown.gate;
    }
    if (play.way !== null) {
      assert.equal(shown?.right, true, where);
      assert.notEqual(play.way, shown?.gate, where);
    }
  }

  let frame = 0;
  play.choose(0);
  check();
  for (; frame < 3000 && !end; frame++) {
    const dt = [0, 0.001, 2][frame % 37] ?? rng() * 2;
    const silent = seed % 10 === 0 && frame < 10;
    const presses = silent ? 0 : frame % 11 === 4 ? 3 : rng() < 0.36 ? 1 + Math.floor(rng() * 3) : 0;
    for (let i = 0; i < presses; i++) {
      play.choose(GATES[Math.floor(rng() * GATES.length)]!, rng() < 0.3 ? rng() * 0.4 : 0);
      check();
    }
    play.update(dt);
    check();
  }

  assert.ok(end, `${where} never ended`);
  assert.deepEqual(guesses, run.rounds.map((r) => r.guess), where);
  return { rounds: run.rounds, points, seconds, frame, end };
}

describe('quick presses and long gaps between frames', () => {
  it('keeps score, hides the guess until the choice and ends The Storm on the first grab', () => {
    for (const level of LEVEL_IDS) {
      for (let seed = 1; seed <= 100; seed++) {
        const { rounds, end, seconds } = visit(level, seed);
        const where = `${level}, seed ${seed}`;
        assert.ok(rounds.length > 0, where);
        if (level === 'storm') {
          const grab = rounds.findIndex((r) => r.outcome === 'caught' || r.outcome === 'froze');
          assert.equal(grab, rounds.length - 1, where);
          assert.equal(end, rounds[0]!.choice === null ? 'abandoned' : 'done', where);
        } else if (end === 'abandoned') {
          expect(rounds.slice(-GAME.abandonAfter).map((r) => r.outcome), where).toEqual(Array(GAME.abandonAfter).fill('froze'));
        } else {
          assert.equal(seconds, 0, where);
        }
      }
    }
  });

  it('gives the same score and the same result at every wall for the same presses', () => {
    for (const level of LEVEL_IDS) {
      const first = visit(level, 1);
      expect(first.rounds.some((r) => r.choice !== null), level).toBe(true);
      expect(visit(level, 1), level).toEqual(first);
    }
  });

  it('gives the player the same score on the world board, including dodges and double points', () => {
    for (const level of LEVEL_IDS) {
      const seed = 1;
      const run = playTimed(selfAware(0), SIMULATION.quick, seed, makeRng(seed + 1), level);
      expect(run.points, level).toBeGreaterThan(0);
      expect(run.rounds.some((r) => r.outcome === 'dodged'), level).toBe(true);
      expect(run.rounds.some((r) => r.doubled && r.points > 0), level).toBe(true);
      const replay = replayProof(JSON.parse(JSON.stringify(proofOf(run, seed))));
      expect(replay?.level, level).toBe(level);
      expect(replay?.points, level).toBe(run.points);
    }
  });
});
