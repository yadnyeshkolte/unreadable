import { describe, expect, it, vi } from 'vitest';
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

function start(stage = blank()) {
  const seen = { wrong: 0, hands: 0, opened: 0, impacts: 0, done: 0, outcomes: [] as string[] };
  const on: PlayEvents<Lesson> = {
    open() { seen.opened++; },
    hand() { seen.hands++; },
    settle(_run, { round }) { seen.outcomes.push(round.outcome); },
    impact() { seen.impacts++; },
    done() { seen.done++; },
    abandoned() {},
  };
  const run = new Lesson('storm', () => { seen.wrong++; }), play = new Play(run, stage, on, run);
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

  it('answers each wall as it said it would, and never gives points', () => {
    const lesson = new Lesson('storm', () => {});
    // The giant shows its guess and is wrong; hides it, is right, and the hand comes; waits at the big coin and is tricked.
    const walls = [
      { choice: 0, guess: 2, odds: [1 / 3, 1 / 3, 1 / 3], hand: false, ms: null, outcome: 'escaped', big: false },
      { choice: 2, guess: 2, odds: [0.2, 0.2, 0.6], hand: true, ms: 1600, outcome: 'dodged', big: false },
      { choice: 2, guess: 0, odds: [0.75, 0.125, 0.125], hand: false, ms: null, outcome: 'escaped', big: true },
    ] as const;
    walls.forEach(({ choice, guess, odds, hand, ms, outcome, big }, i) => {
      expect(lesson.takes(choice)).toBe(true);
      expect(lesson.open()).toEqual({ sureness: lesson.step.sureness, watching: 'coin' });
      const pick = lesson.pick(choice);
      expect(pick).toMatchObject({ hand, ms, prize: 0, read: { guess } });
      odds.forEach((share, gate) => expect(pick.read.odds[gate]).toBeCloseTo(share, 8));
      expect(lesson.settle()).toMatchObject({ round: { choice, guess, outcome, big, points: 0, prize: 0, doubled: false }, streak: i + 1 });
    });
  });

  it('keeps its game, its walls and its last step through the end', () => {
    const lesson = new Lesson('storm', () => {});
    expect(lesson.level).toBe('storm');
    expect(lesson.lost).toBe(false);
    expect(lesson.walls).toEqual([
      { coin: 0, big: false }, { coin: 2, big: false }, { coin: 0, big: true },
      { coin: 0, big: false }, { coin: 1, big: false },
    ]);

    for (const gate of [0, 2, 2] as const) {
      lesson.pick(gate);
      lesson.settle();
    }
    expect([lesson.done, lesson.index, lesson.lost]).toEqual([true, 3, false]);
    expect(lesson.step).toBe(STEPS.at(-1));
  });

  it('can be finished by pressing what it asks for, in well under half a minute', () => {
    const stage = blank();
    const { seen, run, play, until } = start(stage);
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
    const distance = stage.distance;
    play.update(1);
    expect(stage.distance).toBeCloseTo(distance + 16);
  });

  it('shows the stage nothing but the coins', () => {
    for (const wall of start().run.walls) expect(Object.keys(wall).sort()).toEqual(['big', 'coin']);
  });

  it('waits for as long as it takes, and a wrong press only points again', () => {
    const stage = blank();
    stage.reach = vi.fn();
    const { seen, run, play, wait, until } = start(stage);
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
    expect(stage.reach).toHaveBeenLastCalledWith(1, LESSON.handStops, false);
    expect(play.secondsLeft).toBe(60);
    const way = play.way!;
    for (const gate of GATES) if (gate !== way) play.choose(gate);
    expect([play.way, run.rounds.length]).toEqual([way, 1]);
    play.choose(way);
    expect(run.rounds).toHaveLength(2);
    expect(seen.outcomes).toEqual(['escaped', 'dodged']);
  });

  it('waits for each question and slows down both jumps past the giant', () => {
    const stage = blank();
    const { play, run, until, seen } = start(stage);
    for (const [wall, step] of STEPS.entries()) {
      until(() => seen.opened === wall + 1);
      play.update(LESSON.reply - FRAME);
      expect(play.choosing).toBe(false);
      play.choose(step.takes[0]);
      expect(run.rounds).toHaveLength(wall);
      expect(play.way).toBeNull();

      play.update(FRAME);
      expect(play.choosing).toBe(true);
      play.choose(step.takes[0]);
      if (step.way !== undefined) {
        play.update(LESSON.handReply);
        play.choose(step.way);
      } else {
        play.update(LESSON.dash - FRAME);
        expect(stage.slow).toBe(true);
        expect(seen.impacts).toBe(wall);
        play.update(FRAME);
        expect(stage.slow).toBe(false);
        expect(seen.impacts).toBe(wall + 1);
      }
    }
    until(() => seen.done === 1);
    expect(run.rounds.map(({ coin, big }) => [coin, big])).toEqual([[0, false], [2, false], [0, true]]);
    expect(play.secondsLeft).toBe(60);
  });

  it('ignores an early dodge and points out the green gate again after a wrong press', () => {
    const { play, seen, until } = start();
    until(() => play.choosing);
    play.choose(0);
    until(() => play.choosing);
    play.choose(2);
    play.update(LESSON.handReply - FRAME);
    play.choose(1);
    play.choose(0);
    expect(seen.wrong).toBe(0);
    expect(play.way).toBe(1);

    play.update(FRAME);
    play.choose(0);
    expect(seen.wrong).toBe(1);
    expect(seen.outcomes).toEqual(['escaped']);
    play.choose(1);
    expect(seen.outcomes).toEqual(['escaped', 'dodged']);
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
