/* overview-totals-module.js : party size, and RSVP + table cards + celebrant guests added up */
(function () {
  'use strict';
  const ov = document.getElementById('v-overview'), cards = document.getElementById('cards');
  if (!ov || typeof sb === 'undefined') return;
  const $ = (s, r = document) => r.querySelector(s);
  const evo = () => (typeof EV !== 'undefined' && EV ? EV : null);
  const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const party = g => 1 + (+g.plus_ones || 0);
  const low = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const box = document.createElement('div');
  box.className = 'box'; box.style.marginBottom = '22px';
  cards ? cards.after(box) : ov.appendChild(box);
  const wbox = document.createElement('div');
  wbox.className = 'box'; wbox.style.marginBottom = '22px';
  box.before(wbox);
  let sheetList = [], seatsTotal = 0, tablesList = [], loaded = false, busy = false, setW = null, sheetDoc = { tables: [], guests: [] };

  async function pull() {
    const ev = evo(); if (!ev || busy || (typeof OFFLINE !== 'undefined' && OFFLINE)) return;
    busy = true;
    try {
      const s = await sb.rpc('seating_load', { p_event: ev.id });
      if (!s.error && s.data) { tablesList = s.data.tables || []; seatsTotal = tablesList.reduce((a, t) => a + (+t.seats || 0), 0); setW = s.data.settings || null; loaded = true; }
      sheetList = [];
      if (ls('hall-sheet-on-v1-' + ev.id) === 'yes') {
        const r = await sb.rpc('sheet_admin_get', { p_event: ev.id });
        if (!r.error && r.data) {
          const doc = window.HALL ? HALL.sheetNorm(r.data.doc) : (r.data.doc || { guests: [] });
          sheetDoc = { tables: doc.tables || [], guests: doc.guests || [] };
          (doc.guests || []).forEach(g => { if (g.name && g.name.trim()) sheetList.push({ name: low(g.name), n: 1 + (+g.plus || 0) }); });
        }
      }
      tablesList = SIDES.apply(tablesList, sheetDoc);
    } catch (e) { /* keep the last numbers */ }
    busy = false; paint();
  }

  function paint() {
    const ev = evo(); if (!ev) { box.innerHTML = ''; wbox.innerHTML = ''; return; }
        { const P = window.PLAN && PLAN.get(); box.hidden = !!(P && !P.legacy && !P.rsvp); }
    const all = (typeof R !== 'undefined' && Array.isArray(R) ? R : []).filter(r => r.status === 'attending');
    const rsvp = all.filter(r => r.source !== 'batch'), pass = all.filter(r => r.source === 'batch' && !RULE.isFormPass(r));
    const pr = rsvp.reduce((s, g) => s + party(g), 0), pc = pass.reduce((s, g) => s + party(g), 0);
    const rn = new Set(rsvp.map(g => low(g.name)));
    const pl = ls('hall-sheet-on-v1-' + ev.id) === 'yes' ? sheetList.filter(g => !rn.has(g.name)).reduce((s, g) => s + g.n, 0) : 0;
    const ids = new Set(tablesList.map(t => String(t.id)));
    const loose = loaded ? pass.filter(g => !ids.has(String(g.table_id))) : [];
    const looseN = loose.reduce((s, g) => s + party(g), 0), batches = {};
    loose.forEach(g => { const k = g.batch_label || 'no batch'; batches[k] = (batches[k] || 0) + party(g); });
    const batchText = Object.entries(batches).map(([k, n]) => k + ': ' + n).join(', ').replace(/[&<>]/g, '');
    const total = pr + pc + pl, target = RULE.total(), per = RULE.per(), need = RULE.needed();
    const odd = per ? tablesList.filter(t => +t.seats !== per) : [];
    const left = target ? target - total : null;
    const row = (name, n, note) => `<tr><td><b>${name}</b></td><td>${n}</td><td class="muted">${note}</td></tr>`;
    box.innerHTML = `<h3>Guests: party size and where they come from</h3>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:14px">
        <label class="muted">Total guests coming (e.g. 100, 200, 300)<input class="in" id="otTarget" type="number" min="0" max="5000" value="${target || ''}" placeholder="Total guests" style="width:200px;margin-top:4px"${RULE.wed().on ? ' readonly title="Wedding: this is the groom side plus the bride side"' : ''}></label>
        <label class="muted">Seats at each table<input class="in" id="otPer" type="number" min="1" max="60" value="${per || ''}" placeholder="e.g. 10" style="width:160px;margin-top:4px"></label>
        <button class="btn btn-acc" id="otSave" type="button">Save rule</button>
        <div class="c hl" style="min-width:150px"><small>Total guests</small><b>${total}</b><span>all categories</span></div>
        <div class="c" style="min-width:150px"><small>${left === null ? 'Remaining' : left >= 0 ? 'Still to come' : 'Over by'}</small><b style="color:${left !== null && left < 0 ? 'var(--bad)' : 'inherit'}">${left === null ? '-' : Math.abs(left)}</b><span>${left === null ? 'set a party size' : 'of ' + target}</span></div>
        <div class="c" style="min-width:150px"><small>Seats available</small><b>${seatsTotal}</b><span>${seatsTotal - total >= 0 ? (seatsTotal - total) + ' free' : 'short by ' + (total - seatsTotal)}</span></div></div>
      <p style="margin-bottom:12px;font-weight:600">${need ? target + ' guests \u00f7 ' + per + ' seats = <b>' + need + ' tables</b> for the whole event. ' + tablesList.length + ' made so far' + (tablesList.length < need ? ', ' + (need - tablesList.length) + ' still to make.' : tablesList.length > need ? ', ' + (tablesList.length - need) + ' too many.' : '.') : 'Type both numbers and press Save rule to see how many tables you need.'}
        ${need && !RULE.synced() ? '<br><span style="color:var(--warn)">The rule is saved on this device only. Set it on any other device you use.</span>' : ''}</p>
      ${odd.length ? '<p style="margin-bottom:12px"><span style="color:var(--warn);font-weight:600">' + odd.length + ' table' + (odd.length > 1 ? 's do' : ' does') + ' not have ' + per + ' seats.</span> <button class="btn btn-line btn-sm" type="button" id="otFix">Make every table ' + per + ' seats</button></p>' : ''}
      <div class="tw"><table style="min-width:0"><thead><tr><th>Source</th><th>Guests</th><th>Detail</th></tr></thead><tbody>
        ${row('RSVP guests', pr, rsvp.length + ' passes (with plus-ones)')}
        ${row('Table gate passes (at a table)', pc - looseN, (pass.length - loose.length) + ' cards')}
        ${looseN ? row('Passes with no table', looseN, batchText + '<br><button class="btn btn-acc btn-sm" type="button" id="otSeat">Put them on tables</button> <button class="btn btn-line btn-sm" type="button" id="otDel">Delete these test passes</button>') : ''}
        ${row('Celebrant\'s guest list', pl, ls('hall-sheet-on-v1-' + ev.id) === 'yes' ? 'typed by the celebrant' : 'switched off')}
        <tr><td><b>Total</b></td><td><b>${total}</b></td><td class="muted">${target ? Math.round(total / target * 100) + '% of ' + target : ''}</td></tr></tbody></table></div>
      <p class="muted" style="margin-top:8px">Declined guests are not counted. A name on both the RSVP list and the celebrant's list is counted once.</p>`;
    const seatBtn = $('#otSeat', box); if (seatBtn) seatBtn.onclick = () => fixLoose(loose, false);
    const delBtn = $('#otDel', box); if (delBtn) delBtn.onclick = () => fixLoose(loose, true);
    $('#otSave', box).onclick = async () => { await RULE.save($('#otTarget', box).value, $('#otPer', box).value, RULE.wed().on ? RULE.wed() : null); paint(); };
    const fix = $('#otFix', box); if (fix) fix.onclick = () => resize(odd, per);
    paintWedding();
  }
  const key = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function fixLoose(list, remove) {
    const ev = evo(); if (!ev || busy || !list.length) return;
    const say = t => { if (typeof toast === 'function') toast(t); };
    const per = RULE.per() || 10, used = {}, rows = [], fresh = [];
    R.forEach(g => { if (g.table_id && g.status === 'attending' && !RULE.isFormPass(g)) used[g.table_id] = (used[g.table_id] || 0) + party(g); });
    const spots = tablesList.map(t => ({ id: t.id, name: t.name || '', free: (+t.seats || 0) - (used[t.id] || 0) }));
    const names = new Set(spots.map(s => key(s.name)));
    if (remove) {
      if (!confirm('Delete ' + list.length + ' passes that have no table? Their QR codes will stop working. This cannot be undone.')) return;
    } else {
      list.forEach(g => {
        const label = g.batch_label || 'CARDS', base = label.replace(/^T\d+-/, ''), k = key(base), n = party(g);
        let s = spots.find(x => x.free >= n && (x.group === k || key(x.name) === k || (label.length >= 19 && key(x.name).startsWith(k))));
        if (!s) {
          const first = base.replace(/-/g, ' ').slice(0, 36); let name = first, i = 1;
          while (names.has(key(name))) name = first + ' ' + (++i);
          names.add(key(name)); s = { name, free: per, group: k }; spots.push(s); fresh.push(s);
        }
        s.free -= n; rows.push({ g, s });
      });
      if (!confirm('Seat ' + list.length + ' passes.' + (fresh.length ? '\nNew tables: ' + fresh.map(s => s.name).join(', ') : '') + '\n\nIf these are only tests, press Cancel and use Delete instead.')) return;
    }
    busy = true;
    try {
      if (remove) {
        for (let i = 0; i < list.length; i += 100) {
          const { error } = await sb.from('rsvps').delete().in('id', list.slice(i, i + 100).map(g => g.id));
          if (error) throw new Error(error.message);
        }
      } else {
        for (const s of fresh) {
          const made = await sb.rpc('seating_save_table', { p_event: ev.id, p_id: null, p_name: s.name, p_seats: per, p_side: '', p_shape: 'round' });
          if (made.error) throw new Error(made.error.message);
          const l = await sb.rpc('seating_load', { p_event: ev.id });
          const t = l.data && l.data.tables.find(x => x.name === s.name);
          if (!t) throw new Error('New table not found: ' + s.name);
          s.id = t.id;
        }
        for (let i = 0; i < rows.length; i += 100) {
          const { error } = await sb.rpc('seat_assign', { p_event: ev.id, p_rows: rows.slice(i, i + 100).map(r => ({ id: r.g.id, table_id: r.s.id })) });
          if (error) throw new Error(error.message);
        }
      }
      say(remove ? 'Passes deleted' : 'Passes seated');
    } catch (e) { say('Stopped: ' + e.message); }
    busy = false;
    if (typeof window.load === 'function') await window.load(true);
    await pull();
  }

  /* bring existing tables into line with the rule; a table holding more people than that is left alone */
  async function resize(list, per) {
    const ev = evo(); if (!ev || busy) return;
    const at = {};
    (typeof R !== 'undefined' ? R : []).forEach(g => { if (g.table_id && g.status === 'attending' && !RULE.isFormPass(g)) at[String(g.table_id)] = (at[String(g.table_id)] || 0) + party(g); });
    const ok = list.filter(t => (at[String(t.id)] || 0) <= per), full = list.length - ok.length;
    if (!confirm('Set ' + ok.length + ' table(s) to ' + per + ' seats?' + (full ? '\n' + full + ' table(s) already hold more than ' + per + ' people. Move some guests first.' : ''))) return;
    for (const t of ok) {
      const { error } = await sb.rpc('seating_save_table', { p_event: ev.id, p_id: t.id, p_name: t.name || '', p_seats: per, p_side: t.side || '', p_shape: t.shape || 'round' });
      if (error) { if (typeof toast === 'function') toast(error.message); break; }
    }
    pull();
  }
  const tell = t => { if (typeof toast === 'function') toast(t); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function wedFigures() {
    const ev = evo(), mk = () => ({ rsvp: 0, cards: 0, form: 0, tables: 0, seats: 0 });
    const f = { groom: mk(), bride: mk(), none: mk(), unseated: 0 };
    const key = s => (s === 'groom' || s === 'bride') ? s : 'none';
    const sideOf = id => { const t = tablesList.find(x => String(x.id) === String(id)); return t ? t.side : ''; };
    tablesList.forEach(t => { const o = f[key(t.side)]; o.tables++; o.seats += +t.seats || 0; });
    const rows = (typeof R !== 'undefined' && Array.isArray(R) ? R : []).filter(r => r.status === 'attending' && !RULE.isFormPass(r));
    rows.forEach(r => {
      if (!r.table_id) { if (r.source !== 'batch') f.unseated += party(r); return; }
      f[key(sideOf(r.table_id))][r.source === 'batch' ? 'cards' : 'rsvp'] += party(r);
    });
    if (ls('hall-sheet-on-v1-' + ev.id) === 'yes') {
      const rn = new Set(rows.filter(r => r.source !== 'batch').map(g => low(g.name)));
      sheetDoc.guests.forEach(g => {
        if (!g.name || !String(g.name).trim() || rn.has(low(g.name))) return;
        const row = sheetDoc.tables.find(t => t.k === g.t);
        const s = row ? ((row.tid && sideOf(row.tid)) || row.side || '') : '';
        f[key(s)].form += 1 + (+g.plus || 0);
      });
    }
    return f;
  }

  function paintWedding() {
    const ev = evo(); if (!ev) { wbox.innerHTML = ''; return; }
        { const P = window.PLAN && PLAN.get(); wbox.hidden = !!(P && !P.legacy && (!P.wed || !P.rsvp)); if (wbox.hidden) return; }
    const ae = document.activeElement;
    if (wbox.contains(ae) && ae.tagName === 'INPUT' && ae.type !== 'checkbox') return;
    const on = !!(setW && setW.wedding), w = RULE.wed();
    const gl = (setW && setW.groom_label) || 'Groom', bl = (setW && setW.bride_label) || 'Bride';
    let h = '<h3>Wedding party</h3><label class="muted" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="owOn"' + (on ? ' checked' : '') + '> This event is a wedding (groom\'s side and bride\'s side)</label>';
    if (!on) { wbox.innerHTML = h + '<p class="muted" style="margin-top:8px">Switch this on once. The groom and bride then get separate tables, guests and hall halves.</p>'; return; }
    const f = wedFigures(), gx = RULE.sideNeeded('groom'), bx = RULE.sideNeeded('bride'), per = RULE.per();
    const fill = o => o.rsvp + o.cards + o.form;
    const part = (k, want, need) => { const o = f[k], n = fill(o); return { want, n, left: want - n, need, made: o.tables, more: need - o.tables, free: o.seats - n }; };
    const G = part('groom', w.groom, gx), B = part('bride', w.bride, bx);
    const neg = v => v >= 0 ? v : '<span style="color:var(--bad)">over by ' + (-v) + '</span>';
    const row = (label, a, b, t) => '<tr><td><b>' + label + '</b></td><td>' + a + '</td><td>' + b + '</td><td>' + t + '</td></tr>';
    h += '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:12px 0">' +
      '<label class="muted">Groom label<input class="in" id="owGL" maxlength="20" value="' + esc(gl) + '" style="width:130px;margin-top:4px"></label>' +
      '<label class="muted">Bride label<input class="in" id="owBL" maxlength="20" value="' + esc(bl) + '" style="width:130px;margin-top:4px"></label>' +
      '<label class="muted">Guests from the ' + esc(gl) + '\'s side<input class="in" id="owG" type="number" min="0" max="5000" value="' + (w.groom || '') + '" style="width:150px;margin-top:4px"></label>' +
      '<label class="muted">Guests from the ' + esc(bl) + '\'s side<input class="in" id="owB" type="number" min="0" max="5000" value="' + (w.bride || '') + '" style="width:150px;margin-top:4px"></label>' +
      '<button class="btn btn-acc" id="owSave" type="button">Save wedding figures</button>' +
      '<div class="c hl" style="min-width:140px"><small>Total guests</small><b>' + (w.groom + w.bride) + '</b><span>groom + bride</span></div></div>';
    if (!per) h += '<p style="color:var(--warn);font-weight:600;margin-bottom:10px">Set seats per table first.</p>';
    h += '<div class="tw"><table style="min-width:0"><thead><tr><th></th><th>' + esc(gl) + '\'s side</th><th>' + esc(bl) + '\'s side</th><th>Total</th></tr></thead><tbody>' +
      row('Guests expected', G.want, B.want, G.want + B.want) + row('Guests listed so far', G.n, B.n, G.n + B.n) +
      row('Still to come', neg(G.left), neg(B.left), neg(G.left + B.left)) +
      (per ? row('Seats per table', per, per, per) + row('Tables needed', gx, bx, gx + bx) + row('Tables made', G.made, B.made, G.made + B.made) + row('Tables still to make', Math.max(0, G.more), Math.max(0, B.more), Math.max(0, G.more) + Math.max(0, B.more)) : '') +
      row('Seats free at made tables', G.free, B.free, G.free + B.free) + '</tbody></table></div>';
    wbox.innerHTML = h;
  }

  async function applyWedding(on) {
    const ev = evo(); if (!ev) return;
    const gl = ($('#owGL', wbox) || {}).value || (setW && setW.groom_label) || 'Groom';
    const bl = ($('#owBL', wbox) || {}).value || (setW && setW.bride_label) || 'Bride';
    const r = await sb.rpc('seating_set_wedding', { p_event: ev.id, p_wedding: on, p_groom: gl, p_bride: bl });
    if (r.error) { tell(r.error.message); return paintWedding(); }
    setW = Object.assign({}, setW, { wedding: on, groom_label: gl, bride_label: bl });
    const w = RULE.wed(); await RULE.save(RULE.total(), RULE.per(), { on, groom: w.groom, bride: w.bride }); paint(); tell(on ? 'Wedding mode is on' : 'Wedding mode is off');
  }
  async function saveWedding() {
    const ev = evo(); if (!ev) return;
    const num = id => Math.max(0, Math.min(5000, Math.floor(+$(id, wbox).value) || 0));
    const g = num('#owG'), b = num('#owB'), gl = ($('#owGL', wbox).value || 'Groom').trim().slice(0, 20), bl = ($('#owBL', wbox).value || 'Bride').trim().slice(0, 20);
    const r = await sb.rpc('seating_set_wedding', { p_event: ev.id, p_wedding: true, p_groom: gl, p_bride: bl });
    if (r.error) return tell(r.error.message);
    setW = Object.assign({}, setW, { wedding: true, groom_label: gl, bride_label: bl });
    await RULE.save(g + b, RULE.per(), { on: true, groom: g, bride: b }); paint(); tell('Wedding figures saved');
  }
  wbox.addEventListener('change', e => { if (e.target.id === 'owOn') applyWedding(e.target.checked); });
  wbox.addEventListener('click', e => { if (e.target.id === 'owSave') saveWedding(); });

  document.addEventListener('rulechange', paint);

  if (typeof window.render === 'function') {
    const base = window.render;
    window.render = function () { base.apply(this, arguments); if (!/INPUT/.test((document.activeElement || {}).tagName || '')) paint(); };
  }
  const sel = document.getElementById('evSel'); if (sel) sel.addEventListener('change', () => { sheetList = []; tablesList = []; seatsTotal = 0; loaded = false; setW = null; sheetDoc = { tables: [], guests: [] }; setTimeout(pull, 400); });
  setTimeout(pull, 2000); setInterval(() => { if (!document.hidden) pull(); }, 30000);
})();
/* ===== EVENT SETTINGS (plan): kind of event + features decide which tabs show ===== */
(function () {
  'use strict';
  const evbar = document.querySelector('.evbar'), evSel = document.getElementById('evSel'), form = document.getElementById('evForm');
  if (!evbar || !evSel || !form || typeof sb === 'undefined') return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const say = t => { if (typeof toast === 'function') toast(t); };
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* blocked */ } } };
  const KIND = 'plan';
  const TYPES = { wedding: 'Wedding', birthday: 'Birthday party', social: 'Social gathering', corporate: 'Corporate event', other: 'Other event' };
  const PRESET = { wedding: { rsvp: 1, seat: 1, form: 1, aso: 1, food: 0 }, other: { rsvp: 1, seat: 1, form: 0, aso: 0, food: 0 } };
  const LEGACY = { v: 1, legacy: true, type: '', wed: false, rsvp: true, food: true, seat: true, tables: 0, foodOnly: false, form: true, aso: true, total: 0, per: 0, groom: 0, bride: 0 };
  const key = id => 'plan-v1-' + id;
  const evId = () => (typeof EV !== 'undefined' && EV ? String(EV.id) : '');
  const int = (v, max) => Math.max(0, Math.min(max, Math.floor(+v) || 0));

  function norm(p) {
    if (!p || typeof p !== 'object') return LEGACY;
    const type = TYPES[p.type] ? p.type : 'other', seat = !!p.seat, food = !!p.food, foodOnly = food && !seat;
    const per = int(p.per, 60), tablesN = int(p.tables, 500), g = int(p.groom, 5000), b = int(p.bride, 5000);
    const wed = type === 'wedding' && !foodOnly;
    const total = foodOnly ? tablesN * per : (wed && g + b > 0 ? g + b : int(p.total, 5000));
    const tabs = seat || food;
    return { v: 1, legacy: false, type, wed, rsvp: !!p.rsvp || seat || food, food, seat, tabs, foodOnly, form: seat && !!p.form, aso: !!p.aso, total, per, tables: tablesN, groom: g, bride: b };
  }
  function get() {
    const id = evId(); if (!id) return LEGACY;
    try { const raw = ls.get(key(id)); return raw ? norm(JSON.parse(raw)) : LEGACY; } catch (e) { return LEGACY; }
  }

  /* ---------- styles ---------- */
  const st = document.createElement('style');
  st.textContent = `
   body.pl-no-rsvp .nav[data-plan~="rsvp"],body.pl-no-seat .nav[data-plan~="seat"],body.pl-no-tabs .nav[data-plan~="tabs"],body.pl-no-food .nav[data-plan~="food"],body.pl-no-aso .nav[data-plan~="aso"]{display:none!important}
  .pl-f{display:grid;gap:12px}.pl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .pl-h{font-weight:600;letter-spacing:.14em;text-transform:uppercase;font-size:.58rem;color:var(--soft)}
  .pl-opt{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--hair);border-radius:10px;cursor:pointer}
  .pl-opt input{margin-top:3px;accent-color:var(--acc)}.pl-opt small{display:block;color:var(--soft);font-size:.68rem}
  .pl-sub{margin-left:22px}.pl-f [hidden]{display:none!important}`;
  document.head.appendChild(st);

  /* ---------- the fields (used in "New event" and in "Event settings") ---------- */
  const fieldsHtml = () => `<div class="pl-f">
    <label class="muted">Kind of event<select class="in" data-pl="type">${Object.entries(TYPES).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('')}</select></label>
    <div data-pl-box="single"><label class="muted">Total guests expected<input class="in" data-pl="total" type="number" min="0" max="5000" placeholder="e.g. 200"></label></div>
    <div class="pl-grid" data-pl-box="wed" hidden>
      <label class="muted">Groom's side guests<input class="in" data-pl="groom" type="number" min="0" max="5000"></label>
      <label class="muted">Bride's side guests<input class="in" data-pl="bride" type="number" min="0" max="5000"></label></div>
          <div data-pl-box="tbl" hidden><label class="muted">Number of tables in the hall<input class="in" data-pl="tables" type="number" min="0" max="500" placeholder="e.g. 20"></label></div>
    <label class="muted">Seats at each table<input class="in" data-pl="per" type="number" min="0" max="60" placeholder="e.g. 10"></label>
    <div class="pl-h">What this event needs</div>
    <label class="pl-opt"><input type="checkbox" data-pl="rsvp"><span><b>RSVP, QR check-in and access control</b><small>Guest RSVPs, WhatsApp passes, gate scanner, scanner links, pass design and print cards.</small></span></label>
    <label class="pl-opt"><input type="checkbox" data-pl="food"><span><b>Digital menu and food ordering</b><small>Menu, vendors, QR ordering and kitchen orders. Food is served by table, so this also turns on Seating and Table names.</small></span></label>
    <label class="pl-opt"><input type="checkbox" data-pl="seat"><span><b>Tables, hall map and seat finder</b><small>Seating, table names, hall map, table passes and the door QR where guests find their seat. Includes RSVP.</small></span></label>
    <label class="pl-opt pl-sub" data-pl-box="form" hidden><input type="checkbox" data-pl="form"><span><b>Host's guest list form</b><small>A link where the host types guests table by table.</small></span></label>
    <label class="pl-opt"><input type="checkbox" data-pl="aso"><span><b>Aso-ebi orders</b><small>Orders tab and order figures.</small></span></label></div>`;

  const field = (root, k) => $('[data-pl="' + k + '"]', root);
  function sync(root) {
    const wed = field(root, 'type').value === 'wedding', seat = field(root, 'seat').checked, food = field(root, 'food').checked;
    const foodOnly = food && !seat;
    $('[data-pl-box="wed"]', root).hidden = !wed || foodOnly;
    $('[data-pl-box="single"]', root).hidden = wed || foodOnly;
    $('[data-pl-box="tbl"]', root).hidden = !foodOnly;
    if (seat || food) field(root, 'rsvp').checked = true;
    field(root, 'rsvp').disabled = seat || food;
    if (!seat) field(root, 'form').checked = false;
    $('[data-pl-box="form"]', root).hidden = !seat;
  }
  function wire(root) {
    root.addEventListener('change', e => {
      if (e.target === field(root, 'type')) {
        const P = PRESET[e.target.value] || PRESET.other;
        ['rsvp', 'seat', 'form', 'aso', 'food'].forEach(k => { field(root, k).checked = !!P[k]; });
      }
           if (e.target === field(root, 'rsvp') && !field(root, 'rsvp').checked) { field(root, 'seat').checked = false; field(root, 'food').checked = false; }
      sync(root);
    });
  }
  function fill(root, p) {
    field(root, 'type').value = TYPES[p.type] ? p.type : 'other';
    ['total', 'per', 'groom', 'bride', 'tables'].forEach(k => { field(root, k).value = p[k] || ''; });
    ['rsvp', 'food', 'seat', 'form', 'aso'].forEach(k => { field(root, k).checked = !!p[k]; });
    sync(root);
  }
  function read(root) {
    const o = { type: field(root, 'type').value };
    ['total', 'per', 'groom', 'bride', 'tables'].forEach(k => { o[k] = field(root, k).value; });
    ['rsvp', 'food', 'seat', 'form', 'aso'].forEach(k => { o[k] = field(root, k).checked; });
    return norm(o);
  }
  function check(p) {
        if (p.foodOnly) return !p.per ? 'Type the seats at each table.' : !p.tables ? 'Type the number of tables in the hall.' : '';
    if (p.tabs && !p.per) return 'Type the seats at each table.';
    if (p.tabs && !p.total) return p.wed ? "Type the groom's and bride's guest numbers." : 'Type the total guests expected.';          
    return '';
  }

  /* ---------- New event form ---------- */
  const NEW_DEFAULT = norm({ type: 'wedding', rsvp: 1, seat: 1, form: 1, aso: 1, per: 10 });
  const newBox = document.createElement('div');
  newBox.innerHTML = fieldsHtml();
  $('.db', form).appendChild(newBox);
  wire(newBox); fill(newBox, NEW_DEFAULT);
  form.addEventListener('reset', () => setTimeout(() => fill(newBox, NEW_DEFAULT), 0));
  document.addEventListener('submit', e => {
    if (e.target !== form) return;
    const msg = check(read(newBox));
    if (msg) { e.preventDefault(); e.stopImmediatePropagation(); say(msg); }
  }, true);

  /* ---------- Event settings dialog (for any event, any time) ---------- */
  const dlg = document.createElement('dialog');
  dlg.id = 'plDlg';
  dlg.innerHTML = `<div class="dh"><span>Event settings</span><button type="button" id="plX" aria-label="Close" style="font-size:1.5rem">\u00d7</button></div>
    <div class="db"><p class="muted" id="plEv"></p><div id="plBox"></div>
      <p class="muted">Switching a feature off only hides its tabs. Nothing is deleted, and you can switch it back on at any time.</p></div>
    <div class="df"><button class="btn btn-acc" type="button" id="plSave">Save settings</button><button class="btn btn-line" type="button" id="plCancel">Cancel</button></div>`;
  document.body.appendChild(dlg);
  const setBox = $('#plBox', dlg); setBox.innerHTML = fieldsHtml(); wire(setBox);

  const btn = document.createElement('button');
  btn.id = 'evPlan'; btn.type = 'button'; btn.className = 'btn btn-line btn-sm'; btn.textContent = 'Event settings'; btn.hidden = true;
  evbar.insertBefore(btn, $('#evAso') || $('#evInfo'));
  btn.onclick = () => {
    if (typeof EV === 'undefined' || !EV) return say('Pick an event first.');
    let p = get();
    if (p.legacy) {                    // an older event: start from what it already uses
      const w = window.RULE ? RULE.wed() : { on: false, groom: 0, bride: 0 };
      p = norm({ type: w.on ? 'wedding' : 'other', rsvp: 1, seat: 1, form: 1, food: 1, aso: typeof asoOn === 'function' ? asoOn() : true,
        total: window.RULE ? RULE.total() : 0, per: window.RULE ? RULE.per() : 0, groom: w.groom, bride: w.bride });
    }
    $('#plEv', dlg).textContent = 'For ' + EV.title;
    fill(setBox, p); dlg.showModal();
  };
  $('#plX', dlg).onclick = $('#plCancel', dlg).onclick = () => dlg.close();
  $('#plSave', dlg).onclick = async () => {
    const p = read(setBox), msg = check(p);
    if (msg) return say(msg);
    const b = $('#plSave', dlg); b.disabled = true;
    try { await commit(evId(), p); dlg.close(); say('Event settings saved'); }
    catch (e) { say('Could not save: ' + (e.message || e)); }
    finally { b.disabled = false; }
  };

  /* ---------- saving ---------- */
  async function setWedding(id, p) {
    try {
      const s = await sb.rpc('seating_load', { p_event: id }), set = (s.data && s.data.settings) || {};
      if (!!set.wedding !== p.wed) await sb.rpc('seating_set_wedding', { p_event: id, p_wedding: p.wed, p_groom: set.groom_label || 'Groom', p_bride: set.bride_label || 'Bride' });
    } catch (e) { /* seating.sql not run yet */ }
  }
  async function commit(id, p) {
    ls.set(key(id), JSON.stringify(p));
    try {
      const r = await sb.from('event_invoices').upsert({ event_id: id, kind: KIND, data: p, updated_at: new Date().toISOString() }, { onConflict: 'event_id,kind' });
      if (r.error) say('Saved on this device only: ' + r.error.message);
    } catch (e) { /* offline: stays on this device */ }
     ls.set('seating-mode-v1-' + id, p.tabs ? 'yes' : 'no');
     if (p.tabs && !ls.get('seating-setup-v1-' + id)) ls.set('seating-setup-v1-' + id, 'skip');
    ls.set('hall-sheet-on-v1-' + id, p.form ? 'yes' : 'no');
    if (evId() === String(id)) {
      if (p.rsvp || p.seat) {
        await setWedding(id, p);
        if (window.RULE) await RULE.save(p.wed ? p.groom + p.bride : p.total, p.per, p.wed ? { on: true, groom: p.groom, bride: p.bride } : { on: false, groom: 0, bride: 0 });
      }
      if ((EV.aso_ebi !== false) !== p.aso) {
        const r = await sb.from('events').update({ aso_ebi: p.aso }).eq('id', id);
        if (!r.error) { EV.aso_ebi = p.aso; if (typeof applyAso === 'function') applyAso(); }
      }
    }
    apply();
    if (typeof render === 'function') render();
    document.dispatchEvent(new CustomEvent('rulechange'));
  }

  /* ---------- showing and hiding tabs ---------- */
     const MAP = { 'RSVPs': 'rsvp', 'Gate': 'rsvp', 'Scanners': 'rsvp', 'Pass design': 'rsvp', 'Cards': 'rsvp', 'Table cards': 'seat',
    'Hall map': 'seat', 'Seating': 'seat', 'Table names': 'tabs', 'Food': 'food', 'Waiters': 'food', 'Orders': 'aso' };
  function apply() {
    const p = get();
    $$('.nav').forEach(b => {
      const t = [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (MAP[t] && b.dataset.plan !== MAP[t]) b.dataset.plan = MAP[t];
    });
    document.body.classList.toggle('pl-no-rsvp', !p.rsvp);
    document.body.classList.toggle('pl-no-seat', !p.seat);
        document.body.classList.toggle('pl-no-tabs', !p.tabs);
    document.body.classList.toggle('pl-no-food', !p.food);
    document.body.classList.toggle('pl-no-aso', !p.aso);
    if (typeof EVENT !== 'undefined') EVENT.kind = p.type;
    const on = $('.nav.on');
    if (on && getComputedStyle(on).display === 'none') { const o = $('.nav[data-v="overview"]'); if (o) o.click(); }
  }

  /* ---------- keep the saved plan in step across devices ---------- */
  async function pull() {
    const id = evId(); if (!id || (typeof OFFLINE !== 'undefined' && OFFLINE)) return;
    try {
      const { data, error } = await sb.from('event_invoices').select('data').eq('event_id', id).eq('kind', KIND);
      if (error || evId() !== id) return;
      const d = data && data[0] && data[0].data;
      if (d) { const s = JSON.stringify(norm(d)); if (ls.get(key(id)) !== s) { ls.set(key(id), s); apply(); document.dispatchEvent(new CustomEvent('rulechange')); } }
      else if (ls.get(key(id))) sb.from('event_invoices').upsert({ event_id: id, kind: KIND, data: JSON.parse(ls.get(key(id))), updated_at: new Date().toISOString() }, { onConflict: 'event_id,kind' }).then(() => {}, () => {});
    } catch (e) { /* offline */ }
  }
  let last = '', staged = null;
  setInterval(() => {
    const id = evId();
    if (id !== last) { last = id; pull(); }
    btn.hidden = !(id && typeof SUPER !== 'undefined' && SUPER);
    apply();
  }, 1000);
  setInterval(() => { if (!document.hidden) pull(); }, 60000);

  /* called by index.html when a new event is created */
  window.PLAN = {
    get, apply,
    stage(id) { staged = read(newBox); ls.set(key(id), JSON.stringify(staged)); },
    async finish(id) {
      try { await commit(String(id), staged || get()); } catch (e) { say('Event created, but settings were not fully applied: ' + (e.message || e)); }
      staged = null;
      evSel.dispatchEvent(new Event('change'));
    }
  };
})();