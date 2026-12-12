/* online-module.js : shows how many people have the dashboard open right now */
(function () {
  'use strict';
  const evbar = document.querySelector('.evbar');
  if (!evbar || typeof sb === 'undefined') return;

  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'tab-' + Math.random().toString(36).slice(2, 10);
  const started = Date.now();
  let ch = null, user = null, state = {}, timer = 0;

  /* the chip */
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:relative';
  wrap.innerHTML = '<button type="button" class="btn btn-line btn-sm" id="onBtn">\u25CF 0 online</button>' +
    '<div id="onBox" hidden style="position:absolute;top:110%;right:0;z-index:200;width:min(340px,90vw);background:var(--card);border:1px solid var(--hair);border-radius:12px;padding:12px;box-shadow:0 20px 40px -20px rgba(0,0,0,.4)"></div>';
  const right = evbar.querySelector('.x-right');
  right ? evbar.insertBefore(wrap, right) : evbar.appendChild(wrap);
  const btn = wrap.querySelector('#onBtn'), box = wrap.querySelector('#onBox');
  btn.onclick = () => { box.hidden = !box.hidden; };
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) box.hidden = true; });

  const info = () => {
    const on = document.querySelector('.nav.on');
    return {
      uid: user.id, email: user.email,
      event: (typeof EV !== 'undefined' && EV) ? EV.title : '',
      tab: on ? on.textContent.replace(/\d+\s*$/, '').trim() : '',
      since: started
    };
  };
  const track = () => { if (ch && user) ch.track(info()).catch(() => {}); };

  function paint() {
    const list = [];
    Object.values(state).forEach(metas => metas.forEach(m => list.push(m)));
    const people = new Set(list.map(m => m.uid)).size;
    btn.textContent = '\u25CF ' + people + ' online';
    btn.title = people + ' people, ' + list.length + ' open tabs or devices';
    list.sort((a, b) => String(a.email).localeCompare(String(b.email)));
    box.innerHTML = '<b>' + people + ' people \u00b7 ' + list.length + ' tab' + (list.length === 1 ? '' : 's') + ' or device' + (list.length === 1 ? '' : 's') + '</b>' +
      list.map(m => '<div style="padding:7px 0;border-top:1px solid var(--hair);font-size:.74rem"><b>' + E(m.email) + '</b><br><span class="muted">' +
        E(m.tab || '') + (m.event ? ' \u00b7 ' + E(m.event) : '') + ' \u00b7 since ' +
        new Date(m.since).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</span></div>').join('');
  }

  async function start() {
    if (ch) return;
    const { data } = await sb.auth.getSession();
    if (!data || !data.session) return;
    user = data.session.user;
    ch = sb.channel('dashboard-online', { config: { presence: { key: KEY } } });
    ch.on('presence', { event: 'sync' }, () => { state = ch.presenceState(); paint(); });
    ch.subscribe(status => { if (status === 'SUBSCRIBED') track(); });
    timer = setInterval(track, 60000);   // keeps the entry fresh
    document.querySelectorAll('.nav').forEach(n => n.addEventListener('click', () => setTimeout(track, 100)));
    const sel = document.getElementById('evSel');
    if (sel) sel.addEventListener('change', () => setTimeout(track, 300));
  }

  /* start once the dashboard is open and signed in */
  const wait = setInterval(() => {
    const app = document.getElementById('app');
    if (app && app.style.display === 'block' && !(typeof OFFLINE !== 'undefined' && OFFLINE)) { clearInterval(wait); start(); }
  }, 1500);
})();