/* Opens the app even when the internet is down. Pages and code: newest first. Big face files: kept. */
const C = 'att-2';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('att-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.endsWith('version.json') || !(u.origin === location.origin || /^fonts\.g/.test(u.host))) return;
  const keep = /\/(m|vendor)\//.test(u.pathname) || /^fonts\./.test(u.host);
  const net = () => fetch(keep || e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' })).then(r => { if (r.ok) { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); } return r; });
  e.respondWith(keep ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, { ignoreSearch: true })));
});
