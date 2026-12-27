import { blobStore } from '../src/online/blobStore.ts';
import { LEVEL_IDS, type Level } from '../src/engine/types.ts';

// For the owner of the site: takes a champion's account off the live page, or the whole record with `reset`.
// npm run champion -- storm          shows the record, and changes nothing
// npm run champion -- storm hide     takes the account off, the score stays
// npm run champion -- storm reset    empties the record
process.env['VERCEL_ENV'] = 'production';
const [level, what = 'show'] = process.argv.slice(2) as [Level, string?];
const store = blobStore();
if (!LEVEL_IDS.includes(level) || !['show', 'hide', 'reset'].includes(what)) throw new Error(`Say which game: ${LEVEL_IDS.join(', ')}. Then nothing, hide or reset.`);
if (!store) throw new Error('No store. Run `vercel env pull .env.local` first.');
const { world, tag } = await store.load(), best = world?.champions[level];
console.log(best ? `${level}: ${best.points} by ${best.name}${best.handle ? `, ${best.handle} on ${best.network}` : ''}` : `${level}: no record yet`);
if (world && best && what !== 'show') {
  const { name, points, day } = best;
  delete world.keys[level];
  world.champions[level] = what === 'hide' ? { name, points, day } : null;
  await store.save({ ...world, rev: world.rev + 1 }, tag);
  console.log(what === 'hide' ? 'The account is off the page within five minutes.' : 'The record is empty within five minutes.');
}
