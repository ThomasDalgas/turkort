const version = 'turkort-4';
const home = self.registration.scope;
const files = [home, home+'map.js', home+'progress.js'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(version);
  await cache.addAll(files.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  url.hash = '';
  if (files.includes(url.href)) e.respondWith(caches.open(version).then(async cache =>
    (await cache.match(url.href)) || fetch(e.request)));
});
