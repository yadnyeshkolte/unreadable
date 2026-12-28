import { describe, expect, it } from 'vitest';
import { chooseSeconds, GAME, PICTURES, SHOW } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import type { Gate } from '../src/engine/types.ts';
import { Play, type PlayEvents } from '../src/game/play.ts';
import type { Stage } from '../src/game/stage.ts';

const FRAME = 1 / 60;
/** A stage that draws nothing: numbers can be set and every method does nothing. */
const blank = () => new Proxy({ distance: 0, lane: 0, leap: 0, lift: 0, flip: 0, roll: 0, calm: false } as Record<string, unknown>, {
  get: (at, key: string) => (key in at ? at[key] : () => {}),
}) as unknown as Stage;
const quiet: PlayEvents = { open() {}, hand() {}, settle() {}, impact() {}, done() {}, abandoned() {} };

/** A habit the scout soon learns, so its hand comes out often. */
const habit = (wall: number) => ((wall * 7 + (wall >> 2)) % 3) as Gate;

/** Plays walls by habit until `stop` says so. */
function until(play: Play, stop: () => boolean): boolean {
  for (let i = 0; i < 4000; i++) {
    if (stop()) return true;
    if (play.choosing) play.choose(habit(play.run.index));
    play.update(FRAME);
  }
  return false;
}

describe('presses', () => {
  it('remembers a press made just before a wall opens, and brings the hand out at once', () => {
    let hands = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let torn = false;
      const play = new Play(new Run(seed), blank(), { ...quiet, impact: (run, { round }) => { torn = run.index >= 6 && round.outcome === 'escaped'; } });
      // Tear through a gate, then press again straight away, before the next wall is open.
      if (!until(play, () => torn)) continue;
      expect(play.choosing).toBe(false);
      const wall = play.run.index;
      play.choose(habit(wall));
      let frames = 0;
      while (play.run.index === wall && play.way === null && frames++ < 60) {
        play.update(FRAME);
        expect(play.choosing).toBe(false);
      }
      if (play.way === null) continue;
      hands++;
      // It has only just come out, and a normal reaction still gets away.
      expect(play.handTime).toBeLessThanOrEqual(2 * FRAME);
      for (let t = 0; t < 0.3; t += FRAME) play.update(FRAME);
      expect(play.handTime).toBeGreaterThan(0.28);
      play.choose(play.way as Gate);
      expect(play.run.rounds.at(-1)!.outcome).toBe('dodged');
    }
    expect(hands).toBeGreaterThan(3);
  });

  it('times a dodge from the key, not from the picture', () => {
    let detail = '';
    const play = new Play(new Run(3), blank(), { ...quiet, settle: (_run, _reveal, text) => { detail = text; } });
    expect(until(play, () => play.way !== null)).toBe(true);
    for (let i = 0; i < 24; i++) play.update(FRAME);
    const seen = play.handTime;
    play.choose(play.way as Gate, 0.01);
    expect(detail).toBe(`${Math.round((seen + 0.01) * 1000)} ms`);
  });

  it('ignores the chosen gate while the hand is out, and the shut gate costs three seconds', () => {
    const play = new Play(new Run(5), blank(), quiet);
    expect(until(play, () => play.way !== null)).toBe(true);
    for (let i = 0; i < 20; i++) play.update(FRAME);
    const { way, shut, secondsLeft } = play, walls = play.run.rounds.length;
    play.choose((3 - way! - shut!) as Gate);
    expect(play.way).toBe(way);
    expect(play.run.rounds.length).toBe(walls);
    play.choose(shut!);
    expect(play.run.rounds.at(-1)!.outcome).toBe('caught');
    expect(secondsLeft - play.secondsLeft).toBeCloseTo(3, 5);
  });
});

