import type { Level } from '../engine/types.ts';

export interface ReadCount { read: number; choices: number }
export interface ReadComparison { last: ReadCount; current: ReadCount }

export function signatureChangesVisitor(previous: string | null, next: string): boolean {
  return !!previous && previous !== next;
}

/** Remembers eligible runs for this visitor, separately for each game. */
export class ReadMemory {
  private runs: Partial<Record<Level, ReadCount>> = {};

  record(level: Level, current: ReadCount): ReadComparison | null {
    const last = this.runs[level];
    if (current.choices <= 3) {
      // Too short to say anything, and the one before it is no longer the last run.
      delete this.runs[level];
      return null;
    }
    this.runs[level] = { ...current };
    return last ? { last: { ...last }, current: { ...current } } : null;
  }

  clear(): void {
    this.runs = {};
  }
}
