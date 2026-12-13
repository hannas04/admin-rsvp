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
  let sheetPeople = 0, sheetNames = new Set(), seatsTotal = 0, busy = false;

  async function pull() {
    const ev = evo(); if (!ev || busy || (typeof OFFLINE !== 'undefined' && OFFLINE)) return;
    busy = true;
    try {
      const s = await sb.rpc('seating_load', { p_event: ev.id });
      if (!s.error && s.data) seatsTotal = (s.data.tables || []).reduce((a, t) => a + (+t.seats || 0), 0);
      sheetPeople = 0; sheetNames = new Set();
      if (ls('hall-sheet-on-v1-' + ev.id) === 'yes') {
        const r = await sb.rpc('sheet_admin_get', { p_event: ev.id });
        if (!r.error && r.data) {
          const doc = window.HALL ? HALL.sheetNorm(r.data.doc) : (r.data.doc || { guests: [] });
          (doc.guests || []).forEach(g => { if (g.name && g.name.trim()) { sheetNames.add(low(g.name)); sheetPeople += 1 + (+g.plus || 0); } });
        }
      }
    } catch (e) { /* keep the last numbers */ }
    busy = false; paint();
  }

  function paint() {
    const ev = evo(); if (!ev) { box.innerHTML = ''; return; }
    const all = (typeof R !== 'undefined' && Array.isArray(R) ? R : []).filter(r => r.status === 'attending');
    const rsvp = all.filter(r => r.source !== 'batch'), pass = all.filter(r => r.source === 'batch');
    const pr = rsvp.reduce((s, g) => s + party(g), 0), pc = pass.reduce((s, g) => s + party(g), 0);
    const rn = new Set(rsvp.map(g => low(g.name)));
    let pl = 0;
    if (ls('hall-sheet-on-v1-' + ev.id) === 'yes') pl = sheetPeople - [...sheetNames].filter(n => rn.has(n)).length;
    pl = Math.max(0, pl);
    const total = pr + pc + pl, key = 'party-size-v1-' + ev.id, target = +ls(key) || 0;
    const left = target ? target - total : null;
    const row = (name, n, note) => `<tr><td><b>${name}</b></td><td>${n}</td><td class="muted">${note}</td></tr>`;
    box.innerHTML = `<h3>Guests: party size and where they come from</h3>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:14px">
        <label class="muted">Expected party size (e.g. 100, 200, 300)<input class="in" id="otTarget" type="number" min="0" max="5000" value="${target || ''}" placeholder="Type a number" style="width:200px;margin-top:4px"></label>
        <div class="c hl" style="min-width:150px"><small>Total guests</small><b>${total}</b><span>all categories</span></div>
        <div class="c" style="min-width:150px"><small>${left === null ? 'Remaining' : left >= 0 ? 'Still to come' : 'Over by'}</small><b style="color:${left !== null && left < 0 ? 'var(--bad)' : 'inherit'}">${left === null ? '-' : Math.abs(left)}</b><span>${left === null ? 'set a party size' : 'of ' + target}</span></div>
        <div class="c" style="min-width:150px"><small>Seats available</small><b>${seatsTotal}</b><span>${seatsTotal - total >= 0 ? (seatsTotal - total) + ' free' : 'short by ' + (total - seatsTotal)}</span></div></div>
      <div class="tw"><table style="min-width:0"><thead><tr><th>Source</th><th>Guests</th><th>Detail</th></tr></thead><tbody>
        ${row('RSVP guests', pr, rsvp.length + ' passes (with plus-ones)')}
        ${row('Table gate passes', pc, pass.length + ' cards')}
        ${row('Celebrant\'s guest list', pl, ls('hall-sheet-on-v1-' + ev.id) === 'yes' ? 'typed by the celebrant' : 'switched off')}
        <tr><td><b>Total</b></td><td><b>${total}</b></td><td class="muted">${target ? Math.round(total / target * 100) + '% of ' + target : ''}</td></tr></tbody></table></div>
      <p class="muted" style="margin-top:8px">Declined guests are not counted. A name on both the RSVP list and the celebrant's list is counted once.</p>`;
    const inp = $('#otTarget', box);
    inp.onchange = () => { try { localStorage.setItem(key, String(Math.max(0, Math.floor(+inp.value) || 0))); } catch (e) { /* blocked */ } paint(); };
  }

  if (typeof window.render === 'function') {
    const base = window.render;
    window.render = function () { base.apply(this, arguments); if (!/INPUT/.test((document.activeElement || {}).tagName || '')) paint(); };
  }
  const sel = document.getElementById('evSel'); if (sel) sel.addEventListener('change', () => { sheetPeople = 0; sheetNames = new Set(); setTimeout(pull, 400); });
  setTimeout(pull, 2000); setInterval(() => { if (!document.hidden) pull(); }, 30000);
})();
