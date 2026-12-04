'use strict';
/* Board — simple infinite whiteboard. Plain JS, no build step. */
(() => {
const APP_VERSION = '1.6.0';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#canvas'), ctx = canvas.getContext('2d'), stage = $('#stage');
const ta = $('#textEditor');
const mctx = document.createElement('canvas').getContext('2d');
const FONT = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const Chem = window.BoardChem, Mol = window.BoardMol, Rx = window.BoardReact, Ink = window.BoardInk;
const LONG_PRESS_MS = 550;
const PALM_AREA = 60 * 60;   // touch contact bigger than this (px²) is treated as a palm

const PALETTES = {
  'Default':   ['#1e1e1e', '#ffffff', '#868e96', '#e03131', '#f08c00', '#ffd43b', '#2f9e44', '#1971c2', '#7048e8', '#c2255c'],
  'Markers':   ['#111111', '#1c4fd8', '#d62828', '#1b8a3a', '#7b2cbf', '#e85d04'],
  'Pastel':    ['#ffadad', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff', '#ffc6ff', '#fffffc', '#d3d3d3'],
  'Neon':      ['#ff073a', '#ff9f1c', '#fff01f', '#39ff14', '#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5', '#ffffff', '#000000'],
  'Earth':     ['#3d2c1e', '#6b4f3a', '#a47148', '#d4a373', '#e9c46a', '#606c38', '#283618', '#8d99ae', '#bc4749', '#f2e8cf'],
  'Grayscale': ['#000000', '#222222', '#444444', '#666666', '#888888', '#aaaaaa', '#cccccc', '#e6e6e6', '#ffffff'],
  'Chalk':     ['#ffffff', '#fff3b0', '#ffb4a2', '#b5e48c', '#a2d2ff', '#cdb4db', '#ffd6ff', '#f8edeb'],
};
const MY_COLORS = 'My colors';
const BG_PRESETS = ['#ffffff', '#f7f5ef', '#fff8c6', '#e8f0fe', '#e9ecef', '#1e1e1e', '#263238', '#2d4a3a', '#1d2b4a', '#3b2f2f'];
const TOOL_KEYS = { v: 'select', 1: 'select', h: 'hand', p: 'pen', 2: 'pen', e: 'eraser', 3: 'eraser', l: 'line', 4: 'line',
  5: 'arrow', 6: 'rect', b: 'rect', 7: 'ellipse', o: 'ellipse', t: 'text', 8: 'text', k: 'stamp', 9: 'stamp', m: 'mol', 0: 'mol' };
const BOXY = new Set(['rect', 'ellipse', 'stamp']);   // objects stored as a box (x1,y1,x2,y2) + rotation

// ---------------------------------------------------------------- prefs
// handwriting the user has taught (corrections), kept on this device
const INK_KEY = 'board_ink_v1';
try { Ink.setSamples(JSON.parse(localStorage.getItem(INK_KEY) || '{}')); } catch { /* ignore */ }
const saveInk = () => { try { localStorage.setItem(INK_KEY, JSON.stringify(Ink.samples())); } catch { /* full: keep going */ } };
const prefs = (() => { try { return JSON.parse(localStorage.getItem('board_prefs') || '{}') || {}; } catch { return {}; } })();
let paletteName = PALETTES[prefs.palette] || prefs.palette === MY_COLORS ? prefs.palette : 'Default';
let customColors = Array.isArray(prefs.custom) ? prefs.custom.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
let color = /^#[0-9a-f]{6}$/i.test(prefs.color || '') ? prefs.color : '#1e1e1e';
const toolSize = Object.assign({ pen: 4, eraser: 20, line: 3, arrow: 3, rect: 3, ellipse: 3, text: 32, stamp: 2.5, mol: 28 }, prefs.toolSize || {});
let fillMode = ['none', 'light', 'solid'].includes(prefs.fill) ? prefs.fill : 'none';
let formulaOn = prefs.formula !== false;   // Formula text on by default
let stampKind = Chem.STAMPS[prefs.stampKind] ? prefs.stampKind : 'beaker';
let molStyle = ['letters', 'colors', 'balls'].includes(prefs.molStyle) ? prefs.molStyle : 'letters';
let molLP = prefs.molLP === true;                          // show lone pairs (Lewis dots) on new molecules
let molElemMode = prefs.molElemMode === 'change' ? 'change' : 'add';
function savePrefs() {
  try {
    localStorage.setItem('board_prefs', JSON.stringify({ palette: paletteName, custom: customColors, color, toolSize, fill: fillMode,
      formula: formulaOn, stampKind, molStyle, molLP, molElemMode, tv: tvMode, cube: cubePos, cubeTab, cubeSize, cubePinned, cubeWasOpen: tvMode && !document.getElementById('cubePanel').hidden }));
  } catch { /* storage blocked: prefs just won't persist */ }
}

// ---------------------------------------------------------------- state
const newPage = (bg = '#ffffff', pattern = 'dots') => ({ id: uid(), bg, pattern, objects: [], view: { px: 0, py: 0, z: 1 } });
let pages = [newPage()];
let current = 0;
const page = () => pages[current];
let selection = new Set();
let tool = 'pen';
let undoStack = [], redoStack = [];
let lastCoalesce = { key: '', t: 0 };
let dirty = false, fileHandle = null, fileName = 'Untitled';
let dpr = 1, W = 0, H = 0, renderQueued = false;
let drawing = null;          // object being drawn
let drag = null;             // current pointer action
let modal = null;            // Blender-style G/S/R transform
let editingObj = null, editingIsNew = false;
let clipboard = null;
let hoverId = null;
let longPress = null;
let suppressMenu = false;
let cubePos = prefs.cube && isFinite(prefs.cube.x) ? { x: +prefs.cube.x, y: +prefs.cube.y } : { x: 12, y: 12 };
let cubeTab = ['tools', 'color', 'lab', 'page', 'file'].includes(prefs.cubeTab) ? prefs.cubeTab : 'tools';
let cubeSize = prefs.cubeSize && isFinite(prefs.cubeSize.w) ? { w: +prefs.cubeSize.w, h: isFinite(prefs.cubeSize.h) ? +prefs.cubeSize.h : 0 } : null;
let cubePinned = prefs.cubePinned === true;
let tvMode = false;         // TV / touch mode: UI in the floating cube, finger-sized hit areas
let touchMode = false;       // last pointer was a finger (or we're in TV mode)
let lastTap = null;
const ignored = new Set();   // pointer ids rejected as palms
const slop = () => touchMode ? 14 : 7;              // px a press may wiggle and still count as a tap/hold
const hitTolPx = () => touchMode ? 16 : 5;          // px around lines that still counts as touching them
const pointers = new Map();  // touch pointers for pinch
const mouse = { sx: 0, sy: 0, wx: 0, wy: 0 };
const chemSel = { atoms: new Set(), bonds: new Set() };   // chem select mode: "molId|atomId" and "molId|bondId"
let chemHover = null;        // { key, mol, atom | bond } under the pointer in chem select mode

// ---------------------------------------------------------------- undo
function snapshot() {
  return JSON.stringify({ current, pages: pages.map(p => ({ id: p.id, bg: p.bg, pattern: p.pattern, objects: p.objects })) });
}
function restore(s) {
  const d = JSON.parse(s);
  const views = new Map(pages.map(p => [p.id, p.view]));
  pages = d.pages.map(p => ({ ...p, view: views.get(p.id) || { px: 0, py: 0, z: 1 } }));
  current = clamp(d.current, 0, pages.length - 1);
  const ids = new Set(page().objects.map(o => o.id));
  selection = new Set([...selection].filter(id => ids.has(id)));
  pruneChem();
  structureChanged();
}
function pushUndo(key) {
  const now = performance.now();
  if (key && lastCoalesce.key === key && now - lastCoalesce.t < 900) { lastCoalesce.t = now; markDirty(); return; }
  lastCoalesce = { key: key || '', t: now };
  undoStack.push(snapshot());
  if (undoStack.length > 300) undoStack.shift();
  redoStack.length = 0;
  markDirty();
}
function undo() { finishInteractions(); if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); lastCoalesce.key = ''; markDirty(); }
function redo() { finishInteractions(); if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); lastCoalesce.key = ''; markDirty(); }
function markDirty() { if (!dirty) { dirty = true; updateTitle(); } }

// ---------------------------------------------------------------- geometry
function rotPt(x, y, cx, cy, a) {
  const c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
const textCache = new Map();
function textMetrics(o) {
  const key = o.size + '|' + (o.chem ? 'f|' : 'p|') + o.text;
  let m = textCache.get(key);
  if (!m) {
    const lines = (o.chem ? Chem.formatChem(o.text) : o.text).split('\n');
    mctx.font = `${o.size}px ${FONT}`;
    let w = 0;
    for (const l of lines) w = Math.max(w, mctx.measureText(l).width);
    m = { w: Math.max(w, o.size * 0.4), h: lines.length * o.size * 1.25, lines };
    if (textCache.size > 500) textCache.clear();
    textCache.set(key, m);
  }
  return m;
}
function boxOf(o) {
  if (o.type === 'mol') return Mol.bounds(o);
  if (o.type === 'text') { const m = textMetrics(o); return { x: o.x, y: o.y, w: m.w, h: m.h }; }
  return { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) };
}
function setBox(o, cx, cy, hw, hh) { o.x1 = cx - hw; o.y1 = cy - hh; o.x2 = cx + hw; o.y2 = cy + hh; }
const headLen = o => Math.max(12, o.size * 3.5);
function outlinePoly(o) {
  if (o.type === 'stroke' || o.type === 'line' || o.type === 'arrow') {
    let pad = o.size / 2 + (o.type === 'arrow' ? headLen(o) * 0.5 : 0);
    const P = o.type === 'stroke' ? o.pts : [o.x1, o.y1, o.x2, o.y2];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
    return [[x0 - pad, y0 - pad], [x1 + pad, y0 - pad], [x1 + pad, y1 + pad], [x0 - pad, y1 + pad]];
  }
  const b = boxOf(o), pad = o.type === 'text' ? 2 : o.size / 2;
  let pts = [[b.x - pad, b.y - pad], [b.x + b.w + pad, b.y - pad], [b.x + b.w + pad, b.y + b.h + pad], [b.x - pad, b.y + b.h + pad]];
  if (o.rot) {
    const cx = o.type === 'text' ? o.x : b.x + b.w / 2, cy = o.type === 'text' ? o.y : b.y + b.h / 2;
    pts = pts.map(p => rotPt(p[0], p[1], cx, cy, o.rot));
  }
  return pts;
}
function boundsOf(list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of list) for (const [x, y] of outlinePoly(o)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return list.length ? { x0, y0, x1, y1 } : null;
}
function hitObj(o, x, y, tol) {
  switch (o.type) {
    case 'stroke': {
      const P = o.pts, r = tol + o.size / 2;
      if (P.length === 2) return Math.hypot(x - P[0], y - P[1]) <= r;
      for (let i = 0; i < P.length - 2; i += 2) if (distSeg(x, y, P[i], P[i + 1], P[i + 2], P[i + 3]) <= r) return true;
      return false;
    }
    case 'line': case 'arrow':
      return distSeg(x, y, o.x1, o.y1, o.x2, o.y2) <= tol + o.size / 2;
    case 'mol': return !!molHit(o, x, y, tol);
    case 'graph': { const b = boxOf(o); return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol; }
    case 'text': {
      const m = textMetrics(o), [lx, ly] = o.rot ? rotPt(x, y, o.x, o.y, -o.rot) : [x, y];
      return lx >= o.x - tol && lx <= o.x + m.w + tol && ly >= o.y - tol && ly <= o.y + m.h + tol;
    }
    case 'rect': case 'ellipse': case 'stamp': {
      const b = boxOf(o), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const [lx, ly] = o.rot ? rotPt(x, y, cx, cy, -o.rot) : [x, y];
      const filled = o.type === 'stamp' || (o.fill && o.fill !== 'none'), r = tol + o.size / 2;   // a stamp counts as solid
      if (o.type === 'stamp') return lx >= b.x - r && lx <= b.x + b.w + r && ly >= b.y - r && ly <= b.y + b.h + r;
      if (o.type === 'rect') {
        const ox = Math.max(b.x - lx, 0, lx - b.x - b.w), oy = Math.max(b.y - ly, 0, ly - b.y - b.h);
        const out = Math.hypot(ox, oy);
        if (out > 0) return out <= r;
        if (filled) return true;
        return Math.min(lx - b.x, b.x + b.w - lx, ly - b.y, b.y + b.h - ly) <= r;
      }
      const rx = Math.max(b.w / 2, 0.5), ry = Math.max(b.h / 2, 0.5);
      const dn = Math.hypot((lx - cx) / rx, (ly - cy) / ry);
      if (filled && dn <= 1) return true;
      const d = dn > 1e-6 ? Math.hypot(lx - cx, ly - cy) / dn * Math.abs(dn - 1) : Math.min(rx, ry);
      return d <= r;
    }
  }
  return false;
}
function topHit(x, y) {
  const objs = page().objects, tol = hitTolPx() / page().view.z;
  for (let i = objs.length - 1; i >= 0; i--) if (objs[i] !== editingObj && hitObj(objs[i], x, y, tol)) return objs[i];
  return null;
}

// ---------------------------------------------------------------- transforms
function translateObj(o, dx, dy) {
  if (o.type === 'stroke') { for (let i = 0; i < o.pts.length; i += 2) { o.pts[i] += dx; o.pts[i + 1] += dy; } }
  else if (o.type === 'text') { o.x += dx; o.y += dy; }
  else if (o.type === 'mol') { for (const a of o.atoms) { a.x += dx; a.y += dy; } }
  else { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
}
function scaleObj(o, cx, cy, sx, sy) {
  const u = Math.sqrt(Math.abs(sx * sy)) || 0.01;
  const f = (x, y) => [cx + (x - cx) * sx, cy + (y - cy) * sy];
  if (o.type === 'stroke') {
    for (let i = 0; i < o.pts.length; i += 2) [o.pts[i], o.pts[i + 1]] = f(o.pts[i], o.pts[i + 1]);
    o.size = Math.max(0.3, o.size * u);
  } else if (o.type === 'line' || o.type === 'arrow') {
    [o.x1, o.y1] = f(o.x1, o.y1); [o.x2, o.y2] = f(o.x2, o.y2);
    o.size = Math.max(0.3, o.size * u);
  } else if (o.type === 'text') {
    [o.x, o.y] = f(o.x, o.y);
    o.size = Math.max(2, o.size * u);
  } else if (o.type === 'mol') {
    for (const a of o.atoms) [a.x, a.y] = f(a.x, a.y);
    o.fs = Math.max(2, o.fs * u); o.size = Math.max(0.3, o.size * u);
  } else {
    if (!o.rot) { [o.x1, o.y1] = f(o.x1, o.y1); [o.x2, o.y2] = f(o.x2, o.y2); }
    else {
      const b = boxOf(o), [ncx, ncy] = f(b.x + b.w / 2, b.y + b.h / 2);
      let hw = b.w / 2, hh = b.h / 2;
      const s = Math.abs(Math.sin(o.rot)), c = Math.abs(Math.cos(o.rot));
      if (s < 1e-3) { hw *= Math.abs(sx); hh *= Math.abs(sy); }
      else if (c < 1e-3) { hw *= Math.abs(sy); hh *= Math.abs(sx); }
      else { hw *= u; hh *= u; }
      setBox(o, ncx, ncy, hw, hh);
    }
    o.size = Math.max(0.3, o.size * u);
  }
}
function rotateObj(o, cx, cy, a) {
  if (o.type === 'stroke') { for (let i = 0; i < o.pts.length; i += 2) [o.pts[i], o.pts[i + 1]] = rotPt(o.pts[i], o.pts[i + 1], cx, cy, a); }
  else if (o.type === 'line' || o.type === 'arrow') { [o.x1, o.y1] = rotPt(o.x1, o.y1, cx, cy, a); [o.x2, o.y2] = rotPt(o.x2, o.y2, cx, cy, a); }
  else if (o.type === 'text') { [o.x, o.y] = rotPt(o.x, o.y, cx, cy, a); o.rot = (o.rot || 0) + a; }
  else if (o.type === 'mol') { for (const t of o.atoms) [t.x, t.y] = rotPt(t.x, t.y, cx, cy, a); }   // labels stay upright
  else {
    const b = boxOf(o), [ncx, ncy] = rotPt(b.x + b.w / 2, b.y + b.h / 2, cx, cy, a);
    setBox(o, ncx, ncy, b.w / 2, b.h / 2);
    o.rot = (o.rot || 0) + a;
  }
}
// originals for transforms that are recomputed every move (and can be cancelled)
function captureOrigs(list) { return list.map(o => { if (BOXY.has(o.type) || o.type === 'text') o.rot = o.rot || 0; return [o, clone(o)]; }); }
function resetOrigs(origs) { for (const [o, c] of origs) Object.assign(o, clone(c)); }

// ---------------------------------------------------------------- view
const toWorld = (sx, sy) => { const v = page().view; return [(sx - v.px) / v.z, (sy - v.py) / v.z]; };
const toScreen = (wx, wy) => { const v = page().view; return [wx * v.z + v.px, wy * v.z + v.py]; };
function setMouse(sx, sy) { mouse.sx = sx; mouse.sy = sy; [mouse.wx, mouse.wy] = toWorld(sx, sy); }
function zoomAt(sx, sy, f) {
  const v = page().view, nz = clamp(v.z * f, 0.05, 30);
  const wx = (sx - v.px) / v.z, wy = (sy - v.py) / v.z;
  v.z = nz; v.px = sx - wx * nz; v.py = sy - wy * nz;
  viewChanged();
}
function fitView() {
  const p = page(), b = boundsOf(p.objects), v = p.view;
  if (!b) { v.z = 1; v.px = W / 2; v.py = H / 2; viewChanged(); return; }
  const pad = 60, bw = Math.max(b.x1 - b.x0, 1), bh = Math.max(b.y1 - b.y0, 1);
  v.z = clamp(Math.min((W - pad * 2) / bw, (H - pad * 2) / bh), 0.05, 4);
  v.px = W / 2 - (b.x0 + bw / 2) * v.z; v.py = H / 2 - (b.y0 + bh / 2) * v.z;
  viewChanged();
}
function viewChanged() {
  $('#zoomVal').textContent = Math.round(page().view.z * 100) + '%';
  if (editingObj) placeTextEditor();
  requestRender();
}

// ---------------------------------------------------------------- rendering
function requestRender() { if (!renderQueued) { renderQueued = true; requestAnimationFrame(render); } }
function isDark(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
}
function drawPattern(c, p, v, w, h) {
  if (p.pattern === 'none') return;
  let step = 24;
  while (step * v.z < 12) step *= 2;
  const s = step * v.z;
  const ox = ((v.px % s) + s) % s, oy = ((v.py % s) + s) % s;
  c.fillStyle = c.strokeStyle = isDark(p.bg) ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.13)';
  c.lineWidth = 1;
  if (p.pattern === 'dots') {
    const r = clamp(s * 0.06, 0.8, 1.8);
    for (let x = ox; x < w; x += s) for (let y = oy; y < h; y += s) c.fillRect(x - r, y - r, r * 2, r * 2);
  } else {
    c.beginPath();
    if (p.pattern === 'grid') for (let x = ox; x < w; x += s) { c.moveTo(Math.round(x) + 0.5, 0); c.lineTo(Math.round(x) + 0.5, h); }
    for (let y = oy; y < h; y += s) { c.moveTo(0, Math.round(y) + 0.5); c.lineTo(w, Math.round(y) + 0.5); }
    c.stroke();
  }
}
function drawObj(c, o) {
  c.save();
  c.strokeStyle = c.fillStyle = o.color;
  c.lineWidth = o.size;
  c.lineCap = 'round'; c.lineJoin = 'round';
  switch (o.type) {
    case 'stroke': {
      const P = o.pts, n = P.length / 2;
      if (n === 1) { c.beginPath(); c.arc(P[0], P[1], o.size / 2, 0, Math.PI * 2); c.fill(); break; }
      c.beginPath(); c.moveTo(P[0], P[1]);
      for (let i = 1; i < n - 1; i++) {
        const x = P[i * 2], y = P[i * 2 + 1];
        c.quadraticCurveTo(x, y, (x + P[i * 2 + 2]) / 2, (y + P[i * 2 + 3]) / 2);
      }
      c.lineTo(P[(n - 1) * 2], P[(n - 1) * 2 + 1]);
      c.stroke();
      break;
    }
    case 'line': case 'arrow': {
      c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(o.x2, o.y2);
      if (o.type === 'arrow') {
        const a = Math.atan2(o.y2 - o.y1, o.x2 - o.x1), L = headLen(o);
        c.moveTo(o.x2 - L * Math.cos(a - 0.45), o.y2 - L * Math.sin(a - 0.45)); c.lineTo(o.x2, o.y2);
        c.lineTo(o.x2 - L * Math.cos(a + 0.45), o.y2 - L * Math.sin(a + 0.45));
      }
      c.stroke();
      break;
    }
    case 'rect': case 'ellipse': {
      const b = boxOf(o);
      c.translate(b.x + b.w / 2, b.y + b.h / 2);
      if (o.rot) c.rotate(o.rot);
      c.beginPath();
      if (o.type === 'rect') c.rect(-b.w / 2, -b.h / 2, b.w, b.h);
      else c.ellipse(0, 0, Math.max(b.w / 2, 0.01), Math.max(b.h / 2, 0.01), 0, 0, Math.PI * 2);
      if (o.fill && o.fill !== 'none') { c.globalAlpha = o.fill === 'light' ? 0.22 : 1; c.fill(); c.globalAlpha = 1; }
      c.stroke();
      break;
    }
    case 'text': {
      const m = textMetrics(o);
      c.translate(o.x, o.y);
      if (o.rot) c.rotate(o.rot);
      c.font = `${o.size}px ${FONT}`;
      c.textBaseline = 'top';
      m.lines.forEach((l, i) => c.fillText(l, 0, i * o.size * 1.25 + o.size * 0.1));
      break;
    }
    case 'stamp':
      Chem.drawStamp(c, o);
      break;
    case 'mol':
      Mol.draw(c, o, FONT);
      break;
    case 'graph':
      drawGraph(c, o);
      break;
  }
  c.restore();
}
function polyScreen(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); i ? c.lineTo(sx, sy) : c.moveTo(sx, sy); });
  c.closePath();
}
const handleSize = () => 12;
function selectionHandles() {
  if (tool !== 'select' || !selection.size || modal || editingObj) return null;
  const b = boundsOf(selectedObjs());
  if (!b) return null;
  const [x0, y0] = toScreen(b.x0, b.y0), [x1, y1] = toScreen(b.x1, b.y1);
  const hs = handleSize();
  return { b, x0, y0, x1, y1, corners: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], rot: [(x0 + x1) / 2, y0 - hs * 2.6] };
}
function render() {
  renderQueued = false;
  const p = page(), v = p.view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = p.bg; ctx.fillRect(0, 0, W, H);
  drawPattern(ctx, p, v, W, H);
  ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.px, dpr * v.py);
  for (const o of p.objects) if (o !== editingObj) drawObj(ctx, o);
  if (drawing) drawObj(ctx, drawing);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // overlays (screen space)
  const accent = '#1971c2';
  if (tool === 'select' && hoverId && !selection.has(hoverId) && !drag) {
    const o = p.objects.find(q => q.id === hoverId);
    if (o) { ctx.strokeStyle = 'rgba(25,113,194,0.5)'; ctx.lineWidth = 1; polyScreen(ctx, outlinePoly(o)); ctx.stroke(); }
  }
  if (selection.size) {
    ctx.strokeStyle = accent; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    for (const o of selectedObjs()) { polyScreen(ctx, outlinePoly(o)); ctx.stroke(); }
    ctx.setLineDash([]);
    const h = selectionHandles();
    if (h) {
      const hs = handleSize();
      if (selection.size > 1) { ctx.strokeStyle = accent; ctx.strokeRect(h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0); }
      ctx.beginPath(); ctx.moveTo((h.x0 + h.x1) / 2, h.y0); ctx.lineTo(h.rot[0], h.rot[1]); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.lineWidth = 2;
      for (const [x, y] of h.corners) { ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs); ctx.strokeRect(x - hs / 2, y - hs / 2, hs, hs); }
      ctx.beginPath(); ctx.arc(h.rot[0], h.rot[1], hs * 0.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  if (tool === 'mol') drawChemOverlay(ctx, accent);
  if (drag && (drag.mode === 'box' || (drag.mode === 'abox' && drag.started))) {
    const x = Math.min(drag.sx, mouse.sx), y = Math.min(drag.sy, mouse.sy);
    ctx.fillStyle = 'rgba(25,113,194,0.08)'; ctx.strokeStyle = accent; ctx.lineWidth = 1;
    ctx.fillRect(x, y, Math.abs(mouse.sx - drag.sx), Math.abs(mouse.sy - drag.sy));
    ctx.strokeRect(x + 0.5, y + 0.5, Math.abs(mouse.sx - drag.sx), Math.abs(mouse.sy - drag.sy));
  }
  if (tool === 'eraser' && mouse.inside) {
    ctx.strokeStyle = isDark(p.bg) ? '#fff' : '#333'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(mouse.sx, mouse.sy, toolSize.eraser, 0, Math.PI * 2); ctx.stroke();
  }
}

// ---------------------------------------------------------------- selection helpers
const selectedObjs = () => page().objects.filter(o => selection.has(o.id));
function setSelection(ids) { selection = new Set(ids); selectionChanged(); }
function selectionChanged() {
  $('#selbar').hidden = !(selection.size && tool === 'select');
  // one handy chemistry button for the picked thing: glassware menu, pick its atoms, or text -> molecule
  const one = selection.size === 1 && tool === 'select' ? selectedObjs()[0] : null;
  const sel = tool === 'select' ? selectedObjs() : [];
  const ctx = isContainer(one) ? ['Lab ▾', 'Put in, look inside, indicator, pour out…'] : one && one.type === 'mol' ? ['Atoms', 'Pick its atoms (chem select)']
    : one && one.type === 'text' ? (textItems(one).length ? ['Chem ▾', 'Balance, fix the reading, molecule…'] : ['Molecule', 'Turn this formula into a molecule'])
    : sel.length && sel.every(o => o.type === 'stroke') ? ['To text', 'Read the handwriting and turn it into formula text'] : null;
  $('#selCtx').hidden = !ctx;
  if (ctx) { $('#selCtx').textContent = ctx[0]; $('#selCtx').title = ctx[1]; }
  if (tvMode && isContainer(one)) setLabSub('mol');
  if (one && one.titr && isContainer(one)) titId = one.id;
  try { titInfo(); } catch { /* not ready yet */ }
  syncSizeUI();
  requestRender();
}
function deleteSelection() {
  if (!selection.size) return;
  pushUndo();
  page().objects = page().objects.filter(o => !selection.has(o.id));
  setSelection([]); touch();
}
function duplicateSelection(grab) {
  if (!selection.size) return;
  pushUndo();
  const off = grab ? 0 : 20 / page().view.z;
  const copies = selectedObjs().map(o => { const c = clone(o); c.id = uid(); translateObj(c, off, off); return c; });
  page().objects.push(...copies);
  setSelection(copies.map(c => c.id)); touch();
  if (grab) startModal('G', true);
}
function reorderSelection(front) {
  if (!selection.size) return;
  pushUndo();
  const sel = page().objects.filter(o => selection.has(o.id)), rest = page().objects.filter(o => !selection.has(o.id));
  page().objects = front ? rest.concat(sel) : sel.concat(rest);
  touch();
}
function copySelection() { if (selection.size) clipboard = clone(selectedObjs()); }
function paste(atX, atY) {
  if (!clipboard || !clipboard.length) return;
  pushUndo();
  const copies = clone(clipboard).map(o => { o.id = uid(); return o; });
  const b = boundsOf(copies), dx = atX - (b.x0 + b.x1) / 2, dy = atY - (b.y0 + b.y1) / 2;
  copies.forEach(o => translateObj(o, dx, dy));
  page().objects.push(...copies);
  setTool('select'); setSelection(copies.map(o => o.id)); touch();
}

// ---------------------------------------------------------------- modal G/S/R (keyboard, Blender-style)
function startModal(kind, fromDuplicate) {
  if (!selection.size) return;
  finishTextEdit();
  const list = selectedObjs(), b = boundsOf(list);
  modal = { kind, sx: mouse.wx, sy: mouse.wy, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, axis: null,
    origs: captureOrigs(list), undo: fromDuplicate ? null : snapshot(), ctrl: false };
  updateHint();
}
function updateModal() {
  const m = modal; resetOrigs(m.origs);
  const list = m.origs.map(e => e[0]);
  if (m.kind === 'G') {
    let dx = mouse.wx - m.sx, dy = mouse.wy - m.sy;
    if (m.ctrl) { dx = Math.round(dx / 10) * 10; dy = Math.round(dy / 10) * 10; }
    if (m.axis === 'x') dy = 0; if (m.axis === 'y') dx = 0;
    list.forEach(o => translateObj(o, dx, dy));
  } else if (m.kind === 'S') {
    const d0 = Math.hypot(m.sx - m.cx, m.sy - m.cy), d1 = Math.hypot(mouse.wx - m.cx, mouse.wy - m.cy);
    let f = d0 > 1e-6 ? d1 / d0 : 1;
    if (m.ctrl) f = Math.max(0.1, Math.round(f * 10) / 10);
    list.forEach(o => scaleObj(o, m.cx, m.cy, m.axis === 'y' ? 1 : f, m.axis === 'x' ? 1 : f));
  } else {
    let a = Math.atan2(mouse.wy - m.cy, mouse.wx - m.cx) - Math.atan2(m.sy - m.cy, m.sx - m.cx);
    if (m.ctrl) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    list.forEach(o => rotateObj(o, m.cx, m.cy, a));
  }
  requestRender();
}
function confirmModal() {
  if (!modal) return;
  if (modal.undo) { undoStack.push(modal.undo); redoStack.length = 0; lastCoalesce.key = ''; markDirty(); }
  modal = null; updateHint(); touch();
}
function cancelModal() { if (!modal) return; resetOrigs(modal.origs); modal = null; updateHint(); touch(); }

// ---------------------------------------------------------------- text editing
function placeTextEditor() {
  const o = editingObj, v = page().view, [sx, sy] = toScreen(o.x, o.y);
  const fs = o.size * v.z;
  ta.style.left = sx + 'px'; ta.style.top = sy + 'px';
  ta.style.fontSize = fs + 'px';
  ta.style.color = o.color;
  ta.style.transform = o.rot ? `rotate(${o.rot}rad)` : '';
  const m = textMetrics({ size: o.size, text: ta.value || ' ' });
  ta.style.width = (m.w * v.z + fs) + 'px';
  ta.style.height = (m.h * v.z + fs * 0.4) + 'px';
  // live preview of how Formula text will look on the board
  const pv = $('#formulaPreview'), shown = o.chem ? Chem.formatChem(ta.value) : '';
  pv.hidden = !(o.chem && shown && shown !== ta.value) || !!o.rot;
  if (!pv.hidden) {
    pv.textContent = shown;
    pv.style.left = sx + 'px';
    pv.style.top = (sy + m.h * v.z + fs * 0.4 + 6) + 'px';
  }
}
function startTextEdit(o, isNew) {
  editingObj = o; editingIsNew = isNew;
  ta.value = o.text; ta.hidden = false;
  placeTextEditor();
  const focusIt = () => { if (editingObj !== o) return; if (document.activeElement !== ta) { ta.focus(); if (!isNew) ta.select(); } };
  focusIt(); setTimeout(focusIt, 0); setTimeout(focusIt, 120);
  updateHint(); requestRender();
}
function finishTextEdit() {
  if (!editingObj) return;
  const o = editingObj, txt = ta.value.replace(/\s+$/, '');
  editingObj = null; ta.hidden = true; ta.blur(); $('#formulaPreview').hidden = true;
  if (editingIsNew) { if (txt) { pushUndo(); o.text = txt; page().objects.push(o); } }
  else if (txt !== o.text) {
    pushUndo();
    if (txt && o.ink) { const n = learnFromText(o, txt); if (n) toast('Learned ' + n + ' of your characters — it will read them better', 3000); }
    if (txt) o.text = txt;
    else { page().objects = page().objects.filter(q => q !== o); selection.delete(o.id); }
  }
  updateHint(); selectionChanged(); touch();
}
ta.addEventListener('input', placeTextEditor);
ta.addEventListener('blur', () => setTimeout(finishTextEdit, 0));
ta.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finishTextEdit(); }
});

