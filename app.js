'use strict';
/* Board — simple infinite whiteboard. Plain JS, no build step. */
(() => {
const APP_VERSION = '1.3.0';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#canvas'), ctx = canvas.getContext('2d'), stage = $('#stage');
const ta = $('#textEditor');
const mctx = document.createElement('canvas').getContext('2d');
const FONT = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const Chem = window.BoardChem;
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
  5: 'arrow', 6: 'rect', b: 'rect', 7: 'ellipse', o: 'ellipse', t: 'text', 8: 'text', k: 'stamp', 9: 'stamp' };
const BOXY = new Set(['rect', 'ellipse', 'stamp']);   // objects stored as a box (x1,y1,x2,y2) + rotation

// ---------------------------------------------------------------- prefs
const prefs = (() => { try { return JSON.parse(localStorage.getItem('board_prefs') || '{}') || {}; } catch { return {}; } })();
let paletteName = PALETTES[prefs.palette] || prefs.palette === MY_COLORS ? prefs.palette : 'Default';
let customColors = Array.isArray(prefs.custom) ? prefs.custom.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
let color = /^#[0-9a-f]{6}$/i.test(prefs.color || '') ? prefs.color : '#1e1e1e';
const toolSize = Object.assign({ pen: 4, eraser: 20, line: 3, arrow: 3, rect: 3, ellipse: 3, text: 32, stamp: 2.5 }, prefs.toolSize || {});
let fillMode = ['none', 'light', 'solid'].includes(prefs.fill) ? prefs.fill : 'none';
let formulaOn = prefs.formula !== false;   // Formula text on by default
let stampKind = Chem.STAMPS[prefs.stampKind] ? prefs.stampKind : 'beaker';
function savePrefs() {
  try {
    localStorage.setItem('board_prefs', JSON.stringify({ palette: paletteName, custom: customColors, color, toolSize, fill: fillMode,
      formula: formulaOn, stampKind, tv: tvMode, cube: cubePos, cubeTab, cubeSize, cubePinned, cubeWasOpen: tvMode && !document.getElementById('cubePanel').hidden }));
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
  if (drag && drag.mode === 'box') {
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
        color, size: toolSize.stamp, fill: fillMode, liquid: color };
      drag = { mode: 'stamp', sx, sy, wx, wy, dw: S.w / z, dh: S.h / z };
      break;
    }
    case 'text': {
      const hit = topHit(wx, wy);
      if (hit && hit.type === 'text') startTextEdit(hit, false);
      else startTextEdit({ id: uid(), type: 'text', x: wx, y: wy - toolSize.text * 0.6, text: '', color, size: toolSize.text, rot: 0, chem: formulaOn }, true);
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
    case 'box':
      if (!drag.started && Math.hypot(sx - drag.sx, sy - drag.sy) >= slop()) { drag.started = true; cancelLongPress(); }
      requestRender(); break;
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
      if (d.pushed) touch(); break;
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
  if (tool === 'select') {
    const hit = topHit(wx, wy);
    if (hit && !selection.has(hit.id)) setSelection([hit.id]);
  }
  const has = selection.size > 0;
  const items = [];
  if (has) items.push(
    { label: 'Duplicate', fn: () => duplicateSelection(false) },
    { label: 'Bring to front', fn: () => reorderSelection(true) },
    { label: 'Send to back', fn: () => reorderSelection(false) },
    { label: 'Copy', fn: copySelection },
    { label: 'Delete', fn: deleteSelection }, '-');
  items.push(
    { label: 'Paste', fn: () => paste(wx, wy), disabled: !clipboard },
    { label: 'Select all', fn: () => { setTool('select'); setSelection(page().objects.map(o => o.id)); } },
    { label: 'Zoom to fit', fn: fitView });
  showMenu(cx, cy, items);
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#menu, #bgPop, #bgBtn')) hideMenus();
}, true);

// ---------------------------------------------------------------- tools & side panel
function setTool(t) {
  if (modal) confirmModal();
  finishTextEdit();
  tool = t;
  $$('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  if (t !== 'select' && selection.size) selection.clear();
  hoverId = null;
  selectionChanged();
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
}
function updateCursor() {
  canvas.style.cursor = drag && (drag.mode === 'pan') ? 'grabbing'
    : { hand: 'grab', pen: 'crosshair', eraser: 'none', line: 'crosshair', arrow: 'crosshair', rect: 'crosshair', ellipse: 'crosshair', text: 'text', select: 'default', stamp: 'copy' }[tool];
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
  return 'pen';
}
function syncSizeUI() {
  const k = sizeKey(), sel = tool === 'select' ? selectedObjs() : [];
  let val = toolSize[k];
  if (sel.length) val = Math.round(sel[0].size);
  $('#size').max = k === 'text' ? 200 : 100;
  $('#size').value = val; $('#sizeVal').textContent = val;
  $('#sizeName').textContent = k === 'text' ? 'Text size' : k === 'eraser' ? 'Eraser size' : 'Line width';
  updatePanels();
}
$('#size').addEventListener('input', e => {
  const v = +e.target.value; $('#sizeVal').textContent = v;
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
    if (shapes.length) { pushUndo(); shapes.forEach(o => { o.fill = f; if (o.type === 'stamp') o.liquid = color; }); touch(); }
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
function touch() { requestRender(); clearTimeout(thumbTimer); thumbTimer = setTimeout(updateCurrentThumb, 250); }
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
    objects: Array.isArray(p.objects) ? p.objects.filter(o => o && typeof o.type === 'string').map(o => ({ ...o, id: o.id || uid() })) : [],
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
const CUBE_LAYOUT = { tools: ['#tools', '#histGroup', '#zoomBox'], color: ['#sidepanel'], lab: ['#stampPanel'], page: ['#pagebar', '#bgBtn'], file: ['#fileGroup', '#bigBtn'] };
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
  if (k === 'x' || k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSelection(); return; }
  if (k === 'a' && e.altKey) { e.preventDefault(); setSelection([]); return; }
  if (k === 'a') { setTool('select'); setSelection(page().objects.map(o => o.id)); return; }
  if (k === 'escape') { hideMenus(); setSelection([]); return; }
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
  stamp: 'Tap to place the lab stamp · drag to set its size · Fill Light/Solid adds liquid in the current color',
};
function updateHint() {
  let t;
  if (modal) t = `${{ G: 'Move', S: 'Scale', R: 'Rotate' }[modal.kind]}${modal.axis ? ' · ' + modal.axis.toUpperCase() + ' axis' : ''} — click / Enter to confirm, right-click / Esc to cancel, X/Y lock axis, hold Ctrl to snap`;
  else if (editingObj) t = 'Typing — click outside, Esc or Ctrl+Enter to finish';
  else t = TOOL_HINTS[tool] + ' · wheel / pinch zoom · middle mouse pans';
  $('#hint').textContent = t;
}
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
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
