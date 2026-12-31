import { describe, expect, it, vi } from 'vitest';
import { chooseSeconds, GAME, PICTURES } from '../src/engine/config.ts';
import { Run } from '../src/engine/run.ts';
import type { Gate, Outcome } from '../src/engine/types.ts';
import { Play, type PlayEvents } from '../src/game/play.ts';
import type { Stage } from '../src/game/stage.ts';

const FRAME = 1 / 60;
/** A stage that draws nothing: numbers can be set and every method does nothing. */
const blank = () => new Proxy({ distance: 0, lane: 0, leap: 0, lift: 0, flip: 0, roll: 0, calm: false, slow: false, frozen: false } as Record<string, unknown>, {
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

  it('never slows a run down: every jump past a wrong guess takes the same short time, from the first one on', () => {
    const play = new Play(new Run(11), blank(), quiet);
    let jumps = 0;
    while (jumps < 6) {
      if (play.choosing) play.choose(habit(play.run.index));
      if (play.guessed?.right === false) {
        let frames = 0;
        while (play.guessed) { play.update(FRAME); frames++; }
        expect(Math.abs(frames * FRAME - PICTURES.dash)).toBeLessThan(2.5 * FRAME);
        jumps++;
      } else play.update(FRAME);
    }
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

/** With seed 2 the giant guards the coin on the right and leaves the left gate open. */
function start(run = new Run(2), on = quiet, calm = true) {
  const stage = blank();
  stage.calm = calm;
  const play = new Play(run, stage, on);
  play.update(1.1);
  return { play, stage };
}

describe('the next wall', () => {
  it('starts both clocks after the run-up and reports the last result when a wall opens', () => {
    const last: (Outcome | null)[] = [];
    const stage = blank();
    stage.calm = true;
    const play = new Play(new Run(2), stage, { ...quiet, open: (_run, _hint, outcome) => { last.push(outcome); } });
    play.update(0.55);
    expect(last).toEqual([]);
    expect([play.secondsLeft, play.timeLeft]).toEqual([60, 1]);
    play.update(0.55);
    expect(last).toEqual([null]);
    play.update(0.7);
    expect(play.secondsLeft).toBeCloseTo(59.3, 8);
    expect(play.timeLeft).toBeCloseTo(0.75, 8);
    play.choose(0);
    expect(play.timeLeft).toBe(0);
    play.update(PICTURES.dash);
    play.update(PICTURES.pause);
    expect(last).toEqual([null, 'escaped']);
  });

  it('saves a late press for just one wall and ignores an earlier one', () => {
    const events: string[] = [];
    const { play } = start(new Run(2), {
      ...quiet,
      open(run) { events.push(`open ${run.index}`); },
      settle(run) { events.push(`settle ${run.index}`); },
    });
    play.choose(0);
    play.update(0.12);
    play.choose(2);
    play.update(0.08);
    expect(events).toEqual(['open 0', 'settle 1']);
    play.update(PICTURES.pause);
    expect(events).toEqual(['open 0', 'settle 1', 'open 1', 'settle 2']);
    play.update(PICTURES.dash);
    play.update(PICTURES.pause);
    expect(play.choosing).toBe(true);
    expect(play.run.rounds.map((r) => r.choice)).toEqual([0, 2]);

    const early = start().play;
    early.choose(0);
    early.update(0.1);
    early.choose(2);
    early.update(0.1);
    early.update(PICTURES.pause);
    expect(early.choosing).toBe(true);
    expect(early.run.rounds).toHaveLength(1);
  });

  it('times the jump from the press between frames', () => {
    const impact = vi.fn();
    const { play } = start(new Run(2), { ...quiet, impact });
    play.choose(0, 0.025);
    play.update(0.224);
    expect(impact).not.toHaveBeenCalled();
    play.update(0.001);
    expect(impact).toHaveBeenCalledTimes(1);
  });
});

describe('the last seconds', () => {
  /** Play one wall a second. By the end the giant expects the left gate. */
  function remaining(seconds: number, on = quiet) {
    const { play } = start(new Run(2), on);
    // Wait out the fraction of a second at the first wall, where there is time to spare.
    const elapsed = GAME.seconds - seconds;
    play.update(elapsed % 1);
    for (let i = 0; i < Math.floor(elapsed); i++) {
      play.update(0.25);
      play.choose(0);
      play.update(0.25);
      if (play.way !== null) {
        play.choose(play.way);
        play.update(0.25);
        play.update(0.25);
      } else play.update(0.5);
    }
    expect(play.secondsLeft).toBe(seconds);
    expect(play.choosing).toBe(true);
    return play;
  }

  it('ends just once without a miss when both clocks run out together', () => {
    const done = vi.fn();
    const play = remaining(1, { ...quiet, done });
    const walls = play.run.index;
    play.update(0.875);
    expect(play.timeLeft).toBe(0.125);
    play.choose(1, 0.125);
    expect(play.choosing).toBe(true);
    play.update(0.125);
    play.update(FRAME);
    expect(play.run.rounds).toHaveLength(walls);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('counts a jump already under way when time runs out and opens no more walls', () => {
    const events: string[] = [];
    const play = remaining(1, {
      ...quiet,
      open() { events.push('open'); },
      impact(_run, { round }) { events.push(round.outcome); },
      done() { events.push('done'); },
    });
    events.length = 0;
    play.update(0.9);
    play.choose(1);
    play.update(0.15);
    expect(play.secondsLeft).toBe(0);
    expect(events).toEqual([]);
    play.update(0.05);
    expect(events).toEqual(['escaped']);
    play.update(PICTURES.pause);
    expect(events).toEqual(['escaped', 'done']);
  });

  it('starts double points at ten seconds, even for a dodge between frames', () => {
    const early = remaining(10.25);
    early.choose(1, 0.125);
    expect(early.run.rounds.at(-1)).toMatchObject({ outcome: 'escaped', doubled: false, points: 500 });

    const escape = remaining(10.125);
    escape.choose(1, 0.125);
    expect(escape.run.rounds.at(-1)).toMatchObject({ outcome: 'escaped', doubled: true, points: 1000 });

    const dodge = remaining(10.3125);
    dodge.choose(0);
    dodge.update(0.25);
    dodge.choose(dodge.way!, 0.0625);
    expect(dodge.run.rounds.at(-1)).toMatchObject({ outcome: 'dodged', doubled: true });
  });

  it('turns on double points as soon as a penalty or the clock reaches ten seconds', () => {
    const penalty = remaining(13);
    const afterGrab = vi.spyOn(penalty.run, 'doubleUp');
    penalty.choose(0);
    penalty.choose(penalty.shut!);
    expect(penalty.secondsLeft).toBe(10);
    expect(afterGrab).toHaveBeenCalled();

    const clock = remaining(10.25);
    const beforePress = vi.spyOn(clock.run, 'doubleUp');
    clock.update(0.25);
    expect(beforePress).toHaveBeenCalled();
  });
});

describe('the hand and the coins', () => {
  it('gives the first Castle hand 1.25 seconds from the press', () => {
    const times: number[] = [];
    const { play, stage } = start(new Run(2), { ...quiet, hand(_run, _way, seconds) { times.push(seconds); } });
    play.choose(2, 0.025);
    expect(times).toEqual([1.25]);
    expect(stage.slow).toBe(true);
    play.update(0.15);
    expect(play.handTime).toBeCloseTo(0.125, 8);
    play.update(1.125 - FRAME);
    expect(play.run.rounds).toHaveLength(0);
    play.update(FRAME);
    expect(play.run.rounds[0]?.outcome).toBe('caught');
    expect(stage.slow).toBe(false);
  });

  it('lets go before the runner breaks through the green gate without the coin', () => {
    const events: string[] = [];
    const { play, stage } = start(new Run(2), { ...quiet, impact(_run, { round }) { events.push(round.outcome); } });
    stage.release = () => { events.push('release'); };
    stage.burst = (_wall, gate, coin) => { events.push(`gate ${gate}, coin ${coin}`); };
    play.choose(2);
    expect(play.way).toBe(0);
    play.update(0.3);
    play.choose(0);
    expect(stage.slow).toBe(false);
    expect(events).toEqual([]);
    play.update(PICTURES.dodge);
    expect(events).toEqual(['release', 'gate 0, coin none', 'dodged']);
  });

  it('shows the small and big coins only when the runner takes their gates', () => {
    const { play, stage } = start(new Run(17));
    const burst = vi.fn();
    stage.burst = burst;
    for (const gate of [0, 1, 1, 0] as const) {
      play.choose(gate);
      play.update(PICTURES.dash);
      play.update(PICTURES.pause);
    }
    expect(burst.mock.calls).toEqual([
      [0, 0, 'none'], [1, 1, 'none'], [2, 1, 'small'], [3, 0, 'big'],
    ]);
  });

  it('holds a runner who missed a Castle wall and lets go after the throw', () => {
    const events: string[] = [];
    const { play, stage } = start(new Run(7), {
      ...quiet,
      open(run) { events.push(`open ${run.index}`); },
      hand(_run, way) { events.push(way === null ? 'no way out' : 'dodge'); },
      impact(_run, { round }) { events.push(round.outcome); },
    });
    stage.release = () => { events.push('release'); };
    stage.toss = vi.fn();
    play.update(chooseSeconds(0));
    expect(play.secondsLeft).toBeCloseTo(54.2, 8);
    expect(events).toEqual(['open 0', 'no way out']);
    play.update(0.12);
    expect(events).toEqual(['open 0', 'no way out', 'froze']);
    play.update(0.44);
    play.update(0.2);
    expect(stage.toss).toHaveBeenCalled();
    expect(events).toEqual(['open 0', 'no way out', 'froze']);
    play.update(0.2);
    expect(events).toEqual(['open 0', 'no way out', 'froze', 'release', 'open 1']);

    play.choose(0);
    play.update(1.25);
    expect(events.at(-1)).toBe('caught');
    stage.toss = vi.fn();
    play.update(0.54);
    play.update(0.01);
    expect(stage.toss).not.toHaveBeenCalled();
    play.update(FRAME);
    expect(stage.toss).toHaveBeenCalledTimes(1);
  });

  it('keeps the Storm runner after the full hold without throwing them', () => {
    const events: string[] = [];
    const { play, stage } = start(new Run(2, 'storm'), {
      ...quiet,
      impact(_run, { round }) { events.push(round.outcome); },
      done() { events.push('done'); },
    });
    stage.keep = () => { events.push('keep'); };
    stage.release = () => { events.push('release'); };
    stage.toss = () => { events.push('toss'); };
    play.choose(2);
    play.update(1.05);
    expect(events).toEqual(['caught']);
    play.update(0.54);
    expect(events).toEqual(['caught']);
    play.update(0.01);
    expect(events).toEqual(['caught', 'keep', 'done']);
  });

  it.each([
    ['escaped', 0.03], ['dodged', 0.06], ['caught', 0.09],
  ] as const)('pauses the clock for "%s" unless calm is on', (outcome, pause) => {
    for (const calm of [false, true]) {
      const { play, stage } = start(new Run(2), quiet, calm);
      play.choose(outcome === 'escaped' ? 0 : 2);
      if (outcome === 'dodged') {
        play.update(0.3);
        play.choose(0);
      } else play.update(outcome === 'escaped' ? PICTURES.dash : 1.25);
      expect(play.run.rounds[0]!.outcome).toBe(outcome);
      const left = play.secondsLeft;
      expect(stage.frozen).toBe(!calm);
      if (!calm) {
        play.update(pause - FRAME);
        expect(stage.frozen).toBe(true);
        play.update(FRAME);
        expect(play.secondsLeft).toBe(left);
        expect(stage.frozen).toBe(false);
      }
      play.update(FRAME);
      expect(play.secondsLeft).toBeCloseTo(left - FRAME, 8);
    }
  });
});

describe('what the stage and page see', () => {
  it('ends once when a player walks away or the clock runs out', () => {
    const abandoned = vi.fn(), hand = vi.fn(), settle = vi.fn();
    const left = start(new Run(2), { ...quiet, abandoned, hand, settle });
    left.stage.finish = vi.fn();

    for (let wall = 0; wall < 5; wall++) {
      expect(left.play.choosing).toBe(true);
      left.play.update(chooseSeconds(wall));
      left.play.update(PICTURES.grab);
      left.play.update(PICTURES.grab);
      left.play.update(PICTURES.grab);
    }

    expect(hand.mock.calls[0]?.slice(1)).toEqual([null, 0.12]);
    expect(settle.mock.calls[0]?.[2]).toBe('pick faster');
    expect(abandoned).toHaveBeenCalledTimes(1);
    expect(left.play.choosing).toBe(false);
    const distance = left.stage.distance;
    left.play.update(1);
    expect(left.stage.distance).toBeCloseTo(distance + 16);
    expect(left.stage.finish).not.toHaveBeenCalled();
    expect(abandoned).toHaveBeenCalledTimes(1);

    const done = vi.fn(), finish = vi.fn();
    const timed = start(new Run(3), { ...quiet, done });
    timed.stage.finish = finish;
    for (let frame = 0; frame < 5000 && !done.mock.calls.length; frame++) {
      if (timed.play.choosing) timed.play.choose(habit(timed.play.run.index));
      timed.play.update(FRAME);
    }
    expect(done).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledWith(expect.any(Number), false);
    timed.play.update(FRAME);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('sends the chosen gate to the wall the runner crosses', () => {
    const { play, stage } = start(new Run(2));
    const burst = vi.fn(), wear = vi.fn();
    stage.burst = burst;
    stage.wear = wear;

    play.update(1.4);
    expect(stage.distance).toBeCloseTo(9.75, 5);
    play.choose(0);
    play.update(PICTURES.dash);

    expect(stage.lane).toBe(-3.5);
    expect(burst.mock.calls[0]?.slice(0, 2)).toEqual([0, 0]);
    expect(wear).toHaveBeenCalledWith(1);
  });

  it('keeps the gate of the giant off the stage until a gate is chosen', () => {
    const { play, stage } = start(new Run(2));
    const reveal = vi.fn();
    stage.revealScout = reveal;

    expect(play.guessed).toBeNull();
    expect(reveal).not.toHaveBeenCalled();
    play.choose(0);

    expect(reveal).toHaveBeenCalledWith(0, play.run.rounds[0]!.guess);
  });

  it('shows the hand at the chosen gate and leaves another gate green', () => {
    const { play, stage } = start(new Run(2));
    const strike = vi.fn();
    stage.strike = strike;

    play.choose(2);

    expect(play.way).toBe(0);
    expect(strike).toHaveBeenCalledWith(0, 2, 0, 1);
  });

  it('tells an early press apart from one that comes too late', () => {
    const earlyDetail: string[] = [], earlySeize = vi.fn();
    const early = start(new Run(2), {
      ...quiet,
      settle(_run, _reveal, detail) { earlyDetail.push(detail); },
    });
    early.stage.seize = earlySeize;
    early.play.choose(2);
    early.play.update(0.1);
    early.play.choose(0);

    expect(early.play.run.rounds[0]?.outcome).toBe('caught');
    expect(earlyDetail).toEqual(['too early, wait for green']);
    expect(earlySeize).toHaveBeenCalledTimes(1);

    const lateDetail: string[] = [];
    const late = start(new Run(2), {
      ...quiet,
      settle(_run, _reveal, detail) { lateDetail.push(detail); },
    });
    late.play.choose(2);
    late.play.update(1.24);
    late.play.choose(0, 0.02);

    expect(late.play.run.rounds[0]?.outcome).toBe('caught');
    expect(lateDetail).toHaveLength(1);
    expect(lateDetail[0]).not.toBe('too early, wait for green');
  });

  it('shows the points of a dodge on the stage and carries the runner into the green gate', () => {
    const { play, stage } = start(new Run(2));
    const dodge = vi.fn(), wear = vi.fn();
    stage.dodge = dodge;
    stage.wear = wear;

    play.choose(2);
    play.update(0.3);
    const before = stage.lane;
    play.choose(0);

    expect(play.run.rounds[0]?.outcome).toBe('dodged');
    expect(dodge).toHaveBeenCalledWith(play.run.rounds[0]!.points);
    expect(play.run.rounds[0]!.points).toBeGreaterThan(0);
    expect(wear).toHaveBeenCalledWith(1);
    play.update(0.001);
    expect(Math.abs(stage.lane - before)).toBeLessThan(0.25);
  });

  it('opens a fresh wall after the last hand is dodged', () => {
    const { play, stage } = start(new Run(2));
    const think = vi.fn();
    stage.think = think;

    play.choose(2);
    play.update(0.3);
    play.choose(0);
    play.update(PICTURES.dodge);
    play.update(PICTURES.pause);

    expect(think).toHaveBeenCalledTimes(1);
    expect(think.mock.calls[0]?.[1]).toBe('dodged');
    expect(play.guessed).toBeNull();
    expect(play.way).toBeNull();
    expect(play.shut).toBeNull();
  });
});
