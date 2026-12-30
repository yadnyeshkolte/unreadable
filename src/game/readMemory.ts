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
    if (current.choices <= 3) return null;
    const last = this.runs[level];
    this.runs[level] = { ...current };
    return last ? { last: { ...last }, current: { ...current } } : null;
  }

  clear(): void {
    this.runs = {};
  }
}