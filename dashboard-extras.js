/* dashboard-extras.js
   Adds two things to the admin dashboard:

   1. NOTIFICATIONS
      - a bell (top right) with the number of unread entries
      - an "Alerts" tab: every RSVP, order, payment and gate check-in, newest first, unread highlighted
      - a banner on Overview ("3 new entries") and the count in the browser tab title
      - live pop-ups + a soft chime the moment a new RSVP / order / payment / check-in arrives

   2. START AFRESH
      - a button next to the event picker that clears the activity of the CURRENT event only
        (guests, printed cards, orders, check-ins, seating tables, saved invoices - you choose)
      - you can download a backup first, and must type the site code to confirm
      - uses the database function in reset-event.sql when it exists, otherwise falls back to what
        your account is allowed to delete from the browser

   Add this line next to the other <script> lines at the bottom of the page (after seating-module.js):
       <script src="dashboard-extras.js"></script>
*/
(function () {
  const sidebar = document.querySelector('.side');
  const main = document.querySelector('.main');
  const evbar = document.querySelector('.evbar');
  if (!sidebar || !main || !evbar) return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { if (typeof toast === 'function') toast(t); };
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } }
  };
  const evId = () => (typeof EV !== 'undefined' && EV ? String(EV.id) : null);
  const rows = () => (typeof R !== 'undefined' && Array.isArray(R) ? R : []);
  const aso = () => typeof asoOn !== 'function' || asoOn();
  const orders = () => (aso() && typeof O !== 'undefined' && Array.isArray(O) ? O : []);
  const money = n => '₦' + Math.round(+n || 0).toLocaleString('en-NG');
  const yardsOf = o => (o.items || []).reduce((a, i) => a + (+i.yards || 0), 0);
  const when = t => {
    const d = new Date(t), m = Math.floor((Date.now() - d) / 6e4);
    if (isNaN(d)) return '';
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 1440) return Math.floor(m / 60) + ' hr ago';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };
  const ts = t => new Date(t).getTime() || 0;

  /* ================================================================== styles */
  const st = document.createElement('style');
  st.textContent = `
  .evbar .x-right{margin-left:auto;display:flex;gap:10px;align-items:center}
  .btn-danger{border:1px solid var(--bad);color:var(--bad)}
  .btn-danger:hover{background:var(--bad);color:#fff}
  .bell{position:relative;width:42px;height:42px;border-radius:50%;border:1px solid var(--hair);background:var(--card);display:grid;place-items:center;color:var(--ink);flex:none}
  .bell svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:1.7;transform-origin:50% 12%}
  .bell b{position:absolute;top:-5px;right:-5px;min-width:19px;height:19px;padding:0 5px;border-radius:10px;background:var(--acc);color:#fff;font-size:.6rem;font-weight:600;display:grid;place-items:center;border:2px solid var(--bg)}
  .bell.has{border-color:var(--acc);color:var(--acc)}
  .bell.ring svg{animation:xring .9s ease}
  @keyframes xring{15%{transform:rotate(15deg)}30%{transform:rotate(-13deg)}45%{transform:rotate(9deg)}60%{transform:rotate(-6deg)}75%{transform:rotate(3deg)}}
  .al-banner{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;justify-content:space-between;margin-bottom:18px;padding:14px 18px;border-radius:14px;background:var(--hi);border:1px solid var(--acc)}
  .al-banner b{color:var(--acc)}
  .al-banner span{font-size:.8rem}
  .al-tools{display:flex;flex-wrap:wrap;gap:8px}
  .al-fil{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
  .al-f{padding:.45em 1em;border-radius:999px;border:1px solid var(--hair);font-size:.58rem;letter-spacing:.1em;text-transform:uppercase;background:var(--card)}
  .al-f.on{background:var(--acc);border-color:var(--acc);color:#fff}
  .al-f i{font-style:normal;opacity:.75;margin-left:4px}
  .al-list{list-style:none;display:grid;gap:8px}
  .al{display:grid;grid-template-columns:40px 1fr auto;gap:12px;align-items:center;padding:12px 14px;border:1px solid var(--hair);border-radius:12px;background:var(--card);cursor:pointer;transition:border-color .2s,transform .2s}
  .al:hover{border-color:var(--acc);transform:translateY(-1px)}
  .al.new{border-color:var(--acc);background:linear-gradient(90deg,var(--hi),var(--card) 55%)}
  .al-ic{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--hi);color:var(--acc)}
  .al-ic svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.7}
  .al-ic.ok{background:rgba(31,157,107,.15);color:var(--ok)}
  .al-ic.bad{background:rgba(209,46,95,.15);color:var(--bad)}
  .al-ic.warn{background:rgba(217,138,28,.18);color:var(--warn)}
  .al-b{min-width:0;font-size:.84rem}
  .al-b small{display:block;color:var(--soft);font-size:.66rem;margin-top:1px}
  .al-dot{width:10px;height:10px;border-radius:50%;background:var(--acc);box-shadow:0 0 0 4px var(--hi)}
  .al:not(.new) .al-dot{visibility:hidden}
  .al-empty{text-align:center;padding:46px 20px;color:var(--soft);border:1px dashed var(--hair);border-radius:14px}
  .al-more{margin:14px auto 0;display:flex}
  .np-wrap{position:fixed;top:14px;right:14px;z-index:350;display:grid;gap:10px;width:min(370px,calc(100vw - 28px));pointer-events:none}
  .np{pointer-events:auto;display:grid;grid-template-columns:38px 1fr auto;gap:12px;align-items:center;padding:13px 14px;border-radius:14px;background:var(--card);color:var(--ink);border:1px solid var(--acc);box-shadow:0 20px 40px -18px rgba(143,31,76,.55);cursor:pointer;animation:npin .45s cubic-bezier(.22,.8,.2,1)}
  .np.out{opacity:0;transform:translateX(30px);transition:all .35s}
  @keyframes npin{from{opacity:0;transform:translateX(40px)}}
  .np .al-ic{width:38px;height:38px}
  .np b{display:block;font-size:.84rem}.np span{font-size:.74rem;color:var(--soft)}
  .np button{font-size:1.2rem;line-height:1;color:var(--soft);padding:4px 6px}
  @media(max-width:820px){.np-wrap{top:10px;right:10px;left:10px;width:auto}.evbar .x-right{width:100%;margin-left:0}.evbar .x-right .bell{margin-left:auto}}
  #rsDlg .rs-counts{display:flex;flex-wrap:wrap;gap:8px}
  #rsDlg .rs-counts span{padding:.3em .9em;border-radius:999px;background:var(--hi);font-size:.68rem}
  #rsDlg .rs-warn{padding:12px 14px;border-radius:10px;background:rgba(209,46,95,.1);color:var(--bad);font-size:.78rem}
  #rsDlg .rs-opt{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--hair);border-radius:10px;cursor:pointer}
  #rsDlg .rs-opt input{margin-top:3px;accent-color:var(--acc)}
  #rsDlg .rs-opt small{display:block;color:var(--soft);font-size:.68rem}
  #rsDlg .rs-opt[hidden]{display:none}
  #rsDlg .rs-msg{min-height:1.2em;font-size:.76rem}
  `;
  document.head.appendChild(st);

  /* ================================================================== icons */
  const ICON = {
    bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    rsvp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg>',
    decl: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></svg>',
    order: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
    pay: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/></svg>',
    gate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>'
  };

  /* ================================================================== nav, bell, section */
  const navBtn = document.createElement('button');
  navBtn.className = 'nav';
  navBtn.id = 'navAlerts';
  navBtn.innerHTML = ICON.bell + 'Alerts <b id="nA" hidden>0</b>';
  const before = sidebar.querySelector('.nav[data-v="invoices"]') || sidebar.querySelector('#out');
  sidebar.insertBefore(navBtn, before);

  const right = document.createElement('div');
  right.className = 'x-right';
  right.innerHTML = `
    <button class="btn btn-danger btn-sm" id="rsBtn" type="button" title="Clear this event's activity and begin again">Start afresh</button>
    <button class="bell" id="bellBtn" type="button" aria-label="Notifications">${ICON.bell}<b id="bellN" hidden>0</b></button>`;
  evbar.appendChild(right);

  const sec = document.createElement('section');
  sec.id = 'v-alerts';
  sec.hidden = true;
  sec.innerHTML = `
    <div class="bar"><div><h2>Notifications</h2><span class="muted" id="alSub"></span></div>
      <div class="al-tools">
        <button class="btn btn-acc btn-sm" id="alAll" type="button">Mark all read</button>
        <button class="btn btn-line btn-sm" id="alSnd" type="button">Sound: on</button>
        <button class="btn btn-line btn-sm" id="alPerm" type="button" hidden>Alerts on this device</button>
      </div></div>
    <div class="al-fil" id="alFil"></div>
    <ul class="al-list" id="alList"></ul>
    <button class="btn btn-line btn-sm al-more" id="alMore" type="button" hidden>Show more</button>`;
  main.appendChild(sec);

  const banner = document.createElement('div');
  banner.className = 'al-banner';
  banner.id = 'alBanner';
  banner.hidden = true;
  const ov = $('#v-overview');
  if (ov) { const bar = ov.querySelector('.bar'); bar ? bar.after(banner) : ov.prepend(banner); }

  const pops = document.createElement('div');
  pops.className = 'np-wrap';
  pops.setAttribute('aria-live', 'polite');
  document.body.appendChild(pops);

  function openAlerts() {
    $$('.nav').forEach(x => x.classList.toggle('on', x === navBtn));
    main.querySelectorAll(':scope > section').forEach(s => { s.hidden = s !== sec; });
    if (typeof stopCam === 'function') stopCam();
    paint();
  }
  function goTab(tab) {
    const b = $('.nav[data-v="' + tab + '"]');
    if (b) b.click();
  }
  navBtn.addEventListener('click', openAlerts);
  $('#bellBtn').addEventListener('click', openAlerts);
  $$('.nav[data-v]').forEach(b => b.addEventListener('click', () => { sec.hidden = true; }));
  window.paintAlerts = () => { try { paint(); } catch (e) { /* ignore */ } };

  /* ================================================================== what counts as a notification */
  const FIL_ALL = [['all', 'All'], ['unread', 'Unread'], ['rsvp', 'RSVPs'], ['order', 'Orders'], ['gate', 'Gate']];
  let filter = 'all', shown = 40;

  function items() {
    const out = [];
    rows().forEach(r => {
      if (r.source !== 'batch') {
        const yes = r.status === 'attending';
        out.push({
          id: 'r:' + r.id, type: 'rsvp', tab: 'rsvps', t: r.created_at,
          icon: yes ? ICON.rsvp : ICON.decl, tone: yes ? 'ok' : 'bad',
          title: r.name, text: yes ? 'will attend' + (r.plus_ones ? ' (+' + r.plus_ones + ')' : '') : 'respectfully declined'
        });
      }
      if (r.checked_in && r.checked_in_at) {
        out.push({
          id: 'c:' + r.id + ':' + r.checked_in_at, type: 'gate', tab: 'gate', t: r.checked_in_at,
          icon: ICON.gate, tone: 'ok', title: r.name, text: 'checked in at the gate'
        });
      }
    });
    orders().forEach(o => {
      const pill = o.payment_status ? ' · ' + o.payment_status : '';
      out.push({
        id: 'o:' + o.id, type: 'order', tab: 'orders', t: o.created_at, icon: ICON.order,
        tone: o.payment_status === 'paid' ? 'ok' : o.payment_status === 'failed' ? 'bad' : 'warn',
        title: o.name, text: 'ordered ' + yardsOf(o) + ' yards · ' + money(o.total) + pill
      });
      const pt = o.paid_at;
      if (o.payment_status === 'paid' && pt && Math.abs(ts(pt) - ts(o.created_at)) > 5000) {
        out.push({ id: 'p:' + o.id, type: 'order', tab: 'orders', t: pt, icon: ICON.pay, tone: 'ok', title: o.name, text: 'payment received · ' + money(o.total) });
      }
    });
    return out.sort((a, b) => ts(b.t) - ts(a.t));
  }

  /* ---- read / unread (remembered per event, in this browser) ---- */
  let readSet = null, readEv = null;
  const rk = () => 'alerts-read-v1-' + evId();
  function reads() {
    const id = evId();
    if (readSet && readEv === id) return readSet;
    readEv = id;
    try { readSet = new Set(JSON.parse(LS.get(rk()) || '[]')); } catch (e) { readSet = new Set(); }
    return readSet;
  }
  function saveReads() { LS.set(rk(), JSON.stringify([...reads()].slice(-4000))); }
  function markRead(ids) { const s = reads(); ids.forEach(i => s.add(i)); saveReads(); paint(); }

  /* ================================================================== painting */
  function paint() {
    if (!evId()) return;
    const all = items(), rs = reads(), unread = all.filter(i => !rs.has(i.id)), n = unread.length;

    const bell = $('#bellN'), nav = $('#nA');
    bell.hidden = nav.hidden = n === 0;
    bell.textContent = nav.textContent = n > 99 ? '99+' : n;
    $('#bellBtn').classList.toggle('has', n > 0);
    $('#bellBtn').title = n ? n + ' unread' : 'No new notifications';

    const base = document.title.replace(/^\(\d+\+?\)\s*/, '');
    document.title = n ? '(' + (n > 99 ? '99+' : n) + ') ' + base : base;

    const nr = unread.filter(i => i.type === 'rsvp').length, no = unread.filter(i => i.type === 'order').length, ng = unread.filter(i => i.type === 'gate').length;
    banner.hidden = n === 0;
    if (n) {
      const bits = [nr && nr + ' RSVP' + (nr > 1 ? 's' : ''), no && no + ' order' + (no > 1 ? 's' : ''), ng && ng + ' check-in' + (ng > 1 ? 's' : '')].filter(Boolean).join(' · ');
      banner.innerHTML = '<span><b>' + n + ' new ' + (n === 1 ? 'entry' : 'entries') + '</b> — ' + E(bits) + '</span><button class="btn btn-acc btn-sm" type="button" id="alOpen">See notifications</button>';
      $('#alOpen').onclick = openAlerts;
    }

    if (sec.hidden) return;
    $('#alSub').textContent = all.length ? all.length + ' in total · ' + n + ' unread' : '';
    $('#alAll').disabled = n === 0;
    $('#alSnd').textContent = 'Sound: ' + (LS.get('alerts-sound') === 'off' ? 'off' : 'on');
    $('#alPerm').hidden = !('Notification' in window) || Notification.permission !== 'default';

    const cnt = { all: all.length, unread: n, rsvp: all.filter(i => i.type === 'rsvp').length, order: all.filter(i => i.type === 'order').length, gate: all.filter(i => i.type === 'gate').length };
    if (!aso() && filter === 'order') filter = 'all';
    $('#alFil').innerHTML = FIL_ALL.filter(([k]) => k !== 'order' || aso()).map(([k, l]) => '<button type="button" class="al-f' + (filter === k ? ' on' : '') + '" data-f="' + k + '">' + l + '<i>' + cnt[k] + '</i></button>').join('');

    let list = all;
    if (filter === 'unread') list = unread; else if (filter !== 'all') list = all.filter(i => i.type === filter);
    const slice = list.slice(0, shown);
    $('#alList').innerHTML = slice.length ? slice.map(i => {
      const isNew = !rs.has(i.id);
      return '<li class="al' + (isNew ? ' new' : '') + '" data-id="' + E(i.id) + '" data-tab="' + i.tab + '" tabindex="0"><span class="al-ic ' + i.tone + '">' + i.icon + '</span>' +
        '<div class="al-b"><b>' + E(i.title) + '</b> ' + E(i.text) + '<small>' + E(when(i.t)) + '</small></div><span class="al-dot" title="Unread"></span></li>';
    }).join('') : '<li class="al-empty">' + (filter === 'unread' ? 'You are all caught up. ✨' : 'Nothing here yet. New RSVPs, orders and check-ins will show up as they happen.') + '</li>';
    $('#alMore').hidden = list.length <= shown;
  }

  $('#alFil').addEventListener('click', e => { const k = e.target.closest('[data-f]'); if (k) { filter = k.dataset.f; shown = 40; paint(); } });
  $('#alMore').addEventListener('click', () => { shown += 60; paint(); });
  $('#alAll').addEventListener('click', () => { markRead(items().map(i => i.id)); say('All notifications marked as read'); });
  $('#alSnd').addEventListener('click', () => { LS.set('alerts-sound', LS.get('alerts-sound') === 'off' ? 'on' : 'off'); if (LS.get('alerts-sound') !== 'off') chime(); paint(); });
  $('#alPerm').addEventListener('click', async () => { try { await Notification.requestPermission(); } catch (e) { /* ignore */ } paint(); });
  function openItem(li) {
    if (!li || !li.dataset.id) return;
    markRead([li.dataset.id]);
    goTab(li.dataset.tab);
  }
  $('#alList').addEventListener('click', e => openItem(e.target.closest('.al')));
  $('#alList').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openItem(e.target.closest('.al')); } });

  /* ================================================================== live pop-ups */
  function chime() {
    if (LS.get('alerts-sound') === 'off') return;
    try {
      const a = chime.ctx || (chime.ctx = new (window.AudioContext || window.webkitAudioContext)());
      if (a.state === 'suspended') a.resume();
      const t = a.currentTime;
      [[784, 0], [1175, .13], [1568, .26]].forEach(([f, d]) => {
        const o = a.createOscillator(), g = a.createGain();
        o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(a.destination);
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.11, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .45);
        o.start(t + d); o.stop(t + d + .5);
      });
    } catch (e) { /* audio blocked until the first tap on the page */ }
  }
  function pop(p) {
    const el = document.createElement('div');
    el.className = 'np';
    el.innerHTML = '<span class="al-ic ' + (p.tone || '') + '">' + (p.icon || ICON.bell) + '</span><div><b>' + E(p.title) + '</b><span>' + E(p.text) + '</span></div><button type="button" aria-label="Dismiss">×</button>';
    const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 380); };
    el.addEventListener('click', e => { if (e.target.closest('button')) return kill(); openAlerts(); kill(); });
    pops.prepend(el);
    while (pops.children.length > 4) pops.lastChild.remove();
    setTimeout(kill, 9000);
  }
  const seen = new Set();
  let queue = [], qt = 0;
  function enqueue(n) {
    if (seen.has(n.key)) return;
    seen.add(n.key); if (seen.size > 400) seen.delete(seen.values().next().value);
    queue.push(n);
    clearTimeout(qt); qt = setTimeout(flush, 700);        // several arrivals at once become one pop-up
  }
  function flush() {
    const q = queue; queue = [];
    if (!q.length) return;
    if (q.length === 1) pop(q[0]);
    else pop({ title: q.length + ' new entries', text: q.slice(0, 3).map(x => x.name).join(', ') + (q.length > 3 ? ' and more' : ''), icon: ICON.bell });
    chime();
    const b = $('#bellBtn'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring');
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try { new Notification(q.length === 1 ? q[0].title + ' ' + q[0].text : q.length + ' new entries on your dashboard'); } catch (e) { /* ignore */ }
    }
    setTimeout(paint, 2200);                                // the main dashboard reloads its data a moment after a live event
  }

  let ch = null;
  function listen() {
    if (ch || typeof sb === 'undefined' || !evId()) return;
    const mine = row => row && typeof EV !== 'undefined' && EV && String(row.event_id) === String(EV.id);
    ch = sb.channel('extras-alerts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rsvps' }, p => {
        const r = p.new; if (!mine(r) || r.source === 'batch') return;
        const yes = r.status === 'attending';
        enqueue({ key: 'r:' + r.id, name: r.name, title: 'New RSVP', icon: yes ? ICON.rsvp : ICON.decl, tone: yes ? 'ok' : 'bad', text: r.name + (yes ? ' will attend' + (r.plus_ones ? ' (+' + r.plus_ones + ')' : '') : ' declined') });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rsvps' }, p => {
        const r = p.new; if (!mine(r) || !r.checked_in || !r.checked_in_at) return;
        enqueue({ key: 'c:' + r.id + ':' + r.checked_in_at, name: r.name, title: 'Checked in', icon: ICON.gate, tone: 'ok', text: r.name + ' arrived at the gate' });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, p => {
        const o = p.new; if (!mine(o) || !aso()) return;
        enqueue({ key: 'o:' + o.id, name: o.name, title: 'New Aso Ebi order', icon: ICON.order, tone: 'warn', text: o.name + ' · ' + yardsOf(o) + ' yards · ' + money(o.total) });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, p => {
        const o = p.new; if (!mine(o) || !aso() || o.payment_status !== 'paid') return;
        const known = orders().find(x => String(x.id) === String(o.id));
        if (known && known.payment_status === 'paid') return;   // already paid before, this is just a status change
        enqueue({ key: 'p:' + o.id, name: o.name, title: 'Payment received', icon: ICON.pay, tone: 'ok', text: o.name + ' paid ' + money(o.total) });
      })
      .subscribe();
  }

  /* ================================================================== START AFRESH */
  const dlg = document.createElement('dialog');
  dlg.id = 'rsDlg';
  dlg.innerHTML = `
    <div class="dh"><span id="rsT">Start afresh</span><button type="button" id="rsX" aria-label="Close" style="font-size:1.5rem">×</button></div>
    <div class="db">
      <p class="muted">This clears the activity of <b id="rsEv"></b> so you can begin again. The event itself (name, date, site code) stays.</p>
      <div class="rs-counts" id="rsCounts"></div>
      <div class="muted" style="font-weight:600;letter-spacing:.14em;text-transform:uppercase;font-size:.58rem">Choose what to clear</div>
      <label class="rs-opt"><input type="checkbox" id="rsRsvps" checked><span>RSVPs and guest list<small id="rsRsvpsN"></small></span></label>
      <label class="rs-opt" id="rsCardsW"><input type="checkbox" id="rsCards" checked><span>Printed cards<small id="rsCardsN"></small></span></label>
      <label class="rs-opt"><input type="checkbox" id="rsOrders" checked><span>Aso Ebi orders<small id="rsOrdersN">Includes paid orders, so revenue figures go back to zero.</small></span></label>
      <label class="rs-opt"><input type="checkbox" id="rsGate" checked><span>Gate check-ins<small id="rsGateN">Everyone becomes "not arrived" again.</small></span></label>
      <label class="rs-opt"><input type="checkbox" id="rsSeats" checked><span>Seating tables and settings<small id="rsSeatsN"></small></span></label>
      <label class="rs-opt"><input type="checkbox" id="rsInv"><span>Saved invoices (this browser)<small id="rsInvN"></small></span></label>
      <div class="rs-warn"><b>This cannot be undone.</b> Download a backup first if you may need these records.</div>
      <label class="muted">Type the site code <b id="rsSlug"></b> to confirm<input class="in" id="rsConfirm" autocomplete="off" autocapitalize="off" spellcheck="false" style="margin-top:6px"></label>
      <div class="rs-msg muted" id="rsMsg"></div>
    </div>
    <div class="df">
      <button class="btn btn-danger" type="button" id="rsGo" disabled>Clear selected</button>
      <button class="btn btn-line" type="button" id="rsBackup">Download backup first</button>
      <button class="btn btn-line" type="button" id="rsCancel">Cancel</button>
    </div>`;
  document.body.appendChild(dlg);

  const invKey = () => 'admin-rsvp-invoices-v1-' + evId();
  const invCount = () => { try { const a = JSON.parse(LS.get(invKey()) || '[]'); return Array.isArray(a) ? a.length : 0; } catch (e) { return 0; } };
  let tableCount = null;

  function counts() {
    const all = rows(), guests = all.filter(r => r.source !== 'batch'), cards = all.filter(r => r.source === 'batch');
    return { guests: guests.length, cards: cards.length, orders: orders().length, gate: all.filter(r => r.checked_in).length, inv: invCount() };
  }
  function fillDlg() {
    const c = counts();
    $('#rsEv').textContent = EV ? EV.title : '';
    $('#rsSlug').textContent = EV ? EV.slug : '';
    $('#rsCounts').innerHTML = [c.guests + ' RSVPs', c.cards ? c.cards + ' printed cards' : '', aso() ? c.orders + ' orders' : '', c.gate + ' check-ins'].filter(Boolean).map(t => '<span>' + t + '</span>').join('');
    $('#rsRsvpsN').textContent = c.guests + ' guest' + (c.guests === 1 ? '' : 's') + ', including plus-ones and seat assignments';
    $('#rsCardsW').hidden = !c.cards; $('#rsCardsN').textContent = c.cards + ' cards (card guests and their check-ins)';
    $('#rsOrdersN').textContent = c.orders + ' order' + (c.orders === 1 ? '' : 's') + '. Includes paid orders, so revenue figures go back to zero.';
    $('#rsSeatsN').textContent = tableCount === null ? 'Checking…' : tableCount + ' table' + (tableCount === 1 ? '' : 's') + '. You will be asked about seating again.';
    $('#rsInvN').textContent = c.inv + ' invoice' + (c.inv === 1 ? '' : 's') + ' (kept only on this browser)';
    const ao = aso(); $('#rsOrders').closest('.rs-opt').hidden = !ao; if (!ao) $('#rsOrders').checked = false;
    $('#rsConfirm').value = ''; $('#rsMsg').textContent = ''; $('#rsGo').disabled = true;
  }
  function canGo() {
    const typed = $('#rsConfirm').value.trim().toLowerCase() === String(EV && EV.slug || '').toLowerCase();
    const any = $$('#rsDlg .rs-opt input').some(i => i.checked && !i.closest('.rs-opt').hidden);
    $('#rsGo').disabled = !(typed && any);
  }
  $('#rsConfirm').addEventListener('input', canGo);
  $$('#rsDlg .rs-opt input').forEach(i => i.addEventListener('change', canGo));

  $('#rsBtn').addEventListener('click', async () => {
    if (!EV) return say('Pick an event first.');
    tableCount = null; fillDlg(); dlg.showModal();
    try {
      const { data, error } = await sb.rpc('seating_load', { p_event: evId() });
      tableCount = error || !data ? 0 : (data.tables || []).length;
    } catch (e) { tableCount = 0; }
    fillDlg_seatsOnly();
  });
  function fillDlg_seatsOnly() { $('#rsSeatsN').textContent = tableCount + ' table' + (tableCount === 1 ? '' : 's') + '. You will be asked about seating again.'; }
  $('#rsX').addEventListener('click', () => dlg.close());
  $('#rsCancel').addEventListener('click', () => dlg.close());

  /* backup: every row, not just what the tables are filtered to */
  function downloadCsv(name, head, data) {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1") + '"';
    const t = [head.map(q).join(','), ...data.map(r => r.map(q).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $('#rsBackup').addEventListener('click', () => {
    const slug = EV ? EV.slug : 'event', day = new Date().toISOString().slice(0, 10);
    downloadCsv(slug + '-guests-backup-' + day + '.csv', ['Name', 'Phone', 'Response', 'Plus-ones', 'Source', 'Pass code', 'Checked in', 'Checked in at', 'Date'],
      rows().map(r => [r.name, r.phone, r.status, r.plus_ones, r.source || 'form', r.ticket_code, r.checked_in ? 'yes' : '', r.checked_in_at || '', r.created_at]));
    setTimeout(() => downloadCsv(slug + '-orders-backup-' + day + '.csv', ['Reference', 'Name', 'Phone', 'Email', 'Address', 'Items', 'Total', 'Payment', 'Status', 'Date'],
      orders().map(o => [o.reference, o.name, o.phone, o.email, [o.address, o.city, o.state].filter(Boolean).join(', '), (o.items || []).map(i => i.item + ' x ' + i.yards + 'yd').join('; '), o.total, o.payment_status, o.order_status, o.created_at])), 400);
    $('#rsMsg').textContent = 'Backup downloaded (two CSV files).';
  });

  const missingFn = e => e && /function|does not exist|schema cache|Could not find/i.test(e.message || '');

  $('#rsGo').addEventListener('click', async () => {
    if (!EV) return;
    const id = EV.id, want = {
      rsvps: $('#rsRsvps').checked, cards: !$('#rsCardsW').hidden && $('#rsCards').checked,
      orders: $('#rsOrders').checked, gate: $('#rsGate').checked, seats: $('#rsSeats').checked, inv: $('#rsInv').checked
    };
    const go = $('#rsGo'); go.disabled = true; $('#rsMsg').textContent = 'Clearing… please wait.';
    const done = [], problems = [];
    try {
      /* 1) database: one function does it all in one go (reset-event.sql) */
      let used = false;
      if (want.rsvps || want.cards || want.orders || want.gate) {
        const { data, error } = await sb.rpc('event_reset', { p_event: id, p_rsvps: want.rsvps, p_cards: want.cards, p_orders: want.orders, p_checkins: want.gate });
        if (!error) {
          used = true;
          if (want.rsvps) done.push((data && data.rsvps != null ? data.rsvps : 0) + ' RSVPs');
          if (want.cards) { const k = data && data.cards != null ? data.cards : 0; done.push(k + (k === 1 ? ' card' : ' cards')); }
          if (want.orders) { const k = data && data.orders != null ? data.orders : 0; done.push(k + (k === 1 ? ' order' : ' orders')); }
          if (want.gate) done.push('check-ins');
        } else if (!missingFn(error)) {
          throw error;
        }
      }
      /* 2) fallback when reset-event.sql has not been run: do what this account is allowed to do */
      if (!used && (want.rsvps || want.cards || want.orders || want.gate)) {
        if (want.rsvps || want.cards) {
          let q = sb.from('rsvps').delete().eq('event_id', id);
          if (want.rsvps && !want.cards) q = q.or('source.is.null,source.neq.batch');
          else if (want.cards && !want.rsvps) q = q.eq('source', 'batch');
          const { error } = await q;
          error ? problems.push('guests: ' + error.message) : done.push('guests' + (want.cards ? ' and cards' : ''));
        }
        if (want.gate) {
          const { error } = await sb.from('rsvps').update({ checked_in: false, checked_in_at: null }).eq('event_id', id).eq('checked_in', true);
          error ? problems.push('check-ins: ' + error.message) : done.push('check-ins');
        }
        if (want.orders) {
          const { error } = await sb.from('orders').delete().eq('event_id', id);
          error ? problems.push('orders could not be cleared from the browser. Run reset-event.sql in Supabase, then try again') : done.push('orders');
        }
      }
      /* 3) seating */
      if (want.seats && typeof window.seatingReset === 'function') {
        const r = await window.seatingReset();
        { const k = r && r.tables || 0; done.push(k + (k === 1 ? ' table' : ' tables')); }
      }
      /* 4) this browser only */
      if (want.inv) { LS.del(invKey()); done.push('invoices'); }
      LS.del('alerts-read-v1-' + id); readSet = null; seen.clear();
    } catch (e) {
      problems.push(e && e.message ? e.message : 'unexpected error');
    }
    try { if (typeof load === 'function') await load(); } catch (e) { /* load shows its own message */ }
    if (typeof render === 'function') render();
    if (typeof renderInvoices === 'function') renderInvoices();
    if (typeof window.refreshPrintBatches === 'function') window.refreshPrintBatches();
    paint();
    if (problems.length) {
      $('#rsMsg').textContent = 'Some things were not cleared: ' + problems.join(' | ');
      say('Cleared with problems. See the message in the box.');
      go.disabled = false;
    } else {
      dlg.close();
      say('Fresh start! Cleared: ' + done.join(', '));
    }
  });

  /* ================================================================== keep in step with the dashboard */
  let hooked = false;
  function hook() {
    if (hooked) return;
    hooked = true;
    if (typeof render === 'function') {
      const origRender = window.render;
      window.render = function () {
        origRender();
        listen();
        paint();
      };
    }
    $('#evSel') && $('#evSel').addEventListener('change', () => { readSet = null; queue = []; seen.clear(); });
  }
  if (typeof render === 'function') hook(); else document.addEventListener('DOMContentLoaded', hook);
})();