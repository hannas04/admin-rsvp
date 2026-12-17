/* backup-module.js   (Backup + printable guest list)
   Adds a "Backup & print" tab to the admin dashboard:
   1. FULL BACKUP: one ZIP with guests, orders, seating, scanners (names only), invoices, plus a complete
      everything.json. It never contains scanner passwords or scanner link tokens.
   2. PRINTABLE GUEST LIST: a clean A4 sheet sorted by name or by table, with a tick box for each guest.
      This is your paper fallback if phones, signal or the internet fail at the gate.
   3. SAFETY NET: if no backup was downloaded in the last 24 hours, "Delete event" and "Start afresh"
      ask for one more confirmation before they run.
   4. REMINDER: a banner on the Overview tab (and a "!" on the Backup tab) when the event is today, tomorrow or
      in 2 days and there is no backup from the last 24 hours, and again after the event until a final backup
      is downloaded. It has a "Download backup now" button and "Remind me later" (snoozes for 3 hours).
   Keep this line just before </body>, AFTER the main <script> and after admin-fixes.js:
       <script src="backup-module.js?v=1"></script>
*/
(function () {
  'use strict';
  const side = document.querySelector('.side');
  const main = document.querySelector('.main');
  const out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;

  const JSZIP_URLS = [
    'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
  ];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const evObj = () => (typeof EV !== 'undefined' && EV ? EV : null);
  const isOffline = () => typeof OFFLINE !== 'undefined' && OFFLINE;
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const lastKey = () => 'backup-last-v1-' + evObj().id;
  const TZONE = 'Africa/Lagos';
  const when = t => { try { return new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZONE }); } catch (e) { return String(t || ''); } };
  const party = g => 1 + (+g.plus_ones || 0);
  const tlabel = t => t.name || 'Table ' + t.no;
  const sideName = (s, set) => s === 'groom' ? (set.groom_label || 'Groom') + "'s side" : s === 'bride' ? (set.bride_label || 'Bride') + "'s side" : '';

  /* ---------- styles ---------- */
  const st = document.createElement('style');
  st.textContent = `
  #v-backup .bk-opts{display:grid;gap:10px;margin:12px 0 16px}
  #v-backup .bk-opts label{display:flex;gap:8px;align-items:center}
  #v-backup .bk-last{font-weight:600;margin:10px 0 14px}
  #v-backup .bk-msg{font-weight:600;margin-top:12px;min-height:1.2em}
  #bkBanner .bk-act{display:flex;flex-wrap:wrap;gap:8px}`;
  document.head.appendChild(st);

  /* ---------- nav button + section ---------- */
  const btn = document.createElement('button');
  btn.className = 'nav';
  btn.id = 'navBackup';
  btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>Backup <b id="bkDot" hidden>!</b>';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-backup';
  sec.hidden = true;
  sec.innerHTML = `
    <div class="bar"><div><h2>Backup &amp; print</h2><span class="muted" id="bkEvent"></span></div></div>
    <div class="two">
      <div class="box">
        <h3>1. Full backup of this event</h3>
        <p class="muted">Downloads one ZIP file with guests (with phone numbers), check-ins, seating, orders, scanners and invoices. Keep it somewhere private. Download one the day before the event and again right after it.</p>
        <p class="bk-last" id="bkLast"></p>
        <button class="btn btn-acc" id="bkRun" type="button">Download full backup (ZIP)</button>
        <p class="muted bk-msg" id="bkMsg" role="status" aria-live="polite"></p>
        <p class="muted" style="margin-top:10px">This is a safety copy for you to keep. It does not restore itself. Scanner passwords and scanner link codes are never included.</p>
      </div>
      <div class="box">
        <h3>2. Printable guest list (paper backup)</h3>
        <p class="muted">A clean A4 sheet for the gate if phones or internet fail. It only lists guests who said yes.</p>
        <div class="bk-opts">
          <label class="muted">Sort by
            <select class="in" id="pSort" style="max-width:220px"><option value="name">Name (A to Z)</option><option value="table">Table number</option></select></label>
          <label class="muted"><input type="checkbox" id="pCode" checked> Show each guest's pass code (to type it in if a QR will not scan)</label>
          <label class="muted"><input type="checkbox" id="pPhone"> Show phone numbers (a lost sheet would expose them)</label>
          <label class="muted"><input type="checkbox" id="pCards"> Include print-only cards</label>
        </div>
        <button class="btn btn-line" id="pRun" type="button">Open print view</button>
        <p class="muted bk-msg" id="pMsg" role="status" aria-live="polite"></p>
      </div>
    </div>`;
  main.appendChild(sec);

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    paint();
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
  $('#evSel') && $('#evSel').addEventListener('change', () => { $('#bkMsg').textContent = ''; $('#pMsg').textContent = ''; paint(); });

  const bmsg = t => { $('#bkMsg').textContent = t || ''; };
  const pmsg = t => { $('#pMsg').textContent = t || ''; };

  function paint() {
    const ev = evObj();
    $('#bkEvent').textContent = ev ? 'For ' + ev.title : '';
    const el = $('#bkLast');
    if (!ev) { el.textContent = 'Select an event first.'; el.style.color = ''; return; }
    const t = +lsGet(lastKey()) || 0;
    if (!t) { el.textContent = '\u26A0 No backup has been downloaded from this browser for this event yet.'; el.style.color = 'var(--bad)'; return; }
    const fresh = (Date.now() - t) / 36e5 < 24;
    el.textContent = (fresh ? '\u2713 ' : '\u26A0 ') + 'Last backup: ' + when(t);
    el.style.color = fresh ? 'var(--ok)' : 'var(--warn)';
    reminder();
  }

  /* ---------- helpers ---------- */
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = (head, rows) => '\ufeff' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n');
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); };
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a);                                    // Firefox and some Safari versions need it in the page
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      const t = setTimeout(() => { s.remove(); rej(new Error('timeout')); }, 15000);
      s.src = src;
      s.onload = () => { clearTimeout(t); res(); };
      s.onerror = () => { clearTimeout(t); s.remove(); rej(new Error('blocked')); };
      document.head.appendChild(s);
    });
  }
  async function loadZip() {
    if (window.JSZip) return;
    for (const u of JSZIP_URLS) { try { await loadScript(u); if (window.JSZip) return; } catch (e) { /* try the next address */ } }
    throw new Error('Could not load the ZIP tool.');
  }
  async function getSeating(eventId) {
    try {
      const { data, error } = await sb.rpc('seating_load', { p_event: eventId });
      if (error || !data) return { settings: {}, tables: [], ok: false };
      return { settings: data.settings || {}, tables: SIDES.apply(data.tables, await SIDES.sheet(eventId)), ok: true };
    } catch (e) { return { settings: {}, tables: [], ok: false }; }
  }

  /* ================================================================== 1. FULL BACKUP */
  async function gather(ev) {
    const [guests, orders] = await Promise.all([pageAll('rsvps'), pageAll('orders')]);   // every row, not only the first 1000
    const seating = await getSeating(ev.id);
    let scanners = [];
    try {
      const { data, error } = await sb.rpc('scanner_admin_list', { p_event: ev.id });
      if (!error && Array.isArray(data)) scanners = data.map(s => ({ name: s.name, active: s.active, created_at: s.created_at }));   // no tokens
    } catch (e) { /* scanners are optional */ }
    let invoices = null;
    try {
      const { data, error } = await sb.from('event_invoices').select('kind,data').eq('event_id', ev.id);
      if (!error) invoices = data;
    } catch (e) { /* invoices table is optional */ }
    return { guests, orders, seating, scanners, invoices };
  }

  async function runBackup() {
    const ev = evObj();
    if (!ev) return bmsg('Select an event first.');
    if (isOffline()) return bmsg('A full backup needs internet. Connect and try again.');
    const run = $('#bkRun');
    if (run.disabled) return;
    run.disabled = true; bmsg('Collecting everything...');
    try {
      const d = await gather(ev);
      if (!evObj() || evObj().id !== ev.id) throw new Error('The selected event changed. Please try again.');
      bmsg('Building the file...');
      const tmap = new Map(d.seating.tables.map(t => [String(t.id), t]));
      const set = d.seating.settings || {};
      const tab = g => { const t = g.table_id && tmap.get(String(g.table_id)); return t ? tlabel(t) : ''; };

      const guestsCsv = csv(
        ['Name', 'Phone', 'Response', 'Plus-ones', 'Source', 'Batch', 'Card no', 'Pass code', 'Checked in', 'Checked in at', 'Table', 'Side', 'WhatsApp', 'Created'],
        d.guests.map(g => [g.name, g.phone, g.status, g.plus_ones, g.source || 'form', g.batch_label, g.card_no, g.ticket_code, g.checked_in ? 'yes' : '', g.checked_in_at || '', tab(g), sideName(g.side, set), g.wa_status || '', g.created_at]));
      const ordersCsv = csv(
        ['Reference', 'Name', 'Phone', 'Email', 'Address', 'City', 'State', 'Items', 'Delivery fee', 'Total', 'Payment', 'Order status', 'Created'],
        d.orders.map(o => [o.reference, o.name, o.phone, o.email, o.address, o.city, o.state, (o.items || []).map(i => i.item + ' x ' + i.yards + 'yd').join('; '), o.delivery_fee, o.total, o.payment_status, o.order_status, o.created_at]));
      const seatingCsv = csv(['Table', 'Seats', 'Side', 'Shape'], d.seating.tables.map(t => [tlabel(t), t.seats, sideName(t.side, set), t.shape]));
      const scannersCsv = csv(['Scanner', 'Active', 'Created'], d.scanners.map(s => [s.name, s.active ? 'yes' : 'no', s.created_at]));

      const everything = {
        app: 'Ever After Events admin', exported_at: new Date().toISOString(),
        event: { id: ev.id, title: ev.title, slug: ev.slug, event_date: ev.event_date, place: ev.place, planner: ev.planner, delete_after: ev.delete_after },
        counts: { guests: d.guests.length, orders: d.orders.length, tables: d.seating.tables.length, scanners: d.scanners.length },
        guests: d.guests, orders: d.orders, seating: { settings: d.seating.settings, tables: d.seating.tables }, scanners: d.scanners, invoices: d.invoices
      };

      const name0 = 'backup-' + ev.slug + '-' + stamp();
      let blob, fileName, note = '';
      try {
        await loadZip();
        const zip = new JSZip();
        zip.file('guests.csv', guestsCsv);
        if (d.orders.length) zip.file('orders.csv', ordersCsv);
        if (d.seating.tables.length) zip.file('seating.csv', seatingCsv);
        if (d.scanners.length) zip.file('scanners.csv', scannersCsv);
        if (d.invoices && d.invoices.length) zip.file('invoices.json', JSON.stringify(d.invoices, null, 2));
        zip.file('everything.json', JSON.stringify(everything, null, 2));
        zip.file('READ-ME.txt',
`BACKUP of "${ev.title}" (${ev.slug})
Made: ${when(new Date())} (Lagos time)

CONFIDENTIAL: this file contains guest names, phone numbers and pass codes (every pass code opens the gate).
Keep it private and delete it when you no longer need it.

FILES
- guests.csv      : every guest and print card, with check-in status, table and side. Open in Excel or Google Sheets.
- orders.csv      : Aso Ebi orders (only if the event has orders).
- seating.csv     : tables and seats (only if seating is used).
- scanners.csv    : scanner names (no passwords and no link codes).
- invoices.json   : saved invoices (only if there are any).
- everything.json : the complete data in one file, exactly as stored. This is the file to keep for a restore.

NOTES
- The spreadsheet files add a ' in front of cells that start with = + - or @ (a spreadsheet safety rule).
  The phone numbers in everything.json are untouched.
- This backup does NOT restore itself. If data is ever lost, a developer can load everything.json back in.
- Scanner passwords and scanner link codes are never included.
`);
        blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        fileName = name0 + '.zip';
      } catch (zipErr) {
        blob = new Blob([JSON.stringify(everything, null, 2)], { type: 'application/json' });
        fileName = name0 + '.json';
        note = ' (the ZIP tool could not load, so you got one JSON file instead)';
      }
      download(blob, fileName);
      lsSet(lastKey(), String(Date.now()));
      paint();
      bmsg('Downloaded ' + fileName + ': ' + d.guests.length + ' guests, ' + d.orders.length + ' orders, ' + d.seating.tables.length + ' tables.' + note);
      say('Backup downloaded: ' + fileName);
    } catch (e) {
      bmsg('Backup failed: ' + (e && e.message || e));
      say('Backup failed: ' + (e && e.message || e));
    } finally { run.disabled = false; }
  }
  $('#bkRun').onclick = runBackup;

  /* ================================================================== 2. PRINTABLE GUEST LIST */
  function listHtml(ev, guests, seat, o) {
    const set = seat.settings || {}, tables = seat.tables || [];
    const tmap = new Map(tables.map(t => [String(t.id), t]));
    const tableOf = g => (g.table_id && tmap.get(String(g.table_id))) || null;
    const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' });
    const useTable = tables.length > 0;
    const showSide = !!set.wedding && useTable;
    const byTable = o.sort === 'table' && useTable;

    let list = guests.filter(g => g.status === 'attending' && (o.cards || g.source !== 'batch'));
    if (byTable) {
      list.sort((a, b) => {
        const ta = tableOf(a), tb = tableOf(b);
        if (!ta && !tb) return byName(a, b);
        if (!ta) return 1;
        if (!tb) return -1;
        return (ta.no - tb.no) || byName(a, b);
      });
    } else list.sort(byName);

    const cols = ['#', 'Guest', 'Seats'];
    if (useTable && !byTable) cols.push('Table');
    if (showSide && !byTable) cols.push('Side');
    if (o.phone) cols.push('Phone');
    if (o.code) cols.push('Pass code');
    cols.push('Arrived');
    const span = cols.length;

    let n = 0, lastGroup = null, body = '';
    list.forEach(g => {
      if (byTable) {
        const t = tableOf(g), key = t ? String(t.id) : 'none';
        if (key !== lastGroup) {
          lastGroup = key;
          const label = t ? E(tlabel(t)) + (showSide && t.side ? ' \u00b7 ' + E(sideName(t.side, set)) : '') + ' \u00b7 ' + (+t.seats || 0) + ' seats' : 'No table yet';
          body += '<tr class="grp"><td colspan="' + span + '">' + label + '</td></tr>';
        }
      }
      n++;
      const t = tableOf(g);
      body += '<tr><td class="n">' + n + '</td><td class="nm">' + E(g.name) + (g.source === 'batch' ? ' <i>(card)</i>' : '') + '</td><td class="c">' + party(g) + '</td>' +
        (useTable && !byTable ? '<td>' + (t ? E(tlabel(t)) : '') + '</td>' : '') +
        (showSide && !byTable ? '<td>' + E(sideName(g.side, set)) + '</td>' : '') +
        (o.phone ? '<td>' + E(g.phone || '') + '</td>' : '') +
        (o.code ? '<td class="code">' + E(g.ticket_code || '') + '</td>' : '') +
        '<td class="c"><span class="box">' + (g.checked_in ? '\u2713' : '') + '</span></td></tr>';
    });
    if (!list.length) body = '<tr><td colspan="' + span + '" style="text-align:center;padding:24px">No guests to list.</td></tr>';

    const people = list.reduce((s, g) => s + party(g), 0);
    let dateText = '';
    try { dateText = new Date(ev.event_date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZONE }); } catch (e) { /* ignore */ }
    const head = cols.map(c => '<th' + (c === 'Seats' || c === 'Arrived' || c === '#' ? ' class="c"' : '') + '>' + E(c) + '</th>').join('');

    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Guest list - ' + E(ev.title) + '</title><style>' +
      '@page{size:A4;margin:12mm}*{box-sizing:border-box}body{margin:0;font:12px/1.4 Arial,Helvetica,sans-serif;color:#222}' +
      '.bar{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 14px;background:#fff1f6;border-bottom:1px solid #f1dce5}' +
      '.bar button{padding:8px 16px;border:0;border-radius:999px;background:#d6407a;color:#fff;font-weight:700;cursor:pointer}' +
      '.sheet{padding:14px 18px}h1{margin:0 0 2px;font:700 20px Georgia,serif}.sub{color:#555;margin-bottom:10px}' +
      'table{width:100%;border-collapse:collapse}thead{display:table-header-group}th{background:#34232d;color:#fff;text-align:left;padding:6px 7px;font-size:10px;letter-spacing:.06em;text-transform:uppercase}' +
      'td{padding:6px 7px;border-bottom:1px solid #ddd;vertical-align:middle}tr{break-inside:avoid;page-break-inside:avoid}' +
      '.c{text-align:center;width:1%;white-space:nowrap}.n{width:1%;color:#777;white-space:nowrap}.nm{font-weight:700}.code{font-family:"Courier New",monospace;letter-spacing:1px}' +
      '.grp td{background:#ffe4ee;font-weight:700;border-top:2px solid #d6407a}' +
      '.box{display:inline-block;width:16px;height:16px;border:1.5px solid #333;border-radius:3px;line-height:14px;text-align:center;font-weight:700}' +
      '.foot{margin-top:12px;color:#777;font-size:10px}' +
      '@media print{.bar{display:none}.sheet{padding:0}}</style></head><body>' +
      '<div class="bar"><span>Print or save as PDF. Turn off "Headers and footers" in the print dialog for a cleaner page.</span><button onclick="window.print()">Print / Save as PDF</button></div>' +
      '<div class="sheet"><h1>' + E(ev.title) + ' \u2014 guest list</h1>' +
      '<div class="sub">' + E([dateText, ev.place].filter(Boolean).join(' \u00b7 ')) + '<br>' + list.length + ' guests \u00b7 ' + people + ' people expected \u00b7 printed ' + E(when(new Date())) + '</div>' +
      '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>' +
      '<div class="foot">Confidential: this sheet lists guests' + (o.code ? ' and their pass codes' : '') + (o.phone ? ' and phone numbers' : '') + '. Keep it with the gate team and shred it after the event.</div></div>' +
      '<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>';
  }

  $('#pRun').onclick = async () => {
    const ev = evObj();
    if (!ev) return pmsg('Select an event first.');
    const run = $('#pRun');
    if (run.disabled) return;
    const w = window.open('', '_blank');                 // opened now, while the tap still counts, so pop-up blockers allow it
    run.disabled = true; pmsg('Preparing the list...');
    try {
      if (!isOffline() && typeof load === 'function') { try { await load(); } catch (e) { /* use what is on screen */ } }
      if (!evObj() || evObj().id !== ev.id) throw new Error('The selected event changed. Please try again.');
      const seat = isOffline() ? { settings: {}, tables: [], ok: false } : await getSeating(ev.id);
      const o = { sort: $('#pSort').value, code: $('#pCode').checked, phone: $('#pPhone').checked, cards: $('#pCards').checked };
      const html = listHtml(ev, Array.isArray(R) ? R : [], seat, o);
      if (w) {
        w.document.open(); w.document.write(html); w.document.close();
        pmsg(seat.ok || isOffline() ? 'Print view opened in a new tab.' : 'Print view opened. Table numbers could not be loaded, so the list shows names only.');
      } else {
        download(new Blob([html], { type: 'text/html' }), 'guest-list-' + ev.slug + '-' + stamp() + '.html');
        pmsg('Your browser blocked the pop-up, so the list was downloaded. Open that file and print it.');
      }
      if (isOffline()) say('Offline: phone numbers and table numbers are not available in this list.');
    } catch (e) {
      if (w) w.close();
      pmsg('Could not prepare the list: ' + (e && e.message || e));
    } finally { run.disabled = false; }
  };

  /* ================================================================== 3. SAFETY NET */
  // "Delete event" and "Start afresh" ask once more when there is no backup from the last 24 hours.
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('#evDel, #rsGo');
    if (!t || t.disabled) return;
    const ev = evObj();
    if (!ev) return;
    const last = +lsGet(lastKey()) || 0;
    if (Date.now() - last < 24 * 3600 * 1000) return;
    const ok = confirm('You have NOT downloaded a full backup of "' + ev.title + '" in the last 24 hours.\n\nThis action cannot be undone.\n\nPress Cancel to go back (then use the Backup tab), or OK to continue anyway.');
    if (!ok) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  /* ================================================================== 4. REMINDER */
  const HOUR = 36e5;
  const banner = document.createElement('div');
  banner.className = 'al-banner';                       // same look as the dashboard's notification banner
  banner.id = 'bkBanner';
  banner.hidden = true;
  { const ov = $('#v-overview'); if (ov) { const bar = ov.querySelector('.bar'); if (bar) bar.after(banner); else ov.prepend(banner); } }

  const snoozeKey = () => 'backup-snooze-v1-' + evObj().id;
  const dayKey = t => new Date(t).toLocaleDateString('en-CA', { timeZone: TZONE });          // YYYY-MM-DD in Lagos time
  const dayNum = s => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / 864e5; };

  // Returns what to tell the planner, or null when no reminder is needed
  function reminderInfo(ev) {
    const now = Date.now(), evt = new Date(ev.event_date).getTime();
    if (!evt) return null;
    if (typeof R !== 'undefined' && Array.isArray(R) && !R.length) return null;             // nothing to protect yet
    const last = +lsGet(lastKey()) || 0;

    // AFTER the event: a final backup (with the check-in results) is needed before the data is deleted
    if (now > evt + 6 * HOUR) {
      const del = ev.delete_after ? new Date(ev.delete_after).getTime() : 0;
      if (now > (del || evt + 30 * 24 * HOUR)) return null;
      if (last > evt + 6 * HOUR) return null;                                                // final backup already done
      const soon = del && del - now < 3 * 24 * HOUR;
      const delText = del ? new Date(del).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZONE }) : '';
      return soon
        ? { tone: 'bad', title: 'Event data is deleted soon', text: 'download a final backup before ' + delText + '. It keeps the check-in results.' }
        : { tone: 'warn', title: 'The event is over', text: 'download a final backup to keep the check-in results' + (delText ? ' (the data is deleted on ' + delText + ')' : '') + '.' };
    }

    // BEFORE the event: today, tomorrow or in 2 days, and no backup in the last 24 hours
    const days = dayNum(dayKey(evt)) - dayNum(dayKey(now));
    if (days >= 0 && days <= 2) {
      if (now - last < 24 * HOUR) return null;
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in 2 days';
      return { tone: 'warn', title: 'Event is ' + when, text: last ? 'your last backup is more than 24 hours old.' : "you haven't downloaded a backup yet." };
    }
    return null;
  }

  function reminder() {
    const dot = $('#bkDot'), ev = evObj();
    if (!ev) { banner.hidden = true; if (dot) dot.hidden = true; return; }
    const info = reminderInfo(ev);
    if (dot) dot.hidden = !info;                                                             // the "!" on the Backup tab
    if (!info) { banner.hidden = true; return; }
    if ((+lsGet(snoozeKey()) || 0) > Date.now()) { banner.hidden = true; return; }           // "Remind me later" was pressed
    banner.hidden = false;
    banner.style.borderColor = info.tone === 'bad' ? 'var(--bad)' : '';
    const off = isOffline();
    banner.innerHTML = '<span><b>' + E(info.title) + '</b> \u2014 ' + E(info.text) + '</span><span class="bk-act">' +
      '<button class="btn btn-acc btn-sm" type="button" data-bk="now"' + (off ? ' disabled' : '') + '>' + (off ? 'Needs internet' : 'Download backup now') + '</button>' +
      '<button class="btn btn-line btn-sm" type="button" data-bk="later">Remind me later</button></span>';
  }

  banner.addEventListener('click', async e => {
    const b = e.target.closest('[data-bk]');
    if (!b || !evObj()) return;
    if (b.dataset.bk === 'later') { lsSet(snoozeKey(), String(Date.now() + 3 * HOUR)); reminder(); return; }
    b.disabled = true; b.textContent = 'Downloading\u2026';
    await runBackup();
    reminder();
  });

  // the dashboard loads its data a moment after this file, so check a few times and then every 20 seconds
  setTimeout(reminder, 1500);
  setTimeout(reminder, 6000);
  setInterval(reminder, 20000);
})();