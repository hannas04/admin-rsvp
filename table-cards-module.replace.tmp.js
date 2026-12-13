/* table-cards-module.js : one gate pass per seat, named after the table */
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;
  const ZIP_URLS = ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'];
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  let tables = [], set = { wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, busy = false, sig = '';
  const tl = t => t.name || 'Table ' + t.no;
  const sideName = s => s === 'groom' ? set.groom_label + "'s side" : s === 'bride' ? set.bride_label + "'s side" : '';
  const pause = () => new Promise(r => setTimeout(r));

  const btn = document.createElement('button');
  btn.className = 'nav'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h7v7h-7z"/></svg>Table cards';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-tcards'; sec.hidden = true;
  sec.innerHTML = `<div class="bar"><div><h2>Table cards</h2><span class="muted" id="tcEv"></span></div>
    <button class="btn btn-line btn-sm" id="tcRef" type="button">Refresh</button></div>
    <p class="muted" id="tcMsg" role="status" style="margin-bottom:12px;font-weight:600"></p>
    <div class="box"><p class="muted">One gate pass for every seat. Each pass admits 1 person, shows the table name at the gate, and has the table name and code printed under the QR. Tables come from the Table names tab.</p>
      <div style="margin-top:12px"><button class="btn btn-acc" id="tcGate" type="button">Create gate passes for ALL tables + download ZIP</button></div></div>
    <div class="box" style="margin-top:14px"><h3>Tables</h3><div id="tcList" class="muted">Loading...</div></div>`;
  main.appendChild(sec);

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    load();
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
  const msg = t => { $('#tcMsg').textContent = t || ''; };

  function paint() {
    const seats = tables.reduce((s, t) => s + (+t.seats || 0), 0);
    $('#tcList').innerHTML = tables.length ? '<p style="margin-bottom:10px;font-weight:600">' + tables.length + ' tables \u00b7 ' + seats + ' passes will be made</p><div class="tw"><table style="min-width:0"><thead><tr><th>Table</th><th>Side</th><th>Seats</th></tr></thead><tbody>' +
      tables.map(t => `<tr><td><b>${E(tl(t))}</b></td><td class="muted">${E(sideName(t.side))}</td><td>${t.seats}</td></tr>`).join('') + '</tbody></table></div>' : 'No tables yet. Add them in the Table names tab.';
  }
  async function load(quiet) {
    const ev = evo(); if (!ev) return msg('Select an event first.');
    $('#tcEv').textContent = 'For ' + ev.title;
    if (!quiet) msg('Loading...');
    const { data, error } = await sb.rpc('seating_load', { p_event: ev.id });
    if (error) return msg(error.message);
    if (!evo() || evo().id !== ev.id) return;
    set = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, data.settings || {});
    const next = (data.tables || []).slice().sort((a, b) => a.no - b.no);
    const s = JSON.stringify([next.map(t => [t.id, t.name, t.seats, t.side]), set]);
    tables = next;
    if (s !== sig) { sig = s; paint(); }
    if (!quiet) msg('');
  }
  $('#tcRef').onclick = () => load();
  const evSel = document.getElementById('evSel');
  if (evSel) evSel.addEventListener('change', () => { tables = []; sig = ''; if (!sec.hidden) load(); });
  setInterval(() => { if (!sec.hidden && !document.hidden && !busy) load(true); }, 10000);

  /* ---- helpers ---- */
  const toBlob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('The browser could not make the picture.')), 'image/png'));
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
  }
  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); const t = setTimeout(() => { s.remove(); no(); }, 15000); s.src = src; s.onload = () => { clearTimeout(t); ok(); }; s.onerror = () => { clearTimeout(t); s.remove(); no(); }; document.head.appendChild(s); });
  }
  async function needZip() {
    if (window.JSZip) return;
    for (const u of ZIP_URLS) { try { await loadScript(u); if (window.JSZip) return; } catch (e) { /* next */ } }
    throw new Error('Could not load the ZIP tool. Check your internet or ad-blocker and try again.');
  }
  const fileOf = t => String(t.no).padStart(3, '0') + '-' + tl(t).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 30);
  const slugOf = t => ('T' + t.no + '-' + String(t.name || 'TABLE').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')).slice(0, 20).replace(/-+$/, '');
  async function batchRows(ev, cols) {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('rsvps').select(cols).eq('event_id', ev).eq('source', 'batch').order('batch_label').order('card_no').range(from, from + 999);
      if (error) throw new Error(error.message);
      all.push(...data); if (data.length < 1000) break;
    }
    return all;
  }
  function passPng(t, code) {
    const W = 800, H = 1000, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const fit = (text, wt, max, min, fam, width) => { let fs = max; do { x.font = wt + ' ' + fs + 'px ' + fam; fs -= 3; } while (x.measureText(text).width > width && fs > min); };
    const q = qrcode(0, 'M'); q.addData(code); q.make();
    const n = q.getModuleCount(), cell = Math.max(4, Math.floor(720 / (n + 8))), box = cell * (n + 8), ox = (W - box) / 2, oy = 20;
    x.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(ox + (j + 4) * cell, oy + (i + 4) * cell, cell, cell);
    const name = tl(t);
    x.fillStyle = '#000'; fit(name, '700', 90, 30, 'Georgia, serif', W - 60); x.fillText(name, W / 2, oy + box + 90);
    x.font = '700 60px "Courier New", monospace'; x.fillText(code, W / 2, oy + box + 170);
    return c;
  }

  /* ---- the one button: 1 gate pass per seat, named after the table and seated there ---- */
  $('#tcGate').onclick = async () => {
    if (busy) return;
    if (!evo() || !tables.length) return msg('No tables yet. Add them in the Table names tab.');
    if (typeof qrcode !== 'function') return msg('The QR tool did not load. Reload the page.');
    const ev = evo().id, total = tables.reduce((s, t) => s + (+t.seats || 0), 0);
    if (!total) return msg('The tables have no seats.');
    if (!confirm('Create ' + total + ' gate passes (1 per seat) for "' + evo().title + '", named after each table and seated there?\nTables that already have passes are skipped.')) return;
    busy = true; $$('#v-tcards button').forEach(b => { b.disabled = true; });
    try {
      let rows = await batchRows(ev, 'batch_label');
      const have = new Set(rows.map(r => r.batch_label));
      let made = 0;
      for (const t of tables) {
        const label = slugOf(t); if (have.has(label)) continue;
        msg('Creating passes for ' + tl(t) + '...');
        const r1 = await sb.rpc('create_card_batch', { p_event: ev, p_count: +t.seats, p_admits: 1, p_label: label });
        if (r1.error) throw new Error(tl(t) + ': ' + r1.error.message);
        const mine = (await batchRows(ev, 'id,batch_label')).filter(r => r.batch_label === label);
        for (let i = 0; i < mine.length; i += 100) {
          const r2 = await sb.rpc('seat_assign', { p_event: ev, p_rows: mine.slice(i, i + 100).map(r => ({ id: r.id, table_id: t.id })) });
          if (r2.error) throw new Error('Seating ' + tl(t) + ': ' + r2.error.message);
        }
        for (let i = 0; i < mine.length; i += 8) {
          const res = await Promise.all(mine.slice(i, i + 8).map(r => sb.rpc('card_set_name', { p_event: ev, p_id: String(r.id), p_name: tl(t).slice(0, 60) })));
          const bad = res.find(r => r.error); if (bad) throw new Error('Naming ' + tl(t) + ': ' + bad.error.message);
        }
        made++;
      }
      msg('Passes ready (' + made + ' new tables). Building ZIP...');
      await needZip();
      rows = await batchRows(ev, 'ticket_code,card_no,table_id,batch_label');
      const byTable = new Map(tables.map(t => [String(t.id), t])), zip = new JSZip(), csv = ['table,seat,code'];
      const count = {}; let done = 0;
      for (const r of rows) {
        const t = byTable.get(String(r.table_id)); if (!t) continue;
        const k = count[t.id] = (count[t.id] || 0) + 1;
        const c = passPng(t, r.ticket_code);
        zip.file(fileOf(t) + '-seat-' + String(k).padStart(2, '0') + '.png', await toBlob(c));
        csv.push(['"' + tl(t).replace(/"/g, '""') + '"', k, r.ticket_code].join(','));
        c.width = c.height = 0; done++;
        if (done % 5 === 0) { msg('Drawing ' + done + ' passes...'); await pause(); }
      }
      zip.file('passes.csv', csv.join('\r\n'));
      saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }), 'table-gate-passes-' + evo().slug + '.zip');
      msg('Downloaded table-gate-passes-' + evo().slug + '.zip with ' + done + ' passes.');
      if (typeof load === 'function' && window.load) window.load(true);
    } catch (e) { msg('Failed: ' + (e.message || e)); }
    finally { busy = false; $$('#v-tcards button').forEach(b => { b.disabled = false; }); }
  };

  /* gate: a link-style QR is not a pass, say so clearly */
  if (typeof window.verify === 'function' && typeof window.showRes === 'function') {
    const baseVerify = window.verify;
    window.verify = function (raw) {
      if (/HTTPS?:\/\/|FIND-SEATS|\?E=/i.test(String(raw || ''))) {
        window.showRes('invalid', 'Not a gate pass', 'This is a link, not a gate pass. Use a gate pass card.');
        return;
      }
      return baseVerify.apply(this, arguments);
    };
  }
})();
