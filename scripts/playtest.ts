/**
 * Reads runs copied from Booth settings and answers the question bots cannot:
 * does the scout read real people? Usage: npm run playtest -- runs.json
 */
import { readFileSync } from 'node:fs';
import { summarise } from '../src/engine/habits.ts';
import type { Entry } from '../src/shared/board.ts';
import { decodeCard } from '../src/shared/codec.ts';

const file = process.argv[2];
if (!file) throw new Error('Give the path of a file with the copied runs: npm run playtest -- runs.json');
const runs = (JSON.parse(readFileSync(file, 'utf8')) as Entry[]).sort((a, b) => a.at - b.at);
const all = { choices: 0, scout: 0, coin: 0, favourite: 0 };
const pct = (n: number, of: number) => `${of ? ((100 * n) / of).toFixed(0) : 0}%`;
console.log('| Player | Choices | Scout | Always the coin | Favourite gate so far | Clear habits |\n|---|---|---|---|---|---|');
for (const r of runs) {
  const card = r.card && decodeCard(r.card);
  if (!card) continue;
  const s = summarise(card.rounds);
  all.choices += s.choices; all.scout += s.caught; all.coin += s.coinRule; all.favourite += s.favouriteRule;
  console.log(`| ${r.name} | ${s.choices} | ${pct(s.caught, s.choices)} | ${pct(s.coinRule, s.choices)} | ${pct(s.favouriteRule, s.choices)} | ${s.habits.map((h) => h.text).join('; ') || 'none'} |`);
}
console.log(`| All | ${all.choices} | ${pct(all.scout, all.choices)} | ${pct(all.coin, all.choices)} | ${pct(all.favourite, all.choices)} | |`);
console.log('\nBlind guessing is 33%. The scout should be at 42% or more, and ahead of both simple rules.');