// ---------------------------------------------------------------- pointer input
function capture(e) { try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or ended pointer */ } }
function evPos(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function cancelLongPress() { if (longPress) { clearTimeout(longPress.timer); longPress = null; } }
function startLongPress(sx, sy, fn) {
  cancelLongPress();
  longPress = { sx, sy, timer: setTimeout(() => { longPress = null; fn(); }, LONG_PRESS_MS) };
}
function abortDrag() {
  cancelLongPress();
  if (drag && drag.origs) { resetOrigs(drag.origs); if (drag.pushed) { undoStack.pop(); } }
  drawing = null; drag = null;
  requestRender();
}
function finishInteractions() { cancelLongPress(); if (modal) confirmModal(); finishTextEdit(); if (drag) abortDrag(); }

function handleAt(sx, sy) {
  const h = selectionHandles(); if (!h) return null;
  const r = touchMode ? 24 : handleSize() * 0.9;   // finger-sized grab area, handles still drawn small
  if (Math.hypot(sx - h.rot[0], sy - h.rot[1]) <= r) return { kind: 'hrotate', h };
  for (let i = 0; i < 4; i++) {
    const [x, y] = h.corners[i];
    if (Math.abs(sx - x) <= r && Math.abs(sy - y) <= r) return { kind: 'hscale', i, h };
  }
  return null;
}

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();   // stops the browser moving focus (keeps the text box focused when it opens)
  if (document.activeElement && document.activeElement !== ta && document.activeElement !== document.body) document.activeElement.blur();
  hideMenus();
  const [sx, sy] = evPos(e); setMouse(sx, sy);
  if (editingObj) { finishTextEdit(); return; }
  if (!molInput.hidden) { closeMolInput(true); return; }
  if (modal) {
    if (e.button === 2) { cancelModal(); suppressMenu = true; } else if (e.button === 0) confirmModal();
    return;
  }
  touchMode = tvMode || e.pointerType === 'touch';
  // a tap on the board while the cube is open just closes the cube (no stray dot)
  if (tvMode && cubeOpen() && !cubePinned) { closeCube(); ignored.add(e.pointerId); return; }
  if (e.pointerType === 'touch') {
    // palm rejection: a very large contact patch is a hand resting on the screen, not a finger
    if (e.width * e.height > PALM_AREA) { ignored.add(e.pointerId); return; }
    pointers.set(e.pointerId, { x: sx, y: sy });
    if (pointers.size === 2) { abortDrag(); startPinch(); return; }
    if (pointers.size > 2) return;
  }
  if (e.button === 1) {
    e.preventDefault();
    drag = e.ctrlKey ? { mode: 'zoom', ly: sy, ax: sx, ay: sy } : { mode: 'pan', lx: sx, ly: sy };
    drag.pid = e.pointerId;
    capture(e); updateCursor(); return;
  }
  if (e.button !== 0) return;
  capture(e);
  const [wx, wy] = [mouse.wx, mouse.wy];
  const additive = e.ctrlKey || e.shiftKey || e.metaKey;

  switch (tool) {
    case 'hand':
      drag = { mode: 'pan', lx: sx, ly: sy };
      startLongPress(sx, sy, () => { abortDrag(); openCanvasMenu(e.clientX, e.clientY); });
      break;
    case 'pen':
      drawing = { id: uid(), type: 'stroke', pts: [wx, wy], color, size: toolSize.pen };
      drag = { mode: 'draw' };
      break;
    case 'eraser':
      drag = { mode: 'erase', lx: wx, ly: wy, pushed: false };
      eraseAt(wx, wy, wx, wy);
      break;
    case 'line': case 'arrow': case 'rect': case 'ellipse':
      drawing = { id: uid(), type: tool, x1: wx, y1: wy, x2: wx, y2: wy, color, size: toolSize[tool] };
      if (tool === 'rect' || tool === 'ellipse') { drawing.fill = fillMode; drawing.rot = 0; }
      drag = { mode: 'shape', sx, sy };
      break;
    case 'stamp': {
      const S = Chem.STAMPS[stampKind], z = page().view.z;
      drawing = { id: uid(), type: 'stamp', kind: stampKind, x1: wx, y1: wy, x2: wx, y2: wy, rot: 0,
        color, size: toolSize.stamp, fill: fillMode, liquid: liquidOf(stampKind, color) };
      drag = { mode: 'stamp', sx, sy, wx, wy, dw: S.w / z, dh: S.h / z };
      break;
    }
    case 'text': {
      const hit = topHit(wx, wy);
      if (hit && hit.type === 'text') startTextEdit(hit, false);
      else startTextEdit({ id: uid(), type: 'text', x: wx, y: wy - toolSize.text * 0.6, text: '', color, size: toolSize.text, rot: 0, chem: formulaOn }, true);
      break;
    }
    case 'mol': {
      const ch = chemHitAt(wx, wy);
      if (ch && ch.atom) {
        const k = aKey(ch.mol, ch.atom);
        if (additive) { chemSel.atoms.has(k) ? chemSel.atoms.delete(k) : chemSel.atoms.add(k); }
        else if (!chemSel.atoms.has(k)) { chemSel.atoms.clear(); chemSel.bonds.clear(); chemSel.atoms.add(k); }
        chemSelChanged();
        drag = { mode: 'atoms', origs: captureOrigs([...new Set(selAtoms().map(s => s.mol))]), pushed: false, sx, sy, wx, wy, started: false, key: k };
      } else if (ch && ch.bond) {
        const k = ch.mol.id + '|' + ch.bond.id, wasOnly = chemSel.bonds.has(k) && chemSel.bonds.size === 1 && !chemSel.atoms.size;
        if (additive) { chemSel.bonds.has(k) ? chemSel.bonds.delete(k) : chemSel.bonds.add(k); }
        else if (!wasOnly) { chemSel.atoms.clear(); chemSel.bonds.clear(); chemSel.bonds.add(k); }
        chemSelChanged();
        drag = { mode: 'bondtap', sx, sy, cycle: wasOnly && !additive, mol: ch.mol, bond: ch.bond };
      } else {
        const hit = topHit(wx, wy);
        drag = { mode: 'abox', sx, sy, additive, started: false, text: hit && hit.type === 'text' ? hit : null, box: isContainer(hit) ? hit : null };
      }
      startLongPress(sx, sy, () => { abortDrag(); openCanvasMenu(e.clientX, e.clientY); });
      break;
    }
    case 'select': {
      const hd = handleAt(sx, sy);
      if (hd) {
        const list = selectedObjs(), b = hd.h.b;
        if (hd.kind === 'hscale') {
          const cs = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
          drag = { mode: 'hscale', origs: captureOrigs(list), pushed: false, sx, sy, anchor: cs[(hd.i + 2) % 4], corner: cs[hd.i] };
        } else {
          drag = { mode: 'hrotate', origs: captureOrigs(list), pushed: false, sx, sy, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, a0: Math.atan2(wy - (b.y0 + b.y1) / 2, wx - (b.x0 + b.x1) / 2) };
        }
        break;
      }
      const hit = topHit(wx, wy);
      if (hit) {
        if (additive) { selection.has(hit.id) ? selection.delete(hit.id) : selection.add(hit.id); selectionChanged(); }
        else if (!selection.has(hit.id)) setSelection([hit.id]);
        if (selection.has(hit.id)) drag = { mode: 'move', origs: captureOrigs(selectedObjs()), pushed: false, sx, sy, wx, wy, started: false };
      } else {
        if (!additive) setSelection([]);
        drag = { mode: 'box', sx, sy, additive, started: false };
      }
      startLongPress(sx, sy, () => { abortDrag(); openCanvasMenu(e.clientX, e.clientY); });
      break;
    }
  }
  if (drag) drag.pid = e.pointerId;
  requestRender();
});

