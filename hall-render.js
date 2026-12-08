/* hall-render.js  (v1)
   ONE shared file: the dashboard (hall-module.js) and the guest page (find-seat.html) both load it.
   Keep the two copies identical.
   - draws the hall as SVG (units are metres)
   - finds a walking route from the Entrance to a table around stages, bars, tables and walls
   - writes the turn-by-turn steps */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(+v)) ? d : +v;

  /* z = drawing order, blocks = guests must walk around it */
  const TYPES = {
    table:    { name: 'Table', label: 'Table', blocks: true, z: 4, w: 2.2, h: 2.2, color: '', text: '#2a1620' },
    stage:    { name: 'Stage', label: 'STAGE', blocks: true, z: 3, w: 9, h: 3, color: '#3b2a4a', text: '#ffffff' },
    dance:    { name: 'Dance floor', label: 'DANCE FLOOR', blocks: false, z: 1, w: 6, h: 6, color: '#2a1f3d', text: '#ffffff' },
    rug:      { name: 'Rug / carpet', label: '', blocks: false, z: 1, w: 2.4, h: 12, color: '#b3213f', text: '#ffffff' },
    entrance: { name: 'Entrance (guide starts here)', label: 'ENTRANCE', blocks: false, z: 3, w: 2.6, h: 0.7, color: '#1f9d6b', text: '#ffffff' },
    exit:     { name: 'Exit', label: 'EXIT', blocks: false, z: 3, w: 2, h: 0.6, color: '#d12e5f', text: '#ffffff' },
    bar:      { name: 'Bar', label: 'BAR', blocks: true, z: 3, w: 4, h: 1, color: '#8a5a2b', text: '#ffffff' },
    buffet:   { name: 'Buffet', label: 'BUFFET', blocks: true, z: 3, w: 5, h: 1.1, color: '#c98a1c', text: '#ffffff' },
    dj:       { name: 'DJ booth', label: 'DJ', blocks: true, z: 3, w: 2.2, h: 1.1, color: '#111827', text: '#ffffff' },
    cake:     { name: 'Cake table', label: 'CAKE', blocks: true, z: 3, w: 1.2, h: 1.2, color: '#f9a8d4', text: '#2a1620', shape: 'ellipse' },
    booth:    { name: 'Photo booth', label: 'PHOTO', blocks: true, z: 3, w: 2, h: 2, color: '#0ea5a4', text: '#ffffff' },
    vip:      { name: 'VIP lounge', label: 'VIP LOUNGE', blocks: false, z: 2, w: 5, h: 3, color: '#e9d5ff', text: '#4c1d95' },
    restroom: { name: 'Restrooms', label: 'RESTROOMS', blocks: false, z: 2, w: 3, h: 2, color: '#dbeafe', text: '#1e3a8a' },
    wall:     { name: 'Wall / divider', label: '', blocks: true, z: 3, w: 6, h: 0.3, color: '#2a1620', text: '#ffffff' },
    plant:    { name: 'Plant', label: '', blocks: true, z: 3, w: 0.9, h: 0.9, color: '#4ade80', text: '#14532d', shape: 'ellipse' },
    pillar:   { name: 'Pillar', label: '', blocks: true, z: 3, w: 0.8, h: 0.8, color: '#9ca3af', text: '#111111', shape: 'ellipse' },
    label:    { name: 'Text label', label: 'Text', blocks: false, z: 6, w: 4, h: 1, color: '#2a1620', text: '#2a1620' }
  };
  const SHAPES = ['round', 'square', 'rect', 'head'];

  function tableSize(shape, seats) {
    seats = Math.max(1, +seats || 8);
    if (shape === 'round') { const d = Math.max(1.4, 0.9 + seats * 0.16); return { w: d, h: d }; }
    if (shape === 'square') { const d = Math.max(1.4, 0.8 + Math.ceil(seats / 4) * 0.7); return { w: d, h: d }; }
    if (shape === 'head') return { w: Math.max(3, seats * 0.7 + 0.4), h: 1 };
    return { w: Math.max(2, Math.ceil(seats / 2) * 0.7 + 0.4), h: 1.2 };
  }

  /* makes any saved layout safe and complete (the guest page reads it from a public function) */
  function norm(L) {
    L = L && typeof L === 'object' ? L : {};
    const col = (v, d) => /^#[0-9a-f]{3,8}$/i.test(String(v || '')) ? v : d;
    const n = { v: 1, w: clamp(num(L.w, 30), 6, 100), h: clamp(num(L.h, 20), 6, 100),
      floor: col(L.floor, '#f6efe9'), wall: col(L.wall, '#2a1620'), p1: col(L.p1, '#ff3d8b'), p2: col(L.p2, '#7c3aed'),
      grid: L.grid !== false, snap: L.snap !== false, items: [] };
    (Array.isArray(L.items) ? L.items : []).slice(0, 400).forEach((r, i) => {
      if (!r || !TYPES[r.type]) return;
      const T = TYPES[r.type], tb = r.type === 'table';
      const shape = SHAPES.includes(r.shape) ? r.shape : 'round';
      const seats = clamp(Math.round(num(r.seats, 0)), 0, 60);
      const sz = tb ? tableSize(shape, seats || 8) : { w: T.w, h: T.h };
      n.items.push({
        id: String(r.id || 'i' + i).slice(0, 60), type: r.type,
        x: clamp(num(r.x, n.w / 2), 0, n.w), y: clamp(num(r.y, n.h / 2), 0, n.h),
        w: clamp(num(r.w, sz.w), 0.2, 100), h: clamp(num(r.h, sz.h), 0.2, 100),
        rot: num(r.rot, 0) % 360, color: col(r.color, ''), label: String(r.label || '').slice(0, 40),
        tableId: r.tableId !== undefined && r.tableId !== null ? String(r.tableId).slice(0, 60) : '',
        shape: tb ? shape : '', seats: tb ? seats : 0, side: r.side === 'groom' || r.side === 'bride' ? r.side : ''
      });
    });
    return n;
  }

  function blank() {
    const w = 30, h = 20, top = 4, bot = h - 0.8;
    const mk = (id, type, x, y, ww, hh) => ({ id, type, x, y, w: ww, h: hh });
    return norm({ w, h, items: [mk('i_rug', 'rug', w / 2, (top + bot) / 2, 2.2, bot - top), mk('i_stage', 'stage', w / 2, 2.4, 9, 3), mk('i_door', 'entrance', w / 2, h - 0.4, 3, 0.7)] });
  }

  const tf = it => 'translate(' + it.x + ' ' + it.y + ') rotate(' + (it.rot || 0) + ')';

  function chairs(it) {
    const n = Math.min(24, Math.max(0, it.seats || 0)), out = [], o = 0.3;
    if (!n) return out;
    if (it.shape === 'round') {
      const rx = it.w / 2 + o, ry = it.h / 2 + o;
      for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI - Math.PI / 2; out.push([rx * Math.cos(a), ry * Math.sin(a)]); }
      return out;
    }
    const sides = it.shape === 'head' ? ['top'] : (it.w > 1.6 * it.h ? ['top', 'bottom'] : ['top', 'right', 'bottom', 'left']);
    const cnt = sides.map(() => Math.floor(n / sides.length));
    for (let i = 0; i < n % sides.length; i++) cnt[i]++;
    sides.forEach((s, k) => {
      const c = cnt[k], len = (s === 'top' || s === 'bottom') ? it.w : it.h;
      for (let i = 0; i < c; i++) {
        const p = -len / 2 + (i + 0.5) * len / c;
        if (s === 'top') out.push([p, -it.h / 2 - o]); else if (s === 'bottom') out.push([p, it.h / 2 + o]);
        else if (s === 'left') out.push([-it.w / 2 - o, p]); else out.push([it.w / 2 + o, p]);
      }
    });
    return out;
  }

  const txt = (s, size, fill) => '<text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-family="Montserrat,Arial,sans-serif" font-weight="700" font-size="' +
    size.toFixed(2) + '" fill="' + fill + '">' + esc(s) + '</text>';
  const fit = (s, w, h, max) => clamp(Math.min(h * 0.55, w / (Math.max(1, String(s).length) * 0.62), max || 0.8), 0.25, max || 0.8);

  function itemSvg(it, o) {
    const T = TYPES[it.type], w = it.w, h = it.h, hw = w / 2, hh = h / 2;
    let b = '';
    if (it.type === 'table') {
      let fill = '#ffffff', stroke = '#8f1f4c';
      if (it.side === 'groom') { fill = '#dbe8fb'; stroke = '#3a7bd5'; } else if (it.side === 'bride') { fill = '#fde0ec'; stroke = '#d6407a'; }
      if (it.color) fill = it.color;
      const hot = o.target === it.id;
      if (hot) stroke = o.p1;
      chairs(it).forEach(c => { b += '<circle cx="' + c[0].toFixed(2) + '" cy="' + c[1].toFixed(2) + '" r=".2" fill="' + (hot ? o.p1 : '#cdb7c2') + '"/>'; });
      const sw = hot ? 0.16 : 0.08;
      b += it.shape === 'round'
        ? '<ellipse rx="' + hw + '" ry="' + hh + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>'
        : '<rect x="' + -hw + '" y="' + -hh + '" width="' + w + '" height="' + h + '" rx=".12" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>';
      const lab = it.label || 'Table';
      b += '<g transform="rotate(' + -(it.rot || 0) + ')">' + txt(lab, fit(lab, Math.min(w, h) * 1.1, Math.min(w, h) * 0.6, 0.55), '#2a1620') + '</g>';
      return o.target && !hot ? '<g opacity=".5">' + b + '</g>' : b;
    }
    const col = it.color || T.color;
    if (it.type === 'label') return txt(it.label || 'Text', clamp(h * 0.6, 0.3, 2), col);
    b = T.shape === 'ellipse'
      ? '<ellipse rx="' + hw + '" ry="' + hh + '" fill="' + col + '"/>'
      : '<rect x="' + -hw + '" y="' + -hh + '" width="' + w + '" height="' + h + '" rx=".08" fill="' + col + '"/>';
    if (it.type === 'dance') b += '<rect x="' + -hw + '" y="' + -hh + '" width="' + w + '" height="' + h + '" fill="url(#hdp)"/>';
    if (it.type === 'rug') b += '<rect x="' + (-hw + 0.15) + '" y="' + (-hh + 0.15) + '" width="' + Math.max(0.1, w - 0.3) + '" height="' + Math.max(0.1, h - 0.3) + '" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".06"/>';
    const lab = it.label || T.label;
    if (lab) b += txt(lab, fit(lab, w, h, 0.7), T.text);
    return b;
  }

  function svg(L, o) {
    o = Object.assign({ p1: L.p1 }, o || {});
    const W = L.w, H = L.h, P = o.path;
    const TI = o.target ? L.items.find(i => i.id === o.target) : null;
    const S = L.items.find(i => i.type === 'entrance');
    let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" class="hall-svg" role="img" aria-label="Hall map">';
    s += '<defs><style>.hl-flow{animation:hlf 1s linear infinite}@keyframes hlf{to{stroke-dashoffset:-1.15}}' +
      '.hl-pulse{transform-box:fill-box;transform-origin:center;animation:hlp 1.5s ease-out infinite}@keyframes hlp{from{transform:scale(.4);opacity:.7}to{transform:scale(1.7);opacity:0}}' +
      '@media(prefers-reduced-motion:reduce){.hl-flow,.hl-pulse{animation:none}}</style>' +
      '<pattern id="hdp" width="1.6" height="1.6" patternUnits="userSpaceOnUse"><rect width=".8" height=".8" fill="#fff" fill-opacity=".14"/><rect x=".8" y=".8" width=".8" height=".8" fill="#fff" fill-opacity=".14"/></pattern>' +
      '<pattern id="hgr" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#000" stroke-opacity=".08" stroke-width=".02"/></pattern>';
    if (P) s += '<linearGradient id="hgrad" gradientUnits="userSpaceOnUse" x1="' + P.start.x + '" y1="' + P.start.y + '" x2="' + (P.goal.x + 0.001) + '" y2="' + P.goal.y + '"><stop offset="0" stop-color="' + L.p1 + '"/><stop offset="1" stop-color="' + L.p2 + '"/></linearGradient>';
    s += '</defs><rect width="' + W + '" height="' + H + '" fill="' + L.floor + '"/>';
    if (o.grid) s += '<rect width="' + W + '" height="' + H + '" fill="url(#hgr)"/>';
    s += '<rect x=".15" y=".15" width="' + (W - 0.3) + '" height="' + (H - 0.3) + '" fill="none" stroke="' + L.wall + '" stroke-width=".3"/>';
    L.items.map((it, i) => [it, i]).sort((a, b) => (TYPES[a[0].type].z - TYPES[b[0].type].z) || (a[1] - b[1])).forEach(([it]) => {
      const pad = it.type === 'table' ? 0.6 : 0.3;
      s += '<g data-id="' + esc(it.id) + '" transform="' + tf(it) + '">';
      if (o.edit) s += '<rect x="' + (-it.w / 2 - pad) + '" y="' + (-it.h / 2 - pad) + '" width="' + (it.w + pad * 2) + '" height="' + (it.h + pad * 2) + '" fill="transparent"/>';
      s += itemSvg(it, o);
      if (o.edit && o.sel === it.id) s += '<rect x="' + (-it.w / 2 - pad) + '" y="' + (-it.h / 2 - pad) + '" width="' + (it.w + pad * 2) + '" height="' + (it.h + pad * 2) + '" fill="none" stroke="#d6407a" stroke-width=".08" stroke-dasharray=".25 .15"/>';
      s += '</g>';
    });
    if (P) {
      s += '<path d="' + P.d + '" fill="none" stroke="' + L.p2 + '" stroke-opacity=".22" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>';
      s += '<path class="' + (P.fallback ? '' : 'hl-flow') + '" d="' + P.d + '" fill="none" stroke="url(#hgrad)" stroke-width=".34" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray=".7 .45"/>';
      s += '<path id="hl-done" d="' + P.d + '" fill="none" stroke="url(#hgrad)" stroke-width=".46" stroke-linecap="round" stroke-linejoin="round" style="stroke-dasharray:0 9999"/>';
    }
    if (o.you && S) {
      s += '<g transform="translate(' + S.x + ' ' + S.y + ')"><circle class="hl-pulse" r=".8" fill="' + L.p1 + '" fill-opacity=".45"/><circle r=".34" fill="' + L.p1 + '" stroke="#fff" stroke-width=".12"/></g>';
      s += '<text x="' + S.x + '" y="' + (S.y - 1.1) + '" text-anchor="middle" font-family="Montserrat,Arial,sans-serif" font-weight="700" font-size=".55" fill="#2a1620" stroke="#fff" stroke-width=".22" paint-order="stroke">You are here</text>';
    }
    if (TI) {
      s += '<g transform="translate(' + TI.x + ' ' + TI.y + ')"><circle class="hl-pulse" r="1" fill="' + L.p2 + '" fill-opacity=".45"/><circle r=".3" fill="' + L.p2 + '" stroke="#fff" stroke-width=".1"/></g>';
      s += '<text x="' + TI.x + '" y="' + (TI.y - Math.max(TI.w, TI.h) / 2 - 0.95) + '" text-anchor="middle" font-family="Montserrat,Arial,sans-serif" font-weight="700" font-size=".6" fill="' + L.p2 + '" stroke="#fff" stroke-width=".25" paint-order="stroke">YOUR TABLE</text>';
    }
    if (P) s += '<g id="hl-dot" transform="translate(' + P.start.x + ' ' + P.start.y + ')"><circle class="hl-pulse" r=".7" fill="' + L.p1 + '" fill-opacity=".5"/><circle r=".42" fill="#fff"/><circle r=".29" fill="' + L.p1 + '"/></g>';
    return s + '</svg>';
  }

  /* is the point inside the (turned) rectangle of an item, grown by m metres */
  function inRect(it, px, py, m) {
    const r = (it.rot || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), dx = px - it.x, dy = py - it.y;
    return Math.abs(dx * c + dy * s) <= it.w / 2 + m && Math.abs(-dx * s + dy * c) <= it.h / 2 + m;
  }

  /* route from the first Entrance to a table. Returns null when there is no entrance or table. */
  function plan(L, targetId) {
    const T = L.items.find(i => i.id === targetId), S = L.items.find(i => i.type === 'entrance');
    if (!T || !S) return null;
    const g = 0.25, cols = Math.ceil(L.w / g), rows = Math.ceil(L.h / g), N = cols * rows;
    const start = { x: S.x, y: S.y }, goal = { x: T.x, y: T.y };
    const cx = x => clamp(Math.floor(x / g), 0, cols - 1), cy = y => clamp(Math.floor(y / g), 0, rows - 1);
    const obs = L.items.filter(i => TYPES[i.type].blocks && i.id !== T.id);

    function search(m) {
      const blk = new Uint8Array(N);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const px = (x + 0.5) * g, py = (y + 0.5) * g;
        let b = px < 0.35 || py < 0.35 || px > L.w - 0.35 || py > L.h - 0.35;
        for (let k = 0; !b && k < obs.length; k++) b = inRect(obs[k], px, py, (obs[k].type === 'table' ? 0.45 : 0.3) * m);
        if (Math.hypot(px - start.x, py - start.y) < 1.1) b = false;       // always able to step in from the door
        blk[y * cols + x] = b ? 1 : 0;
      }
      const s0 = cy(start.y) * cols + cx(start.x), g0 = cy(goal.y) * cols + cx(goal.x);
      blk[g0] = 0;
      const G = new Float32Array(N).fill(1e9), P = new Int32Array(N).fill(-1), C = new Uint8Array(N), hp = [];
      const push = (f, i) => { hp.push([f, i]); let k = hp.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (hp[p][0] <= hp[k][0]) break; [hp[p], hp[k]] = [hp[k], hp[p]]; k = p; } };
      const pop = () => { const t = hp[0], l = hp.pop(); if (hp.length) { hp[0] = l; let k = 0; for (;;) { const a = 2 * k + 1, c = a + 1; let m2 = k; if (a < hp.length && hp[a][0] < hp[m2][0]) m2 = a; if (c < hp.length && hp[c][0] < hp[m2][0]) m2 = c; if (m2 === k) break; [hp[m2], hp[k]] = [hp[k], hp[m2]]; k = m2; } } return t; };
      const gx = g0 % cols, gy = (g0 / cols) | 0;
      const hf = i => { const dx = Math.abs(i % cols - gx), dy = Math.abs(((i / cols) | 0) - gy); return dx + dy - 0.586 * Math.min(dx, dy); };
      G[s0] = 0; push(hf(s0), s0);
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
      let k = cells.findIndex(c => inRect(T, c.x, c.y, 0.65));     // stop at the chairs of the table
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
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, d = Math.hypot(dx, dy);
      if (d < 0.05) continue;
      const u = { x: dx / d, y: dy / d };
      const a = Math.atan2(prev.x * u.y - prev.y * u.x, prev.x * u.x + prev.y * u.y) * 180 / Math.PI;   // y points down: positive = right turn
      const turn = Math.abs(a) < 25 ? 'straight' : Math.abs(a) > 150 ? 'back' : a > 0 ? 'right' : 'left';
      const last = steps[steps.length - 1];
      if (turn === 'straight' && last) { last.d += d; last.to = cum + d; } else steps.push({ turn, d, from: cum, to: cum + d });
      cum += d; prev = u;
    }
    steps.forEach((s, idx) => {
      const m = Math.max(1, Math.round(s.d)), n = Math.max(1, Math.round(s.d / 0.7));
      const where = s.turn === 'straight' ? (idx ? 'Keep going straight' : 'Walk straight ahead') : s.turn === 'back' ? 'Turn around' : 'Turn ' + s.turn;
      s.text = where + ' for ' + m + ' m (about ' + n + ' steps)';
    });
    steps.push({ turn: 'end', d: 0, from: len, to: len, text: 'Your table is right here. Enjoy the celebration!' });
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ');
    return { pts, len, steps, d, start, goal, fallback };
  }

  window.HALL = { TYPES, SHAPES, esc, norm, blank, tableSize, tf, svg, plan, chairs };
})();