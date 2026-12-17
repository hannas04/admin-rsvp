/* table-names-module.js : paste table names, wedding sides, RSVP + card totals */
(function () {
  'use strict';
  const side = document.querySelector('.side'), main = document.querySelector('.main'), out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  const party = g => 1 + (+g.plus_ones || 0);
  const sizeKey = () => 'party-size-v1-' + (evo() ? evo().id : '');
  const target = () => { try { return +localStorage.getItem(sizeKey()) || 0; } catch (e) { return 0; } };
  const pickedDel = new Set();
  let fillPer = 10;
  let tables = [], set = { wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, busy = false;

  const btn = document.createElement('button');
  btn.className = 'nav'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>Table names';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-tnames'; sec.hidden = true;
  sec.innerHTML = `<div class="bar"><div><h2>Table names</h2><span class="muted" id="tnEv"></span></div>
    <button class="btn btn-line btn-sm" id="tnRef" type="button">Refresh</button></div>
    <p class="muted" id="tnMsg" style="margin-bottom:12px;font-weight:600"></p>
    <div class="box" style="margin-bottom:14px" id="tnTot"></div>
    <div class="two"><div class="box"><h3>1. Add table names</h3>
      <label class="muted" style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="tnWed"> This is a wedding (separate groom and bride tables)</label>
      <div id="tnLab" hidden class="hm-row" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
        <label class="muted">Groom label<input class="in" id="tnGL" maxlength="20"></label><label class="muted">Bride label<input class="in" id="tnBL" maxlength="20"></label></div>
      <label class="muted">Seats per table (used when a line has no number)<input class="in" id="tnSeats" type="number" min="1" max="60" value="10"></label>
      <div id="tnBoxes" style="margin-top:10px"></div>
      <p class="muted" style="margin:8px 0">One table per line. Add a number after a comma for different seats, e.g. <b>Kayode Family, 12</b>. Names already used are skipped.</p>
      <button class="btn btn-acc" id="tnAdd" type="button">Add these tables</button></div>
    <div class="box"><h3>2. Tables so far</h3><div id="tnList" class="muted">Loading...</div></div></div>
    <div class="box" id="tnFix" style="margin-top:14px"></div>`;
  main.appendChild(sec);

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    load();
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
  const msg = t => { $('#tnMsg').textContent = t || ''; };
  const tl = t => t.name || 'Table ' + t.no;
  const sideName = s => s === 'groom' ? set.groom_label + "'s side" : s === 'bride' ? set.bride_label + "'s side" : '';

  function boxes() {
    const mk = (id, label) => `<label class="muted">${E(label)}<textarea class="in" id="${id}" rows="6" placeholder="Kayode Family&#10;Iya Tayo, 12&#10;Friends"></textarea></label>`;
    const keep = { a: ($('#tnA') || {}).value || '', g: ($('#tnG') || {}).value || '', b: ($('#tnB') || {}).value || '' };
    $('#tnBoxes').innerHTML = set.wedding ? mk('tnG', set.groom_label + "'s side table names") + '<div style="height:8px"></div>' + mk('tnB', set.bride_label + "'s side table names") : mk('tnA', 'Table names');
    if ($('#tnA')) $('#tnA').value = keep.a; if ($('#tnG')) $('#tnG').value = keep.g; if ($('#tnB')) $('#tnB').value = keep.b;
  }

  function paint() {
    const ev = evo();
    $('#tnEv').textContent = ev ? 'For ' + ev.title : '';
    $('#tnWed').checked = !!set.wedding; $('#tnLab').hidden = !set.wedding;
    if (document.activeElement !== $('#tnGL')) $('#tnGL').value = set.groom_label;
    if (document.activeElement !== $('#tnBL')) $('#tnBL').value = set.bride_label;
    const all = (typeof R !== 'undefined' && Array.isArray(R) ? R : []).filter(r => r.status === 'attending');
    const rsvp = all.filter(r => r.source !== 'batch'), cards = all.filter(r => r.source === 'batch' && !RULE.isFormPass(r));
    const pr = rsvp.reduce((s, g) => s + party(g), 0), pc = cards.reduce((s, g) => s + party(g), 0);
    const seats = tables.reduce((s, t) => s + (+t.seats || 0), 0), total = pr + pc, diff = seats - total;
    $('#tnTot').innerHTML = `<h3>Totals (RSVP + printed cards)</h3><div class="cards" style="margin:0">
      <div class="c"><small>RSVP guests</small><b>${pr}</b><span>${rsvp.length} passes</span></div>
      <div class="c"><small>Card guests</small><b>${pc}</b><span>${cards.length} cards</span></div>
      <div class="c hl"><small>Total people</small><b>${total}</b><span>RSVP + cards</span></div>
      <div class="c"><small>Seats at ${tables.length} tables</small><b>${seats}</b><span style="color:${diff < 0 ? 'var(--bad)' : 'var(--ok)'}">${diff < 0 ? 'Short by ' + (-diff) : diff + ' spare'}</span></div></div>`;
    const used = {}; all.forEach(g => { if (g.table_id) used[String(g.table_id)] = (used[String(g.table_id)] || 0) + party(g); });
    [...pickedDel].forEach(id => { if (!tables.some(t => String(t.id) === id)) pickedDel.delete(id); });
    $('#tnList').innerHTML = tables.length ? `<div class="hm-act" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
        <button class="btn btn-line btn-sm" type="button" data-tn="all">Select all</button>
        <button class="btn btn-line btn-sm" type="button" data-tn="empty">Select empty tables</button>
        <button class="btn btn-line btn-sm" type="button" data-tn="none">Clear</button>
        <button class="btn btn-sm" style="border:1px solid var(--bad);color:var(--bad)" type="button" data-tn="del"${pickedDel.size ? '' : ' disabled'}>Delete selected (${pickedDel.size})</button></div>
      <div class="tw"><table style="min-width:0"><thead><tr><th></th><th>Table</th>${set.wedding ? '<th>Side</th>' : ''}<th>Seats</th><th>Seated</th></tr></thead><tbody>${
      tables.map(t => `<tr><td><input type="checkbox" data-pick="${E(t.id)}"${pickedDel.has(String(t.id)) ? ' checked' : ''}></td><td><b>${E(tl(t))}</b></td>${set.wedding ? '<td class="muted">' + SIDES.dot(t.side) + E(sideName(t.side)) + '</td>' : ''}<td>${t.seats}</td><td>${used[String(t.id)] || 0}</td></tr>`).join('')}</tbody></table></div>` : 'No tables yet.';
    window.tnUsed = used;
    const tg = target(), left = tg - seats;
    let fx = '<h3>3. Create exactly the tables you still need</h3>';
    if (!tg) fx += '<p class="muted">First type the expected party size on the Overview tab (for example 200). Then this box shows how many tables are still needed, and creates only those.</p>';
    else if (RULE.needed()) { const more = RULE.needed() - tables.length; fx += more > 0 ? `<p><b>${tg}</b> guests at <b>${RULE.per()}</b> seats each = <b>${RULE.needed()}</b> tables. You have ${tables.length}.</p><button class="btn btn-acc" id="tnFill" type="button" style="margin-top:10px">Create ${more} more table${more === 1 ? '' : 's'}</button>` : `<p style="color:var(--ok);font-weight:600">\u2713 You have all ${RULE.needed()} tables of ${RULE.per()} seats.</p>`; }
    else if (left <= 0) fx += `<p style="color:var(--ok);font-weight:600">\u2713 ${tables.length} tables give ${seats} seats for a party of ${tg}. No more tables needed.</p>` + (left < 0 ? `<p style="color:var(--warn)">${-left} seats more than the party. Delete tables with the list on the right.</p>` : '');
    else {
      const per = RULE.per() || Math.max(1, Math.min(60, fillPer)), full = Math.floor(left / per), rem = left % per;
      fx += `<p>Party size <b>${tg}</b> \u00b7 seats so far <b>${seats}</b> \u00b7 still needed <b>${left}</b> seats.</p>
        <label class="muted">Seats per table<input class="in" id="tnPer" type="number" min="1" max="60" value="${per}" style="width:120px;margin-top:4px"></label>
        <p style="margin:10px 0;font-weight:600">This will create <b>${full}</b> table${full === 1 ? '' : 's'} of ${per} seats${rem ? ' and 1 table of ' + rem + ' seats' : ''} = exactly ${left} seats.</p>
        <button class="btn btn-acc" id="tnFill" type="button">Create these tables</button>`;
    }
    $('#tnFix').innerHTML = fx;
    const sn = $('#tnSeats'); if (RULE.per()) sn.value = RULE.per(); sn.readOnly = !!RULE.per();
    boxes();
  }

  async function load() {
    const ev = evo(); if (!ev) return msg('Select an event first.');
    msg('Loading...');
    const { data, error } = await sb.rpc('seating_load', { p_event: ev.id });
    if (error) return msg(/function|does not exist/i.test(error.message) ? 'Run seating.sql in Supabase first.' : error.message);
    set = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, data.settings || {});
    tables = SIDES.apply(data.tables, await SIDES.sheet(ev.id)).sort((a, b) => a.no - b.no);
    if (tables.length) { try { localStorage.setItem('seating-mode-v1-' + ev.id, 'yes'); } catch (e) { /* storage blocked */ } }
    msg(''); paint();
  }
  $('#tnRef').onclick = load;

  async function saveWed() {
    const ev = evo(); if (!ev) return;
    const { error } = await sb.rpc('seating_set_wedding', { p_event: ev.id, p_wedding: $('#tnWed').checked, p_groom: $('#tnGL').value || 'Groom', p_bride: $('#tnBL').value || 'Bride' });
    if (error) { say(error.message); return; }
    await load();
  }
  $('#tnWed').addEventListener('change', saveWed);
  $('#tnGL').addEventListener('change', saveWed); $('#tnBL').addEventListener('change', saveWed);

  $('#tnFix').addEventListener('change', e => { if (e.target.id === 'tnPer') { fillPer = Math.max(1, Math.min(60, +e.target.value || 10)); paint(); } });
  $('#tnFix').addEventListener('click', async e => {
    if (!e.target.closest('#tnFill') || busy) return;
    const ev = evo(), tg = target(), seats = tables.reduce((s, t) => s + (+t.seats || 0), 0), left = tg - seats;
    const more = RULE.needed() ? RULE.needed() - tables.length : 0;
    if (!ev || (RULE.needed() ? more <= 0 : left <= 0)) return;
    const per = Math.max(1, Math.min(60, fillPer)), plan = [];
    if (more) for (let k = 0; k < more; k++) plan.push(RULE.per());
    else { for (let k = 0; k < Math.floor(left / per); k++) plan.push(per); if (left % per) plan.push(left % per); }
    if (!confirm('Create ' + plan.length + ' tables (' + plan.reduce((a, b) => a + b, 0) + ' seats) for "' + ev.title + '"?')) return;
    busy = true; let n = 0, bad = '';
    for (const s of plan) {
      msg('Creating ' + (n + 1) + ' of ' + plan.length + '...');
      const { error } = await sb.rpc('seating_save_table', { p_event: ev.id, p_id: null, p_name: '', p_seats: s, p_side: '', p_shape: 'round' });
      if (error) { bad = error.message; break; } n++;
    }
    busy = false; await load(); msg('Created ' + n + ' table' + (n === 1 ? '' : 's') + (bad ? '. Stopped: ' + bad : '.'));
  });
  $('#tnList').addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.pick; if (!id) return; e.target.checked ? pickedDel.add(id) : pickedDel.delete(id); paint(); });
  $('#tnList').addEventListener('click', async e => {
    const a = e.target.closest('[data-tn]'); if (!a || busy) return;
    const k = a.dataset.tn, used = window.tnUsed || {};
    if (k === 'all') tables.forEach(t => pickedDel.add(String(t.id)));
    else if (k === 'none') pickedDel.clear();
    else if (k === 'empty') tables.forEach(t => { if (!(used[String(t.id)] > 0)) pickedDel.add(String(t.id)); });
    else if (k === 'del') {
      const ev = evo(), ids = [...pickedDel]; if (!ev || !ids.length) return;
      const seated = ids.reduce((s, id) => s + (used[id] || 0), 0);
      if (!confirm('Delete ' + ids.length + ' table' + (ids.length > 1 ? 's' : '') + '?' + (seated ? '\n' + seated + ' seated people will become unseated.' : '') + '\nThis cannot be undone.')) return;
      busy = true; let n = 0, bad = '';
      for (const id of ids) {
        msg('Deleting ' + (n + 1) + ' of ' + ids.length + '...');
        const { error } = await sb.rpc('seating_delete_table', { p_event: ev.id, p_id: id });
        if (error) { bad = error.message; break; } n++; pickedDel.delete(id);
      }
      busy = false; await load(); if (typeof window.load === 'function') window.load(true);
      msg('Deleted ' + n + ' table' + (n === 1 ? '' : 's') + (bad ? '. Stopped: ' + bad : '.'));
      return;
    }
    paint();
  });
  $('#tnAdd').onclick = async () => {
    const ev = evo(); if (!ev || busy) return;
    const dflt = RULE.per() || Math.max(1, Math.min(60, +$('#tnSeats').value || 10));
    const groups = set.wedding ? [['groom', ($('#tnG') || {}).value], ['bride', ($('#tnB') || {}).value]] : [['', ($('#tnA') || {}).value]];
    const have = new Set(tables.map(t => tl(t).trim().toLowerCase()));
    const jobs = [];
    groups.forEach(([sd, text]) => String(text || '').split('\n').forEach(line => {
      const m = line.trim().match(/^(.*?)(?:\s*,\s*(\d{1,2}))?$/); if (!m || !m[1]) return;
      const name = m[1].trim().slice(0, 40), key = name.toLowerCase();
      if (have.has(key)) return jobs.push({ skip: name });
      have.add(key); jobs.push({ name, seats: RULE.per() || Math.max(1, Math.min(60, +m[2] || dflt)), side: sd });
    }));
    const todo = jobs.filter(j => !j.skip); if (!todo.length) return msg(jobs.length ? 'All of those names already exist.' : 'Type at least one table name.');
    const tg = target();
    if (RULE.needed()) {
      const room = Math.max(0, RULE.needed() - tables.length);
      if (todo.length > room) return msg('Not added: ' + RULE.total() + ' guests need ' + RULE.needed() + ' tables, so only ' + room + ' more can be added.');
    } else if (tg) {
      const have2 = tables.reduce((s, t) => s + (+t.seats || 0), 0), add2 = todo.reduce((s, j) => s + j.seats, 0);
      if (have2 + add2 > tg) return msg('Not added: these tables give ' + (have2 + add2) + ' seats but the party is ' + tg + '. Only ' + Math.max(0, tg - have2) + ' more seats are needed. Remove a name or lower the seats.');
    }
    if (!confirm('Add ' + todo.length + ' table' + (todo.length > 1 ? 's' : '') + ' to "' + ev.title + '"?')) return;
    busy = true; $('#tnAdd').disabled = true; let n = 0, bad = '';
    try {
      for (const j of todo) {
        msg('Adding ' + (n + 1) + ' of ' + todo.length + '...');
        const { error } = await sb.rpc('seating_save_table', { p_event: ev.id, p_id: null, p_name: j.name, p_seats: j.seats, p_side: j.side, p_shape: 'round' });
        if (error) { bad = error.message; break; } n++;
      }
    } finally { busy = false; $('#tnAdd').disabled = false; }
    ['tnA', 'tnG', 'tnB'].forEach(id => { const e = $('#' + id); if (e && !bad) e.value = ''; });
    await load();
    msg('Added ' + n + ' table' + (n === 1 ? '' : 's') + (jobs.length - todo.length ? ', skipped ' + (jobs.length - todo.length) + ' existing' : '') + (bad ? '. Stopped: ' + bad : '.'));
  };
  document.addEventListener('rulechange', () => { if (!sec.hidden) paint(); });
  const evSel = document.getElementById('evSel'); if (evSel) evSel.addEventListener('change', () => { tables = []; if (!sec.hidden) load(); });
  setInterval(() => { if (!sec.hidden && !document.hidden && !busy && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) paint(); }, 5000);
})();