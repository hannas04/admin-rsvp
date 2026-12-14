/* online-module.js : shows how many people have the dashboard open right now */
(function () {
  'use strict';
  const evbar = document.querySelector('.evbar');
  if (!evbar || typeof sb === 'undefined') return;

  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'tab-' + Math.random().toString(36).slice(2, 10);
  const started = Date.now();
  let ch = null, user = null, state = {}, starting = false;

  /* the chip */
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:relative';
  wrap.innerHTML = '<button type="button" class="btn btn-line btn-sm" id="onBtn">● 0 online</button>' +
    '<div id="onBox" hidden style="position:absolute;top:110%;left:0;z-index:200;width:min(340px,85vw);background:var(--card);border:1px solid var(--hair);border-radius:12px;padding:12px;box-shadow:0 20px 40px -20px rgba(0,0,0,.4)"></div>';
  const right = evbar.querySelector(':scope > .x-right');
  right ? evbar.insertBefore(wrap, right) : evbar.appendChild(wrap);
  const btn = wrap.querySelector('#onBtn'), box = wrap.querySelector('#onBox');
  btn.onclick = () => { box.hidden = !box.hidden; };
  document.addEventListener('click', e => { if (!wrap.contains(e.target)) box.hidden = true; });

  /* the tab's own words only, without the badge number or "!" */
  const tabName = () => {
    const on = document.querySelector('.nav.on');
    return on ? [...on.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() : '';
  };
  const info = () => ({
    uid: user.id, email: user.email,
    event: (typeof EV !== 'undefined' && EV) ? EV.title : '',
    tab: tabName(), since: started
  });
  const track = () => { if (ch && user) Promise.resolve(ch.track(info())).catch(() => {}); };

  function paint() {
    const list = [];
    Object.values(state).forEach(metas => { if (metas.length) list.push(metas[metas.length - 1]); });   // one row per open tab
    const people = new Set(list.map(m => m.uid)).size;
    btn.textContent = '● ' + people + ' online';
    btn.title = people + ' people, ' + list.length + ' open tabs or devices';
    list.sort((a, b) => String(a.email).localeCompare(String(b.email)));
    box.innerHTML = '<b>' + people + (people === 1 ? ' person' : ' people') + ' · ' + list.length + ' tab' + (list.length === 1 ? '' : 's') + ' or device' + (list.length === 1 ? '' : 's') + '</b>' +
      list.map(m => '<div style="padding:7px 0;border-top:1px solid var(--hair);font-size:.74rem;word-break:break-word"><b>' + E(m.email) + '</b><br><span class="muted">' +
        E(m.tab || '') + (m.event ? ' · ' + E(m.event) : '') + ' · since ' +
        E(new Date(m.since).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) + '</span></div>').join('');
  }

  async function start() {
    if (ch || starting) return false;
    starting = true;
    try {
      const { data } = await sb.auth.getSession();
      if (!data || !data.session) return false;
      user = data.session.user;
      ch = sb.channel('dashboard-online', { config: { presence: { key: KEY } } });
      ch.on('presence', { event: 'sync' }, () => { state = ch.presenceState(); paint(); });
      ch.subscribe(status => { if (status === 'SUBSCRIBED') track(); });
      setInterval(track, 60000);   // keeps the entry fresh
      /* listen on the page, so tabs added by modules loaded later are counted too */
      document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.nav')) setTimeout(track, 100); });
      const sel = document.getElementById('evSel');
      if (sel) sel.addEventListener('change', () => setTimeout(track, 300));
      return true;
    } catch (e) { return false; }
    finally { starting = false; }
  }

  /* start once the dashboard is open and signed in; keep trying until it works */
  const wait = setInterval(async () => {
    const app = document.getElementById('app');
    if (app && app.style.display === 'block' && !(typeof OFFLINE !== 'undefined' && OFFLINE) && await start()) clearInterval(wait);
  }, 1500);
})();