canvas.addEventListener('pointermove', e => {
  const [sx, sy] = evPos(e);
  if (e.pointerType === 'touch' && pointers.has(e.pointerId)) {
    pointers.set(e.pointerId, { x: sx, y: sy });
    if (drag && drag.mode === 'pinch') { updatePinch(); return; }
  }
  if (ignored.has(e.pointerId)) return;
  if (drag && drag.pid !== undefined && e.pointerId !== drag.pid) return;   // another finger / palm: ignore
  setMouse(sx, sy); mouse.inside = true;
  if (longPress && Math.hypot(sx - longPress.sx, sy - longPress.sy) > slop()) cancelLongPress();
  if (modal) { updateModal(); return; }
  if (!drag) {
    touchMode = tvMode || e.pointerType === 'touch';
    if (tool === 'select') {
      const hit = topHit(mouse.wx, mouse.wy), id = hit ? hit.id : null;
      const hd = handleAt(sx, sy);
      canvas.style.cursor = hd ? (hd.kind === 'hrotate' ? 'grab' : 'nwse-resize') : hit ? 'move' : 'default';
      if (id !== hoverId) { hoverId = id; requestRender(); }
    }
    if (tool === 'mol') {
      const ch = chemHitAt(mouse.wx, mouse.wy), k = ch ? (ch.atom ? 'a' + aKey(ch.mol, ch.atom) : 'b' + ch.mol.id + '|' + ch.bond.id) : null;
      canvas.style.cursor = ch ? 'pointer' : 'default';
      if (k !== (chemHover && chemHover.key)) { chemHover = ch ? { ...ch, key: k } : null; requestRender(); }
    }
    if (tool === 'eraser') requestRender();
    return;
  }
  const v = page().view;
  switch (drag.mode) {
    case 'pan':
      v.px += sx - drag.lx; v.py += sy - drag.ly; drag.lx = sx; drag.ly = sy; viewChanged(); break;
    case 'zoom':
      zoomAt(drag.ax, drag.ay, Math.exp((drag.ly - sy) * 0.01)); drag.ly = sy; break;
    case 'draw': {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      const P = drawing.pts, minD = 1.2 / v.z;
      for (const ce of (evs.length ? evs : [e])) {
        const [cx, cy] = evPos(ce), [wx, wy] = toWorld(cx, cy);
        if (Math.hypot(wx - P[P.length - 2], wy - P[P.length - 1]) >= minD) P.push(wx, wy);
      }
      requestRender(); break;
    }
    case 'erase':
      eraseAt(drag.lx, drag.ly, mouse.wx, mouse.wy); drag.lx = mouse.wx; drag.ly = mouse.wy; requestRender(); break;
    case 'shape': {
      let x2 = mouse.wx, y2 = mouse.wy;
      if (e.shiftKey) {
        const dx = x2 - drawing.x1, dy = y2 - drawing.y1;
        if (tool === 'rect' || tool === 'ellipse') { const m = Math.max(Math.abs(dx), Math.abs(dy)); x2 = drawing.x1 + Math.sign(dx || 1) * m; y2 = drawing.y1 + Math.sign(dy || 1) * m; }
        else { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(dx, dy); x2 = drawing.x1 + Math.cos(a) * L; y2 = drawing.y1 + Math.sin(a) * L; }
      }
      drawing.x2 = x2; drawing.y2 = y2; requestRender(); break;
    }
    case 'move': {
      if (!drag.started) { if (Math.hypot(sx - drag.sx, sy - drag.sy) < slop()) break; drag.started = true; cancelLongPress(); }
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      resetOrigs(drag.origs);
      let dx = mouse.wx - drag.wx, dy = mouse.wy - drag.wy;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      drag.origs.forEach(([o]) => translateObj(o, dx, dy));
      requestRender(); break;
    }
    case 'hscale': {
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      resetOrigs(drag.origs);
      const [ax, ay] = drag.anchor, [cx0, cy0] = drag.corner;
      let fx, fy;
      if (e.shiftKey) { fx = Math.abs(cx0 - ax) > 1e-6 ? (mouse.wx - ax) / (cx0 - ax) : 1; fy = Math.abs(cy0 - ay) > 1e-6 ? (mouse.wy - ay) / (cy0 - ay) : 1; }
      else {
        const vx = cx0 - ax, vy = cy0 - ay, l2 = vx * vx + vy * vy;
        fx = fy = l2 > 1e-9 ? ((mouse.wx - ax) * vx + (mouse.wy - ay) * vy) / l2 : 1;
      }
      fx = Math.abs(fx) < 0.02 ? 0.02 * Math.sign(fx || 1) : fx;
      fy = Math.abs(fy) < 0.02 ? 0.02 * Math.sign(fy || 1) : fy;
      drag.origs.forEach(([o]) => scaleObj(o, ax, ay, fx, fy));
      requestRender(); break;
    }
    case 'hrotate': {
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      resetOrigs(drag.origs);
      let a = Math.atan2(mouse.wy - drag.cy, mouse.wx - drag.cx) - drag.a0;
      if (e.shiftKey || e.ctrlKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      drag.origs.forEach(([o]) => rotateObj(o, drag.cx, drag.cy, a));
      requestRender(); break;
    }
    case 'stamp': {
      // drag sets the size, keeping the stamp's shape; it grows away from where you started
      const dx = mouse.wx - drag.wx, dy = mouse.wy - drag.wy;
      const s = Math.max(Math.abs(dx) / drag.dw, Math.abs(dy) / drag.dh, 0.05);
      drawing.x2 = drag.wx + Math.sign(dx || 1) * drag.dw * s;
      drawing.y2 = drag.wy + Math.sign(dy || 1) * drag.dh * s;
      requestRender(); break;
    }
    case 'box': case 'abox':
      if (!drag.started && Math.hypot(sx - drag.sx, sy - drag.sy) >= slop()) { drag.started = true; cancelLongPress(); }
      requestRender(); break;
    case 'atoms': {
      if (!drag.started) { if (Math.hypot(sx - drag.sx, sy - drag.sy) < slop()) break; drag.started = true; cancelLongPress(); }
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      resetOrigs(drag.origs);
      let dx = mouse.wx - drag.wx, dy = mouse.wy - drag.wy;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      for (const { atom } of selAtoms()) { atom.x += dx; atom.y += dy; }
      requestRender(); break;
    }
    case 'bondtap':
      if (Math.hypot(sx - drag.sx, sy - drag.sy) > slop()) { cancelLongPress(); drag.cycle = false; }
      break;
  }
});

function endPointer(e) {
  if (ignored.delete(e.pointerId)) return;
  if (e.pointerType === 'touch') {
    pointers.delete(e.pointerId);
    if (drag && drag.mode === 'pinch') { if (pointers.size < 2) drag = null; return; }
  }
  if (drag && drag.pid !== undefined && e.pointerId !== drag.pid) return;   // a different finger lifted
  cancelLongPress();
  if (!drag) return;
  const d = drag; drag = null;
  // double-tap (touch screens don't always send dblclick): edit the text under the finger
  if (e.type === 'pointerup' && tool === 'select' && (d.mode === 'move' || d.mode === 'box') && !d.started) {
    const now = performance.now();
    if (lastTap && now - lastTap.t < 400 && Math.hypot(mouse.sx - lastTap.x, mouse.sy - lastTap.y) < 30) {
      lastTap = null;
      const hit = topHit(mouse.wx, mouse.wy);
      if (hit && hit.type === 'text') { startTextEdit(hit, false); return; }
      if (hit && hit.type === 'mol') { enterChem(hit, mouse.wx, mouse.wy); return; }
    } else lastTap = { t: now, x: mouse.sx, y: mouse.sy };
  }
  switch (d.mode) {
    case 'draw':
      if (e.type === 'pointerup') { pushUndo(); page().objects.push(drawing); touch(); }
      drawing = null; break;
    case 'shape': {
      const o = drawing; drawing = null;
      if (e.type === 'pointerup' && Math.hypot(mouse.sx - d.sx, mouse.sy - d.sy) > 3) {
        if (o.type === 'rect' || o.type === 'ellipse') { const b = boxOf(o); setBox(o, b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2); }
        pushUndo(); page().objects.push(o); touch();
      }
      break;
    }
    case 'move': case 'hscale': case 'hrotate':
      if (d.pushed) { if (d.mode === 'move' && e.type === 'pointerup') dropIntoContainers(d.origs.map(x => x[0])); touch(); }
      break;
    case 'atoms': {
      if (!d.started) {   // tap; double-tap picks the whole molecule
        const now = performance.now();
        if (e.type === 'pointerup' && lastChemTap && lastChemTap.key === d.key && now - lastChemTap.t < 400) {
          lastChemTap = null;
          const m = molById(d.key.split('|')[0]);
          if (m) setChemSel(m.atoms.map(a => aKey(m, a)));
        } else lastChemTap = { key: d.key, t: now };
        break;
      }
      if (d.pushed) {
        const whole = d.origs.map(x => x[0]).filter(m => m.atoms.length && m.atoms.every(a => chemSel.atoms.has(aKey(m, a))));
        if (whole.length && e.type === 'pointerup') dropIntoContainers(whole);
        touch();
      }
      break;
    }
    case 'bondtap':
      if (d.cycle && e.type === 'pointerup') {
        pushUndo(); d.bond.o = d.bond.o % 3 + 1; d.mol.src = null; touch();
        toast(['', 'Single', 'Double', 'Triple'][d.bond.o] + ' bond');
      }
      break;
    case 'abox': {
      if (e.type !== 'pointerup') break;
      if (d.started) {
        const [ax, ay] = toWorld(Math.min(d.sx, mouse.sx), Math.min(d.sy, mouse.sy));
        const [bx, by] = toWorld(Math.max(d.sx, mouse.sx), Math.max(d.sy, mouse.sy));
        if (!d.additive) { chemSel.atoms.clear(); chemSel.bonds.clear(); }
        for (const o of page().objects) if (o.type === 'mol') for (const a of o.atoms) if (a.x >= ax && a.x <= bx && a.y >= ay && a.y <= by) chemSel.atoms.add(aKey(o, a));
        chemSelChanged();
        // handwriting the box covers turns into text
        const ink = page().objects.filter(o => { if (o.type !== 'stroke') return false; const b = boundsOf([o]); return b.x0 >= ax && b.x1 <= bx && b.y0 >= ay && b.y1 <= by; });
        if (ink.length) inkToText(ink);
        break;
      }
      if (d.text) { textToMolecules(d.text); break; }
      if (d.box) { askContainer(d.box, mouse.sx, mouse.sy); break; }
      if (chemSel.atoms.size || chemSel.bonds.size) { if (!d.additive) clearChemSel(); break; }
      const wx = mouse.wx, wy = mouse.wy;
      askFormula(mouse.sx, mouse.sy, 'Type a formula: NH3, H2O, CH3COOH…', v => placeFormula(v, wx, wy));
      break;
    }
    case 'stamp': {
      const o = drawing; drawing = null;
      if (e.type !== 'pointerup') break;
      if (Math.hypot(mouse.sx - d.sx, mouse.sy - d.sy) <= slop()) setBox(o, d.wx, d.wy, d.dw / 2, d.dh / 2);   // tap: normal size, centred
      else { const b = boxOf(o); setBox(o, b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2); }
      pushUndo(); page().objects.push(o); touch();
      break;
    }
    case 'box': {
      if (!d.started) break;
      const [ax, ay] = toWorld(Math.min(d.sx, mouse.sx), Math.min(d.sy, mouse.sy));
      const [bx, by] = toWorld(Math.max(d.sx, mouse.sx), Math.max(d.sy, mouse.sy));
      const ids = new Set(d.additive ? selection : []);
      for (const o of page().objects) { const b = boundsOf([o]); if (b.x0 >= ax && b.x1 <= bx && b.y0 >= ay && b.y1 <= by) ids.add(o.id); }
      setSelection(ids); break;
    }
  }
  updateCursor(); requestRender();
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { mouse.inside = false; if (tool === 'eraser') requestRender(); });
canvas.addEventListener('dblclick', e => {
  if (tool !== 'select' || editingObj) return;
  const [sx, sy] = evPos(e), [wx, wy] = toWorld(sx, sy), hit = topHit(wx, wy);
  if (hit && hit.type === 'text') startTextEdit(hit, false);
  else if (hit && hit.type === 'mol') enterChem(hit, wx, wy);
});
stage.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (suppressMenu) { suppressMenu = false; return; }
  if (drag || modal) return;
  const [sx, sy] = evPos(e); setMouse(sx, sy);
  openCanvasMenu(e.clientX, e.clientY);
});
stage.addEventListener('wheel', e => {
  if (e.target !== canvas) return;
  e.preventDefault();
  const [sx, sy] = evPos(e);
  const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
  zoomAt(sx, sy, Math.exp(-e.deltaY * unit * 0.0015));
}, { passive: false });

function startPinch() {
  const [a, b] = [...pointers.values()], v = page().view;
  drag = { mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z0: v.z, px0: v.px, py0: v.py };
}
function updatePinch() {
  const [a, b] = [...pointers.values()], v = page().view, d = drag;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const nz = clamp(d.z0 * Math.hypot(a.x - b.x, a.y - b.y) / d.d0, 0.05, 30);
  const wx = (d.mx - d.px0) / d.z0, wy = (d.my - d.py0) / d.z0;
  v.z = nz; v.px = mx - wx * nz; v.py = my - wy * nz;
  viewChanged();
}

function eraseAt(x0, y0, x1, y1) {
  const r = toolSize.eraser / page().view.z;
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (r * 0.5)));
  const kill = new Set();
  for (let s = 0; s <= steps; s++) {
    const x = x0 + (x1 - x0) * s / steps, y = y0 + (y1 - y0) * s / steps;
    for (const o of page().objects) if (!kill.has(o) && hitObj(o, x, y, r)) kill.add(o);
  }
  if (!kill.size) return;
  if (!drag.pushed) { pushUndo(); drag.pushed = true; }
  page().objects = page().objects.filter(o => !kill.has(o));
  for (const o of kill) selection.delete(o.id);
  touch();
}

// ---------------------------------------------------------------- molecules: chem select mode
// A molecule is { type:'mol', atoms:[{id, el, q, x, y}], bonds:[{id, a, b, o}], fs, size, color, style, lp, src }.
// The Molecule tool is the chem select mode: pick single atoms / bonds, move them, change them, take them out.
const molL = o => o.fs * 1.8;   // bond length
const CONTAINER_KINDS = new Set(['beaker', 'flask', 'roundflask', 'testtube', 'cylinder', 'funnel', 'dish', 'burette']);
const isContainer = o => !!o && o.type === 'stamp' && CONTAINER_KINDS.has(o.kind);
const ELEMENTS = ['C', 'H', 'O', 'N', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'Na', 'K', 'Mg', 'Ca', 'Fe', 'Cu'];
const QUICK = ['H2O', 'NH3', 'CH4', 'CO2', 'O2', 'HCl', 'NaCl', 'NaOH', 'CH3COOH', 'C2H5OH', 'H2SO4', 'C6H6'];
const aKey = (m, a) => m.id + '|' + a.id;
const molById = id => page().objects.find(o => o.id === id && o.type === 'mol');
let lastChemTap = null;

function molHit(o, x, y, tol) {
  let best = null, bd = Infinity;
  for (const a of o.atoms) { const d = Math.hypot(a.x - x, a.y - y); if (d <= o.fs * 0.55 + tol && d < bd) { bd = d; best = a; } }
  if (best) return { atom: best };
  const byId = new Map(o.atoms.map(a => [a.id, a]));
  for (const b of o.bonds) {
    const p = byId.get(b.a), q = byId.get(b.b);
    if (p && q && distSeg(x, y, p.x, p.y, q.x, q.y) <= tol + Math.max(o.size, o.fs * 0.16)) return { bond: b };
  }
  return null;
}
function chemHitAt(x, y) {
  const objs = page().objects, tol = hitTolPx() / page().view.z;
  for (let i = objs.length - 1; i >= 0; i--) {
    if (objs[i].type !== 'mol') continue;
    const h = molHit(objs[i], x, y, tol);
    if (h) return { mol: objs[i], ...h };
  }
  return null;
}
function selAtoms() {
  const out = [];
  for (const k of chemSel.atoms) { const [mid, aid] = k.split('|'), m = molById(mid), a = m && m.atoms.find(x => x.id === aid); if (a) out.push({ mol: m, atom: a }); }
  return out;
}
function selBonds() {
  const out = [];
  for (const k of chemSel.bonds) { const [mid, bid] = k.split('|'), m = molById(mid), b = m && m.bonds.find(x => x.id === bid); if (b) out.push({ mol: m, bond: b }); }
  return out;
}
function pruneChem() {
  const ok = new Set();
  for (const o of page().objects) if (o.type === 'mol') { for (const a of o.atoms) ok.add(aKey(o, a)); for (const b of o.bonds) ok.add(o.id + '|' + b.id); }
  for (const set of [chemSel.atoms, chemSel.bonds]) for (const k of [...set]) if (!ok.has(k)) set.delete(k);
}
function chemSelChanged() {
  pruneChem(); chemHover = null;
  const nA = chemSel.atoms.size, nB = chemSel.bonds.size;
  $('#molbar').hidden = !(tool === 'mol' && (nA || nB));
  $('#molbar [data-molcmd="takeout"]').hidden = !nA;
  $('#molbar .mbBond').hidden = !(nB || nA === 2);
  $('#molbar .mbCharge').hidden = !nA;
  $('#molMore').hidden = !tvMode;
  syncSizeUI(); requestRender();
}
function setChemSel(atomKeys, bondKeys = []) { chemSel.atoms = new Set(atomKeys); chemSel.bonds = new Set(bondKeys); chemSelChanged(); }
function clearChemSel() { chemSel.atoms.clear(); chemSel.bonds.clear(); chemSelChanged(); }
/** molecules the panel buttons act on */
function targetMols() {
  if (tool === 'mol') return [...new Set([...selAtoms().map(s => s.mol), ...selBonds().map(s => s.mol)])];
  return tool === 'select' ? selectedObjs().filter(o => o.type === 'mol') : [];
}
function enterChem(m, wx, wy) {
  setTool('mol');
  const h = molHit(m, wx, wy, hitTolPx() / page().view.z);
  if (h && h.atom) setChemSel([aKey(m, h.atom)]);
  else setChemSel(m.atoms.map(a => aKey(m, a)));
}
function drawChemOverlay(c, accent) {
  const z = page().view.z;
  const ring = (m, a, fill, stroke) => {
    const [x, y] = toScreen(a.x, a.y), r = m.fs * 0.58 * z + 3;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill; c.fill(); if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  };
  const band = (m, b, style) => {
    const p = m.atoms.find(a => a.id === b.a), q = m.atoms.find(a => a.id === b.b);
    if (!p || !q) return;
    const [x1, y1] = toScreen(p.x, p.y), [x2, y2] = toScreen(q.x, q.y);
    c.strokeStyle = style; c.lineWidth = Math.max(8, m.fs * 0.42 * z); c.lineCap = 'round';
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  };
  if (chemHover && !drag) {
    if (chemHover.atom && !chemSel.atoms.has(aKey(chemHover.mol, chemHover.atom))) ring(chemHover.mol, chemHover.atom, 'rgba(25,113,194,0.10)', 'rgba(25,113,194,0.45)');
    if (chemHover.bond && !chemSel.bonds.has(chemHover.mol.id + '|' + chemHover.bond.id)) band(chemHover.mol, chemHover.bond, 'rgba(25,113,194,0.15)');
  }
  for (const { mol, bond } of selBonds()) band(mol, bond, 'rgba(25,113,194,0.35)');
  for (const { mol, atom } of selAtoms()) ring(mol, atom, 'rgba(25,113,194,0.18)', accent);
}

// ---- making molecules from text
function newMolObj(built, cx, cy, fs) {
  const L = fs * 1.8;
  const atoms = built.atoms.map(a => ({ id: uid(), el: a.el, q: a.q || 0, x: cx + a.x * L, y: cy + a.y * L }));
  const bonds = built.bonds.map(b => ({ id: uid(), a: atoms[b.a].id, b: atoms[b.b].id, o: b.o }));
  return { id: uid(), type: 'mol', atoms, bonds, color, size: Math.max(1, fs * 0.075), fs, style: molStyle, lp: molLP, src: built.src || null };
}
/** "NH3" -> [molecule]; "N2 + 3H2 -> 2NH3" -> molecules with + and → between them, in a row centred on cx,cy */
function buildObjects(text, cx, cy, fs = toolSize.mol) {
  const parts = Mol.splitEquation(text);
  if (!parts.length) throw Object.assign(new Error('Type a formula, e.g. NH3'), { chem: true });
  const objs = parts.map(p => p.op ? { id: uid(), type: 'text', x: 0, y: 0, text: p.op, color, size: fs, rot: 0, chem: false }
    : newMolObj(Mol.build(p.s), 0, 0, fs));
  const gap = fs * 0.7, widths = objs.map(o => boxOf(o).w);
  let x = cx - (widths.reduce((a, w) => a + w, 0) + gap * (objs.length - 1)) / 2;
  objs.forEach((o, i) => { const b = boxOf(o); translateObj(o, x - b.x, cy - (b.y + b.h / 2)); x += widths[i] + gap; });
  return objs;
}
function readError(e, text) { return e && e.chem ? e.message : 'Could not read "' + text + '" as a formula'; }
function placeFormula(text, wx, wy) {
  let objs;
  try { objs = buildObjects(text, wx, wy); } catch (e) { toast(readError(e, text)); return null; }
  pushUndo();
  page().objects.push(...objs);
  if (tool !== 'mol') setTool('mol');
  clearChemSel(); touch();
  const mols = objs.filter(o => o.type === 'mol');
  toast(mols.length === 1 ? molInfoText(mols[0]) + ' — tap an atom to pick it' : 'Built ' + mols.length + ' molecules', 3000);
  return objs;
}
function textToMolecules(t) {
  const b = boxOf(t);
  let objs;
  try { objs = buildObjects(t.text, b.x + b.w / 2, b.y + b.h / 2, Math.max(12, t.size)); } catch (e) { toast(readError(e, t.text)); return; }
  pushUndo();
  objs.forEach(o => { o.color = t.color; });
  page().objects.splice(page().objects.indexOf(t), 1, ...objs);
  selection.delete(t.id);
  if (tool !== 'mol') setTool('mol');
  clearChemSel(); touch();
  const mols = objs.filter(o => o.type === 'mol');
  toast(mols.length === 1 ? molInfoText(mols[0]) + ' — tap an atom to pick it' : 'Turned into ' + mols.length + ' molecules', 3000);
}
function molFormula(o, ids) { const { counts, charge } = Mol.counts(o, ids); return Mol.niceFormula(counts) + Mol.chargeText(charge); }
function molLabel(o) { return o.src && !/[\s+→⇌]/.test(o.src) ? o.src.replace(/^\d+\s*/, '') : molFormula(o); }
function molInfoText(o) {
  const lab = molLabel(o);
  let m;
  try { m = Mol.molarMass(Mol.speciesInfo(lab).counts); } catch { m = Mol.molarMass(Mol.counts(o).counts); }
  return Chem.formatChem(lab) + ' · ' + m.toFixed(2) + ' g/mol';
}
function freeSpot() {
  let [wx, wy] = toWorld(W / 2, H / 2);
  const step = toolSize.mol * 3;
  for (let i = 0; i < 14; i++) {
    if (!page().objects.some(o => { const b = boxOf(o); return wx > b.x - step / 2 && wx < b.x + b.w + step / 2 && wy > b.y - step / 2 && wy < b.y + b.h + step / 2; })) break;
    wy += step;
  }
  return [wx, wy];
}
function quickAdd(text) {
  const c = selectedContainer();
  if (c) { try { Rx.species(text); } catch (e) { toast(readError(e, text)); return; } pushUndo(); addToContainer(c, [text]); touch(); return; }
  const [wx, wy] = freeSpot();
  placeFormula(text, wx, wy);
  if (tvMode) autoCloseCube();
}

