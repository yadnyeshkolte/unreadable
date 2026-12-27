/**
 * Reads runs copied from Booth settings and answers the question bots cannot:
 * does the scout read real people? Usage: npm run playtest -- runs.json
 * The file can also be plain text with report links in it, such as a copied chat.
 */
import { readFileSync } from 'node:fs';
import { summarise } from '../src/engine/habits.ts';
import type { Entry } from '../src/shared/board.ts';
import { decodeCard } from '../src/shared/codec.ts';

const file = process.argv[2];
if (!file) throw new Error('Give the path of a file with the copied runs, or with report links pasted from a chat: npm run playtest -- runs.json');
const text = readFileSync(file, 'utf8').trim();
/** Friends who play from home send their report link, which holds their runs. The same run in two links counts once. */
const fromLinks = () => [...new Set([...text.matchAll(/#([\w.-]+)/g)].flatMap((m) => m[1]!.split('.')))].flatMap((card) => {
  const run = decodeCard(card);
  return run ? [{ name: run.name, card }] : [];
});
const runs: { name: string; card?: string }[] = /^\[\s*[{\]]/.test(text) ? (JSON.parse(text) as Entry[]).sort((x, y) => x.at - y.at) : fromLinks();
if (!runs.length) throw new Error('No runs found in that file.');
const all = { choices: 0, scout: 0, coin: 0, favourite: 0 };
const pct = (n: number, of: number) => `${of ? ((100 * n) / of).toFixed(0) : 0}%`;
console.log('| Player | Choices | Read | Always the coin | Favourite gate so far | Clear habits |\n|---|---|---|---|---|---|');
for (const r of runs) {
  const card = r.card && decodeCard(r.card);
  if (!card) continue;
  const s = summarise(card.rounds);
  all.choices += s.choices; all.scout += s.read; all.coin += s.coinRule; all.favourite += s.favouriteRule;
  console.log(`| ${r.name} | ${s.choices} | ${pct(s.read, s.choices)} | ${pct(s.coinRule, s.choices)} | ${pct(s.favouriteRule, s.choices)} | ${s.habits.map((h) => h.text).join('; ') || 'none'} |`);
}
console.log(`| All | ${all.choices} | ${pct(all.scout, all.choices)} | ${pct(all.coin, all.choices)} | ${pct(all.favourite, all.choices)} | |`);
console.log('\nBlind guessing is 33%. The read rate should be at 42% or more, and ahead of both simple rules.');
