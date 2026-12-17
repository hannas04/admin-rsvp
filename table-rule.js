/* table-rule.js : ONE rule for the whole event: total guests + seats at each table.
   Set it on Overview. Seating, Table names, Table cards and the celebrant's form (Hall map) all follow it.
   Load it right AFTER the main <script> and BEFORE every module:
       <script src="table-rule.js?v=1"></script> */
(function () {
  'use strict';
  const KIND = 'table-rule';
  const evId = () => (typeof EV !== 'undefined' && EV ? String(EV.id) : '');
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const totalKey = id => 'party-size-v1-' + id, perKey = id => 'table-seats-v1-' + id;
  const low = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const party = g => 1 + (+g.plus_ones || 0);
  const changed = () => document.dispatchEvent(new CustomEvent('rulechange'));
  let pulled = '', synced = true;

  const total = () => Math.max(0, Math.floor(+get(totalKey(evId())) || 0));
  const per = () => Math.max(0, Math.min(60, Math.floor(+get(perKey(evId())) || 0)));   // 0 = no rule yet
  const wedKey = id => 'wed-rule-v1-' + id;
  const wed = () => { try { const d = JSON.parse(get(wedKey(evId())) || 'null'); return d && d.on ? { on: true, groom: Math.max(0, Math.floor(+d.groom) || 0), bride: Math.max(0, Math.floor(+d.bride) || 0) } : { on: false, groom: 0, bride: 0 }; } catch (e) { return { on: false, groom: 0, bride: 0 }; } };
  const sideNeeded = s => { const w = wed(), n = s === 'groom' ? w.groom : s === 'bride' ? w.bride : 0; return n && per() ? Math.ceil(n / per()) : 0; };
  const needed = () => (wed().on && wed().groom + wed().bride > 0 && per()
    ? sideNeeded('groom') + sideNeeded('bride')
    : (total() && per() ? Math.ceil(total() / per()) : 0));

  /* passes made from the celebrant's form are saved as cards with an FM- batch name */
  const isFormPass = r => !!r && r.source === 'batch' && /^FM-/.test(String(r.batch_label || ''));
  const passLabel = key => 'FM-' + String(key).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-17);

  /* everyone expected: RSVPs + table cards + the celebrant's names (a name on the RSVP list counts once) */
  function headcount(formGuests) {
    const all = (typeof R !== 'undefined' && Array.isArray(R) ? R : []).filter(r => r.status === 'attending' && !isFormPass(r));
    const rsvpNames = new Set(all.filter(r => r.source !== 'batch').map(r => low(r.name)));
    return all.reduce((s, g) => s + party(g), 0) +
      (formGuests || []).filter(g => String(g.name || '').trim() && !rsvpNames.has(low(g.name))).reduce((s, g) => s + 1 + (+g.plus || 0), 0);
  }

  async function save(t, p, w) {
    const id = evId(); if (!id) return false;
    if (w) {
      const g = Math.max(0, Math.floor(+w.groom) || 0), b = Math.max(0, Math.floor(+w.bride) || 0);
      set(wedKey(id), JSON.stringify(w.on ? { on: true, groom: g, bride: b } : { on: false, groom: 0, bride: 0 }));
      if (w.on && g + b > 0) t = g + b;
    } else if (wed().on && wed().groom + wed().bride > 0) t = wed().groom + wed().bride;
    set(totalKey(id), String(Math.max(0, Math.floor(+t) || 0)));
    set(perKey(id), String(Math.max(0, Math.min(60, Math.floor(+p) || 0))));
    changed();
    try {
      const { error } = await sb.from('event_invoices').upsert({ event_id: EV.id, kind: KIND, data: { total: total(), per: per(), wed: wed() }, updated_at: new Date().toISOString() }, { onConflict: 'event_id,kind' });
      synced = !error;
    } catch (e) { synced = false; }
    changed();
    return synced;
  }
  async function pull() {
    const id = evId(); if (!id || (typeof OFFLINE !== 'undefined' && OFFLINE)) return;
    try {
      const { data, error } = await sb.from('event_invoices').select('data').eq('event_id', EV.id).eq('kind', KIND);
      if (error || evId() !== id) return;
      const d = data && data[0] && data[0].data; if (!d) return;
      const before = total() + '|' + per() + '|' + JSON.stringify(wed());
      set(totalKey(id), String(+d.total || 0)); set(perKey(id), String(+d.per || 0));
      if (d.wed) set(wedKey(id), JSON.stringify(d.wed));
      if (before !== total() + '|' + per() + '|' + JSON.stringify(wed())) changed();
    } catch (e) { /* keep the copy on this device */ }
  }
  setInterval(() => { const id = evId(); if (id && id !== pulled) { pulled = id; pull(); } }, 1500);
  setInterval(() => { if (!document.hidden) pull(); }, 45000);

  const baseRpc = sb.rpc.bind(sb);
  sb.rpc = function (name, args, opts) {
    const adding = name === 'seating_save_table' && !args.p_id ? 1
      : name === 'seating_make_tables' ? Math.max(1, +args.p_count || 1) : 0;
    if (!adding) return baseRpc(name, args, opts);
    const stop = message => ({ data: null, error: { message } });
    return (async () => {
      if (!needed()) await pull();
      if (!needed()) return stop('Set the total guests and seats per table on Overview before creating tables.');
      const { data, error } = await baseRpc('seating_load', { p_event: args.p_event });
      if (error || !data) return stop('Could not check the table limit. Try again.');
      const room = Math.max(0, needed() - (data.tables || []).length);
      if (adding > room) return stop(total() + ' guests need only ' + needed() + ' tables (' + room + ' left to make). Increase the total guests on Overview to add more.');
      const sd = args.p_side;
      if (wed().on && (sd === 'groom' || sd === 'bride') && sideNeeded(sd)) {
        const have = (data.tables || []).filter(t => t.side === sd).length;
        if (adding > Math.max(0, sideNeeded(sd) - have)) return stop('This side needs only ' + sideNeeded(sd) + ' tables for its guests and ' + have + ' already exist. Change the guest numbers on Overview to add more.');
      }
      return baseRpc(name, args, opts);
    })();
  };

  window.RULE = { total, per, needed, wed, sideNeeded, save, pull, isFormPass, passLabel, headcount, synced: () => synced };

/* ===== one shared answer to "is this table groom or bride?" ===== */
(function () {
  'use strict';
  const ok = s => s === 'groom' || s === 'bride';
  const low = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const COLOR = { groom: '#2563eb', bride: '#ec4899' };
  let last = null, lastEv = '';

  const isWed = {};
  const wedding = () => typeof EV !== 'undefined' && EV && isWed[String(EV.id)] === true;
  const rpcNow = sb.rpc.bind(sb);
  sb.rpc = function (name, args, opts) {
    const call = rpcNow(name, args, opts);
    if (name !== 'seating_load') return call;
    return Promise.resolve(call).then(res => {
      if (res && res.data) isWed[String(args.p_event)] = !!(res.data.settings || {}).wedding;
      return res;
    });
  };

  function of(t, doc) {
    if (!t) return '';
    if (ok(t.side)) return t.side;
    if (!wedding()) return '';
    const name = low(t.name || 'Table ' + t.no);
    const cached = typeof EV !== 'undefined' && EV && String(EV.id) === lastEv ? last : null;
    const rows = (((doc || cached) || {}).tables || []).filter(x => ok(x.side));
    const row = rows.find(x => x.tid && String(x.tid) === String(t.id)) || rows.find(x => low(x.name) === name);
    if (row) return row.side;
    const seen = new Set((typeof R !== 'undefined' && Array.isArray(R) ? R : [])
      .filter(g => String(g.table_id) === String(t.id) && g.status === 'attending' && ok(g.side)).map(g => g.side));
    if (seen.size === 1) return [...seen][0];
    const g = /\bgroom/.test(name), b = /\bbride/.test(name);
    return g === b ? '' : g ? 'groom' : 'bride';
  }
  const apply = (list, doc) => (list || []).map(t => {
    const own = t.own !== undefined ? t.own : t.side;
    return Object.assign({}, t, { own, side: of(Object.assign({}, t, { side: own }), doc) });
  });
  async function sheet(ev) {
    try {
      const { data, error } = await sb.rpc('sheet_admin_get', { p_event: ev });
      if (error || !data) return null;
      last = data.doc; lastEv = String(ev);
      return data.doc;
    } catch (e) { return null; }
  }
  const dot = s => ok(s) ? '<span style="display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:middle;background:' + COLOR[s] + '"></span>' : '';
  const save = (ev, t, side) => sb.rpc('seating_save_table', { p_event: ev, p_id: t.id, p_name: t.name || '', p_seats: +t.seats, p_side: side, p_shape: t.shape || 'round' });

  window.SIDES = { COLOR, of, apply, sheet, dot, save };
})();
})();