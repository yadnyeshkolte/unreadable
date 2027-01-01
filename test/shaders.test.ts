import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const folder = new URL('../src/game/', import.meta.url);

describe('shaders', () => {
  it('never give smoothstep its limits in falling order, which graphics chips may each read differently', () => {
    const number = String.raw`\s*(-?\d+(?:\.\d+)?)\s*`, falling: string[] = [];
    let seen = 0;
    for (const file of readdirSync(folder).filter((name) => name.endsWith('.ts'))) {
      for (const [call, low, high] of readFileSync(new URL(file, folder), 'utf8').matchAll(new RegExp(`smoothstep\\(${number},${number},`, 'g'))) {
        seen++;
        if (Number(low) >= Number(high)) falling.push(`${file}: ${call}`);
      }
    }

    expect(seen).toBeGreaterThan(50);
    expect(falling).toEqual([]);
  });
});
