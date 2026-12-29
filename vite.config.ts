import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Only other computers ask for these. */
const ONLINE_ONLY = new Set(['og.jpg', 'robots.txt', 'sitemap.xml']);
/** Shows search engines that a "this page is new" message (indexnow.org) comes from the owner of the site. Not a secret. */
const INDEX_KEY = /^[0-9a-f]{32}\.txt$/;

/** Writes sw.js with the exact list of built files, so the whole game loads without a network. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const hash = createHash('sha256');
        const files: string[] = [];
        for (const [name, item] of Object.entries(bundle)) {
          if (name.endsWith('.woff')) continue;
          files.push(`/${name}`);
          hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
        }
        for (const at of readdirSync('public', { recursive: true, withFileTypes: true })) {
          if (!at.isFile() || ONLINE_ONLY.has(at.name) || INDEX_KEY.test(at.name)) continue;
          const name = `${at.parentPath}/${at.name}`.slice('public/'.length);
          files.push(`/${name}`);
          hash.update(readFileSync(`public/${name}`));
        }
        const worker = readFileSync('src/shared/sw.js', 'utf8')
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace("['__FILES__']", JSON.stringify(files.sort()));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
      },
    },
  };
}

/** A page inside a frame on a game site cannot be installed, has no use for tags that search engines read, and has no other pages to open. */
function framed(): Plugin {
  return { name: 'framed', transformIndexHtml: (html) => html.replace(/\s*<!-- For search engines[^]*?<!-- \/ -->/, '').replace(/\s*<link rel="manifest"[^>]*>/, '').replace(/<(a id="guide"|button id="open-crowd")/g, '<$1 hidden') };
}

const pages = { index: 'index.html', crowd: 'crowd.html', report: 'report.html', guide: 'how-to-play.html' };

export default defineConfig(({ mode }) => ({
  // Game sites serve the game from a folder of their own, so every address in that copy is relative.
  ...(mode === 'portal' ? { base: './' } : {}),
  build: {
    ...(mode === 'portal' ? { outDir: 'dist-portal' } : {}),
    target: 'es2023',
    chunkSizeWarningLimit: 900,
    rolldownOptions: { input: mode === 'portal' ? { index: pages.index } : pages },
  },
  plugins: [mode === 'portal' ? framed() : offline()],
}));
