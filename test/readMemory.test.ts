import { describe, expect, it } from 'vitest';
import { ReadMemory, signatureChangesVisitor } from '../src/game/readMemory.ts';

describe('remembered reads', () => {
  it('only treats a changed name from an existing visitor as a new visitor, including timer letters', () => {
    expect(signatureChangesVisitor(null, 'KAI')).toBe(false);
    expect(signatureChangesVisitor('KAI', 'KAI')).toBe(false);
    expect(signatureChangesVisitor('KAI', 'MIA')).toBe(true);
    expect(signatureChangesVisitor('KAI', 'AAA')).toBe(true);
  });

  it('compares only eligible runs of the same game, and a short run changes nothing', () => {
    const memory = new ReadMemory();
    expect(memory.record('castle', { read: 16, choices: 31 })).toBeNull();
    expect(memory.record('heist', { read: 12, choices: 30 })).toBeNull();
    expect(memory.record('castle', { read: 9, choices: 3 })).toBeNull();
    expect(memory.record('castle', { read: 11, choices: 30 })).toEqual({
      last: { read: 16, choices: 31 },
      current: { read: 11, choices: 30 },
    });
    expect(memory.record('heist', { read: 8, choices: 30 })).toEqual({
      last: { read: 12, choices: 30 },
      current: { read: 8, choices: 30 },
    });
  });

  it('forgets every game when the visitor changes or a lesson intervenes', () => {
    const memory = new ReadMemory();
    memory.record('castle', { read: 16, choices: 31 });
    memory.record('storm', { read: 2, choices: 9 });
    memory.clear();
    expect(memory.record('castle', { read: 11, choices: 30 })).toBeNull();
    expect(memory.record('storm', { read: 4, choices: 10 })).toBeNull();
  });
});