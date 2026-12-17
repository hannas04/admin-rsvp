/* table-cards-module.js : one gate pass per seat, named after the table
   This tab lists ONLY table-card tables. RSVP tables and the celebrant's tables are never shown here. */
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
    <div class="box"><h3>Make new table cards</h3>
      <p class="muted">One gate pass for every seat, to print on the invitation. These tables show as Complete in the Seating tab.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:12px">
        <label class="muted">How many tables<input class="in" id="tcCount" type="number" min="1" max="100" value="1"></label>
        <label class="muted">Seats at each table<input class="in" id="tcSeatsN" type="number" min="1" max="60" value="10"></label></div>
      <label class="muted" id="tcSideW" hidden style="display:block;margin-top:10px">These tables are for<select class="in" id="tcSide"><option value="">No side</option><option value="groom">Groom's side</option><option value="bride">Bride's side</option></select></label>
      <label class="muted" style="display:block;margin-top:10px">Table names (optional, one per line; this replaces "How many tables")
        <textarea class="in" id="tcNames" rows="3" placeholder="Groom's family&#10;Bride's friends"></textarea></label>
      <button class="btn btn-acc" id="tcNew" type="button" style="margin-top:12px">Create tables and gate passes</button>
      <details style="margin-top:14px"><summary class="muted" style="cursor:pointer">Or make cards for empty tables you already created</summary>
        <div id="tcFree" style="margin-top:10px"></div></details></div>
    <div class="box" style="margin-top:14px"><h3>Table-card tables</h3><div id="tcList" class="muted">Loading...</div></div>`;
  main.appendChild(sec);

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    load_();
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
  const msg = t => { $('#tcMsg').textContent = t || ''; };
  const low = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  let cards = [], formTables = new Set();

  const people = g => 1 + (+g.plus_ones || 0);
  const cardsAt = t => cards.filter(r => String(r.table_id) === String(t.id) && !RULE.isFormPass(r));
  const rsvpAt = t => (typeof R !== 'undefined' && Array.isArray(R) ? R : [])
    .filter(g => g.source !== 'batch' && g.status === 'attending' && String(g.table_id) === String(t.id));
  const isCardTable = t => cardsAt(t).length > 0;
  const isFree = t => !isCardTable(t) && !rsvpAt(t).length && !formTables.has(String(t.id));

  let view = 'all';
  function paint() {
    $('#tcSideW').hidden = !set.wedding;
    const so = $('#tcSide').options; so[1].textContent = sideName('groom'); so[2].textContent = sideName('bride');
    const sn = $('#tcSeatsN'); if (RULE.per()) sn.value = RULE.per(); sn.readOnly = !!RULE.per();
    const list = tables.filter(isCardTable), free = tables.filter(isFree);
    const count = l => l.reduce((s, t) => s + cardsAt(t).length, 0);
    if (!set.wedding) view = 'all';
    const row = t => {
      const n = cardsAt(t).reduce((s, g) => s + people(g), 0), short = (+t.seats || 0) - n;
      return `<tr><td>${set.wedding ? SIDES.dot(t.side) : ''}<b>${E(tl(t))}</b></td><td class="muted">${E(sideName(t.side))}</td><td>${t.seats}</td><td>${n}</td><td>${short > 0
        ? `<button class="btn btn-line btn-sm" type="button" data-finish="${E(t.id)}">Make ${short} missing</button>` : '<span class="pill ok">\u2713 Complete</span>'}</td></tr>`;
    };
    const block = (title, l, side) => `<h3 style="margin:16px 0 8px">${SIDES.dot(side)}${E(title)} \u00b7 ${l.length} table${l.length === 1 ? '' : 's'} \u00b7 ${count(l)} passes</h3>` +
      (l.length ? `<div class="tw"><table style="min-width:0"><thead><tr><th>Table</th><th>Side</th><th>Seats</th><th>Passes</th><th>Status</th></tr></thead><tbody>${l.map(row).join('')}</tbody></table></div>` +
        (side ? `<button class="btn btn-line btn-sm" type="button" data-zipside="${side}" style="margin-top:8px">Download ${E(sideName(side))} cards</button>` : '') : '<p class="muted">No table cards here yet.</p>');
    let body = '';
    if (set.wedding) {
      body = '<div style="display:flex;flex-wrap:wrap;gap:8px">' + [['all', 'All'], ['groom', sideName('groom')], ['bride', sideName('bride')]].map(([k, l]) =>
        `<button type="button" class="btn btn-sm ${view === k ? 'btn-acc' : 'btn-line'}" data-view="${k}">${SIDES.dot(k)}${E(l)}</button>`).join('') + '</div>';
      ['groom', 'bride'].forEach(s => { if (view === 'all' || view === s) body += block(sideName(s), list.filter(t => t.side === s), s); });
      const none = list.filter(t => !t.side);
      if (view === 'all' && none.length) body += block('No side yet (choose it in the Seating tab)', none, '');
    } else body = block('Tables', list, '');
    $('#tcList').innerHTML = list.length ? body + '<div><button class="btn btn-acc" type="button" data-zip style="margin-top:14px">Download ZIP of all table cards</button></div>' : 'No table cards yet. Make them above.';
    const ticked = new Set($$('#tcFree input:checked').map(i => i.value));
    $('#tcFree').innerHTML = free.length
      ? free.map(t => `<label style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><input type="checkbox" value="${E(t.id)}"${ticked.has(String(t.id)) ? ' checked' : ''}> ${E(tl(t))} <span class="muted">(${t.seats} seats)</span></label>`).join('') +
        '<button class="btn btn-line btn-sm" type="button" data-use>Create passes for the ticked tables</button>'
      : '<p class="muted">No empty tables.</p>';
  }

  async function batchRows(ev, cols) {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('rsvps').select(cols).eq('event_id', ev).eq('source', 'batch').order('batch_label').order('card_no').range(from, from + 999);
      if (error) throw new Error(error.message);
      all.push(...data); if (data.length < 1000) break;
    }
    return all;
  }
  const COLS = 'id,name,ticket_code,card_no,plus_ones,table_id,batch_label';
  async function seatingData(ev) {
    const { data, error } = await sb.rpc('seating_load', { p_event: ev });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('No table data was returned.');
    return data;
  }
  /* tables the celebrant has typed names for (they must not get table cards) */
  async function formTableIds(ev, list) {
    const ids = new Set();
    let off = false; try { off = localStorage.getItem('hall-sheet-on-v1-' + ev) === 'no'; } catch (e) { /* storage blocked */ }
    if (off) return ids;
    const { data, error } = await sb.rpc('sheet_admin_get', { p_event: ev });
    if (error || !data) return ids;                     // no guest list set up
    const doc = data.doc || {};
    (doc.tables || []).forEach(st => {
      if (!(doc.guests || []).some(g => g.t === st.k && String(g.name || '').trim())) return;
      const t = list.find(x => st.tid && String(x.id) === String(st.tid)) || list.find(x => low(tl(x)) === low(st.name));
      if (t) ids.add(String(t.id));
    });
    return ids;
  }

  async function load_(quiet) {
    const ev = evo(); if (!ev) return msg('Select an event first.');
    $('#tcEv').textContent = 'For ' + ev.title;
    if (!quiet) msg('Loading...');
    try {
      const data = await seatingData(ev.id);
      const next = (data.tables || []).slice().sort((a, b) => a.no - b.no);
      const [rows, ft] = await Promise.all([batchRows(ev.id, COLS), formTableIds(ev.id, next)]);
      if (!evo() || evo().id !== ev.id) return;
      set = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, data.settings || {});
      tables = SIDES.apply(next, await SIDES.sheet(ev.id)); cards = rows; formTables = ft;
      const s = JSON.stringify([tables.map(t => [t.id, t.name, t.seats, t.side, cardsAt(t).length, rsvpAt(t).length, ft.has(String(t.id))]), set]);
      if (s !== sig) { sig = s; paint(); }
      if (!quiet) msg('');
    } catch (e) { msg('Could not load tables: ' + (e.message || e)); }
  }
  $('#tcRef').onclick = () => { sig = ''; load_(); };
  document.addEventListener('rulechange', () => { if (!sec.hidden) paint(); });
  const evSel = document.getElementById('evSel');
  if (evSel) evSel.addEventListener('change', () => { tables = []; cards = []; sig = ''; $('#tcList').textContent = 'Loading...'; $('#tcFree').innerHTML = ''; msg(''); if (!sec.hidden) load_(); });
  setInterval(() => { if (!sec.hidden && !document.hidden && !busy) load_(true); }, 10000);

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
    if (set.wedding && t.side) {
      const who = sideName(t.side).toUpperCase(); x.font = '700 36px Arial, sans-serif';
      const wide = x.measureText(who).width;
      x.fillText(who, W / 2 + 24, H - 28);
      x.fillStyle = SIDES.COLOR[t.side]; x.beginPath(); x.arc(W / 2 - wide / 2 - 6, H - 40, 18, 0, Math.PI * 2); x.fill();
    }
    return c;
  }

  /* ---- make sure a table has one named, seated pass for every seat (safe to run again) ---- */
  async function ensurePasses(ev, t) {
    let all = await batchRows(ev, COLS);
    const at = () => all.filter(r => String(r.table_id) === String(t.id));
    const seatRows = async ids => {
      for (let i = 0; i < ids.length; i += 100) {
        const { error } = await sb.rpc('seat_assign', { p_event: ev, p_rows: ids.slice(i, i + 100).map(id => ({ id, table_id: t.id })) });
        if (error) throw new Error('Seating ' + tl(t) + ': ' + error.message);
      }
    };
    let need = (+t.seats || 0) - at().reduce((s, r) => s + people(r), 0);
    const base = slugOf(t), stem = base.slice(0, 16).replace(/-+$/, '');
    const mineLabel = l => l === base || (String(l).startsWith(stem + '-') && /^\d+$/.test(String(l).slice(stem.length + 1)));
    /* passes made earlier but never seated (a lost connection half way) are used first */
    const spare = all.filter(r => !r.table_id && mineLabel(r.batch_label)).slice(0, Math.max(0, need));
    if (spare.length) { await seatRows(spare.map(r => r.id)); need -= spare.length; }
    if (need > 0) {
      const used = new Set(all.map(r => r.batch_label));
      let label = base, k = 2;
      while (used.has(label)) label = stem + '-' + (k++);
      const made = await sb.rpc('create_card_batch', { p_event: ev, p_count: need, p_admits: 1, p_label: label });
      if (made.error) throw new Error(tl(t) + ': ' + made.error.message);
      all = await batchRows(ev, COLS);
      await seatRows(all.filter(r => r.batch_label === label && !r.table_id).map(r => r.id));
    }
    all = await batchRows(ev, COLS);
    const unnamed = at().filter(r => !r.name || /-\d{3}$/.test(r.name));
    for (let i = 0; i < unnamed.length; i += 8) {
      const res = await Promise.all(unnamed.slice(i, i + 8).map(r => sb.rpc('card_set_name', { p_event: ev, p_id: String(r.id), p_name: tl(t).slice(0, 60) })));
      const bad = res.find(r => r.error); if (bad) throw new Error('Naming ' + tl(t) + ': ' + bad.error.message);
    }
  }

  async function buildZip(ev, event, only) {
    await needZip();
    const rows = await batchRows(ev, COLS);
    const byTable = new Map(SIDES.apply(tables).map(t => [String(t.id), t])), zip = new JSZip(), csv = ['table,seat,code'];
    const count = {}; let done = 0;
    for (const r of rows) {
      const t = byTable.get(String(r.table_id)); if (!t || RULE.isFormPass(r) || (only && t.side !== only)) continue;
      const k = count[t.id] = (count[t.id] || 0) + 1;
      const c = passPng(t, r.ticket_code);
      zip.file((set.wedding ? (t.side || 'no-side') + '/' : '') + fileOf(t) + '-seat-' + String(k).padStart(2, '0') + '.png', await toBlob(c));
      csv.push(['"' + tl(t).replace(/"/g, '""') + '"', k, r.ticket_code].join(','));
      c.width = c.height = 0; done++;
      if (done % 5 === 0) { msg('Drawing ' + done + ' passes...'); await pause(); }
    }
    if (!done) throw new Error('There are no table cards to download yet.');
    zip.file('passes.csv', csv.join('\r\n'));
    const name = 'table-gate-passes-' + event.slug + (only ? '-' + only : '') + '.zip';
    saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }), name);
    return 'Downloaded ' + name + ' with ' + done + ' passes.';
  }

  /* one job at a time, buttons locked while it runs */
  async function run(job) {
    if (busy || !evo()) return;
    if (typeof qrcode !== 'function') return msg('The QR tool did not load. Reload the page.');
    const event = evo();
    busy = true; $$('#v-tcards button').forEach(b => { b.disabled = true; });
    let end = '';
    try { end = await job(event.id, event) || ''; }
    catch (e) { end = 'Failed: ' + (e.message || e) + ' Press the button again to finish.'; }
    finally {
      busy = false; sig = '';
      await load_(true);
      $$('#v-tcards button').forEach(b => { b.disabled = false; });
      msg(end);
      if (typeof window.load === 'function') window.load(true);
    }
  }
  async function makeFor(ev, list) {
    for (let i = 0; i < list.length; i++) {
      if (!evo() || evo().id !== ev) throw new Error('The selected event changed.');
      msg('Creating passes for ' + tl(list[i]) + ' (' + (i + 1) + ' of ' + list.length + ')...');
      await ensurePasses(ev, list[i]);
    }
  }

  $('#tcNew').onclick = () => run(async (ev, event) => {
    const seats = RULE.per() || Math.max(1, Math.min(60, Math.floor(+$('#tcSeatsN').value) || 10));
    const typed = $('#tcNames').value.split('\n').map(s => s.trim().slice(0, 40)).filter(Boolean);
    const names = typed.length ? typed : Array(Math.max(1, Math.min(100, Math.floor(+$('#tcCount').value) || 1))).fill('');
    const have = new Set(((await seatingData(ev)).tables || []).map(t => low(tl(t))));
    if (RULE.needed() && have.size + names.length > RULE.needed()) return RULE.total() + ' guests need ' + RULE.needed() + ' tables, so only ' + Math.max(0, RULE.needed() - have.size) + ' more can be made.';
    const clash = typed.find((n, i) => have.has(low(n)) || typed.findIndex(x => low(x) === low(n)) !== i);
    if (clash) return 'The name "' + clash + '" is already used. Choose another name.';
    if (!confirm('Create ' + names.length + ' table(s) of ' + seats + ' seats with ' + names.length * seats + ' gate passes for "' + event.title + '"?')) return '';
    for (let i = 0; i < names.length; i++) {
      if (!evo() || evo().id !== ev) throw new Error('The selected event changed.');
      msg('Creating table ' + (i + 1) + ' of ' + names.length + '...');
      const before = new Set(((await seatingData(ev)).tables || []).map(t => String(t.id)));
      const { error } = await sb.rpc('seating_save_table', { p_event: ev, p_id: null, p_name: names[i], p_seats: seats, p_side: set.wedding ? $('#tcSide').value : '', p_shape: 'round' });
      if (error) throw new Error(error.message);
      const t = ((await seatingData(ev)).tables || []).find(x => !before.has(String(x.id)));
      if (!t) throw new Error('The new table could not be found.');
      await ensurePasses(ev, t);
    }
    $('#tcNames').value = '';
    try { localStorage.setItem('seating-mode-v1-' + ev, 'yes'); } catch (e) { /* storage blocked */ }
    tables = ((await seatingData(ev)).tables || []).slice().sort((a, b) => a.no - b.no);
    return await buildZip(ev, event);
  });

  sec.addEventListener('click', e => {
    const v = e.target.closest('[data-view]'), z = e.target.closest('[data-zipside]');
    if (v) { view = v.dataset.view; paint(); return; }
    if (z) run((ev, event) => buildZip(ev, event, z.dataset.zipside));
    const finish = e.target.closest('[data-finish]');
    if (finish) {
      const t = tables.find(x => String(x.id) === finish.dataset.finish);
      if (t) run(async ev => { await makeFor(ev, [t]); return tl(t) + ' is complete.'; });
    } else if (e.target.closest('[data-zip]')) run(buildZip);
    else if (e.target.closest('[data-use]')) {
      const ids = new Set($$('#tcFree input:checked').map(i => i.value));
      const list = tables.filter(t => ids.has(String(t.id)) && isFree(t));
      if (!list.length) return msg('Tick at least one table.');
      const total = list.reduce((s, t) => s + (+t.seats || 0), 0);
      if (!confirm('Create ' + total + ' gate passes (1 per seat) for ' + list.length + ' table(s)?')) return;
      run(async (ev, event) => { await makeFor(ev, list); return await buildZip(ev, event); });
    }
  });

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