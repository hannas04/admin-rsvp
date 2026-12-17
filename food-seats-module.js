/* food-seats-module.js
   "Waiters" tab for the admin dashboard:
   1. SEAT CODES: every seat gets its own secret code. Print seat cards (QR + code), add spare seats, replace a code.
   2. WAITERS: add waiters, tick the tables each one serves (a table has ONE waiter), share their link / QR.
   3. LIVE: per-waiter analysis (ordered, kitchen status, delivered, left to deliver) and the orders list.
   Needs food-seats.sql. Load AFTER food-module.js:
       <script src="food-seats-module.js?v=1"></script>
*/
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;

  const FOOD_PAGE = 'https://hannas04.github.io/food-order/';
  const WAITER_PAGE = FOOD_PAGE + 'waiter.html';

  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  const eid = () => (evo() ? String(evo().id) : '');
  const offline = () => typeof OFFLINE !== 'undefined' && OFFLINE;
  const arr = x => Array.isArray(x) ? x : [];
  const tlabel = t => t.name || 'Table ' + t.no;
  const mark = t => (t && window.SIDES ? SIDES.dot(t.side) : '');
  const fmt = c => String(c || '').replace(/^(.{5})(.*)$/, '$1-$2');
  const seatLabel = s => s.spare ? 'Spare ' + (s.seat_no - 100) : 'Seat ' + s.seat_no;
  const seatLink = s => FOOD_PAGE + '?e=' + encodeURIComponent(evo().slug) + '&k=' + s.code;
  const waiterLink = w => WAITER_PAGE + '?w=' + w.token;
  const hhmm = t => { try { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }); } catch (e) { return ''; } };

  /* old table cards no longer work for ordering (a table number is not enough any more) */
  const st = document.createElement('style');
  st.textContent = `
  #fdP-share .fd-box:has([data-act="zipcards"]){display:none}
  #v-waiters .wt-sub{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
  #v-waiters .wt-tab{padding:.6em 1.2em;border-radius:999px;border:1px solid var(--hair);font-size:.62rem;letter-spacing:.12em;text-transform:uppercase;background:var(--card)}
  #v-waiters .wt-tab.on{background:var(--acc);border-color:var(--acc);color:#fff}
  #v-waiters .wt-box{margin-bottom:14px}
  #v-waiters .wt-hd{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px}
  #v-waiters .wt-hd h3{margin:0}
  #v-waiters .wt-act{display:flex;flex-wrap:wrap;gap:6px}
  #v-waiters .wt-warn{padding:10px 14px;border-radius:10px;background:rgba(217,138,28,.15);color:var(--warn);font-weight:600;margin-bottom:12px;font-size:.78rem}
  #v-waiters details{border:1px solid var(--hair);border-radius:12px;margin-bottom:8px;background:var(--card)}
  #v-waiters summary{cursor:pointer;padding:12px 14px;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}
  #v-waiters .wt-seats{padding:0 14px 12px}
  #v-waiters .wt-seat{display:grid;grid-template-columns:90px 130px 1fr auto;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--hair);font-size:.78rem}
  #v-waiters .wt-code{font-family:"Courier New",monospace;font-weight:700;letter-spacing:.06em}
  #v-waiters .wt-card{border:1px solid var(--hair);border-radius:12px;padding:14px;margin-bottom:12px;background:var(--card)}
  #v-waiters .wt-card.off{opacity:.55}
  #v-waiters .wt-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px}
  #v-waiters .wt-row .in{max-width:240px}
  #v-waiters .wt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  #v-waiters .wt-chip{padding:.4em .9em;border-radius:999px;border:1px solid var(--hair);font-size:.7rem;background:var(--card)}
  #v-waiters .wt-chip.on{background:var(--acc);border-color:var(--acc);color:#fff}
  #v-waiters .wt-chip.oth{opacity:.55}
  #v-waiters .wt-tbl{border:1px solid var(--hair);border-radius:12px;margin-bottom:12px;background:var(--card);overflow:hidden}
  #v-waiters .wt-th{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:10px 14px;background:var(--hi)}
  #v-waiters .wt-o{display:grid;grid-template-columns:80px 1fr auto;gap:10px;align-items:start;padding:10px 14px;border-top:1px solid var(--hair);font-size:.8rem}
  #v-waiters .wt-o small{display:block;color:var(--soft)}
  #v-waiters .wt-o.done{opacity:.55}
  #v-waiters .wt-pills{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end}
  @media(max-width:700px){#v-waiters .wt-seat{grid-template-columns:1fr 1fr}#v-waiters .wt-o{grid-template-columns:1fr}#v-waiters .wt-pills{justify-content:flex-start}}`;
  document.head.appendChild(st);

  const btn = document.createElement('button');
  btn.className = 'nav'; btn.id = 'navWaiters'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/></svg>Waiters <b id="wtDot" hidden>0</b>';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-waiters'; sec.hidden = true;
  sec.innerHTML = `
    <div class="bar"><div><h2>Waiters &amp; seat codes</h2><span class="muted" id="wtEvent"></span></div>
      <button class="btn btn-line btn-sm" type="button" data-act="reload">Refresh</button></div>
    <p class="muted" id="wtMsg" role="status" aria-live="polite" style="margin-bottom:12px;font-weight:600"></p>
    <div class="wt-sub">
      <button class="wt-tab on" type="button" data-sub="seats">1. Seat codes</button>
      <button class="wt-tab" type="button" data-sub="waiters">2. Waiters</button>
      <button class="wt-tab" type="button" data-sub="live">3. Live orders &amp; analysis</button>
    </div>
    <div id="wtP-seats"></div><div id="wtP-waiters" hidden></div><div id="wtP-live" hidden></div>`;
  main.appendChild(sec);

  const dlg = document.createElement('dialog');
  dlg.id = 'wtDlg';
  dlg.innerHTML = `<div class="dh"><span id="wtDlgT">Waiter QR</span><button type="button" id="wtDlgX" aria-label="Close" style="font-size:1.5rem">\u00d7</button></div>
    <div class="db" style="justify-items:center"><canvas id="wtQr" width="300" height="300" style="width:min(300px,100%);border:1px solid var(--hair);border-radius:12px;background:#fff"></canvas>
    <p class="muted" id="wtDlgL" style="word-break:break-all;text-align:center"></p></div>
    <div class="df"><button class="btn btn-acc" type="button" id="wtDlgPng">Download poster</button><button class="btn btn-line" type="button" id="wtDlgCopy">Copy link</button></div>`;
  document.body.appendChild(dlg);
  $('#wtDlgX', dlg).onclick = () => dlg.close();

  /* ---------- state ---------- */
  let tables = [], seats = [], waiters = [], orders = [], byRef = new Map();
  let loadedFor = null, sub = 'seats', seq = 0, busy = false, fW = 'all', fS = 'todo';
  const openTables = new Set();
  const msg = t => { $('#wtMsg').textContent = t || ''; };

  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) {
      throw new Error(/function|does not exist|schema cache|Could not find/i.test(error.message || '') ? 'Run food-seats.sql in Supabase first.' : (error.message || 'Something went wrong.'));
    }
    return data;
  }

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    $('#wtEvent').textContent = evo() ? 'For ' + evo().title : '';
    if (eid() !== loadedFor) load(); else render();
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
  const evSel = $('#evSel');
  if (evSel) evSel.addEventListener('change', () => { tables = []; seats = []; waiters = []; orders = []; byRef = new Map(); loadedFor = null; paintDot(); if (!sec.hidden) { $('#wtEvent').textContent = evo() ? 'For ' + evo().title : ''; render(); load(); } });

  async function load(quiet) {
    const id = eid();
    if (!id) { render(); return; }
    if (offline()) { msg('This needs an internet connection.'); return; }
    const my = ++seq;
    if (!quiet) msg('Loading\u2026');
    try {
      const [st, se, wa, od] = await Promise.all([
        sb.rpc('seating_load', { p_event: evo().id }), rpc('food_seats_list', { p_event: id }), rpc('food_waiter_list', { p_event: id }),
        sb.rpc('food_admin_orders', { p_event: id })]);
      if (my !== seq || eid() !== id) return;
      if (st.error) throw new Error('Could not load the tables: ' + st.error.message);
      tables = SIDES.apply(arr(st.data && st.data.tables), await SIDES.sheet(evo().id)).map(x => ({ id: String(x.id), no: +x.no || 0, name: x.name || '', seats: +x.seats || 0, side: x.side || '' })).sort((a, b) => a.no - b.no);
      seats = arr(se); waiters = arr(wa);
      orders = od.error ? [] : arr(od.data);
      byRef = new Map(orders.map(o => [o.ref, o]));
   loadedFor = id; if (!quiet) msg(''); render(); paintDot();
    } catch (e) { if (my === seq) msg(e.message); }
  }
  setInterval(() => { if (!sec.hidden && !document.hidden && eid() === loadedFor && !busy) load(true); }, 10000);
  setInterval(() => { if (sec.hidden && !document.hidden && eid() && eid() === loadedFor && !offline()) load(true); }, 30000);

  /* ---------- helpers ---------- */
  const seatsOf = id => seats.filter(s => s.table_id === id);
  const waiterOf = id => waiters.find(w => arr(w.tables).includes(id)) || null;
  const kitchen = s => { const o = byRef.get(s.ordered_ref); return o ? o.status : 'new'; };
  function agg(ids) {
    const set = new Set(ids), r = { tables: set.size, seats: 0, ordered: 0, nw: 0, prep: 0, served: 0, cancelled: 0, delivered: 0, todo: 0 };
    seats.forEach(s => {
      if (!set.has(s.table_id)) return;
      if (!s.spare) r.seats++;
      if (!s.ordered_ref) return;
      const k = kitchen(s);
      if (k === 'cancelled') { r.cancelled++; return; }
      r.ordered++;
      if (k === 'new') r.nw++; else if (k === 'preparing') r.prep++; else if (k === 'served') r.served++;
      if (s.delivered_at) r.delivered++; else r.todo++;
    });
    return r;
  }
  function paintDot() {
    const n = seats.filter(s => s.ordered_ref && !s.delivered_at && kitchen(s) !== 'cancelled').length, d = $('#wtDot');
    d.hidden = !n; d.textContent = n > 99 ? '99+' : n;
  }
  const pillK = k => ({ new: '<span class="pill warn">New</span>', preparing: '<span class="pill">Preparing</span>', served: '<span class="pill ok">Kitchen served</span>', cancelled: '<span class="pill bad">Cancelled</span>' }[k] || '');

  /* vendor links (come from the Food tab) */
  const F = () => typeof window.foodReady === 'function' && window.foodReady();
  const vendors = () => F() ? window.foodVendors() : [];
  const vOfTable = id => (F() ? window.foodAssign()[id] : '') || '';
  const vOfWaiter = w => (F() ? window.foodWaiterVendor()[w.id] : '') || '';
  const vById = id => vendors().find(v => v.id === id) || null;
  const vPill = id => { const v = vById(id); return v ? `<span class="pill" style="background:${E(v.color)};color:#fff">${E(v.name || 'Vendor')}</span>` : ''; };

  /* ---------- render ---------- */
  function typing() { const a = document.activeElement; return sec.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName); }
  function render() {
    if (sec.hidden) return;
    $$('.wt-tab').forEach(t => t.classList.toggle('on', t.dataset.sub === sub));
    ['seats', 'waiters', 'live'].forEach(n => { $('#wtP-' + n).hidden = n !== sub; });
    if (!evo()) { $('#wtP-' + sub).innerHTML = '<div class="box">Select an event first.</div>'; return; }
    if (typing()) return;
    if (sub === 'seats') renderSeats(); else if (sub === 'waiters') renderWaiters(); else renderLive();
  }

  function renderSeats() {
    const tot = seats.filter(s => !s.spare).length, need = tables.reduce((a, t) => a + t.seats, 0), used = seats.filter(s => s.ordered_ref).length;
    const missing = tables.filter(t => seatsOf(t.id).filter(s => !s.spare).length < t.seats);
    let h = `<div class="box wt-box"><div class="wt-hd"><h3>Seat codes</h3><div class="wt-act">
      <button class="btn btn-acc btn-sm" type="button" data-act="gen"${tables.length ? '' : ' disabled'}>Create / update seat codes</button>
      <button class="btn btn-line btn-sm" type="button" data-act="printall"${seats.length ? '' : ' disabled'}>Print all seat cards</button>
      <button class="btn btn-line btn-sm" type="button" data-act="clearall" style="border-color:var(--bad);color:var(--bad)"${seats.length ? '' : ' disabled'}>Delete all codes</button></div></div>
      <p class="muted">Every seat has its own secret code (on its QR card). The code decides the table, so a guest cannot order for another table. One code = one plate.</p>
      <p style="margin-top:10px;font-weight:600">${tot} of ${need} seats have a code \u00b7 ${used} already ordered</p></div>`;
    if (!tables.length) h += '<div class="box wt-box">No tables yet. Create them in the <b>Seating</b> tab first.</div>';
    else if (missing.length) h += `<div class="wt-warn">${missing.length} table${missing.length > 1 ? 's need' : ' needs'} codes: ${E(missing.map(tlabel).join(', '))}. Press "Create / update seat codes".</div>`;
    h += tables.map(t => {
      const ss = seatsOf(t.id), w = waiterOf(t.id), ord = ss.filter(s => s.ordered_ref).length;
      return `<details data-tid="${E(t.id)}"${openTables.has(t.id) ? ' open' : ''}><summary><span>${mark(t)}<b>${E(tlabel(t))}</b> <span class="muted">\u00b7 ${ord}/${ss.length} ordered</span></span>
        <span class="wt-act">${w ? `<span class="pill ok">${E(w.name)}</span>` : '<span class="pill warn">No waiter</span>'}
        <button class="btn btn-line btn-sm" type="button" data-act="printtable" data-t="${E(t.id)}"${ss.length ? '' : ' disabled'}>Print cards</button>
        <button class="btn btn-line btn-sm" type="button" data-act="spare" data-t="${E(t.id)}"${ss.length ? '' : ' disabled'}>+ Spare seat</button></span></summary>
        <div class="wt-seats">${ss.map(s => `<div class="wt-seat"><b>${E(seatLabel(s))}</b><span class="wt-code">${E(fmt(s.code))}</span>
          <span>${s.ordered_ref ? `${E(s.ordered_name)} <span class="muted">\u00b7 ${E(s.ordered_ref)}</span> ${pillK(kitchen(s))}` : '<span class="muted">Waiting to order</span>'}</span>
          <span class="wt-act"><button class="btn btn-line btn-sm" type="button" data-act="copyseat" data-id="${E(s.id)}">Copy link</button>
          ${s.ordered_ref ? `<button class="btn btn-line btn-sm" type="button" data-act="release" data-id="${E(s.id)}">Allow re-order</button>`
            : `<button class="btn btn-line btn-sm" type="button" data-act="regen" data-id="${E(s.id)}">New code</button>`}
          ${s.spare && !s.ordered_ref ? `<button class="btn btn-line btn-sm" type="button" data-act="delseat" data-id="${E(s.id)}">Delete</button>` : ''}</span></div>`).join('') || '<p class="muted">No codes yet.</p>'}</div></details>`;
    }).join('');
    h += '<p class="muted" style="margin-top:12px">Spare seats are extra plates. Set \u201cExtra plates allowed per table\u201d in Food \u2192 QR &amp; settings to at least the number of spares you add.</p>';
    $('#wtP-seats').innerHTML = h;
  }

  function renderWaitersFlat() {
    const un = tables.filter(t => !waiterOf(t.id));
    let h = `<div class="box wt-box"><div class="wt-hd"><h3>Waiters</h3><div class="wt-act">
      <button class="btn btn-acc btn-sm" type="button" data-act="addw">+ Add waiter</button>
      <button class="btn btn-line btn-sm" type="button" data-act="spread"${waiters.some(w => w.active) && tables.length ? '' : ' disabled'}>Share tables evenly</button></div></div>
      <p class="muted">Tick the tables each waiter serves (usually 1 to 3). A table has only one waiter, so ticking it for someone takes it from the previous waiter. Each waiter gets a private link and QR code to see only their own tables.</p></div>`;
    if (un.length && waiters.length) h += `<div class="wt-warn">${un.length} table${un.length > 1 ? 's have' : ' has'} no waiter: ${E(un.map(tlabel).join(', '))}</div>`;
    const bad = waiters.filter(w => vOfWaiter(w) && arr(w.tables).some(id => vOfTable(id) && vOfTable(id) !== vOfWaiter(w)));
    if (bad.length) h += `<div class="wt-warn">${E(bad.map(w => w.name).join(', '))}: serving tables that belong to another vendor. Untick those tables.</div>`;
    h += waiters.map(w => {
      const wv = vOfWaiter(w);
      const shown = tables.filter(t => !wv || !vOfTable(t.id) || vOfTable(t.id) === wv || arr(w.tables).includes(t.id));
      return `<div class="wt-card${w.active ? '' : ' off'}" data-id="${E(w.id)}">
      <div class="wt-row"><input class="in" data-f="name" maxlength="40" value="${E(w.name)}" aria-label="Waiter name">
        <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-f="active"${w.active ? ' checked' : ''}> Active</label>
        ${vendors().length ? `<select class="in" data-f="wvendor" aria-label="Vendor" style="max-width:200px"><option value="">No vendor</option>${vendors().map(v => `<option value="${E(v.id)}"${wv === v.id ? ' selected' : ''}>${E(v.name || 'Vendor')}</option>`).join('')}</select>` : ''}
        <span class="muted">${arr(w.tables).length} table${arr(w.tables).length === 1 ? '' : 's'}</span></div>
      <div class="wt-act"><button class="btn btn-acc btn-sm" type="button" data-act="wqr" data-id="${E(w.id)}">Show QR</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wcopy" data-id="${E(w.id)}">Copy link</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wwa" data-id="${E(w.id)}">WhatsApp</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wtoken" data-id="${E(w.id)}">New link</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wdel" data-id="${E(w.id)}">Delete</button></div>
      <div class="wt-chips">${shown.map(t => { const mine = arr(w.tables).includes(t.id), o = !mine && waiterOf(t.id);
        return `<button type="button" class="wt-chip${mine ? ' on' : o ? ' oth' : ''}" data-act="wtable" data-id="${E(w.id)}" data-t="${E(t.id)}" title="${o ? 'Now with ' + E(o.name) + '. Click to move it here.' : ''}">${mark(t)}${E(tlabel(t))}${o ? ' \u00b7 ' + E(o.name) : ''}</button>`; }).join('') || `<span class="muted">${wv ? 'This vendor has no tables yet. Assign them in Food \u2192 Vendors & tables.' : 'No tables yet.'}</span>`}</div></div>`;
    }).join('');
    if (!waiters.length) h += '<div class="box wt-box muted">No waiters yet. Press <b>+ Add waiter</b>.</div>';
    $('#wtP-waiters').innerHTML = h;
  }

  function waiterCard(w, vt) {
    const vtIds = new Set(vt.map(t => t.id)), wvend = vOfWaiter(w);
    const ids = vt.map(t => t.id).concat(arr(w.tables).filter(id => !vtIds.has(id)));
    return `<div class="wt-card${w.active ? '' : ' off'}" data-id="${E(w.id)}">
      <div class="wt-row"><input class="in" data-f="name" maxlength="40" value="${E(w.name)}" aria-label="Waiter name">
        <label class="muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-f="active"${w.active ? ' checked' : ''}> Active</label>
        <select class="in" data-f="wvendor" aria-label="Vendor" style="max-width:190px"><option value="">No vendor</option>${vendors().map(v => `<option value="${E(v.id)}"${wvend === v.id ? ' selected' : ''}>${E(v.name || 'Vendor')}</option>`).join('')}</select>
        <span class="muted">${arr(w.tables).length} table${arr(w.tables).length === 1 ? '' : 's'}</span></div>
      <div class="wt-act"><button class="btn btn-acc btn-sm" type="button" data-act="wqr" data-id="${E(w.id)}">Show QR</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wcopy" data-id="${E(w.id)}">Copy link</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wwa" data-id="${E(w.id)}">WhatsApp</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wtoken" data-id="${E(w.id)}">New link</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wdel" data-id="${E(w.id)}">Delete</button></div>
      <div class="wt-chips">${ids.map(id => {
        const t = tables.find(x => x.id === id); if (!t) return '';
        const mine = arr(w.tables).includes(id), o = !mine && waiterOf(id), foreign = !vtIds.has(id);
        return `<button type="button" class="wt-chip${mine ? ' on' : o ? ' oth' : ''}"${foreign ? ' style="border-color:var(--bad);color:var(--bad)"' : ''} data-act="wtable" data-id="${E(w.id)}" data-t="${E(id)}" title="${foreign ? 'Not this vendor\'s table. Click to remove.' : o ? 'Now with ' + E(o.name) + '. Click to move it here.' : ''}">${mark(t)}${E(tlabel(t))}${o ? ' \u00b7 ' + E(o.name) : ''}</button>`;
      }).join('') || '<span class="muted">No tables to give yet.</span>'}</div></div>`;
  }

  function renderWaiters() {
    if (!vendors().length) return renderWaitersFlat();
    const noV = tables.filter(t => !vOfTable(t.id)), wNoV = waiters.filter(w => !vOfWaiter(w));
    const noW = tables.filter(t => vOfTable(t.id) && !waiterOf(t.id));
    const problems = [];
    if (noV.length) problems.push(`<b>${noV.length}</b> table${noV.length > 1 ? 's have' : ' has'} <b>no vendor</b>: ${E(noV.map(tlabel).join(', '))}`);
    if (noW.length) problems.push(`<b>${noW.length}</b> table${noW.length > 1 ? 's have' : ' has'} a vendor but <b>no waiter</b>: ${E(noW.map(tlabel).join(', '))}`);
    if (wNoV.length) problems.push(`<b>${wNoV.length}</b> waiter${wNoV.length > 1 ? 's have' : ' has'} <b>no vendor</b>: ${E(wNoV.map(w => w.name).join(', '))}`);
    let h = `<div class="box wt-box"><div class="wt-hd"><h3>Waiters by vendor</h3><div class="wt-act">
      <button class="btn btn-line btn-sm" type="button" data-act="addw">+ Waiter (no vendor)</button>
      <button class="btn btn-line btn-sm" type="button" data-act="spread"${waiters.some(w => w.active) && tables.length ? '' : ' disabled'}>Share tables evenly</button></div></div>
      <p class="muted">Each vendor serves its own tables and brings its own waiters. Vendors and their tables are set in <b>Food \u2192 Vendors &amp; tables</b>.</p>
      ${problems.length ? `<div class="wt-warn" style="margin:10px 0 0">${problems.map(p => '\u26A0 ' + p).join('<br>')}</div>` : '<p style="margin-top:10px;color:var(--ok);font-weight:600">\u2713 Everything is assigned.</p>'}</div>`;

    vendors().forEach(v => {
      const vt = tables.filter(t => vOfTable(t.id) === v.id), ws = waiters.filter(w => vOfWaiter(w) === v.id);
      h += `<div class="box wt-box" style="border-left:8px solid ${E(v.color)}">
        <div class="wt-hd"><h3>${E(v.name || 'Vendor')} <span class="muted">\u00b7 ${vt.length} table${vt.length === 1 ? '' : 's'} \u00b7 ${ws.length} waiter${ws.length === 1 ? '' : 's'}</span></h3>
          <div class="wt-act"><button class="btn btn-line btn-sm" type="button" data-act="vqr" data-v="${E(v.id)}"${ws.length ? '' : ' disabled'}>Download waiter QR codes (PDF)</button>
          <button class="btn btn-acc btn-sm" type="button" data-act="addwv" data-v="${E(v.id)}">+ Add waiter</button></div></div>
        ${vt.length ? `<div class="wt-chips" style="margin:0 0 12px">${vt.map(t => { const w = waiterOf(t.id);
          return w ? `<span class="pill ok">${mark(t)}${E(tlabel(t))} \u00b7 ${E(w.name)}</span>` : `<span class="pill bad">${mark(t)}${E(tlabel(t))} \u00b7 NO WAITER</span>`; }).join('')}</div>`
          : '<div class="wt-warn">This vendor has no tables yet. Assign them in Food \u2192 Vendors &amp; tables.</div>'}
        ${ws.map(w => waiterCard(w, vt)).join('') || (vt.length ? '<p class="muted">No waiters yet. Press <b>+ Add waiter</b>.</p>' : '')}</div>`;
    });

    if (noV.length || wNoV.length) {
      h += `<div class="box wt-box" style="border-left:8px solid var(--bad)"><div class="wt-hd"><h3>No vendor</h3></div>
        ${noV.length ? `<div class="wt-warn">Tables nobody serves yet: ${E(noV.map(tlabel).join(', '))}. Give them to a vendor in Food \u2192 Vendors &amp; tables.</div>` : ''}
        ${wNoV.map(w => waiterCard(w, tables)).join('')}</div>`;
    }
    $('#wtP-waiters').innerHTML = h;
  }

  function renderLive() {
    const all = agg(tables.map(t => t.id)), pct = all.seats ? Math.round(all.ordered / all.seats * 100) : 0;
    const card = (t, v, s, hl) => `<div class="c${hl ? ' hl' : ''}"><small>${t}</small><b>${v}</b><span>${s}</span></div>`;
    const un = tables.filter(t => !waiterOf(t.id));
    let h = `<div class="cards">${card('Seats ordered', all.ordered + ' / ' + all.seats, pct + '% of guests have ordered', 1)}${card('In the kitchen', all.nw + all.prep, all.nw + ' new \u00b7 ' + all.prep + ' preparing')}
      ${card('Delivered', all.delivered, 'confirmed by waiters')}${card('Left to deliver', all.todo, 'ordered, not yet at the table', 1)}</div>`;
    if (un.length && waiters.length) h += `<div class="wt-warn">${un.length} table${un.length > 1 ? 's have' : ' has'} no waiter: ${E(un.map(tlabel).join(', '))}</div>`;
    const row = (name, tablesTxt, a, extra) => `<tr><td><b>${name}</b></td><td class="muted">${tablesTxt}</td><td>${a.ordered} / ${a.seats}</td><td>${a.nw}</td><td>${a.prep}</td><td>${a.served}</td><td>${a.delivered}</td><td><b>${a.todo}</b></td><td>${extra || ''}</td></tr>`;
    const rows = waiters.map(w => row(E(w.name) + ' ' + vPill(vOfWaiter(w)) + (w.active ? '' : ' <span class="pill bad">off</span>'), arr(w.tables).map(id => { const t = tables.find(x => x.id === id); return t ? mark(t) + E(tlabel(t)) : ''; }).filter(Boolean).join(', ') || '\u2014', agg(arr(w.tables)), `<button class="btn btn-line btn-sm" type="button" data-act="wfilter" data-id="${E(w.id)}">View</button>`));
    if (un.length) rows.push(row('No waiter', E(un.map(tlabel).join(', ')), agg(un.map(t => t.id)), `<button class="btn btn-line btn-sm" type="button" data-act="wfilter" data-id="none">View</button>`));
    h += `<div class="box wt-box"><h3>Waiter by waiter</h3><div class="tw"><table style="min-width:760px"><thead><tr><th>Waiter</th><th>Tables</th><th>Ordered</th><th>New</th><th>Preparing</th><th>Kitchen served</th><th>Delivered</th><th>To deliver</th><th></th></tr></thead>
      <tbody>${rows.join('') || '<tr><td colspan="9" class="empty">Add waiters in the Waiters tab.</td></tr>'}</tbody></table></div></div>`;
    h += `<div class="tools"><select class="in" data-f="fW"><option value="all">All waiters</option>${waiters.map(w => `<option value="${E(w.id)}"${fW === w.id ? ' selected' : ''}>${E(w.name)}</option>`).join('')}<option value="none"${fW === 'none' ? ' selected' : ''}>Tables with no waiter</option></select>
      <select class="in" data-f="fS"><option value="todo"${fS === 'todo' ? ' selected' : ''}>To deliver</option><option value="delivered"${fS === 'delivered' ? ' selected' : ''}>Delivered</option><option value="all"${fS === 'all' ? ' selected' : ''}>All orders</option><option value="waiting"${fS === 'waiting' ? ' selected' : ''}>Not ordered yet</option></select></div>`;
    const ok = s => {
      if (fS === 'waiting') return !s.ordered_ref;
      if (!s.ordered_ref) return false;
      const k = kitchen(s);
      if (fS === 'todo') return !s.delivered_at && k !== 'cancelled';
      if (fS === 'delivered') return !!s.delivered_at;
      return true;
    };
    const mineT = tables.filter(t => { const w = waiterOf(t.id); return fW === 'all' || (fW === 'none' ? !w : w && w.id === fW); });
    const blocks = mineT.map(t => {
      const rs = seatsOf(t.id).filter(ok); if (!rs.length) return '';
      const w = waiterOf(t.id);
      return `<div class="wt-tbl"><div class="wt-th"><span>${mark(t)}<b>${E(tlabel(t))}</b> ${w ? `<span class="pill ok">${E(w.name)}</span>` : '<span class="pill warn">No waiter</span>'}</span><span class="muted">${rs.length} shown</span></div>
        ${rs.map(s => { const o = byRef.get(s.ordered_ref);
          return s.ordered_ref ? `<div class="wt-o${s.delivered_at ? ' done' : ''}"><b>${E(seatLabel(s))}</b><div><b>${E(s.ordered_name)}</b><small>${arr(o && o.items).map(i => E(i.name)).join(' \u00b7 ') || E(s.ordered_ref)}</small>${s.ordered_note ? `<small><i>Note: ${E(s.ordered_note)}</i></small>` : ''}<small>${E(s.ordered_ref)} \u00b7 ${E(hhmm(s.ordered_at))}</small></div>
            <div class="wt-pills">${pillK(kitchen(s))}${s.delivered_at ? `<span class="pill ok">Delivered ${E(hhmm(s.delivered_at))}</span>` : ''}</div></div>`
            : `<div class="wt-o"><b>${E(seatLabel(s))}</b><div class="muted">Has not ordered yet</div><div></div></div>`; }).join('')}</div>`;
    }).join('');
    h += blocks || '<div class="box muted" style="text-align:center">Nothing to show for this view.</div>';
    $('#wtP-live').innerHTML = h;
  }

  /* ---------- QR + printing ---------- */
  function qrCanvas(text, px) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), cell = Math.max(2, Math.ceil(px / (n + 8))), c = document.createElement('canvas');
    c.width = c.height = (n + 8) * cell;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * cell, (i + 4) * cell, cell, cell);
    return c;
  }
  function saveBlob(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 60000);
  }
  function printCards(list) {
    if (!list.length) return say('No seat codes to print yet.');
    if (typeof qrcode !== 'function') return say('The QR tool did not load. Reload the page.');
    const w = window.open('', '_blank');
    if (!w) return say('Your browser blocked the print window. Allow pop-ups and try again.');
    const cards = list.map(s => {
      const q = qrcode(0, 'M'); q.addData(seatLink(s)); q.make();
      return `<div class="c"><div class="ev">${E(evo().title)}</div><div class="tb">${mark(tables.find(t => t.id === s.table_id))}${E(s.table_name || 'Table ' + s.table_no)}</div><div class="st">${E(seatLabel(s))}</div>
        <img src="${q.createDataURL(4, 2)}" alt=""><div class="cd">${E(fmt(s.code))}</div><div class="ft">Scan to order your food<br>This card is for this seat only</div></div>`;
    }).join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Seat cards</title><style>
      @page{size:A4;margin:8mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font-family:Arial,sans-serif;color:#2a1620}
      .bar{padding:10px 14px;background:#fff1f6;display:flex;gap:10px;align-items:center;justify-content:space-between}.bar button{padding:8px 16px;border:0;border-radius:99px;background:#d6407a;color:#fff;font-weight:700;cursor:pointer}
      .g{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm;padding:3mm}
      .c{border:1.5px dashed #c9a0b3;border-radius:3mm;padding:3mm;text-align:center;break-inside:avoid;page-break-inside:avoid}
      .ev{font:700 11px Georgia,serif}.tb{font:700 15px Georgia,serif;margin-top:2px}.st{font-size:13px;color:#8f1f4c;font-weight:700}
      img{width:36mm;height:36mm;image-rendering:pixelated;margin:2mm 0}.cd{font:700 14px "Courier New",monospace;letter-spacing:1px}.ft{font-size:9px;color:#6b4a58;margin-top:2px}
      @media print{.bar{display:none}}</style></head><body><div class="bar"><span>${list.length} seat cards. Print or save as PDF.</span><button onclick="window.print()">Print / Save as PDF</button></div><div class="g">${cards}</div></body></html>`);
    w.document.close();
  }
  async function waiterPoster(w) {
    const W = 1000, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'center';
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#ffc2d9'); g.addColorStop(.5, '#ee6fa0'); g.addColorStop(1, '#c2275f');
    x.fillStyle = g; x.fillRect(0, 0, W, 22); x.fillRect(0, H - 22, W, 22);
    x.fillStyle = '#2a1620'; x.font = '700 84px Georgia,serif'; x.fillText(w.name, W / 2, 180);
    x.fillStyle = '#8f1f4c'; x.font = '500 40px Arial,sans-serif'; x.fillText(evo().title + ' \u00b7 waiter', W / 2, 250);
    x.drawImage(qrCanvas(waiterLink(w), 780), 110, 300, 780, 780);
    x.fillStyle = '#2a1620'; x.font = '600 40px Arial,sans-serif'; x.fillText('Scan to see your tables and orders', W / 2, 1160);
    x.fillStyle = '#6b4a58'; x.font = '500 28px Arial,sans-serif';
    const names = arr(w.tables).map(id => { const t = tables.find(y => y.id === id); return t ? tlabel(t) : ''; }).filter(Boolean).join(', ');
    x.fillText(('Tables: ' + (names || 'none yet')).slice(0, 70), W / 2, 1225);
    x.fillText('Private link. Do not share it.', W / 2, 1275);
    return c;
  }
  async function showWaiterQr(w) {
    if (typeof qrcode !== 'function') return say('The QR tool did not load. Reload the page.');
    const cv = $('#wtQr', dlg), q = qrCanvas(waiterLink(w), 300);
    cv.width = q.width; cv.height = q.height; cv.getContext('2d').drawImage(q, 0, 0);
    $('#wtDlgT').textContent = w.name; $('#wtDlgL').textContent = waiterLink(w);
    $('#wtDlgPng').onclick = async () => { const c = await waiterPoster(w); c.toBlob(b => saveBlob(b, 'waiter-' + w.name.replace(/[^a-z0-9]+/gi, '-') + '.png'), 'image/png'); };
    $('#wtDlgCopy').onclick = () => copy(waiterLink(w));
    dlg.showModal();
  }
  async function copy(t) { try { await navigator.clipboard.writeText(t); say('Link copied'); } catch (e) { window.prompt('Copy this link:', t); } }

  /* ---------- waiter QR pictures, per vendor ---------- */
  const PDFS = ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'];
  async function loadPdf() {
    if (window.jspdf && window.jspdf.jsPDF) return;
    for (const u of PDFS) {
      try { await new Promise((ok, no) => { const s = document.createElement('script'); const t = setTimeout(() => { s.remove(); no(); }, 15000); s.src = u; s.onload = () => { clearTimeout(t); ok(); }; s.onerror = () => { clearTimeout(t); s.remove(); no(); }; document.head.appendChild(s); }); if (window.jspdf && window.jspdf.jsPDF) return; } catch (e) { /* next */ }
    }
    throw new Error('Could not load the PDF tool. Turn off any ad-blocker and check your internet, then try again.');
  }
  function waiterPng(w, vname) {
    const W = 800, H = 1150, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.imageSmoothingEnabled = false; x.drawImage(qrCanvas(waiterLink(w), 640), 80, 20, 640, 640);
    x.fillStyle = '#2a1620'; let fs = 80;
    do { x.font = '700 ' + fs + 'px Georgia, serif'; fs -= 3; } while (x.measureText(w.name).width > W - 60 && fs > 30);
    x.fillText(w.name, W / 2, 740);
    if (vname) { x.font = '600 36px Arial, sans-serif'; x.fillStyle = '#8f1f4c'; x.fillText(vname, W / 2, 790); }
    const names = arr(w.tables).map(id => { const t = tables.find(y => y.id === id); return t ? tlabel(t) : ''; }).filter(Boolean);
    x.fillStyle = '#000'; x.font = '700 30px Arial, sans-serif'; x.fillText(names.length ? 'Your tables' : 'No tables yet', W / 2, 850);
    const lines = [];
    let size = 40;
    for (const trySize of [40, 32, 26]) {
      x.font = '600 ' + trySize + 'px Arial, sans-serif'; lines.length = 0; let cur = '';
      names.forEach(n => { const t = cur ? cur + '   b7  ' + n : n; if (x.measureText(t).width > W - 80 && cur) { lines.push(cur); cur = n; } else cur = t; });
      if (cur) lines.push(cur);
      if (lines.length <= 8) { size = trySize; break; }
    }
    x.font = '600 ' + size + 'px Arial, sans-serif'; x.fillStyle = '#2a1620';
    lines.slice(0, 8).forEach((ln, i) => x.fillText(ln, W / 2, 905 + i * (size + 14)));
    return c;
  }
  async function waiterPdf(v) {
    const list = waiters.filter(w => w.active && vOfWaiter(w) === v.id);
    if (!list.length) return say('This vendor has no active waiters yet.');
    msg('Making waiter PDF...');
    await loadPdf();
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    for (let i = 0; i < list.length; i++) {
      const c = waiterPng(list[i], v.name || ''), w = 170, h = w * c.height / c.width;
      if (i) pdf.addPage();
      pdf.addImage(c.toDataURL('image/png'), 'PNG', (210 - w) / 2, (297 - h) / 2, w, h, undefined, 'FAST');
      c.width = c.height = 0;
      msg('Page ' + (i + 1) + ' of ' + list.length + '...');
      await new Promise(r => setTimeout(r));
    }
    saveBlob(pdf.output('blob'), 'waiter-qr-' + (v.name || 'vendor').replace(/[^a-z0-9]+/gi, '-') + '.pdf');
    msg(''); say('Downloaded a PDF with ' + list.length + ' waiter page' + (list.length === 1 ? '' : 's'));
  }

  /* ---------- actions ---------- */
  async function run(fn, done) {
    if (busy) return; busy = true;
    try { await fn(); await load(true); if (done) say(done); } catch (e) { msg(e.message); say(e.message); }
    finally { busy = false; }
  }
  const saveW = (w, patch) => rpc('food_waiter_save', Object.assign({ p_event: eid(), p_id: w.id, p_name: w.name, p_tables: arr(w.tables), p_active: w.active }, patch));

  sec.addEventListener('toggle', e => { const d = e.target.closest && e.target.closest('details[data-tid]'); if (d) { d.open ? openTables.add(d.dataset.tid) : openTables.delete(d.dataset.tid); } }, true);

  sec.addEventListener('change', e => {
    const t = e.target, f = t.dataset.f; if (!f) return;
    if (f === 'fW') { fW = t.value; return renderLive(); }
    if (f === 'fS') { fS = t.value; return renderLive(); }
    if (f === 'wvendor') { const c = t.closest('[data-id]'); if (c && typeof window.foodSetWaiterVendor === 'function') { window.foodSetWaiterVendor(c.dataset.id, t.value); renderWaiters(); } return; }
    const card = t.closest('[data-id]'), w = card && waiters.find(x => x.id === card.dataset.id); if (!w) return;
    if (f === 'name') { const v = t.value.trim(); if (!v) { t.value = w.name; return; } run(() => saveW(w, { p_name: v }), 'Saved'); }
    if (f === 'active') run(() => saveW(w, { p_active: t.checked }), t.checked ? 'Waiter is active' : 'Waiter switched off');
  });

  sec.addEventListener('click', async e => {
    const tab = e.target.closest('[data-sub]'); if (tab) { sub = tab.dataset.sub; return render(); }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id, w = waiters.find(x => x.id === id), s = seats.find(x => x.id === id);
    if (act === 'reload') return load();
        if (act === 'gen') {
      if (!confirm('Create seat codes for "' + evo().title + '" (' + tables.length + ' tables)?')) return;
      return run(async () => {
        const r = await rpc('food_seats_generate', { p_event: eid(), p_tables: tables.map(t => ({ id: t.id, no: t.no, name: tlabel(t), seats: t.seats })) });
        msg('Seat codes ready for ' + evo().title + ': ' + r.created + ' new' + (r.removed ? ', ' + r.removed + ' removed' : '') + '.');
      });
    }
    if (act === 'printall') return printCards(seats);
    if (act === 'printtable') return printCards(seatsOf(b.dataset.t));
    if (act === 'clearall') {
      if (!confirm('Delete ALL seat codes of this event? Printed cards stop working. This cannot be undone.')) return;
      return run(() => rpc('food_seats_clear', { p_event: eid() }), 'Seat codes deleted');
    }
    if (act === 'spare') return run(() => rpc('food_seat_add_spare', { p_event: eid(), p_table_id: b.dataset.t }), 'Spare seat added');
    if (act === 'copyseat' && s) return copy(seatLink(s));
    if (act === 'regen' && s) { if (!confirm('Make a new code for ' + seatLabel(s) + '? The old printed card stops working.')) return; return run(() => rpc('food_seat_regen', { p_event: eid(), p_id: s.id }), 'New code made. Reprint this card.'); }
    if (act === 'release' && s) { if (!confirm('Let ' + seatLabel(s) + ' order again? Cancel the old order in the Food tab first if the kitchen has not started.')) return; return run(() => rpc('food_seat_release', { p_event: eid(), p_id: s.id }), 'This seat can order again'); }
    if (act === 'delseat' && s) return run(() => rpc('food_seat_delete', { p_event: eid(), p_id: s.id }), 'Spare seat deleted');

    if (act === 'vqr') {
      const v = vById(b.dataset.v); if (!v || busy) return;
      busy = true;
      try { await waiterPdf(v); } catch (err) { msg(err.message); say(err.message); } finally { busy = false; }
      return;
    }
    if (act === 'addw') { const n = prompt('Waiter name:'); if (!n || !n.trim()) return; return run(() => rpc('food_waiter_save', { p_event: eid(), p_id: null, p_name: n.trim(), p_tables: [], p_active: true }), 'Waiter added'); }
    if (act === 'addwv') {
      const v = vById(b.dataset.v); if (!v) return;
      const n = prompt('Waiter name:', (v.name || 'Vendor') + ' waiter ' + (waiters.filter(x => vOfWaiter(x) === v.id).length + 1));
      if (!n || !n.trim()) return;
      const before = new Set(waiters.map(x => String(x.id)));
      return run(async () => {
        await rpc('food_waiter_save', { p_event: eid(), p_id: null, p_name: n.trim(), p_tables: [], p_active: true });
        const fresh = await rpc('food_waiter_list', { p_event: eid() });
        arr(fresh).forEach(x => { if (!before.has(String(x.id)) && typeof window.foodSetWaiterVendor === 'function') window.foodSetWaiterVendor(String(x.id), v.id); });
      }, 'Waiter added');
    }
    if (act === 'wtable' && w) { const t = b.dataset.t, cur = arr(w.tables), next = cur.includes(t) ? cur.filter(x => x !== t) : cur.concat(t); return run(() => saveW(w, { p_tables: next })); }
    if (act === 'wqr' && w) return showWaiterQr(w);
    if (act === 'wcopy' && w) return copy(waiterLink(w));
    if (act === 'wwa' && w) { const text = 'Hello ' + w.name + ', this is your private waiter link for ' + evo().title + '. Open it to see the orders for your tables:\n' + waiterLink(w); return void window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); }
    if (act === 'wtoken' && w) { if (!confirm('Make a new link for ' + w.name + '? The old link and QR stop working.')) return; return run(() => rpc('food_waiter_new_token', { p_event: eid(), p_id: w.id }), 'New link made'); }
    if (act === 'wdel' && w) { if (!confirm('Delete ' + w.name + '? Their tables will have no waiter.')) return; return run(() => rpc('food_waiter_delete', { p_event: eid(), p_id: w.id }), 'Waiter deleted'); }
    if (act === 'wfilter') { fW = id; fS = 'all'; return renderLive(); }
    if (act === 'spread') {
      const act2 = waiters.filter(x => x.active), plan = [];
      if (vendors().length) {
        vendors().forEach(v => {
          const ws = act2.filter(x => vOfWaiter(x) === v.id), ts = tables.filter(t => vOfTable(t.id) === v.id);
          if (!ws.length || !ts.length) return;
          const per = Math.ceil(ts.length / ws.length);
          ws.forEach((x, i) => plan.push([x, ts.slice(i * per, (i + 1) * per).map(t => t.id)]));
        });
        if (!plan.length) return say('Give each waiter a vendor first, and give each vendor some tables.');
      } else {
        const per = Math.ceil(tables.length / act2.length);
        act2.forEach((x, i) => plan.push([x, tables.slice(i * per, (i + 1) * per).map(t => t.id)]));
      }
      if (!confirm('Share the tables between the waiters' + (vendors().length ? ', vendor by vendor' : '') + '? This replaces the current choices of ' + plan.length + ' waiter(s).')) return;
      return run(async () => { for (const [x, ids] of plan) await saveW(x, { p_tables: ids, p_active: true }); }, 'Tables shared out');
    }
  });
})();