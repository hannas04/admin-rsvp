/* sw.js — lets the dashboard open with NO internet.
   Put it in the SAME folder as index.html (it must be served over https).
   - Pages: network first (3.5 s), then the saved copy.
   - Scripts, styles, fonts, libraries: saved copy first, refreshed in the background.
   - Supabase (database / login / storage) is NEVER touched here. */
const CACHE = 'gate-sw-v7';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gate-sw-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const skip = url => !/^https?:$/.test(url.protocol) || /\.supabase\.(co|in)$/.test(url.hostname);
const good = res => res && (res.ok || res.type === 'opaque');

async function pageFirstNetwork(req) {
  const cache = await caches.open(CACHE);
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 3500);
    const res = await fetch(req, { signal: ctl.signal });
    clearTimeout(t);
    if (good(res)) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(req, { ignoreSearch: true })) ||
           (await cache.match(self.registration.scope, { ignoreSearch: true })) ||
           (await cache.match(self.registration.scope + 'index.html', { ignoreSearch: true })) ||
           Response.error();
  }
}

async function savedFirst(e, req) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req);
  const fresh = fetch(req).then(res => { if (good(res)) cache.put(req, res.clone()); return res; }).catch(() => null);
  if (saved) { e.waitUntil(fresh); return saved; }
  return (await fresh) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (skip(url)) return;
  e.respondWith(req.mode === 'navigate' ? pageFirstNetwork(req) : savedFirst(e, req));
});

// the page sends the list of files it is using, so they are saved even before the first reload
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'precache') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([...new Set(e.data.urls || [])].map(async u => {
      try {
        const url = new URL(u);
        if (skip(url) || await cache.match(u)) return;
        const same = url.origin === self.location.origin;
        const res = await fetch(new Request(u, { mode: same ? 'same-origin' : 'no-cors' }));
        if (good(res)) await cache.put(u, res);
      } catch (err) { /* skip this file */ }
    }));
  })());
});