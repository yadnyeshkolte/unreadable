/** Builds the copy for game sites such as itch.io and packs it: `npm run portal`. The zip has index.html at the top, as those sites ask. */
import { execFileSync } from 'node:child_process';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'vite';

const ROOT = join(import.meta.dirname, '..'), OUT = join(ROOT, 'dist-portal'), ZIP = join(ROOT, 'dist-portal.zip');
await build({ root: ROOT, mode: 'portal', logLevel: 'warn' });
// Only a site of its own needs these.
for (const name of await readdir(OUT)) if (/^(og\.jpg|robots\.txt|sitemap\.xml|manifest\.webmanifest|[0-9a-f]{32}\.txt)$/.test(name)) await rm(join(OUT, name), { force: true });
await rm(ZIP, { force: true });
execFileSync('zip', ['-q', '-r', '-9', ZIP, '.'], { cwd: OUT });
const files = (await readdir(OUT, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).length;
console.log(`${ZIP}\n${files} files, ${((await stat(ZIP)).size / 1e6).toFixed(1)} MB`);
