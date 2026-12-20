/* sw.js — lets the dashboard open with NO internet and on very slow networks. */
const CACHE = 'gate-sw-v10';

const skip = url => !/^https?:$/.test(url.protocol) || /\.supabase\.(co|in)$/.test(url.hostname);
const good = res => res && (res.ok || res.type === 'opaque');
const save = async (cache, key, res) => { try { await cache.put(key, res); } catch (e) { /* not saved */ } };

/* on install: read index.html and save every script, style and font file it uses */
async function precacheShell() {
  try {
    const cache = await caches.open(CACHE);
    const scope = self.registration.scope;
    const res = await fetch(scope + 'index.html', { cache: 'reload' });
    if (!res.ok) return;
    await save(cache, scope, res.clone());
    await save(cache, scope + 'index.html', res.clone());
    const html = await res.text();
    const urls = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map(m => m[1])
      .filter(u => !/^(#|data:|mailto:|javascript:)/i.test(u));
    await Promise.allSettled([...new Set(urls)].map(async u => {
      const abs = new URL(u, scope);
      if (skip(abs) || abs.pathname === '/' || await cache.match(abs.href)) return;
      const same = abs.origin === self.location.origin;
      const r = await fetch(new Request(abs.href, { mode: same ? 'same-origin' : 'no-cors' }));
      if (good(r)) await save(cache, abs.href, r);
    }));
  } catch (e) { /* offline: nothing to save yet */ }
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(Promise.race([precacheShell(), new Promise(r => setTimeout(r, 25000))]));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('gate-sw-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function pageFirstNetwork(req) {
  const cache = await caches.open(CACHE);
  const scope = self.registration.scope;
  const path = req.url.split(/[?#]/)[0];
  const saved = async () => (await cache.match(req, { ignoreSearch: true })) ||
    (path === scope || path === scope + 'index.html'
      ? (await cache.match(scope, { ignoreSearch: true })) || (await cache.match(scope + 'index.html', { ignoreSearch: true }))
      : undefined);
  const copy = await saved();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), copy ? 1800 : 8000);   // have a saved page: do not make the user wait
  try {
    const res = await fetch(req, { signal: ctl.signal });
    if (res.ok) await save(cache, req, res.clone());
    else if (res.status >= 500 && copy) return copy;
    return res;
  } catch (e) {
    return copy || Response.error();
  } finally {
    clearTimeout(t);
  }
}

async function savedFirst(e, req) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req);
  const fresh = fetch(req).then(async res => {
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