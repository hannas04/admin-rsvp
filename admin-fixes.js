/* admin-fixes.js
   Load this LAST in index.html (after whatsapp-send.js):
       <script src="admin-fixes.js?v=5"></script>

   What it does
   1. Loads the PDF tool and the QR-camera tool only when they are first needed (faster start).
   2. Gate works with a weak or lost connection: check-ins are saved on the phone and synced later.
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
          if (typeof window.jsQR !== 'function') throw new Error('QR scanner did not initialize.');
          jsqrReady = true;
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
        catch (e) { say('Offline QR reader is not ready. If the camera does not scan, type the pass code.'); }
      }
      return oldStart.apply(this, arguments);
    };
  }

  /* ---------- 2. gate keeps working offline ---------- */
  (function offlineGate() {
    const QK = 'gate-queue-v1';
    const queue = () => { try { const a = JSON.parse(LSget(QK) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    const saveQueue = a => LSset(QK, JSON.stringify(a));
    const isNet = e => !!e && (e.name === 'AbortError' ||
      (!e.code && /fetch|network|abort|load failed|timed? ?out|offline/i.test(String(e.message || ''))));
    const origRpc = sb.rpc.bind(sb);
    let timer = null, flushing = false;

    function banner() {
      const host = $('#gStats'); if (!host) return;
      let b = $('#gQueue');
      if (!b) {
        b = document.createElement('div'); b.id = 'gQueue'; b.className = 'muted';
        b.style.cssText = 'margin-bottom:12px;font-weight:600;color:var(--warn)';
        host.before(b);
      }
      const n = queue().length;
      b.textContent = n ? `Offline mode: ${n} check-in${n > 1 ? 's' : ''} waiting to sync. Keep this page open.` : '';
    }

    // Answer from the guest list already on this phone
    function offlineAnswer(code, ev) {
      const c = String(code || '').toUpperCase();
      if (typeof R === 'undefined' || !EV || String(EV.id) !== String(ev)) return null;
      const g = R.find(r => String(r.ticket_code || '').toUpperCase() === c);
      if (!g) return null;                                   // unknown code: show "No answer", never guess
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

    async function flush() {
      if (flushing) return;
      const a = queue();
      if (!a.length) { banner(); return; }
      flushing = true;
      let ok = 0, dup = 0, bad = 0; const keep = [];
      for (let i = 0; i < a.length; i++) {
        let res;
        try {
          const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
          res = await origRpc('check_in', { code: a[i].code, p_event: a[i].ev }).abortSignal(ctl.signal);
          clearTimeout(t);
        } catch (e) { res = { error: { name: 'AbortError' } }; }
        if (res.error) { if (isNet(res.error)) { keep.push(...a.slice(i)); break; } bad++; continue; }
        const r = res.data && res.data[0];
        if (r && r.res === 'valid') ok++; else dup++;
      }
      saveQueue(keep); flushing = false; banner();
      if (ok || dup || bad) say(`Synced: ${ok} saved${dup ? ', ' + dup + ' already recorded' : ''}${bad ? ', ' + bad + ' could not be saved' : ''}`);
      if (!keep.length && timer) { clearInterval(timer); timer = null; }
      if (ok || dup) { try { if (typeof load === 'function') load(); } catch (e) { /* ignore */ } }
    }
    function startTimer() { if (!timer) timer = setInterval(flush, 15000); }

    // Every call to the check_in function goes through here
    sb.rpc = function (name, args, opts) {
      if (name !== 'check_in') return origRpc(name, args, opts);
      const run = async sig => {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
        if (sig) { if (sig.aborted) ctl.abort(); else sig.addEventListener('abort', () => ctl.abort()); }
        let res;
        try {
          res = navigator.onLine === false
            ? { data: null, error: { name: 'AbortError', message: 'offline' } }
            : await origRpc(name, args, opts).abortSignal(ctl.signal);
        } catch (e) { res = { data: null, error: { name: e && e.name, message: e && e.message } }; }
        finally { clearTimeout(t); }
        if (res.error && isNet(res.error)) {
          const a = offlineAnswer(args && args.code, args && args.p_event);
          if (a) return { data: [a], error: null };
        }
        return res;
      };
      return { abortSignal: sig => run(sig), then: (a, b) => run().then(a, b) };
    };

    window.addEventListener('online', flush);
    if (queue().length) { banner(); startTimer(); flush(); }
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