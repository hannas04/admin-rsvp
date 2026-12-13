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
    <div class="box"><h3>2. Tables so far</h3><div id="tnList" class="muted">Loading...</div></div></div>`;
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
    const rsvp = all.filter(r => r.source !== 'batch'), cards = all.filter(r => r.source === 'batch');
    const pr = rsvp.reduce((s, g) => s + party(g), 0), pc = cards.reduce((s, g) => s + party(g), 0);
    const seats = tables.reduce((s, t) => s + (+t.seats || 0), 0), total = pr + pc, diff = seats - total;
    $('#tnTot').innerHTML = `<h3>Totals (RSVP + printed cards)</h3><div class="cards" style="margin:0">
      <div class="c"><small>RSVP guests</small><b>${pr}</b><span>${rsvp.length} passes</span></div>
      <div class="c"><small>Card guests</small><b>${pc}</b><span>${cards.length} cards</span></div>
      <div class="c hl"><small>Total people</small><b>${total}</b><span>RSVP + cards</span></div>
      <div class="c"><small>Seats at ${tables.length} tables</small><b>${seats}</b><span style="color:${diff < 0 ? 'var(--bad)' : 'var(--ok)'}">${diff < 0 ? 'Short by ' + (-diff) : diff + ' spare'}</span></div></div>`;
    const used = {}; all.forEach(g => { if (g.table_id) used[String(g.table_id)] = (used[String(g.table_id)] || 0) + party(g); });
    $('#tnList').innerHTML = tables.length ? `<div class="tw"><table style="min-width:0"><thead><tr><th>Table</th>${set.wedding ? '<th>Side</th>' : ''}<th>Seats</th><th>Seated</th></tr></thead><tbody>${
      tables.map(t => `<tr><td><b>${E(tl(t))}</b></td>${set.wedding ? '<td class="muted">' + E(sideName(t.side)) + '</td>' : ''}<td>${t.seats}</td><td>${used[String(t.id)] || 0}</td></tr>`).join('')}</tbody></table></div>` : 'No tables yet.';
    boxes();
  }

  async function load() {
    const ev = evo(); if (!ev) return msg('Select an event first.');
    msg('Loading...');
    const { data, error } = await sb.rpc('seating_load', { p_event: ev.id });
    if (error) return msg(/function|does not exist/i.test(error.message) ? 'Run seating.sql in Supabase first.' : error.message);
    set = Object.assign({ wedding: false, groom_label: 'Groom', bride_label: 'Bride' }, data.settings || {});
    tables = (data.tables || []).slice().sort((a, b) => a.no - b.no);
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

  $('#tnAdd').onclick = async () => {
    const ev = evo(); if (!ev || busy) return;
    const dflt = Math.max(1, Math.min(60, +$('#tnSeats').value || 10));
    const groups = set.wedding ? [['groom', ($('#tnG') || {}).value], ['bride', ($('#tnB') || {}).value]] : [['', ($('#tnA') || {}).value]];
    const have = new Set(tables.map(t => tl(t).trim().toLowerCase()));
    const jobs = [];
    groups.forEach(([sd, text]) => String(text || '').split('\n').forEach(line => {
      const m = line.trim().match(/^(.*?)(?:\s*,\s*(\d{1,2}))?$/); if (!m || !m[1]) return;
      const name = m[1].trim().slice(0, 40), key = name.toLowerCase();
      if (have.has(key)) return jobs.push({ skip: name });
      have.add(key); jobs.push({ name, seats: Math.max(1, Math.min(60, +m[2] || dflt)), side: sd });
    }));
    const todo = jobs.filter(j => !j.skip); if (!todo.length) return msg(jobs.length ? 'All of those names already exist.' : 'Type at least one table name.');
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
  const evSel = document.getElementById('evSel'); if (evSel) evSel.addEventListener('change', () => { tables = []; if (!sec.hidden) load(); });
  setInterval(() => { if (!sec.hidden && !document.hidden && !busy && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) paint(); }, 5000);
})();