// ---- the little formula box that pops up where you tap
const molInput = $('#molInput');
let molInputDone = null;
function askFormula(sx, sy, placeholder, done) {
  closeMolInput(false);
  molInput.value = ''; molInput.placeholder = placeholder; molInput.hidden = false;
  molInput.style.left = clamp(sx - 10, 8, Math.max(8, W - 260)) + 'px';
  molInput.style.top = clamp(sy - 22, 8, Math.max(8, H - 56)) + 'px';
  molInputDone = done;
  const f = () => { if (!molInput.hidden && document.activeElement !== molInput) molInput.focus(); };
  f(); setTimeout(f, 0); setTimeout(f, 120);
}
function closeMolInput(commit) {
  if (molInput.hidden) return;
  const fn = molInputDone, v = molInput.value.trim();
  molInputDone = null; molInput.hidden = true; molInput.blur();
  if (commit && fn && v) fn(v);
}
molInput.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); closeMolInput(true); }
  else if (e.key === 'Escape') { e.preventDefault(); closeMolInput(false); }
});
molInput.addEventListener('blur', () => setTimeout(() => closeMolInput(true), 0));

// ---- editing atoms and bonds
function centre(list) { let x = 0, y = 0; for (const a of list) { x += a.x; y += a.y; } return list.length ? { x: x / list.length, y: y / list.length } : { x: 0, y: 0 }; }
const angGap = (a, b) => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
function freeDir(m, a) {
  const byId = new Map(m.atoms.map(x => [x.id, x])), used = [];
  for (const b of m.bonds) { const o = b.a === a.id ? byId.get(b.b) : b.b === a.id ? byId.get(b.a) : null; if (o) used.push(Math.atan2(o.y - a.y, o.x - a.x)); }
  const L = molL(m), cands = [0, Math.PI, -Math.PI / 2, Math.PI / 2, -Math.PI / 4, Math.PI / 4, -3 * Math.PI / 4, 3 * Math.PI / 4];
  let best = 0, score = -Infinity;
  for (const c of cands) {
    const ang = used.length ? Math.min(...used.map(u => angGap(c, u))) : Math.PI;
    const x = a.x + Math.cos(c) * L, y = a.y + Math.sin(c) * L;
    let crowd = 0;
    for (const o of page().objects) if (o.type === 'mol') for (const q of o.atoms) if (Math.hypot(q.x - x, q.y - y) < L * 0.7) crowd++;
    const sc = ang - crowd * 2;
    if (sc > score + 1e-6) { score = sc; best = c; }
  }
  return best;
}
function addAtomTo(m, a, el, order) {
  const ang = freeDir(m, a), L = molL(m);
  const n = { id: uid(), el, q: 0, x: a.x + Math.cos(ang) * L, y: a.y + Math.sin(ang) * L };
  m.atoms.push(n); m.bonds.push({ id: uid(), a: a.id, b: n.id, o: order || 1 });
  return n;
}
function pressElement(el) {
  const sel = selAtoms();
  if (molElemMode === 'change' && sel.length) {
    pushUndo(); sel.forEach(({ mol, atom }) => { atom.el = el; mol.src = null; }); touch(); chemSelChanged();
    return;
  }
  if (tool !== 'mol') setTool('mol');
  pushUndo();
  if (!sel.length) {   // a lone atom to build from
    const [wx, wy] = freeSpot(), fs = toolSize.mol;
    const m = { id: uid(), type: 'mol', atoms: [{ id: uid(), el, q: 0, x: wx, y: wy }], bonds: [], color, size: Math.max(1, fs * 0.075), fs, style: molStyle, lp: molLP, src: null };
    page().objects.push(m);
    setChemSel([aKey(m, m.atoms[0])]);
  } else {
    const keys = [];
    for (const { mol, atom } of sel.slice(0, 8)) { const n = addAtomTo(mol, atom, el, 1); mol.src = null; keys.push(el === 'H' ? aKey(mol, atom) : aKey(mol, n)); }
    setChemSel(keys);   // keep building from the new atom (H stays on the old one)
  }
  touch();
}
function terminalH(m, id, picked) {   // hydrogens that hang only on atom `id`
  const out = [];
  for (const b of m.bonds) {
    const o = b.a === id ? b.b : b.b === id ? b.a : null;
    if (!o || (picked && picked.has(o))) continue;
    const oa = m.atoms.find(x => x.id === o);
    if (oa && oa.el === 'H' && m.bonds.filter(bb => bb.a === o || bb.b === o).length === 1) out.push(o);
  }
  return out;
}
function groupSel() {
  const map = new Map();
  for (const { mol, atom } of selAtoms()) { if (!map.has(mol)) map.set(mol, new Set()); map.get(mol).add(atom.id); }
  return map;
}
function deleteChem() {
  const bonds = selBonds(), byMol = groupSel();
  if (!bonds.length && !byMol.size) return;
  pushUndo();
  for (const { mol, bond } of bonds) { mol.bonds = mol.bonds.filter(b => b !== bond); mol.src = null; }
  for (const [mol, ids] of byMol) {
    for (const id of [...ids]) { const a = mol.atoms.find(x => x.id === id); if (a && a.el !== 'H') terminalH(mol, id).forEach(h => ids.add(h)); }
    mol.atoms = mol.atoms.filter(a => !ids.has(a.id));
    mol.bonds = mol.bonds.filter(b => !ids.has(b.a) && !ids.has(b.b));
    mol.src = null;
  }
  page().objects = page().objects.filter(o => o.type !== 'mol' || o.atoms.length);
  clearChemSel(); touch();
}
function takeOut() {
  const byMol = groupSel();
  if (!byMol.size) { toast('Pick atoms first (tap one, or box-drag around a few), then Take out'); return; }
  pushUndo();
  const keys = [];
  for (const [mol, ids] of byMol) {
    for (const id of [...ids]) { const a = mol.atoms.find(x => x.id === id); if (a && a.el !== 'H') terminalH(mol, id, ids).forEach(h => ids.add(h)); }
    if (ids.size === mol.atoms.length) { mol.atoms.forEach(a => keys.push(aKey(mol, a))); continue; }
    const piece = { ...clone(mol), id: uid(), src: null };
    piece.atoms = mol.atoms.filter(a => ids.has(a.id)).map(a => ({ ...a }));
    piece.bonds = mol.bonds.filter(b => ids.has(b.a) && ids.has(b.b)).map(b => ({ ...b }));
    mol.atoms = mol.atoms.filter(a => !ids.has(a.id));
    mol.bonds = mol.bonds.filter(b => !ids.has(b.a) && !ids.has(b.b));
    mol.src = null;
    // nudge it away from what is left so you can see it came out
    const c1 = centre(piece.atoms), c0 = centre(mol.atoms);
    let dx = c1.x - c0.x, dy = c1.y - c0.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
    translateObj(piece, dx * molL(mol) * 0.8, dy * molL(mol) * 0.8);
    page().objects.splice(page().objects.indexOf(mol) + 1, 0, piece);
    piece.atoms.forEach(a => keys.push(aKey(piece, a)));
  }
  setChemSel(keys); touch();
  toast('Taken out — drag it anywhere, or drop it in a beaker');
}
function mergeMols(a, b) {
  const remap = new Map(b.atoms.map(x => [x.id, uid()]));   // fresh ids: b may be a copy of a
  for (const x of b.atoms) { const k = b.id + '|' + x.id; x.id = remap.get(x.id); if (chemSel.atoms.delete(k)) chemSel.atoms.add(a.id + '|' + x.id); }
  for (const bd of b.bonds) { bd.a = remap.get(bd.a); bd.b = remap.get(bd.b); const k = b.id + '|' + bd.id; if (chemSel.bonds.delete(k)) chemSel.bonds.add(a.id + '|' + bd.id); }
  a.atoms.push(...b.atoms); a.bonds.push(...b.bonds); a.src = null;
  page().objects = page().objects.filter(o => o !== b);
}
function setBond(n) {
  const bonds = selBonds(), atoms = selAtoms();
  if (bonds.length) { pushUndo(); bonds.forEach(({ mol, bond }) => { bond.o = n; mol.src = null; }); touch(); return; }
  if (atoms.length === 2) {
    pushUndo();
    const [A, B] = atoms;
    if (A.mol !== B.mol) mergeMols(A.mol, B.mol);
    const m = A.mol, ex = m.bonds.find(b => (b.a === A.atom.id && b.b === B.atom.id) || (b.a === B.atom.id && b.b === A.atom.id));
    if (ex) ex.o = n; else m.bonds.push({ id: uid(), a: A.atom.id, b: B.atom.id, o: n });
    m.src = null;
    setChemSel([aKey(m, A.atom), aKey(m, B.atom)]); touch();
    return;
  }
  toast('Pick a bond — or two atoms to join them');
}
function addCharge(d) {
  const atoms = selAtoms();
  if (!atoms.length) { toast('Pick an atom first'); return; }
  pushUndo();
  atoms.forEach(({ mol, atom }) => { atom.q = clamp((atom.q || 0) + d, -4, 4); mol.src = null; });
  touch(); chemSelChanged();
}
function withTargets(fn, msg = 'Pick a molecule first (tap one of its atoms)') {
  const t = targetMols();
  if (!t.length) { toast(msg); return; }
  pushUndo(); t.forEach(fn); touch(); chemSelChanged();
}
function fillH(m) {
  for (const a of m.atoms.slice()) {
    if (a.el === 'H') continue;
    const need = Mol.freeValence(m, a);
    for (let k = 0; k < need; k++) addAtomTo(m, a, 'H', 1);
  }
  m.src = null;
}
function removeH(m) {
  if (m.atoms.every(a => a.el === 'H')) return;
  const ids = new Set(m.atoms.filter(a => a.el === 'H').map(a => a.id));
  m.atoms = m.atoms.filter(a => !ids.has(a.id)); m.bonds = m.bonds.filter(b => !ids.has(b.a) && !ids.has(b.b)); m.src = null;
}
function tidyMol(m) {
  const idx = new Map(m.atoms.map((a, i) => [a.id, i]));
  const atoms = m.atoms.map(a => ({ el: a.el, q: a.q, x: 0, y: 0 }));
  Mol.layout(atoms, m.bonds.filter(b => idx.has(b.a) && idx.has(b.b)).map(b => ({ a: idx.get(b.a), b: idx.get(b.b), o: b.o })));
  const bx = Mol.bounds(m), cx = bx.x + bx.w / 2, cy = bx.y + bx.h / 2, L = molL(m);
  m.atoms.forEach((a, i) => { a.x = cx + atoms[i].x * L; a.y = cy + atoms[i].y * L; });
}
function formulaTextFor(m) {
  const b = boxOf(m), t = { id: uid(), type: 'text', x: 0, y: 0, text: molLabel(m), color: m.color, size: Math.max(10, m.fs * 0.9), rot: 0, chem: true };
  const tm = textMetrics(t);
  t.x = b.x + b.w / 2 - tm.w / 2; t.y = b.y + b.h + m.fs * 0.2;
  page().objects.push(t);
}
function setMolStyle(st) {
  const t = targetMols();
  if (t.length) { pushUndo(); t.forEach(m => { m.style = st; }); touch(); }
  molStyle = st; savePrefs(); updatePanels();
}
function toggleLP() {
  const t = targetMols(), on = t.length ? !t[0].lp : !molLP;
  if (t.length) { pushUndo(); t.forEach(m => { m.lp = on; }); touch(); }
  molLP = on; savePrefs(); updatePanels();
}
const MOL_CMDS = {
  takeout: takeOut, delete: deleteChem,
  addh: () => withTargets(fillH), removeh: () => withTargets(removeH), tidy: () => withTargets(tidyMol),
  formula: () => withTargets(formulaTextFor),
  whole: () => setChemSel(targetMols().flatMap(m => m.atoms.map(a => aKey(m, a)))),
};

// ---------------------------------------------------------------- handwriting -> text
const strokePairs = o => { const p = []; for (let i = 0; i + 1 < o.pts.length; i += 2) p.push([o.pts[i], o.pts[i + 1]]); return p; };
/** pen strokes -> one formula text per written line; keeps the ink inside the text so it can learn and go back */
function inkToText(strokes) {
  strokes = strokes.filter(o => o.type === 'stroke' && o.pts && o.pts.length >= 2);
  if (!strokes.length) return;
  toast('Reading the handwriting…', 4000);
  setTimeout(() => {
    let lines;
    try { lines = Ink.recognize(strokes.map(o => ({ pts: strokePairs(o), ref: o }))); } catch (e) { console.error(e); toast('Could not read that'); return; }
    if (!lines.length) return;
    pushUndo();
    const objs = page().objects, made = [];
    for (const L of lines) {
      const used = L.groups.flat(), size = Math.max(8, L.capH / 0.7);
      const t = { id: uid(), type: 'text', x: L.box.x0, y: L.top - size * 0.3, text: L.text, color: used[0].color, size, rot: 0, chem: L.chem };
      t.ink = { strokes: used.map(o => clone(o)), groups: L.groups.map(g => g.map(o => used.indexOf(o))), chars: L.chars, read: L.text, at: [t.x, t.y], alts: (L.alts || []).map(a => a.text).filter(a => a !== L.text).slice(0, 4) };
      objs.splice(objs.indexOf(used[0]), 0, t);
      made.push(t);
    }
    const gone = new Set(lines.flatMap(L => L.groups.flat()));
    page().objects = objs.filter(o => !gone.has(o));
    selection.clear(); selectionChanged(); touch();
    const t = made[made.length - 1];
    let msg = made.length === 1 ? 'Read: ' + Chem.formatChem(t.text) : 'Read ' + made.length + ' lines';
    if (made.some(m => !m.chem)) msg += ' — not chemistry, so written as seen';
    const unbalanced = made.filter(m => { try { const b = Rx.balance(m.text); return b && b.changed; } catch { return false; } });
    const stateless = made.some(m => m.chem && statesFor(m));
    msg += unbalanced.length ? ' · not balanced: hold it → Balance' : stateless ? ' · no states: hold it → Add states' : ' · wrong? hold it → Fix (it learns)';
    toast(msg, 5000);
  }, 30);
}
/** after the text of handwriting was corrected: the strokes of each character teach the new reading */
function learnFromText(o, newText) {
  const ink = o.ink;
  if (!ink || !ink.groups) return 0;
  const n = ink.groups.length;
  const toks = [Ink.tokens(newText, true), Ink.tokens(newText)].find(t => t.length === n);
  if (!toks) return 0;
  const groups = ink.groups.map(g => g.map(k => strokePairs(ink.strokes[k])));
  const added = Ink.learn(groups, ink.chars, toks);
  ink.chars = toks;
  if (added) saveInk();
  return added;
}
function inkBack(o) {
  const ink = o.ink;
  if (!ink) return;
  pushUndo();
  const dx = o.x - ink.at[0], dy = o.y - ink.at[1];
  const strokes = ink.strokes.map(s => { const c = clone(s); c.id = uid(); for (let i = 0; i + 1 < c.pts.length; i += 2) { c.pts[i] += dx; c.pts[i + 1] += dy; } return c; });
  const objs = page().objects;
  objs.splice(objs.indexOf(o), 1, ...strokes);
  selection.delete(o.id); selectionChanged(); touch();
}
function balanceText(o) {
  let b = null;
  try { b = Rx.balance(o.text); } catch { b = null; }
  if (!b) { toast('Can not balance this one'); return; }
  if (!b.changed) { toast('Already balanced'); return; }
  pushUndo(); o.text = b.text; o.chem = true; touch();
  toast('Balanced: ' + Chem.formatChem(b.text), 4000);
}
/** full ionic + net ionic equation written under the equation */
function netIonicText(o) {
  let r;
  try { r = Rx.netIonic(o.text); } catch (e) { toast(e.message || 'Could not read the equation'); return; }
  const lines = ['Ionic: ' + r.full];
  if (r.net) lines.push('Net ionic: ' + r.net);
  else lines.push('No net reaction: every ion is a spectator');
  if (r.spectators.length) lines.push('Spectator ions: ' + r.spectators.join(', '));
  writeLines(lines, o);
}
/** the equation with missing state symbols filled in, or null when nothing to add */
function statesFor(o) {
  if (!/->|→|<=>|⇌|<->|↔|=/.test(o.text)) return null;
  let r = null;
  try { r = Rx.addStates(o.text); } catch { r = null; }
  return r && r.added ? r : null;
}
/** menu items for a text: balance, fix the reading, other readings, back to ink */
function textItems(o) {
  const items = [];
  let b = null;
  try { b = Rx.balance(o.text); } catch { b = null; }
  if (b && b.changed) items.push({ label: 'Balance the equation', fn: () => balanceText(o) });
  const isEq = /->|→|<=>|⇌|<->|↔/.test(o.text);
  if (isEq) {
    items.push({ label: 'Net ionic equation', fn: () => netIonicText(o) });
    items.push({ label: 'Amounts (moles, limiting reagent)…', fn: () => openCalc('amounts', { eq: o.text, src: o }) });
    if (/<=>|⇌/.test(o.text)) items.push({ label: 'Equilibrium constant K…', fn: () => openCalc('k', { eq: o.text, src: o }) });
  }
  const st = statesFor(o);
  if (st) items.push({ label: 'Add states (s) (l) (g) (aq)', fn: () => { pushUndo(); o.text = st.text; o.chem = true; touch(); toast('States: ' + Chem.formatChem(st.text), 4000); } });
  if (o.ink) {
    items.push({ label: 'Fix the reading (it learns)', fn: () => { if (tool !== 'select') setTool('select'); setSelection([o.id]); startTextEdit(o, false); } });
    if (o.text === o.ink.read) for (const alt of o.ink.alts || []) items.push({ label: 'Read as ' + Chem.formatChem(alt), fn: () => { pushUndo(); const n = learnFromText(o, alt); o.text = alt; touch(); if (n) toast('Learned ' + n + ' of your characters'); } });
    items.push({ label: 'Back to handwriting', fn: () => inkBack(o) });
  }
  return items;
}

