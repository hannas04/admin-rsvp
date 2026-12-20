/* hall-module.js  (v2)
   Adds to the admin dashboard, ONLY for events where seating is switched on:
   1. a "Hall map" tab: a realistic hall plan with flowers, colours, chairs, decor and your own items,
      real measurements (hall, ceiling, every table and item, the gaps between them), undo and a 3D view.
   2. the celebrant's guest list: a link she fills in like a spreadsheet. Her names show on your map.
   3. a "Seat finder QR" for the hall door, shown on Overview and in the Hall map tab.
   Needs hall.sql (already run before), hall-sheet.sql (run once for the guest list) and
   hall-render.js loaded BEFORE this file:
       <script src="hall-render.js?v=3"></script>
       <script src="hall-module.js?v=3"></script>
*/
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined' || typeof HALL === 'undefined') return;

  /* ===== SETTING: where you uploaded find-seat.html (same folder as ticket.html is fine) ===== */
  const FIND_PAGE = 'https://hannas04.github.io/find-seats/';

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
  #v-hall .hm-grid>.box:first-child{position:sticky;top:10px}
  @media(max-width:1000px){#v-hall .hm-grid{grid-template-columns:1fr}#v-hall .hm-grid>.box:first-child{position:static}}
  #hmStage{width:100%;touch-action:none;border:1px solid var(--hair);border-radius:12px;overflow:hidden;background:#fff;user-select:none}
  #hmStage svg{display:block;width:100%;height:auto}
  #v-hall .hm-side .box,#v-hall .hq-host{margin-bottom:14px}
  .hm-add{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:10px}
  .hm-g{font-size:.7rem;font-weight:700;color:var(--soft);text-transform:uppercase;margin-bottom:4px}
  .hm-tools{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
  .hm-tools .on{background:var(--hi);border-color:var(--acc)}
  .hm-view.tilt{perspective:1300px;padding:0 0 10px}
  .hm-view.tilt #hmStage{transform:rotateX(42deg) scale(.96);transform-origin:50% 60%;box-shadow:0 30px 40px rgba(0,0,0,.25);touch-action:auto}
  #hmStage{transition:transform .5s}
  .hm-note{border:1px solid var(--acc);background:var(--hi);border-radius:10px;padding:10px 12px;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
  .hm-sheets{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin-top:12px}
  .hm-card{border:1px solid var(--hair);border-radius:12px;padding:10px 12px}
  .hm-card h4{display:flex;justify-content:space-between;gap:8px;margin-bottom:4px}
  .hm-g1{display:grid;grid-template-columns:1fr 110px 30px;gap:6px;align-items:center;padding:6px 0;border-top:1px solid var(--hair)}
  .hm-g1 select{min-width:0;padding:4px}
  .hm-g1 small{display:block;color:var(--soft)}
  .hm-over{color:var(--bad)}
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
        <div class="box"><h3>Drag things to place them. Click one to edit it.</h3>
          <div id="hmNew"></div>
          <div class="hm-tools">
            <button class="btn btn-line btn-sm" type="button" data-hm="undo" id="hmUndo">Undo</button>
            <button class="btn btn-line btn-sm" type="button" data-hm="measure" id="hmMeas">Show measurements</button>
            <button class="btn btn-line btn-sm" type="button" data-hm="tilt" id="hmTilt">3D view</button>
            <button class="btn btn-line btn-sm" type="button" data-hm="picture">Download picture</button>
            <button class="btn btn-line btn-sm" type="button" data-hm="sizes">Download measurements</button></div><div class="hm-tools" id="hmSideTools" hidden><button class="btn btn-line btn-sm" type="button" data-hm="flipsides">Swap groom / bride sides</button><button class="btn btn-line btn-sm" type="button" data-hm="sidesplit">Put each side on its half</button><span class="muted" id="hmSideNote"></span>
          </div>
          <div class="hm-view" id="hmView"><div id="hmStage"></div></div>
          <p class="muted" style="margin-top:10px">Tip: click an item to see the free space around it. <b style="color:var(--bad)">Red</b> means less than 90 cm, too tight to walk. The guide starts at the first <b>Entrance</b>. Arrow keys nudge, Delete removes.</p></div>
        <div class="hm-side">
          <div class="box"><h3>Selected</h3><div id="hmInsp"></div></div>
          <div class="box"><h3>Add to the hall</h3><div id="hmAdd"></div></div>
          <div class="box"><h3>All tables: chairs and flowers</h3><div class="hm-f">
            <div class="hm-row"><label>Chairs<select class="in" id="hmChair"></select></label><label>Tablecloth<input id="hmCloth" type="color" style="height:42px;padding:2px"></label></div>
            <div class="hm-row"><label>Flowers<select class="in" id="hmFlower"></select></label><label>Flower colour<input id="hmFc" type="color" style="height:42px;padding:2px"></label></div>
            <button class="btn btn-line btn-sm" type="button" data-hm="styleall">Make every table the same</button></div></div>
          <div class="box"><h3>Hall size and floor</h3><div class="hm-f" id="hmSet">
            <div class="hm-row"><label>Width (m)<input class="in" id="hmW" type="number" min="6" max="100" step=".1"></label><label>Length (m)<input class="in" id="hmH" type="number" min="6" max="100" step=".1"></label></div>
            <div class="hm-row"><label>Ceiling height (m)<input class="in" id="hmCeil" type="number" min="2" max="20" step=".1"></label><label>Guest step length (m)<input class="in" id="hmStep" type="number" min=".4" max="1" step=".05"></label></div>
            <label>Floor type<select class="in" id="hmStyle"></select></label>
            <div class="hm-row"><label>Floor colour<input id="hmFloor" type="color" style="height:42px;padding:2px"></label><label>Wall colour<input id="hmWall" type="color" style="height:42px;padding:2px"></label></div>
            <div class="hm-row"><label>Guide line<input id="hmP1" type="color" style="height:42px;padding:2px"></label><label>"Your table" colour<input id="hmP2" type="color" style="height:42px;padding:2px"></label></div>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="hmSnap"> Snap to a 25 cm grid</label>
            <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="hmGrid"> Show 1 m grid</label></div></div>
          <div class="box"><h3>Tables from Seating</h3><div id="hmTables"></div></div>
        </div>
      </div>
      <div class="box" id="hmList" style="margin-top:14px"></div>
    </div>`;
  main.appendChild(sec);
  const opts = o => Object.entries(o).map(([k, v]) => `<option value="${k}">${E(v)}</option>`).join('');
  const chairNames = Object.fromEntries(Object.keys(HALL.CHAIRS).map(k => [k, k[0].toUpperCase() + k.slice(1)]));
  $('#hmChair').innerHTML = opts(chairNames); $('#hmFlower').innerHTML = opts(HALL.FLOWERS); $('#hmStyle').innerHTML = opts(HALL.FLOORS);
  const groups = {};
  Object.entries(HALL.TYPES).forEach(([k, t]) => { if (k !== 'table') (groups[t.group] = groups[t.group] || []).push([k, t.name.replace(/ \(.*\)/, '')]); });
  $('#hmAdd').innerHTML = Object.entries(groups).map(([g, list]) => `<div class="hm-g">${E(g)}</div><div class="hm-add">${list.map(([k, n]) => `<button class="btn btn-line btn-sm" type="button" data-hm="add:${k}">${E(n)}</button>`).join('')}</div>`).join('');
  const head = $('.invoice-actions', sec);
  head.insertAdjacentHTML('afterbegin', '<button class="btn btn-line btn-sm" type="button" data-hm="tolist">Celebrant\'s guest list</button>');

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    gate();
    const e = evo();
    if (e && seatingOn()) { if (loadedFor !== String(e.id)) loadHall(); else { renderAll(); refreshTables().then(refreshSheet); } }
    paintQr();
  };

  const sheetKey = () => 'hall-sheet-on-v1-' + (evo() ? evo().id : '');
  const sheetOn = () => !!evo() && lsGet(sheetKey()) === 'yes';

  /* ---------- state ---------- */
  let L = null, tables = [], tablesOk = false, sel = null, dirty = false, loadedFor = null, hasSaved = false, sqlMissing = false, seq = 0;
  let wedSet = { wedding: false, groom_label: 'Groom', bride_label: 'Bride' };
  const sideName = k => k === 'groom' ? wedSet.groom_label + "'s side" : k === 'bride' ? wedSet.bride_label + "'s side" : '';
  const wedRule = () => (window.RULE && RULE.wed ? RULE.wed() : { on: false, groom: 0, bride: 0 });
  const msg = t => { $('#hmMsg').textContent = t || ''; };
  const cur = () => L && L.items.find(i => i.id === sel);
  const setDirty = v => { dirty = v !== false; $('#hmSave').textContent = dirty ? 'Save hall map *' : 'Save hall map'; };
  const isOffline = () => typeof OFFLINE !== 'undefined' && OFFLINE;
  const newId = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  let undo = [], lastKey = '', tilted = false, drag = null;
  const remember = key => {   /* call BEFORE changing the map. Typing in the same box counts as one change */
    if (key && key === lastKey) return;
    lastKey = key || ''; undo.push(JSON.stringify(L)); if (undo.length > 60) undo.shift(); $('#hmUndo').disabled = false;
  };
  const low = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

  /* who sits at each table: dashboard guests (RSVPs) plus the celebrant's list, same name counted once */
  function seated() {
    const m = {};
    const add = (tid, name, plus, from) => {
      const t = m[tid] = m[tid] || { n: 0, names: new Map() };
      if (t.names.has(low(name))) return;
      t.names.set(low(name), { name, plus, from }); t.n += 1 + plus;
    };
    const cardsAt = {};
    if (typeof R !== 'undefined' && Array.isArray(R)) R.forEach(g => {
      if (!g.table_id || g.status !== 'attending') return;
      if (RULE.isFormPass(g)) return;
      if (g.source === 'batch') cardsAt[String(g.table_id)] = (cardsAt[String(g.table_id)] || 0) + 1 + (+g.plus_ones || 0);
      else add(String(g.table_id), g.name, +g.plus_ones || 0, 'RSVP');
    });
    Object.keys(cardsAt).forEach(k => { const t = m[k] = m[k] || { n: 0, names: new Map() }; t.n += cardsAt[k]; });
    if (sh && sheetOn()) {
      const tid = new Map(sh.doc.tables.map(t => [t.k, t.tid]));
      sh.doc.guests.forEach(g => { if (tid.get(g.t) && g.name.trim()) add(tid.get(g.t), g.name, g.plus, "Celebrant's list"); });
    }
    return m;
  }
  const counts = () => Object.fromEntries(Object.entries(seated()).map(([k, v]) => [k, v.n]));

  /* a free place on the floor, nearest to the wanted point */
  function findSpot(w, h, wx, wy, side) {
    let x0 = w / 2 + 0.8, x1 = L.w - w / 2 - 0.8;
    if (wedSet.wedding && (side === 'groom' || side === 'bride')) {
      const right = (side === 'groom') === (L.groomRight !== false);
      const a = right ? Math.max(x0, L.w / 2 + w / 2 + 0.3) : x0, b = right ? x1 : Math.min(x1, L.w / 2 - w / 2 - 0.3);
      if (a <= b) { x0 = a; x1 = b; wx = right ? L.w * 0.75 : L.w * 0.25; }
    }
    const solid = L.items.filter(i => HALL.TYPES[i.type].blocks || ['entrance', 'dance', 'rug'].includes(i.type));
    const rad = i => { const r = i.rot * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)); return { x: i.w / 2 * c + i.h / 2 * s, y: i.w / 2 * s + i.h / 2 * c }; };
    const boxes = solid.map(i => ({ x: i.x, y: i.y, r: rad(i), pad: i.type === 'table' ? 1.9 : 1 }));
    let best = null, bd = 1e9;
    for (let y = h / 2 + 0.8; y <= L.h - h / 2 - 0.8; y += 0.5) for (let x = x0; x <= x1; x += 0.5) {
      const d = Math.hypot(x - wx, y - wy); if (d >= bd) continue;
      if (boxes.every(b => Math.abs(x - b.x) >= w / 2 + b.r.x + b.pad || Math.abs(y - b.y) >= h / 2 + b.r.y + b.pad)) { best = { x, y }; bd = d; }
    }
    return best || { x: clamp(wx, 0, L.w), y: clamp(wy, 0, L.h) };
  }

  function gate() {
    const on = seatingOn();
    $('#hmOff').hidden = on; $('#hmBody').hidden = !on;
    $('#hmEvent').textContent = evo() ? 'For ' + evo().title : '';
  }

  /* keep the table items in step with the Seating tab (names, seats, side) and drop deleted tables */
  function syncTables() {
    if (!L || !tablesOk) return;
    tables = SIDES.apply(tables, sh && sheetOn() ? sh.doc : null);
    L.wed = !!wedSet.wedding; L.groomLabel = wedSet.groom_label; L.brideLabel = wedSet.bride_label;
    const m = new Map(tables.map(t => [String(t.id), t]));
    L.items = L.items.filter(i => i.type !== 'table' || m.has(i.tableId));
    L.items.forEach(i => { if (i.type !== 'table') return; const t = m.get(i.tableId); i.label = tlabel(t); i.seats = +t.seats || 0; i.side = t.side || ''; });
  }
  function placeAll() {
    const placed = new Set(L.items.filter(i => i.type === 'table').map(i => i.tableId));
    const stg = L.items.find(i => i.type === 'stage'), top = (stg ? stg.y + stg.h / 2 : 1) + 2.5;
    tables.filter(t => !placed.has(String(t.id))).forEach(t => {
      const z = HALL.tableSize(t.shape === 'long' ? 'rect' : t.shape === 'head' ? 'head' : 'round', t.seats), p = findSpot(z.w, z.h, L.w / 2, top + 1.5, t.side);
      placeTable(t, p.x, p.y);
    });
  }
  /* put every table from the Table names / Seating tabs on the map if it is not there yet */
  function autoPlace() {
    if (!L || !tablesOk) return 0;
    const before = L.items.filter(i => i.type === 'table').length;
    placeAll();
    const n = L.items.filter(i => i.type === 'table').length - before;
    if (n > 0) setDirty();
    return n;
  }
  const placedNote = n => 'Placed ' + n + ' table' + (n === 1 ? '' : 's') + ' from your table list. Drag them where you want, then press Save hall map.';
  function placeTable(t, x, y) {
    const shape = t.shape === 'long' ? 'rect' : t.shape === 'head' ? 'head' : 'round', z = HALL.tableSize(shape, t.seats);
    const it = HALL.norm({ w: L.w, h: L.h, items: [{ id: newId(), type: 'table', tableId: String(t.id), label: tlabel(t), seats: +t.seats || 0, side: t.side || '', shape, x, y, w: z.w, h: z.h }] }).items[0];
    L.items.push(it); HALL.keepSide(L, it); return it;
  }

  /* ---------- drawing ---------- */
  function renderCanvas() { if (L) { occSig = JSON.stringify(counts()); $('#hmStage').innerHTML = HALL.svg(L, { edit: true, sel, grid: L.grid, measure: L.measure, occupancy: counts() }); } }
  let occSig = '';
  function renderSettings() {
    const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
    set('#hmW', L.w); set('#hmH', L.h); set('#hmCeil', L.ceil); set('#hmStep', L.step); set('#hmStyle', L.floorStyle);
    set('#hmFloor', L.floor); set('#hmWall', L.wall); set('#hmP1', L.p1); set('#hmP2', L.p2);
    set('#hmChair', L.chair); set('#hmCloth', L.cloth); set('#hmFlower', L.flower); set('#hmFc', L.fc);
    $('#hmSnap').checked = L.snap; $('#hmGrid').checked = L.grid;
    $('#hmMeas').classList.toggle('on', L.measure); $('#hmTilt').classList.toggle('on', tilted); $('#hmView').classList.toggle('tilt', tilted);
    $('#hmUndo').disabled = !undo.length;
    $('#hmSideTools').hidden = !wedSet.wedding;
    $('#hmSideNote').textContent = (L.groomRight !== false
      ? wedSet.bride_label + "'s side on the LEFT, " + wedSet.groom_label + "'s side on the RIGHT"
      : wedSet.groom_label + "'s side on the LEFT, " + wedSet.bride_label + "'s side on the RIGHT") + ' (facing the stage).';
  }
  function renderTables() {
    const box = $('#hmTables');
    if (!tablesOk) { box.innerHTML = '<p class="muted">Could not load the tables. Open the Seating tab, then press Reload.</p>'; return; }
    if (!tables.length) { box.innerHTML = '<p class="muted">No tables yet. Create them in the Seating tab, or from the celebrant\'s list below.</p>'; return; }
    const placed = new Set(L.items.filter(i => i.type === 'table').map(i => i.tableId)), left = tables.filter(t => !placed.has(String(t.id))).length, c = counts(), w = wedRule();
    const wedOn = !!wedSet.wedding, isSide = k => k === 'groom' || k === 'bride';
    const tag = k => isSide(k) ? ' <span class="pill" style="background:' + (k === 'groom' ? '#3a7bd5' : 'var(--acc)') + ';color:#fff">' + E(sideName(k)) + '</span>' : '';
    const line = t => {
      const n = c[String(t.id)] || 0, seats = +t.seats || 0;
      const state = n > seats ? 'over by ' + (n - seats) : n === seats ? 'complete \u2713' : (seats - n) + ' left';
      return '<div class="hm-tr"><span><b>' + E(tlabel(t)) + '</b>' + (wedOn ? tag(t.side) : '') + ' <small class="' + (n > seats ? 'hm-over' : 'muted') + '">' + n + ' of ' + seats + ' seats \u00b7 ' + state + '</small></span>' +
        (placed.has(String(t.id)) ? '<span class="pill ok">On map</span>' : '<button class="btn btn-line btn-sm" type="button" data-hm="place:' + E(t.id) + '">Place</button>') + '</div>';
    };
    const sum = (k, want) => {
      const ts = tables.filter(t => t.side === k), n = ts.reduce((a, t) => a + (c[String(t.id)] || 0), 0), seats = ts.reduce((a, t) => a + (+t.seats || 0), 0);
      return '<div class="hm-note" style="margin-bottom:6px"><span><b>' + E(sideName(k)) + '</b>: ' + ts.length + ' table' + (ts.length === 1 ? '' : 's') + ' \u00b7 <b>' + n + '</b> guests' + (want ? ' of ' + want + ' \u00b7 <b>' + Math.max(0, want - n) + '</b> still to come' : '') + ' \u00b7 ' + Math.max(0, seats - n) + ' seats free</span></div>';
    };
    const groups = wedOn ? [['groom', tables.filter(t => t.side === 'groom')], ['bride', tables.filter(t => t.side === 'bride')], ['', tables.filter(t => !isSide(t.side))]] : [['', tables]];
    box.innerHTML = (left ? '<button class="btn btn-acc btn-sm" type="button" data-hm="placeall" style="margin-bottom:8px">Place all ' + left + ' unplaced tables</button><p class="muted" style="margin-bottom:8px">Guests at a table that is not on the map are told to ask an usher.</p>' : '') +
      (wedOn ? sum('groom', w.groom) + sum('bride', w.bride) : '') +
      groups.map(([k, list]) => list.length ? (wedOn ? '<div class="hm-g" style="margin-top:8px">' + E(k ? sideName(k) : 'No side yet') + '</div>' : '') + list.map(line).join('') : '').join('');
  }
  const walkText = it => {
    const p = HALL.plan(L, it.id);
    if (!p) return 'Add an Entrance to measure the walk.';
    return p.fallback ? 'No clear walking path from the entrance. Move things to open an aisle.' : `Walk from the entrance: ${p.len.toFixed(1)} m, about ${Math.round(p.len / L.step)} steps.`;
  };
  const choose = (id, label, map, val, first) => `<label>${label}<select class="in" id="${id}"><option value="">${E(first)}</option>${Object.entries(map).map(([k, v]) => `<option value="${k}"${k === val ? ' selected' : ''}>${E(v)}</option>`).join('')}</select></label>`;
  const colour = (id, label, v) => `<label>${label}<input id="${id}" type="color" value="${v}" style="height:42px;padding:2px"></label>`;
  const number = (id, label, v, step) => `<label>${label}<input class="in" id="${id}" type="number" step="${step}" min="0" value="${v}"></label>`;
  function renderInsp() {
    const it = cur(), b = $('#hmInsp');
    if (!it) { b.innerHTML = '<p class="muted">Click something on the map to edit it, or drag it to move it.</p>'; return; }
    const T = HALL.TYPES[it.type], tb = it.type === 'table', shapes = { round: 'Round', square: 'Square', rect: 'Rectangle', head: 'Head table' };
    const flowery = tb || HALL.FLOWERY.includes(it.type) || ['backdrop', 'cake', 'booth', 'sofa'].includes(it.type);
    const who = tb ? [...((seated()[it.tableId] || {}).names || new Map()).values()] : [];
    b.innerHTML = `<div class="hm-f"><strong>${E(T.name)}${tb ? ': ' + E(it.label) : ''}</strong>
      ${tb ? '<p class="muted">Name and seats come from the Seating tab.</p>' : `<label>${it.type === 'custom' ? 'What is it?' : 'Text on it'}<input class="in" id="hiLabel" maxlength="40" value="${E(it.label)}" placeholder="${E(T.label)}"></label>`}
      <div class="hm-row">${number('hiW', 'Width (m)', +it.w.toFixed(2), '.1')}${number('hiH', 'Length (m)', +it.h.toFixed(2), '.1')}</div>
      <div class="hm-row">${number('hiT', 'Height (m)', +it.t.toFixed(2), '.05')}${number('hiRot', 'Turn (degrees)', Math.round(it.rot), '5')}</div>
      ${it.t > L.ceil ? '<p class="hm-over">This is taller than the ceiling.</p>' : ''}
      <div class="hm-row">${colour('hiColor', tb ? 'Tablecloth' : 'Colour', it.color || (tb ? L.cloth : T.color))}${tb ? choose('hiChair', 'Chairs', chairNames, it.chair, 'Same as all') : ''}</div>
      ${flowery ? `<div class="hm-row">${choose('hiFlower', 'Flowers', HALL.FLOWERS, it.flower, 'Same as all')}${colour('hiFc', 'Flower colour', it.fc || L.fc)}</div>` : ''}
      ${tb ? `<label>Table shape<select class="in" id="hiShape">${HALL.SHAPES.map(s => `<option value="${s}"${s === it.shape ? ' selected' : ''}>${shapes[s]}</option>`).join('')}</select></label>` : ''}
      ${it.type === 'custom' ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="hiRound"${it.shape === 'round' ? ' checked' : ''}> Round shape</label>` : ''}
      ${tb ? `<p class="muted">${E(walkText(it))}</p>` : ''}
      <div class="hm-act"><button class="btn btn-line btn-sm" type="button" data-hm="rot">Turn 15&deg;</button>
      ${tb ? '<button class="btn btn-line btn-sm" type="button" data-hm="resetstyle">Same style as all</button>' : '<button class="btn btn-line btn-sm" type="button" data-hm="dup">Duplicate</button>'}
      <button class="btn btn-line btn-sm" type="button" data-hm="del">${tb ? 'Remove from hall' : 'Delete'}</button></div>
      ${tb ? `<div><b>At this table (${who.reduce((a, g) => a + 1 + g.plus, 0)})</b>${who.length ? who.map(g => `<div class="hm-tr"><span>${E(g.name)}${g.plus ? ' +' + g.plus : ''}</span><small class="muted">${E(g.from)}</small></div>`).join('') : '<p class="muted">Nobody yet.</p>'}</div>` : ''}</div>`;
    if (tb) seatPicker(it, b);
  }
  function seatPicker(it, host) {
    if (typeof R === 'undefined') return;
    const used = counts()[it.tableId] || 0, free = (+it.seats || 0) - used;
    const list = R.filter(g => g.status === 'attending' && g.source !== 'batch' && !g.table_id).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const opts = list.map(g => { const n = 1 + (+g.plus_ones || 0); return `<option value="${E(g.id)}"${n > free ? ' disabled' : ''}>${E(g.name)} (${n})</option>`; }).join('');
    host.insertAdjacentHTML('beforeend', `<div style="margin-top:10px"><b>Seat an RSVP guest here</b> <span class="muted">${free} free</span>
      <select class="in" data-seatrsvp="${E(it.tableId)}" style="margin-top:6px"><option value="">${list.length ? 'Choose a guest...' : 'No unseated RSVP guests'}</option>${opts}</select></div>`);
  }
  sec.addEventListener('change', async e => {
    const tid = e.target.dataset && e.target.dataset.seatrsvp; if (!tid || !e.target.value) return;
    const g = R.find(x => String(x.id) === e.target.value), ev = evo(); if (!g || !ev) return;
    const { error } = await sb.rpc('seat_assign', { p_event: ev.id, p_rows: [{ id: g.id, table_id: tid }] });
    if (error) return say(error.message);
    g.table_id = tid; renderAll(); say(g.name + ' seated');
  });
  function renderAll() { if (!L) return; renderSettings(); renderCanvas(); renderInsp(); renderTables(); renderList(); renderCap(); setDirty(dirty); }

  const capInput = () => ({ per: RULE.per() || 10, want: { groom: RULE.sideNeeded('groom'), bride: RULE.sideNeeded('bride'), total: RULE.needed() } });
  function renderCap() {
    if (!L) return;
    let box = $('#hmCap');
    if (!box) { box = document.createElement('div'); box.id = 'hmCap'; box.className = 'box'; box.style.marginBottom = '14px'; $('#hmQr').after(box); }
    const o = capInput(), need = HALL.sizeNeeded(L, o), has = HALL.holds(L, o), per = o.per, w = RULE.wed();
    const mine = L.items.filter(i => i.type === 'table'), wrong = mine.filter(i => HALL.wrongSide(L, i)).length;
    let rows = '';
    if (L.wed) {
      const line = (s, guests) => {
        const isLeft = (s === 'groom') === (L.groomRight !== true), have = mine.filter(i => i.side === s).length, n = Math.max(have, o.want[s] || 0);
        return '<p>' + SIDES.dot(s) + '<b>' + E(sideName(s)) + '</b> (' + (isLeft ? 'LEFT' : 'RIGHT') + ' of the carpet): ' + (guests ? guests + ' guests, ' : '') + n + ' tables needed, ' + have + ' on the map, room for ' + (isLeft ? has.left : has.right) + '.</p>';
      };
      const none = mine.filter(i => i.side !== 'groom' && i.side !== 'bride').length;
      rows = line('groom', w.groom) + line('bride', w.bride) + (none ? '<p class="hm-over">' + none + ' table(s) have no side yet. Choose it in the Seating tab.</p>' : '');
    } else {
      rows = '<p>' + Math.max(mine.length, o.want.total || 0) + ' tables needed, ' + mine.length + ' on the map, room for ' + (has.left + has.right) + ' (about ' + (has.left + has.right) * per + ' guests).</p>';
    }
    const small = need && (need.w > L.w || need.h > L.h);
    box.innerHTML = '<h3>Hall capacity (' + per + ' seats per table)</h3>' + rows +
      '<p style="font-weight:600;margin-top:8px;color:' + (!need || small ? 'var(--bad)' : 'var(--ok)') + '">' + (!need ? 'Too many tables for a 100 m hall. Use bigger tables or split the event.' : 'Needs about ' + need.w + ' m wide × ' + need.h + ' m long. Your hall on the map is ' + L.w + ' × ' + L.h + ' m.') + '</p>' +
      (wrong ? '<p class="hm-over">' + wrong + ' table(s) are on the wrong side of the carpet.</p>' : '') +
      '<button class="btn btn-acc btn-sm" type="button" data-hm="sidesplit" style="margin-top:8px">Arrange tables' + (L.wed ? ' by side' : '') + '</button>';
  }
  document.addEventListener('rulechange', () => { if (!sec.hidden) renderCap(); });

  /* ---------- load / save ---------- */
  async function loadHall(quiet) {
    const e = evo(); if (!e) return;
    const id = String(e.id), my = ++seq; loadedFor = id;
    if (!quiet) msg('Loading...');
    let h, s;
    try { [h, s] = await Promise.all([sb.rpc('hall_load', { p_event: e.id }), sb.rpc('seating_load', { p_event: e.id })]); }
    catch (x) { if (my === seq) msg('Could not load. Check your connection, then press Reload.'); return; }
    if (my !== seq || !evo() || String(evo().id) !== id) return;
    sqlMissing = false;
    if (h.error) {
      if (/function|does not exist|schema cache|Could not find/i.test(h.error.message || '')) { sqlMissing = true; msg('Run hall.sql in Supabase first.'); } else msg(h.error.message);
      hasSaved = false; L = HALL.blank();
    } else { hasSaved = !!h.data; L = h.data ? HALL.norm(h.data) : HALL.blank(); if (!quiet || !$('#hmMsg').textContent.startsWith('Run')) msg(''); }
    tablesOk = !s.error && !!s.data; tables = tablesOk ? (s.data.tables || []) : [];
    if (tablesOk && s.data.settings) wedSet = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, s.data.settings);
    syncTables(); sel = null; dirty = false; sig = ''; undo = []; lastKey = '';
    const placedNow = autoPlace();
    sh = null; sheetErr = '';
    renderAll();
    if (placedNow) msg(placedNote(placedNow));
    await refreshSheet();
  }
  async function refreshTables() {
    const e = evo(); if (!e || !L) return;
    try {
      const { data, error } = await sb.rpc('seating_load', { p_event: e.id });
      if (error || !data || !evo() || String(evo().id) !== String(e.id)) return;
      const before = JSON.stringify([tables, wedSet]);
      tablesOk = true; tables = SIDES.apply(data.tables || [], sh && sheetOn() ? sh.doc : null);
      if (data.settings) wedSet = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, data.settings);
      if (JSON.stringify([tables, wedSet]) !== before) { syncTables(); const n = autoPlace(); renderAll(); if (n) msg(placedNote(n)); }
    } catch (x) {
      if (tablesOk) return;
      tablesOk = false;
      if ($('#v-hall') && !$('#v-hall').hidden) renderTables();
    }
  }
  async function save() {
    const e = evo(); if (!L || !e) return;
    syncTables();
    const b = $('#hmSave'); b.disabled = true; msg('Saving...');
    try {
      const { error } = await sb.rpc('hall_save', { p_event: e.id, p_layout: L });
      if (error) { msg(/function|does not exist|schema cache|Could not find/i.test(error.message || '') ? 'Run hall.sql in Supabase first.' : error.message); say('Could not save the hall map'); return; }
      hasSaved = true; sqlMissing = false; sig = ''; setDirty(false);
      const blocked = L.items.filter(i => i.type === 'table' && (HALL.plan(L, i.id) || {}).fallback).map(i => i.label);
      msg('Saved. Guests who scan the door QR now see this map.' + (blocked.length ? ' Warning: no clear walking path to ' + blocked.join(', ') + '. Open an aisle and save again.' : ''));
      say('Hall map saved');
    } catch (x) {
      msg('Could not save. Check your connection, then try Save hall map again.');
      say('Could not save the hall map');
    } finally {
      b.disabled = false;
    }
  }

  /* ================================================================== CELEBRANT'S GUEST LIST */
  let sh = null, sheetErr = '', sheetBusy = false;
 const sheetUrl = side => FIND_PAGE + 'list.html?k=' + sh.token + (side ? '&side=' + side + '&w=' + encodeURIComponent(sideName(side)) : '');
  const copyOf = o => JSON.parse(JSON.stringify(o));
  const missing = m => /function|does not exist|schema cache|Could not find/i.test(m || '');

  /* put the Seating tables into the sheet, so the celebrant sees them */
  /* people already covered by table gate passes, per table */
  function cardPeople() {
    const m = {};
    if (typeof R !== 'undefined' && Array.isArray(R)) R.forEach(g => { if (g.source === 'batch' && !RULE.isFormPass(g) && g.table_id && g.status === 'attending') m[String(g.table_id)] = (m[String(g.table_id)] || 0) + 1 + (+g.plus_ones || 0); });
    return m;
  }
  function linkTables() {
    if (!tablesOk) return;
    const D = sh.doc, ids = new Set(tables.map(t => String(t.id)));
    /* rows that start with t_ were copied in from Seating: keep them only if somebody typed a name there */
    D.tables = D.tables.filter(t => D.guests.some(g => g.t === t.k) || (!String(t.k).startsWith('t_') && (!t.tid || ids.has(t.tid))));
    D.tables.forEach(t => { if (t.tid && !ids.has(t.tid)) t.tid = ''; });
    const cardsAt = cardPeople();
    tables.forEach(t => {
      const tid = String(t.id), name = tlabel(t).slice(0, 40), total = +t.seats || 8, left = total - (cardsAt[tid] || 0);
      let row = D.tables.find(x => x.tid === tid) || D.tables.find(x => !x.tid && low(x.name) === low(name));
      if (row) Object.assign(row, { tid, name, seats: Math.max(1, Math.min(60, left)), side: t.side || row.side || '' });
    });
  }
  async function refreshSheet() {
    const e = evo(); if (!e || !L || sheetBusy || isOffline() || !sheetOn()) return;
    if (sh && JSON.stringify(sh.doc) !== JSON.stringify(sh.base)) return saveSheet();
    sheetBusy = true;
    let data, error;
    try { ({ data, error } = await sb.rpc('sheet_admin_get', { p_event: e.id })); }
    catch (x) { error = { message: 'No connection. Press Refresh.' }; }
    sheetBusy = false;
    if (!evo() || String(evo().id) !== String(e.id)) return;
    if (error || !data) { sheetErr = error ? (missing(error.message) ? 'The guest list is not ready in Supabase. Run hall-sheet.sql once, then press Refresh. Supabase says: ' : 'Supabase says: ') + error.message : 'Could not load the guest list (no answer).'; sh = null; renderList(); return; }
    const changed = !sh || sh.version !== data.version || sh.open !== data.open || sh.token !== data.token;
    const doc = HALL.sheetNorm(data.doc);
    sheetErr = ''; sh = { token: data.token, open: data.open, version: data.version, base: doc, doc: copyOf(doc) };
    if (window.passLink !== e.id + data.token) {
      sb.from('sheet_pass_links').upsert({ event_id: e.id, token: data.token }, { onConflict: 'event_id' })
        .then(r => { if (r.error) say('Form passes: ' + r.error.message); else window.passLink = e.id + data.token; });
    }
    linkTables();
    const linked = JSON.stringify(sh.doc) !== JSON.stringify(sh.base);
    if (changed) afterSheet();
    if (linked) await saveSheet();
  }
  async function saveSheet() {
    const e = evo(); if (!e || !sh || sheetBusy) return;
    sheetBusy = true;
    const mine = sh;
    try {
      for (let i = 0; i < 4; i++) {
        const sent = copyOf(mine.doc);
        let data, error;
        try { ({ data, error } = await sb.rpc('sheet_admin_save', { p_event: e.id, p_doc: sent, p_version: mine.version })); }
        catch (x) { error = x; }
        if (error || !data) { say('The guest list is not saved yet'); break; }
        mine.version = data.version;
        if (data.ok) { mine.base = sent; if (JSON.stringify(mine.doc) === JSON.stringify(sent)) break; continue; }
        const server = HALL.sheetNorm(data.doc);   /* the celebrant typed at the same time: keep both */
        mine.doc = HALL.sheetMerge(mine.base, mine.doc, server); mine.base = server;
      }
    } finally {
      sheetBusy = false;
      if (sh === mine) afterSheet();
    }
  }
  function afterSheet() {
    if (!L) return;
    const fresh = newTables().map(t => t.k).join(',');
    if (fresh && fresh !== autoTried && !sheetBusy) { autoTried = fresh; makeTables(); return; }
    if (!drag) { syncTables(); renderCanvas(); renderTables(); if (!$('#hmInsp').contains(document.activeElement)) renderInsp(); }
    const typingNew = $$('#hmList [data-new], #hmList #hmTName').some(i => i.value);
    if (!typingNew && (!$('#hmList').contains(document.activeElement) || document.activeElement.tagName === 'BUTTON')) renderList();
  }

  const newTables = () => sh ? sh.doc.tables.filter(t => !t.tid) : [];
  let autoTried = '';
  window.hallSheetList = () => {
    if (!sh || !sheetOn()) return null;
    const known = new Set(sh.doc.tables.filter(t => t.tid).map(t => t.k));
    return sh.doc.guests.filter(g => g.name.trim() && !known.has(g.t)).map(g => ({ k: g.k, name: g.name, plus: g.plus }));
  };
  window.hallSheetAt = () => {
    const m = {}; if (!sh || !sheetOn()) return m;
    const tid = new Map(sh.doc.tables.map(t => [t.k, t.tid]));
    sh.doc.guests.forEach(g => { const t = tid.get(g.t); if (t && g.name.trim()) m[t] = (m[t] || 0) + 1 + g.plus; });
    return m;
  };
  window.hallSheetAssign = async (gk, tableId) => {
    if (!sh) return false;
    const g = sh.doc.guests.find(x => x.k === gk), t = tables.find(x => String(x.id) === String(tableId));
    let row = sh.doc.tables.find(x => x.tid === String(tableId));
    if (!g || (!row && !t)) return false;
    if (!row) { row = { k: HALL.newKey(), tid: String(t.id), name: tlabel(t).slice(0, 40), seats: +t.seats || 8 }; sh.doc.tables.push(row); }
    g.t = row.k; await saveSheet(); return true;
  };
  window.hallSheetStats = () => {
    if (!sh || !sheetOn()) return { on: false, total: 0, unseated: 0 };
    const known = new Set(sh.doc.tables.map(t => t.k));
    const g = sh.doc.guests.filter(x => x.name.trim());
    const n = l => l.reduce((a, x) => a + 1 + x.plus, 0);
    return { on: true, total: n(g), unseated: n(g.filter(x => !known.has(x.t))) };
  };
  /* ---------- the celebrant's form as it looks in this tab: only the tables that were filled or added ---------- */
  const TICKET = () => (typeof TICKET_PAGE === 'string' ? TICKET_PAGE : 'https://hannas04.github.io/ticket-RSVP/');
  const people = l => l.reduce((a, g) => a + 1 + (+g.plus || 0), 0);
  const named = () => sh.doc.guests.filter(g => g.name.trim());
  const rowSeats = t => t.seats;                                   /* seats left for her names after table cards */
  const passesOf = g => (typeof R !== 'undefined' ? R : []).filter(r => r.source === 'batch' && r.batch_label === RULE.passLabel(g.k))
    .sort((a, b) => (+a.card_no || 0) - (+b.card_no || 0));
  const atTable = t => (t.tid ? (counts()[t.tid] || 0) - (cardPeople()[t.tid] || 0) : people(named().filter(g => g.t === t.k)));
  const isComplete = t => !!t.tid && atTable(t) === rowSeats(t);

  /* why a guest of this size cannot go in (empty text = fine). table may be null for "no table" */
  function blocked(table, size, moving) {
    if (table && atTable(table) + size > rowSeats(table)) return table.name + ' has only ' + Math.max(0, rowSeats(table) - atTable(table)) + ' seat(s) left.';
    if (!moving && RULE.total() && RULE.headcount(named()) + size > RULE.total()) return 'That would pass the total of ' + RULE.total() + ' guests.';
    return '';
  }

  function guestRow(t, g, options) {
    const ps = passesOf(g), size = 1 + g.plus;
    let pass = '';
    if (t.k) {
      if (ps.length && ps.length !== size) pass = `<button class="btn btn-line btn-sm" type="button" data-hm="remake:${E(g.k)}">Seats changed: make new passes</button>`;
      else if (!ps.length && !isComplete(t)) pass = '<small class="muted">Passes unlock when the table is complete</small>';
      else pass = `<button class="btn btn-line btn-sm" type="button" data-hm="dl:${E(g.k)}">Download ${size} pass${size > 1 ? 'es' : ''}</button> ` +
        (g.phone.trim() ? `<button class="btn btn-acc btn-sm" type="button" data-hm="pass:${E(g.k)}">Send on WhatsApp</button>`
          : '<small class="muted">Add a phone number to send</small>');
    }
    return `<div class="hm-g1" style="grid-template-columns:1fr 110px 30px">
      <span><b>${E(g.name)}</b>${size > 1 ? ' <b>+' + g.plus + '</b>' : ''}${g.note ? '<small>' + E(g.note) + '</small>' : ''}</span>
      <select class="in" data-move="${E(g.k)}" aria-label="Move ${E(g.name)}">${options(g)}</select>
      <button class="btn btn-line btn-sm" type="button" data-hm="rmg:${E(g.k)}" aria-label="Remove ${E(g.name)}">&times;</button>
      <input class="in" data-phone="${E(g.k)}" type="tel" maxlength="20" value="${E(g.phone)}" placeholder="Phone number" aria-label="Phone of ${E(g.name)}" style="grid-column:1/-1">
      <span style="grid-column:1/-1">${pass}</span></div>`;
  }

  function renderList() {
    const box = $('#hmList'), note = $('#hmNew');
    if (!sheetOn()) {
      note.innerHTML = '';
      box.innerHTML = `<h3>Celebrant's guest list (optional)</h3><p class="muted">Only needed if the celebrant wants a form to type her own guests, table by table.</p>
        <div class="hm-act" style="margin-top:8px"><button class="btn btn-line btn-sm" type="button" data-hm="sheeton">Turn on the celebrant's guest list</button></div>`;
      return;
    }
    const fresh = newTables();
    note.innerHTML = fresh.length ? `<div class="hm-note"><span><b>${fresh.length}</b> new table${fresh.length > 1 ? 's' : ''} on the form.</span><button class="btn btn-acc btn-sm" type="button" data-hm="mktables">Put on my map</button></div>` : '';
    const title = `<h3>Celebrant's guest list</h3>`;
    if (!sh) { box.innerHTML = title + `<p style="margin-top:8px;font-weight:600">${E(sheetErr || 'Loading...')}</p><button class="btn btn-line btn-sm" type="button" data-hm="refreshlist">Refresh</button>`; return; }
    const G = named(), known = new Set(sh.doc.tables.map(t => t.k));
    const shown = sh.doc.tables.filter(t => !String(t.k).startsWith('t_') || G.some(g => g.t === t.k));
    const options = g => sh.doc.tables.map(t => `<option value="${E(t.k)}"${g.t === t.k ? ' selected' : ''}>${E(t.name)}</option>`).join('') + `<option value=""${known.has(g.t) ? '' : ' selected'}>No table</option>`;
    const card = (t, list) => {
      const n = t.k ? atTable(t) : people(list), over = t.k && n > rowSeats(t), done = t.k && isComplete(t);
      const badge = !t.k ? String(n) : n + ' of ' + rowSeats(t) + (done ? ' ✓ Complete' : over ? ' — too many' : '');
      const sideSel = t => (t.k && wedSet.wedding) ? ' <select class="in" data-tside="' + E(t.k) + '" style="width:auto;padding:4px"><option value="">No side</option><option value="groom"' + (t.side === 'groom' ? ' selected' : '') + '>' + E(sideName('groom')) + '</option><option value="bride"' + (t.side === 'bride' ? ' selected' : '') + '>' + E(sideName('bride')) + '</option></select>' : '';
      return `<div class="hm-card"><h4><span>${SIDES.dot(t.side)}${E(t.name)}${t.k ? ` <button type="button" class="btn btn-line btn-sm" data-hm="rename:${E(t.k)}">Rename</button>` : ''}${sideSel(t)}</span><small class="${over ? 'hm-over' : 'muted'}">${badge}</small></h4>
        ${list.map(g => guestRow(t, g, options)).join('')}
        ${t.k && n < rowSeats(t) ? `<div data-addrow="${E(t.k)}" style="display:grid;gap:6px;margin-top:8px">
          <input class="in" data-new="name" maxlength="60" placeholder="Guest name">
          <div style="display:grid;grid-template-columns:1fr 90px;gap:6px"><input class="in" data-new="phone" type="tel" maxlength="20" placeholder="Phone (optional)">
          <input class="in" data-new="plus" type="number" min="0" max="9" placeholder="+ extra" aria-label="Extra people"></div>
          <button class="btn btn-line btn-sm" type="button" data-hm="addg:${E(t.k)}">Add guest</button></div>` : ''}</div>`;
    };
    const loose = G.filter(g => !known.has(g.t));
    const per = RULE.per(), tot = RULE.total(), need = RULE.needed(), head = RULE.headcount(G);
    const sum = `<div class="hm-note" style="margin-top:10px"><span>${per && tot
      ? `<b>${head}</b> of <b>${tot}</b> guests listed · <b>${per}</b> seats at each table · <b>${tables.length}</b> of <b>${need}</b> tables made${head > tot ? ' · <span class="hm-over">over the total by ' + (head - tot) + '</span>' : ''}`
      : 'No table rule yet. Set the total guests and seats per table on <b>Overview</b>.'}</span></div>`;
    const wed = !!wedSet.wedding;
    const want = k => k === 'groom' ? wedRule().groom : wedRule().bride;
    const listed = k => people(G.filter(g => ((sh.doc.tables.find(t => t.k === g.t) || {}).side || '') === k));
    const sideBlock = k => '<div class="hm-note" style="margin-top:8px"><span><b>' + E(sideName(k)) + '</b> form link<br><small class="hq-link muted">' + E(sheetUrl(k)) + '</small><br><small>' + listed(k) + (want(k) ? ' of ' + want(k) : '') + ' names listed</small></span>' +
      '<span class="hm-act"><button class="btn btn-acc btn-sm" type="button" data-hm="wa:' + k + '">Send on WhatsApp</button><button class="btn btn-line btn-sm" type="button" data-hm="copylist:' + k + '">Copy link</button>' +
      '<a class="btn btn-line btn-sm" target="_blank" rel="noopener noreferrer" href="' + E(sheetUrl(k)) + '">Open</a></span></div>';
    box.innerHTML = title + sum + (wed ? sideBlock('groom') + sideBlock('bride') : '') + `<p class="muted hq-link" style="margin-top:8px">${wed ? '' : E(sheetUrl())}</p>
      <div class="hm-act" style="margin-top:8px">${wed ? '' : '<button class="btn btn-acc btn-sm" type="button" data-hm="wa">Send form on WhatsApp</button>'}
        ${wed ? '' : '<button class="btn btn-line btn-sm" type="button" data-hm="copylist">Copy link</button>'}
        ${wed ? '' : '<a class="btn btn-line btn-sm" target="_blank" rel="noopener noreferrer" href="' + E(sheetUrl()) + '">Open the sheet</a>'}
        <button class="btn btn-line btn-sm" type="button" data-hm="refreshlist">Refresh</button>
        <button class="btn btn-line btn-sm" type="button" data-hm="lock">${sh.open ? 'Stop her editing' : 'Allow editing again'}</button>
        <button class="btn btn-line btn-sm" type="button" data-hm="newlink">New link</button>
        <button class="btn btn-line btn-sm" type="button" data-hm="sheetoff">Turn off</button>
        <button class="btn btn-line btn-sm" type="button" data-hm="listcsv">Download Excel (CSV)</button>
        <button class="btn btn-acc btn-sm" type="button" data-hm="dlall">Download all gate passes (ZIP)</button></div>
      <p style="margin-top:10px;font-weight:600">${people(G)} people on the form${loose.length ? ', ' + people(loose) + ' not on a table' : ''}.${sh.open ? '' : ' Editing is closed.'}</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px"><input class="in" id="hmTName" maxlength="40" placeholder="New table name" style="max-width:260px">${wed ? '<select class="in" id="hmTSide" style="max-width:200px"><option value="">No side</option><option value="groom">' + E(sideName('groom')) + '</option><option value="bride">' + E(sideName('bride')) + '</option></select>' : ''}
        <button class="btn btn-acc btn-sm" type="button" data-hm="addtable">Add table</button></div>
      <div class="hm-sheets">${shown.map(t => card(t, G.filter(g => g.t === t.k))).join('')}${loose.length ? card({ k: '', name: 'No table yet', seats: 0 }, loose) : ''}</div>
      ${shown.length || loose.length ? '' : '<p class="muted" style="margin-top:10px">Nothing filled in yet.</p>'}`;
  }

  /* ---------- table names, guests and gate passes ---------- */
  async function addTable() {
    const name = $('#hmTName').value.trim().slice(0, 40); if (!name) return say('Type a table name first.');
    const listed = sh.doc.tables.find(t => low(t.name) === low(name));
    const t = tables.find(x => low(tlabel(x)) === low(name));
    if (listed && !String(listed.k).startsWith('t_')) return say('That table is already on the form.');
    if (!t && RULE.needed() && tables.length + newTables().length >= RULE.needed()) return say('You already have all ' + RULE.needed() + ' tables for ' + RULE.total() + ' guests.');
    const cardsAt = t ? (cardPeople()[String(t.id)] || 0) : 0, seats = t ? (+t.seats || 8) - cardsAt : (RULE.per() || 10);
    if (seats <= 0) return say(name + ' is already full with table gate passes.');
    if (listed) sh.doc.tables = sh.doc.tables.filter(x => x !== listed);
    const row = { k: HALL.newKey(), tid: t ? String(t.id) : '', name, seats, side: t ? (t.side || '') : (wedSet.wedding ? (($('#hmTSide') || {}).value || '') : '') };
    if (listed) sh.doc.guests.forEach(g => { if (g.t === listed.k) g.t = row.k; });
    sh.doc.tables.push(row);
    $('#hmTName').value = ''; document.activeElement.blur(); renderList(); await saveSheet();
  }
  async function renameTable(k) {
    const row = sh.doc.tables.find(t => t.k === k); if (!row) return;
    const name = (window.prompt('Table name:', row.name) || '').trim().slice(0, 40); if (!name || name === row.name) return;
    if (tables.some(t => String(t.id) !== row.tid && low(tlabel(t)) === low(name))) return say('Another table already has that name.');
    const t = tables.find(x => String(x.id) === row.tid), e = evo();
    if (t) {
      const { error } = await sb.rpc('seating_save_table', { p_event: e.id, p_id: t.id, p_name: name, p_seats: +t.seats, p_side: t.side || '', p_shape: t.shape || 'round' });
      if (error) return say(error.message);
      t.name = name;
    }
    row.name = name; syncTables(); renderAll(); await saveSheet();
  }
  function addGuest(k) {
    const wrap = $$('[data-addrow]').find(x => x.dataset.addrow === k), row = sh.doc.tables.find(t => t.k === k); if (!wrap || !row) return;
    const val = n => $('[data-new="' + n + '"]', wrap).value.trim();
    const name = val('name').slice(0, 60), plus = Math.max(0, Math.min(9, Math.floor(+val('plus')) || 0));
    if (!name) return say('Type the guest name.');
    const why = blocked(row, 1 + plus); if (why) return say(why);
    sh.doc.guests.push({ k: HALL.newKey(), t: k, name, phone: val('phone').slice(0, 20), plus, note: '' });
    document.activeElement.blur(); renderList(); renderCanvas(); renderTables(); renderInsp(); saveSheet();
  }
  async function removePass(g) {
    const ids = passesOf(g).map(p => p.id); if (!ids.length) return true;
    const { data, error } = await sb.from('rsvps').delete().in('id', ids).select('id');
    const gone = new Set((data || []).map(r => r.id));
    R = R.filter(r => !gone.has(r.id));
    if (error || gone.size !== ids.length) { say('Could not cancel all the old passes' + (error ? ': ' + error.message : '.')); return false; }
    return true;
  }
  let passBusy = false;
  async function ensurePasses(e, g) {
    const row = sh.doc.tables.find(t => t.k === g.t), size = 1 + g.plus, label = RULE.passLabel(g.k);
    if (size > 10) throw new Error('At most 10 seats per guest.');
    const find = async () => {
      const r = await sb.from('rsvps').select('*').eq('event_id', e.id).eq('batch_label', label).order('batch_label').order('card_no');
      if (r.error) throw new Error(r.error.message);
      return r.data;
    };
    let list = await find();
    if (!list.length) {
      if (!row || !isComplete(row)) throw new Error('Fill the table first.');
      const made = await sb.rpc('create_card_batch', { p_event: e.id, p_count: size, p_admits: 1, p_label: label });
      if (made.error) throw new Error(made.error.message);
      list = await find();
    }
    if (list.length !== size) throw new Error('Seats changed. Press "make new passes" first.');
    if (row && row.tid) {
      const a = await sb.rpc('seat_assign', { p_event: e.id, p_rows: list.map(p => ({ id: p.id, table_id: row.tid })) });
      if (a.error) throw new Error(a.error.message);
    }
    for (let i = 0; i < list.length; i++) {
      const name = i ? g.name.slice(0, 48) + ' (guest ' + (i + 1) + ')' : g.name.slice(0, 60);
      const c = await sb.rpc('card_set_name', { p_event: e.id, p_id: String(list[i].id), p_name: name });
      if (c.error) throw new Error(c.error.message);
      list[i].name = name;
    }
    return list;
  }

  async function sendPass(gk) {
    const e = evo(), g = sh.doc.guests.find(x => x.k === gk); if (!e || !g || passBusy) return;
    let n = g.phone.replace(/\D/g, ''); if (n.startsWith('00')) n = n.slice(2); if (n.startsWith('0')) n = '234' + n.slice(1);
    if (n.length < 10) return say('Check the phone number.');
    const w = window.open('', '_blank');
    if (!w) return say('Your browser blocked the WhatsApp window. Allow pop-ups and try again.');
    passBusy = true;
    try {
      const list = await ensurePasses(e, g);
      const row = sh.doc.tables.find(t => t.k === g.t);
      const links = list.map((p, i) => (list.length > 1 ? 'Seat ' + (i + 1) + ': ' : '') + TICKET() + '?c=' + p.ticket_code).join('\n');
      const text = 'Hello ' + g.name.split(' ')[0] + ', here ' + (list.length > 1 ? 'are your gate passes (one per seat)' : 'is your gate pass') +
        ' for ' + e.title + (row ? ' (' + row.name + ')' : '') + '. Show the QR code at the entrance:\n' + links;
      w.opener = null; w.location = 'https://wa.me/' + n + '?text=' + encodeURIComponent(text);
      if (typeof window.load === 'function') await window.load(true);
      renderList();
    } catch (x) { w.close(); say('Could not make the pass: ' + (x.message || x)); }
    finally { passBusy = false; }
  }

  async function loadZip() {
    if (window.JSZip) return;
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
      s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Could not load the ZIP tool.')); };
      document.head.appendChild(s);
    });
  }

  async function downloadPasses(guests, fileName) {
    const e = evo(); if (!e || passBusy) return;
    passBusy = true;
    const skipped = [];
    try {
      await loadZip();
      const zip = new JSZip(); let n = 0;
      for (const g of guests) {
        try {
          const list = await ensurePasses(e, g);
          for (let i = 0; i < list.length; i++) {
            msg('Drawing pass ' + (n + 1) + '...');
            const c = await makePass(list[i]);
            zip.file(g.name.replace(/[^a-z0-9]+/gi, '-') + '-' + g.k.slice(-4) + '-seat-' + (i + 1) + '.png', await toPng(c));
            c.width = c.height = 0; n++;
          }
        } catch (x) { skipped.push(g.name + ' (' + (x.message || x) + ')'); }
      }
      if (n) saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE' }), fileName + '-' + e.slug + '.zip');
      msg((n ? 'Downloaded ' + n + ' passes.' : 'No passes made.') + (skipped.length ? ' Skipped: ' + skipped.join(', ') : ''));
      if (typeof window.load === 'function') await window.load(true);
      renderList();
    } catch (x) { msg('Download failed: ' + (x.message || x)); }
    finally { passBusy = false; }
  }

  async function makeTables() {
    const e = evo(); if (!e || !sh) return;
    msg('Creating the new tables...');
    for (const row of newTables()) {
      if (RULE.needed() && tables.length >= RULE.needed()) { msg('Not created: ' + RULE.total() + ' guests need only ' + RULE.needed() + ' tables. Raise the total on Overview if more are coming.'); break; }
      if (RULE.per()) row.seats = RULE.per();
      const had = new Set(tables.map(t => String(t.id)));
      const r1 = await sb.rpc('seating_save_table', { p_event: e.id, p_id: null, p_name: row.name, p_seats: row.seats, p_side: row.side || '', p_shape: 'round' });
      if (r1.error) { msg(r1.error.message); break; }
      const r2 = await sb.rpc('seating_load', { p_event: e.id });
      if (r2.error) { msg(r2.error.message); break; }
      tables = r2.data.tables || []; tablesOk = true;
      const made = tables.find(t => !had.has(String(t.id)));
      if (made) { const now = sh.doc.tables.find(t => t.k === row.k); if (now) now.tid = String(made.id); }
      msg('');
    }
    remember(); placeAll(); setDirty(); linkTables(); await saveSheet(); renderAll();
    if (!$('#hmMsg').textContent) msg('Tables added. Drag them where you want, then press Save hall map.');
  }

  function csvFile(name, rows) {
    const cell = v => { v = String(v ?? ''); if (/^[=@]|^[+\-](?!\d)/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    saveBlob(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }), name);
  }
  function downloadSizes() {
    const rows = [['Item', 'Name', 'Width (m)', 'Length (m)', 'Height (m)', 'Centre from left wall (m)', 'Centre from top wall (m)', 'Walk from entrance (m)'], ['Hall', evo().title, L.w, L.h, L.ceil, '', '', '']];
    L.items.forEach(i => { const p = i.type === 'table' ? HALL.plan(L, i.id) : null; rows.push([HALL.TYPES[i.type].name, i.label, +i.w.toFixed(2), +i.h.toFixed(2), +i.t.toFixed(2), +i.x.toFixed(2), +i.y.toFixed(2), p && !p.fallback ? +p.len.toFixed(1) : '']); });
    csvFile('hall-measurements-' + evo().slug + '.csv', rows);
  }
  function downloadPicture() {
    const px = Math.min(120, 3600 / Math.max(L.w, L.h)), img = new Image();
    img.onload = async () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); saveBlob(await toPng(c), 'hall-map-' + evo().slug + '.png'); say('Picture downloaded'); };
    img.onerror = () => say('Could not make the picture on this device');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(HALL.svg(L, { px, measure: L.measure, occupancy: counts() }));
  }
  async function listAction(a, arg) {
    if (a === 'refreshlist') { await refreshTables(); await refreshSheet(); return renderList(); }
    if (!sh) return;
    const e = evo();
    const sd = arg === 'groom' || arg === 'bride' ? arg : '';
    if (a === 'wa') return window.open('https://wa.me/?text=' + encodeURIComponent('Please fill in the guest list for ' + e.title + (sd ? ' (' + sideName(sd) + ')' : '') + ' here: ' + sheetUrl(sd)), '_blank', 'noopener');
    if (a === 'copylist') { try { await navigator.clipboard.writeText(sheetUrl(sd)); say('Link copied'); } catch (x) { window.prompt('Copy this link:', sheetUrl(sd)); } return; }
    if (a === 'lock' || a === 'newlink') {
      if (a === 'newlink' && !confirm('Make a new link? The old link will stop working.')) return;
      const { data, error } = await sb.rpc('sheet_admin_set', { p_event: e.id, p_open: a === 'lock' ? !sh.open : sh.open, p_new_link: a === 'newlink' });
      if (error) return say(error.message);
      sh.token = data.token; sh.open = data.open; return renderList();
    }
    if (a === 'listcsv') return csvFile('guest-list-' + e.slug + '.csv', [['Table', 'Name', 'Phone', 'Extra people', 'Note']].concat(sh.doc.guests.filter(g => g.name.trim()).map(g => [(sh.doc.tables.find(t => t.k === g.t) || {}).name || '', g.name, g.phone, g.plus, g.note])));
    if (a === 'mktables') return makeTables();
    if (a === 'addtable') return addTable();
    if (a === 'rename') return renameTable(arg);
    if (a === 'addg') return addGuest(arg);
    if (a === 'pass') return sendPass(arg);
    if (a === 'dl') { const g = sh.doc.guests.find(x => x.k === arg); if (g) return downloadPasses([g], 'gate-pass'); return; }
    if (a === 'dlall') return downloadPasses(sh.doc.guests.filter(x => x.name.trim()), 'celebrant-gate-passes');
    if (a === 'remake') { const g = sh.doc.guests.find(x => x.k === arg); if (g && confirm('Cancel the old pass and send a new one? The old QR will stop working.') && await removePass(g)) { renderList(); } return; }
    if (a === 'rmg') {
      const g = sh.doc.guests.find(x => x.k === arg); if (!g || !confirm('Remove ' + g.name + ' from the list?')) return;
      if (!(await removePass(g))) return;
      sh.doc.guests = sh.doc.guests.filter(x => x !== g); renderList(); return saveSheet();
    }
  }
  sec.addEventListener('change', e => {
    const k = e.target.dataset.move; if (!k || !sh) return;
    const g = sh.doc.guests.find(x => x.k === k); if (!g) return;
    const to = sh.doc.tables.find(t => t.k === e.target.value), why = to && to.k !== g.t ? blocked(to, 1 + g.plus, true) : '';
    if (why) { e.target.value = g.t; e.target.blur(); renderList(); return say(why); }
    const ps = passesOf(g);
    if (ps.length && to && to.tid) sb.rpc('seat_assign', { p_event: evo().id, p_rows: ps.map(p => ({ id: p.id, table_id: to.tid })) })
      .then(r => { if (r.error) say(r.error.message); else ps.forEach(p => { p.table_id = to.tid; }); });
    g.t = e.target.value; e.target.blur(); renderList(); renderCanvas(); renderTables(); renderInsp(); saveSheet();
  });
  sec.addEventListener('change', async e => {
    const k = e.target.dataset && e.target.dataset.tside; if (!k || !sh) return;
    const row = sh.doc.tables.find(t => t.k === k); if (!row) return;
    const side = e.target.value, t = row.tid && tables.find(x => String(x.id) === row.tid);
    if (t) {
      const r = await sb.rpc('seating_save_table', { p_event: evo().id, p_id: t.id, p_name: t.name || '', p_seats: +t.seats, p_side: side, p_shape: t.shape || 'round' });
      if (r.error) { say(r.error.message); return renderList(); }
      t.side = side; syncTables();
    }
    row.side = side; renderAll(); await saveSheet();
  });
  sec.addEventListener('change', e => {
    const k = e.target.dataset.phone; if (!k || !sh) return;
    const g = sh.doc.guests.find(x => x.k === k); if (!g) return;
    g.phone = e.target.value.trim().slice(0, 20); e.target.blur(); renderList(); saveSheet();
  });
  sec.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !sh) return;
    if (e.target.id === 'hmTName') { e.preventDefault(); return addTable(); }
    const wrap = e.target.closest('[data-addrow]');
    if (wrap) { e.preventDefault(); addGuest(wrap.dataset.addrow); }
  });
  document.addEventListener('rulechange', () => { if (!sec.hidden && L && !$('#hmList').contains(document.activeElement)) renderList(); });

  sec.addEventListener('change', async e => {
    const k = e.target.dataset && e.target.dataset.tside; if (!k || !sh) return;
    const row = sh.doc.tables.find(t => t.k === k); if (!row) return;
    const side = e.target.value, t = row.tid && tables.find(x => String(x.id) === row.tid);
    if (t) {
      const r = await sb.rpc('seating_save_table', { p_event: evo().id, p_id: t.id, p_name: t.name || '', p_seats: +t.seats, p_side: side, p_shape: t.shape || 'round' });
      if (r.error) { say(r.error.message); return renderList(); }
      t.side = side; syncTables();
    }
    row.side = side; renderAll(); await saveSheet();
    if (t) say('Side saved. Press "Put each side on its half" to move this table on the map.');
  });

  /* ---------- clicks ---------- */
  sec.addEventListener('click', e => {
    const b = e.target.closest('[data-hm]'); if (!b) return;
    const [a, arg] = b.dataset.hm.split(/:(.*)/);
    if (a === 'sheeton' || a === 'sheetoff') {
      try { localStorage.setItem(sheetKey(), a === 'sheeton' ? 'yes' : 'no'); } catch (x) { /* storage blocked */ }
      sh = null; sheetErr = '';
      if (a === 'sheeton') refreshSheet();
      if (L) { renderList(); renderCanvas(); renderTables(); renderInsp(); }
      return;
    }
    if (a === 'save') return save();
    if (a === 'reload') { if (dirty && !confirm('Throw away your unsaved changes?')) return; return loadHall(); }
    if (a === 'tolist') return $('#hmList').scrollIntoView({ behavior: 'smooth' });
    if (['refreshlist', 'wa', 'copylist', 'lock', 'newlink', 'listcsv', 'mktables', 'rmg', 'addtable', 'rename', 'addg', 'pass', 'remake', 'dl', 'dlall'].includes(a)) return listAction(a, arg);
    if (!L) return;
    const it = cur();
    if (a === 'undo') {
      if (!undo.length) return;
      L = HALL.norm(JSON.parse(undo.pop())); lastKey = ''; syncTables(); if (!cur()) sel = null; setDirty(); return renderAll();
    }
    if (a === 'tilt') { tilted = !tilted; if (tilted) sel = null; return renderAll(); }
    if (a === 'picture') return downloadPicture();
    if (a === 'sizes') return downloadSizes();
    if (a === 'measure') { remember(); L.measure = !L.measure; }
    else if (a === 'add') {
      const T = HALL.TYPES[arg]; if (!T) return;
      remember(); tilted = false;
      /* things that sit on the floor or hang above may overlap others; furniture looks for a free place */
      const p = T.blocks ? findSpot(T.w, T.h, L.w / 2, L.h / 2) : { x: L.w / 2, y: L.h / 2 };
      const n = HALL.norm({ w: L.w, h: L.h, items: [{ id: newId(), type: arg, x: p.x, y: p.y }] }).items[0];
      L.items.push(n); sel = n.id;
    } else if (a === 'place') {
      const t = tables.find(x => String(x.id) === arg); if (!t) return;
      remember();
      const z = HALL.tableSize(t.shape === 'long' ? 'rect' : t.shape === 'head' ? 'head' : 'round', t.seats), p = findSpot(z.w, z.h, L.w / 2, L.h / 2, t.side);
      sel = placeTable(t, p.x, p.y).id;
    } else if (a === 'placeall') { remember(); placeAll(); sel = null; }
    else if (a === 'styleall') { remember(); L.items.forEach(i => { if (i.type === 'table') Object.assign(i, { color: '', chair: '', flower: '', fc: '' }); }); }
    else if (a === 'flipsides') { remember(); L.groomRight = L.groomRight === false; L.items.forEach(i => { if (i.type === 'table' && (i.side === 'groom' || i.side === 'bride')) { i.x = clamp(L.w - i.x, 0, L.w); i.rot = (360 - (i.rot || 0)) % 360; } }); }
    else if (a === 'sidesplit') {
      remember(); sel = null; placeAll();
      if (HALL.arrange(L, capInput())) msg('Tables arranged. Check the map, then press Save hall map. Undo puts it back.');
      else msg('These tables cannot fit in a 100 m hall.');
    }
    else if (!it) return;
    else if (a === 'rot') { remember(); it.rot = (Math.round(it.rot) + 15) % 360; }
    else if (a === 'resetstyle') { remember(); Object.assign(it, { color: '', chair: '', flower: '', fc: '' }); }
    else if (a === 'dup') { remember(); const c = Object.assign({}, it, { id: newId(), x: clamp(it.x + 1, 0, L.w), y: clamp(it.y + 1, 0, L.h) }); L.items.push(c); sel = c.id; }
    else if (a === 'del') { remember(); L.items = L.items.filter(i => i !== it); sel = null; }
    else return;
    setDirty(); renderAll();
  });

  /* ---------- typing in settings and inspector ---------- */
  const HALL_BOXES = { hmW: ['w', 6, 100], hmH: ['h', 6, 100], hmCeil: ['ceil', 2, 20], hmStep: ['step', 0.4, 1] };
  const HALL_PICKS = { hmFloor: 'floor', hmWall: 'wall', hmP1: 'p1', hmP2: 'p2', hmStyle: 'floorStyle', hmChair: 'chair', hmCloth: 'cloth', hmFlower: 'flower', hmFc: 'fc' };
  const ITEM_BOXES = { hiW: ['w', 0.2, 100], hiH: ['h', 0.2, 100], hiT: ['t', 0, 20] };
  const ITEM_PICKS = { hiColor: 'color', hiChair: 'chair', hiFlower: 'flower', hiFc: 'fc' };
  sec.addEventListener('input', e => {
    if (!L) return;
    const t = e.target, id = t.id, it = cur(), key = id + (id.startsWith('hi') ? sel : '');
    if (HALL_BOXES[id]) { const [p, lo, hi] = HALL_BOXES[id]; if (!(+t.value >= lo)) return; remember(key); L[p] = Math.min(hi, +t.value); if (p === 'w' || p === 'h') L.items.forEach(i => { i.x = Math.min(i.x, L.w); i.y = Math.min(i.y, L.h); }); }
    else if (HALL_PICKS[id]) { remember(key); L[HALL_PICKS[id]] = t.value; }
    else if (id === 'hmSnap' || id === 'hmGrid') { remember(); L[id === 'hmSnap' ? 'snap' : 'grid'] = t.checked; }
    else if (!it) return;
    else if (id === 'hiLabel') { remember(key); it.label = t.value.slice(0, 40); }
    else if (ITEM_BOXES[id]) { const [p, lo, hi] = ITEM_BOXES[id]; if (t.value === '' || !(+t.value >= lo)) return; remember(key); it[p] = Math.min(hi, +t.value); }
    else if (id === 'hiRot') { remember(key); it.rot = (+t.value || 0) % 360; }
    else if (ITEM_PICKS[id]) { remember(key); it[ITEM_PICKS[id]] = t.value; }
    else if (id === 'hiRound') { remember(); it.shape = t.checked ? 'round' : ''; }
    else if (id === 'hiShape') { remember(); it.shape = t.value; const z = HALL.tableSize(it.shape, it.seats || 8); it.w = z.w; it.h = z.h; $('#hiW').value = +z.w.toFixed(2); $('#hiH').value = +z.h.toFixed(2); }
    else return;
    setDirty(); renderCanvas();
  });

  /* ---------- drag on the map ---------- */
  const stage = $('#hmStage');
  const wpt = e => { const s = stage.querySelector('svg'), p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(s.getScreenCTM().inverse()); };
  stage.addEventListener('pointerdown', e => {
    if (!L || tilted) return;
    lastKey = '';
    const g = e.target.closest('[data-id]'), id = g ? g.dataset.id : null;
    if (id !== sel) { sel = id; renderCanvas(); renderInsp(); }
    if (!id) return;
    const it = cur(), p = wpt(e);
    drag = { id, ox: it.x - p.x, oy: it.y - p.y, moved: false, sx: e.clientX, sy: e.clientY };
    stage.setPointerCapture(e.pointerId); e.preventDefault();
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    const it = L.items.find(i => i.id === drag.id); if (!it) return;
    if (!drag.moved) remember();
    const p = wpt(e); let x = p.x + drag.ox, y = p.y + drag.oy;
    if (L.snap) { x = Math.round(x * 4) / 4; y = Math.round(y * 4) / 4; }
    it.x = clamp(x, 0, L.w); it.y = clamp(y, 0, L.h); drag.moved = true;
    HALL.keepSide(L, it);
    const g = stage.querySelector('[data-id="' + (window.CSS && CSS.escape ? CSS.escape(drag.id) : drag.id) + '"]');
    if (g) g.setAttribute('transform', HALL.tf(it));
  });
  const endDrag = () => { const moved = drag && drag.moved; drag = null; if (moved) { setDirty(); renderCanvas(); renderInsp(); } };
  stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag);

  document.addEventListener('keydown', e => {
    if (sec.hidden || !L || !sel || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const it = cur(); if (!it) return;
    const k = e.key, step = e.shiftKey ? 1 : 0.25;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); remember(); L.items = L.items.filter(i => i !== it); sel = null; }
    else if (k.startsWith('Arrow')) { e.preventDefault(); remember('arrow' + sel); it.x = clamp(it.x + (k === 'ArrowRight' ? step : k === 'ArrowLeft' ? -step : 0), 0, L.w); it.y = clamp(it.y + (k === 'ArrowDown' ? step : k === 'ArrowUp' ? -step : 0), 0, L.h); HALL.keepSide(L, it); }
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
  setInterval(() => {   /* pick up what the celebrant types, and RSVP changes */
    if (sec.hidden || document.hidden || !L || !seatingOn()) return;
    if (!drag && !dirty) refreshTables();
    if (!drag && occSig !== JSON.stringify(counts())) afterSheet();
    refreshSheet();
  }, 8000);
  const evSel = $('#evSel'); if (evSel) evSel.addEventListener('change', () => { sel = null; sig = ''; sh = null; });
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
})();