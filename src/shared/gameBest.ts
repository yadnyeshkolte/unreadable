import { cleanName } from './names.ts';
import { fmt } from './reportView.ts';

export interface BestScore { name: string; points: number }
export type GameBest = { kind: 'today' | 'record'; text: string } | { kind: 'waiting'; text: '…' } | { kind: 'first'; text: 'Be the first' };

export function gameBest(here: BestScore | null | undefined, there: BestScore | null | undefined, record: BestScore | null | undefined, waiting = false): GameBest {
  const top = there && (!here || there.points >= here.points) ? there : here;
  if (top) return { kind: 'today', text: `${cleanName(top.name)} ${fmt(top.points)}` };
  if (record) return { kind: 'record', text: `${cleanName(record.name)} ${fmt(record.points)}` };
  if (waiting) return { kind: 'waiting', text: '…' };
  return { kind: 'first', text: 'Be the first' };
}
