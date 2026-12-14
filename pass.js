/* pass.js — draws the guest gate pass as a PNG on a canvas.
   ONE shared file: the dashboard and the guest ticket page both load it.
   Keep the two copies identical (upload the same file to both places).

   - If the event has a pass design (graphic + layout saved from the dashboard's
     "Pass design" tab), the pass is drawn on that graphic.
   - Otherwise (or if anything goes wrong) the built-in pink design is used,
     so a pass always works. */

if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min((typeof r === 'number' ? r : (Array.isArray(r) ? r[0] : 0)) || 0, w / 2, h / 2);
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
  };
}

const EVENT = { couple: "Emma & Lucas", date: "Saturday, 17 July 2027", time: "11:00 AM", place: "Lagos, Nigeria", planner: "Planned by Ever After Events" };

/* Where things go on a custom graphic. Numbers are percentages of the graphic. */
const DEFAULT_PASS_LAYOUT = {
  qrX: 50,            // horizontal centre of the QR box (50 = middle)
  qrY: 45,            // distance of the QR box from the top
  qrW: 50,            // width of the QR box
  showName: false, nameY: 38,
  showGuests: false, guestsY: 42,
  showCode: true,                  // ticket code under the QR
  codeFontSize: 3.2,               // ticket-code font size as a percentage of the graphic width
  textColor: '#2a1620'
};

let PASS_DESIGN = null;   // { src, layout } for the current event, or null
let PASS_READY = null;    // optional promise; makePass waits for it (design still loading)

function setPassDesign(d) { PASS_DESIGN = d || null; }
function setPassReady(p) { PASS_READY = p || null; }

/* Turns a row from the pass_designs table into a design object. */
function passDesignFromRow(row, baseUrl) {
  if (!row || !row.template) return null;
  const path = String(row.template).split('/').map(encodeURIComponent).join('/');
  return {
    src: String(baseUrl).replace(/\/$/, '') + '/storage/v1/object/public/pass-designs/' + path,
    layout: Object.assign({}, DEFAULT_PASS_LAYOUT, row.layout || {})
  };
}

const _passImgs = new Map();
function loadPassImg(src) {
  if (_passImgs.has(src)) return _passImgs.get(src);
  const p = new Promise((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';             // lets the canvas export the finished pass
    i.onload = () => resolve(i);
    i.onerror = () => { _passImgs.delete(src); reject(new Error('Could not load the pass graphic')); };
    i.src = src;
  });
  _passImgs.set(src, p);
  return p;
}

/* Main entry point used everywhere. */
async function makePass(r) {
  if (PASS_READY) { try { await PASS_READY; } catch (e) {} }
  return makePassWith(r, PASS_DESIGN);
}

/* Same as makePass, but with an explicit design (used by the dashboard preview). */
async function makePassWith(r, design) {
  try {
    await Promise.all([
      document.fonts.load('700 40px "Playfair Display"'),
      document.fonts.load('600 20px Montserrat'),
      document.fonts.load('500 20px Montserrat')
    ]);
  } catch (e) {}
  if (design && design.src) {
    try { return await drawDesignPass(r, design); }
    catch (e) { console.warn('Pass design not used:', e); }   // fall back to the built-in design
  }
  return drawClassicPass(r);
}

