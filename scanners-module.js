/* scanners-module.js   (Step 2)
   Adds a "Scanners" tab to the admin dashboard:
   - choose how many scanners this event has and name each one
   - every scanner gets its own gate-scanner link (?s=TOKEN) to copy or send on WhatsApp
   - switch a scanner on or off, rename it, delete it
   - set / change ONE password for the event (all scanners use it). It is stored hashed and cannot be read back.
   Needs scanners.sql (Step 1) to be run in Supabase first.

   Add this line just before </body>, after the main dashboard script:
       <script src="scanners-module.js?v=2"></script>
*/
(function () {
  'use strict';

  /* ---------- Hosted scanner page; its login reads the token from ?s= ---------- */
  const SCAN_PAGE = new URL('https://hannas04.github.io/gate-scanner/');

  const side = document.querySelector('.side');
  const main = document.querySelector('.main');
  const out = document.getElementById('out');
  if (!side || !main || !out || typeof sb === 'undefined') return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const evId = () => (typeof EV !== 'undefined' && EV ? String(EV.id) : null);
  const placeholder = /YOUR-/i.test(SCAN_PAGE.href);
  const linkOf = s => {
    const token = typeof s.token === 'string' ? s.token.trim() : '';
    if (!token) throw new Error('No scanner link token was returned. Refresh the scanner list or recreate this scanner.');
    const url = new URL(SCAN_PAGE.href);
    url.searchParams.set('s', token);
    return url.href;
  };
  const pageLabel = SCAN_PAGE.origin + SCAN_PAGE.pathname;

  /* ---------- styles ---------- */
  const st = document.createElement('style');
  st.textContent = `
  #v-scanners .sc-row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
  #v-scanners .sc-row label{flex:1;min-width:160px}
  #v-scanners .sc-names{display:grid;gap:8px;margin:12px 0}
  #v-scanners .sc-act{display:flex;flex-wrap:wrap;gap:6px}
  #v-scanners .sc-warn{padding:12px 14px;border-radius:10px;background:rgba(209,46,95,.1);color:var(--bad);font-size:.78rem;margin-bottom:14px}
  #v-scanners .sc-link{word-break:break-all;font-size:.68rem}
  #v-scanners .sc-note{margin-top:10px}`;
  document.head.appendChild(st);

  /* ---------- nav button + section ---------- */
  const btn = document.createElement('button');
  btn.className = 'nav';
  btn.id = 'navScanners';
  btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3"/></svg>Scanners';
  side.insertBefore(btn, out);

  const sec = document.createElement('section');
  sec.id = 'v-scanners';
  sec.hidden = true;
  sec.innerHTML = `
    <div class="bar"><div><h2>Scanners</h2><span class="muted" id="scEvent"></span></div>
      <button class="btn btn-line btn-sm" id="scRefresh" type="button">Refresh</button></div>
    <div class="sc-warn" id="scSetup" hidden>Open scanners-module.js and set SCAN_PAGE to the address of your hosted gate scanner. Links will not work until you do.</div>
    <p class="muted" id="scMsg" role="status" aria-live="polite" style="margin-bottom:14px;font-weight:600"></p>
    <div class="two">
      <div class="box">
        <h3>1. Scanner password (one for all scanners)</h3>
        <p class="muted" id="scPwState" style="margin-bottom:12px"></p>
        <div class="sc-row">
          <label class="muted">New password (at least 6 characters)
            <input class="in" id="scPw" type="text" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" style="margin-top:6px"></label>
          <button class="btn btn-line" id="scPwSuggest" type="button">Suggest one</button>
          <button class="btn btn-acc" id="scPwSave" type="button">Save password</button>
        </div>
        <p class="muted sc-note">The password is stored scrambled. You cannot read it back later, so write it down. If you forget it, set a new one. Send the password separately from the links.</p>
      </div>
      <div class="box">
        <h3>2. Add scanners</h3>
        <label class="muted">How many scanners (1 to 20)
          <input class="in" id="scCount" type="number" min="1" max="20" value="1" style="margin-top:6px"></label>
        <div class="sc-names" id="scNames"></div>
        <button class="btn btn-acc" id="scCreate" type="button">Create scanners</button>
      </div>
    </div>
    <div class="box" style="margin-top:14px">
      <h3>Scanner links for this event</h3>
      <div class="tw"><table style="min-width:560px"><thead><tr><th>Scanner</th><th>Status</th><th>Link</th><th></th></tr></thead>
        <tbody id="scRows"><tr><td colspan="4" class="empty">Select an event.</td></tr></tbody></table></div>
      <p class="muted sc-note">Anyone with a link AND the password can check guests in. Switch a scanner Off if a phone is lost or the person leaves.</p>
    </div>`;
  main.appendChild(sec);
  if (placeholder) $('#scSetup').hidden = false;

  btn.onclick = () => {
    $$('.nav').forEach(x => x.classList.toggle('on', x === btn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    refresh();
  };
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));

  /* ---------- state ---------- */
  let rows = [], seq = 0, pwSet = null, busy = false;
  const msg = t => { $('#scMsg').textContent = t || ''; };

  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) {
      const m = /function|does not exist|schema cache|Could not find/i.test(error.message || '')
        ? 'Run scanners.sql in Supabase first (Step 1).'
        : (error.message || 'Something went wrong.');
      const e = new Error(m); e.cause = error; throw e;
    }
    return data;
  }

  /* ---------- name fields ---------- */
  let typed = [];
  function renderNameFields() {
    const n = Math.max(1, Math.min(20, Math.floor(+$('#scCount').value) || 1));
    typed = $$('#scNames input').map(i => i.value);
    $('#scNames').innerHTML = Array.from({ length: n }, (_, i) =>
      `<input class="in" maxlength="40" aria-label="Scanner ${i + 1} name" placeholder="Scanner name" value="${E(typed[i] !== undefined ? typed[i] : 'Scanner ' + (rows.length + i + 1))}">`).join('');
  }
  $('#scCount').addEventListener('input', renderNameFields);

  /* ---------- drawing ---------- */
  function paint() {
    $('#scEvent').textContent = EV ? 'For ' + EV.title : '';
    const hasPw = rows.length ? !!rows[0].has_password : pwSet;
    $('#scPwState').textContent = hasPw === true ? '\u2713 A password is set for this event.'
      : hasPw === false ? '\u26A0 No password yet. Scanners cannot sign in until you set one.'
      : 'Set a password before you share any links.';
    $('#scRows').innerHTML = rows.length ? rows.map(s => `<tr>
      <td><b>${E(s.name)}</b></td>
      <td><span class="pill ${s.active ? 'ok' : 'bad'}">${s.active ? 'Active' : 'Off'}</span></td>
      <td class="muted sc-link">${E(pageLabel.replace(/^https?:\/\//, ''))}?s=${E(String(s.token || '').slice(0, 6))}\u2026</td>
      <td><div class="sc-act">
        <button class="btn btn-acc btn-sm" type="button" data-act="copy" data-id="${E(s.id)}"${placeholder ? ' disabled' : ''}>Copy link</button>
        <button class="btn btn-line btn-sm" type="button" data-act="wa" data-id="${E(s.id)}"${placeholder ? ' disabled' : ''}>WhatsApp</button>
        <button class="btn btn-line btn-sm" type="button" data-act="toggle" data-id="${E(s.id)}">${s.active ? 'Switch off' : 'Switch on'}</button>
        <button class="btn btn-line btn-sm" type="button" data-act="rename" data-id="${E(s.id)}">Rename</button>
        <button class="btn btn-line btn-sm" type="button" data-act="delete" data-id="${E(s.id)}">Delete</button>
      </div></td></tr>`).join('')
      : '<tr><td colspan="4" class="empty">No scanners for this event yet. Add some above.</td></tr>';
  }

  async function refresh() {
    if (sec.hidden && refresh.skipHidden) return false;
    if (!evId()) { rows = []; $('#scRows').innerHTML = '<tr><td colspan="4" class="empty">Select an event.</td></tr>'; $('#scEvent').textContent = ''; return false; }
    if (typeof OFFLINE !== 'undefined' && OFFLINE) { msg('Scanner settings need an internet connection.'); return false; }
    const ev = evId(), my = ++seq;
    msg('Loading scanners...');
    try {
      const data = await rpc('scanner_admin_list', { p_event: ev });
      if (my !== seq || evId() !== ev) return false;
      rows = data || [];
      if (!Array.isArray(rows)) throw new Error('The scanner list returned an unexpected response.');
      if (rows.some(s => !s || typeof s.token !== 'string' || !s.token.trim()))
        throw new Error('Scanner records loaded without link tokens. Update scanner_admin_list in Supabase to return each scanner token.');
      msg('');
      renderNameFields();
      paint();
      return true;
    } catch (e) {
      if (my !== seq) return false;
      msg(e.message);
      return false;
    }
  }
  $('#scRefresh').onclick = refresh;
  $('#evSel') && $('#evSel').addEventListener('change', () => { pwSet = null; rows = []; typed = []; $('#scNames').innerHTML = ''; if (!sec.hidden) refresh(); });

  /* ---------- password ---------- */
  $('#scPwSuggest').onclick = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';        // no 0/O/1/I to avoid mistakes when reading it out
    const a = new Uint32Array(8); crypto.getRandomValues(a);
    $('#scPw').value = [...a].map(n => chars[n % chars.length]).join('');
  };
  $('#scPwSave').onclick = async () => {
    if (busy) return;
    if (!evId()) return say('Select an event first.');
    const v = $('#scPw').value;
    if (v.length < 6) return msg('The password must be at least 6 characters.');
    if (rows.length && rows[0].has_password && !confirm('Replace the current scanner password for this event? Scanners will need the new one.')) return;
    busy = true; $('#scPwSave').disabled = true;
    try {
      await rpc('scanner_admin_set_password', { p_event: evId(), p_password: v });
      pwSet = true;
      $('#scPw').value = '';
      if (await refresh()) msg('Password saved. Write it down: it cannot be shown again.');
    } catch (e) { msg(e.message); }
    finally { busy = false; $('#scPwSave').disabled = false; }
  };

  /* ---------- create ---------- */
  $('#scCreate').onclick = async () => {
    if (busy) return;
    if (!evId()) return say('Select an event first.');
    const names = $$('#scNames input').map(i => i.value.trim()).filter(Boolean);
    if (!names.length) return msg('Give each scanner a name.');
    busy = true; $('#scCreate').disabled = true; msg('Creating...');
    try {
      const n = await rpc('scanner_admin_add', { p_event: evId(), p_names: names });
      typed = []; $('#scCount').value = 1; $('#scNames').innerHTML = '';
      if (await refresh()) msg(n + (n === 1 ? ' scanner created.' : ' scanners created.') + ' Copy each link below.');
    } catch (e) { msg(e.message); }
    finally { busy = false; $('#scCreate').disabled = false; }
  };

  /* ---------- row buttons ---------- */
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; }
    catch (e) { window.prompt('Copy this link:', t); return false; }
  }
  $('#scRows').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b || busy) return;
    const s = rows.find(x => String(x.id) === b.dataset.id);
    if (!s) return;
    const act = b.dataset.act;
    if (act === 'copy') {
      try { if (await copyText(linkOf(s))) say('Link copied for ' + s.name); }
      catch (err) { msg(err.message); }
      return;
    }
    if (act === 'wa') {
      try {
        const text = 'Hello, this is your gate scanner link for ' + (EV ? EV.title : 'the event') + ' (' + s.name + '):\n' + linkOf(s) + '\n\nI will send the password separately.';
        window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
      } catch (err) { msg(err.message); }
      return;
    }
    busy = true;
    try {
      if (act === 'toggle') {
        await rpc('scanner_admin_update', { p_id: s.id, p_active: !s.active });
        say(s.name + (s.active ? ' switched off' : ' switched on'));
      } else if (act === 'rename') {
        const v = prompt('New name for this scanner:', s.name);
        if (!v || !v.trim()) { busy = false; return; }
        await rpc('scanner_admin_update', { p_id: s.id, p_name: v.trim() });
      } else if (act === 'delete') {
        if (!confirm('Delete "' + s.name + '"? Its link will stop working for good.')) { busy = false; return; }
        await rpc('scanner_admin_delete', { p_id: s.id });
        say('Scanner deleted');
      }
      busy = false;
      await refresh();
    } catch (err) { msg(err.message); }
    finally { busy = false; }
  });

  renderNameFields();
})();