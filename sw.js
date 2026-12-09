/* find-seats/sw.js — lets the seat-finder page and its scripts open with NO internet.
   Put it in the SAME folder as find-seats/index.html (https only). Supabase is never touched here. */
const CACHE = 'find-seats-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('find-seats-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
const skip = u => !/^https?:$/.test(u.protocol) || /\.supabase\.(co|in)$/.test(u.hostname);
const good = r => r && (r.ok || r.type === 'opaque');
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (skip(url)) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 3000);
        const res = await fetch(req, { signal: ctl.signal });
        clearTimeout(t);
        if (good(res)) cache.put(req, res.clone());
        return res;
      } catch (x) {
        return (await cache.match(req, { ignoreSearch: true })) || Response.error();
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(req);
    const fresh = fetch(req).then(r => { if (good(r)) cache.put(req, r.clone()); return r; }).catch(() => null);
    if (saved) { e.waitUntil(fresh); return saved; }
    return (await fresh) || Response.error();
  })());
});
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'precache') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([...new Set(e.data.urls || [])].map(async u => {
      try {
        const url = new URL(u);
        if (skip(url) || await cache.match(u)) return;
        const res = await fetch(new Request(u, { mode: url.origin === self.location.origin ? 'same-origin' : 'no-cors' }));
        if (good(res)) await cache.put(u, res);
      } catch (x) { /* skip */ }
    }));
  })());
});