/* ---------- your own graphic + QR in its white space ---------- */
async function drawDesignPass(r, d) {
  const L = Object.assign({}, DEFAULT_PASS_LAYOUT, d.layout || {});
  const bg = await loadPassImg(d.src);
  const W = Math.min(1200, bg.naturalWidth);
  const H = Math.round(W * bg.naturalHeight / bg.naturalWidth);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.textAlign = 'center';
  x.drawImage(bg, 0, 0, W, H);
  x.getImageData(0, 0, 1, 1);                 // throws if the browser blocked the graphic (then we fall back)

  const cx = L.qrX / 100 * W;
  const T = (t, y, font, ls) => { x.font = font; x.fillStyle = L.textColor; x.letterSpacing = ls || '0px'; x.fillText(t, cx, y); };

  /* QR on a white box that always keeps a 4-module white border so it scans reliably */
  const q = qrcode(0, 'M'); q.addData(r.ticket_code); q.make();
  const n = q.getModuleCount();
  const cell = Math.max(2, Math.floor((L.qrW / 100 * W) / (n + 8)));
  const pad = cell * 4, size = cell * n, box = size + pad * 2;
  const codeFontSize = Math.min(8, Math.max(1, Number(L.codeFontSize) || DEFAULT_PASS_LAYOUT.codeFontSize));
  const nameGap = W * 0.057, codeGap = L.showCode ? W * codeFontSize / 100 * 1.5 : 0;
  const bx = cx - box / 2;
  const by = Math.max(0, Math.min(L.qrY / 100 * H, H - box - nameGap - codeGap - W * 0.02));
  x.fillStyle = '#fff';
  x.beginPath(); x.roundRect(bx, by, box, box, Math.round(W * 0.015)); x.fill();
  x.fillStyle = '#000';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(bx + pad + j * cell, by + pad + i * cell, cell, cell);

  const name = String(r.name || '');
  const maxW = Math.max(box, Math.min(W * 0.9, 2 * Math.min(cx, W - cx) - W * 0.04));
  const nameFont = s => `700 ${s}px "Playfair Display", Georgia, serif`;
  let fs = Math.round(W * 0.042);
  x.letterSpacing = '0px';
  while (fs > 14) { x.font = nameFont(fs); if (x.measureText(name).width <= maxW) break; fs -= 2; }
  T(name, by + box + nameGap, nameFont(fs));

  if (L.showCode) {
    const scale = codeFontSize / DEFAULT_PASS_LAYOUT.codeFontSize;
    T(r.ticket_code, by + box + nameGap + codeGap, `600 ${Math.round(W * codeFontSize / 100)}px Montserrat, sans-serif`, `${6 * scale}px`);
  }

  if (d.guide) {                                // optional red outline (dashboard preview only)
    x.save(); x.strokeStyle = 'red'; x.lineWidth = 3; x.setLineDash([12, 8]); x.strokeRect(bx, by, box, box); x.restore();
  }
  return c;
}

/* ---------- built-in pink design (fallback) ---------- */
function drawClassicPass(r) {
  const W = 800, H = 1250, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.textAlign = 'center';
  const T = (t, y, font, col, ls) => { x.font = font; x.fillStyle = col; x.letterSpacing = ls || '0px'; x.fillText(t, W / 2, y); };

  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#ffc2d9'); g.addColorStop(.5, '#ee6fa0'); g.addColorStop(1, '#c2275f');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fffafb'; x.beginPath(); x.roundRect(40, 40, W - 80, H - 80, 28); x.fill();
  x.strokeStyle = '#f1c5d6'; x.lineWidth = 2; x.beginPath(); x.roundRect(60, 60, W - 120, H - 120, 20); x.stroke();

  T('WEDDING PASS', 130, '600 24px Montserrat, sans-serif', '#d6407a', '6px');
  T(EVENT.couple, 215, '700 58px "Playfair Display", Georgia, serif', '#2a1620', '1px');
  T(EVENT.date + ' · ' + EVENT.time, 270, '500 24px Montserrat, sans-serif', '#6b4a58', '1px');
  T(EVENT.place, 305, '500 22px Montserrat, sans-serif', '#6b4a58', '1px');

  const nm = String(r.name).toUpperCase();
  let fs = 46; x.letterSpacing = '0px';
  while (fs > 22) {
    x.font = `700 ${fs}px "Playfair Display", Georgia, serif`;
    if (x.measureText(nm).width < W - 200) break;
    fs -= 2;
  }
  const q = qrcode(0, 'M'); q.addData(r.ticket_code); q.make();
  const n = q.getModuleCount(), cell = Math.floor(440 / n), size = cell * n, ox = (W - size) / 2, oy = 390;
  x.fillStyle = '#fff'; x.fillRect(ox - 28, oy - 28, size + 56, size + 56);
  x.strokeStyle = '#f1c5d6'; x.lineWidth = 2; x.strokeRect(ox - 28, oy - 28, size + 56, size + 56);
  x.fillStyle = '#2a1620';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect(ox + j * cell, oy + i * cell, cell, cell);

  T(nm, oy + size + 90, `700 ${fs}px "Playfair Display", Georgia, serif`, '#8f1f4c', '2px');
  T(r.ticket_code, oy + size + 160, '600 34px Montserrat, sans-serif', '#2a1620', '8px');
  T('Present this QR code at the gate', oy + size + 215, '500 22px Montserrat, sans-serif', '#d6407a', '2px');
  T(EVENT.planner, H - 115, '500 20px Montserrat, sans-serif', '#6b4a58', '2px');
  return c;
}