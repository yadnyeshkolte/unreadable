import { describe, expect, it } from 'vitest';
import { LESSON } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import { GATES, type Gate, type Round } from '../src/engine/types.ts';
import { guessedText } from '../src/engine/words.ts';
import { Lesson, STEPS } from '../src/game/lesson.ts';
import { Play, type PlayEvents } from '../src/game/play.ts';
import type { Stage } from '../src/game/stage.ts';

const FRAME = 1 / 60;
const blank = () => new Proxy({ distance: 0, lane: 0, leap: 0, lift: 0, flip: 0, roll: 0, calm: false } as Record<string, unknown>, {
  get: (at, key: string) => (key in at ? at[key] : () => {}),
}) as unknown as Stage;

function start() {
  const seen = { wrong: 0, hands: 0, done: 0, outcomes: [] as string[] };
  const on: PlayEvents<Lesson> = { open() {}, hand() { seen.hands++; }, settle(_run, { round }) { seen.outcomes.push(round.outcome); }, impact() {}, done() { seen.done++; }, abandoned() {} };
  const run = new Lesson('storm', () => { seen.wrong++; }), play = new Play(run, blank(), on, run);
  const wait = (seconds: number) => { for (let t = 0; t < seconds; t += FRAME) play.update(FRAME); };
  const until = (stop: () => boolean) => { for (let i = 0; i < 900 && !stop(); i++) play.update(FRAME); expect(stop()).toBe(true); };
  return { seen, run, play, wait, until };
}

describe('the first-time lesson', () => {
  it('shows a guess first, then hides one that is right, and is tricked at the end', () => {
    expect(STEPS.filter((s) => s.takes.includes(s.guess))).toHaveLength(1);
    for (const s of STEPS) {
      // The hand comes only where the lesson says so, and then there is another gate to go to.
      expect(s.takes.includes(s.guess)).toBe(s.way !== undefined);
      if (s.way !== undefined) expect(s.way).not.toBe(s.guess);
    }
    // Where the giant is right the guess is a surprise. Where it is wrong the player sees what to stay away from.
    for (const s of STEPS) expect(s.shown).toBe(s.way === undefined);
    const last = STEPS.at(-1)!;
    expect(last.guess).toBe(last.coin);
    expect(last.takes).not.toContain(last.coin);
    // Every key is used at least once.
    expect(new Set(STEPS.flatMap((s) => [s.takes[0], s.way ?? s.takes[0]])).size).toBe(3);
  });

  it('can be finished by pressing what it asks for, in well under half a minute', () => {
    const { seen, run, play, until } = start();
    let frames = 0;
    for (let i = 0; i < STEPS.length; i++) {
      until(() => { frames++; return play.choosing; });
      play.choose(STEPS[i]!.takes[0]!);
      if (STEPS[i]!.way !== undefined) {
        until(() => { frames++; return play.way !== null && play.handTime > LESSON.handReply; });
        play.choose(STEPS[i]!.way!);
      }
    }
    until(() => { frames++; return seen.done === 1; });
    expect(seen.outcomes).toEqual(['escaped', 'dodged', 'escaped']);
    expect(seen.hands).toBe(1);
    expect(run.rounds.every((r) => r.points === 0)).toBe(true);
    expect(frames * FRAME).toBeLessThan(18);
  });

  it('shows the stage nothing but the coins', () => {
    for (const wall of start().run.walls) expect(Object.keys(wall).sort()).toEqual(['big', 'coin']);
  });

  it('waits for as long as it takes, and a wrong press only points again', () => {
    const { seen, run, play, wait, until } = start();
    until(() => play.choosing);
    wait(120);
    expect([play.choosing, run.rounds.length, play.secondsLeft]).toEqual([true, 0, 60]);
    for (const gate of GATES) if (!STEPS[0]!.takes.includes(gate)) play.choose(gate);
    expect([seen.wrong, play.choosing]).toEqual([2, true]);
    for (let i = 0; i < 2; i++) { until(() => play.choosing); play.choose(STEPS[i]!.takes[0]!); }
    // The hand waits too, and hammering the keys before it can be seen does nothing.
    until(() => play.way !== null);
    for (const gate of GATES) play.choose(gate);
    expect(run.rounds).toHaveLength(1);
    wait(60);
    const way = play.way!;
    for (const gate of GATES) if (gate !== way) play.choose(gate);
    expect([play.way, run.rounds.length]).toEqual([way, 1]);
    play.choose(way);
    expect(run.rounds).toHaveLength(2);
  });
});

describe('what the giant says it guessed', () => {
  const round = (guess: Gate, outcome: Round['outcome']): Round => ({ coin: 0, big: false, choice: 0, guess, outcome, points: 0, doubled: false, prize: 0 });
  it('names the gate of a finished wall, and never says "I guessed right" for the right gate', () => {
    expect(guessedText(undefined)).toBe('');
    expect(guessedText(round(1, 'escaped'))).toBe('I guessed middle. Wrong!');
    expect(guessedText(round(2, 'escaped'))).toBe('I guessed the right side. Wrong!');
    expect(guessedText(round(0, 'caught'))).toBe('I guessed your gate!');
    expect(guessedText(round(0, 'froze'))).toBe('');
  });
  it('knows nothing about the wall that is open', () => {
    const run = new Run(7);
    run.open();
    expect(run.rounds.at(-1)).toBeUndefined();
  });
});
