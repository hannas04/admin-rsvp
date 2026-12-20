/* admin-fixes.js
   Load this LAST in index.html (after whatsapp-send.js):
       <script src="admin-fixes.js?v=7"></script>

   What it does
   1. Loads the PDF tool and the QR-camera tool only when they are first needed (faster start).
   2. Gate works with a weak or lost connection: check-ins are saved on the phone and synced later.
      v6 offline gate (works together with sw.js and the v6 index.html):
        - the page itself opens with NO internet (service worker) and starts from the guest list saved on the phone
        - a banner warns if a pass may have been admitted on two phones
        - after ONE failed check the phone remembers "offline" and answers every scan instantly
          (no more 5 second wait per scan)
        - waiting check-ins are re-applied after every data reload, so nobody can be admitted twice
        - a login problem keeps the queue (it is never thrown away); only real rejections are dropped
        - "Undo last check-in" works offline too
        - a code the phone does not know is still tried online (short wait) before it says "No answer"
   3. Invoices and planner details are backed up in Supabase (run invoices-table.sql first).
   4. Invoice totals are rounded to 2 decimals per line, so the lines always add up.
   5. Login screen and tab title use the name you set below (not "Emma & Lucas").
*/
(function () {
  'use strict';
  if (typeof sb === 'undefined' || typeof EV === 'undefined') return;

  /* ---------- SETTINGS ---------- */
  const BRAND_NAME = 'Ever After Events';
  const JSQR_URLS = ['https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'];
  const PDF_URLS = [
    'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.3/html2pdf.bundle.min.js',
    'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.3/dist/html2pdf.bundle.min.js'
  ];

  const $ = (s, r = document) => r.querySelector(s);
  const say = t => { if (typeof toast === 'function') toast(t); };
  const LSget = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const LSset = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  /* ---------- 5. branding ---------- */
  document.title = BRAND_NAME + ' — Admin';
  const loginName = $('.lb .script'); if (loginName) loginName.textContent = BRAND_NAME;
  const sideLogo = $('.side .logo'); if (sideLogo && sideLogo.firstChild) sideLogo.firstChild.textContent = BRAND_NAME;

  /* ---------- 1. load heavy tools only when needed ---------- */
  function loadLib(urls) {
    return new Promise((resolve, reject) => {
      const list = [].concat(urls);
      (function next() {
        const u = list.shift();
        if (!u) return reject(new Error('Could not load a required tool. Check your internet or ad-blocker.'));
        const s = document.createElement('script');
        const t = setTimeout(() => { s.remove(); next(); }, 20000);
        s.src = u;
        s.onload = () => { clearTimeout(t); resolve(); };
        s.onerror = () => { clearTimeout(t); s.remove(); next(); };
        document.head.appendChild(s);
      })();
    });
  }

  // PDF tool: loads the first time someone clicks "Download PDF"
  const dl = $('#invoiceDownload');
  if (dl && typeof dl.onclick === 'function') {
    const oldDl = dl.onclick;
    dl.onclick = async function () {
      if (typeof window.html2pdf !== 'function') {
        dl.disabled = true; dl.textContent = 'Loading PDF tool…';
        try { await loadLib(PDF_URLS); } catch (e) { /* the old handler falls back to the print dialog */ }
        dl.disabled = false; dl.textContent = 'Download PDF';
      }
      return oldDl.call(this);
    };
  }

  // Prepare the QR camera tool in the background and ensure it is ready on demand.
  if (typeof window.startCam === 'function') {
    const oldStart = window.startCam;
    let jsqrReady = false;
    let jsqrLoading = null;
    function ensureJsqr() {
      if (jsqrReady) return Promise.resolve();
      if (!jsqrLoading) {
        jsqrLoading = loadLib(JSQR_URLS).then(() => {
          if (typeof window.jsQR !== 'function' || window.jsQR === window.__jsqrStub) throw new Error('QR scanner did not initialize.');
          jsqrReady = true;
          if (typeof window.__gatePrecache === 'function') setTimeout(window.__gatePrecache, 500);
        }).finally(() => { jsqrLoading = null; });
      }
      return jsqrLoading;
    }

    // Load while the dashboard is online so camera scanning can continue if
    // the connection drops after the gate has been opened.
    if (navigator.onLine) {
      ensureJsqr().catch(e => console.warn('QR scanner could not be prepared for offline use:', e));
    }
    window.startCam = async function () {
      if (!jsqrReady) {
        try { await ensureJsqr(); }
        catch (e) {
          if (!('BarcodeDetector' in window)) {            // nothing on this phone can read a QR: say so, do not fail silently
            say('The QR reader is not loaded. Connect once, reload this page, or type the pass code.');
            return;
          }
        }
      }
      return oldStart.apply(this, arguments);
    };
  }

  /* ---------- 2. gate keeps working offline ---------- */
  (function offlineGate() {
    const QK = 'gate-queue-v1';
    const FAST_MS = 4000;       // online: how long one check may take before we treat the network as down
    const PROBE_MS = 8000;      // how often we try to sync / test the connection while offline
    const UNKNOWN_MS = 3000;    // offline + code not on this phone: one short online try

    const queue = () => { try { const a = JSON.parse(LSget(QK) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    const saveQueue = a => LSset(QK, JSON.stringify(a));
    const keyOf = x => x.ev + '|' + x.code;
    const AUTH_RE = /jwt|expired|not authenticated|invalid claim|permission denied|unauthori[sz]ed/i;
    const isNet = e => !!e && (e.name === 'AbortError' ||
      (!e.code && /fetch|network|abort|load failed|timed? ?out|offline/i.test(String(e.message || ''))));
    const isAuth = e => !!e && (e.code === 'PGRST301' || e.status === 401 || AUTH_RE.test(String(e.message || '')));
    const origRpc = sb.rpc.bind(sb);

    let down = false;            // true after a network failure: scans are answered at once from this phone
    let timer = null, flushing = false;

    const findGuest = (code, ev) => {
      if (typeof R === 'undefined' || !EV || String(EV.id) !== String(ev)) return null;
      const c = String(code || '').toUpperCase();
      return R.find(r => String(r.ticket_code || '').toUpperCase() === c) || null;
    };

    function banner() {
      const host = $('#gStats'); if (!host) return;
      let b = $('#gQueue');
      if (!b) {
        b = document.createElement('div'); b.id = 'gQueue'; b.className = 'muted';
        b.style.cssText = 'margin-bottom:12px;font-weight:600;color:var(--warn)';
        host.before(b);
      }
      const n = queue().length;
      if (n) b.textContent = `Offline mode: ${n} check-in${n > 1 ? 's' : ''} waiting to sync. Keep this page open.`;
      else if (down || (typeof OFFLINE !== 'undefined' && OFFLINE)) {
        const t = EV && +LSget('gate-snap-time-' + EV.id);
        b.textContent = 'Offline mode: scans are answered from this phone' + (t ? ' (guest list saved at ' + new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ')' : '') + ' and will sync when the internet returns. Keep this page open.';
      }
      else b.textContent = '';
    }

    // Passes the server says were already used by someone else when we synced = possible double entry
    const DK = 'gate-dups-v1';
    const dups = () => { try { const a = JSON.parse(LSget(DK) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    function renderDups() {
      const host = $('#gStats'); if (!host) return;
      let b = $('#gDups'); const list = dups();
      if (!list.length) { if (b) b.remove(); return; }
      if (!b) {
        b = document.createElement('div'); b.id = 'gDups';
        b.style.cssText = 'margin-bottom:12px;padding:12px 14px;border-radius:12px;background:rgba(209,46,95,.12);color:var(--bad);font-size:.8rem';
        host.before(b);
      }
      b.textContent = '';
      const h = document.createElement('b');
      h.textContent = 'Possible double entry (scanned on two phones while offline): ';
      b.appendChild(h);
      b.appendChild(document.createTextNode(list.map(d => d.name + ' (' + d.code + ')').join(', ') + ' '));
      const x = document.createElement('button');
      x.type = 'button'; x.textContent = 'Dismiss'; x.style.cssText = 'text-decoration:underline;margin-left:8px';
      x.onclick = () => { LSset(DK, '[]'); renderDups(); };
      b.appendChild(x);
    }
    function addDup(item, r) {
      const a = dups();
      if (a.some(d => d.code === item.code)) return;
      a.push({ name: r.guest_name || item.code, code: item.code });
      LSset(DK, JSON.stringify(a)); renderDups();
    }

    function setDown(v) {
      if (down === v) return;
      down = v;
      if (v) startTimer();
      banner();
    }

    // Put waiting check-ins back on the guest list after any reload of the data
    function applyQueue() {
      if (typeof R === 'undefined' || !EV) return;
      queue().forEach(x => {
        if (String(x.ev) !== String(EV.id)) return;
        const g = findGuest(x.code, x.ev);
        if (g && !g.checked_in) { g.checked_in = true; g.checked_in_at = x.at; }
      });
    }

    // Answer from the guest list already on this phone
    function offlineAnswer(code, ev) {
      const c = String(code || '').toUpperCase();
      const g = findGuest(c, ev);
      if (!g) return null;                                   // unknown code: never guess
      const n = 1 + (+g.plus_ones || 0);
      if (g.status !== 'attending') return { res: 'declined', guest_name: g.name, guests: n, scanned_at: null };
      if (g.checked_in) return { res: 'used', guest_name: g.name, guests: n, scanned_at: g.checked_in_at || new Date().toISOString() };
      const at = new Date().toISOString();
      const a = queue(); a.push({ code: c, ev: String(ev), at });
      if (!saveQueue(a)) return { res: 'offline_error' };
      g.checked_in = true; g.checked_in_at = at;
      if (typeof gateStats === 'function') gateStats();
      banner(); startTimer();
      return { res: 'valid', guest_name: g.name, guests: n, scanned_at: at };
    }

    function oneCheck(item, ms) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
      return origRpc('check_in', { code: item.code, p_event: item.ev }).abortSignal(ctl.signal)
        .then(r => r, e => ({ data: null, error: { name: e && e.name, message: e && e.message } }))
        .finally(() => clearTimeout(t));
    }

    // Is the internet back? (used when nothing is waiting to sync)
    async function probe() {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), FAST_MS);
      try {
        const r = await origRpc('my_events').abortSignal(ctl.signal);
        if (!r.error || !isNet(r.error)) setDown(false);
      } catch (e) { /* still offline */ }
      finally { clearTimeout(t); }
    }

    async function flush() {
      if (flushing) return;
      const a = queue();
      if (!a.length) {
        if (down) await probe();
        if (!down && !queue().length && timer) { clearInterval(timer); timer = null; }
        banner(); return;
      }
      flushing = true;
      let ok = 0, dup = 0, bad = 0, authProblem = false;
      const processed = new Set();
      try {
        for (let i = 0; i < a.length; i++) {
          const res = await oneCheck(a[i], 6000);
          if (res.error) {
            if (isNet(res.error)) { setDown(true); break; }               // still offline: keep everything
            if (isAuth(res.error)) { authProblem = true; break; }         // login expired: keep everything
            bad++; processed.add(keyOf(a[i])); revertLocal(a[i]); continue;
          }
          setDown(false);
          const r = res.data && res.data[0];
          processed.add(keyOf(a[i]));
          if (r && r.res === 'valid') ok++;
          else if (r && r.res === 'used') {
            dup++;
            const gap = Math.abs(Date.parse(r.scanned_at) - Date.parse(a[i].at));
            if (!(gap < 20000)) addDup(a[i], r);       // recorded long before/after our scan: another phone got there too
          }
          else { bad++; revertLocal(a[i]); }
        }
      } finally {
        // re-read the queue: scans taken while we were syncing must not be lost
        saveQueue(queue().filter(x => !processed.has(keyOf(x))));
        flushing = false;
      }
      banner();
      if (authProblem) say('Sign in again to sync ' + queue().length + ' waiting check-in(s). They are still saved on this phone.');
      else if (ok || dup || bad) say(`Synced: ${ok} saved${dup ? ', ' + dup + ' already recorded' : ''}${bad ? ', ' + bad + ' rejected by the server' : ''}`);
      if (!queue().length && !down && timer) { clearInterval(timer); timer = null; }
      if (ok || dup || bad) { try { if (typeof load === 'function') load(); } catch (e) { /* ignore */ } }
    }

    // the server refused it, so this phone must not keep showing the guest as arrived
    function revertLocal(item) {
      const g = findGuest(item.code, item.ev);
      if (g) { g.checked_in = false; g.checked_in_at = null; }
      if (typeof gateStats === 'function') gateStats();
    }

    function startTimer() { if (!timer) timer = setInterval(flush, PROBE_MS); }

    // Every call to the check_in function goes through here
    sb.rpc = function (name, args, opts) {
      if (name === 'guest_seat' && down) return Promise.resolve({ data: null, error: { message: 'offline' } });
      if (name !== 'check_in') return origRpc(name, args, opts);
      const run = async sig => {
        const code = args && args.code, ev = args && args.p_event;
        let res;
        const offlineNow = down || navigator.onLine === false || (typeof OFFLINE !== 'undefined' && OFFLINE);
        if (offlineNow && findGuest(code, ev)) {
          res = { data: null, error: { name: 'AbortError', message: 'offline' } };   // answer at once from this phone
        } else {
          const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), offlineNow ? UNKNOWN_MS : FAST_MS);
          if (sig) { if (sig.aborted) ctl.abort(); else sig.addEventListener('abort', () => ctl.abort()); }
          try { res = await origRpc(name, args, opts).abortSignal(ctl.signal); }
          catch (e) { res = { data: null, error: { name: e && e.name, message: e && e.message } }; }
          finally { clearTimeout(t); }
          if (!res.error || !isNet(res.error)) setDown(false);       // the server answered: we are online
        }
        if (res.error && isNet(res.error)) {
          setDown(true);
          const a = offlineAnswer(code, ev);
          if (a) return { data: [a], error: null };
          const have = typeof R !== 'undefined' && Array.isArray(R) && R.length;
          return { data: null, error: { name: 'OfflineError', message: have
            ? 'No internet, and this phone does not know that pass. Check the code, or connect and try again.'
            : 'No internet and no guest list saved on this phone. Connect once, reload this page, open the Gate tab, then try again.' } };
        }
        return res;
      };
      return { abortSignal: sig => run(sig), then: (a, b) => run().then(a, b) };
    };

    // keep waiting check-ins visible after the dashboard reloads or redraws its data
    if (typeof window.render === 'function') {
      const baseRender = window.render;
      window.render = function () { applyQueue(); return baseRender.apply(this, arguments); };
    }
    if (typeof window.gateStats === 'function') {
      const baseStats = window.gateStats;
      window.gateStats = function () { applyQueue(); return baseStats.apply(this, arguments); };
    }

    // "Undo last check-in" also works for a check-in that is still waiting on this phone
    const undoBtn = $('#gUndo');
    if (undoBtn && typeof undoBtn.onclick === 'function') {
      const oldUndo = undoBtn.onclick;
      undoBtn.onclick = function () {
        const code = typeof lastChecked !== 'undefined' ? lastChecked : null;
        if (code && EV) {
          const q = queue(), idx = q.findIndex(x => x.code === code && String(x.ev) === String(EV.id));
          if (idx >= 0) {
            const item = q.splice(idx, 1)[0];
            saveQueue(q);
            revertLocal(item);
            lastChecked = null; lastCode = '';
            undoBtn.hidden = true;
            const res = $('#gRes');
            if (res) { res.className = 'gres idle'; res.innerHTML = '<b>Ready</b><span>Scan a guest\'s QR code</span>'; }
            banner(); say('Check-in undone');
            return;
          }
        }
        return oldUndo.apply(this, arguments);
      };
    }

    window.addEventListener('online', () => { setDown(false); flush(); });
    window.addEventListener('offline', () => setDown(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && (queue().length || down)) flush(); });
    // Green/red line on the Gate tab: is THIS phone ready to scan with no internet?
    function ready() {
      const host = $('#gStats'); if (!host) return;
      let b = $('#gReady');
      if (!b) {
        b = document.createElement('div'); b.id = 'gReady';
        b.style.cssText = 'margin-bottom:12px;padding:10px 14px;border-radius:12px;font-size:.78rem;font-weight:600';
        host.before(b);
      }
      const n = typeof R !== 'undefined' && Array.isArray(R) ? R.length : 0;
      const t = EV && +LSget('gate-snap-time-' + EV.id);
      const sw = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
      const scan = ('BarcodeDetector' in window) || (typeof window.jsQR === 'function' && window.jsQR !== window.__jsqrStub);
      const bad = [];
      if (!n) bad.push('no guest list loaded');
      if (!t) bad.push('guest list not saved on this phone yet');
      if (!sw) bad.push('page not saved for offline (reload once while online)');
      if (!scan) bad.push('QR reader not loaded (open the camera once while online)');
      if (!bad.length) {
        b.style.background = 'rgba(31,157,107,.14)'; b.style.color = 'var(--ok)';
        b.textContent = '\u2713 Ready for offline: ' + n + ' guests saved at ' + new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      } else {
        b.style.background = 'rgba(209,46,95,.12)'; b.style.color = 'var(--bad)';
        b.textContent = '\u26A0 NOT ready for offline: ' + bad.join('; ');
      }
    }
    ready(); setInterval(ready, 4000);
    renderDups();
    if (queue().length) { applyQueue(); banner(); startTimer(); flush(); }
    if (typeof OFFLINE !== 'undefined' && OFFLINE) { setDown(true); }
  })();

  /* ---------- 2b. the page opens with no internet (service worker) ---------- */
  (function offlinePage() {
    if (!('serviceWorker' in navigator)) return;
    if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
    const send = () => {
      const urls = [location.href.split('#')[0]].concat(performance.getEntriesByType('resource').map(r => r.name))
        .filter(u => /^https?:/.test(u) && !/fonts\.gstatic\.com|\.supabase\.(co|in)/.test(u));
      navigator.serviceWorker.ready.then(r => { if (r.active) r.active.postMessage({ type: 'precache', urls }); }).catch(() => {});
    };
    window.__gatePrecache = send;
    navigator.serviceWorker.register('sw.js?v=10').then(() => {
      const go = () => setTimeout(send, 2500);
      if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
    }).catch(e => console.warn('Offline page support not started:', e));
  })();

  /* ---------- 3. invoices backed up in Supabase ---------- */
  (function invoiceBackup() {
    const baseWrite = window.invoiceWrite;
    if (typeof baseWrite !== 'function' || typeof invoiceStorageKey !== 'function') return;
    let warned = false;

    async function push(kind, value, ev) {
      if (!ev) return;
      try {
        const { error } = await sb.from('event_invoices')
          .upsert({ event_id: ev, kind, data: value, updated_at: new Date().toISOString() }, { onConflict: 'event_id,kind' });
        if (error && !warned) {
          warned = true;
          say(/relation|schema cache|does not exist/i.test(error.message)
            ? 'Saved on this device only. Run invoices-table.sql in Supabase to back invoices up.'
            : 'Could not back invoices up online: ' + error.message);
        }
      } catch (e) { /* offline: stays on this device */ }
    }

    window.invoiceWrite = function (kind, value) {
      const ok = baseWrite(kind, value);
      if (ok && EV && (kind === 'invoices' || kind === 'profile')) push(kind, value, EV.id);
      return ok;
    };

    async function syncDown() {
      const ev = EV && EV.id; if (!ev) return;
      try {
        const { data, error } = await sb.from('event_invoices').select('kind,data').eq('event_id', ev);
        if (error || !EV || EV.id !== ev) return;           // table missing or event changed: keep local copy
        const have = new Set();
        (data || []).forEach(r => { have.add(r.kind); LSset(invoiceStorageKey(r.kind), JSON.stringify(r.data)); });
        ['invoices', 'profile'].forEach(kind => {           // first time: upload what this device already has
          if (have.has(kind)) return;
          const raw = LSget(invoiceStorageKey(kind));
          if (raw) { try { push(kind, JSON.parse(raw), ev); } catch (e) { /* ignore */ } }
        });
        if (typeof renderInvoices === 'function') renderInvoices();
      } catch (e) { /* offline */ }
    }

    const baseApply = window.applyEvent;
    if (typeof baseApply === 'function') {
      window.applyEvent = function () { baseApply.apply(this, arguments); syncDown(); };
    }
    if (EV) syncDown();                                      // the event may already be selected before this file loaded
    const nav = $('.nav[data-v="invoices"]'); if (nav) nav.addEventListener('click', syncDown);

    // "Start afresh" with the invoices box ticked must also clear the online copy
    const go = $('#rsGo');
    if (go) go.addEventListener('click', () => {
      const box = $('#rsInv');
      if (box && box.checked && EV) sb.from('event_invoices').delete().eq('event_id', EV.id).then(() => {}, () => {});
    });
  })();

  /* ---------- 4. invoice rounding ---------- */
  window.invoiceTotals = function (items, discount, vat) {
    const r = n => Math.round(((+n || 0) + Number.EPSILON) * 100) / 100;
    const subtotal = r(items.reduce((s, i) => s + r(i.quantity * i.rate), 0));
    const disc = r(Math.min(subtotal, Math.max(0, +discount || 0)));
    const taxable = r(subtotal - disc);
    const tax = r(taxable * Math.max(0, +vat || 0) / 100);
    return { subtotal, discount: disc, taxable, tax, total: r(taxable + tax) };
  };
})();