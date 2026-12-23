/* food-module.js
   Adds a "Food" tab to the admin dashboard:
   1. MENU: categories (Rice, Soup, Protein, Drinks...) with a "pick up to" limit, and food items with pictures.
   2. VENDORS & TABLES: create Vendor A, B, C... and choose what each serves: a whole side (groom / bride),
      chosen tables, or every other table. Nothing is shared between vendors, so each table has ONE vendor.
   3. ORDERS: see orders per vendor, grouped by table, with kitchen totals, status buttons, print and CSV.
   4. SHARE: open / close ordering, QR poster for the hall, QR cards for every table, welcome text,
      and extra plates allowed per table. A table can never order more plates than it has seats (plus extra).
   Everything you change here is saved automatically and appears on the guest page.

   Needs food.sql (run once in Supabase) and food.html uploaded as the guest page (see FOOD_PAGE below).
   Add this line just before </body>, AFTER the other scripts:
       <script src="food-module.js?v=1"></script>
*/
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;

  /* ===== SETTING: the address where you uploaded food.html (as index.html in its own folder / repo) ===== */
  const FOOD_PAGE = 'https://hannas04.github.io/food-order/';
  const BUCKET = 'food-photos';
  const TZ = 'Africa/Lagos';
  const COLORS = ['#d6407a', '#2f7d8c', '#c9a04e', '#6d4aa8', '#2f7d46', '#d98a1c', '#3a7bd5', '#b3213f'];
  const JSZIP_URLS = ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'];

  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  const eid = () => (evo() ? String(evo().id) : '');
  const offline = () => typeof OFFLINE !== 'undefined' && OFFLINE;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const hhmm = t => { try { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ }); } catch (e) { return ''; } };
  const photoUrl = p => p ? String(SUPABASE_URL).replace(/\/$/, '') + '/storage/v1/object/public/' + BUCKET + '/' + String(p).split('/').map(encodeURIComponent).join('/') : '';
  const baseLink = () => FOOD_PAGE + '?e=' + encodeURIComponent(evo().slug);
  const tableLink = t => baseLink() + '&t=' + t.no;
  const tlabel = t => t.name || 'Table ' + t.no;

  /* ---------- state ---------- */
  const blank = () => ({ vendors: [], categories: [], items: [], welcome: '', extra: 0, showVendor: true, sides: {}, assign: {}, waiterVendor: {} });
  let cfg = blank(), open = false, tables = [], orders = [], loadedFor = null, sub = 'menu';
  let dirty = false, failed = false, saving = false, saveTimer = 0, seqLoad = 0, sqlMissing = false, firstLoad = true;
  let fV = 'all', fS = 'active', fQ = '';

  const a = x => Array.isArray(x) ? x : [];
  function norm(d) {
    d = d && typeof d === 'object' ? d : {};
    return {
      vendors: a(d.vendors).map((v, i) => ({ id: String(v.id), name: String(v.name || ''), color: v.color || COLORS[i % COLORS.length], all: !!v.all, sides: a(v.sides).map(String), tables: a(v.tables).map(String) })),
      categories: a(d.categories).map(c => ({ id: String(c.id), name: String(c.name || ''), max: Math.max(1, +c.max || 1), req: !!c.req })),
      items: a(d.items).map(i => ({ id: String(i.id), cat: String(i.cat || ''), name: String(i.name || ''), desc: String(i.desc || ''), photo: String(i.photo || ''), active: i.active !== false })),
      welcome: String(d.welcome || ''), extra: Math.max(0, Math.min(20, +d.extra || 0)), showVendor: d.showVendor !== false,
      sides: d.sides && typeof d.sides === 'object' && !Array.isArray(d.sides) ? d.sides : {},
      assign: d.assign && typeof d.assign === 'object' && !Array.isArray(d.assign) ? d.assign : {},
      waiterVendor: d.waiterVendor && typeof d.waiterVendor === 'object' && !Array.isArray(d.waiterVendor) ? d.waiterVendor : {}
    };
  }
  const mapTables = list => SIDES.apply(a(list).map(x => ({ id: String(x.id), no: +x.no || 0, name: x.name || '', seats: +x.seats || 0, side: SIDES.of(x) }))).sort((p, q) => p.no - q.no);

  /* which vendor serves which table: a chosen table beats a side, a side beats "every other table" */
  function computeAssign() {
    const m = {};
    tables.forEach(t => {
      let v = cfg.vendors.find(x => x.tables.includes(t.id));
      if (!v && t.side) v = cfg.vendors.find(x => x.sides.includes(t.side));
      if (!v) v = cfg.vendors.find(x => x.all);
      if (v) m[t.id] = v.id;
    });
    return m;
  }
  const vendorById = id => cfg.vendors.find(v => v.id === id) || null;
  const vendorOf = o => { const id = cfg.assign[o.table_id] || o.vendor_id || ''; return vendorById(id) ? id : ''; };
  const vName = id => { const v = vendorById(id); return v ? (v.name || 'Unnamed vendor') : 'No vendor'; };
  const capOf = id => { const t = tables.find(x => x.id === id); return t ? t.seats + cfg.extra : 0; };
  const usedOf = id => orders.filter(o => o.table_id === id && o.status !== 'cancelled').length;
  const countNew = () => orders.filter(o => o.status === 'new').length;

  /* lets the Waiters tab read vendors and link waiters to them */
  window.foodReady = () => loadedFor === eid() && !!eid();
  window.foodVendors = () => cfg.vendors;
  window.foodAssign = () => computeAssign();
  window.foodWaiterVendor = () => cfg.waiterVendor || {};
  window.foodSetWaiterVendor = (wid, vid) => {
    cfg.waiterVendor = cfg.waiterVendor || {};
    if (vid) cfg.waiterVendor[wid] = vid; else delete cfg.waiterVendor[wid];
    touch();
  };

  /* ---------- styles ---------- */
  const st = document.createElement('style');
  st.textContent = `
  #v-food .fd-sub{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
  #v-food .fd-tab{padding:.6em 1.2em;border-radius:999px;border:1px solid var(--hair);font-size:.62rem;letter-spacing:.12em;text-transform:uppercase;background:var(--card)}
  #v-food .fd-tab.on{background:var(--acc);border-color:var(--acc);color:#fff}
  #v-food .fd-hd{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px}
  #v-food .fd-hd h3{margin:0}
  #v-food .fd-act{display:flex;flex-wrap:wrap;gap:6px}
  #v-food .fd-box{margin-bottom:14px}
  #v-food .fd-cat{display:grid;grid-template-columns:1fr 120px auto auto;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--hair)}
  #v-food .fd-cat label,#v-food .fd-chk{display:flex;gap:6px;align-items:center;font-size:.72rem;color:var(--soft);white-space:nowrap}
  #v-food .fd-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px}
  #v-food .fd-item{display:grid;grid-template-columns:96px 1fr;gap:10px;padding:10px;border:1px solid var(--hair);border-radius:12px;background:var(--card)}
  #v-food .fd-item.off{opacity:.55}
  #v-food .fd-ph{position:relative;display:grid;place-items:center;width:96px;height:96px;border:1px dashed var(--acc);border-radius:10px;overflow:hidden;background:var(--hi);color:var(--acc);font-size:.62rem;text-align:center;cursor:pointer}
  #v-food .fd-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  #v-food .fd-ph.busy::after{content:"Uploading…";position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.55);color:#fff}
  #v-food .fd-if{display:grid;gap:6px;min-width:0}
  #v-food .fd-if .in{padding:.55em .7em;font-size:.76rem}
  #v-food .fd-row{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
  #v-food .fd-row select{max-width:150px}
  #v-food .fd-v{border:1px solid var(--hair);border-left-width:8px;border-radius:12px;padding:14px;margin-bottom:12px;background:var(--card)}
  #v-food .fd-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  #v-food .fd-chip{padding:.4em .9em;border-radius:999px;border:1px solid var(--hair);font-size:.7rem;background:var(--card)}
  #v-food .fd-chip.on{background:var(--acc);border-color:var(--acc);color:#fff}
  #v-food .fd-sw{display:flex;gap:4px}
  #v-food .fd-sw button{width:22px;height:22px;border-radius:50%;border:2px solid transparent}
  #v-food .fd-sw button.on{border-color:var(--ink)}
  #v-food .fd-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
  #v-food .fd-vp{display:inline-block;padding:.2em .8em;border-radius:999px;color:#fff;font-size:.62rem;font-weight:600;letter-spacing:.06em}
  #v-food .fd-tot{padding:10px 14px;border-radius:12px;background:var(--hi);margin-bottom:12px;font-size:.78rem}
  #v-food .fd-tot div{margin-top:4px}
  #v-food .fd-tbl{border:1px solid var(--hair);border-radius:12px;margin-bottom:12px;background:var(--card);overflow:hidden}
  #v-food .fd-th{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--hi)}
  #v-food .fd-o{display:grid;grid-template-columns:54px 1fr auto;gap:10px;align-items:start;padding:10px 14px;border-top:1px solid var(--hair)}
  #v-food .fd-o.st-served{opacity:.6}
  #v-food .fd-o.st-cancelled{opacity:.45;text-decoration:line-through}
  #v-food .fd-o small{display:block;color:var(--soft)}
  #v-food .fd-ob{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end}
  #v-food .fd-ready{display:grid;gap:6px;font-size:.8rem}
  #v-food .fd-ready .ok{color:var(--ok)}#v-food .fd-ready .no{color:var(--bad);font-weight:600}
  #v-food .fd-qr{display:flex;flex-wrap:wrap;gap:18px;align-items:center}
  #v-food .fd-qr canvas{width:190px;height:190px;border:1px solid var(--hair);border-radius:12px;background:#fff;image-rendering:pixelated}
  #v-food .fd-g2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  @media(max-width:1000px){#v-food .fd-g2{grid-template-columns:1fr}}
  @media(max-width:620px){#v-food .fd-cat{grid-template-columns:1fr 1fr}#v-food .fd-o{grid-template-columns:1fr}#v-food .fd-ob{justify-content:flex-start}}`;
  document.head.appendChild(st);

  /* ---------- nav + section ---------- */
  const btn = document.createElement('button');
  btn.className = 'nav'; btn.id = 'navFood'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M5 3v8a2 2 0 0 0 2 2M17 21V3c-2 1-3 4-3 8h3"/></svg>Food <b id="fdDot" hidden>0</b>';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-food'; sec.hidden = true;
  sec.innerHTML = `
    <div class="bar"><div><h2>Food ordering</h2><span class="muted" id="fdEvent"></span></div>
      <div class="invoice-actions"><span class="muted" id="fdSt"></span><button class="btn btn-line btn-sm" id="fdOpen" type="button" data-act="toggle">Ordering: CLOSED</button></div></div>
    <p class="muted" id="fdMsg" role="status" aria-live="polite" style="margin-bottom:12px;font-weight:600"></p>
    <div class="fd-sub">
      <button class="fd-tab on" type="button" data-sub="menu">1. Menu</button>
      <button class="fd-tab" type="button" data-sub="vendors">2. Vendors &amp; tables</button>
      <button class="fd-tab" type="button" data-sub="orders">3. Orders <span id="fdTabN"></span></button>
      <button class="fd-tab" type="button" data-sub="share">4. QR &amp; settings</button>
    </div>
    <div id="fdP-menu"></div><div id="fdP-vendors" hidden></div>
    <div id="fdP-orders" hidden>
      <div class="tools"><input class="in" id="fdQ" placeholder="Search guest, table or reference…">
        <select class="in" id="fdS"><option value="active">New + preparing</option><option value="new">New only</option><option value="preparing">Preparing</option><option value="served">Served</option><option value="cancelled">Cancelled</option><option value="all">Everything</option></select>
        <button class="btn btn-line btn-sm" type="button" data-act="refresh">Refresh</button>
        <button class="btn btn-line btn-sm" type="button" data-act="print">Print vendor sheet</button>
        <button class="btn btn-line btn-sm" type="button" data-act="csv">Export CSV</button></div>
      <div class="fd-chips" id="fdVend" style="margin:0 0 12px"></div>
      <div id="fdTotals"></div><div id="fdOrdList"></div>
      <p style="margin-top:14px"><button class="btn btn-line btn-sm" type="button" data-act="clear" style="border-color:var(--bad);color:var(--bad)">Clear all orders of this event</button></p>
    </div>
    <div id="fdP-share" hidden></div>`;
  main.appendChild(sec);

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    $('#fdEvent').textContent = evo() ? 'For ' + evo().title : '';
    if (eid() !== loadedFor) load(); else { renderAll(); syncTables(); }
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));

  const msg = t => { $('#fdMsg').textContent = t || ''; };
  const setSt = t => { $('#fdSt').textContent = t || ''; };

  /* ---------- talking to Supabase ---------- */
  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) {
      const m = /function|does not exist|schema cache|Could not find/i.test(error.message || '') ? 'Run food.sql in Supabase first.' : (error.message || 'Something went wrong.');
      if (/^Run food\.sql/.test(m)) sqlMissing = true;
      throw new Error(m);
    }
    return data;
  }

  function touch() { dirty = true; failed = false; setSt('Saving…'); clearTimeout(saveTimer); saveTimer = setTimeout(save, 900); }
  async function save() {
    clearTimeout(saveTimer);
    if (!evo() || offline()) return;
    if (saving) { saveTimer = setTimeout(save, 700); return; }
    saving = true; dirty = false;
    const id = eid();
    try {
      cfg.assign = computeAssign();
      await rpc('food_admin_save', { p_event: id, p_doc: cfg, p_open: open });
      setSt(dirty ? 'Saving…' : 'Saved \u2713');
    } catch (e) { failed = true; dirty = true; setSt('Not saved: ' + e.message); }
    finally { saving = false; if (dirty && !failed) saveTimer = setTimeout(save, 500); }
  }

  /* keep a copy of the Seating tables in food (the guest page reads that copy) */
  async function syncTables() {
    const id = eid(); if (!id || offline() || loadedFor !== id) return;
    let data;
    try { const r = await sb.rpc('seating_load', { p_event: id }); if (r.error || !r.data) return; data = r.data; } catch (e) { return; }
    if (eid() !== id) return;
    const set = data.settings || {};
    const t = mapTables(data.tables);
    const sides = set.wedding ? { groom: (set.groom_label || 'Groom') + "'s side", bride: (set.bride_label || 'Bride') + "'s side" } : {};
    if (JSON.stringify(t) === JSON.stringify(tables) && JSON.stringify(sides) === JSON.stringify(cfg.sides)) return;
    try {
      await rpc('food_admin_sync_tables', { p_event: id, p_tables: t.map(x => ({ id: x.id, no: x.no, name: x.name, seats: x.seats, side: x.side })) });
      if (eid() !== id) return;
      tables = t; cfg.sides = sides; touch(); renderAll();
    } catch (e) { msg(e.message); }
  }

  async function load() {
    const id = eid();
    if (!id) { cfg = blank(); orders = []; tables = []; loadedFor = null; renderAll(); return; }
    if (offline()) { msg('Food ordering needs an internet connection.'); return; }
    const my = ++seqLoad; msg('Loading…');
    try {
      const [d, o] = await Promise.all([rpc('food_admin_load', { p_event: id }), rpc('food_admin_orders', { p_event: id })]);
      if (my !== seqLoad || eid() !== id) return;
      cfg = norm(d.doc); open = !!d.open; tables = mapTables(d.tables); orders = a(o); loadedFor = id; firstLoad = false;
      sqlMissing = false; msg(''); setSt('');
      renderAll(); paintBadge();
      await syncTables();
      await loadWaiters(); if (!sec.hidden && sub === 'vendors') renderVendors();
    } catch (e) { if (my === seqLoad) msg(e.message); }
  }

  async function poll() {
    const id = eid(); if (!id || offline() || loadedFor !== id || sqlMissing) return;
    try {
      const o = a(await rpc('food_admin_orders', { p_event: id }));
      if (eid() !== id) return;
      const known = new Set(orders.map(x => x.id)), fresh = o.filter(x => !known.has(x.id));
      orders = o;
      if (fresh.length) { chime(); say(fresh.length + ' new food order' + (fresh.length > 1 ? 's' : '')); }
      paintBadge();
      if (!sec.hidden && sub === 'orders') renderOrders();
      if (!sec.hidden && sub === 'vendors' && !wbusy && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { await loadWaiters(); renderVendors(); }
    } catch (e) { /* try again next time */ }
  }
  setTimeout(function tick() {
    if (evo() && eid() !== loadedFor && !offline() && !sqlMissing) load(); else poll();
    setTimeout(tick, 10000);
  }, 3000);
  const evSel = $('#evSel');
  if (evSel) evSel.addEventListener('change', () => {
    clearTimeout(saveTimer); cfg = blank(); orders = []; tables = []; loadedFor = null; open = false; paintBadge();
    if (!sec.hidden) { $('#fdEvent').textContent = evo() ? 'For ' + evo().title : ''; renderAll(); load(); }
  });

  function chime() {
    try {
      const c = chime.c || (chime.c = new (window.AudioContext || window.webkitAudioContext)());
      if (c.state === 'suspended') c.resume();
      const t = c.currentTime;
      [[660, 0], [880, .14]].forEach(([f, d]) => {
        const o = c.createOscillator(), g = c.createGain();
        o.frequency.value = f; o.connect(g); g.connect(c.destination);
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.12, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .4);
        o.start(t + d); o.stop(t + d + .45);
      });
    } catch (e) { /* audio is blocked until the first tap */ }
  }
  function paintBadge() {
    const n = countNew(), b = $('#fdDot');
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
    $('#fdTabN').textContent = n ? '(' + n + ' new)' : '';
  }

  /* ---------- sub tabs ---------- */
  function showSub(k) {
    sub = k;
    $$('.fd-tab').forEach(t => t.classList.toggle('on', t.dataset.sub === k));
    ['menu', 'vendors', 'orders', 'share'].forEach(n => { $('#fdP-' + n).hidden = n !== k; });
    renderAll();
  }
  function renderAll() {
    const b = $('#fdOpen');
    b.textContent = 'Ordering: ' + (open ? 'OPEN' : 'CLOSED');
    b.className = 'btn btn-sm ' + (open ? 'btn-acc' : 'btn-line');
    if (sub === 'menu') renderMenu(); else if (sub === 'vendors') renderVendors(); else if (sub === 'orders') renderOrders(); else renderShare();
  }

  /* ================================================================== 1. MENU */
  function renderMenu() {
    const p = $('#fdP-menu');
    if (!evo()) { p.innerHTML = '<div class="box">Select an event first.</div>'; return; }
    const catRows = cfg.categories.map((c, i) => `<div class="fd-cat" data-id="${E(c.id)}">
      <input class="in" data-k="cat" data-f="name" maxlength="40" placeholder="e.g. Rice" value="${E(c.name)}" aria-label="Category name">
      <label>Pick up to <input class="in" data-k="cat" data-f="max" type="number" min="1" max="10" value="${c.max}" style="width:64px;padding:.5em"></label>
      <label><input type="checkbox" data-k="cat" data-f="req" ${c.req ? 'checked' : ''}> Must choose</label>
      <span class="fd-act"><button class="btn btn-line btn-sm" type="button" data-act="catup" data-id="${E(c.id)}"${i ? '' : ' disabled'} aria-label="Move up">&uarr;</button>
      <button class="btn btn-line btn-sm" type="button" data-act="catdown" data-id="${E(c.id)}"${i < cfg.categories.length - 1 ? '' : ' disabled'} aria-label="Move down">&darr;</button>
      <button class="btn btn-line btn-sm" type="button" data-act="catdel" data-id="${E(c.id)}">Delete</button></span></div>`).join('');
    let h = `<div class="box fd-box"><div class="fd-hd"><h3>Categories: what guests choose from</h3><div class="fd-act">
      <button class="btn btn-line btn-sm" type="button" data-act="quick">Quick start</button><button class="btn btn-acc btn-sm" type="button" data-act="addcat">+ Category</button></div></div>
      <p class="muted">Example: Rice (pick 1), Protein (pick 2), Drinks (pick 1). "Pick up to" is how many items one guest can take from that category.</p>
      ${catRows || '<p class="muted" style="margin-top:10px">No categories yet. Press <b>Quick start</b> to add common ones, or <b>+ Category</b>.</p>'}</div>`;
    cfg.categories.forEach(c => {
      const list = cfg.items.filter(i => i.cat === c.id);
      h += `<div class="box fd-box"><div class="fd-hd"><h3>${E(c.name || 'Unnamed category')} <span class="muted">(${list.length})</span></h3>
        <button class="btn btn-acc btn-sm" type="button" data-act="additem" data-id="${E(c.id)}">+ Add food</button></div>
        <div class="fd-items">${list.map(itemCard).join('') || '<p class="muted">No food here yet.</p>'}</div></div>`;
    });
    p.innerHTML = h;
  }
  function itemCard(i) {
    return `<div class="fd-item${i.active ? '' : ' off'}" data-id="${E(i.id)}">
      <label class="fd-ph" title="Tap to add or change the picture">${i.photo ? `<img loading="lazy" alt="" src="${E(photoUrl(i.photo))}">` : '+ Add<br>picture'}<input type="file" accept="image/png,image/jpeg,image/webp" data-photo="${E(i.id)}" hidden></label>
      <div class="fd-if">
        <input class="in" data-k="item" data-f="name" maxlength="60" placeholder="e.g. Jollof rice" value="${E(i.name)}" aria-label="Food name">
        <input class="in" data-k="item" data-f="desc" maxlength="120" placeholder="Short description (optional)" value="${E(i.desc)}" aria-label="Description">
        <div class="fd-row"><select class="in" data-k="item" data-f="cat" aria-label="Category">${cfg.categories.map(c => `<option value="${E(c.id)}"${c.id === i.cat ? ' selected' : ''}>${E(c.name || 'Unnamed')}</option>`).join('')}</select>
          <label class="fd-chk"><input type="checkbox" data-k="item" data-f="active" ${i.active ? 'checked' : ''}> Available</label></div>
        <div class="fd-row">${i.photo ? `<button class="btn btn-line btn-sm" type="button" data-act="rmphoto" data-id="${E(i.id)}">Remove picture</button>` : ''}
          <button class="btn btn-line btn-sm" type="button" data-act="itemdel" data-id="${E(i.id)}">Delete food</button></div></div></div>`;
  }

  function shrink(file, max) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => b ? res(b) : rej(new Error('Could not process the picture.')), 'image/jpeg', 0.82);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That file is not a picture.')); };
      img.src = url;
    });
  }
  const dropPhoto = p => { if (p) sb.storage.from(BUCKET).remove([p]).then(() => {}, () => {}); };

  async function uploadPhoto(item, file, label) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return say('Please choose a PNG, JPG or WebP picture.');
    if (file.size > 12 * 1024 * 1024) return say('That picture is over 12 MB. Please choose a smaller one.');
    if (label) label.classList.add('busy');
    const id = eid();
    try {
      const blob = await shrink(file, 900), path = id + '/' + item.id + '-' + Date.now() + '.jpg';
      const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
      if (up.error) throw new Error(/bucket|not found/i.test(up.error.message) ? 'Run food.sql in Supabase first (picture storage).' : up.error.message);
      const old = item.photo; item.photo = path;
      touch(); await save(); dropPhoto(old);
    } catch (e) { say('Picture not saved: ' + e.message); }
    renderMenu();
  }

  /* ================================================================== 2. VENDORS & TABLES */
  function renderVendors() {
    const p = $('#fdP-vendors');
    if (!evo()) { p.innerHTML = '<div class="box">Select an event first.</div>'; return; }
    const assign = computeAssign(), hasSides = Object.keys(cfg.sides).length > 0;
    const unassigned = tables.filter(t => !assign[t.id]);
    let h = `<div class="box fd-box"><div class="fd-hd"><h3>Vendors: who serves which tables</h3><div class="fd-act">
      <button class="btn btn-line btn-sm" type="button" data-act="synctables">Refresh tables</button>
      <button class="btn btn-acc btn-sm" type="button" data-act="addvendor">+ Add vendor</button></div></div>
      <p class="muted">Pick what each vendor serves: a whole side, chosen tables, or every other table. A table always has one vendor, so choosing a table for one vendor takes it from another. The guest sees their table's vendor after they scan.</p></div>`;
    if (!tables.length) h += '<div class="box fd-box"><b>No tables yet.</b> <span class="muted">Create your tables in the <b>Seating</b> tab, then press Refresh tables.</span></div>';
    h += cfg.vendors.map(v => `<div class="fd-v" data-id="${E(v.id)}" style="border-left-color:${E(v.color)}">
      <div class="fd-row"><input class="in" data-k="vendor" data-f="name" maxlength="40" placeholder="Vendor A" value="${E(v.name)}" style="max-width:240px" aria-label="Vendor name">
        <span class="fd-sw">${COLORS.map(c => `<button type="button" data-act="vcolor" data-id="${E(v.id)}" data-c="${c}" class="${c === v.color ? 'on' : ''}" style="background:${c}" aria-label="Colour"></button>`).join('')}</span>
        <button class="btn btn-line btn-sm" type="button" data-act="vendordel" data-id="${E(v.id)}">Delete</button></div>
      <div class="fd-chips"><button class="fd-chip${v.all ? ' on' : ''}" type="button" data-act="zone" data-id="${E(v.id)}" data-z="all">Every table not given to another vendor</button>
        ${hasSides ? Object.entries(cfg.sides).map(([k, l]) => `<button class="fd-chip${v.sides.includes(k) ? ' on' : ''}" type="button" data-act="zone" data-id="${E(v.id)}" data-z="side:${E(k)}">${E(l)}</button>`).join('') : ''}</div>
      ${tables.length ? `<div class="muted" style="margin-top:10px">Or choose tables:</div><div class="fd-chips">${tables.map(t => `<button class="fd-chip${v.tables.includes(t.id) ? ' on' : ''}" type="button" data-act="zone" data-id="${E(v.id)}" data-z="table:${E(t.id)}">${E(tlabel(t))}</button>`).join('')}</div>` : ''}</div>`).join('');
    if (!cfg.vendors.length) h += '<div class="box fd-box muted">No vendors yet. Press <b>+ Add vendor</b> to create Vendor A, then Vendor B and so on.</div>';
    if (tables.length) {
      h += `<div class="box fd-box"><h3>Table by table</h3>${unassigned.length && cfg.vendors.length ? `<p style="color:var(--warn);font-weight:600;margin-bottom:10px">${unassigned.length} table${unassigned.length > 1 ? 's have' : ' has'} no vendor yet: ${E(unassigned.map(tlabel).join(', '))}</p>` : ''}
        <div class="tw"><table style="min-width:520px"><thead><tr><th>Table</th><th>Side</th><th>Seats</th><th>Vendor</th><th>Plates ordered</th></tr></thead><tbody>
        ${tables.map(t => { const v = vendorById(assign[t.id]); return `<tr><td><b>${E(tlabel(t))}</b></td><td class="muted">${E(cfg.sides[t.side] || '')}</td><td>${t.seats}</td>
          <td>${v ? `<span class="fd-vp" style="background:${E(v.color)}">${E(v.name || 'Unnamed')}</span>` : '<span class="pill warn">None</span>'}</td><td>${usedOf(t.id)} / ${t.seats + cfg.extra}</td></tr>`; }).join('')}</tbody></table></div></div>`;
    }
    p.innerHTML = h;
    cfg.vendors.forEach(v => { const card = p.querySelector('.fd-v[data-id="' + v.id + '"]'); if (card) card.insertAdjacentHTML('beforeend', waiterBlock(v, assign)); });
  }
  function claim(v, kind, key) {         // exclusive: a table, a side and "every other table" each belong to one vendor
    const on = kind === 'all' ? v.all : kind === 'side' ? v.sides.includes(key) : v.tables.includes(key);
    cfg.vendors.forEach(x => {
      if (kind === 'all') x.all = false;
      else if (kind === 'side') x.sides = x.sides.filter(s => s !== key);
      else x.tables = x.tables.filter(s => s !== key);
    });
    if (!on) { if (kind === 'all') v.all = true; else if (kind === 'side') v.sides.push(key); else v.tables.push(key); }
  }

  /* ===== WAITERS PER VENDOR (inside Vendors & tables) ===== */
  let waiters = [], wbusy = false;
  const wv = () => (cfg.waiterVendor = cfg.waiterVendor || {});
  async function wrpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw new Error(error.message); return data; }
  async function loadWaiters() {
    const id = eid(); if (!id || offline()) return;
    const { data, error } = await sb.rpc('food_waiter_list', { p_event: id });
    if (error || eid() !== id) return;
    waiters = a(data).map(x => ({ id: String(x.id), name: String(x.name || ''), active: x.active !== false, tables: a(x.tables).map(String) }));
  }
  const mineW = v => waiters.filter(w => wv()[w.id] === v.id);
  const wsave = (w, patch) => wrpc('food_waiter_save', Object.assign({ p_event: eid(), p_id: w.id, p_name: w.name, p_tables: w.tables, p_active: w.active }, patch));

  function waiterBlock(v, assign) {
    const vt = tables.filter(t => assign[t.id] === v.id), ws = mineW(v), vtIds = new Set(vt.map(t => t.id));
    if (!vt.length) return '<div class="muted" style="margin-top:12px">Give this vendor some tables first, then set how many waiters it brings.</div>';
    const unserved = vt.filter(t => !ws.some(w => w.tables.includes(t.id)));
    return `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--hair)">
      <div class="fd-row"><b>Waiters</b>
        <label class="fd-chk">How many waiters <input class="in" id="fdWn-${E(v.id)}" type="number" min="0" max="30" value="${ws.length}" style="width:80px;padding:.5em"></label>
        <button class="btn btn-acc btn-sm" type="button" data-wact="count" data-v="${E(v.id)}">Set</button>
        <button class="btn btn-line btn-sm" type="button" data-wact="split" data-v="${E(v.id)}"${ws.length ? '' : ' disabled'}>Split ${vt.length} tables evenly</button></div>
      ${ws.length && unserved.length ? `<p style="color:var(--warn);font-weight:600;margin-top:8px">${unserved.length} table${unserved.length > 1 ? 's have' : ' has'} no waiter yet: ${E(unserved.map(tlabel).join(', '))}</p>` : ''}
      ${ws.map(w => {
        const ids = vt.map(t => t.id).concat(w.tables.filter(id => !vtIds.has(id)));
        return `<div style="margin-top:10px"><div class="fd-row"><input class="in" data-wname="${E(w.id)}" maxlength="40" value="${E(w.name)}" aria-label="Waiter name" style="max-width:240px">
          <span class="muted">${w.tables.length} table${w.tables.length === 1 ? '' : 's'}</span></div>
          <div class="fd-chips">${ids.map(id => { const t = tables.find(x => x.id === id); if (!t) return ''; const on = w.tables.includes(id), foreign = !vtIds.has(id);
            return `<button type="button" class="fd-chip${on ? ' on' : ''}" data-wact="tab" data-w="${E(w.id)}" data-t="${E(id)}"${foreign ? ' style="border-color:var(--bad);color:var(--bad)" title="Not this vendor\'s table. Click to remove."' : ''}>${E(tlabel(t))}</button>`; }).join('')}</div></div>`;
      }).join('')}</div>`;
  }

  async function splitFor(v) {
    const assign = computeAssign(), vt = tables.filter(t => assign[t.id] === v.id), ws = mineW(v).filter(w => w.active);
    if (!ws.length || !vt.length) return;
    const per = Math.ceil(vt.length / ws.length);
    for (let i = 0; i < ws.length; i++) await wsave(ws[i], { p_tables: vt.slice(i * per, (i + 1) * per).map(t => t.id) });
  }

  sec.addEventListener('click', async e => {
    const b = e.target.closest('[data-wact]'); if (!b || wbusy) return;
    const act = b.dataset.wact, v = vendorById(b.dataset.v);
    wbusy = true;
    try {
      if (act === 'count' && v) {
        const n = Math.max(0, Math.min(30, Math.floor(+($('#fdWn-' + v.id) || {}).value) || 0)), cur = mineW(v);
        if (n > cur.length) {
          const before = new Set(waiters.map(w => w.id));
          for (let k = cur.length + 1; k <= n; k++) await wrpc('food_waiter_save', { p_event: eid(), p_id: null, p_name: (v.name || 'Vendor') + ' waiter ' + k, p_tables: [], p_active: true });
          await loadWaiters();
          waiters.filter(w => !before.has(w.id)).forEach(w => { wv()[w.id] = v.id; });
          touch();
        } else if (n < cur.length) {
          const drop = cur.slice(n);
          if (!confirm('Remove ' + drop.length + ' waiter' + (drop.length > 1 ? 's' : '') + ' from ' + (v.name || 'this vendor') + '? Their links stop working.')) return;
          for (const w of drop) { await wrpc('food_waiter_delete', { p_event: eid(), p_id: w.id }); delete wv()[w.id]; }
          touch();
        }
        await loadWaiters(); await splitFor(v); say('Waiters updated for ' + (v.name || 'vendor'));
      } else if (act === 'split' && v) {
        await splitFor(v); say('Tables shared evenly between the waiters of ' + (v.name || 'vendor'));
      } else if (act === 'tab') {
        const w = waiters.find(x => x.id === b.dataset.w); if (!w) return;
        const t = b.dataset.t, next = w.tables.includes(t) ? w.tables.filter(x => x !== t) : w.tables.concat(t);
        await wsave(w, { p_tables: next });
      }
      await loadWaiters();
    } catch (err) { say(err.message); }
    finally { wbusy = false; renderVendors(); }
  });
  sec.addEventListener('change', async e => {
    const id = e.target.dataset && e.target.dataset.wname; if (!id) return;
    const w = waiters.find(x => x.id === id), nm = e.target.value.trim();
    if (!w) return;
    if (!nm) { e.target.value = w.name; return; }
    try { await wsave(w, { p_name: nm }); await loadWaiters(); say('Name saved'); } catch (err) { say(err.message); }
  });

  /* ================================================================== 3. ORDERS */
  function visible() {
    const q = fQ.trim().toLowerCase();
    return orders.filter(o => {
      const v = vendorOf(o);
      if (fV === '_none') { if (v) return false; } else if (fV !== 'all' && v !== fV) return false;
      if (fS === 'active' ? !(o.status === 'new' || o.status === 'preparing') : fS !== 'all' && o.status !== fS) return false;
      if (q && !(o.guest_name + ' ' + (o.table_name || '') + ' ' + o.ref + ' ' + a(o.items).map(i => i.name).join(' ')).toLowerCase().includes(q)) return false;
      return true;
    });
  }
  const sideOfTable = id => { const t = tables.find(x => x.id === id); return t ? (cfg.sides[t.side] || '') : ''; };
  function renderOrders() {
    if (!evo()) { $('#fdOrdList').innerHTML = '<div class="box">Select an event first.</div>'; return; }
    const noV = orders.filter(o => !vendorOf(o) && o.status === 'new').length;
    const chip = (k, l, n, color) => `<button class="fd-chip${fV === k ? ' on' : ''}" type="button" data-act="vfilter" data-v="${E(k)}">${color ? `<span class="fd-dot" style="background:${E(color)}"></span>` : ''}${E(l)}${n ? ' <b>(' + n + ' new)</b>' : ''}</button>`;
    $('#fdVend').innerHTML = chip('all', 'All vendors', countNew()) +
      cfg.vendors.map(v => chip(v.id, v.name || 'Unnamed', orders.filter(o => vendorOf(o) === v.id && o.status === 'new').length, v.color)).join('') +
      (orders.some(o => !vendorOf(o)) ? chip('_none', 'No vendor', noV) : '');
    const list = visible(), live = list.filter(o => o.status !== 'cancelled');
    const byCat = new Map();
    live.forEach(o => a(o.items).forEach(i => {
      const c = byCat.get(i.catName || 'Other') || new Map(); c.set(i.name, (c.get(i.name) || 0) + 1); byCat.set(i.catName || 'Other', c);
    }));
    $('#fdTotals').innerHTML = live.length ? `<div class="fd-tot"><b>${live.length} plate${live.length > 1 ? 's' : ''} for the kitchen</b>${[...byCat].map(([c, m]) => `<div><b>${E(c)}:</b> ${[...m].sort((x, y) => y[1] - x[1]).map(([n, k]) => E(n) + ' \u00d7' + k).join(' \u00b7 ')}</div>`).join('')}</div>` : '';
    const groups = new Map();
    list.forEach(o => { const g = groups.get(o.table_id) || []; g.push(o); groups.set(o.table_id, g); });
    const rows = [...groups.entries()].sort((x, y) => x[1][0].table_no - y[1][0].table_no);
    const STL = { new: 'New', preparing: 'Preparing', served: 'Served', cancelled: 'Cancelled' };
    $('#fdOrdList').innerHTML = rows.length ? rows.map(([tid, os]) => {
      os.sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
      const v = vendorById(cfg.assign[tid]), s = sideOfTable(tid), cap = capOf(tid);
      return `<div class="fd-tbl"><div class="fd-th"><span><b>${E(os[0].table_name || 'Table ' + os[0].table_no)}</b>${s ? ' <span class="muted">· ' + E(s) + '</span>' : ''}
        ${v ? ` <span class="fd-vp" style="background:${E(v.color)}">${E(v.name || 'Unnamed')}</span>` : ' <span class="pill warn">No vendor</span>'}
        <span class="muted"> · ${usedOf(tid)}${cap ? ' / ' + cap : ''} plates</span></span>
        <span class="fd-act">${os.some(o => o.status === 'new') ? `<button class="btn btn-line btn-sm" type="button" data-act="bulk" data-t="${E(tid)}" data-s="preparing">All new \u2192 preparing</button>` : ''}
        ${os.some(o => o.status === 'new' || o.status === 'preparing') ? `<button class="btn btn-acc btn-sm" type="button" data-act="bulk" data-t="${E(tid)}" data-s="served">Table served</button>` : ''}</span></div>
        ${os.map(o => `<div class="fd-o st-${E(o.status)}"><b>${E(o.ref)}</b>
          <div><b>${E(o.guest_name)}</b><small>${a(o.items).map(i => E(i.name)).join(' \u00b7 ')}</small>${o.note ? `<small><i>Note: ${E(o.note)}</i></small>` : ''}<small>${E(hhmm(o.created_at))} \u00b7 ${E(STL[o.status] || o.status)}</small></div>
          <div class="fd-ob">${o.status === 'new' ? `<button class="btn btn-line btn-sm" type="button" data-act="st" data-id="${E(o.id)}" data-s="preparing">Preparing</button>` : ''}
            ${o.status === 'new' || o.status === 'preparing' ? `<button class="btn btn-acc btn-sm" type="button" data-act="st" data-id="${E(o.id)}" data-s="served">Served</button><button class="btn btn-line btn-sm" type="button" data-act="st" data-id="${E(o.id)}" data-s="cancelled">Cancel</button>` : `<button class="btn btn-line btn-sm" type="button" data-act="st" data-id="${E(o.id)}" data-s="new">Undo</button>`}</div></div>`).join('')}</div>`;
    }).join('') : `<div class="box muted" style="text-align:center">${orders.length ? 'No orders match this view.' : 'No orders yet. They appear here by themselves while guests order.'}</div>`;
  }
  async function setStatus(ids, s) {
    if (!ids.length) return;
    try {
      await rpc('food_admin_set_status', { p_event: eid(), p_ids: ids, p_status: s });
      orders.forEach(o => { if (ids.includes(o.id)) o.status = s; });
      renderOrders(); paintBadge();
    } catch (e) { say(e.message); }
  }
  const csvCell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  function saveBlob(blob, name) {
    const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = name; l.rel = 'noopener'; l.style.display = 'none';
    document.body.appendChild(l); l.click(); setTimeout(() => { l.remove(); URL.revokeObjectURL(l.href); }, 60000);
  }
  function exportCsv() {
    const rows = [['Ref', 'Table', 'Side', 'Vendor', 'Guest', 'Food', 'Note', 'Status', 'Time']].concat(visible().map(o =>
      [o.ref, o.table_name, sideOfTable(o.table_id), vName(vendorOf(o)), o.guest_name, a(o.items).map(i => i.name).join('; '), o.note || '', o.status, new Date(o.created_at).toLocaleString('en-GB', { timeZone: TZ })]));
    saveBlob(new Blob(['\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }), 'food-orders-' + evo().slug + '.csv');
  }
  function printSheet() {
    const list = visible().filter(o => o.status !== 'cancelled');
    if (!list.length) return say('Nothing to print in this view.');
    const w = window.open('', '_blank');
    if (!w) return say('Your browser blocked the print window. Allow pop-ups and try again.');
    const label = fV === 'all' ? 'All vendors' : fV === '_none' ? 'No vendor' : vName(fV);
    const totals = new Map();
    list.forEach(o => a(o.items).forEach(i => totals.set(i.name, (totals.get(i.name) || 0) + 1)));
    const groups = new Map(); list.forEach(o => { const g = groups.get(o.table_id) || []; g.push(o); groups.set(o.table_id, g); });
    const body = [...groups.values()].sort((x, y) => x[0].table_no - y[0].table_no).map(os =>
      `<h3>${E(os[0].table_name)} <small>${E(sideOfTable(os[0].table_id))} \u00b7 ${os.length} plate${os.length > 1 ? 's' : ''}</small></h3><table>${os.map(o =>
        `<tr><td class="b"><span class="bx"></span></td><td><b>${E(o.guest_name)}</b> <small>${E(o.ref)}</small><br>${a(o.items).map(i => E(i.name)).join(', ')}${o.note ? '<br><i>Note: ' + E(o.note) + '</i>' : ''}</td></tr>`).join('')}</table>`).join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${E(label)} - food orders</title><style>
      body{font:13px/1.45 Arial,sans-serif;margin:18px;color:#222}h1{margin:0 0 4px;font:700 20px Georgia,serif}h3{margin:18px 0 6px;padding:5px 8px;background:#ffe4ee;break-after:avoid}h3 small{font-weight:400;color:#555}
      table{width:100%;border-collapse:collapse}td{padding:6px 8px;border-bottom:1px solid #ddd;vertical-align:top}tr{break-inside:avoid}.b{width:26px}.bx{display:inline-block;width:16px;height:16px;border:1.5px solid #333;border-radius:3px}
      .t{padding:10px;border:1px solid #333;margin:10px 0}@media print{button{display:none}}</style></head><body>
      <button onclick="window.print()" style="padding:8px 16px;margin-bottom:10px">Print</button>
      <h1>${E(evo().title)}: ${E(label)}</h1><div>${list.length} plates \u00b7 printed ${E(new Date().toLocaleString('en-GB', { timeZone: TZ }))}</div>
      <div class="t"><b>Kitchen totals:</b> ${[...totals].sort((x, y) => y[1] - x[1]).map(([n, k]) => E(n) + ' \u00d7' + k).join(' \u00b7 ')}</div>${body}</body></html>`);
    w.document.close();
  }

  /* ================================================================== 4. QR & SETTINGS */
  function qrCanvas(text, px) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), cell = Math.max(2, Math.ceil(px / (n + 8))), c = document.createElement('canvas');
    c.width = c.height = (n + 8) * cell;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * cell, (i + 4) * cell, cell, cell);
    return c;
  }
  const toPng = c => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('The browser could not make the picture.')), 'image/png'));
  async function fonts() { try { await Promise.all([document.fonts.load('700 100px "Playfair Display"'), document.fonts.load('600 40px Montserrat')]); } catch (e) { /* fallback fonts */ } }
  function cardCanvas(title, sub, link, foot) {
    const W = 1000, H = 1380, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#ffc2d9'); g.addColorStop(0.5, '#ee6fa0'); g.addColorStop(1, '#c2275f');
    x.fillStyle = g; x.fillRect(0, 0, W, 22); x.fillRect(0, H - 22, W, 22); x.textAlign = 'center';
    x.fillStyle = '#2a1620'; x.font = '700 96px "Playfair Display",Georgia,serif'; x.fillText(title, W / 2, 190);
    x.fillStyle = '#8f1f4c'; x.font = '500 44px Montserrat,Arial,sans-serif'; x.fillText(sub, W / 2, 262);
    x.imageSmoothingEnabled = false; x.drawImage(qrCanvas(link, 800), 100, 320, 800, 800);
    x.fillStyle = '#2a1620'; x.font = '600 42px Montserrat,Arial,sans-serif'; x.fillText('Scan to order your food', W / 2, 1195);
    x.fillStyle = '#6b4a58'; x.font = '500 30px Montserrat,Arial,sans-serif'; x.fillText(foot, W / 2, 1255);
    return c;
  }
  async function loadZip() {
    if (window.JSZip) return;
    for (const u of JSZIP_URLS) {
      try { await new Promise((res, rej) => { const s = document.createElement('script'); const t = setTimeout(() => { s.remove(); rej(); }, 15000); s.src = u; s.onload = () => { clearTimeout(t); res(); }; s.onerror = () => { clearTimeout(t); s.remove(); rej(); }; document.head.appendChild(s); }); if (window.JSZip) return; } catch (e) { /* next */ }
    }
    throw new Error('Could not load the ZIP tool. Check your internet or ad-blocker.');
  }

  function readiness() {
    const items = cfg.items.filter(i => i.active), assign = computeAssign(), un = tables.filter(t => !assign[t.id]);
    const checks = [
      [tables.length > 0, tables.length ? tables.length + ' tables found' : 'No tables. Create them in the Table names tab.'],
      [items.length > 0, items.length ? items.length + ' food items on the menu' : 'No food items yet (Menu tab).'],
      [cfg.vendors.length > 0, cfg.vendors.length ? cfg.vendors.length + ' vendor' + (cfg.vendors.length > 1 ? 's' : '') : 'No vendors yet (Vendors tab). Orders still work, but no vendor is shown.'],
      [!cfg.vendors.length || !un.length, !un.length ? 'Every table has a vendor' : un.length + ' table(s) with no vendor: ' + un.map(tlabel).join(', ')],
      [open, open ? 'Ordering is OPEN: guests can order now' : 'Ordering is CLOSED. Press the button at the top right when you want guests to order.']
    ];
    return checks.map(([ok, t]) => `<div class="${ok ? 'ok' : 'no'}">${ok ? '\u2713' : '\u26A0'} ${E(t)}</div>`).join('');
  }
  function renderShare() {
    const p = $('#fdP-share');
    if (!evo()) { p.innerHTML = '<div class="box">Select an event first.</div>'; return; }
    const link = baseLink();
    p.innerHTML = `<div class="box fd-box"><h3>Ready to go?</h3><div class="fd-ready">${readiness()}</div>
      ${/hannas04\.github\.io\/food-order/.test(FOOD_PAGE) ? '<p class="muted" style="margin-top:10px">Guest page address: ' + E(FOOD_PAGE) + ' (change FOOD_PAGE at the top of food-module.js if you host it somewhere else).</p>' : ''}</div>
      <div class="fd-g2"><div class="box fd-box"><h3>Hall QR (guests type their table number)</h3><div class="fd-qr"><canvas id="fdQrC" width="190" height="190"></canvas><div style="flex:1;min-width:210px">
        <p class="muted hq-link" style="word-break:break-all">${E(link)}</p>
        <div class="fd-act" style="margin-top:10px"><button class="btn btn-acc btn-sm" type="button" data-act="poster">Download poster</button>
        <button class="btn btn-line btn-sm" type="button" data-act="copy" data-l="${E(link)}">Copy link</button>
        <a class="btn btn-line btn-sm" target="_blank" rel="noopener" href="${E(link)}">Open guest page</a></div></div></div></div>
      <div class="box fd-box"><h3>Settings</h3><div style="display:grid;gap:12px">
        <label class="muted">Welcome message on the guest page<textarea class="in" data-k="set" data-f="welcome" maxlength="200" rows="2" placeholder="Choose your meal. Enjoy the celebration!" style="margin-top:6px">${E(cfg.welcome)}</textarea></label>
        <label class="muted">Extra plates allowed per table (on top of its seats)<input class="in" data-k="set" data-f="extra" type="number" min="0" max="20" value="${cfg.extra}" style="margin-top:6px"></label>
        <label class="fd-chk"><input type="checkbox" data-k="set" data-f="showVendor" ${cfg.showVendor ? 'checked' : ''}>         <label class="fd-chk"><input type="checkbox" data-k="set" data-f="showVendor" ${cfg.showVendor ? 'checked' : ''}> Show guests which vendor serves their table</label>
        <label class="fd-chk" style="white-space:normal"><input type="checkbox" id="fdMulti" disabled> Allow one phone to order for more than one seat</label></div></div></div>
      <div class="box fd-box"><div class="fd-hd"><h3>QR cards for each table (optional)</h3><button class="btn btn-acc btn-sm" type="button" data-act="zipcards"${tables.length ? '' : ' disabled'}>Download all table cards (ZIP)</button></div>
        <p class="muted">A card per table: the QR opens the menu with that table already filled in. Guests can still change the number.</p>
        <div class="tw" style="margin-top:10px"><table style="min-width:420px"><tbody>${tables.map(t => `<tr><td><b>${E(tlabel(t))}</b></td><td class="muted">${t.seats} seats</td><td style="text-align:right"><button class="btn btn-line btn-sm" type="button" data-act="copy" data-l="${E(tableLink(t))}">Copy link</button> <button class="btn btn-line btn-sm" type="button" data-act="tablecard" data-t="${E(t.id)}">Download card</button></td></tr>`).join('') || '<tr><td class="empty">No tables yet.</td></tr>'}</tbody></table></div>
        <p class="muted" id="fdZipMsg" style="margin-top:10px;font-weight:600"></p></div>`;
            loadMulti();
    if (typeof qrcode === 'function') {
      const cv = $('#fdQrC'), q = qrCanvas(link, 190); cv.width = q.width; cv.height = q.height; cv.getContext('2d').drawImage(q, 0, 0);
    }
  }
    async function loadMulti() {
    const id = eid(); if (!id) return;
    const { data, error } = await sb.from('event_invoices').select('data').eq('event_id', id).eq('kind', 'food-phone');
    const box = $('#fdMulti'); if (!box || eid() !== id) return;
    if (error) return say('Could not load the phone setting: ' + error.message);
    box.checked = !(data && data[0] && data[0].data && data[0].data.multi === false);
    box.disabled = false;
  }
  sec.addEventListener('change', async e => {
    if (e.target.id !== 'fdMulti') return;
    const box = e.target, on = box.checked;
    const { error } = await sb.from('event_invoices').upsert({ event_id: eid(), kind: 'food-phone', data: { multi: on }, updated_at: new Date().toISOString() }, { onConflict: 'event_id,kind' });
    if (error) { box.checked = !on; return say('Not saved: ' + error.message); }
    say(on ? 'One phone can now order for several seats' : 'Each phone can now order for one seat only');
  });


  /* ================================================================== events */
  const find = (k, id) => k === 'item' ? cfg.items.find(x => x.id === id) : k === 'cat' ? cfg.categories.find(x => x.id === id) : k === 'vendor' ? cfg.vendors.find(x => x.id === id) : cfg;
  sec.addEventListener('input', e => {
    const t = e.target, k = t.dataset.k, f = t.dataset.f;
    if (!k || !f || t.type === 'checkbox' || t.tagName === 'SELECT') return;
    const holder = $('[data-id]', t.closest('[data-id]') || document) && t.closest('[data-id]');
    const o = k === 'set' ? cfg : find(k, holder && holder.dataset.id);
    if (!o) return;
    if (t.type === 'number') { const n = +t.value; if (t.value === '' || !(n >= 0)) return; o[f] = f === 'extra' ? Math.min(20, Math.round(n)) : Math.max(1, Math.min(10, Math.round(n) || 1)); }
    else o[f] = t.value;
    touch();
  });
  sec.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.photo) {
      const item = cfg.items.find(x => x.id === t.dataset.photo), file = t.files && t.files[0];
      if (item && file) uploadPhoto(item, file, t.closest('.fd-ph'));
      return;
    }
    const k = t.dataset.k, f = t.dataset.f;
    if (!k || !f || !(t.type === 'checkbox' || t.tagName === 'SELECT')) return;
    const holder = t.closest('[data-id]'), o = k === 'set' ? cfg : find(k, holder && holder.dataset.id);
    if (!o) return;
    o[f] = t.type === 'checkbox' ? t.checked : t.value;
    touch();
    if (k === 'item') renderMenu();
  });
  $('#fdQ').addEventListener('input', e => { fQ = e.target.value; renderOrders(); });
  $('#fdS').addEventListener('change', e => { fS = e.target.value; renderOrders(); });

  sec.addEventListener('click', async e => {
    const tab = e.target.closest('[data-sub]');
    if (tab) return showSub(tab.dataset.sub);
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    const mv = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };

    if (act === 'toggle') {
      if (!evo()) return;
      if (!open && !cfg.items.some(i => i.active)) return say('Add some food to the menu first.');
      open = !open; touch(); renderAll(); say('Food ordering is now ' + (open ? 'OPEN' : 'CLOSED')); return;
    }
    if (act === 'quick') { [['Rice', 1], ['Soup / Swallow', 1], ['Protein', 2], ['Drinks', 1]].forEach(([n, m]) => { if (!cfg.categories.some(c => c.name.toLowerCase() === n.toLowerCase())) cfg.categories.push({ id: uid(), name: n, max: m, req: false }); }); touch(); return renderMenu(); }
    if (act === 'addcat') { cfg.categories.push({ id: uid(), name: '', max: 1, req: false }); touch(); renderMenu(); const ins = $$('[data-k="cat"][data-f="name"]'); if (ins.length) ins[ins.length - 1].focus(); return; }
    if (act === 'catup' || act === 'catdown') { mv(cfg.categories, cfg.categories.findIndex(c => c.id === id), act === 'catup' ? -1 : 1); touch(); return renderMenu(); }
    if (act === 'catdel') {
      const c = cfg.categories.find(x => x.id === id), n = cfg.items.filter(i => i.cat === id).length;
      if (!c || !confirm('Delete "' + (c.name || 'this category') + '"' + (n ? ' and its ' + n + ' food item' + (n > 1 ? 's' : '') : '') + '?')) return;
      cfg.items.filter(i => i.cat === id).forEach(i => dropPhoto(i.photo));
      cfg.items = cfg.items.filter(i => i.cat !== id); cfg.categories = cfg.categories.filter(x => x.id !== id); touch(); return renderMenu();
    }
    if (act === 'additem') { cfg.items.push({ id: uid(), cat: id, name: '', desc: '', photo: '', active: true }); touch(); renderMenu(); const ins = $$('[data-k="item"][data-f="name"]'); const mine = ins.filter(x => x.closest('.fd-item') && cfg.items.find(i => i.id === x.closest('.fd-item').dataset.id && i.cat === id && !i.name)); if (mine.length) mine[0].focus(); return; }
    if (act === 'itemdel') { const i = cfg.items.find(x => x.id === id); if (!i || !confirm('Delete "' + (i.name || 'this food') + '"?')) return; dropPhoto(i.photo); cfg.items = cfg.items.filter(x => x.id !== id); touch(); return renderMenu(); }
    if (act === 'rmphoto') { const i = cfg.items.find(x => x.id === id); if (!i) return; const old = i.photo; i.photo = ''; touch(); await save(); dropPhoto(old); return renderMenu(); }

    if (act === 'addvendor') { const n = cfg.vendors.length; cfg.vendors.push({ id: uid(), name: 'Vendor ' + (n < 26 ? String.fromCharCode(65 + n) : n + 1), color: COLORS[n % COLORS.length], all: false, sides: [], tables: [] }); touch(); return renderVendors(); }
    if (act === 'vendordel') { const v = vendorById(id); if (!v || !confirm('Delete "' + v.name + '"? Its tables will have no vendor until you assign them.')) return; cfg.vendors = cfg.vendors.filter(x => x.id !== id); touch(); return renderVendors(); }
    if (act === 'vcolor') { const v = vendorById(id); if (v) { v.color = b.dataset.c; touch(); renderVendors(); } return; }
    if (act === 'zone') {
      const v = vendorById(id); if (!v) return;
      const z = b.dataset.z, i = z.indexOf(':');
      if (z === 'all') claim(v, 'all'); else claim(v, z.slice(0, i), z.slice(i + 1));
      touch(); return renderVendors();
    }
    if (act === 'synctables') { await syncTables(); renderVendors(); return say('Tables are up to date'); }

    if (act === 'vfilter') { fV = b.dataset.v; return renderOrders(); }
    if (act === 'refresh') { await poll(); return say('Refreshed'); }
    if (act === 'st') return setStatus([id], b.dataset.s);
    if (act === 'bulk') {
      const s = b.dataset.s, ids = visible().filter(o => o.table_id === b.dataset.t && (s === 'preparing' ? o.status === 'new' : o.status === 'new' || o.status === 'preparing')).map(o => o.id);
      return setStatus(ids, s);
    }
    if (act === 'csv') return exportCsv();
    if (act === 'print') return printSheet();
    if (act === 'clear') {
      if (!orders.length) return say('There are no orders.');
      if (!confirm('Delete ALL ' + orders.length + ' food orders of "' + evo().title + '"?\nExport the CSV first if you need it. This cannot be undone.')) return;
      try { await rpc('food_admin_clear', { p_event: eid() }); orders = []; renderOrders(); paintBadge(); say('Orders cleared'); } catch (err) { say(err.message); }
      return;
    }

    if (act === 'copy') { try { await navigator.clipboard.writeText(b.dataset.l); say('Link copied'); } catch (err) { window.prompt('Copy this link:', b.dataset.l); } return; }
    if (act === 'poster') {
      if (typeof qrcode !== 'function') return say('The QR tool did not load. Reload the page.');
      await fonts(); saveBlob(await toPng(cardCanvas('Order Your Food', evo().title, baseLink(), 'Type your table number and choose your meal')), 'food-order-poster-' + evo().slug + '.png'); return say('Poster downloaded');
    }
    if (act === 'tablecard') {
      const t = tables.find(x => x.id === b.dataset.t); if (!t || typeof qrcode !== 'function') return;
      await fonts(); const c = cardCanvas(tlabel(t), evo().title, tableLink(t), 'Your table is already filled in'); saveBlob(await toPng(c), 'food-card-table-' + t.no + '.png'); c.width = c.height = 0; return;
    }
    if (act === 'zipcards') {
      if (typeof qrcode !== 'function') return say('The QR tool did not load. Reload the page.');
      const m = $('#fdZipMsg'); b.disabled = true;
      try {
        m.textContent = 'Preparing…'; await loadZip(); await fonts();
        const zip = new JSZip();
        for (let i = 0; i < tables.length; i++) {
          const t = tables[i], c = cardCanvas(tlabel(t), evo().title, tableLink(t), 'Your table is already filled in');
          zip.file('table-' + String(t.no).padStart(3, '0') + '.png', await toPng(c)); c.width = c.height = 0;
          m.textContent = 'Drawing ' + (i + 1) + ' of ' + tables.length + '…'; await new Promise(r => setTimeout(r));
        }
        m.textContent = 'Building ZIP…';
        saveBlob(await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }), 'food-table-cards-' + evo().slug + '.zip');
        m.textContent = 'Downloaded ' + tables.length + ' table cards.';
      } catch (err) { m.textContent = 'Failed: ' + (err && err.message || err); }
      finally { b.disabled = false; }
    }
  });

  window.addEventListener('beforeunload', ev => { if (dirty && !failed) { save(); ev.preventDefault(); ev.returnValue = ''; } });
})();