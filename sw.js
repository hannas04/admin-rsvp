/* sw.js — lets the dashboard open with NO internet.
   Put it in the SAME folder as index.html (it must be served over https).
   - Pages: network first (3.5 s), then the saved copy.
   - Scripts, styles, fonts, libraries: saved copy first, refreshed in the background.
   - Supabase is never cached. */
const CACHE = 'gate-sw-v9';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gate-sw-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const skip = url => !/^https?:$/.test(url.protocol) || /\.supabase\.(co|in)$/.test(url.hostname);
const good = res => res && (res.ok || res.type === 'opaque');
/* saving must never break a page load (full storage, partial responses) */
const save = async (cache, key, res) => { try { await cache.put(key, res); } catch (e) { /* not saved */ } };

async function pageFirstNetwork(req) {
  const cache = await caches.open(CACHE);
  const scope = self.registration.scope;
  const path = req.url.split(/[?#]/)[0];
  /* only the dashboard itself may fall back to the saved dashboard */
  const saved = async () => (await cache.match(req, { ignoreSearch: true })) ||
    (path === scope || path === scope + 'index.html'
      ? (await cache.match(scope, { ignoreSearch: true })) || (await cache.match(scope + 'index.html', { ignoreSearch: true }))
      : undefined);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 3500);
  try {
    const res = await fetch(req, { signal: ctl.signal });
    if (res.ok) await save(cache, req, res.clone());
    else if (res.status >= 500) return (await saved()) || res;      // server is down: use the saved page
    return res;
  } catch (e) {
    return (await saved()) || Response.error();
  } finally {
    clearTimeout(t);
  }
}

async function savedFirst(e, req) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req);
  const fresh = fetch(req).then(async res => {
    /* an "opaque" answer may hide an error page, so it never replaces a copy we already have */
    if (res.ok || (res.type === 'opaque' && !saved)) await save(cache, req, res.clone());
    return res;
  }).catch(() => null);
  e.waitUntil(fresh);
  return saved || (await fresh) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (skip(url)) return;
  e.respondWith(req.mode === 'navigate' ? pageFirstNetwork(req) : savedFirst(e, req));
});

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
      } catch (err) { /* skip */ }
    }));
  })());
});
