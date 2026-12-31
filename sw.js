// 저장해 둔 파일로 바로 실행하고, 새 버전은 뒤에서 받아 다음 실행 때 반영한다.
const CACHE = 'markdown-webapp-v1';
const FILES = ['./', 'app.css', 'app.js', 'manifest.webmanifest',
  'vendor/markdown-it.min.js', 'vendor/markdown-it-task-lists.min.js', 'vendor/purify.min.js',
  'vendor/highlight.min.js', 'vendor/hljs-light.css', 'vendor/hljs-dark.css',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const URLS = new Set(FILES.map(f => new URL(f, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const key = event.request.mode === 'navigate' ? self.registration.scope : event.request.url;
  if (!URLS.has(key)) return;
  const update = caches.open(CACHE).then(async cache => {
    const response = await fetch(key, { cache: 'no-cache' });
    if (response.ok) await cache.put(key, response.clone());
    return response;
  });
  event.waitUntil(update.catch(() => {}));
  event.respondWith(caches.open(CACHE).then(cache => cache.match(key)).then(hit => hit || update));
});