describe('what the giant guessed', () => {
  it('is told only after the choice, and then it is the gate of that wall', () => {
    const play = new Play(new Run(11), blank(), quiet);
    let told = 0;
    for (let i = 0; i < 4000 && !play.run.done && play.secondsLeft > 0; i++) {
      if (play.choosing) {
        expect(play.guessed).toBeNull();
        play.choose(habit(play.run.index));
        const { wall, gate, right } = play.guessed!;
        told++;
        // A hand means it was right. Otherwise the wall is settled already.
        if (play.way !== null) expect([gate, right]).toEqual([habit(wall), true]);
        else expect([gate, right]).toEqual([play.run.rounds[wall]!.guess, false]);
      }
      play.update(FRAME);
    }
    expect(told).toBeGreaterThan(10);
  });

  it('is shown slowly the first few times, and that takes nothing off the clock', () => {
    const play = new Play(new Run(11), blank(), quiet), jumps: { real: number; clock: number }[] = [];
    while (jumps.length < SHOW.guesses + 2) {
      if (play.choosing) play.choose(habit(play.run.index));
      if (play.guessed?.right === false) {
        const from = play.secondsLeft;
        let frames = 0;
        while (play.guessed) { play.update(FRAME); frames++; }
        jumps.push({ real: frames * FRAME, clock: from - play.secondsLeft });
      } else play.update(FRAME);
    }
    for (const [i, { real, clock }] of jumps.entries()) {
      expect(Math.abs(real - (i < SHOW.guesses ? SHOW.seconds : PICTURES.dash))).toBeLessThan(2.5 * FRAME);
      expect(Math.abs(clock - PICTURES.dash)).toBeLessThan(1.5 * FRAME);
    }
  });
});

describe('a second press during a slow jump', () => {
  it('does not choose at a wall that nobody can see yet', () => {
    let tried = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const play = new Play(new Run(seed), blank(), quiet);
      while (!play.choosing) play.update(FRAME);
      play.choose(1);
      if (play.guessed?.right !== false) continue;
      tried++;
      while (play.guessed) { play.choose(0); play.update(FRAME); }
      while (!play.choosing) play.update(FRAME);
      expect(play.run.rounds).toHaveLength(1);
    }
    expect(tried).toBeGreaterThan(3);
  });
});

describe('two clocks in one frame', () => {
  /** Reaches into the clocks, which only ever happens in a test. */
  const wind = (play: Play, at: { t?: number; seconds?: number }) => Object.assign(play as unknown as { t: number; seconds: number }, at);
  const opened = (level: 'castle' | 'storm', stage = blank(), on = quiet) => {
    const play = new Play(new Run(4, level), stage, on);
    while (!play.choosing) play.update(FRAME);
    return play;
  };

  it('does not take a press that came after the time to choose', () => {
    const play = opened('storm');
    wind(play, { t: chooseSeconds(0, 'storm') - 0.005 });
    play.choose(0, 0.01);
    expect(play.run.rounds).toHaveLength(0);
    play.update(FRAME);
    expect(play.run.rounds.at(-1)!.outcome).toBe('froze');
    expect(play.run.lost).toBe(true);
  });

  it('still takes a press that came just in time', () => {
    const play = opened('storm');
    wind(play, { t: chooseSeconds(0, 'storm') - 0.012 });
    play.choose(0, 0.01);
    expect(play.choosing).toBe(false);
  });

  it('lets the clock that ran out first decide', () => {
    const missed = opened('storm');
    wind(missed, { t: chooseSeconds(0, 'storm') - 0.008, seconds: 0.014 });
    missed.update(FRAME);
    expect(missed.run.rounds.at(-1)?.outcome).toBe('froze');

    let done = 0;
    const ended = opened('storm', blank(), { ...quiet, done: () => { done++; } });
    wind(ended, { t: chooseSeconds(0, 'storm') - 0.014, seconds: 0.008 });
    ended.update(FRAME);
    expect(ended.run.rounds).toHaveLength(0);
    expect(done).toBe(1);
  });

  it('pays double from the moment of the press', () => {
    const play = opened('castle');
    wind(play, { seconds: GAME.doubleSeconds + 0.005 });
    play.choose(0, 0.01);
    while (!play.run.rounds.length) play.update(FRAME);
    expect(play.run.rounds[0]!.doubled).toBe(true);
  });
});