// ---------------------------------------------------------------- mixing in glassware
function selectedContainer() { const s = tool === 'select' ? selectedObjs() : []; return s.length === 1 && isContainer(s[0]) ? s[0] : null; }
function containerAt(x, y, skip) {
  const objs = page().objects;
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i];
    if (!isContainer(o) || (skip && skip.has(o))) continue;
    const b = boxOf(o), pad = Math.min(b.w, b.h) * 0.2;
    const [lx, ly] = o.rot ? rotPt(x, y, b.x + b.w / 2, b.y + b.h / 2, -o.rot) : [x, y];
    if (lx >= b.x - pad && lx <= b.x + b.w + pad && ly >= b.y - pad && ly <= b.y + b.h + pad) return o;
  }
  return null;
}
function speciesLabels(o) {
  if (o.type === 'mol') return [molLabel(o)];
  if (o.type === 'text') return Mol.splitEquation(o.text).filter(p => p.s).map(p => p.s.replace(/^\d+\s*/, ''));
  return [];
}
/** molecules / formula texts that were dropped on a beaker, flask, test tube... go in and react */
function dropIntoContainers(objs) {
  const set = new Set(objs);
  let n = 0;
  for (const o of objs) {
    if (o.type !== 'mol' && o.type !== 'text') continue;
    const b = boxOf(o), c = containerAt(b.x + b.w / 2, b.y + b.h / 2, set);
    if (!c) continue;
    const labels = speciesLabels(o);
    try { labels.forEach(l => Rx.species(l)); } catch { if (o.type === 'mol' || o.chem) toast('Can\'t put "' + labels.join(', ') + '" in there'); continue; }
    if (!labels.length) continue;
    addToContainer(c, labels);
    page().objects = page().objects.filter(q => q !== o); selection.delete(o.id); n++;
  }
  if (n) { pruneChem(); selectionChanged(); chemSelChanged(); touch(); }
  return n;
}
// black / grey / white "liquid" in glassware is shown as water blue
const greyish = col => { const m = /^#([0-9a-f]{6})$/i.exec(col || ''); if (!m) return false; const n = parseInt(m[1], 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b) < 24; };
const liquidOf = (kind, col) => CONTAINER_KINDS.has(kind) && greyish(col) ? '#a5d8ff' : col;
function refreshLook(c, gas) {
  const cur = c.contents || [];
  if (c.liquid0 === undefined) c.liquid0 = c.fill && c.fill !== 'none' ? (c.liquid || '#a5d8ff') : '#a5d8ff';
  if (greyish(c.liquid0)) c.liquid0 = '#a5d8ff';   // black / grey / white "liquid" -> show water blue
  const lk = Rx.look(cur);
  if ((lk.water || c.ind) && (!c.fill || c.fill === 'none')) c.fill = 'light';
  c.liquid = c.ind ? Rx.indicator(cur)[0] : (lk.tint || c.liquid0);
  c.solid = lk.solid;
  if (gas !== undefined) c.gas = gas;
}
function addToContainer(c, labels) {
  const added = labels.map(l => Rx.species(l));
  let cur = (c.contents || []).map(x => ({ ...x }));
  if (!cur.length && c.fill && c.fill !== 'none') cur = [Rx.species('H2O')];   // liquid already in it = water
  const r = Rx.mix(cur, added);
  c.contents = r.contents.map(({ key, label, state }) => ({ key, label, state }));
  refreshLook(c, r.gas);
  if (r.steps.length) writeEquation(c, r.steps);
  const msg = r.steps.length ? (r.notes[r.notes.length - 1] || 'Reaction!') : 'No reaction — ' + added.map(x => x.label).join(' + ') + ' just mixes in';
  toast(Chem.formatChem(msg), 3500);
  updatePanels();
}
/** the equation(s) go in a formula text under the glassware (reused on the next mix) */
function writeEquation(c, steps) {
  const b = boxOf(c), fs = clamp(b.w * 0.2, 12, 40);
  let t = c.eqId && page().objects.find(o => o.id === c.eqId && o.type === 'text');
  if (!t) { t = { id: uid(), type: 'text', x: 0, y: 0, text: '', color: c.color, size: fs, rot: 0, chem: true }; page().objects.push(t); c.eqId = t.id; }
  t.text = (t.text ? t.text.split('\n') : []).concat(steps).slice(-4).join('\n');   // keep the last few steps
  const m = textMetrics(t);
  t.x = b.x + b.w / 2 - m.w / 2; t.y = b.y + b.h + Chem.labelHeight(c) + fs * 0.3;
}
function askContainer(c, sx, sy) {
  askFormula(sx, sy, 'Put in the ' + Chem.STAMPS[c.kind].name.toLowerCase() + ': HCl, NaOH, water…', v => {
    const labels = Mol.splitEquation(v).filter(p => p.s).map(p => p.s.replace(/^\d+\s*/, ''));
    try { labels.forEach(l => Rx.species(l)); } catch (e) { toast(readError(e, v)); return; }
    pushUndo(); addToContainer(c, labels); touch();
  });
}
function pourOut(c) {
  const water = Rx.keyOf('H2O'), list = (c.contents || []).filter(s => s.key !== water);
  if (!list.length) { toast('Only water in there'); return; }
  pushUndo();
  const b = boxOf(c), fs = toolSize.mol, x = b.x + b.w + fs * 1.5;
  let y = b.y, made = 0;
  for (const s of list) {
    try {
      const o = newMolObj(Mol.build(s.label), 0, 0, fs), bb = boxOf(o);
      translateObj(o, x - bb.x, y - bb.y); y += bb.h + fs * 0.4;
      page().objects.push(o); made++;
    } catch { /* not drawable */ }
  }
  c.contents = (c.contents || []).filter(s => s.key === water);
  refreshLook(c, false); touch();
  toast('Poured out ' + made + ' substance' + (made === 1 ? '' : 's') + ' as molecules');
}
function containerItems(c, cx, cy) {
  const has = !!(c.contents && c.contents.length);
  return [
    { label: 'Put a substance in…', fn: () => askContainer(c, cx - stage.getBoundingClientRect().left, cy - stage.getBoundingClientRect().top) },
    { label: 'What is inside?', fn: () => toast(Chem.formatChem(has ? Rx.describe(c.contents) : 'Empty') + (has || c.ind ? '  ·  ' + Rx.indicator(c.contents || [])[1] : ''), 4000), disabled: !has && !c.ind },
    { label: c.ind ? 'Take out the indicator' : 'Add universal indicator', fn: () => { pushUndo(); c.ind = !c.ind; refreshLook(c); touch(); if (c.ind) toast(Rx.indicator(c.contents || [])[1], 3000); } },
    { label: 'Pour out as molecules', fn: () => pourOut(c), disabled: !has },
    c.titr ? { label: 'Titration controls', fn: () => { titId = c.id; titInfo(); } } : null,
    c.kind !== 'burette' ? { label: 'Titration…', fn: () => openCalc('titration', { src: c, tit: titFromContents(c) }) } : null,
    { label: 'Empty it', fn: () => { pushUndo(); c.contents = []; c.solid = null; c.gas = false; c.ind = false; c.fill = 'none'; c.level = null; c.titr = null; touch(); }, disabled: !has && (!c.fill || c.fill === 'none') },
  ].filter(Boolean);
}
/** titration setup from what is already in the flask (first acid or base in it) */
function titFromContents(c) {
  const sp = (c.contents || []).map(x => x.label).find(l => { try { const k = Calc.kindOf(l).kind; return k !== 'neutral'; } catch { return false; } });
  return sp ? { a: sp } : {};
}
// ---------------------------------------------------------------- chemistry calculator (amounts, pH, K, titration, formulas)
const Calc = window.BoardCalc;
const calcPop = $('#calcPop'), calcBody = $('#calcBody'), calcOut = $('#calcOut');
let calcTab = 'amounts', calcLines = [], calcSrc = null;
const CS = {   // what was typed, kept while the panel is closed
  eq: '', given: {}, ph: [{ label: '', c: '' }, { label: '', c: '' }], keq: '', kmode: 'expr', kvals: {}, kK: '',
  tit: { a: 'HCl', ca: '0.100', va: '25.0', b: 'NaOH', cb: '0.100', ind: 'auto' }, q: 'moles', qv: {}, qf: '',
};
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k === 'cls') e.className = v;
    else if (v !== undefined && v !== null) e[k] = v;
  }
  for (const k of kids) if (k !== null && k !== undefined) e.append(k);
  return e;
}
/** a text box that keeps its value in CS and recalculates as you type */
function cin(get, set, ph, cls, rebuild) {
  const i = el('input', { type: 'text', value: get() || '', placeholder: ph || '', cls: cls || '', autocomplete: 'off', spellcheck: false, autocapitalize: 'off' });
  i.addEventListener('input', () => { set(i.value); if (!rebuild) calcRun(); });
  if (rebuild) i.addEventListener('change', () => { set(i.value); calcRender(); });
  i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && rebuild) { set(i.value); calcRender(); } });
  return i;
}
const crow = (...kids) => el('div', { cls: 'crow' }, ...kids);
const clab = (t, f) => el('span', { cls: f ? 'f' : '', textContent: f ? Chem.formatChem(t) : t });
const unit = t => el('span', { cls: 'unit', textContent: t });
const note = t => el('div', { cls: 'note', textContent: t });
const N = v => Calc.num(v);

function openCalc(tab, opts = {}) {
  hideMenus();
  if (tab) calcTab = tab;
  calcSrc = opts.src || null;
  if (opts.eq !== undefined) { if (calcTab === 'k') CS.keq = opts.eq; else { CS.eq = opts.eq; CS.given = {}; } }
  if (opts.tit) Object.assign(CS.tit, opts.tit);
  calcPop.hidden = false;
  calcRender();
}
function closeCalc() { calcPop.hidden = true; }
function calcRender() {
  $$('#calcTabs [data-ctab]').forEach(b => b.classList.toggle('on', b.dataset.ctab === calcTab));
  calcBody.innerHTML = '';
  ({ amounts: renderAmounts, ph: renderPH, k: renderK, titration: renderTit, quick: renderQuick })[calcTab]();
  calcRun();
}
/** recalculate and show the working */
function calcRun() {
  let r;
  try { r = ({ amounts: runAmounts, ph: runPH, k: runK, titration: runTit, quick: runQuick })[calcTab](); }
  catch (e) { r = { err: e && e.message ? (e.chem || !/^Can't read/.test(e.message) ? e.message : 'Could not read a formula') : 'Could not work it out' }; }
  calcOut.innerHTML = '';
  calcLines = [];
  if (!r) return;
  if (r.err) { calcOut.append(el('div', { cls: 'err', textContent: r.err })); return; }
  if (r.big) calcOut.append(el('div', { cls: 'big' }, r.chip ? el('span', { cls: 'chip', style: 'background:' + r.chip }) : null, Chem.formatChem(r.big)));
  for (const l of r.steps || []) calcOut.append(el('div', { cls: 'line', textContent: Chem.formatChem(l) }));
  calcLines = (r.head ? [r.head] : []).concat(r.steps || []);
  $('#calcWrite').disabled = !calcLines.length;
}
$$('#calcTabs [data-ctab]').forEach(b => b.addEventListener('click', () => { calcTab = b.dataset.ctab; calcRender(); }));
$('#calcClose').addEventListener('click', closeCalc);
$('#calcWrite').addEventListener('click', () => { if (calcLines.length) writeLines(calcLines, calcSrc); });
$$('.calcOpen').forEach(b => b.addEventListener('click', () => { if (tvMode) autoCloseCube(); openCalc(b.dataset.calc); }));
calcPop.addEventListener('pointerdown', e => e.stopPropagation());
calcPop.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
// drag the panel by its title
$('#calcHead').addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  const r = calcPop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const mv = ev => { calcPop.style.left = clamp(ev.clientX - dx, 0, innerWidth - 80) + 'px'; calcPop.style.top = clamp(ev.clientY - dy, 0, innerHeight - 40) + 'px'; calcPop.style.right = 'auto'; };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
/** move a w×h box down until it sits on empty board (skip: objects it may cover) */
function freeSpot(x, y, w, h, skip) {
  const boxes = page().objects.filter(o => !(skip || []).includes(o)).map(o => boundsOf([o])).filter(Boolean);
  for (let k = 0; k < 300; k++) {
    const hit = boxes.find(b => b.x0 < x + w && b.x1 > x && b.y0 < y + h && b.y1 > y);
    if (!hit) break;
    y = hit.y1 + Math.max(4, h * 0.04);
  }
  return [x, y];
}
/** pan (not zoom) so this box is on screen */
function reveal(b) {
  const v = page().view, [sx0, sy0] = toScreen(b.x0, b.y0), [sx1, sy1] = toScreen(b.x1, b.y1);
  if (sx0 >= 0 && sy0 >= 0 && sx1 <= W && sy1 <= H) return;
  v.px = W / 2 - (b.x0 + b.x1) / 2 * v.z; v.py = H / 2 - (b.y0 + b.y1) / 2 * v.z;
  if ((b.x1 - b.x0) * v.z > W * 0.95 || (b.y1 - b.y0) * v.z > H * 0.95) v.py = 20 - b.y0 * v.z;
  viewChanged();
}
/** formula text with the working, under the thing it came from (or in the middle of the screen) */
function writeLines(lines, near) {
  const z = page().view.z, size = Math.max(10, toolSize.text * 0.7) / z;
  const t = { id: uid(), type: 'text', x: 0, y: 0, text: lines.join('\n'), color, size, rot: 0, chem: true };
  if (near && page().objects.includes(near)) {
    const b = boxOf(near), extra = isContainer(near) ? Chem.labelHeight(near) : 0;
    t.x = b.x; t.y = b.y + b.h + extra + size * 0.6;
    if (near.eqId) { const eq = page().objects.find(o => o.id === near.eqId); if (eq) { const e = boxOf(eq); t.y = Math.max(t.y, e.y + e.h + size * 0.5); } }
  } else { const [x, y] = toWorld(W * 0.15, H * 0.3); t.x = x; t.y = y; }
  const m = textMetrics(t);
  [t.x, t.y] = freeSpot(t.x, t.y, m.w, m.h, near ? [near] : []);
  pushUndo(); page().objects.push(t); touch();
  reveal({ x0: t.x, y0: t.y, x1: t.x + m.w, y1: t.y + m.h });
  if (tool !== 'select') setTool('select');
  setSelection([t.id]);
  toast('Written on the board');
}

// ---- amounts (stoichiometry)
const KIND_OPTS = [['', '—'], ['mass', 'mass (g)'], ['mol', 'moles (mol)'], ['cv', 'solution (M + mL)'], ['gas', 'gas (L at RTP)']];
function renderAmounts() {
  calcBody.append(crow(clab('Equation'), cin(() => CS.eq, v => { CS.eq = v; CS.given = {}; }, 'Zn + HCl -> ZnCl2 + H2', '', true)));
  let T = null;
  try { T = CS.eq.trim() ? Calc.terms(CS.eq) : null; } catch { T = null; }
  if (!T) { calcBody.append(note('Type an equation (it is balanced for you), then give the amount of one or more substances.')); return; }
  if (T.balanced) calcBody.append(note('Balanced: ' + Chem.formatChem(T.text)));
  T.list.forEach((x, i) => {
    const g = CS.given[i] || (CS.given[i] = { kind: '', a: '', b: '' });
    const opts = KIND_OPTS.concat(x.side ? [['made', 'mass made (g) → % yield']] : []);
    const sel = el('select', {}, ...opts.map(([v, t]) => el('option', { value: v, textContent: t, selected: g.kind === v })));
    sel.addEventListener('change', () => { g.kind = sel.value; calcRender(); });
    sel.addEventListener('keydown', e => e.stopPropagation());
    const row = crow(clab((x.coef > 1 ? x.coef : '') + x.label, true), sel);
    if (g.kind) row.append(cin(() => g.a, v => { g.a = v; }, g.kind === 'cv' ? 'M' : g.kind === 'mol' ? 'mol' : g.kind === 'gas' ? 'L' : 'g', 'num'));
    if (g.kind === 'cv') row.append(cin(() => g.b, v => { g.b = v; }, 'mL', 'num'));
    calcBody.append(row);
  });
}
function runAmounts() {
  if (!CS.eq.trim()) return null;
  const T = Calc.terms(CS.eq), given = {}, actual = {};
  T.list.forEach((x, i) => {
    const g = CS.given[i]; if (!g || !g.kind) return;
    const a = N(g.a), b = N(g.b);
    if (g.kind === 'mass') given[i] = { mass: a }; else if (g.kind === 'mol') given[i] = { mol: a };
    else if (g.kind === 'cv') given[i] = { c: a, v: b }; else if (g.kind === 'gas') given[i] = { gas: a };
    else if (g.kind === 'made') actual[i] = a;
  });
  if (!Object.keys(given).length) return { steps: [], err: 'Pick "mass", "moles"… for at least one substance and type the amount' };
  const r = Calc.stoich(CS.eq, given, actual);
  const big = r.limiting !== null ? 'Limiting: ' + r.rows[r.limiting].label : null;
  return { big, steps: r.steps, head: r.steps[0] && r.steps[0].startsWith('Balanced') ? null : r.text };
}

// ---- pH
function renderPH() {
  CS.ph.forEach((x, i) => calcBody.append(crow(clab(i ? 'and' : 'Substance'), cin(() => x.label, v => { x.label = v; }, i ? 'CH3COONa (for a buffer)' : 'HCl, CH3COOH, NH3, NaOH…'), cin(() => x.c, v => { x.c = v; }, 'M', 'num'), unit('mol/L'))));
  const add = el('button', { cls: 'btn small', textContent: '+ another substance', on: { click: () => { CS.ph.push({ label: '', c: '' }); calcRender(); } } });
  if (CS.ph.length < 4) calcBody.append(add);
  calcBody.append(note('Concentrations in the final solution. Strong & weak acids/bases, salts (NH4Cl, CH3COONa), buffers, H2SO4, H3PO4…'));
}
function runPH() {
  const list = CS.ph.filter(x => x.label.trim()).map(x => ({ label: x.label.trim(), c: N(x.c) }));
  if (!list.length) return null;
  if (list.some(x => !(x.c > 0))) return { err: 'Type the concentration (mol/L) of each substance' };
  const r = Calc.pH(list);
  const u = Calc.indicatorColor('universal', r.pH);
  return { big: 'pH = ' + Calc.fp(r.pH), chip: u.color, steps: r.steps.concat(['Universal indicator: ' + u.word]), head: list.map(x => Calc.fmt(x.c) + ' M ' + x.label).join(' + ') };
}

// ---- equilibrium constant
function renderK() {
  calcBody.append(crow(clab('Equation'), cin(() => CS.keq, v => { CS.keq = v; CS.kvals = {}; }, 'N2(g) + 3H2(g) <=> 2NH3(g)', '', true)));
  const seg = el('div', { cls: 'seg' }, ...[['expr', 'K expression'], ['value', 'K from [ ]'], ['ice', 'ICE: find [ ]']].map(([m, t]) =>
    el('button', { cls: 'btn small' + (CS.kmode === m ? ' on' : ''), textContent: t, on: { click: () => { CS.kmode = m; calcRender(); } } })));
  seg.querySelectorAll('button').forEach((b, i) => { b.dataset.kmode = ['expr', 'value', 'ice'][i]; });
  calcBody.append(seg);
  if (CS.kmode === 'expr') { calcBody.append(note('Solids (s), liquids (l) and water as the solvent are left out of K.')); return; }
  let ts = null;
  try { ts = CS.keq.trim() ? Calc.kExpression(CS.keq).terms : null; } catch { ts = null; }
  if (!ts) return;
  calcBody.append(note(CS.kmode === 'value' ? 'Concentrations at equilibrium (mol/L):' : 'Starting concentrations (mol/L), 0 if none:'));
  for (const x of ts) calcBody.append(crow(clab('[' + x.label + ']', true), cin(() => CS.kvals[x.label], v => { CS.kvals[x.label] = v; }, CS.kmode === 'ice' ? '0' : 'M', 'num'), unit('M')));
  if (CS.kmode === 'ice') calcBody.append(crow(clab('Kc ='), cin(() => CS.kK, v => { CS.kK = v; }, 'e.g. 50 or 4.6e-3', 'num')));
}
function runK() {
  if (!CS.keq.trim()) return null;
  if (CS.kmode === 'expr') { const r = Calc.kExpression(CS.keq); return { big: r.lines[0], steps: r.lines.slice(1), head: CS.keq }; }
  const vals = Object.fromEntries(Object.entries(CS.kvals).map(([k, v]) => [k, N(v)]));
  if (CS.kmode === 'value') { const r = Calc.kValue(CS.keq, vals); return { big: 'Kc = ' + Calc.fmt(r.k), steps: r.steps, head: CS.keq }; }
  const r = Calc.ice(CS.keq, Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number.isFinite(v) ? v : 0])), N(CS.kK));
  return { big: 'x = ' + Calc.fmt(r.x) + ' M', steps: r.steps, head: CS.keq };
}

