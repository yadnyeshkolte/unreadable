import type { Entry } from './board.ts';
import { fmt } from './reportView.ts';

/** Names are checked by `Board` to be three letters A to Z, so they are safe to print. */
export function boardHtml(list: readonly Entry[], show: number, newId?: string): string {
  const row = (e: Entry, i: number) =>
    `<li${e.id === newId ? ' class="new"' : ''}><span class="place">${i + 1}</span><span class="who">${e.name}</span><span>${fmt(e.points)}</span></li>`;
  const at = list.findIndex((e) => e.id === newId);
  const rows = list.slice(0, show).map(row);
  // A new score below the cut still gets its moment, in the last row.
  if (at >= show) rows[show - 1] = row(list[at]!, at);
  return rows.join('') || '<li class="board-empty" style="display:block;border:0">Nobody has played today. The top spot is free.</li>';
}
