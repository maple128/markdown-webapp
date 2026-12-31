// VERSION을 올리면 새 파일을 한꺼번에 받아 교체한다. app.js의 APP_VERSION과 항상 같아야 한다.
const VERSION = '1.1.0';
const PREFIX = 'markdown-webapp-';
const CACHE = PREFIX + VERSION;
const FILES = ['./', 'app.css', 'app.js', 'manifest.webmanifest',
  'vendor/markdown-it.min.js', 'vendor/markdown-it-task-lists.min.js', 'vendor/purify.min.js',
  'vendor/highlight.min.js', 'vendor/hljs-light.css', 'vendor/hljs-dark.css',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
const URLS = new Set(FILES.map(f => new URL(f, self.registration.scope).href));

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all([...URLS].map(async url => {
    // ?v= 를 붙여 GitHub 서버에 남아 있는 이전 파일을 받지 않게 한다.
    const response = await fetch(`${url}?v=${VERSION}`, { cache: 'reload' });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    await cache.put(url, response);
  }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE);
  await Promise.all(old.map(k => caches.delete(k)));
  await self.clients.claim();
  // 첫 버전(v1)의 화면은 스스로 새로고침하지 못하므로 여기서 한 번 바꿔 준다.
  if (old.includes(PREFIX + 'v1')) {
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      client.navigate(client.url).catch(() => {});
    }
  }
})()));

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const key = event.request.mode === 'navigate' ? self.registration.scope : event.request.url;
  if (!URLS.has(key)) return;
  event.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit || fetch(event.request)));
});
