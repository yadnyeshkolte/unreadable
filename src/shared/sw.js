// Filled in by vite.config.ts at build time.
const CACHE = 'unreadable-__VERSION__';
const FILES = ['__FILES__'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('unreadable-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  let path = url.pathname;
  if (path === '/') path = '/index.html';
  else if (path === '/crowd' || path === '/report') path += '.html';
  // Pages ask the network first, so a new version shows up; with no network the stored copy opens.
  if (event.request.mode === 'navigate') {
    const slow = new Promise((_, reject) => setTimeout(() => reject(new Error('slow network')), 2500));
    event.respondWith(Promise.race([fetch(event.request), slow]).catch(async () => (await caches.match(path)) ?? Response.error()));
    return;
  }
  event.respondWith(caches.match(path).then((hit) => hit ?? fetch(event.request)));
});
