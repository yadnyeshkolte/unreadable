import { describe, expect, it } from 'vitest';
import { Run } from '../src/engine/run.ts';
import { proofOf, replayProof } from '../src/online/proof.ts';

describe('a run sent to the world board', () => {
  it('takes all 110 walls at either end of the seed range', () => {
    for (const seed of [0, 0xffffffff]) {
      const run = new Run(seed);
      for (let i = 0; i < 110; i++) {
        // The last twenty dodges take 9.8 seconds.
        if (i === 90) run.doubleUp();
        run.open();
        const pick = run.pick(0);
        run.settle(pick.hand ? 200 : null);
      }
      const proof = proofOf(run, seed);
      expect(replayProof(proof)?.points).toBe(run.points);
      expect(replayProof({ ...proof, walls: [...proof.walls, 0] })).toBeNull();
      // Each out-of-range seed would give the same walls after wrapping to 32 bits.
      expect(replayProof({ ...proof, seed: seed === 0 ? 0x100000000 : -1 })).toBeNull();
    }
  });

  it('checks the next wall even after the player scores', () => {
    const good = { level: 'castle', seed: 0, walls: [1, [0, 200]], doubleFrom: 2 };
    expect(replayProof(good)?.points).toBeGreaterThan(0);
    expect(replayProof({ ...good, walls: [1, 3] })).toBeNull();
    expect(replayProof({ ...good, walls: [1, [0, 200, 1]] })).toBeNull();
    expect(replayProof({ ...good, doubleFrom: -1 })).toBeNull();
  });

  it('takes a dodge at either limit and refuses one just outside', () => {
    const dodge = (ms: number) => replayProof({ level: 'castle', seed: 0, walls: [[0, ms]], doubleFrom: 1 });
    expect(dodge(199.99)).toBeNull();
    expect(dodge(200)).not.toBeNull();
    expect(dodge(1250)).not.toBeNull();
    expect(dodge(1250.01)).toBeNull();
  });

  it('lets a wall finish after the minute but never starts another', () => {
    // Five misses in a row would end the run. These nine cost 54.319 seconds.
    // With 15 escapes and a dodge, wall 26 opens at 54.319 + 16 × 0.29 + 0.91769 = 59.877.
    // Its escape takes another 0.29 seconds, so wall 27 would open at 60.167.
    const walls = [
      null, null, null, null, 1, null, null, null, null, 2, null,
      0, 2, 2, 0, 0, 1, 0, 1, 1, 0, 2, 2, 1, [0, 917.69], 2,
    ];
    const last = { level: 'castle', seed: 23, walls, doubleFrom: 10 };
    expect(replayProof(last)?.points).toBe(13700);
    expect(replayProof({ ...last, walls: [...walls, 0] })).toBeNull();
  });

  it('doubles the dodge that reaches the last ten seconds but not the escape before it', () => {
    const walls = [null, null, null, null, 0, null, null, null, 0, [0, 1250]];
    const proof = { level: 'castle', seed: 29, walls, doubleFrom: 9 };
    expect(replayProof({ ...proof, doubleFrom: 8 })).toBeNull();
    expect(replayProof(proof)?.points).toBe(800);
  });

  it('counts the time spent waiting for three hands to close', () => {
    const walls = [null, null, null, null, 1, 1, 1, 1, 2];
    expect(replayProof({ level: 'castle', seed: 0, walls, doubleFrom: 8 })?.points).toBe(300);
  });

  it('ends a Storm run at the first grab', () => {
    const caught = { level: 'storm', seed: 0, walls: [1, 0], doubleFrom: 2 };
    expect(replayProof(caught)?.lost).toBe(true);
    expect(replayProof({ ...caught, walls: [1, 0, 1] })).toBeNull();
  });
});
