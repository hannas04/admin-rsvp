/* table-cards-module.js : table QR cards, print sheets and designer exports */
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;
  const FIND_PAGE = 'https://hannas04.github.io/find-seats/';
  const ZIP_URLS = ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'];
  const PDF_URLS = ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'];
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  let tables = [], set = { wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, busy = false, sig = '';
  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
  }
  const tl = t => t.name || 'Table ' + t.no;
  const sideName = s => s === 'groom' ? set.groom_label + "'s side" : s === 'bride' ? set.bride_label + "'s side" : '';
  const link = t => FIND_PAGE + '?e=' + encodeURIComponent(evo().slug) + '&t=' + encodeURIComponent(t.id);
  const pause = () => new Promise(r => setTimeout(r));
  const toBlob = c => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Picture failed')), 'image/png'));
  const fileOf = t => {
    const safeName = tl(t).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 30);
    return 'table-' + String(t.no).padStart(3, '0') + (safeName ? '-' + safeName : '');
  };

  const btn = document.createElement('button');
  btn.className = 'nav'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h7v7h-7z"/></svg>Table cards';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-tcards'; sec.hidden = true;
  sec.innerHTML = `<div class="bar"><div><h2>Table cards</h2><span class="muted" id="tcEv"></span></div>
    <button class="btn btn-line btn-sm" id="tcRef" type="button">Refresh</button></div>
    <p class="muted" id="tcMsg" role="status" style="margin-bottom:12px;font-weight:600"></p>
    <div class="box"><p class="muted">One QR card per table. Each QR points to its own table, with the table name beneath it. Tables come from the Table names and Seating tabs.</p>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin:12px 0;align-items:flex-end">
        <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="tcSeats" checked> Show number of seats</label>
        <label class="muted">Cards per page (print sheet)<select class="in" id="tcPer" style="width:auto"><option value="2">2 (large)</option><option value="4" selected>4</option><option value="6">6 (small)</option></select></label></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px">
        <label class="muted">QR opens<select class="in" id="tcMode" style="width:auto"><option value="find">Seat finder link (table + seat)</option><option value="food">Food seat code (from Waiters tab)</option></select></label>
        <button class="btn btn-acc" id="tcSeatPdf" type="button">Download ALL SEATS as ZIP (1 picture per seat)</button>
        <button class="btn btn-acc" id="tcPdf" type="button">Download ALL as PDF (1 table per page)</button>
        <button class="btn btn-line" id="tcPrint" type="button">Print sheet (several per page)</button>
        <button class="btn btn-line" id="tcZip" type="button">Designer ZIP (one PNG per table)</button></div></div>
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
    $('#tcList').innerHTML = tables.length ? '<div class="tw"><table style="min-width:0"><thead><tr><th>Table</th><th>Side</th><th>Seats</th><th></th></tr></thead><tbody>' +
      tables.map(t => `<tr><td><b>${E(tl(t))}</b></td><td class="muted">${E(sideName(t.side))}</td><td>${E(t.seats)}</td>
        <td><button class="btn btn-line btn-sm" type="button" data-one="${E(t.id)}">PDF</button> <button class="btn btn-line btn-sm" type="button" data-png="${E(t.id)}">PNG</button></td></tr>`).join('') +
      '</tbody></table></div>' : 'No tables yet. Add them in the Table names tab.';
  }
  async function load(quiet) {
    const ev = evo();
    if (!ev) { tables = []; sig = ''; paint(); return msg('Select an event first.'); }
    $('#tcEv').textContent = 'For ' + ev.title;
    if (!quiet) msg('Loading...');
    try {
      const { data, error } = await sb.rpc('seating_load', { p_event: ev.id });
      if (error) throw new Error(error.message);
      if (!data) throw new Error('No table data was returned.');
      if (!evo() || String(evo().id) !== String(ev.id)) return;
      set = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, data.settings || {});
      const next = (data.tables || []).slice().sort((a, b) => a.no - b.no);
      const nextSig = JSON.stringify([next.map(t => [t.id, t.name, t.seats, t.side]), set]);
      tables = next;
      if (nextSig !== sig) { sig = nextSig; paint(); }
      if (!quiet) msg('');
    } catch (e) {
      if (!evo() || String(evo().id) !== String(ev.id)) return;
      msg('Could not load tables: ' + (e.message || e));
    }
  }
  $('#tcRef').onclick = () => load();
  const evSel = document.getElementById('evSel');
  if (evSel) evSel.addEventListener('change', () => { tables = []; sig = ''; if (!sec.hidden) load(); else paint(); });
  setInterval(() => { if (!sec.hidden && !document.hidden && !busy) load(true); }, 10000);

  /* ---- print sheet ---- */
  $('#tcPrint').onclick = () => {
    if (!evo() || !tables.length) return msg('No tables to print.');
    if (typeof qrcode !== 'function') return msg('The QR tool did not load. Reload the page.');
    const w = window.open('', '_blank'); if (!w) return msg('Allow pop-ups, then try again.');
    const per = +$('#tcPer').value, cols = per === 6 ? 2 : per === 4 ? 2 : 1, showSeats = $('#tcSeats').checked;
    const qrMm = per === 2 ? 90 : per === 4 ? 62 : 50, nameSize = per === 2 ? 30 : per === 4 ? 22 : 17;
    const cards = tables.map(t => {
      const q = qrcode(0, 'M'); q.addData(link(t)); q.make();
      return `<div class="c"><div class="ev">${E(evo().title)}</div><img src="${q.createDataURL(6, 4)}" alt="" style="width:${qrMm}mm;height:${qrMm}mm">
        <div class="nm" style="font-size:${nameSize}px">${E(tl(t))}</div>${t.side && set.wedding ? `<div class="sd">${E(sideName(t.side))}</div>` : ''}${showSeats ? `<div class="sd">${t.seats} seats</div>` : ''}</div>`;
    }).join('');
    const rows = per === 2 ? 2 : per === 4 ? 2 : 3;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Table cards</title><style>
      @page{size:A4;margin:8mm}body{margin:0;font-family:Arial,sans-serif;color:#2a1620}
      .bar{padding:10px 14px;background:#fff1f6;display:flex;gap:10px;align-items:center;justify-content:space-between}.bar button{padding:8px 16px;border:0;border-radius:99px;background:#d6407a;color:#fff;font-weight:700;cursor:pointer}
      .g{display:grid;grid-template-columns:repeat(${cols},1fr);gap:4mm;padding:4mm}
      .c{border:1.5px dashed #c9a0b3;border-radius:3mm;padding:4mm;text-align:center;break-inside:avoid;page-break-inside:avoid;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:${Math.floor(270 / rows) - 8}mm}
      .ev{font:700 11px Georgia,serif;margin-bottom:2mm}img{image-rendering:pixelated}.nm{font-family:Georgia,serif;font-weight:700;margin-top:3mm;word-break:break-word}.sd{font-size:12px;color:#8f1f4c;font-weight:700;margin-top:1mm}
      @media print{.bar{display:none}}</style></head><body><div class="bar"><span>${tables.length} table cards. Print or save as PDF.</span><button onclick="window.print()">Print / Save as PDF</button></div><div class="g">${cards}</div></body></html>`);
    w.document.close();
  };

  function loadScript(src) {
    return new Promise((ok, no) => {
      const s = document.createElement('script'), t = setTimeout(() => { s.remove(); no(new Error('timeout')); }, 15000);
      s.src = src;
      s.onload = () => { clearTimeout(t); ok(); };
      s.onerror = () => { clearTimeout(t); s.remove(); no(new Error('blocked')); };
      document.head.appendChild(s);
    });
  }
  async function need(urls, test, label) {
    if (test()) return;
    for (const u of urls) { try { await loadScript(u); if (test()) return; } catch (e) { /* try next */ } }
    throw new Error('Could not load the ' + label + ' tool. Check your internet or ad-blocker and try again.');
  }
  function ready() {
    if (!evo() || !tables.length) { msg('No tables to export.'); return false; }
    if (typeof qrcode !== 'function') { msg('The QR tool did not load. Reload the page.'); return false; }
    return true;
  }
  function setBusy(on) {
    busy = on;
    $$('#v-tcards button').forEach(b => { b.disabled = on; });
  }
  function cardPng(t, showSeats) {
    const W = 1000, H = 1250, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const q = qrcode(0, 'M'); q.addData(link(t)); q.make();
    const n = q.getModuleCount(), cell = Math.floor(760 / (n + 8)), box = cell * (n + 8), ox = (W - box) / 2, oy = 60;
    x.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(ox + (j + 4) * cell, oy + (i + 4) * cell, cell, cell);
    const name = tl(t); let fs = 110;
    x.fillStyle = '#2a1620';
    do { x.font = '700 ' + fs + 'px Georgia, serif'; fs -= 4; } while (x.measureText(name).width > W - 100 && fs > 30);
    x.fillText(name, W / 2, oy + box + 130);
    x.font = '500 40px Arial, sans-serif'; x.fillStyle = '#8f1f4c';
    let y = oy + box + 195;
    if (t.side && set.wedding) { x.fillText(sideName(t.side), W / 2, y); y += 55; }
    if (showSeats) x.fillText(t.seats + ' seats', W / 2, y);
    return c;
  }

  /* ---- PDF: one table per A4 page (all, or just one) ---- */
  async function makePdf(list, fileName) {
    if (busy || !ready()) return;
    setBusy(true);
    try {
      await need(PDF_URLS, () => window.jspdf && window.jspdf.jsPDF, 'PDF');
      const showSeats = $('#tcSeats').checked;
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      for (let i = 0; i < list.length; i++) {
        const c = cardPng(list[i], showSeats), w = 170, h = w * c.height / c.width;
        if (i) pdf.addPage();
        pdf.addImage(c.toDataURL('image/png'), 'PNG', (210 - w) / 2, (297 - h) / 2, w, h, undefined, 'FAST');
        c.width = c.height = 0;
        if (i % 3 === 0) { msg('Page ' + (i + 1) + ' of ' + list.length + '...'); await pause(); }
      }
      saveBlob(pdf.output('blob'), fileName);
      msg('Downloaded ' + fileName + ' (' + list.length + ' page' + (list.length === 1 ? '' : 's') + ', one table per page).');
    } catch (e) { msg('Failed: ' + (e.message || e)); }
    finally { setBusy(false); }
  }
  $('#tcPdf').onclick = () => makePdf(tables, 'table-cards-' + (evo() ? evo().slug : 'event') + '.pdf');
  /* ---- PDF: one page per seat, with its own QR and table name ---- */
  const FOOD_PAGE = 'https://hannas04.github.io/food-order/';
  function seatPng(title, t, no, total, url, code) {
    const W = 700, H = 950, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    const fit = (text, weight, max, min, fam, width) => {
      let fs = max;
      do { x.font = weight + ' ' + fs + 'px ' + fam; fs -= 3; } while (x.measureText(text).width > width && fs > min);
    };
    x.fillStyle = '#8f1f4c'; fit(String(title), '700', 36, 18, 'Georgia, serif', W - 80); x.fillText(String(title), W / 2, 60);
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount(), cell = Math.max(2, Math.floor(520 / (n + 8))), box = cell * (n + 8), ox = (W - box) / 2, oy = 80;
    x.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(ox + (j + 4) * cell, oy + (i + 4) * cell, cell, cell);
    const name = tl(t);
    x.fillStyle = '#2a1620'; fit(name, '700', 90, 30, 'Georgia, serif', W - 60); x.fillText(name, W / 2, oy + box + 95);
    if (code) { x.font = '700 34px "Courier New", monospace'; x.fillStyle = '#2a1620'; x.fillText(code, W / 2, oy + box + 150); }
    return c;
  }
  $('#tcSeatPdf').onclick = async () => {
    if (busy || !ready()) return;
    const event = evo(), eventId = String(event.id), eventTables = tables.slice();
    const food = $('#tcMode').value === 'food', total = eventTables.reduce((s, t) => s + Math.max(0, Math.floor(+t.seats || 0)), 0);
    if (!total) return msg('The tables have no seats.');
    if (!confirm('Make a ZIP with ' + total + ' pictures (one per seat) for "' + event.title + '"?')) return;
    setBusy(true);
    try {
      await need(ZIP_URLS, () => window.JSZip, 'ZIP');
      if (!evo() || String(evo().id) !== eventId) throw new Error('The selected event changed. Please try again.');
      const codes = new Map();
      if (food) {
        const { data, error } = await sb.rpc('food_seats_list', { p_event: String(event.id) });
        if (error) throw new Error('Could not read seat codes: ' + error.message);
        if (!evo() || String(evo().id) !== eventId) throw new Error('The selected event changed. Please try again.');
        (Array.isArray(data) ? data : []).filter(s => !s.spare).forEach(s => {
          const id = String(s.table_id);
          if (!codes.has(id)) codes.set(id, []);
          codes.get(id).push(s);
        });
        codes.forEach(list => list.sort((a, b) => (+a.seat_no || 0) - (+b.seat_no || 0)));
        const lacking = eventTables.filter(t => (codes.get(String(t.id)) || []).length < (+t.seats || 0)).map(tl);
        if (lacking.length) throw new Error('These tables need seat codes first (Waiters tab → Create / update seat codes): ' +
          lacking.slice(0, 5).join(', ') + (lacking.length > 5 ? '...' : ''));
      }
      const zip = new JSZip(), rows = ['table,seat,link'];
      let done = 0;
      for (const t of eventTables) {
        const seats = Math.max(0, Math.floor(+t.seats || 0)), seatCodes = codes.get(String(t.id)) || [];
        const folder = zip.folder(fileOf(t));
        for (let k = 1; k <= seats; k++) {
          if (!evo() || String(evo().id) !== eventId) throw new Error('The selected event changed. ZIP generation was stopped.');
          const seat = food ? seatCodes.find(s => +s.seat_no === k) : null;
          if (food && (!seat || !seat.code)) throw new Error('Missing food seat code for ' + tl(t) + ', seat ' + k + '. Refresh seat codes in Waiters.');
          const url = food
            ? FOOD_PAGE + '?e=' + encodeURIComponent(event.slug) + '&k=' + encodeURIComponent(seat.code)
            : link(t) + '&s=' + k;
          const code = seat ? String(seat.code).replace(/^(.{5})(.*)$/, '$1-$2') : '';
          const c = seatPng(event.title, t, k, seats, url, code);
          folder.file('seat-' + String(k).padStart(2, '0') + '.png', await toBlob(c));
          rows.push(['"' + tl(t).replace(/"/g, '""') + '"', k, url].join(','));
          c.width = c.height = 0; done++;
          if (done % 5 === 0) { msg('Drawing ' + done + ' of ' + total + '...'); await pause(); }
        }
      }
      zip.file('seats.csv', rows.join('\r\n'));
      msg('Building ZIP...');
      saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }), 'seat-cards-' + event.slug + '.zip');
      msg('Downloaded seat-cards-' + event.slug + '.zip with ' + done + ' pictures, one per seat.');
    } catch (e) {
      msg('Failed: ' + (e.message || e));
    } finally {
      setBusy(false);
    }
  };
  $('#tcList').addEventListener('click', async e => {
    const one = e.target.closest('[data-one]'), png = e.target.closest('[data-png]');
    if (one) {
      const t = tables.find(x => String(x.id) === one.dataset.one);
      if (t) makePdf([t], 'table-card-' + String(t.no).padStart(3, '0') + '.pdf');
    }
    if (png && !busy && ready()) {
      const t = tables.find(x => String(x.id) === png.dataset.png);
      if (!t) return;
      setBusy(true);
      try {
        const c = cardPng(t, $('#tcSeats').checked);
        const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('The browser could not make a picture.')), 'image/png'));
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'table-card-' + String(t.no).padStart(3, '0') + '.png';
        document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
        c.width = c.height = 0;
      } catch (x) { msg('Failed: ' + (x.message || x)); }
      finally { setBusy(false); }
    }
  });
  $('#tcZip').onclick = async () => {
    if (busy || !ready()) return;
    setBusy(true);
    try {
      await need(ZIP_URLS, () => window.JSZip, 'ZIP');
      const zip = new JSZip(), showSeats = $('#tcSeats').checked, rows = ['table_no,table_name,side,seats,link'];
      for (let i = 0; i < tables.length; i++) {
        const t = tables[i], c = cardPng(t, showSeats);
        const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Picture failed')), 'image/png'));
        const safeName = tl(t).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 30);
        zip.file('table-' + String(t.no).padStart(3, '0') + (safeName ? '-' + safeName : '') + '.png', blob);
        rows.push([t.no, tl(t), sideName(t.side), t.seats, link(t)].map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','));
        c.width = c.height = 0; msg('Drawing ' + (i + 1) + ' of ' + tables.length + '...');
        await pause();
      }
      zip.file('tables.csv', rows.join('\r\n'));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'table-cards-' + evo().slug + '.zip'; a.style.display = 'none';
      document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
      msg('Downloaded ' + tables.length + ' table cards.');
    } catch (e) { msg('Failed: ' + (e.message || e)); }
    finally { setBusy(false); }
  };
})();