const cacheName = 'medico-shell-2Ppj2CXGzFiy';
const assets = [
  './',
  './index.html',
  './medico.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
];
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll(
          assets.map((a) => new Request(new URL(a, self.registration.scope), { cache: 'reload' })),
        ),
      )
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (
    event.request.method !== 'GET' ||
    !assets.some((p) => new URL(p, self.registration.scope).href === event.request.url)
  )
    return;
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw Error();
        return res;
      })
      .catch(async () => (await caches.open(cacheName)).match(event.request)),
  );
});