// ---- titration
const titSetup = t => ({ analyte: { label: t.a.trim(), c: N(t.ca), v: N(t.va) }, titrant: { label: t.b.trim(), c: N(t.cb) } });
function renderTit() {
  const t = CS.tit;
  calcBody.append(note('In the flask (conical flask):'));
  calcBody.append(crow(clab('Substance'), cin(() => t.a, v => { t.a = v; }, 'HCl'), cin(() => t.ca, v => { t.ca = v; }, 'M', 'num'), unit('M')));
  calcBody.append(crow(clab('Volume'), cin(() => t.va, v => { t.va = v; }, 'mL', 'num'), unit('mL')));
  calcBody.append(note('In the burette:'));
  calcBody.append(crow(clab('Substance'), cin(() => t.b, v => { t.b = v; }, 'NaOH'), cin(() => t.cb, v => { t.cb = v; }, 'M', 'num'), unit('M')));
  const sel = el('select', {}, ...[['auto', 'best one for this titration'], ...Object.keys(Calc.INDICATORS).map(k => [k, k]), ['none', 'none']].map(([v, tx]) => el('option', { value: v, textContent: tx, selected: t.ind === v })));
  sel.addEventListener('change', () => { t.ind = sel.value; calcRun(); });
  calcBody.append(crow(clab('Indicator'), sel));
  const at = calcSrc && isContainer(calcSrc) && calcSrc.kind !== 'burette' ? calcSrc : null;
  calcBody.append(el('button', { cls: 'btn small wide', textContent: at ? 'Set up on this flask' : 'Set up on the board', title: 'Burette over a flask with the indicator, and the pH curve drawn as you add', on: { click: () => startTitration(at) } }));
}
function runTit() {
  const s = titSetup(CS.tit);
  if (!s.analyte.label || !s.titrant.label) return null;
  const r = Calc.titration(s), A = s.analyte, B = s.titrant;
  const ind = CS.tit.ind === 'auto' ? r.indicator : CS.tit.ind;
  const steps = ['Flask: ' + Calc.fmt(A.v) + ' mL of ' + Calc.fmt(A.c) + ' M ' + A.label + ' (pH ' + Calc.fp(r.start) + ')', 'Burette: ' + Calc.fmt(B.c) + ' M ' + B.label];
  const nA = A.c * A.v / 1000;
  steps.push('n(' + A.label + ') = c × V = ' + Calc.fmt(A.c) + ' × ' + Calc.fmt(A.v / 1000) + ' = ' + Calc.fmt(nA) + ' mol');
  steps.push(A.label + ' : ' + B.label + ' = ' + r.per[1] + ' : ' + r.per[0] + '  →  V(' + B.label + ') = ' + Calc.fmt(nA * r.per[0] / r.per[1]) + ' mol ÷ ' + Calc.fmt(B.c) + ' M = ' + Calc.fmt(r.veq) + ' mL');
  r.eqs.forEach((e, i) => steps.push((r.eqs.length > 1 ? 'End point ' + (i + 1) : 'End point') + ': ' + Calc.fmt(e.v) + ' mL, pH ' + Calc.fp(e.pH)));
  if (!r.eqs.length) steps.push('No sharp end point: the pH changes slowly (weak acid + weak base?)');
  if (r.indicator) { const I = Calc.INDICATORS[r.indicator]; steps.push('Good indicator: ' + r.indicator + (I ? ' (changes at pH ' + I.lo + '–' + I.hi + ', ' + I.aw + ' → ' + I.bw + ')' : '')); }
  if (ind && ind !== 'none' && ind !== r.indicator && r.eqs.length) {
    const I = Calc.INDICATORS[ind], e = r.eqs[r.eqs.length - 1];
    if (I && (e.pH < I.lo - 1.5 || e.pH > I.hi + 1.5)) steps.push('⚠ ' + ind + ' changes at pH ' + I.lo + '–' + I.hi + ': too far from the end point (pH ' + Calc.fp(e.pH) + ')');
  }
  return { big: 'End point ≈ ' + Calc.fmt(r.eqs.length ? r.eqs[r.eqs.length - 1].v : r.veq) + ' mL', steps, head: 'Titration of ' + A.label + ' with ' + B.label };
}

// ---- formulas
function renderQuick() {
  const sel = el('select', {}, ...Object.entries(Calc.QUICK).map(([k, q]) => el('option', { value: k, textContent: q.name, selected: CS.q === k })));
  sel.addEventListener('change', () => { CS.q = sel.value; CS.qv = {}; calcRender(); });
  calcBody.append(sel);
  const Q = Calc.QUICK[CS.q];
  if (Q.formula) calcBody.append(crow(clab('Formula'), cin(() => CS.qf, v => { CS.qf = v; }, CS.q === 'ksp' ? 'AgCl, PbI2, Mg(OH)2' : 'H2O, NaCl, CuSO4.5H2O')));
  for (const [id, label, u] of Q.fields) calcBody.append(crow(clab(label), cin(() => CS.qv[id], v => { CS.qv[id] = v; }, '', 'num'), unit(u)));
  calcBody.append(note(Q.one || Q.formula ? 'Fill in one box.' : 'Fill in all the boxes but the one you want.'));
}
function runQuick() {
  const Q = Calc.QUICK[CS.q], have = Q.fields.filter(([id]) => Number.isFinite(N(CS.qv[id])));
  if (!have.length && !(Q.formula && CS.qf.trim())) return null;
  const r = Calc.quick(CS.q, CS.qv, CS.qf.trim());
  const miss = Q.fields.find(([id]) => !Number.isFinite(N(CS.qv[id])) && r[id] !== undefined);
  return { big: miss ? miss[1] + ' = ' + (/^p/.test(miss[0]) ? Calc.fp(r[miss[0]]) : Calc.fmt(r[miss[0]])) + (miss[2] ? ' ' + miss[2] : '') : null, steps: r.steps };
}

// ---------------------------------------------------------------- titration on the board
// The flask keeps the setup: flask.titr = { a, ca, va, b, cb, ind, vb, buretteId, graphId, endV }
let titId = null, titTimer = null;
const titCache = new Map();   // flask id + setup -> curve
const titFlask = () => titId && page().objects.find(o => o.id === titId && o.titr) || null;
function titCurve(t) {
  const k = [t.a, t.ca, t.va, t.b, t.cb].join('|');
  if (!titCache.has(k)) titCache.set(k, Calc.titration({ analyte: { label: t.a, c: t.ca, v: t.va }, titrant: { label: t.b, c: t.cb } }));
  return titCache.get(k);
}
function startTitration(at) {
  const s = titSetup(CS.tit);
  let r;
  try { r = Calc.titration(s); } catch (e) { toast(e.message || 'Can\'t set up this titration', 3500); return; }
  const ind = CS.tit.ind === 'auto' ? (r.indicator || 'universal') : CS.tit.ind;
  pushUndo();
  const z = page().view.z, objs = page().objects;
  let flask = at;
  if (!flask) {
    const fw = 120 / z, fh = 150 / z;
    let [cx, cy] = toWorld(W * 0.3, H * 0.66);
    // the whole set-up (burette above, graph to the right) needs empty board: else go right of everything
    const area = () => ({ x0: cx - fw / 2, y0: cy - fh / 2 - fh * 1.9, x1: cx + fw * 4.4, y1: cy + fh / 2 + fh * 0.4 });
    const a0 = area(), busy = page().objects.some(o => { const b = boundsOf([o]); return b && b.x0 < a0.x1 && b.x1 > a0.x0 && b.y0 < a0.y1 && b.y1 > a0.y0; });
    if (busy) { const all = boundsOf(page().objects); cx = all.x1 + fw * 1.2; }
    flask = { id: uid(), type: 'stamp', kind: 'flask', x1: cx - fw / 2, y1: cy - fh / 2, x2: cx + fw / 2, y2: cy + fh / 2, rot: 0, color, size: toolSize.stamp, fill: 'light', liquid: '#a5d8ff' };
    objs.push(flask);
  }
  const fb = boxOf(flask), bw = fb.w * 0.3, bh = fb.h * 2;
  let bur = flask.titr && objs.find(o => o.id === flask.titr.buretteId);
  if (!bur) {
    bur = { id: uid(), type: 'stamp', kind: 'burette', rot: 0, color: flask.color, size: flask.size, fill: 'light', liquid: '#a5d8ff' };
    objs.push(bur);
  }
  const cx = fb.x + fb.w / 2, tipY = fb.y + fb.h * 0.12;
  bur.x1 = cx - bw / 2; bur.x2 = cx + bw / 2; bur.y2 = tipY; bur.y1 = tipY - bh;
  let g = flask.titr && objs.find(o => o.id === flask.titr.graphId);
  if (!g) {
    const gw = fb.w * 2.8, gh = fb.h * 1.9;
    g = { id: uid(), type: 'graph', x1: fb.x + fb.w * 1.5, y1: fb.y + fb.h - gh, x2: fb.x + fb.w * 1.5 + gw, y2: fb.y + fb.h, rot: 0, color: flask.color, size: flask.size };
    objs.push(g);
  }
  Object.assign(g, { title: 'pH curve: ' + s.titrant.label + ' into ' + s.analyte.label, xlab: 'Volume of ' + s.titrant.label + ' added (mL)', ylab: 'pH', xmax: r.vmax, pts: [], eqs: [], cur: null });
  flask.contents = [Rx.species(s.analyte.label)].map(({ key, label, state }) => ({ key, label, state }));
  flask.eqId = null; flask.gas = false; flask.solid = null; flask.ind = false; flask.fill = 'light';
  flask.titr = { a: s.analyte.label, ca: s.analyte.c, va: s.analyte.v, b: s.titrant.label, cb: s.titrant.c, ind, vb: 0, buretteId: bur.id, graphId: g.id, endV: null };
  titId = flask.id;
  flask.titr.startWord = (titApply(flask).col || {}).word || null;
  touch();
  reveal(boundsOf([flask, bur, g]));
  closeCalc();
  if (tool !== 'select') setTool('select');
  setSelection([flask.id]);
  toast('Ready: ' + Calc.fmt(s.analyte.v) + ' mL of ' + s.analyte.label + (ind !== 'none' ? ' with ' + ind : '') + '. Add from the burette with the buttons below', 4500);
}
/** colours, levels and the graph for the volume added so far */
function titApply(f) {
  const t = f.titr, objs = page().objects, r = titCurve(t);
  const ph = Calc.titrationPH({ analyte: { label: t.a, c: t.ca, v: t.va }, titrant: { label: t.b, c: t.cb } }, t.vb);
  const col = t.ind && t.ind !== 'none' ? Calc.indicatorColor(t.ind, ph) : null;
  f.liquid = col ? col.color : '#a5d8ff'; f.fill = col ? 'solid' : 'light';
  const S = Chem.STAMPS[f.kind];
  f.level = Math.max(S.liquidTop - 26, S.liquidTop - 26 * t.vb / Math.max(r.vmax, 1));
  const bur = objs.find(o => o.id === t.buretteId);
  if (bur) { bur.level = 2 + 76 * ((t.vb % 50) / 50); bur.fill = 'light'; }
  const g = objs.find(o => o.id === t.graphId);
  if (g) {
    g.pts = r.pts.filter(p => p[0] <= t.vb).map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]);
    g.pts.push([t.vb, ph]);
    g.cur = [t.vb, ph];
    g.eqs = r.eqs.filter(e => e.v <= t.vb + 1e-9).map(e => ({ v: e.v, pH: e.pH }));
    g.xmax = Math.max(r.vmax, Math.ceil(t.vb / 5) * 5);
  }
  return { ph, col };
}
function titInfo() {
  const f = titFlask(), bar = $('#titbar');
  bar.hidden = !f;
  if (!f) { titStop(); return; }
  const t = f.titr, ph = Calc.titrationPH({ analyte: { label: t.a, c: t.ca, v: t.va }, titrant: { label: t.b, c: t.cb } }, t.vb);
  const col = t.ind && t.ind !== 'none' ? Calc.indicatorColor(t.ind, ph) : null;
  const info = $('#titInfo');
  info.innerHTML = '';
  if (col) info.append(el('span', { cls: 'chip', style: 'background:' + col.color }));
  info.append(Chem.formatChem(t.b + ' added: ' + t.vb.toFixed(2) + ' mL · pH ' + Calc.fp(ph) + (col ? ' · ' + col.word : '')));
  $('#titRun').textContent = titTimer ? '❚❚ Stop' : '▶ Run';
}
function titAdd(dv) {
  const f = titFlask(); if (!f) return;
  const t = f.titr, before = titApply(f).col;
  const r = titCurve(t), lim = Math.max(100, r.vmax);
  t.vb = clamp(+(t.vb + dv).toFixed(2), 0, lim);
  const after = titApply(f).col;
  const start = t.startWord || (before && before.word);
  if (before && after && before.word === start && after.word !== start && t.endV === null) {
    t.endV = t.vb;
    toast('End point! ' + start + ' → ' + after.word + ' at ' + t.vb.toFixed(2) + ' mL', 4000);
    titStop();
  }
  const bur = page().objects.find(o => o.id === t.buretteId);
  if (bur) { bur.drip = true; clearTimeout(bur._dt); bur._dt = setTimeout(() => { bur.drip = false; requestRender(); }, 160); }
  touch(); titInfo();
}
function titStop() { if (titTimer) { clearInterval(titTimer); titTimer = null; } $('#titRun').textContent = '▶ Run'; }
function titRun() {
  if (titTimer) { titStop(); return; }
  const f = titFlask(); if (!f) return;
  pushUndo();
  f.titr.endV = null;
  titTimer = setInterval(() => {
    const g = titFlask();
    if (!g) { titStop(); return; }
    const t = g.titr, r = titCurve(t);
    if (t.vb >= r.vmax) { titStop(); toast('Burette run to ' + r.vmax + ' mL'); return; }
    // slow down (drop by drop) where the pH climbs fast, like a real titration
    const p0 = Calc.titrationPH({ analyte: { label: t.a, c: t.ca, v: t.va }, titrant: { label: t.b, c: t.cb } }, t.vb);
    const p1 = Calc.titrationPH({ analyte: { label: t.a, c: t.ca, v: t.va }, titrant: { label: t.b, c: t.cb } }, t.vb + 0.25);
    const dv = Math.abs(p1 - p0) > 0.3 ? 0.05 : r.vmax > 50 ? 0.5 : 0.25;
    const end = t.endV;
    titAdd(dv);
    if (!t.ind || t.ind === 'none') { const e = r.eqs.find(q => q.v > t.vb - dv && q.v <= t.vb); if (e && end === null) { t.endV = t.vb; titStop(); toast('Equivalence point at ' + e.v.toFixed(2) + ' mL (pH ' + Calc.fp(e.pH) + ')', 4000); } }
  }, 60);
  titInfo();
}
function titWrite() {
  const f = titFlask(); if (!f) return;
  const t = f.titr, r = titCurve(t);
  const v = t.endV !== null ? t.endV : (r.eqs.length ? r.eqs[r.eqs.length - 1].v : t.vb);
  const nB = t.cb * v / 1000, nA = nB * r.per[1] / r.per[0];
  const lines = [
    'Titration: ' + Calc.fmt(t.va) + ' mL of ' + t.a + ' with ' + Calc.fmt(t.cb) + ' M ' + t.b + (t.ind && t.ind !== 'none' ? ' (' + t.ind + ')' : ''),
    'End point at ' + v.toFixed(2) + ' mL of ' + t.b,
    'n(' + t.b + ') = c × V = ' + Calc.fmt(t.cb) + ' × ' + Calc.fmt(v / 1000) + ' = ' + Calc.fmt(nB) + ' mol',
    'n(' + t.a + ') = ' + r.per[1] + '/' + r.per[0] + ' × ' + Calc.fmt(nB) + ' = ' + Calc.fmt(nA) + ' mol',
    'c(' + t.a + ') = n / V = ' + Calc.fmt(nA) + ' ÷ ' + Calc.fmt(t.va / 1000) + ' = ' + Calc.fmt(nA / (t.va / 1000)) + ' M',
  ];
  const g = page().objects.find(o => o.id === t.graphId);
  writeLines(lines, g || f);
}
$$('#titbar [data-tit]').forEach(b => b.addEventListener('click', () => {
  const a = b.dataset.tit, f = titFlask();
  if (!f) return;
  if (a === 'close') { titStop(); titId = null; titInfo(); return; }
  if (a === 'run') { titRun(); return; }
  if (a === 'write') { titWrite(); return; }
  titStop();
  pushUndo('titr');
  if (a === 'reset') { f.titr.vb = 0; f.titr.endV = null; titApply(f); touch(); titInfo(); return; }
  titAdd(a === 'drop' ? 0.05 : +a);
}));
$('#titbar').addEventListener('pointerdown', e => e.stopPropagation());

// ---------------------------------------------------------------- pH graph object { type:'graph', x1..y2, title, xlab, ylab, xmax, pts, eqs, cur }
function drawGraph(c, o) {
  const b = boxOf(o);
  if (b.w < 4 || b.h < 4) return;
  const fs = Math.max(4, Math.min(b.w, b.h) * 0.055);
  const L = b.x + fs * 3.2, R = b.x + b.w - fs * 0.8, T = b.y + fs * 2.2, B = b.y + b.h - fs * 2.8;
  const xm = o.xmax || 50, X = v => L + (R - L) * v / xm, Y = p => B - (B - T) * clamp(p, 0, 14) / 14;
  c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(b.x, b.y, b.w, b.h);
  c.font = `${fs}px ${FONT}`; c.fillStyle = o.color; c.strokeStyle = o.color;
  c.lineWidth = Math.max(0.5, fs * 0.08);
  // grid + ticks
  c.save(); c.globalAlpha = 0.18;
  for (let p = 0; p <= 14; p += 2) { c.beginPath(); c.moveTo(L, Y(p)); c.lineTo(R, Y(p)); c.stroke(); }
  const step = xm <= 20 ? 2 : xm <= 60 ? 5 : 10;
  for (let v = 0; v <= xm + 1e-9; v += step) { c.beginPath(); c.moveTo(X(v), T); c.lineTo(X(v), B); c.stroke(); }
  c.restore();
  c.lineWidth = Math.max(0.8, fs * 0.12);
  c.beginPath(); c.moveTo(L, T); c.lineTo(L, B); c.lineTo(R, B); c.stroke();
  c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let p = 0; p <= 14; p += 2) c.fillText(String(p), L - fs * 0.4, Y(p));
  c.textAlign = 'center'; c.textBaseline = 'top';
  for (let v = 0; v <= xm + 1e-9; v += step) c.fillText(String(v), X(v), B + fs * 0.3);
  c.fillText(Chem.formatChem(o.xlab || ''), (L + R) / 2, B + fs * 1.5);
  c.fillText(Chem.formatChem(o.title || ''), (L + R) / 2, b.y + fs * 0.4);
  c.save(); c.translate(b.x + fs * 0.9, (T + B) / 2); c.rotate(-Math.PI / 2); c.fillText(o.ylab || 'pH', 0, -fs * 0.6); c.restore();
  // pH 7 line
  c.save(); c.setLineDash([fs * 0.4, fs * 0.4]); c.globalAlpha = 0.35; c.beginPath(); c.moveTo(L, Y(7)); c.lineTo(R, Y(7)); c.stroke(); c.restore();
  // end points
  for (const e of o.eqs || []) {
    c.save(); c.strokeStyle = '#e03131'; c.fillStyle = '#e03131'; c.setLineDash([fs * 0.3, fs * 0.3]);
    c.beginPath(); c.moveTo(X(e.v), B); c.lineTo(X(e.v), Y(e.pH)); c.lineTo(L, Y(e.pH)); c.stroke();
    c.setLineDash([]); c.textAlign = 'left'; c.textBaseline = 'bottom';
    c.fillText(e.v.toFixed(1) + ' mL, pH ' + e.pH.toFixed(1), X(e.v) + fs * 0.4, Y(e.pH) - fs * 0.2);
    c.restore();
  }
  // the curve so far
  const P = o.pts || [];
  if (P.length > 1) {
    c.save(); c.strokeStyle = '#1971c2'; c.lineWidth = Math.max(1, fs * 0.18);
    c.beginPath(); P.forEach(([v, p], i) => (i ? c.lineTo(X(v), Y(p)) : c.moveTo(X(v), Y(p)))); c.stroke(); c.restore();
  }
  if (o.cur) { c.fillStyle = '#1971c2'; c.beginPath(); c.arc(X(o.cur[0]), Y(o.cur[1]), fs * 0.3, 0, Math.PI * 2); c.fill(); }
  c.strokeStyle = o.color; c.lineWidth = Math.max(0.5, fs * 0.06); c.strokeRect(b.x, b.y, b.w, b.h);
}

