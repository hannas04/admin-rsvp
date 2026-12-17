/* hall-render.js  (v2)
   ONE shared file: the dashboard (hall-module.js), the guest page (find-seats/index.html) and the
   celebrant's guest sheet (find-seats/list.html) load it. Keep the two copies identical.
   - draws a realistic top-view hall as SVG (all units are metres)
   - finds a walking route from the Entrance to a table around the furniture
   - writes the turn-by-turn steps
   - merges two people's edits to the guest sheet */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(+v)) ? d : +v;
  const col = (v, d) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v || '')) ? v : d;
  const f = n => +n.toFixed(3);

  /* w = width, h = length on the floor, t = height off the floor (metres). blocks = guests walk around it */
  const T = (name, group, label, w, h, t, color, blocks, z, extra) => Object.assign({ name, group, label, w, h, t, color, blocks, z, text: '#ffffff' }, extra || {});
  const TYPES = {
    table:     T('Table', 'Tables', 'Table', 2.2, 2.2, 0.75, '', true, 4),
    entrance:  T('Entrance (guide starts here)', 'Hall', 'ENTRANCE', 2.6, 0.7, 2.4, '#1f9d6b', false, 3),
    exit:      T('Exit', 'Hall', 'EXIT', 2, 0.6, 2.4, '#d12e5f', false, 3),
    wall:      T('Wall / divider', 'Hall', '', 6, 0.3, 2.5, '#5b4a52', true, 3),
    pillar:    T('Pillar', 'Hall', '', 0.8, 0.8, 4, '#d9d4cf', true, 3, { shape: 'ellipse' }),
    restroom:  T('Restrooms', 'Hall', 'RESTROOMS', 3, 2, 2.5, '#9db8d9', false, 2),
    usher:     T('Usher / security desk', 'Hall', 'USHERS', 1.6, 0.7, 0.9, '#5a4632', true, 3),
    stage:     T('Stage', 'Celebration', 'STAGE', 9, 3, 0.6, '#6d4a33', true, 3),
    sofa:      T("Couple's sofa / throne", 'Celebration', '', 2.6, 1, 1.4, '#f4ead8', true, 5),
    backdrop:  T('Backdrop', 'Celebration', '', 5, 0.4, 2.8, '#f3d9e2', true, 5),
    dance:     T('Dance floor', 'Celebration', 'DANCE FLOOR', 6, 6, 0.05, '#2a1f3d', false, 1),
    rug:       T('Red carpet / rug', 'Celebration', '', 2.4, 12, 0.02, '#a3122f', false, 1),
    cake:      T('Cake table', 'Celebration', 'CAKE', 1.4, 1.4, 1.5, '#fbeff3', true, 3, { shape: 'ellipse' }),
    gifts:     T('Gift table', 'Celebration', 'GIFTS', 2, 1, 0.9, '#f7e6c4', true, 3),
    booth:     T('Photo booth', 'Celebration', 'PHOTO', 2, 2, 2.4, '#0f766e', true, 3),
    arch:      T('Flower arch', 'Flowers & decor', '', 3.2, 0.9, 2.6, '#e0567f', false, 6),
    flowers:   T('Flower arrangement', 'Flowers & decor', '', 1.2, 1.2, 1.1, '#e0567f', true, 5, { shape: 'ellipse' }),
    flowerbed: T('Flower border', 'Flowers & decor', '', 4, 0.7, 0.5, '#e0567f', true, 3),
    flowerwall:T('Flower wall', 'Flowers & decor', '', 4, 0.8, 2.4, '#f3a6bd', true, 5),
    plant:     T('Plant', 'Flowers & decor', '', 0.9, 0.9, 1.2, '#2f7d46', true, 3, { shape: 'ellipse' }),
    balloons:  T('Balloons', 'Flowers & decor', '', 1.3, 1.3, 2, '#e8b04b', true, 5, { shape: 'ellipse' }),
    chandelier:T('Chandelier (hangs above)', 'Flowers & decor', '', 2, 2, 3.5, '#ffe9a8', false, 7, { shape: 'ellipse' }),
    lights:    T('String lights (above)', 'Flowers & decor', '', 8, 0.4, 3, '#ffd977', false, 7),
    candles:   T('Candles', 'Flowers & decor', '', 0.8, 0.8, 0.5, '#fff3d6', true, 3, { shape: 'ellipse' }),
    bar:       T('Bar', 'Food & music', 'BAR', 4, 1, 1.1, '#5b3720', true, 3),
    buffet:    T('Buffet', 'Food & music', 'BUFFET', 5, 1.1, 0.9, '#f4efe6', true, 3),
    drinks:    T('Drinks station', 'Food & music', 'DRINKS', 2, 0.9, 1, '#d8ecf2', true, 3),
    dj:        T('DJ booth', 'Food & music', 'DJ', 2.2, 1.1, 1.1, '#1c1c24', true, 3),
    band:      T('Live band', 'Food & music', 'BAND', 4, 2.5, 0.3, '#33262b', true, 3),
    speaker:   T('Speaker', 'Food & music', '', 0.7, 0.7, 1.6, '#17171c', true, 3),
    screen:    T('Screen / TV', 'Food & music', '', 3.5, 0.3, 2.2, '#0b1220', true, 5),
    fountain:  T('Fountain', 'Other', '', 2.4, 2.4, 1.3, '#cfd6dc', true, 3, { shape: 'ellipse' }),
    vip:       T('VIP lounge', 'Other', 'VIP LOUNGE', 5, 3, 0.8, '#4c2a5e', false, 2),
    custom:    T('Your own item', 'Other', 'My item', 2, 1.2, 1, '#8f6b7a', true, 5),
    label:     T('Text label', 'Other', 'Text', 4, 1, 0, '#2a1620', false, 8)
  };
  const SHAPES = ['round', 'square', 'rect', 'head'];
  const FLOWERS = { none: 'No flowers', rose: 'Roses', peony: 'Peonies', hydrangea: 'Hydrangeas', lily: 'Lilies', orchid: 'Orchids', tulip: 'Tulips', sunflower: 'Sunflowers', daisy: 'Daisies', babys: "Baby's breath", mixed: 'Mixed bouquet' };
  const FLOORS = { wood: 'Wooden floor', marble: 'Marble', carpet: 'Carpet', tile: 'Tiles', grass: 'Grass (outdoor)', plain: 'Plain' };
  const CHAIRS = { gold: ['#c9a04e', '#fdf6e3'], white: ['#d8d3cf', '#ffffff'], silver: ['#aab0b8', '#f4f5f7'], wood: ['#7a4b2a', '#e9d3b4'], black: ['#26222a', '#4a4452'], pink: ['#c75b85', '#fbd7e5'] };
  const FLOWERY = ['flowers', 'flowerbed', 'flowerwall', 'arch'];

  function tableSize(shape, seats) {
    seats = Math.max(1, +seats || 8);
    if (shape === 'round') { const d = Math.max(1.4, 0.9 + seats * 0.16); return { w: d, h: d }; }
    if (shape === 'square') { const d = Math.max(1.4, 0.8 + Math.ceil(seats / 4) * 0.7); return { w: d, h: d }; }
    if (shape === 'head') return { w: Math.max(3, seats * 0.7 + 0.4), h: 1 };
    return { w: Math.max(2, Math.ceil(seats / 2) * 0.7 + 0.4), h: 1.2 };
  }

  /* makes any saved layout safe and complete (old v1 layouts load unchanged in position and size) */
  function norm(L) {
    L = L && typeof L === 'object' ? L : {};
    const n = { v: 2, w: clamp(num(L.w, 30), 6, 100), h: clamp(num(L.h, 20), 6, 100), ceil: clamp(num(L.ceil, 4), 2, 20), step: clamp(num(L.step, 0.7), 0.4, 1),
      floor: col(L.floor, '#c9a57b'), floorStyle: FLOORS[L.floorStyle] ? L.floorStyle : 'wood', wall: col(L.wall, '#4a3640'), p1: col(L.p1, '#1a73e8'), p2: col(L.p2, '#7c3aed'),
      chair: CHAIRS[L.chair] ? L.chair : 'gold', cloth: col(L.cloth, '#fffaf5'), flower: FLOWERS[L.flower] ? L.flower : 'rose', fc: col(L.fc, '#e0567f'),
      grid: L.grid === true, snap: L.snap !== false, measure: L.measure === true, groomRight: L.sidesSet ? L.groomRight === true : false, sidesSet: true,
      wed: L.wed === true, groomLabel: String(L.groomLabel || 'Groom').slice(0, 20), brideLabel: String(L.brideLabel || 'Bride').slice(0, 20), items: [] };
    (Array.isArray(L.items) ? L.items : []).slice(0, 400).forEach((r, i) => {
      if (!r || typeof r !== 'object') return;
      const savedType = String(r.type || '');
      const type = Object.prototype.hasOwnProperty.call(TYPES, savedType) ? savedType : 'custom';
      const D = TYPES[type], tb = type === 'table';
      const shape = SHAPES.includes(r.shape) ? r.shape : 'round';
      const seats = clamp(Math.round(num(r.seats, 0)), 0, 60);
      const sz = tb ? tableSize(shape, seats || 8) : { w: D.w, h: D.h };
      n.items.push({
        id: String(r.id || 'i' + i).replace(/[^\w-]/g, '').slice(0, 60) || 'i' + i, type,
        x: clamp(num(r.x, n.w / 2), 0, n.w), y: clamp(num(r.y, n.h / 2), 0, n.h),
        w: clamp(num(r.w, sz.w), 0.2, 100), h: clamp(num(r.h, sz.h), 0.2, 100), t: clamp(num(r.t, D.t), 0, 20),
        rot: num(r.rot, 0) % 360, color: col(r.color, ''), label: String(r.label || '').slice(0, 40),
        tableId: r.tableId !== undefined && r.tableId !== null ? String(r.tableId).slice(0, 60) : '',
        shape: tb ? shape : (r.type === 'custom' && r.shape === 'round' ? 'round' : ''), seats: tb ? seats : 0,
        side: r.side === 'groom' || r.side === 'bride' ? r.side : '',
        flower: FLOWERS[r.flower] ? r.flower : '', fc: col(r.fc, ''), chair: CHAIRS[r.chair] ? r.chair : ''
      });
    });
    return n;
  }

  function blank() {
    const w = 30, h = 20, top = 4, bot = h - 0.8;
    const mk = (id, type, x, y, ww, hh) => ({ id, type, x, y, w: ww, h: hh });
    return norm({ w, h, items: [mk('i_rug', 'rug', w / 2, (top + bot) / 2, 2.2, bot - top), mk('i_stage', 'stage', w / 2, 2.4, 9, 3), mk('i_door', 'entrance', w / 2, h - 0.4, 3, 0.7)] });
  }

  const tf = it => 'translate(' + f(it.x) + ' ' + f(it.y) + ') rotate(' + (it.rot || 0) + ')';

  function chairs(it) {
    const n = Math.min(30, Math.max(0, it.seats || 0)), out = [], o = 0.28;
    if (!n) return out;
    if (it.shape === 'round') {
      const rx = it.w / 2 + o, ry = it.h / 2 + o;
      for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI - Math.PI / 2; out.push([rx * Math.cos(a), ry * Math.sin(a), a * 180 / Math.PI + 90]); }
      return out;
    }
    const sides = it.shape === 'head' ? ['top'] : (it.w > 1.6 * it.h ? ['top', 'bottom'] : ['top', 'right', 'bottom', 'left']);
    const cnt = sides.map(() => Math.floor(n / sides.length));
    for (let i = 0; i < n % sides.length; i++) cnt[i]++;
    sides.forEach((s, k) => {
      const c = cnt[k], len = (s === 'top' || s === 'bottom') ? it.w : it.h;
      for (let i = 0; i < c; i++) {
        const p = -len / 2 + (i + 0.5) * len / c;
        if (s === 'top') out.push([p, -it.h / 2 - o, 0]); else if (s === 'bottom') out.push([p, it.h / 2 + o, 180]);
        else if (s === 'left') out.push([-it.w / 2 - o, p, -90]); else out.push([it.w / 2 + o, p, 90]);
      }
    });
    return out;
  }

  /* ---------- drawing helpers ---------- */
  const E_ = (cx, cy, rx, ry, fill, x) => '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(rx) + '" ry="' + f(ry) + '" fill="' + fill + '"' + (x || '') + '/>';
  const C_ = (cx, cy, r, fill, x) => '<circle cx="' + f(cx) + '" cy="' + f(cy) + '" r="' + f(r) + '" fill="' + fill + '"' + (x || '') + '/>';
  const R_ = (x, y, w, h, fill, rx, e) => '<rect x="' + f(x) + '" y="' + f(y) + '" width="' + f(Math.max(0.01, w)) + '" height="' + f(Math.max(0.01, h)) + '" rx="' + f(rx || 0) + '" fill="' + fill + '"' + (e || '') + '/>';
  const P_ = (d, e) => '<path d="' + d + '"' + e + '/>';
  const ring = (n, fn) => { let s = ''; for (let i = 0; i < n; i++) s += fn(i * 360 / n, i); return s; };
  const rnd = seed => { let a = seed >>> 0 || 1; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; };
  const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

  /* one flower head, radius 1, drawn once per kind+colour and re-used */
  function bloom(kind, c) {
    const shade = (r, o) => C_(0, 0, r, '#000', ' fill-opacity="' + o + '"');
    const light = (r, o) => C_(0, 0, r, '#fff', ' fill-opacity="' + o + '"');
    const petals = (n, d, rx, ry, fill, off, x) => ring(n, a => '<g transform="rotate(' + f(a + (off || 0)) + ')">' + E_(0, -d, rx, ry, fill, x || ' stroke="#000" stroke-opacity=".18" stroke-width=".05"') + '</g>');
    if (kind === 'rose') return petals(5, 0.45, 0.55, 0.52, c) + shade(0.66, 0.08) + C_(0, 0, 0.56, c) + P_('M-.42 .1C-.4-.5 .45-.5 .4.05C.34.42-.22.38-.2.02C-.18-.22.2-.22.18.03', ' fill="none" stroke="#000" stroke-opacity=".3" stroke-width=".1" stroke-linecap="round"') + light(0.12, 0.3);
    if (kind === 'peony') return petals(8, 0.52, 0.42, 0.48, c) + petals(7, 0.3, 0.34, 0.38, c, 22) + light(0.45, 0.22) + petals(5, 0.14, 0.2, 0.24, c, 10) + C_(0, 0, 0.1, '#f7d14c');
    if (kind === 'lily') return petals(6, 0.52, 0.24, 0.62, c) + petals(6, 0.34, 0.07, 0.34, '#fff', 0, ' fill-opacity=".55"') + ring(5, a => '<g transform="rotate(' + a + ')">' + P_('M0 0L0-.45', ' stroke="#7a9a3a" stroke-width=".05"') + C_(0, -0.48, 0.07, '#b4531a') + '</g>') + C_(0, 0, 0.12, '#e8c33a');
    if (kind === 'orchid') return '<g>' + E_(0, -0.55, 0.26, 0.48, c) + E_(-0.55, -0.12, 0.5, 0.34, c) + E_(0.55, -0.12, 0.5, 0.34, c) + E_(-0.32, 0.45, 0.24, 0.42, c) + E_(0.32, 0.45, 0.24, 0.42, c) + light(0.4, 0.3) + E_(0, 0.24, 0.2, 0.3, '#8e1f63') + C_(0, 0.02, 0.12, '#f3c93f') + '</g>';
    if (kind === 'tulip') return ring(3, a => '<g transform="rotate(' + a + ')">' + P_('M0 .1C-.7-.1-.62-.8-.28-1L0-.68L.28-1C.62-.8.7-.1 0 .1Z', ' fill="' + c + '" stroke="#000" stroke-opacity=".22" stroke-width=".05"') + '</g>') + shade(0.18, 0.25);
    if (kind === 'sunflower') return petals(14, 0.66, 0.15, 0.36, '#f6b90f') + petals(12, 0.48, 0.12, 0.3, '#ffd23a', 13) + C_(0, 0, 0.42, '#5b3410') + C_(0, 0, 0.3, 'none', ' stroke="#2f1a07" stroke-width=".14" stroke-dasharray=".07 .09"');
    if (kind === 'daisy') return petals(13, 0.56, 0.12, 0.4, '#fff') + C_(0, 0, 0.28, '#f2b705') + C_(-0.07, -0.07, 0.09, '#ffe27a');
    const dots = (n, seed, fn) => { const r = rnd(seed); let s = ''; for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 0.82; s += fn(Math.cos(a) * d, Math.sin(a) * d, r); } return s; };
    if (kind === 'hydrangea') return C_(0, 0, 0.9, c) + dots(16, 5, (x, y) => '<g transform="translate(' + f(x) + ' ' + f(y) + ')">' + ring(4, a => '<g transform="rotate(' + a + ')">' + E_(0, -0.13, 0.11, 0.13, c, ' stroke="#fff" stroke-opacity=".55" stroke-width=".03"') + '</g>') + C_(0, 0, 0.04, '#fff') + '</g>');
    return dots(34, 9, (x, y, r) => C_(x, y, 0.08 + r() * 0.07, '#fff', ' stroke="' + c + '" stroke-opacity=".35" stroke-width=".04"'));   // baby's breath
  }
  const LEAF = P_('M0 0C.35-.35.7-.35 1 0C.7.35.35.35 0 0Z', ' fill="#3c7a45"') + P_('M0 0L.9 0', ' stroke="#a9d39a" stroke-opacity=".6" stroke-width=".04"');

  /* a drawing context keeps the shared definitions */
  function makeCtx() {
    const defs = new Map();
    const use = (key, build) => { if (!defs.has(key)) defs.set(key, '<g id="' + key + '">' + build() + '</g>'); return '#' + key; };
    const put = (ref, x, y, s, rot) => '<use href="' + ref + '" transform="translate(' + f(x) + ' ' + f(y) + ') rotate(' + f(rot || 0) + ') scale(' + f(s) + ')"/>';
    const flower = (kind, c, x, y, r, rot, i) => {
      const mix = ['rose', 'peony', 'hydrangea', 'daisy'], k = kind === 'mixed' ? mix[(i || 0) % 4] : kind;
      const cc = kind === 'mixed' && k === 'hydrangea' ? '#8fa6e8' : c;
      return put(use('fl-' + k + '-' + cc.slice(1), () => bloom(k, cc)), x, y, r, rot);
    };
    const leaf = (x, y, s, rot) => put(use('leaf', () => LEAF), x, y, s, rot);
    const bouquet = (kind, c, x, y, r, seed) => {
      if (kind === 'none' || r <= 0) return '';
      const R = rnd(seed || 3);
      let s = C_(x + r * 0.12, y + r * 0.18, r * 1.05, '#000', ' fill-opacity=".14"');
      for (let i = 0; i < 9; i++) { const a = i * 40 + R() * 20; s += leaf(x + Math.cos(a * 0.01745) * r * 0.4, y + Math.sin(a * 0.01745) * r * 0.4, r * (0.65 + R() * 0.2), a); }
      for (let i = 0; i < 6; i++) { const a = (i * 60 + R() * 25) * 0.01745; s += flower(kind, c, x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, r * (0.36 + R() * 0.08), R() * 360, i + 1); }
      return s + flower(kind, c, x, y, r * 0.5, R() * 360, 0);
    };
    const chair = key => use('ch-' + key, () => {
      const [frame, seat] = CHAIRS[key];
      return R_(-0.2, -0.17, 0.4, 0.38, frame, 0.08) + R_(-0.16, -0.14, 0.32, 0.31, seat, 0.07) + P_('M-.22-.17Q0-.31.22-.17', ' fill="none" stroke="' + frame + '" stroke-width=".085" stroke-linecap="round"') +
        P_('M-.12-.19v-.05M0-.2v-.07M.12-.19v-.05', ' stroke="#fff" stroke-opacity=".5" stroke-width=".025"');
    });
    return { defs, use, put, flower, leaf, bouquet, chair };
  }

  const txt = (s, size, fill, halo, y) => '<text x="0" y="' + f(y || 0) + '" text-anchor="middle" dominant-baseline="central" font-family="Montserrat,Arial,sans-serif" font-weight="700" font-size="' +
    f(size) + '" fill="' + fill + '"' + (halo ? ' stroke="' + halo + '" stroke-width="' + f(size * 0.28) + '" stroke-linejoin="round" paint-order="stroke"' : '') + '>' + esc(s) + '</text>';
  const fit = (s, w, h, max) => clamp(Math.min(h * 0.55, w / (Math.max(1, String(s).length) * 0.64), max || 0.8), 0.22, max || 0.8);
  const isRound = it => it.type === 'table' ? it.shape === 'round' : (it.type === 'custom' ? it.shape === 'round' : TYPES[it.type].shape === 'ellipse');

  /* soft shadow: its length follows the height of the thing */
  function shadow(it) {
    const D = TYPES[it.type];
    if (!D.blocks || it.type === 'label') return '';
    const d = clamp(0.07 + it.t * 0.09, 0.07, 0.4), r = -(it.rot || 0) * Math.PI / 180;
    const dx = d * 0.7 * Math.cos(r) - d * Math.sin(r), dy = d * 0.7 * Math.sin(r) + d * Math.cos(r);
    let s = '';
    for (const g of [0.14, 0.05, -0.03]) s += isRound(it) ? E_(dx, dy, it.w / 2 + g, it.h / 2 + g, '#1a0a10', ' fill-opacity=".09"') : R_(dx - it.w / 2 - g, dy - it.h / 2 - g, it.w + g * 2, it.h + g * 2, '#1a0a10', 0.15, ' fill-opacity=".09"');
    return s;
  }

  function tableSvg(ctx, L, it, o) {
    const w = it.w, h = it.h, hw = w / 2, hh = h / 2, round = it.shape === 'round';
    const sc = L.wed ? (it.side === 'groom' ? '#2563eb' : it.side === 'bride' ? '#ec4899' : '') : '';
    let cloth = sc ? (it.side === 'groom' ? '#bfd6ff' : '#ffc6e0') : L.cloth;
    if (it.color) cloth = it.color;
    const hot = o.target === it.id, ch = it.chair || L.chair, taken = o.occupancy && o.occupancy[it.tableId] || 0;
    let b = '';
    const cs = chairs(it), ref = ctx.chair(ch);
    cs.forEach((c, i) => {
      b += ctx.put(ref, c[0], c[1], 1, c[2]);
      if (i < taken) b += C_(c[0], c[1], 0.12, '#6b3f5a', ' stroke="#fff" stroke-width=".035"');
      if (hot) b += C_(c[0], c[1], 0.25, 'none', ' stroke="' + L.p1 + '" stroke-width=".06"');
    });
    const top = (fill, grow, x) => round ? E_(0, 0, hw + grow, hh + grow, fill, x) : R_(-hw - grow, -hh - grow, w + grow * 2, h + grow * 2, fill, 0.18, x);
    b += shadow(it) + top(cloth, 0) + top('url(#hCloth)', 0) + top('none', -0.08, ' stroke="#000" stroke-opacity=".07" stroke-width=".13" stroke-dasharray=".06 .17"');
    b += top('none', -0.02, ' stroke="#fff" stroke-opacity=".75" stroke-width=".03"');
    cs.forEach(c => {
      const px = round ? c[0] * (hw - 0.22) / (hw + 0.28) : clamp(c[0], -hw + 0.2, hw - 0.2);
      const py = round ? c[1] * (hh - 0.22) / (hh + 0.28) : clamp(c[1], -hh + 0.2, hh - 0.2);
      b += C_(px, py, 0.125, '#fff', ' stroke="#c9a04e" stroke-width=".022"') + C_(px, py, 0.07, 'none', ' stroke="#000" stroke-opacity=".12" stroke-width=".012"');
    });
    const kind = it.flower || L.flower, fc = it.fc || L.fc, r = Math.min(0.46, Math.min(w, h) * 0.23);
    if (round || it.shape === 'square') b += ctx.bouquet(kind, fc, 0, 0, r, hash(it.id));
    else { const n = Math.max(1, Math.round(w / 1.4)); for (let i = 0; i < n; i++) b += ctx.bouquet(kind, fc, -hw + (i + 0.5) * w / n, 0, Math.min(r, 0.26), hash(it.id) + i); }
    if (sc) b += top('none', 0.04, ' stroke="' + sc + '" stroke-width=".13"');
    if (sc) {
      const who = String(it.side === 'groom' ? L.groomLabel : L.brideLabel).toUpperCase(), tw = Math.max(0.9, who.length * 0.17 + 0.25);
      b += '<g transform="rotate(' + -(it.rot || 0) + ')"' + '>' + C_(0, -Math.min(hw, hh) - 0.02, 0.27, sc, ' stroke="#fff" stroke-width=".07"') +
        '<g transform="translate(0 ' + f(Math.min(hw, hh) + 0.02) + ')">' + R_(-tw / 2, -0.17, tw, 0.34, sc, 0.17, ' stroke="#fff" stroke-width=".04"') + txt(who, 0.23, '#ffffff') + '</g></g>';
    }
    if (hot) b += top('none', 0.06, ' stroke="' + L.p1 + '" stroke-width=".12"');
    if (o.labels !== false) {
      const lab = it.label || 'Table', size = clamp(fit(lab, Math.max(w, 1.5), 0.62, 0.4), 0.22, 0.4);
      const sub = o.occupancy ? taken + '/' + it.seats : '';
      b += '<g transform="rotate(' + -(it.rot || 0) + ')">' + R_(-Math.max(0.4, lab.length * size * 0.34), kind === 'none' ? -0.24 : r * 0.55, Math.max(0.8, lab.length * size * 0.68), sub ? 0.68 : size * 1.5, '#fffdf9', 0.1, ' stroke="#c9a04e" stroke-width=".025" fill-opacity=".95"') +
        '<g transform="translate(0 ' + f((kind === 'none' ? -0.24 : r * 0.55) + size * 0.78) + ')">' + txt(lab, size, '#2a1620') + (sub ? txt(sub, 0.22, taken > it.seats ? '#d12e5f' : '#6b4a58', '', size * 0.5 + 0.17) : '') + '</g></g>';
    }
    return o.target && !hot ? '<g opacity=".72">' + b + '</g>' : b;
  }

  function itemSvg(ctx, L, it, o) {
    if (it.type === 'table') return tableSvg(ctx, L, it, o);
    const D = TYPES[it.type], w = it.w, h = it.h, hw = w / 2, hh = h / 2, c = it.color || D.color;
    const kind = it.flower || L.flower, fc = it.fc || (FLOWERY.includes(it.type) && it.color) || L.fc, seed = hash(it.id), R = rnd(seed);
    const box = (fill, g, rx, x) => R_(-hw + g, -hh + g, w - g * 2, h - g * 2, fill, rx, x);
    const oval = (fill, g, x) => E_(0, 0, hw - g, hh - g, fill, x);
    const shine = round => round ? oval('url(#hCloth)', 0) : box('url(#hShine)', 0, 0.08);
    const cloth = round => (round ? oval(c, 0) : box(c, 0, 0.12)) + shine(round);
    const many = (n, fn) => { let s = ''; for (let i = 0; i < n; i++) s += fn(i); return s; };
    const along = (every, r, fn) => { const n = Math.max(1, Math.round(w / every)); return many(n, i => fn(-hw + (i + 0.5) * w / n, i)); };
    let b = shadow(it);
    switch (it.type) {
      case 'label': return txt(it.label || 'Text', clamp(h * 0.6, 0.3, 2), c, '#ffffff');
      case 'rug': b += box(c, 0, 0.04) + box('url(#hVelvet)', 0, 0.04) + box('none', 0.12, 0, ' stroke="#e5c15c" stroke-width=".07"') + box('none', 0.24, 0, ' stroke="#e5c15c" stroke-opacity=".6" stroke-width=".02"'); break;
      case 'dance': b += box(c, 0, 0.1) + box('url(#hCheck)', 0.2, 0) + box('url(#hShine)', 0.2, 0) + box('none', 0.1, 0.06, ' stroke="#e5c15c" stroke-width=".12"'); break;
      case 'stage': b += box(c, 0, 0.1) + box('url(#hPlank)', 0, 0.1) + box('url(#hShine)', 0, 0.1) + R_(-hw, -hh, w, Math.min(0.5, h * 0.22), '#7d1531') + R_(-hw, -hh, w, Math.min(0.5, h * 0.22), 'url(#hCurtain)') +
        R_(-hw + 0.1, hh - 0.14, w - 0.2, 0.1, '#e5c15c') + R_(-Math.min(1.2, hw), hh, Math.min(2.4, w), 0.22, c, 0.02, ' opacity=".8"') + along(1.1, 0, x => C_(x, hh - 0.22, 0.07, '#fff3b0')); break;
      case 'wall': b += box(c, 0, 0.03) + box('url(#hShine)', 0, 0.03); break;
      case 'pillar': b += oval(c, 0) + oval('url(#hPillar)', 0) + oval('none', Math.min(w, h) * 0.18, ' stroke="#000" stroke-opacity=".18" stroke-width=".03"'); break;
      case 'entrance': b += box(c, 0, 0.12) + R_(-hw, -hh, 0.18, h, '#e5c15c') + R_(hw - 0.18, -hh, 0.18, h, '#e5c15c'); break;
      case 'exit': b += box(c, 0, 0.1); break;
      case 'sofa': b += box(c, 0, 0.3) + R_(-hw, -hh, w, h * 0.34, c, 0.2) + R_(-hw, -hh, w, h * 0.34, '#000', 0.2, ' fill-opacity=".1"') + R_(-hw, -hh, 0.28, h, c, 0.14, ' stroke="#c9a04e" stroke-width=".04"') + R_(hw - 0.28, -hh, 0.28, h, c, 0.14, ' stroke="#c9a04e" stroke-width=".04"') +
        P_('M0 ' + f(-hh * 0.3) + 'V' + f(hh * 0.9), ' stroke="#000" stroke-opacity=".18" stroke-width=".04"') + E_(-hw * 0.45, 0.02, 0.2, 0.16, fc) + E_(hw * 0.45, 0.02, 0.2, 0.16, fc) + box('none', 0, 0.3, ' stroke="#c9a04e" stroke-width=".06"'); break;
      case 'backdrop': b += box(c, 0, 0.06) + box('url(#hCurtain)', 0, 0.06) + ctx.bouquet(kind, fc, -hw + 0.3, 0, Math.min(0.5, h), seed) + ctx.bouquet(kind, fc, hw - 0.3, 0, Math.min(0.5, h), seed + 1); break;
      case 'cake': b += cloth(true) + [[0.62, '#fff'], [0.42, '#fdf1f5'], [0.24, '#fff']].map(([k, fill]) => C_(0.02, 0.03, hw * k, '#000', ' fill-opacity=".14"') + C_(0, 0, hw * k, fill, ' stroke="#c9a04e" stroke-width=".035"')).join('') + ctx.bouquet(kind === 'none' ? 'rose' : kind, fc, 0, 0, hw * 0.17, seed); break;
      case 'gifts': b += cloth(false) + many(Math.max(3, Math.round(w * 3)), () => { const s = 0.18 + R() * 0.2, x = -hw + 0.25 + R() * Math.max(0.1, w - 0.5), y = -hh * 0.4 + R() * hh * 0.8, g = ['#c2275f', '#2f7d8c', '#c9a04e', '#6d4aa8', '#2f7d46'][Math.floor(R() * 5)];
        return '<g transform="translate(' + f(x) + ' ' + f(y) + ') rotate(' + f(R() * 50 - 25) + ')">' + R_(-s / 2 + 0.03, -s / 2 + 0.04, s, s, '#000', 0.02, ' fill-opacity=".18"') + R_(-s / 2, -s / 2, s, s, g, 0.02) + R_(-0.025, -s / 2, 0.05, s, '#fff') + R_(-s / 2, -0.025, s, 0.05, '#fff') + '</g>'; }); break;
      case 'booth': b += box(c, 0, 0.1) + R_(-hw, -hh, w, 0.3, '#e5c15c') + C_(0, hh - 0.4, 0.22, '#111') + C_(0, hh - 0.4, 0.11, '#6cc0ff') + ctx.bouquet(kind, fc, -hw + 0.3, -hh + 0.35, 0.3, seed) + ctx.bouquet(kind, fc, hw - 0.3, -hh + 0.35, 0.3, seed + 1); break;
      case 'flowers': { const k = kind === 'none' ? 'rose' : kind; b += oval('#f6efe2', Math.min(w, h) * 0.2, ' stroke="#c9a04e" stroke-width=".06"') + ctx.bouquet(k, fc, 0, 0, Math.min(w, h) * 0.5, seed); break; }
      case 'flowerbed': case 'flowerwall': {
        const k = kind === 'none' ? 'rose' : kind;
        b += box('#2f5f38', 0, 0.2);
        const cell = Math.max(0.24, Math.min(h / 2, 0.4)), nx = Math.min(80, Math.round(w / cell)), ny = Math.max(1, Math.min(8, Math.round(h / cell)));
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -hw + (i + 0.5) * w / nx, y = -hh + (j + 0.5) * h / ny; b += ctx.leaf(x, y, cell * 0.9, R() * 360) + ctx.flower(k, fc, x + (R() - 0.5) * 0.08, y + (R() - 0.5) * 0.08, cell * (0.46 + R() * 0.16), R() * 360, i + j); }
        break;
      }
      case 'arch': {
        const k = kind === 'none' ? 'rose' : kind, n = Math.max(7, Math.round(w / 0.24));
        b += C_(-hw + 0.18, 0, 0.18, '#c9a04e') + C_(hw - 0.18, 0, 0.18, '#c9a04e') + R_(-hw, -0.06, w, 0.12, '#c9a04e', 0.06);
        for (let i = 0; i <= n; i++) { const x = -hw + 0.18 + i * (w - 0.36) / n, y = (R() - 0.5) * h * 0.35, r = Math.min(h * 0.34, 0.2 + R() * 0.08 + Math.abs(i / n - 0.5) * 0.14); b += ctx.leaf(x, y, r * 1.8, R() * 360) + ctx.leaf(x, y, r * 1.6, R() * 360) + ctx.flower(k, fc, x, y, r, R() * 360, i); }
        break;
      }
      case 'plant': b += C_(0, 0, Math.min(hw, hh) * 0.55, '#a4562f') + ring(11, (a, i) => ctx.leaf(0, 0, Math.min(hw, hh) * (i % 2 ? 1.05 : 0.82), a + 7)) + C_(0, 0, Math.min(hw, hh) * 0.14, '#5aa364'); break;
      case 'balloons': b += many(9, i => { const a = i * 2.4, d = i ? 0.28 + R() * 0.28 : 0, x = Math.cos(a) * d * hw, y = Math.sin(a) * d * hh, r = Math.min(hw, hh) * (0.36 + R() * 0.1), g = [c, '#ffffff', L.fc][i % 3];
        return C_(x, y, r, g, ' stroke="#000" stroke-opacity=".12" stroke-width=".025"') + C_(x, y, r, 'url(#hBall)'); }); break;
      case 'chandelier': b += E_(0, 0, hw * 1.5, hh * 1.5, 'url(#hGlow)') + oval('none', hw * 0.12, ' stroke="#c9a04e" stroke-width=".05"') + ring(12, a => { const x = Math.cos(a * 0.01745), y = Math.sin(a * 0.01745); return P_('M0 0L' + f(x * hw * 0.88) + ' ' + f(y * hh * 0.88), ' stroke="#c9a04e" stroke-width=".03"') + C_(x * hw * 0.88, y * hh * 0.88, 0.09, '#fffbe6', ' stroke="' + c + '" stroke-width=".04"') + C_(x * hw * 0.5, y * hh * 0.5, 0.055, '#fff'); }) + C_(0, 0, 0.16, '#fffbe6', ' stroke="#c9a04e" stroke-width=".05"'); break;
      case 'lights': b += P_('M' + f(-hw) + ' 0Q' + f(-hw / 2) + ' ' + f(h) + ' 0 0T' + f(hw) + ' 0', ' fill="none" stroke="#4a3b2a" stroke-width=".03"') + along(0.55, 0, (x, i) => { const y = (x < 0 ? 1 : -1) * Math.sin((x + hw) / hw * Math.PI) * (x < 0 ? 1 : -1) * h * 0.4; return C_(x, y, 0.22, 'url(#hGlow)') + C_(x, y, 0.07, c); }); break;
      case 'candles': b += oval('url(#hGlow)', -0.25) + many(5, i => { const a = i * 1.26, d = i ? Math.min(hw, hh) * 0.6 : 0, x = Math.cos(a) * d, y = Math.sin(a) * d; return C_(x, y, 0.13, c, ' stroke="#c9a04e" stroke-width=".025"') + C_(x, y, 0.05, '#ffb01f') + C_(x, y, 0.022, '#fff'); }); break;
      case 'bar': b += box(c, 0, 0.1) + box('url(#hPlank)', 0, 0.1) + R_(-hw + 0.06, hh - h * 0.42, w - 0.12, h * 0.34, '#efe9e2', 0.05) + along(0.32, 0, (x, i) => C_(x, -hh + h * 0.26, 0.085, ['#2f7d46', '#a8591d', '#7b1f3a', '#cfe8f2'][i % 4], ' stroke="#fff" stroke-opacity=".6" stroke-width=".02"')) + along(0.8, 0, x => C_(x, hh + 0.28, 0.18, '#2a1a12', ' stroke="#c9a04e" stroke-width=".04"')); break;
      case 'buffet': b += cloth(false) + along(0.85, 0, (x, i) => R_(x - 0.31, -h * 0.28, 0.62, h * 0.56, '#c3c9d0', 0.12, ' stroke="#8b929b" stroke-width=".03"') + R_(x - 0.24, -h * 0.2, 0.48, h * 0.4, ['#d98a2b', '#e8d9a8', '#9a4a24', '#4f8a3c', '#c0392b'][i % 5], 0.09) + C_(x, -h * 0.28, 0.045, '#e5c15c')); break;
      case 'drinks': b += cloth(false) + many(Math.max(4, Math.round(w * 6)), () => { const x = -hw + 0.15 + R() * Math.max(0.1, w - 0.3), y = -hh + 0.15 + R() * Math.max(0.1, h - 0.3), g = ['#e0762f', '#a51d3d', '#f2d35b', '#7fc3d8'][Math.floor(R() * 4)]; return C_(x, y, 0.09, '#fff', ' fill-opacity=".8" stroke="#8fa9b5" stroke-width=".02"') + C_(x, y, 0.055, g); }); break;
      case 'dj': { const r = Math.min(h * 0.28, w * 0.14); b += box(c, 0, 0.1) + [-1, 1].map(s => C_(s * hw * 0.55, 0, r, '#050507') + C_(s * hw * 0.55, 0, r * 0.7, 'none', ' stroke="#555" stroke-width=".015"') + C_(s * hw * 0.55, 0, r * 0.3, '#d6407a')).join('') + R_(-w * 0.12, -h * 0.3, w * 0.24, h * 0.6, '#33333f', 0.05) + many(5, i => C_(-w * 0.08 + i * w * 0.04, hh - 0.12, 0.035, i % 2 ? '#36e08a' : '#40a9ff')); break; }
      case 'band': b += box(c, 0, 0.15) + box('url(#hPlank)', 0, 0.15) + C_(0, -hh * 0.2, Math.min(hw, hh) * 0.32, '#f4f0ea', ' stroke="#b3213f" stroke-width=".09"') + C_(-hw * 0.28, -hh * 0.45, 0.22, '#e5c15c') + C_(hw * 0.28, -hh * 0.45, 0.22, '#e5c15c') + E_(-hw * 0.6, hh * 0.3, 0.24, 0.34, '#a8591d') + C_(-hw * 0.6, hh * 0.3, 0.07, '#2a1209') + R_(hw * 0.4, hh * 0.15, hw * 0.45, 0.32, '#111', 0.03) + R_(hw * 0.42, hh * 0.15 + 0.17, hw * 0.41, 0.12, '#fff'); break;
      case 'speaker': b += box(c, 0, 0.08) + C_(0, 0, Math.min(hw, hh) * 0.66, '#2d2d36') + C_(0, 0, Math.min(hw, hh) * 0.4, '#0d0d10') + C_(0, 0, Math.min(hw, hh) * 0.12, '#555'); break;
      case 'screen': b += box(c, 0, 0.05) + R_(-hw + 0.08, hh - Math.min(0.12, h * 0.4), w - 0.16, Math.min(0.1, h * 0.35), '#5ab8ff') + E_(0, hh + 0.25, hw * 0.8, 0.3, '#5ab8ff', ' fill-opacity=".16"'); break;
      case 'usher': b += box(c, 0, 0.08) + box('url(#hPlank)', 0, 0.08) + R_(-0.25, -0.17, 0.5, 0.34, '#fff', 0.02); break;
      case 'restroom': b += box(c, 0, 0.08) + box('url(#hTile)', 0, 0.08) + box('none', 0, 0.08, ' stroke="' + L.wall + '" stroke-width=".12"'); break;
      case 'fountain': b += oval(c, 0, ' stroke="#9aa4ad" stroke-width=".08"') + oval('#4fb3d9', Math.min(w, h) * 0.12) + oval('url(#hBall)', Math.min(w, h) * 0.12) + [0.32, 0.23, 0.15].map(k => C_(0, 0, w * k, 'none', ' stroke="#fff" stroke-opacity=".55" stroke-width=".03"')).join('') + C_(0, 0, w * 0.09, c) + many(14, () => { const a = R() * 6.28, d = R() * hw * 0.55; return C_(Math.cos(a) * d, Math.sin(a) * d, 0.035, '#fff'); }); break;
      case 'vip': b += box(c, 0, 0.2) + box('url(#hVelvet)', 0, 0.2) + box('none', 0.1, 0.15, ' stroke="#e5c15c" stroke-width=".05"') + R_(-hw + 0.3, -hh + 0.25, w - 0.6, 0.6, '#7d4f96', 0.25) + R_(-hw + 0.3, hh - 0.85, w - 0.6, 0.6, '#7d4f96', 0.25) + C_(0, 0, Math.min(0.45, hh * 0.35), '#f4efe6', ' stroke="#c9a04e" stroke-width=".06"'); break;
      default: b += cloth(isRound(it));
    }
    const lab = it.label || (it.type === 'custom' ? '' : D.label);
    if (lab && o.labels !== false) b += '<g transform="rotate(' + (Math.abs(it.rot % 360) > 100 && Math.abs(it.rot % 360) < 260 ? 180 : 0) + ')">' + txt(lab, fit(lab, w, h, 0.4), '#ffffff', 'rgba(30,10,20,.72)', ['gifts', 'cake', 'bar', 'band'].includes(it.type) ? hh * 0.62 : 0) + '</g>';
    return b;
  }

  function floorDefs(L) {
    const plank = '<pattern id="hPlank" width="2.4" height=".72" patternUnits="userSpaceOnUse">' + R_(0, 0, 1.2, 0.24, '#fff', 0, ' fill-opacity=".07"') + R_(0.9, 0.24, 1.3, 0.24, '#000', 0, ' fill-opacity=".06"') + R_(0.2, 0.48, 1, 0.24, '#fff', 0, ' fill-opacity=".04"') +
      P_('M0 .24H2.4M0 .48H2.4M0 .72H2.4M1.2 0V.24M.9 .24V.48M2.2 .24V.48M.2 .48V.72', ' stroke="#2c1608" stroke-opacity=".28" stroke-width=".018"') + P_('M.1 .1Q.6 .06 1 .13M1.4 .36Q1.8 .32 2.1 .38M.4 .6Q.9 .64 1.1 .58', ' fill="none" stroke="#2c1608" stroke-opacity=".12" stroke-width=".012"') + '</pattern>';
    const marble = '<pattern id="hMarble" width="5" height="5" patternUnits="userSpaceOnUse">' + P_('M0 1.2C1 1.6 1.4.5 2.6 1S4 2.4 5 1.9M.6 5C1 3.8 2.4 4.1 2.8 3S4.2 2.9 5 3.4', ' fill="none" stroke="#6d6a75" stroke-opacity=".2" stroke-width=".05"') + P_('M2.6 1C2.5 2 3.4 2.2 3.2 3M1.1 1.3C.8 2.4 1.7 2.8 1.2 3.9', ' fill="none" stroke="#6d6a75" stroke-opacity=".12" stroke-width=".025"') + P_('M0 0H5M0 2.5H5M0 0V5M2.5 0V5', ' stroke="#000" stroke-opacity=".1" stroke-width=".02"') + '</pattern>';
    const R = rnd(11); let dots = '', blades = '';
    for (let i = 0; i < 60; i++) { dots += C_(R() * 1.5, R() * 1.5, 0.018, i % 2 ? '#fff' : '#000', ' fill-opacity=".14"'); blades += P_('M' + f(R() * 1.5) + ' ' + f(R() * 1.5) + 'l' + f(R() * 0.08 - 0.04) + '-.1', ' stroke="' + (i % 2 ? '#d8f2b0' : '#163d13') + '" stroke-opacity=".4" stroke-width=".022"'); }
    const grad = (id, stops, extra) => '<radialGradient id="' + id + '"' + (extra || '') + '>' + stops.map(s => '<stop offset="' + s[0] + '" stop-color="' + s[1] + '" stop-opacity="' + s[2] + '"/>').join('') + '</radialGradient>';
    return plank + marble +
      '<pattern id="hCarpet" width="1.5" height="1.5" patternUnits="userSpaceOnUse">' + dots + '</pattern><pattern id="hGrass" width="1.5" height="1.5" patternUnits="userSpaceOnUse">' + blades + '</pattern>' +
      '<pattern id="hTile" width=".6" height=".6" patternUnits="userSpaceOnUse">' + R_(0, 0, 0.3, 0.3, '#fff', 0, ' fill-opacity=".14"') + P_('M0 0H.6V.6', ' fill="none" stroke="#000" stroke-opacity=".2" stroke-width=".02"') + '</pattern>' +
      '<pattern id="hCheck" width="1.2" height="1.2" patternUnits="userSpaceOnUse">' + R_(0, 0, 0.6, 0.6, '#fff', 0, ' fill-opacity=".85"') + R_(0.6, 0.6, 0.6, 0.6, '#fff', 0, ' fill-opacity=".85"') + '</pattern>' +
      '<pattern id="hVelvet" width=".5" height=".5" patternUnits="userSpaceOnUse">' + P_('M0 .5L.5 0', ' stroke="#fff" stroke-opacity=".08" stroke-width=".08"') + P_('M0 0L.5 .5', ' stroke="#000" stroke-opacity=".1" stroke-width=".06"') + '</pattern>' +
      '<pattern id="hCurtain" width=".42" height="9" patternUnits="userSpaceOnUse">' + R_(0, 0, 0.14, 9, '#fff', 0, ' fill-opacity=".22"') + R_(0.26, 0, 0.12, 9, '#000', 0, ' fill-opacity=".18"') + '</pattern>' +
      '<pattern id="hgr" width="1" height="1" patternUnits="userSpaceOnUse">' + P_('M1 0H0V1', ' fill="none" stroke="#000" stroke-opacity=".16" stroke-width=".02"') + '</pattern>' +
      '<linearGradient id="hShine" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>' +
      grad('hCloth', [[0, '#fff', 0.22], [0.7, '#fff', 0], [1, '#3a1a28', 0.2]], ' cx=".4" cy=".36" r=".68"') + grad('hBall', [[0, '#fff', 0.75], [0.35, '#fff', 0.05], [1, '#000', 0.28]], ' cx=".34" cy=".3" r=".75"') +
      grad('hPillar', [[0, '#fff', 0.7], [0.6, '#fff', 0], [1, '#000', 0.35]], ' cx=".38" cy=".34" r=".68"') + grad('hGlow', [[0, '#ffe7a0', 0.55], [1, '#ffe7a0', 0]]) + grad('hRoom', [[0.45, '#fff', 0.07], [1, '#1a0a10', 0.22]], ' cx=".5" cy=".45" r=".75"');
  }

  /* measurement lines and sizes */
  const m1 = n => (Math.round(n * 100) / 100).toString() + ' m';
  const halfBox = it => { const r = (it.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)), g = it.type === 'table' ? 0.45 : 0; return { x: it.w / 2 * c + it.h / 2 * s + g, y: it.w / 2 * s + it.h / 2 * c + g }; };
  function gaps(L, it) {
    const me = halfBox(it), solid = L.items.filter(i => i !== it && TYPES[i.type].blocks);
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
      const from = { x: it.x + dx * me.x, y: it.y + dy * me.y };
      let d = dx > 0 ? L.w - from.x : dx < 0 ? from.x : dy > 0 ? L.h - from.y : from.y;
      solid.forEach(o => {
        const b = halfBox(o);
        if (dx && Math.abs(o.y - it.y) < b.y + me.y) { const g = (o.x - it.x) * dx - me.x - b.x; if ((o.x - it.x) * dx > 0 && g < d) d = g; }
        if (dy && Math.abs(o.x - it.x) < b.x + me.x) { const g = (o.y - it.y) * dy - me.y - b.y; if ((o.y - it.y) * dy > 0 && g < d) d = g; }
      });
      d = Math.max(0, d);
      return { x1: from.x, y1: from.y, x2: from.x + dx * d, y2: from.y + dy * d, d };
    });
  }
  const dimLine = (x1, y1, x2, y2, label, color) => {
    const vert = Math.abs(x2 - x1) < Math.abs(y2 - y1), tx = vert ? 0.14 : 0, ty = vert ? 0 : 0.14;
    return P_('M' + f(x1) + ' ' + f(y1) + 'L' + f(x2) + ' ' + f(y2) + 'M' + f(x1 - tx) + ' ' + f(y1 - ty) + 'l' + f(tx * 2) + ' ' + f(ty * 2) + 'M' + f(x2 - tx) + ' ' + f(y2 - ty) + 'l' + f(tx * 2) + ' ' + f(ty * 2), ' fill="none" stroke="' + color + '" stroke-width=".05"') +
      '<g transform="translate(' + f((x1 + x2) / 2) + ' ' + f((y1 + y2) / 2) + ')' + (vert ? ' rotate(-90)' : '') + '">' + txt(label, 0.36, color, '#ffffff') + '</g>';
  };

  function svg(L, o) {
    o = Object.assign({}, o || {});
    const ctx = makeCtx(), W = L.w, H = L.h, P = o.path, m = o.measure ? 1.4 : 0;
    const TI = o.target ? L.items.find(i => i.id === o.target) : null, S = L.items.find(i => i.type === 'entrance');
    const fs = { wood: 'hPlank', marble: 'hMarble', carpet: 'hCarpet', tile: 'hTile', grass: 'hGrass' }[L.floorStyle];
    let s = R_(0, 0, W, H, L.floor);
    if (fs) s += R_(0, 0, W, H, 'url(#' + fs + ')');
    s += R_(0, 0, W, H, 'url(#hRoom)');
    if (o.grid) s += R_(0, 0, W, H, 'url(#hgr)');
    s += R_(0.15, 0.15, W - 0.3, H - 0.3, 'none', 0, ' stroke="' + L.wall + '" stroke-width=".3"') + R_(0.33, 0.33, W - 0.66, H - 0.66, 'none', 0, ' stroke="#000" stroke-opacity=".2" stroke-width=".07"');
    L.items.map((it, i) => [it, i]).sort((a, b) => (TYPES[a[0].type].z - TYPES[b[0].type].z) || (a[1] - b[1])).forEach(([it]) => {
      const pad = it.type === 'table' ? 0.55 : 0.25;
      s += '<g data-id="' + esc(it.id) + '" transform="' + tf(it) + '">';
      if (o.edit) s += R_(-it.w / 2 - pad, -it.h / 2 - pad, it.w + pad * 2, it.h + pad * 2, 'transparent');
      s += itemSvg(ctx, L, it, o);
      if (o.edit && o.sel === it.id) s += R_(-it.w / 2 - pad, -it.h / 2 - pad, it.w + pad * 2, it.h + pad * 2, 'none', 0.1, ' stroke="#1a73e8" stroke-width=".09" stroke-dasharray=".25 .15"');
      s += '</g>';
    });
    if (o.measure) {
      s += '<g pointer-events="none">' + dimLine(0, -0.75, W, -0.75, 'Width ' + m1(W), '#8f1f4c') + dimLine(-0.75, 0, -0.75, H, 'Length ' + m1(H), '#8f1f4c');
      s += '<g transform="translate(' + f(W / 2) + ' ' + f(H + 0.75) + ')">' + txt('Ceiling height ' + m1(L.ceil) + '  ·  floor area ' + Math.round(W * H) + ' m²', 0.4, '#8f1f4c', '#ffffff') + '</g>';
      L.items.forEach(i => { if (i.type === 'label' || i.type === 'rug') return; const b = halfBox(i); s += '<g transform="translate(' + f(i.x) + ' ' + f(i.y + b.y + 0.1) + ')">' + txt(isRound(i) && Math.abs(i.w - i.h) < 0.01 ? '⌀ ' + m1(i.w) : m1(i.w).replace(' m', '') + ' × ' + m1(i.h), 0.27, '#1f2937', '#ffffff') + '</g>'; });
      s += '</g>';
    }
    if (o.edit && o.sel) {
      const it = L.items.find(i => i.id === o.sel);
      if (it) s += '<g pointer-events="none">' + gaps(L, it).filter(g => g.d > 0.05).map(g => dimLine(g.x1, g.y1, g.x2, g.y2, m1(g.d), g.d < 0.9 && TYPES[it.type].blocks ? '#d12e5f' : '#1a73e8')).join('') + '</g>';
    }
    if (L.wed) {
      const leftIsGroom = L.groomRight !== true;
      [[W * 0.2, leftIsGroom], [W * 0.8, !leftIsGroom]].forEach(([x, g]) => {
        const who = String(g ? L.groomLabel : L.brideLabel).toUpperCase() + "'S SIDE", tw = who.length * 0.3 + 1.1;
        s += '<g pointer-events="none" transform="translate(' + f(x) + ' ' + f(H - 0.85) + ')">' + R_(-tw / 2, -0.4, tw, 0.8, '#fff', 0.4, ' stroke="' + (g ? '#2563eb' : '#ec4899') + '" stroke-width=".09"') +
          C_(-tw / 2 + 0.42, 0, 0.22, g ? '#2563eb' : '#ec4899') + '<g transform="translate(.28 0)">' + txt(who, 0.38, '#2a1620') + '</g></g>';
      });
    }
    if (P) {
      s += P_(P.d, ' fill="none" stroke="#fff" stroke-width=".55" stroke-linecap="round" stroke-linejoin="round"');
      s += P_(P.d, ' fill="none" stroke="' + L.p1 + '" stroke-width=".32" stroke-linecap="round" stroke-linejoin="round"');
    }
    if (o.you && S) s += C_(S.x, S.y, 0.36, L.p1, ' stroke="#fff" stroke-width=".13"');
    if (TI) s += '<g transform="translate(' + f(TI.x) + ' ' + f(TI.y - Math.max(TI.w, TI.h) / 2 - 0.9) + ')">' + txt('YOUR TABLE', 0.55, L.p2, '#ffffff') + '</g>';
    const size = o.px ? ' width="' + Math.round((W + m * 2) * o.px) + '" height="' + Math.round((H + m * 2) * o.px) + '"' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg"' + size + ' viewBox="' + (-m) + ' ' + (-m) + ' ' + (W + m * 2) + ' ' + (H + m * 2) + '" class="hall-svg" role="img" aria-label="Hall map">' +
      '<defs>' + floorDefs(L) + [...ctx.defs.values()].join('') + '</defs>' + s + '</svg>';
  }

  /* is the point inside the (turned) rectangle of an item, grown by m metres */
  function inRect(it, px, py, m) {
    const r = (it.rot || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), dx = px - it.x, dy = py - it.y;
    return Math.abs(dx * c + dy * s) <= it.w / 2 + m && Math.abs(-dx * s + dy * c) <= it.h / 2 + m;
  }
  const nameOf = it => it.label || (it.type === 'table' ? 'a table' : TYPES[it.type].name.replace(/ \(.*\)| \/.*$/g, '').toLowerCase());

  /* route from the first Entrance to a table. Returns null when there is no entrance or table. */
  function plan(L, targetId) {
    const Tg = L.items.find(i => i.id === targetId), S = L.items.find(i => i.type === 'entrance');
    if (!Tg || !S) return null;
    const g = 0.25, cols = Math.ceil(L.w / g), rows = Math.ceil(L.h / g), N = cols * rows;
    const start = { x: S.x, y: S.y }, goal = { x: Tg.x, y: Tg.y };
    const cx = x => clamp(Math.floor(x / g), 0, cols - 1), cy = y => clamp(Math.floor(y / g), 0, rows - 1);
    const obs = L.items.filter(i => TYPES[i.type].blocks && i.id !== Tg.id);

    function search(m) {
      const blk = new Uint8Array(N);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const px = (x + 0.5) * g, py = (y + 0.5) * g;
        let b = px < 0.35 || py < 0.35 || px > L.w - 0.35 || py > L.h - 0.35;
        for (let k = 0; !b && k < obs.length; k++) b = inRect(obs[k], px, py, (obs[k].type === 'table' ? 0.45 : 0.3) * m);
        if (Math.hypot(px - start.x, py - start.y) < 1.1) b = false;
        blk[y * cols + x] = b ? 1 : 0;
      }
      const s0 = cy(start.y) * cols + cx(start.x), g0 = cy(goal.y) * cols + cx(goal.x);
      blk[g0] = 0;
      const G = new Float32Array(N).fill(1e9), P = new Int32Array(N).fill(-1), C = new Uint8Array(N), hp = [];
      const push = (v, i) => { hp.push([v, i]); let k = hp.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (hp[p][0] <= hp[k][0]) break; [hp[p], hp[k]] = [hp[k], hp[p]]; k = p; } };
      const pop = () => { const t = hp[0], l = hp.pop(); if (hp.length) { hp[0] = l; let k = 0; for (;;) { const a = 2 * k + 1, c = a + 1; let m2 = k; if (a < hp.length && hp[a][0] < hp[m2][0]) m2 = a; if (c < hp.length && hp[c][0] < hp[m2][0]) m2 = c; if (m2 === k) break; [hp[m2], hp[k]] = [hp[k], hp[m2]]; k = m2; } } return t; };
      const gx = g0 % cols, gy = (g0 / cols) | 0;
      const hf = i => { const dx = Math.abs(i % cols - gx), dy = Math.abs(((i / cols) | 0) - gy); return dx + dy - 0.586 * Math.min(dx, dy); };
      G[s0] = 0; push(hf(s0), s0);
      /* the table itself can be crossed only at its own cells */
      while (hp.length) {
        const i = pop()[1]; if (C[i]) continue; C[i] = 1; if (i === g0) break;
        const x = i % cols, y = (i / cols) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const j = ny * cols + nx; if (blk[j] || C[j]) continue;
          if (dx && dy && (blk[y * cols + nx] || blk[ny * cols + x])) continue;
          const ng = G[i] + (dx && dy ? 1.414 : 1);
          if (ng < G[j]) { G[j] = ng; P[j] = i; push(ng + hf(j), j); }
        }
      }
      if (G[g0] >= 1e9) return null;
      const cells = [];
      for (let i = g0; i !== -1; i = P[i]) cells.push({ x: (i % cols + 0.5) * g, y: (((i / cols) | 0) + 0.5) * g });
      cells.reverse();
      let k = cells.findIndex(c => inRect(Tg, c.x, c.y, 0.65));
      if (k < 0) k = cells.length - 1;
      const dense = cells.slice(0, k + 1);
      const free = (a, b) => { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 0.1)); for (let t = 0; t <= n; t++) { const x = a.x + (b.x - a.x) * t / n, y = a.y + (b.y - a.y) * t / n; if (blk[cy(y) * cols + cx(x)]) return false; } return true; };
      const out = [dense[0]]; let i = 0;
      while (i < dense.length - 1) { let j = dense.length - 1; while (j > i + 1 && !free(dense[i], dense[j])) j--; out.push(dense[j]); i = j; }
      out[0] = { x: start.x, y: start.y };
      return out;
    }

    let pts = null, fallback = false;
    for (const m of [1, 0.5, 0]) { pts = search(m); if (pts) break; }
    if (!pts) { pts = [start, goal]; fallback = true; }
    if (pts.length < 2) pts.push({ x: goal.x, y: goal.y });

    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const vx = L.w / 2 - start.x, vy = L.h / 2 - start.y;
    let prev = Math.abs(vx) > Math.abs(vy) ? { x: Math.sign(vx), y: 0 } : { x: 0, y: Math.sign(vy) || -1 };
    const steps = []; let cum = 0;
    const landmark = p => { let best = null, bd = 2.6; L.items.forEach(i => { if (i === Tg || i.type === 'table' || ['entrance', 'rug', 'wall', 'label', 'lights', 'chandelier'].includes(i.type)) return; const d = Math.hypot(i.x - p.x, i.y - p.y) - Math.min(i.w, i.h) / 2; if (d < bd) { bd = d; best = i; } }); return best ? nameOf(best) : ''; };
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, d = Math.hypot(dx, dy);
      if (d < 0.05) continue;
      const u = { x: dx / d, y: dy / d };
      const a = Math.atan2(prev.x * u.y - prev.y * u.x, prev.x * u.x + prev.y * u.y) * 180 / Math.PI;
      const turn = Math.abs(a) < 25 ? 'straight' : Math.abs(a) > 150 ? 'back' : a > 0 ? 'right' : 'left';
      const last = steps[steps.length - 1];
      if (turn === 'straight' && last) { last.d += d; last.to = cum + d; } else steps.push({ turn, d, from: cum, to: cum + d, near: landmark(pts[i - 1]) });
      cum += d; prev = u;
    }
    steps.forEach((s, idx) => {
      const m = Math.max(1, Math.round(s.d)), n = Math.max(1, Math.round(s.d / L.step));
      s.where = s.turn === 'straight' ? (idx ? 'Keep going straight' : 'Walk straight ahead') : s.turn === 'back' ? 'Turn around' : 'Turn ' + s.turn;
      if (s.near && idx) s.where += ' at the ' + s.near;
      s.text = s.where + ' for ' + m + ' m (about ' + n + (n === 1 ? ' step)' : ' steps)');
    });
    steps.push({ turn: 'end', d: 0, from: len, to: len, where: 'You have arrived', text: 'Your table is right here. Enjoy the celebration!' });
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ');
    return { pts, len, steps, d, start, goal, fallback };
  }

  /* ---------- guest sheet: shared by the celebrant page and the dashboard ---------- */
  function sheetNorm(d) {
    d = d && typeof d === 'object' ? d : {};
    const str = (v, n) => String(v ?? '').slice(0, n);
    return {
      tables: (Array.isArray(d.tables) ? d.tables : []).slice(0, 200).filter(t => t && t.k).map(t => ({ k: str(t.k, 40), tid: str(t.tid, 60), name: str(t.name, 40), seats: clamp(Math.round(num(t.seats, 8)), 1, 60), side: t.side === 'groom' || t.side === 'bride' ? t.side : '' })),
      guests: (Array.isArray(d.guests) ? d.guests : []).slice(0, 3000).filter(g => g && g.k).map(g => ({ k: str(g.k, 40), t: str(g.t, 40), name: str(g.name, 60), phone: str(g.phone, 20), plus: clamp(Math.round(num(g.plus, 0)), 0, 20), note: str(g.note, 80) }))
    };
  }
  /* keep what I changed since "base", on top of what is on the server now */
  function sheetMerge(base, mine, server) {
    const out = {};
    for (const key of ['tables', 'guests']) {
      const b = new Map(base[key].map(x => [x.k, JSON.stringify(x)])), r = new Map(server[key].map(x => [x.k, x])), seen = new Set();
      mine[key].forEach(x => { seen.add(x.k); if (b.get(x.k) !== JSON.stringify(x)) r.set(x.k, x); });
      b.forEach((_, k) => { if (!seen.has(k)) r.delete(k); });
      out[key] = [...r.values()];
    }
    return out;
  }
  const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- bride / groom halves and hall size ---------- */
  const GAP = 1.9, BOTTOM = 2.5;
  const carpetOf = L => L.items.find(i => i.type === 'rug' && Math.abs(i.x - L.w / 2) < 2 && i.h > i.w);
  const carpetW = L => { const r = carpetOf(L); return r ? r.w : 2.4; };
  const signOf = (L, side) => (side === 'groom') === (L.groomRight === true) ? 1 : -1;
  const sided = (L, it) => L.wed && it.type === 'table' && (it.side === 'groom' || it.side === 'bride');
  const minOff = (L, it) => carpetW(L) / 2 + halfBox(it).x;
  const wrongSide = (L, it) => sided(L, it) && (it.x - L.w / 2) * signOf(L, it.side) < minOff(L, it) - 0.05;
  function keepSide(L, it) {
    if (wrongSide(L, it)) it.x = clamp(L.w / 2 + signOf(L, it.side) * minOff(L, it), 0, L.w);
  }

  function measures(L, o) {
    const mine = L.items.filter(i => i.type === 'table'), want = o.want || {};
    const pad = (a, n) => { while (a.length < n) a.push(null); return a; };
    let left, right;
    if (L.wed) {
      const g = mine.filter(i => i.side === 'groom'), b = mine.filter(i => i.side === 'bride');
      const gl = pad(g, want.groom || 0), bl = pad(b, want.bride || 0);
      left = L.groomRight === true ? bl : gl; right = L.groomRight === true ? gl : bl;
      mine.filter(i => i.side !== 'groom' && i.side !== 'bride').forEach(i => {
        const a = left.length <= right.length ? left : right, k = a.indexOf(null);
        if (k < 0) a.push(i); else a[k] = i;
      });
    } else {
      const all = pad(mine.slice(), want.total || 0), half = Math.ceil(all.length / 2);
      left = all.slice(0, half); right = all.slice(half);
    }
    const z = tableSize('round', o.per || 10);
    const tw = Math.max(0, ...mine.map(i => i.w)) || z.w, th = Math.max(0, ...mine.map(i => i.h)) || z.h;
    const front = L.items.filter(i => ['stage', 'sofa', 'backdrop', 'dance'].includes(i.type) && i.y < L.h / 2);
    const top = Math.max(4, ...front.map(i => i.y + halfBox(i).y + 1.5));
    const inner = carpetW(L) / 2 + 0.8;
    return { left, right, tw, th, top, inner, half: c => inner + c * tw + (c - 1) * GAP + 0.9 };
  }
  const shape = (w, h) => w * h * (1 + 0.5 * Math.abs(Math.log(w / h / 1.2)));
  const newX = (L, i, W) => i.x < L.w * 0.25 ? i.x : i.x > L.w * 0.75 ? i.x + W - L.w : i.x + (W - L.w) / 2;

  function sizeNeeded(L, o) {
    const m = measures(L, o), n = Math.max(m.left.length, m.right.length);
    let best = null;
    for (let c = 1; c <= 12; c++) {
      const rows = Math.ceil(n / c), w = Math.ceil(Math.max(12, 2 * m.half(c))), h = Math.ceil(Math.max(10, m.top + rows * m.th + Math.max(0, rows - 1) * GAP + BOTTOM));
      if (w <= 100 && h <= 100 && (!best || shape(w, h) < best.score)) best = { w, h, score: shape(w, h) };
    }
    return best;
  }

  function slots(L, m, W, sign, c, count, maxH) {
    const obs = L.items.filter(i => i.type !== 'table' && (TYPES[i.type].blocks || ['dance', 'vip', 'restroom'].includes(i.type)))
      .map(i => ({ x: newX(L, i, W), y: i.y, r: halfBox(i) }));
    const out = [];
    for (let r = 0; r < 80 && out.length < count; r++) {
      const y = m.top + m.th / 2 + r * (m.th + GAP);
      if (maxH && y + m.th / 2 + BOTTOM > maxH) break;
      for (let k = 0; k < c && out.length < count; k++) {
        const x = W / 2 + sign * (m.inner + m.tw / 2 + k * (m.tw + GAP));
        if (!obs.some(b => Math.abs(x - b.x) < m.tw / 2 + b.r.x + 0.6 && Math.abs(y - b.y) < m.th / 2 + b.r.y + 0.6)) out.push({ x, y });
      }
    }
    return out;
  }

  function holds(L, o) {
    const m = measures(L, o);
    let c = 0; while (c < 12 && m.half(c + 1) <= L.w / 2) c++;
    const count = sign => c ? slots(L, m, L.w, sign, c, 999, L.h).length : 0;
    return { left: count(-1), right: count(1) };
  }

  function arrange(L, o) {
    const m = measures(L, o);
    let best = null;
    for (let c = 1; c <= 12; c++) {
      const W = Math.ceil(Math.max(L.w, 2 * m.half(c)) * 10) / 10; if (W > 100) break;
      const a = slots(L, m, W, -1, c, m.left.length), b = slots(L, m, W, 1, c, m.right.length);
      if (a.length < m.left.length || b.length < m.right.length) continue;
      const low = Math.max(m.top, ...a.concat(b).map(p => p.y + m.th / 2));
      const H = Math.ceil(Math.max(L.h, low + BOTTOM) * 10) / 10; if (H > 100) continue;
      const score = W === L.w && H === L.h ? low - 1e9 : shape(W, H);
      if (!best || score < best.score) best = { W, H, a, b, score };
    }
    if (!best) return false;
    const { W, H, a, b } = best, rug = carpetOf(L), oldH = L.h;
    L.items.forEach(i => {
      if (i.type === 'table') return;
      i.x = newX(L, i, W);
      if ((i.type === 'entrance' || i.type === 'exit') && i.y > oldH * 0.75) i.y += H - oldH;
    });
    L.w = W; L.h = H;
    [[m.left, a], [m.right, b]].forEach(([list, pos]) => list.forEach((it, k) => { if (it) Object.assign(it, { x: pos[k].x, y: pos[k].y, rot: 0 }); }));
    const from = m.top - 1.2, to = H - 0.7;
    const carpet = rug || norm({ w: W, h: H, items: [{ id: 'i_rug', type: 'rug', w: 2.4 }] }).items[0];
    if (!rug) L.items.unshift(carpet);
    Object.assign(carpet, { x: W / 2, y: (from + to) / 2, h: to - from, rot: 0 });
    return true;
  }
  window.HALL = { TYPES, SHAPES, FLOWERS, FLOORS, CHAIRS, FLOWERY, esc, norm, blank, tableSize, tf, svg, plan, chairs, gaps, sheetNorm, sheetMerge, newKey, keepSide, wrongSide, sizeNeeded, holds, arrange };
})();