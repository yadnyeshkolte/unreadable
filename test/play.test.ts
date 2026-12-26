import { describe, expect, it } from 'vitest';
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
      const play = new Play(seed, blank(), { ...quiet, impact: (run, { round }) => { torn = run.index >= 6 && round.outcome === 'escaped'; } });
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
    const play = new Play(3, blank(), { ...quiet, settle: (_run, _reveal, text) => { detail = text; } });
    expect(until(play, () => play.way !== null)).toBe(true);
    for (let i = 0; i < 24; i++) play.update(FRAME);
    const seen = play.handTime;
    play.choose(play.way as Gate, 0.01);
    expect(detail).toBe(`${Math.round((seen + 0.01) * 1000)} ms`);
  });

  it('ignores the chosen gate while the hand is out, and the shut gate costs three seconds', () => {
    const play = new Play(5, blank(), quiet);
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