function molMenu(cx, cy, wx, wy) {
  const ch = chemHitAt(wx, wy);
  if (ch) {
    const k = ch.atom ? aKey(ch.mol, ch.atom) : ch.mol.id + '|' + ch.bond.id;
    if (!(ch.atom ? chemSel.atoms : chemSel.bonds).has(k)) ch.atom ? setChemSel([k]) : setChemSel([], [k]);
  }
  const nA = chemSel.atoms.size, nB = chemSel.bonds.size, items = [];
  if (nA || nB) {
    if (nA) items.push({ label: 'Take out', fn: takeOut });
    items.push({ label: 'Delete', fn: deleteChem }, '-');
    if (nB || nA === 2) items.push({ label: 'Single bond', fn: () => setBond(1) }, { label: 'Double bond', fn: () => setBond(2) }, { label: 'Triple bond', fn: () => setBond(3) }, '-');
    if (nA) items.push({ label: 'Charge +', fn: () => addCharge(1) }, { label: 'Charge −', fn: () => addCharge(-1) }, '-');
    items.push({ label: 'Pick the whole molecule', fn: MOL_CMDS.whole }, { label: 'Add hydrogens', fn: MOL_CMDS.addh }, { label: 'Remove hydrogens', fn: MOL_CMDS.removeh },
      { label: 'Tidy layout', fn: MOL_CMDS.tidy }, { label: 'Write its formula', fn: MOL_CMDS.formula }, { label: 'Lone pairs on / off', fn: toggleLP });
  } else {
    const hit = topHit(wx, wy);
    if (isContainer(hit)) items.push(...containerItems(hit, cx, cy), '-');
    if (hit && hit.type === 'text') items.push(...textItems(hit), { label: 'Make molecule', fn: () => textToMolecules(hit) }, '-');
    const sx = mouse.sx, sy = mouse.sy;
    items.push({ label: 'New molecule here…', fn: () => askFormula(sx, sy, 'Type a formula: NH3, H2O, CH3COOH…', v => placeFormula(v, wx, wy)) },
      { label: 'Paste', fn: () => paste(wx, wy), disabled: !clipboard }, { label: 'Chemistry calculator…', fn: () => openCalc() }, { label: 'Zoom to fit', fn: fitView });
  }
  showMenu(cx, cy, items);
}
function buildMolPanel() {
  const q = $('#molQuick');
  for (const f of QUICK) {
    const b = document.createElement('button');
    b.className = 'btn small chip'; b.textContent = Chem.formatChem(f); b.title = 'Build ' + f + ' (or put it in the selected beaker)';
    b.addEventListener('click', () => quickAdd(f));
    q.append(b);
  }
  const g = $('#molElems');
  for (const el of [...ELEMENTS, '…']) {
    const b = document.createElement('button');
    b.className = 'btn small elem'; b.textContent = el;
    if (el !== '…') { b.style.color = Mol.labelColor(el); b.title = el + ': add to the picked atom (or change it)'; }
    else b.title = 'Another element';
    b.addEventListener('click', () => {
      if (el !== '…') { pressElement(el); return; }
      const v = (prompt('Element symbol (e.g. Si, B, Xe):') || '').trim();
      const sym = v ? v[0].toUpperCase() + v.slice(1).toLowerCase() : '';
      if (sym && Mol.EL[sym]) pressElement(sym); else if (v) toast('"' + v + '" is not an element');
    });
    g.append(b);
  }
  const build = () => { const v = $('#molFormula').value.trim(); if (!v) { $('#molFormula').focus(); return; } quickAdd(v); $('#molFormula').value = ''; };
  $('#molBuild').addEventListener('click', build);
  $('#molFormula').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); build(); } });
  $$('[data-elmode]').forEach(b => b.addEventListener('click', () => { molElemMode = b.dataset.elmode; savePrefs(); updatePanels(); }));
  $$('[data-bond]').forEach(b => b.addEventListener('click', () => setBond(+b.dataset.bond)));
  $$('[data-charge]').forEach(b => b.addEventListener('click', () => addCharge(+b.dataset.charge)));
  $$('[data-molcmd]').forEach(b => b.addEventListener('click', () => MOL_CMDS[b.dataset.molcmd]()));
  $$('[data-molstyle]').forEach(b => b.addEventListener('click', () => setMolStyle(b.dataset.molstyle)));
  $('#molLP').addEventListener('click', toggleLP);
}

// ---------------------------------------------------------------- menus
function showMenu(x, y, items) {
  const m = $('#menu');
  m.innerHTML = '';
  for (const it of items) {
    if (it === '-') { m.append(document.createElement('hr')); continue; }
    const b = document.createElement('button');
    b.textContent = it.label; b.disabled = !!it.disabled;
    b.addEventListener('click', () => { hideMenus(); it.fn(); });
    m.append(b);
  }
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = clamp(x, 4, innerWidth - r.width - 4) + 'px';
  m.style.top = clamp(y, 4, innerHeight - r.height - 4) + 'px';
}
function hideMenus() { $('#menu').hidden = true; $('#bgPop').hidden = true; }
function openCanvasMenu(cx, cy) {
  const wx = mouse.wx, wy = mouse.wy;
  if (tool === 'mol') { molMenu(cx, cy, wx, wy); return; }
  if (tool === 'select') {
    const hit = topHit(wx, wy);
    if (hit && !selection.has(hit.id)) setSelection([hit.id]);
  }
  const has = selection.size > 0;
  const items = [];
  const one = selection.size === 1 ? selectedObjs()[0] : null;
  if (isContainer(one)) items.push(...containerItems(one, cx, cy), '-');
  else if (one && one.type === 'mol') items.push({ label: 'Pick atoms (chem select)', fn: () => enterChem(one, wx, wy) }, { label: 'Write its formula', fn: () => { pushUndo(); formulaTextFor(one); touch(); } }, '-');
  else if (one && one.type === 'text') items.push(...textItems(one), { label: 'Make molecule', fn: () => textToMolecules(one) }, '-');
  const inkSel = selectedObjs().filter(o => o.type === 'stroke');
  if (inkSel.length) items.push({ label: 'Handwriting → text', fn: () => inkToText(inkSel) }, '-');
  if (has) items.push(
    { label: 'Duplicate', fn: () => duplicateSelection(false) },
    { label: 'Bring to front', fn: () => reorderSelection(true) },
    { label: 'Send to back', fn: () => reorderSelection(false) },
    { label: 'Copy', fn: copySelection },
    { label: 'Delete', fn: deleteSelection }, '-');
  items.push(
    { label: 'Paste', fn: () => paste(wx, wy), disabled: !clipboard },
    { label: 'Select all', fn: () => { setTool('select'); setSelection(page().objects.map(o => o.id)); } },
    { label: 'Chemistry calculator…', fn: () => openCalc() },
    { label: 'Zoom to fit', fn: fitView });
  showMenu(cx, cy, items);
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#menu, #bgPop, #bgBtn')) hideMenus();
  if (!molInput.hidden && e.target !== molInput && e.target !== canvas) closeMolInput(true);
}, true);

// ---------------------------------------------------------------- tools & side panel
function setTool(t) {
  if (modal) confirmModal();
  finishTextEdit();
  const changed = tool !== t;
  tool = t;
  // TV mode has no hint line: say how the chemistry tools work, and open the matching Lab page
  if (tvMode && (t === 'mol' || t === 'stamp')) {
    setLabSub(t === 'mol' ? 'mol' : 'glass');
    if (changed) toast(TV_HINTS[t], 5000);
  }
  $$('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  if (t !== 'select' && selection.size) selection.clear();
  if (t !== 'mol') { chemSel.atoms.clear(); chemSel.bonds.clear(); closeMolInput(false); }
  hoverId = null; chemHover = null;
  selectionChanged(); chemSelChanged();
  updateCursor(); updateHint(); updateCubeFace();
}
// show only the side-panel parts that matter for the current tool / selection
function updatePanels() {
  const sel = tool === 'select' ? selectedObjs() : [];
  const stampy = tool === 'stamp' || sel.some(o => o.type === 'stamp');
  $('#fillRow').style.display = (BOXY.has(tool) || sel.some(o => BOXY.has(o.type))) ? '' : 'none';
  $('#fillRow .label').textContent = stampy ? 'Liquid (in the current color)' : 'Fill';
  const texts = sel.filter(o => o.type === 'text');
  $('#formulaRow').hidden = !(tool === 'text' || texts.length);
  const fOn = texts.length ? !!texts[0].chem : formulaOn;
  $$('[data-formula]').forEach(b => b.classList.toggle('on', (b.dataset.formula === '1') === fOn));
  $('#stampPanel').hidden = tool !== 'stamp';
  const mols = tool === 'mol' ? targetMols() : sel.filter(o => o.type === 'mol'), cont = selectedContainer();
  $('#molPanel').hidden = !(tool === 'mol' || mols.length || cont);
  let info = '';
  if (mols.length) info = mols.slice(0, 3).map(molInfoText).join('\n');
  else if (cont) info = cont.contents && cont.contents.length ? 'Inside: ' + Chem.formatChem(Rx.describe(cont.contents)) + '\nTap a formula below to add it' : 'Tap a formula below to put it in';
  else if (tool === 'mol') info = 'Tap the board and type a formula (NH3), or tap a formula text to turn it into a molecule.';
  $('#molInfo').textContent = info;
  const st = mols.length ? mols[0].style || 'letters' : molStyle, lp = mols.length ? !!mols[0].lp : molLP;
  $$('[data-molstyle]').forEach(b => b.classList.toggle('on', b.dataset.molstyle === st));
  $('#molLP').classList.toggle('on', lp);
  $$('[data-elmode]').forEach(b => b.classList.toggle('on', b.dataset.elmode === molElemMode));
}
function updateCursor() {
  canvas.style.cursor = drag && (drag.mode === 'pan') ? 'grabbing'
    : { hand: 'grab', pen: 'crosshair', eraser: 'none', line: 'crosshair', arrow: 'crosshair', rect: 'crosshair', ellipse: 'crosshair', text: 'text', select: 'default', stamp: 'copy', mol: 'default' }[tool];
}
function setFormula(on) {
  const texts = tool === 'select' ? selectedObjs().filter(o => o.type === 'text') : [];
  if (texts.length) { pushUndo(); texts.forEach(o => { o.chem = on; }); touch(); }
  else { formulaOn = on; savePrefs(); }
  if (editingObj) { editingObj.chem = on; formulaOn = on; savePrefs(); placeTextEditor(); }
  updatePanels();
}
$$('[data-formula]').forEach(b => {
  b.addEventListener('pointerdown', e => e.preventDefault());   // don't steal focus from the text box
  b.addEventListener('click', () => setFormula(b.dataset.formula === '1'));
});
function setStampKind(k) {
  stampKind = k; savePrefs();
  $$('.stampBtn').forEach(b => b.classList.toggle('on', b.dataset.kind === k));
}
function buildStampGrid() {
  const grid = $('#stampGrid'); grid.innerHTML = '';
  for (const k of Chem.STAMP_ORDER) {
    const S = Chem.STAMPS[k], b = document.createElement('button');
    b.className = 'stampBtn'; b.dataset.kind = k; b.title = S.name;
    const cv = document.createElement('canvas'); cv.width = 84; cv.height = 84;
    const c = cv.getContext('2d'), s = 72 / Math.max(S.w, S.h), w = S.w * s, h = S.h * s;
    Chem.drawStamp(c, { kind: k, x1: 42 - w / 2, y1: 42 - h / 2, x2: 42 + w / 2, y2: 42 + h / 2, color: '#343a40', size: 2.5, fill: 'light', liquid: '#4dabf7' });
    b.append(cv);
    b.addEventListener('click', () => { setStampKind(k); setTool('stamp'); if (tvMode) autoCloseCube(); });
    grid.append(b);
  }
  setStampKind(stampKind);
}
function sizeKey() {
  if (tool !== 'select') return tool === 'hand' ? 'pen' : tool;   // stamp tool uses toolSize.stamp (line width)
  const s = selectedObjs();
  if (s.length && s.every(o => o.type === 'text')) return 'text';
  if (s.length && s.every(o => o.type === 'mol')) return 'mol';
  return 'pen';
}
function syncSizeUI() {
  const k = sizeKey(), sel = tool === 'select' ? selectedObjs() : [];
  let val = toolSize[k];
  if (sel.length) val = Math.round(k === 'mol' ? sel[0].fs : sel[0].size);
  const tm = tool === 'mol' ? targetMols() : [];
  if (tm.length) val = Math.round(tm[0].fs);
  $('#size').max = k === 'text' ? 200 : k === 'mol' ? 120 : 100;
  $('#size').value = val; $('#sizeVal').textContent = val;
  $('#sizeName').textContent = k === 'text' ? 'Text size' : k === 'eraser' ? 'Eraser size' : k === 'mol' ? 'Atom size' : 'Line width';
  updatePanels();
}
$('#size').addEventListener('input', e => {
  const v = +e.target.value; $('#sizeVal').textContent = v;
  if (sizeKey() === 'mol') {
    const tm = targetMols();
    if (tm.length) { pushUndo('size'); for (const o of tm) { const b = boxOf(o); scaleObj(o, b.x + b.w / 2, b.y + b.h / 2, v / o.fs, v / o.fs); } touch(); }
    else { toolSize.mol = v; savePrefs(); }
    return;
  }
  if (tool === 'select' && selection.size) {
    pushUndo('size');
    for (const o of selectedObjs()) o.size = v;
    touch();
  } else { toolSize[sizeKey()] = v; savePrefs(); requestRender(); }
});
function setColor(c) {
  color = c;
  $('#colorPick').value = c; $('#colorNow').style.background = c;
  $$('#swatches .swatch').forEach(s => s.classList.toggle('on', s.dataset.c.toLowerCase() === c.toLowerCase()));
  if (tool === 'select' && selection.size) { pushUndo('color'); for (const o of selectedObjs()) o.color = c; touch(); }
  if (tool === 'mol' && targetMols().length) { pushUndo('color'); for (const o of targetMols()) o.color = c; touch(); }
  if (editingObj) { editingObj.color = c; placeTextEditor(); }
  updateCubeFace();
  savePrefs();
}
function buildPalettes() {
  const sel = $('#paletteSel'); sel.innerHTML = '';
  for (const n of [...Object.keys(PALETTES), MY_COLORS]) { const o = document.createElement('option'); o.value = o.textContent = n; sel.append(o); }
  sel.value = paletteName;
  buildSwatches();
}
function buildSwatches() {
  const box = $('#swatches'); box.innerHTML = '';
  const list = paletteName === MY_COLORS ? customColors : PALETTES[paletteName];
  for (const c of list) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.style.background = c; b.dataset.c = c; b.title = c + (paletteName === MY_COLORS ? '  (hold or right-click to remove)' : '');
    b.addEventListener('click', () => { if (b.dataset.skip) { delete b.dataset.skip; return; } setColor(c); });
    if (paletteName === MY_COLORS) {
      const remove = () => showMenu(b.getBoundingClientRect().right, b.getBoundingClientRect().top, [{ label: 'Remove ' + c, fn: () => { customColors = customColors.filter(x => x !== c); savePrefs(); buildSwatches(); } }]);
      b.addEventListener('contextmenu', e => { e.preventDefault(); remove(); });
      let t = null;
      b.addEventListener('pointerdown', () => { t = setTimeout(() => { b.dataset.skip = '1'; remove(); }, LONG_PRESS_MS); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(t)));
    }
    box.append(b);
  }
  if (paletteName === MY_COLORS && !list.length) {
    const p = document.createElement('div'); p.className = 'label'; p.style.gridColumn = '1 / -1';
    p.textContent = 'Pick a color, then "+ Save".'; box.append(p);
  }
  setColor(color);
}
$('#paletteSel').addEventListener('change', e => { paletteName = e.target.value; savePrefs(); buildSwatches(); });
$('#colorPick').addEventListener('input', e => setColor(e.target.value));
$('#addColor').addEventListener('click', () => {
  if (!customColors.includes(color)) customColors.push(color);
  paletteName = MY_COLORS; $('#paletteSel').value = MY_COLORS; savePrefs(); buildSwatches();
  toast('Saved to My colors');
});
function setFill(f) {
  fillMode = f; savePrefs();
  $$('[data-fill]').forEach(b => b.classList.toggle('on', b.dataset.fill === f));
  if (tool === 'select') {
    const shapes = selectedObjs().filter(o => BOXY.has(o.type));
    // stamps: the liquid takes the current color, so pick a color then press Light/Solid to recolor it
    if (shapes.length) { pushUndo(); shapes.forEach(o => { o.fill = f; if (o.type === 'stamp') { o.liquid = o.liquid0 = liquidOf(o.kind, color); if (o.contents) refreshLook(o); } }); touch(); }
  }
}
$$('[data-fill]').forEach(b => b.addEventListener('click', () => setFill(b.dataset.fill)));
$$('.tool').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

// ---------------------------------------------------------------- background
function updateBgUI() {
  const p = page();
  $('#hint').classList.toggle('dark', isDark(p.bg));
  $('#bgSwatch').style.background = p.bg; $('#bgNow').style.background = p.bg; $('#bgPick').value = p.bg;
  $$('#bgSwatches .swatch').forEach(s => s.classList.toggle('on', s.dataset.c === p.bg));
  $$('[data-pattern]').forEach(b => b.classList.toggle('on', b.dataset.pattern === p.pattern));
}
function setBg(c) { pushUndo('bg'); page().bg = c; updateBgUI(); touch(); }
(() => {
  const box = $('#bgSwatches');
  for (const c of BG_PRESETS) {
    const b = document.createElement('button'); b.className = 'swatch'; b.style.background = c; b.dataset.c = c; b.title = c;
    b.addEventListener('click', () => setBg(c)); box.append(b);
  }
})();
$('#bgPick').addEventListener('input', e => setBg(e.target.value));
$$('[data-pattern]').forEach(b => b.addEventListener('click', () => { pushUndo(); page().pattern = b.dataset.pattern; updateBgUI(); touch(); }));
$('#bgAll').addEventListener('click', () => {
  pushUndo(); const { bg, pattern } = page(); pages.forEach(p => { p.bg = bg; p.pattern = pattern; }); structureChanged(); toast('Background used on all pages');
});
$('#bgBtn').addEventListener('click', () => {
  const pop = $('#bgPop');
  if (!pop.hidden) { pop.hidden = true; return; }
  $('#menu').hidden = true;
  updateBgUI(); pop.hidden = false;
  const r = $('#bgBtn').getBoundingClientRect(), pr = pop.getBoundingClientRect();
  pop.style.left = clamp(r.right - pr.width, 4, innerWidth - pr.width - 4) + 'px';
  pop.style.top = (r.bottom + 6) + 'px';
});

// ---------------------------------------------------------------- pages
let thumbTimer = 0;
function touch() { requestRender(); clearTimeout(thumbTimer); thumbTimer = setTimeout(updateCurrentThumb, 250); if (!titTimer) try { titInfo(); } catch { /* starting up */ } }
function updateCurrentThumb() { const cv = $('#pages').children[current]?.querySelector('canvas'); if (cv) drawThumb(page(), cv); }
function drawThumb(p, cv) {
  const c = cv.getContext('2d'), w = cv.width, h = cv.height;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = p.bg; c.fillRect(0, 0, w, h);
  const b = boundsOf(p.objects);
  if (!b) return;
  const pad = 10, bw = Math.max(b.x1 - b.x0, 1), bh = Math.max(b.y1 - b.y0, 1);
  const s = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh, 1);
  c.setTransform(s, 0, 0, s, w / 2 - (b.x0 + bw / 2) * s, h / 2 - (b.y0 + bh / 2) * s);
  for (const o of p.objects) drawObj(c, o);
}
let dragPage = -1;
function buildPageStrip() {
  const box = $('#pages'); box.innerHTML = '';
  pages.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'thumb' + (i === current ? ' on' : '');
    d.draggable = true; d.title = `Page ${i + 1} — click to open, hold or right-click for options, drag to reorder`;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 144;
    const lab = document.createElement('span'); lab.textContent = i + 1;
    d.append(cv, lab);
    let held = false, t = null;
    d.addEventListener('pointerdown', e => {
      if (e.button !== 0) return; held = false;
      t = setTimeout(() => { held = true; pageMenu(e.clientX, e.clientY - 10, i); }, LONG_PRESS_MS);
    });
    ['pointerup', 'pointerleave', 'pointercancel', 'dragstart'].forEach(ev => d.addEventListener(ev, () => clearTimeout(t)));
    d.addEventListener('click', () => { if (!held) gotoPage(i); });
    d.addEventListener('contextmenu', e => { e.preventDefault(); pageMenu(e.clientX, e.clientY, i); });
    d.addEventListener('dragstart', e => { dragPage = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'page'); });
    d.addEventListener('dragover', e => { if (dragPage < 0) return; e.preventDefault(); d.classList.add('dropL'); });
    d.addEventListener('dragleave', () => d.classList.remove('dropL'));
    d.addEventListener('drop', e => { e.preventDefault(); d.classList.remove('dropL'); if (dragPage >= 0 && dragPage !== i) movePage(dragPage, i); dragPage = -1; });
    d.addEventListener('dragend', () => { dragPage = -1; });
    box.append(d);
    drawThumb(p, cv);
  });
  box.children[current]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function pageMenu(x, y, i) {
  showMenu(x, y, [
    { label: 'Open', fn: () => gotoPage(i) },
    { label: 'Add page after', fn: () => addPage(i + 1) },
    { label: 'Duplicate', fn: () => { pushUndo(); const c = clone(pages[i]); c.id = uid(); c.objects.forEach(o => { o.id = uid(); }); pages.splice(i + 1, 0, c); current = i + 1; selection.clear(); structureChanged(); } },
    { label: 'Move left', fn: () => movePage(i, i - 1), disabled: i === 0 },
    { label: 'Move right', fn: () => movePage(i, i + 1), disabled: i === pages.length - 1 },
    '-',
    { label: 'Clear page', fn: () => { pushUndo(); pages[i].objects = []; selection.clear(); structureChanged(); } },
    { label: 'Delete page', fn: () => deletePage(i), disabled: pages.length === 1 },
  ]);
}
function gotoPage(i) {
  if (i < 0 || i >= pages.length || i === current) return;
  finishInteractions();
  current = i; selection.clear();
  structureChanged();
}
function addPage(at = current + 1) {
  finishInteractions();
  pushUndo();
  const p = newPage(page().bg, page().pattern);
  p.view = { px: W / 2, py: H / 2, z: 1 };
  pages.splice(at, 0, p); current = at; selection.clear();
  structureChanged();
}
function deletePage(i) {
  if (pages.length === 1) return;
  finishInteractions();
  pushUndo();
  pages.splice(i, 1);
  if (current >= pages.length || current > i) current = Math.max(0, current - 1);
  selection.clear(); structureChanged();
}
function movePage(from, to) {
  if (to < 0 || to >= pages.length) return;
  pushUndo();
  const cur = pages[current], [p] = pages.splice(from, 1);
  pages.splice(to, 0, p); current = pages.indexOf(cur);
  structureChanged();
}
function structureChanged() {
  buildPageStrip(); updateBgUI(); selectionChanged(); viewChanged();
}

