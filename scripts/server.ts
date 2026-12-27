import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { champion, scores, type Store } from '../src/online/server.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

/** Serves the built game from dist/, to this computer only. Port 0 picks any free port. At a booth there is no world board, so `world` is for the checks. */
export async function serveGame(port = 0, world: Store | null = null): Promise<{ url: string; stop(): void }> {
  const root = join(import.meta.dirname, '..', 'dist');
  await readFile(join(root, 'index.html')).catch(() => {
    throw new Error('The game is not built yet. Run "npm run build" first.');
  });
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
      if (path === '/api/scores' || path === '/api/champion') {
        const parts: Buffer[] = [];
        for await (const part of req) parts.push(part as Buffer);
        const asked = new Request(`http://x${path}`, { method: req.method!, headers: { 'content-type': req.headers['content-type'] ?? '' }, ...(parts.length ? { body: Buffer.concat(parts) } : {}) });
        const got = await (path === '/api/scores' ? scores : champion)(asked, world);
        res.writeHead(got.status, Object.fromEntries(got.headers)).end(Buffer.from(await got.arrayBuffer()));
        return;
      }
      const file = join(root, normalize(path.endsWith('/') ? `${path}index.html` : path));
      if (!file.startsWith(root)) throw new Error('outside the game folder');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://localhost:${(server.address() as AddressInfo).port}`, stop: () => { server.closeAllConnections(); server.close(); } };
}
