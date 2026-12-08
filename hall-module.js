/* hall-module.js  (v1)
   Adds to the admin dashboard, ONLY for events where seating is switched on:
   1. a "Hall map" tab: design the hall like an architect plan (round / square / rectangle / head tables,
      stage, dance floor, rug colour, bar, buffet, DJ, entrance, walls ...). Tables come from the Seating tab.
   2. a "Seat finder QR" for the hall door, shown on Overview and in the Hall map tab.
      You can download it as a ready-to-print poster or as the plain QR.
   Needs hall.sql (run once in Supabase) and hall-render.js loaded BEFORE this file.
   Add just before </body>, after backup-module.js:
       <script src="hall-render.js?v=1"></script>
       <script src="hall-module.js?v=1"></script>
*/
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined' || typeof HALL === 'undefined') return;

  /* ===== SETTING: where you uploaded find-seat.html (same folder as ticket.html is fine) ===== */
  const FIND_PAGE = 'https://hannas04.github.io/ticket-RSVP/find-seat.html';

  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = HALL.esc, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const seatingOn = () => { const e = evo(); return !!e && lsGet('seating-mode-v1-' + e.id) === 'yes'; };
  const findUrl = () => { const e = evo(); return e ? FIND_PAGE + '?e=' + encodeURIComponent(e.slug) : ''; };
  const tlabel = t => t.name || 'Table ' + t.no;

  /* ---------- styles ---------- */
  const st = document.createElement('style');
  st.textContent = `
  #v-hall .hm-grid{display:grid;grid-template-columns:1fr 330px;gap:14px;align-items:start}
  @media(max-width:1000px){#v-hall .hm-grid{grid-template-columns:1fr}}
  #hmStage{width:100%;touch-action:none;border:1px solid var(--hair);border-radius:12px;overflow:hidden;background:#fff;user-select:none}
  #hmStage svg{display:block;width:100%;height:auto}
  #v-hall .hm-side .box,#v-hall .hq-host{margin-bottom:14px}
  .hm-add{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
  .hm-f{display:grid;gap:10px}.hm-f label{display:grid;gap:4px;font-size:.72rem;color:var(--soft)}
  .hm-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .hm-act{display:flex;flex-wrap:wrap;gap:6px}
  .hm-tr{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--hair)}
  .hm-tr:last-child{border:0}
  .hq{display:flex;flex-wrap:wrap;gap:18px;align-items:center}
  .hq canvas{width:190px;height:190px;border:1px solid var(--hair);border-radius:12px;background:#fff;image-rendering:pixelated}
  .hq-b{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
  .hq-link{word-break:break-all}
  .hq-host[hidden]{display:none}`;
  document.head.appendChild(st);

  /* ---------- nav + section ---------- */
  const btn = document.createElement('button');
  btn.className = 'nav'; btn.id = 'navHall'; btn.type = 'button'; btn.hidden = true;
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1.5"/><circle cx="9" cy="11" r="2.2"/><circle cx="15.5" cy="14" r="2.2"/><path d="M12 20v-3"/></svg>Hall map';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-hall'; sec.hidden = true;
  sec.innerHTML = `
    <div class="bar"><div><h2>Hall map</h2><span class="muted" id="hmEvent"></span></div>
      <div class="invoice-actions"><button class="btn btn-line btn-sm" id="hmReload" type="button" data-hm="reload">Reload</button>
      <button class="btn btn-acc btn-sm" id="hmSave" type="button" data-hm="save">Save hall map</button></div></div>
    <p class="muted" id="hmMsg" role="status" aria-live="polite" style="margin-bottom:12px;font-weight:600"></p>
    <div class="box" id="hmOff" hidden>Seating is switched off for this event. Open the <b>Seating</b> tab and choose "Yes, set up seating" to use the hall map.</div>
    <div id="hmBody">
      <div class="box hq-host" id="hmQr"></div>
      <div class="hm-grid">
        <div class="box"><h3>Drag things to place them. Click one to edit it.</h3><div id="hmStage"></div>
          <p class="muted" style="margin-top:10px">Tip: the guide line starts at the first <b>Entrance</b> and walks around stages, bars, tables and walls, so leave a clear aisle between tables. Arrow keys nudge the selected item, Delete removes it.</p></div>
        <div class="hm-side">
          <div class="box"><h3>Selected</h3><div id="hmInsp"></div></div>
          <div class="box"><h3>Hall</h3><div class="hm-f" id="hmSet">
            <div class="hm-row"><label>Width (m)<input class="in" id="hmW" type="number" min="6" max="100" step="1"></label><label>Length (m)<input class="in" id="hmH" type="number" min="6" max="100" step="1"></label></div>
            <div class="hm-row"><label>Floor colour<input id="hmFloor" type="color" style="height:42px;padding:2px"></label><label>Wall colour<input id="hmWall" type="color" style="height:42px;padding:2px"></label></div>
            <div class="hm-row"><label>Guide line from<input id="hmP1" type="color" style="height:42px;padding:2px"></label><label>Guide line to<input id="hmP2" type="color" style="height:42px;padding:2px"></label></div>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="hmSnap"> Snap to a 25 cm grid</label>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="hmGrid"> Show 1 m grid</label></div></div>
          <div class="box"><h3>Add to the hall</h3><div class="hm-add" id="hmAdd"></div></div>
          <div class="box"><h3>Tables from Seating</h3><div id="hmTables"></div></div>
        </div>
      </div>
    </div>`;
  main.appendChild(sec);
  $('#hmAdd').innerHTML = Object.keys(HALL.TYPES).filter(k => k !== 'table').map(k => `<button class="btn btn-line btn-sm" type="button" data-hm="add:${k}">${E(HALL.TYPES[k].name.replace(/ \(.*\)/, ''))}</button>`).join('');

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    gate();
    const e = evo();
    if (e && seatingOn()) { if (loadedFor !== String(e.id)) loadHall(); else renderAll(); }
    paintQr();
  };

  /* ---------- state ---------- */
  let L = null, tables = [], tablesOk = false, sel = null, dirty = false, loadedFor = null, hasSaved = false, sqlMissing = false, seq = 0;
  const msg = t => { $('#hmMsg').textContent = t || ''; };
  const cur = () => L && L.items.find(i => i.id === sel);
  const setDirty = v => { dirty = v !== false; $('#hmSave').textContent = dirty ? 'Save hall map *' : 'Save hall map'; };
  const isOffline = () => typeof OFFLINE !== 'undefined' && OFFLINE;
  const newId = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  function gate() {
    const on = seatingOn();
    $('#hmOff').hidden = on; $('#hmBody').hidden = !on;
    $('#hmEvent').textContent = evo() ? 'For ' + evo().title : '';
  }

  /* keep the table items in step with the Seating tab (names, seats, side) and drop deleted tables */
  function syncTables() {
    if (!L || !tablesOk) return;
    const m = new Map(tables.map(t => [String(t.id), t]));
    L.items = L.items.filter(i => i.type !== 'table' || m.has(i.tableId));
    L.items.forEach(i => { if (i.type !== 'table') return; const t = m.get(i.tableId); i.label = tlabel(t); i.seats = +t.seats || 0; i.side = t.side || ''; });
  }
  function placeTable(t, x, y) {
    const shape = t.shape === 'long' ? 'rect' : t.shape === 'head' ? 'head' : 'round', z = HALL.tableSize(shape, t.seats);
    const it = { id: newId(), type: 'table', tableId: String(t.id), label: tlabel(t), seats: +t.seats || 0, side: t.side || '', shape, x, y, w: z.w, h: z.h, rot: 0, color: '' };
    L.items.push(it); return it;
  }

  /* ---------- drawing ---------- */
  function renderCanvas() { if (L) $('#hmStage').innerHTML = HALL.svg(L, { edit: true, sel, grid: L.grid }); }
  function renderSettings() {
    $('#hmW').value = L.w; $('#hmH').value = L.h; $('#hmFloor').value = L.floor; $('#hmWall').value = L.wall;
    $('#hmP1').value = L.p1; $('#hmP2').value = L.p2; $('#hmSnap').checked = L.snap; $('#hmGrid').checked = L.grid;
  }
  function renderTables() {
    const box = $('#hmTables');
    if (!tablesOk) { box.innerHTML = '<p class="muted">Could not load the tables. Open the Seating tab, then press Reload.</p>'; return; }
    if (!tables.length) { box.innerHTML = '<p class="muted">No tables yet. Create them in the Seating tab, then place them here.</p>'; return; }
    const placed = new Set(L.items.filter(i => i.type === 'table').map(i => i.tableId)), left = tables.filter(t => !placed.has(String(t.id))).length;
    box.innerHTML = (left ? `<button class="btn btn-acc btn-sm" type="button" data-hm="placeall" style="margin-bottom:8px">Place all ${left} unplaced tables</button><p class="muted" style="margin-bottom:8px">Guests at a table that is not on the map are told to ask an usher.</p>` : '') +
      tables.map(t => `<div class="hm-tr"><span><b>${E(tlabel(t))}</b> <small class="muted">${+t.seats} seats</small></span>${placed.has(String(t.id)) ? '<span class="pill ok">On map</span>' : `<button class="btn btn-line btn-sm" type="button" data-hm="place:${E(t.id)}">Place</button>`}</div>`).join('');
  }
  function renderInsp() {
    const it = cur(), b = $('#hmInsp');
    if (!it) { b.innerHTML = '<p class="muted">Click something on the map to edit it, or drag it to move it.</p>'; return; }
    const T = HALL.TYPES[it.type], tb = it.type === 'table', shapes = { round: 'Round', square: 'Square', rect: 'Rectangle', head: 'Head table' };
    b.innerHTML = `<div class="hm-f"><strong>${E(T.name)}${tb ? ': ' + E(it.label) : ''}</strong>
      ${tb ? '<p class="muted">Name and seats come from the Seating tab.</p>' : `<label>Text on it<input class="in" id="hiLabel" maxlength="40" value="${E(it.label)}" placeholder="${E(T.label)}"></label>`}
      <div class="hm-row"><label>Width (m)<input class="in" id="hiW" type="number" min=".2" step=".1" value="${+it.w.toFixed(2)}"></label><label>Height (m)<input class="in" id="hiH" type="number" min=".2" step=".1" value="${+it.h.toFixed(2)}"></label></div>
      <div class="hm-row"><label>Turn (degrees)<input class="in" id="hiRot" type="number" step="5" value="${Math.round(it.rot)}"></label><label>Colour<input id="hiColor" type="color" value="${it.color || T.color || '#ffffff'}" style="height:42px;padding:2px"></label></div>
      ${tb ? `<label>Table shape<select class="in" id="hiShape">${HALL.SHAPES.map(s => `<option value="${s}"${s === it.shape ? ' selected' : ''}>${shapes[s]}</option>`).join('')}</select></label>` : ''}
      <div class="hm-act"><button class="btn btn-line btn-sm" type="button" data-hm="rot">Turn 15&deg;</button>
      ${tb ? '<button class="btn btn-line btn-sm" type="button" data-hm="resetcolor">Side colour</button>' : '<button class="btn btn-line btn-sm" type="button" data-hm="dup">Duplicate</button>'}
      <button class="btn btn-line btn-sm" type="button" data-hm="del">${tb ? 'Remove from hall' : 'Delete'}</button></div></div>`;
  }
  function renderAll() { if (!L) return; renderSettings(); renderCanvas(); renderInsp(); renderTables(); setDirty(dirty); }

  /* ---------- load / save ---------- */
  async function loadHall(quiet) {
    const e = evo(); if (!e) return;
    const id = String(e.id), my = ++seq; loadedFor = id;
    if (!quiet) msg('Loading...');
    let h, s;
    try { [h, s] = await Promise.all([sb.rpc('hall_load', { p_event: e.id }), sb.rpc('seating_load', { p_event: e.id })]); }
    catch (x) { msg('Could not load. Check your connection, then press Reload.'); return; }
    if (my !== seq || !evo() || String(evo().id) !== id) return;
    sqlMissing = false;
    if (h.error) {
      if (/function|does not exist|schema cache|Could not find/i.test(h.error.message || '')) { sqlMissing = true; msg('Run hall.sql in Supabase first.'); } else msg(h.error.message);
      hasSaved = false; L = HALL.blank();
    } else { hasSaved = !!h.data; L = h.data ? HALL.norm(h.data) : HALL.blank(); if (!quiet || !$('#hmMsg').textContent.startsWith('Run')) msg(''); }
    tablesOk = !s.error && !!s.data; tables = tablesOk ? (s.data.tables || []) : [];
    syncTables(); sel = null; dirty = false; sig = '';
    renderAll();
  }
  async function save() {
    const e = evo(); if (!L || !e) return;
    syncTables();
    const b = $('#hmSave'); b.disabled = true; msg('Saving...');
    const { error } = await sb.rpc('hall_save', { p_event: e.id, p_layout: L });
    b.disabled = false;
    if (error) { msg(/function|does not exist|schema cache|Could not find/i.test(error.message || '') ? 'Run hall.sql in Supabase first.' : error.message); return say('Could not save the hall map'); }
    hasSaved = true; sqlMissing = false; sig = ''; setDirty(false); msg('Saved. Guests who scan the door QR now see this map.'); say('Hall map saved');
  }

  /* ---------- clicks ---------- */
  sec.addEventListener('click', e => {
    const b = e.target.closest('[data-hm]'); if (!b) return;
    const [a, arg] = b.dataset.hm.split(/:(.*)/);
    if (a === 'save') return save();
    if (a === 'reload') { if (dirty && !confirm('Throw away your unsaved changes?')) return; return loadHall(); }
    if (!L) return;
    const it = cur();
    if (a === 'add') {
      const T = HALL.TYPES[arg]; if (!T) return;
      const n = { id: newId(), type: arg, x: L.w / 2, y: L.h / 2, w: T.w, h: T.h, rot: 0, color: '', label: '', tableId: '', shape: '', seats: 0, side: '' };
      L.items.push(n); sel = n.id;
    } else if (a === 'place') {
      const t = tables.find(x => String(x.id) === arg); if (!t) return;
      sel = placeTable(t, L.w / 2, L.h / 2).id;
    } else if (a === 'placeall') {
      const placed = new Set(L.items.filter(i => i.type === 'table').map(i => i.tableId));
      const stg = L.items.find(i => i.type === 'stage');
      let x = 3, y = (stg ? stg.y + stg.h / 2 : 1) + 3.2, rowH = 0;
      tables.filter(t => !placed.has(String(t.id))).forEach(t => {
        const shape = t.shape === 'long' ? 'rect' : t.shape === 'head' ? 'head' : 'round', z = HALL.tableSize(shape, t.seats);
        if (x + z.w > L.w - 2) { x = 3; y += rowH + 2.4; rowH = 0; }
        placeTable(t, x + z.w / 2, y + z.h / 2); x += z.w + 2.4; rowH = Math.max(rowH, z.h);
      });
      sel = null;
    } else if (!it) return;
    else if (a === 'rot') it.rot = (Math.round(it.rot) + 15) % 360;
    else if (a === 'resetcolor') it.color = '';
    else if (a === 'dup') { const c = Object.assign({}, it, { id: newId(), x: clamp(it.x + 1, 0, L.w), y: clamp(it.y + 1, 0, L.h) }); L.items.push(c); sel = c.id; }
    else if (a === 'del') { L.items = L.items.filter(i => i !== it); sel = null; }
    setDirty(); renderAll();
  });

  /* ---------- typing in settings and inspector ---------- */
  sec.addEventListener('input', e => {
    if (!L) return;
    const t = e.target, id = t.id, it = cur();
    if (id === 'hmW' || id === 'hmH') { if (!(+t.value >= 6)) return; L[id === 'hmW' ? 'w' : 'h'] = Math.min(100, +t.value); }
    else if (id === 'hmFloor') L.floor = t.value; else if (id === 'hmWall') L.wall = t.value;
    else if (id === 'hmP1') L.p1 = t.value; else if (id === 'hmP2') L.p2 = t.value;
    else if (id === 'hmSnap') L.snap = t.checked; else if (id === 'hmGrid') L.grid = t.checked;
    else if (it && id === 'hiLabel') it.label = t.value.slice(0, 40);
    else if (it && id === 'hiW') it.w = clamp(+t.value || it.w, 0.2, 100);
    else if (it && id === 'hiH') it.h = clamp(+t.value || it.h, 0.2, 100);
    else if (it && id === 'hiRot') it.rot = (+t.value || 0) % 360;
    else if (it && id === 'hiColor') it.color = t.value;
    else if (it && id === 'hiShape') { it.shape = t.value; const z = HALL.tableSize(it.shape, it.seats || 8); it.w = z.w; it.h = z.h; $('#hiW').value = +z.w.toFixed(2); $('#hiH').value = +z.h.toFixed(2); }
    else return;
    setDirty(); renderCanvas();
  });

  /* ---------- drag on the map ---------- */
  const stage = $('#hmStage');
  let drag = null;
  const wpt = e => { const s = stage.querySelector('svg'), p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(s.getScreenCTM().inverse()); };
  stage.addEventListener('pointerdown', e => {
    if (!L) return;
    const g = e.target.closest('[data-id]'), id = g ? g.dataset.id : null;
    if (id !== sel) { sel = id; renderCanvas(); renderInsp(); }
    if (!id) return;
    const it = cur(), p = wpt(e);
    drag = { id, ox: it.x - p.x, oy: it.y - p.y, moved: false };
    stage.setPointerCapture(e.pointerId); e.preventDefault();
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    const it = L.items.find(i => i.id === drag.id); if (!it) return;
    const p = wpt(e); let x = p.x + drag.ox, y = p.y + drag.oy;
    if (L.snap) { x = Math.round(x * 4) / 4; y = Math.round(y * 4) / 4; }
    it.x = clamp(x, 0, L.w); it.y = clamp(y, 0, L.h); drag.moved = true;
    const g = stage.querySelector('[data-id="' + (window.CSS && CSS.escape ? CSS.escape(drag.id) : drag.id) + '"]');
    if (g) g.setAttribute('transform', HALL.tf(it));
  });
  const endDrag = () => { if (drag && drag.moved) { setDirty(); renderInsp(); } drag = null; };
  stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);

  document.addEventListener('keydown', e => {
    if (sec.hidden || !L || !sel || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const it = cur(); if (!it) return;
    const k = e.key, step = e.shiftKey ? 1 : 0.25;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); L.items = L.items.filter(i => i !== it); sel = null; }
    else if (k.startsWith('Arrow')) { e.preventDefault(); it.x = clamp(it.x + (k === 'ArrowRight' ? step : k === 'ArrowLeft' ? -step : 0), 0, L.w); it.y = clamp(it.y + (k === 'ArrowDown' ? step : k === 'ArrowUp' ? -step : 0), 0, L.h); }
    else return;
    setDirty(); renderAll();
  });

  /* ================================================================== SEAT FINDER QR */
  function qrCanvas(text, px) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), cell = Math.max(2, Math.ceil(px / (n + 8)));
    const c = document.createElement('canvas'); c.width = c.height = (n + 8) * cell;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * cell, (i + 4) * cell, cell, cell);
    return c;
  }
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
  }
  const toPng = c => new Promise(r => c.toBlob(r, 'image/png'));

  async function poster() {
    const e = evo(); if (!e || typeof qrcode !== 'function') return say('The QR tool did not load. Reload the page.');
    try { await Promise.all([document.fonts.load('700 100px "Playfair Display"'), document.fonts.load('600 40px Montserrat')]); } catch (x) { /* fallback fonts */ }
    const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#ffc2d9'); g.addColorStop(0.5, '#ee6fa0'); g.addColorStop(1, '#c2275f');
    x.fillStyle = g; x.fillRect(0, 0, W, 26); x.fillRect(0, H - 26, W, 26);
    x.textAlign = 'center';
    x.fillStyle = '#2a1620'; x.font = '700 120px "Playfair Display",Georgia,serif'; x.fillText('Find Your Seat', W / 2, 230);
    x.fillStyle = '#8f1f4c'; x.font = '500 52px Montserrat,Arial,sans-serif'; x.fillText(e.title, W / 2, 320);
    x.imageSmoothingEnabled = false; x.drawImage(qrCanvas(findUrl(), 900), (W - 860) / 2, 420, 860, 860);
    x.fillStyle = '#2a1620'; x.font = '600 46px Montserrat,Arial,sans-serif'; x.fillText('Scan with your phone camera', W / 2, 1385);
    x.fillStyle = '#6b4a58'; x.font = '500 36px Montserrat,Arial,sans-serif'; x.fillText('Type your name and follow the glowing path to your table', W / 2, 1450);
    if (e.planner) { x.font = '500 30px Montserrat,Arial,sans-serif'; x.fillText('Planned by ' + e.planner, W / 2, H - 80); }
    saveBlob(await toPng(c), 'seat-finder-poster-' + e.slug + '.png'); say('Poster downloaded');
  }

  const QR_HTML = `<div class="hq"><canvas class="hq-c" width="190" height="190"></canvas><div style="flex:1;min-width:230px">
    <h3 style="margin-bottom:8px">Seat finder QR (for the hall door)</h3>
    <p class="muted">Print it and put it at the entrance. Guests scan it, type their name, and see a glowing path from the door to their table.</p>
    <p class="muted hq-link" style="margin-top:6px"></p>
    <div class="hq-b"><button class="btn btn-acc btn-sm" type="button" data-hq="poster">Download door poster</button>
      <button class="btn btn-line btn-sm" type="button" data-hq="png">Download QR only</button>
      <button class="btn btn-line btn-sm" type="button" data-hq="copy">Copy link</button>
      <a class="btn btn-line btn-sm" data-hq-open target="_blank" rel="noopener">Open guest page</a></div>
    <p class="hq-warn" style="font-weight:600;margin-top:8px;color:var(--warn)"></p></div></div>`;

  function paintQr() {
    const e = evo(), on = !!e && seatingOn();
    $$('.hq-host').forEach(h => {
      h.hidden = !on; if (!on) return;
      if (!h.firstChild) h.innerHTML = QR_HTML;
      const url = findUrl(), cv = $('.hq-c', h);
      if (typeof qrcode === 'function') { const q = qrCanvas(url, 190); cv.width = q.width; cv.height = q.height; cv.getContext('2d').drawImage(q, 0, 0); }
      $('.hq-link', h).textContent = url;
      $('[data-hq-open]', h).href = url;
      $('.hq-warn', h).textContent = sqlMissing ? 'Run hall.sql in Supabase first, then design the hall.' : !hasSaved ? 'The hall map is not saved yet. Open the Hall map tab, place your tables and press Save, or guests will see "not ready".' : '';
    });
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-hq]'); if (!b || !evo()) return;
    const a = b.dataset.hq;
    if (a === 'poster') return poster();
    if (a === 'png') { if (typeof qrcode !== 'function') return say('The QR tool did not load.'); saveBlob(await toPng(qrCanvas(findUrl(), 1000)), 'seat-finder-qr-' + evo().slug + '.png'); return say('QR downloaded'); }
    if (a === 'copy') { try { await navigator.clipboard.writeText(findUrl()); say('Link copied'); } catch (x) { window.prompt('Copy this link:', findUrl()); } }
  });

  /* ---------- keep everything in step with the dashboard ---------- */
  const ov = $('#v-overview');
  if (ov) {
    const box = document.createElement('div'); box.id = 'hqOv'; box.className = 'box hq-host'; box.style.marginBottom = '22px'; box.hidden = true;
    const cards = $('#cards'); if (cards) cards.after(box); else ov.appendChild(box);
  }
  const host = $('#hmQr'); host.hidden = true;
  let sig = '';
  setInterval(() => {
    const e = evo(), on = seatingOn();
    btn.hidden = !on;
    if (!sec.hidden) gate();
    if (e && on && loadedFor !== String(e.id) && !isOffline()) loadHall(true);
    const s = [e && e.id, e && e.slug, on, hasSaved, sqlMissing].join('|');
    if (s !== sig) { sig = s; paintQr(); }
  }, 1500);
  const evSel = $('#evSel'); if (evSel) evSel.addEventListener('change', () => { sel = null; sig = ''; });
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
})();