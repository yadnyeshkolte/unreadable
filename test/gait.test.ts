import { describe, expect, it } from 'vitest';
import { fightOf, footOf, hipHeight, legAt, paceOf, RUNNER_SIZE } from '../src/game/gait.ts';

/** From the first wall, where there is time to think, to the dash after a gate. */
const SPEEDS = [5, 8, 11, 14, 16, 24], deg = 180 / Math.PI;
const whole = (speed: number, n = 400) => { const p = paceOf(speed); return Array.from({ length: n }, (_, i) => ({ t: i / n, p, leg: legAt(i / n, p), hip: hipHeight(i / n, p) })); };

describe('how the runner runs', () => {
  it.each(SPEEDS)('at %i units a second, a foot that stands does not slide or sink', (speed) => {
    for (const { t, p, leg, hip } of whole(speed)) {
      const foot = footOf(leg, hip);
      expect(Math.min(foot.ball, foot.heel)).toBeGreaterThan(-0.03);
      if (t > p.stand) continue;
      const sweep = (p.stride * p.stand) / RUNNER_SIZE;
      expect(Math.min(foot.ball, foot.heel)).toBeLessThan(0.02);
      if (foot.ball < 0.01) expect(Math.abs(foot.x - (sweep * 0.42 + 0.06 - sweep * (t / p.stand)))).toBeLessThan(0.03);
    }
  });

  it.each(SPEEDS)('at %i units a second, no joint jumps or bends the wrong way', (speed) => {
    const all = whole(speed);
    all.forEach(({ leg }, i) => {
      const next = all[(i + 1) % all.length]!.leg;
      for (const k of ['thigh', 'knee', 'ankle'] as const) expect(Math.abs(next[k] - leg[k])).toBeLessThan(0.09);
      expect(leg.knee).toBeGreaterThan(0.05);
      expect(leg.ankle * deg).toBeGreaterThan(-50);
      expect(leg.ankle * deg).toBeLessThan(42);
    });
  });

  it('folds and drives like the runners who were measured', () => {
    const most = (speed: number, k: 'thigh' | 'knee') => Math.max(...whole(speed).map((s) => s.leg[k])) * deg;
    expect(most(5, 'knee')).toBeGreaterThan(80);
    expect(most(5, 'knee')).toBeLessThan(105);
    expect(most(16, 'knee')).toBeGreaterThan(105);
    expect(most(16, 'knee')).toBeLessThan(132);
    expect(most(16, 'thigh')).toBeGreaterThan(most(5, 'thigh') + 15);
    const gives = Math.max(...whole(5).filter((s) => s.t < s.p.stand * 0.7).map((s) => s.leg.knee)) * deg;
    expect(gives).toBeGreaterThan(28);
    expect(gives).toBeLessThan(58);
  });

  it('takes real steps: never slower than a jog, and faster legs for a faster run', () => {
    const often = SPEEDS.map((v) => (v / paceOf(v).stride) * 2);
    expect(Math.min(...often)).toBeGreaterThan(2.4);
    for (let i = 1; i < often.length; i++) expect(often[i]).toBeGreaterThan(often[i - 1]!);
    expect(paceOf(5).stand).toBeGreaterThan(paceOf(14).stand);
  });
});

describe('in the fist', () => {
  it('fights through a normal grab, and stops running when it is over', () => {
    expect(fightOf(0)).toBe(1);
    expect(fightOf(0.5)).toBe(1);
    expect(fightOf(1.1)).toBe(0);
    expect(fightOf(60)).toBe(0);
  });

  it('keeps the stride near four and a half units at a quick run', () => {
    expect(paceOf(7).stride).toBeCloseTo(4.6, 1);
  });

  it('fights halfway through the tiring part of a grab', () => {
    expect(fightOf(0.775)).toBeCloseTo(0.5, 8);
  });
});
