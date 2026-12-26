import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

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
          if (!at.isFile() || at.name === 'og.png') continue;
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

export default defineConfig({
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 800,
    rolldownOptions: { input: { index: 'index.html', crowd: 'crowd.html', report: 'report.html' } },
  },
  plugins: [offline()],
});
