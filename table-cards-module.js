/* table-cards-module.js : one QR card per table, family name under the QR */
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;
  const FIND_PAGE = 'https://hannas04.github.io/find-seats/';
  const JSZIP = ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'];
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  let tables = [], set = { wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, busy = false;
  const tl = t => t.name || 'Table ' + t.no;
  const sideName = s => s === 'groom' ? set.groom_label + "'s side" : s === 'bride' ? set.bride_label + "'s side" : '';
  const link = t => FIND_PAGE + '?e=' + encodeURIComponent(evo().slug) + '&t=' + encodeURIComponent(t.id);

  const btn = document.createElement('button');
  btn.className = 'nav'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h7v7h-7z"/></svg>Table cards';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-tcards'; sec.hidden = true;
  sec.innerHTML = `<div class="bar"><div><h2>Table cards</h2><span class="muted" id="tcEv"></span></div>
    <button class="btn btn-line btn-sm" id="tcRef" type="button">Refresh</button></div>
    <p class="muted" id="tcMsg" style="margin-bottom:12px;font-weight:600"></p>
    <div class="box"><p class="muted">One QR card per table, with the table name under the QR. Tables come from the Table names / Seating tabs.</p>
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin:12px 0">
        <label class="muted">Cards per page<select class="in" id="tcPer" style="width:auto"><option value="2">2 (large)</option><option value="4" selected>4</option><option value="6">6 (small)</option></select></label>
        <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="tcSeats" checked> Show seats</label></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px">
        <button class="btn btn-acc" id="tcPrint" type="button">Print all cards (A4)</button>
        <button class="btn btn-line" id="tcZip" type="button">Download designer ZIP</button></div></div>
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

  async function load() {
    const ev = evo(); if (!ev) return msg('Select an event first.');
    $('#tcEv').textContent = 'For ' + ev.title; msg('Loading...');
    const { data, error } = await sb.rpc('seating_load', { p_event: ev.id });
    if (error) return msg(error.message);
    set = Object.assign(set, data.settings || {});
    tables = (data.tables || []).slice().sort((a, b) => a.no - b.no);
    msg('');
    $('#tcList').innerHTML = tables.length ? '<div class="tw"><table style="min-width:0"><thead><tr><th>Table</th><th>Side</th><th>Seats</th></tr></thead><tbody>' +
      tables.map(t => `<tr><td><b>${E(tl(t))}</b></td><td class="muted">${E(sideName(t.side))}</td><td>${t.seats}</td></tr>`).join('') + '</tbody></table></div>' : 'No tables yet. Add them in the Table names tab.';
  }
  $('#tcRef').onclick = load;
  const evSel = document.getElementById('evSel'); if (evSel) evSel.addEventListener('change', () => { tables = []; if (!sec.hidden) load(); });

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

  /* ---- designer ZIP: one PNG per table ---- */
  async function loadZip() {
    if (window.JSZip) return;
    for (const u of JSZIP) {
      try { await new Promise((ok, no) => { const s = document.createElement('script'); const t = setTimeout(() => { s.remove(); no(); }, 15000); s.src = u; s.onload = () => { clearTimeout(t); ok(); }; s.onerror = () => { clearTimeout(t); s.remove(); no(); }; document.head.appendChild(s); }); if (window.JSZip) return; } catch (e) { /* next */ }
    }
    throw new Error('Could not load the ZIP tool.');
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
  $('#tcZip').onclick = async () => {
    if (busy) return;
    if (!evo() || !tables.length) return msg('No tables to export.');
    if (typeof qrcode !== 'function') return msg('The QR tool did not load. Reload the page.');
    busy = true; $('#tcZip').disabled = true;
    try {
      await loadZip();
      const zip = new JSZip(), showSeats = $('#tcSeats').checked, rows = ['table_no,table_name,side,seats,link'];
      for (let i = 0; i < tables.length; i++) {
        const t = tables[i], c = cardPng(t, showSeats);
        const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Picture failed')), 'image/png'));
        zip.file('table-' + String(t.no).padStart(3, '0') + '-' + tl(t).replace(/[^a-z0-9]+/gi, '-').slice(0, 30) + '.png', blob);
        rows.push([t.no, '"' + tl(t).replace(/"/g, '""') + '"', sideName(t.side), t.seats, link(t)].join(','));
        c.width = c.height = 0; msg('Drawing ' + (i + 1) + ' of ' + tables.length + '...');
        await new Promise(r => setTimeout(r));
      }
      zip.file('tables.csv', rows.join('\r\n'));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'table-cards-' + evo().slug + '.zip'; a.style.display = 'none';
      document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
      msg('Downloaded ' + tables.length + ' table cards.');
    } catch (e) { msg('Failed: ' + (e.message || e)); }
    finally { busy = false; $('#tcZip').disabled = false; }
  };
})();