// ---------------------------------------------------------------- files
function boardJSON() { return JSON.stringify({ app: 'Board', version: 1, current, pages }); }
function updateTitle() {
  $('#filename').textContent = (dirty ? '• ' : '') + fileName;
  document.title = (dirty ? '• ' : '') + fileName + ' – Board';
}
const FILE_TYPES = [{ description: 'Board file', accept: { 'application/json': ['.board'] } }];
async function save(as) {
  finishInteractions();
  const data = boardJSON();
  const suggested = fileName === 'Untitled' ? 'My board.board' : fileName;
  if (window.showSaveFilePicker) {
    try {
      if (as || !fileHandle) fileHandle = await window.showSaveFilePicker({ suggestedName: suggested, types: FILE_TYPES });
      const w = await fileHandle.createWritable(); await w.write(data); await w.close();
      fileName = fileHandle.name; dirty = false; updateTitle(); toast('Saved ' + fileName);
    } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('Could not save: ' + e.message); } }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = suggested.endsWith('.board') ? suggested : suggested + '.board';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  fileName = a.download; dirty = false; updateTitle(); toast('Downloaded ' + fileName);
}
function normalizePage(p) {
  return {
    id: typeof p.id === 'string' ? p.id : uid(),
    bg: /^#[0-9a-f]{6}$/i.test(p.bg || '') ? p.bg : '#ffffff',
    pattern: ['none', 'dots', 'grid', 'lines'].includes(p.pattern) ? p.pattern : 'none',
    objects: Array.isArray(p.objects) ? p.objects.filter(o => o && typeof o.type === 'string' && (o.type !== 'mol' || (Array.isArray(o.atoms) && Array.isArray(o.bonds)))).map(o => ({ ...o, id: o.id || uid() })) : [],
    view: p.view && isFinite(p.view.z) ? { px: +p.view.px || 0, py: +p.view.py || 0, z: clamp(+p.view.z, 0.05, 30) } : { px: 0, py: 0, z: 1 },
  };
}
function loadText(text, name, handle) {
  try {
    const d = JSON.parse(text);
    if (!d || !Array.isArray(d.pages) || !d.pages.length) throw new Error('this is not a .board file');
    finishInteractions();
    pages = d.pages.map(normalizePage);
    current = clamp(d.current | 0, 0, pages.length - 1);
    fileHandle = handle || null; fileName = name;
    undoStack = []; redoStack = []; selection.clear(); dirty = false;
    structureChanged(); updateTitle(); toast('Opened ' + name);
  } catch (e) { toast('Could not open: ' + e.message); }
}
async function openFile() {
  if (dirty && !confirm('You have unsaved changes. Open another board anyway?')) return;
  if (window.showOpenFilePicker) {
    try {
      const [h] = await window.showOpenFilePicker({ types: FILE_TYPES, multiple: false });
      const f = await h.getFile(); loadText(await f.text(), h.name, h);
    } catch (e) { if (e.name !== 'AbortError') toast('Could not open: ' + e.message); }
  } else $('#fileInput').click();
}
$('#fileInput').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (f) loadText(await f.text(), f.name, null);
});
function newBoard() {
  if (dirty && !confirm('You have unsaved changes. Start a new board anyway?')) return;
  finishInteractions();
  pages = [newPage()]; pages[0].view = { px: W / 2, py: H / 2, z: 1 };
  current = 0; undoStack = []; redoStack = []; selection.clear();
  fileHandle = null; fileName = 'Untitled'; dirty = false;
  structureChanged(); updateTitle();
}
addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', async e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (!f) return;
  if (dirty && !confirm('You have unsaved changes. Open ' + f.name + ' anyway?')) return;
  loadText(await f.text(), f.name, null);
});
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// ---------------------------------------------------------------- commands & keys
const COMMANDS = {
  new: newBoard, open: openFile, save: () => save(false), saveas: () => save(true),
  undo, redo,
  duplicate: () => duplicateSelection(false), front: () => reorderSelection(true), back: () => reorderSelection(false), delete: deleteSelection,
  zoomin: () => zoomAt(W / 2, H / 2, 1.25), zoomout: () => zoomAt(W / 2, H / 2, 0.8),
  zoom100: () => zoomAt(W / 2, H / 2, 1 / page().view.z), fit: fitView,
  addpage: () => addPage(), prevpage: () => gotoPage(current - 1), nextpage: () => gotoPage(current + 1),
};
$$('[data-cmd]').forEach(b => b.addEventListener('click', () => COMMANDS[b.dataset.cmd]()));
$('#bigBtn').addEventListener('click', () => setTV(!tvMode));

// ---------------------------------------------------------------- TV mode: the floating cube
// The normal toolbar pieces are moved (not copied) into the cube's tabs, so every button keeps working.
const cube = $('#cube'), cubeBtn = $('#cubeBtn'), cubePanel = $('#cubePanel');
const CUBE_LAYOUT = { tools: ['#tools', '#histGroup', '#zoomBox'], color: ['#sidepanel'], lab: ['#molPanel', '#stampPanel'], page: ['#pagebar', '#bgBtn'], file: ['#fileGroup', '#bigBtn'] };
const moved = [];   // [element, oldParent, oldNextSibling] in move order
function setTV(on) {
  finishInteractions(); hideMenus();
  tvMode = on; touchMode = on;
  document.body.classList.toggle('tv', on);
  $('#bigBtn').classList.toggle('on', on);
  $('#bigBtn').textContent = on ? 'Leave TV mode' : 'TV mode';
  if (on) {
    for (const [tab, sels] of Object.entries(CUBE_LAYOUT)) {
      const box = cubePanel.querySelector(`.cubeTab[data-tab="${tab}"]`);
      for (const s of sels) { const el = $(s); moved.push([el, el.parentNode, el.nextSibling]); box.append(el); }
    }
  } else {
    while (moved.length) { const [el, p, next] = moved.pop(); p.insertBefore(el, next); }
    closeCube();
  }
  cube.hidden = !on;
  setCubeTab(cubeTab);
  chemSelChanged();
  savePrefs();
  resize(); placeCube();
  requestAnimationFrame(() => { resize(); placeCube(); buildPageStrip(); });
}
const cubeOpen = () => !cubePanel.hidden;
function openCube() { cubePanel.hidden = false; cubeBtn.classList.add('open'); placeCube(); if (cubeTab === 'page') buildPageStrip(); savePrefs(); }
function closeCube() { cubePanel.hidden = true; cubeBtn.classList.remove('open'); hideMenus(); savePrefs(); }
// closes only when not pinned (used by "picked a tool" and "tapped the board")
function autoCloseCube() { if (!cubePinned) closeCube(); }
function setCubePin(on) {
  cubePinned = on;
  $('#cubePin').classList.toggle('on', on);
  $('#cubePin').title = on ? 'Kept open — tap to let it close by itself again' : 'Keep open: the cube stays open while you draw';
  savePrefs();
}
$('#cubePin').addEventListener('click', () => setCubePin(!cubePinned));
// the Lab tab shows one page at a time so nothing ends up below the fold
let labSub = 'mol';
function setLabSub(v) {
  labSub = v;
  cubePanel.querySelector('.cubeTab[data-tab="lab"]').dataset.lab = v;
  $$('#labSwitch [data-lab]').forEach(b => b.classList.toggle('on', b.dataset.lab === v));
  if (cubeOpen()) placeCube();
}
$$('#labSwitch [data-lab]').forEach(b => b.addEventListener('click', () => setLabSub(b.dataset.lab)));
setLabSub('mol');
$('#molMore').addEventListener('click', () => { setCubeTab('lab'); setLabSub('mol'); openCube(); });
$('#selCtx').addEventListener('click', e => {
  const strokes = selectedObjs().filter(o => o.type === 'stroke');
  if (strokes.length && strokes.length === selection.size) { inkToText(strokes); return; }
  const one = selection.size === 1 ? selectedObjs()[0] : null;
  if (!one) return;
  const b = boxOf(one);
  if (isContainer(one)) {
    const r = e.currentTarget.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const [sx, sy] = toScreen(b.x + b.w / 2, b.y);
    showMenu(r.left, r.bottom + 6, containerItems(one, sx + sr.left, sy + sr.top));
  } else if (one.type === 'mol') enterChem(one, b.x - 1e6, b.y - 1e6);
  else if (one.type === 'text') {
    const items = textItems(one);
    if (!items.length) { textToMolecules(one); return; }
    const r = e.currentTarget.getBoundingClientRect();
    showMenu(r.left, r.bottom + 6, items.concat('-', { label: 'Make molecule', fn: () => textToMolecules(one) }));
  }
});
function applyCubeSize() {
  cubePanel.style.width = cubeSize ? clamp(cubeSize.w, 220, Math.max(220, W - 72)) + 'px' : '';
  cubePanel.style.height = cubeSize && cubeSize.h ? clamp(cubeSize.h, 120, Math.max(120, H - 8)) + 'px' : '';
}
// resize grip: drag the corner to change width (x) and height (y); double-tap it to reset
let gripDrag = null;
const grip = $('#cubeGrip');
grip.addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  gripDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, w0: cubePanel.offsetWidth, h0: cubePanel.offsetHeight,
    left: cubePanel.classList.contains('leftSide') };
});
grip.addEventListener('pointermove', e => {
  if (!gripDrag || e.pointerId !== gripDrag.id) return;
  const dx = e.clientX - gripDrag.sx, dy = e.clientY - gripDrag.sy;
  cubeSize = { w: gripDrag.w0 + (gripDrag.left ? -dx : dx), h: gripDrag.h0 + dy };
  applyCubeSize(); placeCube(gripDrag.left ? 'left' : 'right');
});
const endGrip = e => { if (gripDrag && e.pointerId === gripDrag.id) { gripDrag = null; savePrefs(); } };
grip.addEventListener('pointerup', endGrip);
grip.addEventListener('pointercancel', endGrip);
grip.addEventListener('dblclick', () => { cubeSize = null; applyCubeSize(); placeCube(); savePrefs(); });
function setCubeTab(t) {
  cubeTab = t;
  $$('#cubeTabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $$('.cubeTab').forEach(d => { d.hidden = d.dataset.tab !== t; });
  if (cubeOpen()) placeCube();
  savePrefs();
}
function placeCube(lockSide) {
  if (!tvMode) return;
  cubePos.x = clamp(cubePos.x, 4, Math.max(4, W - 60));
  cubePos.y = clamp(cubePos.y, 4, Math.max(4, H - 60));
  cube.style.left = cubePos.x + 'px'; cube.style.top = cubePos.y + 'px';
  if (!cubeOpen()) return;
  cubePanel.style.maxHeight = (H - 8) + 'px';
  applyCubeSize();
  const pw = cubePanel.offsetWidth, ph = cubePanel.offsetHeight;
  // open on the side with room (kept fixed while resizing), keep it inside the board
  const right = lockSide ? lockSide === 'right' : (cubePos.x + 64 + pw <= W - 4 || cubePos.x < pw + 12);
  cubePanel.classList.toggle('leftSide', !right);
  cubePanel.style.left = right ? '64px' : -(pw + 8) + 'px';
  let top = 0;
  if (cubePos.y + ph > H - 4) top = H - 4 - ph - cubePos.y;
  if (cubePos.y + top < 4) top = 4 - cubePos.y;
  cubePanel.style.top = top + 'px';
}
function updateCubeFace() {
  const b = document.querySelector(`.tool[data-tool="${tool}"]`);
  $('#cubeIcon').innerHTML = b ? b.innerHTML : '';
  $('#cubeColor').style.background = color;
}
let cubeDrag = null;
cubeBtn.addEventListener('pointerdown', e => {
  e.preventDefault();
  try { cubeBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  cubeDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: cubePos.x, y0: cubePos.y, moved: false };
});
cubeBtn.addEventListener('pointermove', e => {
  if (!cubeDrag || e.pointerId !== cubeDrag.id) return;
  const dx = e.clientX - cubeDrag.sx, dy = e.clientY - cubeDrag.sy;
  if (!cubeDrag.moved && Math.hypot(dx, dy) < 10) return;
  cubeDrag.moved = true; cubeBtn.style.cursor = 'grabbing';
  cubePos.x = cubeDrag.x0 + dx; cubePos.y = cubeDrag.y0 + dy;
  placeCube();
});
function endCubeDrag(e) {
  if (!cubeDrag || e.pointerId !== cubeDrag.id) return;
  const wasTap = !cubeDrag.moved && e.type === 'pointerup';
  cubeDrag = null; cubeBtn.style.cursor = '';
  if (wasTap) cubeOpen() ? closeCube() : openCube();
  else savePrefs();
}
cubeBtn.addEventListener('pointerup', endCubeDrag);
cubeBtn.addEventListener('pointercancel', endCubeDrag);
$$('#cubeTabs [data-tab]').forEach(b => b.addEventListener('click', () => setCubeTab(b.dataset.tab)));
// picking a tool in the cube closes it so you can draw straight away
$('#tools').addEventListener('click', e => { if (tvMode && e.target.closest('.tool')) autoCloseCube(); });

addEventListener('keydown', e => {
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl) {
    if (k === 'z' && e.shiftKey || k === 'y') { e.preventDefault(); redo(); }
    else if (k === 'z') { e.preventDefault(); undo(); }
    else if (k === 's') { e.preventDefault(); save(e.shiftKey); }
    else if (k === 'o') { e.preventDefault(); openFile(); }
    else if (k === 'a') { e.preventDefault(); setTool('select'); setSelection(page().objects.map(o => o.id)); }
    else if (k === 'c') { copySelection(); }
    else if (k === 'x') { copySelection(); deleteSelection(); }
    else if (k === 'v') { e.preventDefault(); paste(mouse.wx, mouse.wy); }
    else if (k === 'd') { e.preventDefault(); duplicateSelection(false); }
    if (modal && e.key === 'Control') modal.ctrl = true;
    return;
  }
  if (modal) {
    if (k === 'x' || k === 'y') { modal.axis = modal.axis === k ? null : k; updateModal(); updateHint(); }
    else if (k === 'enter' || k === ' ') confirmModal();
    else if (k === 'escape') cancelModal();
    else if (k === 'g' || k === 's' || k === 'r') { const kind = k.toUpperCase(); if (kind !== modal.kind) { resetOrigs(modal.origs); const u = modal.undo; startModal(kind); modal.undo = u; } }
    e.preventDefault(); return;
  }
  if (e.shiftKey && k === 'd') { e.preventDefault(); duplicateSelection(true); return; }
  if (k === 'g' || k === 's' || k === 'r') { if (selection.size) { e.preventDefault(); startModal(k.toUpperCase()); } return; }
  if (tool === 'mol' && (k === 'x' || k === 'delete' || k === 'backspace')) { e.preventDefault(); deleteChem(); return; }
  if (k === 'x' || k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSelection(); return; }
  if (k === 'a' && e.altKey) { e.preventDefault(); setSelection([]); return; }
  if (k === 'a') { setTool('select'); setSelection(page().objects.map(o => o.id)); return; }
  if (k === 'escape') { hideMenus(); setSelection([]); clearChemSel(); return; }
  if (k === 'home') { fitView(); return; }
  if (k === 'pageup') { e.preventDefault(); gotoPage(current - 1); return; }
  if (k === 'pagedown') { e.preventDefault(); gotoPage(current + 1); return; }
  if (k === '[' || k === ']') {
    const sk = sizeKey(); toolSize[sk] = clamp(Math.round(toolSize[sk] * (k === ']' ? 1.2 : 1 / 1.2)) + (k === ']' ? 1 : 0), 1, 200);
    syncSizeUI(); savePrefs(); requestRender(); return;
  }
  if (TOOL_KEYS[k] && !e.altKey) setTool(TOOL_KEYS[k]);
});
addEventListener('keyup', e => { if (modal && e.key === 'Control') { modal.ctrl = false; updateModal(); } });

// ---------------------------------------------------------------- hint / toast
const TOOL_HINTS = {
  select: 'Click to select · drag to move · drag corners to resize · round handle rotates · hold for menu · keys: G move, S scale, R rotate, Shift+D duplicate, X delete',
  hand: 'Drag to move around the board · hold for menu',
  pen: 'Draw · Shift+drag on shapes keeps them straight/square',
  eraser: 'Drag over lines to erase them',
  line: 'Drag to draw a line (Shift = 45° steps)', arrow: 'Drag to draw an arrow (Shift = 45° steps)',
  rect: 'Drag to draw a rectangle (Shift = square)', ellipse: 'Drag to draw an ellipse (Shift = circle)',
  text: 'Click to type · click outside or Esc to finish · click text to edit it · Formula: H2O → H₂O, Fe^3+ → Fe³⁺, -> → →, \\Delta → Δ',
  stamp: 'Tap to place the lab stamp · drag to set its size · Fill Light/Solid adds liquid in the current color · drop molecules into it to mix',
  mol: 'Chem select: box over handwriting turns it into text · tap the board and type NH3 · tap a formula text to turn it into a molecule · tap atoms/bonds to pick them, drag to move · box-drag picks many · double-tap = whole molecule · tap a picked bond again: single/double/triple · drop a molecule into a beaker to mix',
};
const TV_HINTS = {
  mol: 'Drag a box over handwriting to turn it into text · tap the board and type a formula (NH3) · tap an atom to pick it · hold for more',
  stamp: 'Tap the board to place glassware · cube → Lab → Glassware picks the kind and the liquid · drop molecules in to mix',
};
function updateHint() {
  let t;
  if (modal) t = `${{ G: 'Move', S: 'Scale', R: 'Rotate' }[modal.kind]}${modal.axis ? ' · ' + modal.axis.toUpperCase() + ' axis' : ''} — click / Enter to confirm, right-click / Esc to cancel, X/Y lock axis, hold Ctrl to snap`;
  else if (editingObj) t = 'Typing — click outside, Esc or Ctrl+Enter to finish';
  else t = TOOL_HINTS[tool] + ' · wheel / pinch zoom · middle mouse pans';
  $('#hint').textContent = t;
}
let toastTimer = 0;
function toast(msg, ms = 1800) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------------------------------------------------------- boot
function resize() {
  dpr = window.devicePixelRatio || 1;
  W = stage.clientWidth; H = stage.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  placeCube();
  requestRender();
}
new ResizeObserver(resize).observe(stage);
resize();
pages[0].view = { px: W / 2, py: H / 2, z: 1 };
buildPalettes();
buildStampGrid();
buildMolPanel();
setFill(fillMode);
setTool('pen');
// TV mode: remembered choice, otherwise on for touch-first screens
const reopenCube = cubePinned && prefs.cubeWasOpen === true;
setCubePin(cubePinned);
if (typeof prefs.tv === 'boolean' ? prefs.tv : matchMedia('(pointer: coarse)').matches) {
  setTV(true);
  if (reopenCube) openCube();   // a pinned cube that was open comes back open
  requestAnimationFrame(() => { pages[0].view = { px: W / 2, py: H / 2, z: 1 }; requestRender(); });
}
structureChanged();
updateTitle();
console.log('Board ' + APP_VERSION);
})();
