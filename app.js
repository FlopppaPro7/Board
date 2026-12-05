'use strict';
/* Board — simple infinite whiteboard. Plain JS, no build step. */
(() => {
const APP_VERSION = '1.16.0';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#canvas'), ctx = canvas.getContext('2d'), stage = $('#stage');
const ta = $('#textEditor');
const mctx = document.createElement('canvas').getContext('2d');
const FONT = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const Chem = window.BoardChem, Mol = window.BoardMol, Rx = window.BoardReact, Ink = window.BoardInk, FX = window.BoardFX;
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
// the training page (train.html) in another tab teaches the reader and the neural network: pick up what it learned
const openTraining = () => window.open('train.html', '_blank');
window.addEventListener('storage', e => {
  if (e.key === INK_KEY) { try { Ink.setSamples(JSON.parse(e.newValue || '{}')); } catch { /* ignore */ } }
  else if (e.key === 'board_inkstats_v1') { try { Ink.setBias((JSON.parse(e.newValue || '{}') || {}).chars || {}); } catch { /* ignore */ } }
  else if (window.BoardInkNet && (e.key === window.BoardInkNet.KEY || e.key === null)) window.BoardInkNet.load();
});
const prefs = (() => { try { return JSON.parse(localStorage.getItem('board_prefs') || '{}') || {}; } catch { return {}; } })();
let paletteName = PALETTES[prefs.palette] || prefs.palette === MY_COLORS ? prefs.palette : 'Default';
let customColors = Array.isArray(prefs.custom) ? prefs.custom.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : [];
let color = /^#[0-9a-f]{6}$/i.test(prefs.color || '') ? prefs.color : '#1e1e1e';
const toolSize = Object.assign({ pen: 4, eraser: 20, line: 3, arrow: 3, rect: 3, ellipse: 3, text: 32, stamp: 2.5, mol: 28 }, prefs.toolSize || {});
let fillMode = ['none', 'light', 'solid'].includes(prefs.fill) ? prefs.fill : 'none';
let formulaOn = prefs.formula !== false;   // Formula text on by default
let scaleFree = prefs.scaleFree === true, scaleSnap = prefs.scaleSnap !== false;
// snap to a grid: steps of this many squares (1 square = 1 m = 50 px, like the physics scale); 0 = off; Alt drags freely
let gridStep = [1, 0.5, 0.25, 0.1].includes(prefs.gridStep) ? prefs.gridStep : 0;
const GRID_PX = 50;
const gridOn = e => gridStep > 0 && !(e && e.altKey);
const snapG = v => { const s = gridStep * GRID_PX; return Math.round(v / s) * s; };
const snapLen = v => { const s = gridStep * GRID_PX; return Math.max(s, Math.round(Math.abs(v) / s) * s) * (v < 0 ? -1 : 1); };
const unionBoxOf = list => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const o of list) { const b = boxOf(o); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };   // corner handles: stretch freely / click to round
let mathText = prefs.mathText === true;      // or Math text (stacked fractions, powers)
let stampKind = Chem.STAMPS[prefs.stampKind] ? prefs.stampKind : 'beaker';
let molStyle = ['letters', 'colors', 'balls'].includes(prefs.molStyle) ? prefs.molStyle : 'letters';
let molLP = prefs.molLP === true;                          // show lone pairs (Lewis dots) on new molecules
let molElemMode = prefs.molElemMode === 'change' ? 'change' : 'add';
// add-ons: parts of Board that are off until the user turns them on (Add-ons button, or the cube's Add-ons tab)
const ADDONS = [
  { id: 'chem', name: 'Chemistry', desc: 'Lab glassware and burner, molecules, reactions and the chemistry calculator',
    icon: '<path d="M9 3h6 M10 3v6l-5 9.5A1.7 1.7 0 006.5 21h11a1.7 1.7 0 001.5-2.5L14 9V3 M7.5 15h9"/>' },
  { id: 'phys', name: 'Physics', desc: 'Press Play and your drawing falls, rolls, bounces and swings',
    icon: '<path d="M4 3h16 M12 3l4.2 11"/><circle cx="17" cy="16.6" r="3"/>' },
  { id: 'physplus', name: 'Physics+', desc: 'Exact numbers for physics: mass in kg, pushes and starting speeds at any angle (0–359°), gravity any strength and any way, exact positions and angles, motors in rpm with torque and a start time, more graphs',
    icon: '<path d="M4 20h16 M7 20V9 M7 9l10-5"/><path d="M14 4.5h3v3"/><circle cx="7" cy="9" r="1.6"/>' },
  { id: 'chemplus', name: 'Chem+', desc: 'High school to university chemistry: watch the atoms move in a reaction; gases (atm, kPa…), energy, equilibrium, rates and electrochemistry',
    icon: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(-60 12 12)"/>' },
  { id: 'math', name: 'Math notes', desc: 'Write math, select it and tap = Answer — units, fractions, powers and roots. Select P = 2 atm, V = 5 L, T = 300 K, PV = nRT and n = ? together to solve for n',
    icon: '<path d="M4 7h6 M7 4v6 M14 7h6 M4 17h6 M14 15h6 M14 19h6"/>' },
  { id: 'ink', name: 'Handwriting to text', desc: 'Turn written formulas and words into text, and train it on your writing',
    icon: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 20h6"/>' },
];
const addons = Object.assign({ chem: false, chemplus: false, phys: false, physplus: false, math: false, ink: false }, prefs.addons && typeof prefs.addons === 'object' ? prefs.addons : {});
function savePrefs() {
  try {
    localStorage.setItem('board_prefs', JSON.stringify({ palette: paletteName, custom: customColors, color, toolSize, fill: fillMode,
      formula: formulaOn, mathText, scaleFree, scaleSnap, gridStep, stampKind, molStyle, molLP, molElemMode, addons, addonsHint: true, tv: tvMode, cube: cubePos, cubeTab, cubeSize, cubePinned, cubeWasOpen: tvMode && !document.getElementById('cubePanel').hidden }));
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
let cubeTab = ['tools', 'color', 'lab', 'page', 'file', 'addons'].includes(prefs.cubeTab) ? prefs.cubeTab : 'tools';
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
  return JSON.stringify({ current, pages: pages.map(p => ({ id: p.id, bg: p.bg, pattern: p.pattern, phys: p.phys, objects: p.objects })) });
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
function undo() { if (physActive()) { physStop(); return; } finishInteractions(); if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); lastCoalesce.key = ''; markDirty(); }
function redo() { if (physActive()) { physStop(); return; } finishInteractions(); if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); lastCoalesce.key = ''; markDirty(); }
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
const HAND_FONT = '"Segoe Print", "Bradley Hand", "Chalkboard SE", "Comic Sans MS", cursive';
const textFont = o => (o.hand ? HAND_FONT : FONT);
function textMetrics(o) {
  const key = o.size + '|' + (o.math ? 'm|' : o.chem ? 'f|' : 'p|') + (o.hand ? 'h|' : '') + o.text;
  let m = textCache.get(key);
  if (!m && o.math && window.BoardMath) {
    // Math text: stacked fractions, raised powers, root signs (mathx.js)
    try { const L = window.BoardMath.layout(mctx, o.text, o.size, textFont(o)); m = { w: L.w, h: L.h, lines: [], lay: L }; } catch { m = null; }
    if (m) { if (textCache.size > 500) textCache.clear(); textCache.set(key, m); }
  }
  if (!m) {
    const lines = (o.chem ? Chem.formatChem(o.text) : o.text).split('\n');
    mctx.font = `${o.size}px ${textFont(o)}`;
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
  if (o.type === 'joint') return jointBox(o);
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
    case 'joint': return hitJoint(o, x, y, tol);
    case 'atom': case 'graph': { const b = boxOf(o); return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol; }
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
  if (o.type === 'joint') moveJointEnds(o, (x, y) => [x + dx, y + dy]);
  else if (o.type === 'stroke') { for (let i = 0; i < o.pts.length; i += 2) { o.pts[i] += dx; o.pts[i + 1] += dy; } }
  else if (o.type === 'text') { o.x += dx; o.y += dy; }
  else if (o.type === 'mol') { for (const a of o.atoms) { a.x += dx; a.y += dy; } }
  else { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
}
function scaleObj(o, cx, cy, sx, sy) {
  const u = Math.sqrt(Math.abs(sx * sy)) || 0.01;
  const f = (x, y) => [cx + (x - cx) * sx, cy + (y - cy) * sy];
  if (o.type === 'joint') moveJointEnds(o, f);
  else if (o.type === 'stroke') {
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
  if (o.type === 'joint') moveJointEnds(o, (x, y) => rotPt(x, y, cx, cy, a));
  else if (o.type === 'stroke') { for (let i = 0; i < o.pts.length; i += 2) [o.pts[i], o.pts[i + 1]] = rotPt(o.pts[i], o.pts[i + 1], cx, cy, a); }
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
  let step = 25;   // half a grid square, so dots and lines sit on the snap grid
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
/** while snapping: the grid it snaps to, faint, with whole squares (1 m) a little darker */
function drawSnapGrid(c, v) {
  let s = gridStep * GRID_PX * v.z;
  while (s < 7) s *= 2;
  const big = GRID_PX * v.z;
  c.save(); c.lineWidth = 1;
  for (const [step, a] of [[s, 0.13], [big >= 7 ? big : 0, 0.28]]) {
    if (!step) continue;
    c.strokeStyle = `rgba(25,113,194,${a})`; c.beginPath();
    const ox = ((v.px % step) + step) % step, oy = ((v.py % step) + step) % step;
    for (let x = ox; x < W; x += step) { c.moveTo(Math.round(x) + 0.5, 0); c.lineTo(Math.round(x) + 0.5, H); }
    for (let y = oy; y < H; y += step) { c.moveTo(0, Math.round(y) + 0.5); c.lineTo(W, Math.round(y) + 0.5); }
    c.stroke();
  }
  c.restore();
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
      if (m.lay) { m.lay.draw(c, 0, 0); break; }
      c.font = `${o.size}px ${textFont(o)}`;
      c.textBaseline = 'top';
      m.lines.forEach((l, i) => c.fillText(l, 0, i * o.size * 1.25 + o.size * 0.1));
      break;
    }
    case 'stamp':
      Chem.drawStamp(c, FX.view(o), FX.hook);   // FX: reaction effects (colour fading, bubbles, flames…)
      break;
    case 'mol':
      Mol.draw(c, o, FONT);
      break;
    case 'atom':
      window.BoardAtoms.drawShells(c, o, FONT);
      break;
    case 'graph':
      if (o.series) drawSeriesGraph(c, o); else drawGraph(c, o);
      break;
    case 'joint':
      drawJoint(c, o);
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
  const heating = heatTick(performance.now());
  FX.tick(performance.now());
  const p = page(), v = p.view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = p.bg; ctx.fillRect(0, 0, W, H);
  drawPattern(ctx, p, v, W, H);
  if (gridStep > 0 && drag && (drag.mode === 'hscale' || drag.mode === 'shape' || (drag.mode === 'move' && drag.started))) drawSnapGrid(ctx, v);
  ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.px, dpr * v.py);
  for (const o of p.objects) if (isBurner(o) && !phys.hidden.has(o.id)) drawObj(ctx, o);   // burners first: their flame goes under the glass
  for (const o of p.objects) if (o !== editingObj && !isBurner(o) && !phys.hidden.has(o.id)) drawObj(ctx, o);
  if (drawing) drawObj(ctx, drawing);
  drawPhysWorld(ctx);
  FX.drawTop(ctx);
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
  if (tool === 'eraser' && mouse.inside && !physActive()) {
    ctx.strokeStyle = isDark(p.bg) ? '#fff' : '#333'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(mouse.sx, mouse.sy, toolSize.eraser, 0, Math.PI * 2); ctx.stroke();
  }
  drawPhysOverlay(ctx);
  FX.drawScreen(ctx, W, H);
  if (heating || FX.busy()) requestRender();   // keep animating while something heats or a reaction plays
}

// ---------------------------------------------------------------- selection helpers
const selectedObjs = () => page().objects.filter(o => selection.has(o.id));
function setSelection(ids) { selection = new Set(ids); selectionChanged(); }
function selectionChanged() {
  $('#selbar').hidden = !(selection.size && tool === 'select');
  // one handy chemistry button for the picked thing: glassware menu, pick its atoms, or text -> molecule
  const one = selection.size === 1 && tool === 'select' ? selectedObjs()[0] : null;
  const sel = tool === 'select' ? selectedObjs() : [];
  const ctx = isContainer(one) ? ['Lab ▾', 'Put in, look inside, indicator, pour out…'] : isBurner(one) ? ['Burner ▾', 'Light it, turn it off, blue or yellow flame'] : one && one.type === 'mol' ? ['Atoms', 'Pick its atoms (chem select)']
    : one && one.type === 'text' ? (textItems(one).length ? [addons.chem ? 'Chem ▾' : 'Text ▾', addons.chem ? 'Balance, fix the reading, molecule…' : 'Fix the reading, back to handwriting']
      : addons.chem ? ['Molecule', 'Turn this formula into a molecule'] : null)
    : inkOn() && sel.length && sel.every(o => o.type === 'stroke') ? ['To text', 'Read the handwriting and turn it into text'] : null;
  $('#selCtx').hidden = !ctx;
  if (!$('#sizePop').hidden) { if (selection.size && tool === 'select') sizeUI(); else $('#sizePop').hidden = true; }
  $('#selAns').hidden = !(addons.math && sel.some(o => o.type === 'stroke' || (isMathText(o) && /[\d=?]/.test(o.text))));
  if (ctx) { $('#selCtx').textContent = ctx[0]; $('#selCtx').title = ctx[1]; }
  if (tvMode && isContainer(one)) setLabSub('mol');
  if (one && one.titr && isContainer(one)) titId = one.id;
  try { titInfo(); } catch { /* not ready yet */ }
  try { physSelUI(); } catch { /* not ready yet */ }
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
  const src = selectedObjs(), copies = src.map(o => { const c = clone(o); c.id = uid(); translateObj(c, off, off); return c; });
  remapJoints(copies, src.map((o, i) => [o.id, copies[i].id]));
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
  remapJoints(copies, clipboard.map((o, i) => [o.id, copies[i].id]));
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
  if (physPointerDown(e, sx, sy, wx, wy)) { if (drag) drag.pid = e.pointerId; requestRender(); return; }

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
      { const [gx, gy] = gridOn(e) ? [snapG(wx), snapG(wy)] : [wx, wy];
        drawing = { id: uid(), type: tool, x1: gx, y1: gy, x2: gx, y2: gy, color, size: toolSize[tool] }; }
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
      else startTextEdit({ id: uid(), type: 'text', x: wx, y: wy - toolSize.text * 0.6, text: '', color, size: toolSize.text, rot: 0, chem: formulaOn && !(mathText && addons.math), math: mathText && addons.math }, true);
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
          drag = { mode: 'hscale', origs: captureOrigs(list), pushed: false, sx, sy, anchor: cs[(hd.i + 2) % 4], corner: cs[hd.i], ci: hd.i };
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
    if (physActive()) { canvas.style.cursor = phys.world.bodyAt(mouse.wx, mouse.wy) ? 'grab' : 'default'; return; }
    if (phys.arm) { canvas.style.cursor = 'crosshair'; requestRender(); return; }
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
      } else {
        if (gridOn(e)) { x2 = snapG(x2); y2 = snapG(y2); }   // corners on the grid
        if (scaleSnap && (tool === 'rect' || tool === 'ellipse')) {   // nearly round: click to a circle (square)
          const dx = x2 - drawing.x1, dy = y2 - drawing.y1, a = Math.abs(dx), b = Math.abs(dy);
          if (Math.max(a, b) > 8 && Math.abs(a - b) < 0.07 * Math.max(a, b)) { const m = gridOn(e) ? Math.max(a, b) : (a + b) / 2; x2 = drawing.x1 + Math.sign(dx || 1) * m; y2 = drawing.y1 + Math.sign(dy || 1) * m; }
        }
      }
      drawing.x2 = x2; drawing.y2 = y2; requestRender(); break;
    }
    case 'move': {
      if (!drag.started) { if (Math.hypot(sx - drag.sx, sy - drag.sy) < slop()) break; drag.started = true; cancelLongPress(); }
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      resetOrigs(drag.origs);
      let dx = mouse.wx - drag.wx, dy = mouse.wy - drag.wy;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (gridOn(e)) {   // the picked things' top-left corner lands on the grid
        const B = drag.gb || (drag.gb = unionBoxOf(drag.origs.map(([, c]) => c)));
        dx = snapG(B.x + dx) - B.x; dy = snapG(B.y + dy) - B.y;
      }
      drag.origs.forEach(([o]) => translateObj(o, dx, dy));
      requestRender(); break;
    }
    case 'hscale': {
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      resetOrigs(drag.origs);
      let [ax, ay] = drag.anchor, [cx0, cy0] = drag.corner, fx, fy;
      if (gridOn(e)) {   // on the grid: turn about the shapes' own corner (not the frame round their lines), so it stays on the grid
        const B = drag.gb || (drag.gb = unionBoxOf(drag.origs.map(([, c]) => c))), C = [[B.x, B.y], [B.x + B.w, B.y], [B.x + B.w, B.y + B.h], [B.x, B.y + B.h]];
        [ax, ay] = C[(drag.ci + 2) % 4]; [cx0, cy0] = C[drag.ci];
      }
      if (e.shiftKey !== scaleFree) {   // stretch (Shift swaps the Size setting)
        fx = Math.abs(cx0 - ax) > 1e-6 ? (mouse.wx - ax) / (cx0 - ax) : 1; fy = Math.abs(cy0 - ay) > 1e-6 ? (mouse.wy - ay) / (cy0 - ay) : 1;
        // nearly as wide as tall: click to a circle or square
        const one = drag.origs.length === 1 ? drag.origs[0][1] : null;
        drag.even = false;
        if (scaleSnap && one && evenable(one)) {
          const b = boxOf(one), w2 = b.w * Math.abs(fx), h2 = b.h * Math.abs(fy);
          if (b.w > 0 && b.h > 0 && Math.abs(w2 - h2) < 0.07 * Math.max(w2, h2)) { const s = (w2 + h2) / 2; fx = Math.sign(fx || 1) * s / b.w; fy = Math.sign(fy || 1) * s / b.h; drag.even = true; }
        }
      }
      else {
        const vx = cx0 - ax, vy = cy0 - ay, l2 = vx * vx + vy * vy;
        fx = fy = l2 > 1e-9 ? ((mouse.wx - ax) * vx + (mouse.wy - ay) * vy) / l2 : 1;
      }
      if (gridOn(e)) {   // sizes in whole grid steps
        const B = drag.gb || (drag.gb = unionBoxOf(drag.origs.map(([, c]) => c)));
        if (e.shiftKey !== scaleFree) {
          if (B.w > 1 && Math.abs(cx0 - ax) > 1e-6) fx = snapLen(B.w * fx) / B.w;
          if (B.h > 1 && Math.abs(cy0 - ay) > 1e-6) fy = snapLen(B.h * fy) / B.h;
        } else {
          const k = B.w >= B.h && B.w > 1 ? snapLen(B.w * fx) / B.w : B.h > 1 ? snapLen(B.h * fy) / B.h : fx;
          fx = fy = k;
        }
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
    case 'pgrab':
      physPointerMove(sx, sy); break;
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
    case 'pgrab':
      physPointerUp(d); break;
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
        if (ink.length && inkOn()) inkToText(ink);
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
  if (drag || modal || physActive()) return;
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
const inkOn = () => addons.ink || addons.math;
const strokePairs = o => { const p = []; for (let i = 0; i + 1 < o.pts.length; i += 2) p.push([o.pts[i], o.pts[i + 1]]); return p; };
/** pen strokes -> one formula text per written line; keeps the ink inside the text so it can learn and go back */
function inkToText(strokes) {
  strokes = strokes.filter(o => o.type === 'stroke' && o.pts && o.pts.length >= 2);
  if (!strokes.length) return;
  toast('Reading the handwriting…', 4000);
  setTimeout(() => {
    let lines;
    try { lines = Ink.recognize(strokes.map(o => ({ pts: strokePairs(o), ref: o }))); } catch (e) { console.error(e); toast('Could not read that'); return; }
    // math (Math notes): fractions, powers, = … when it reads better as math than as chemistry
    if (addons.math && Ink.recognizeMath) {
      let ml = null;
      try { ml = Ink.recognizeMath(strokes.map(o => ({ pts: strokePairs(o), ref: o }))); } catch (e) { console.error(e); }
      if (ml && ml.length && preferMath(lines, ml)) { mathInkToText(ml); return; }
    }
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
// fixes on the board teach the reader (templates now) and the neural network (quietly, a few seconds later),
// shared with the training page: samples in TRAIN_KEY, what gets mixed up in STATS_KEY
const TRAIN_KEY = 'board_inktrain_v1', STATS_KEY = 'board_inkstats_v1';
const loadJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : d; } catch { return d; } };
try { Ink.setBias(loadJSON(STATS_KEY, {}).chars || {}); } catch { /* old reader */ }
const SAME_CASE_K = new Set('CKOPSUVWXZY'.split(''));
const trainKey = ch => (ch.length === 1 && SAME_CASE_K.has(ch.toUpperCase()) ? ch.toUpperCase() : ch);
function normGroup(group) {   // one character's strokes -> 0–100 box (proportions kept), as the training page keeps them
  const pts = group.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), k = 100 / (Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1);
  return group.map(st => st.flatMap(([x, y]) => [Math.round((x - x0) * k), Math.round((y - y0) * k)]));
}
let tuneTimer = 0, tuning = false, fixesSinceTune = 0;
function noteFixes(groups, olds, news) {
  const train = loadJSON(TRAIN_KEY, {}), stats = loadJSON(STATS_KEY, { done: 0, hist: [], chars: {} });
  if (!stats.chars || typeof stats.chars !== 'object') stats.chars = {};
  groups.forEach((g, i) => {
    const want = news[i], got = olds[i];
    if (!want || !got || want === got || !want.trim() || !g.length) return;
    const k = trainKey(want);
    const list = train[k] || (train[k] = []);
    list.push(normGroup(g)); if (list.length > 30) list.shift();
    const st = stats.chars[k] || (stats.chars[k] = [0, 0, {}]);
    st[0]++; st[2][got] = (st[2][got] || 0) + 1;
    fixesSinceTune++;
  });
  try { localStorage.setItem(TRAIN_KEY, JSON.stringify(train)); localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* full */ }
  Ink.setBias(stats.chars);
  clearTimeout(tuneTimer); tuneTimer = setTimeout(tuneNet, 4000);
}
async function tuneNet() {
  const NN = window.BoardInkNet;
  if (!NN || !NN.fineTune || !NN.ready() || tuning || !fixesSinceTune) return;
  if (drag) { tuneTimer = setTimeout(tuneNet, 3000); return; }
  tuning = true; fixesSinceTune = 0;
  try {
    const res = await NN.fineTune(loadJSON(TRAIN_KEY, {}), { glyphs: Ink.GLYPHS, seeds: Ink.SEED, stats: loadJSON(STATS_KEY, {}), rounds: 6, min: 1, yieldEvery: 4 });
    // keep it only if it still reads everything else about as well
    if (res && res.restNew >= res.restOld - 3 && NN.keep(res)) toast('Learned from your fixes — it reads your writing better now', 3000);
  } catch (e) { console.error(e); }
  tuning = false;
}
/** the math reading wins when it has math in it and BoardMath can read it, and the chemistry has no arrow */
function preferMath(chem, math) {
  if (chem.some(L => L.chem && /→|⇌/.test(L.text))) return false;
  const M = window.BoardMath;
  const readable = t => { try { const a = M.analyze(t); if (!a) return false; for (const part of t.split('=')) if (part.trim() && !/^\s*\?/.test(part)) M.parse(part.replace(/\?/g, '')); return true; } catch { return false; } };
  const mathy = t => /[=×÷√?]|\^\(|\)\/\(|\d\s*[+\-*/]\s*\d/.test(t);
  return math.every(L => readable(L.text)) && (math.some(L => mathy(L.text)) || chem.every(L => !L.chem));
}
function mathInkToText(lines) {
  pushUndo();
  const objs = page().objects, made = [];
  for (const L of lines) {
    const used = L.groups.flat(), size = Math.max(8, L.capH / 0.7);
    const t = { id: uid(), type: 'text', x: L.box.x0, y: L.top - size * 0.2, text: L.text, color: used[0].color, size, rot: 0, math: true };
    t.ink = { strokes: used.map(o => clone(o)), leaves: L.leaves.map(l => ({ pos: l.pos, ch: l.ch, k: l.refs.map(o => used.indexOf(o)).filter(k => k >= 0) })), read: L.text, at: [t.x, t.y],
      alts: (L.alts || []).map(a => a.text).filter(a => a !== L.text).slice(0, 4) };
    objs.splice(objs.indexOf(used[0]), 0, t);
    made.push(t);
  }
  const gone = new Set(lines.flatMap(L => L.groups.flat()));
  page().objects = objs.filter(o => !gone.has(o));
  selection.clear(); selectionChanged(); touch();
  const t = made[made.length - 1];
  toast((made.length === 1 ? 'Read: ' + window.BoardMath.plain(t.text) : 'Read ' + made.length + ' lines') + ' · wrong? hold it → Fix (it learns)', 5000);
}
/** which character of the old text each character of the new text came from (a cheapest edit path) */
function alignText(a, b) {
  const n = a.length, m = b.length, D = Array.from({ length: n + 1 }, (_, i) => { const r = new Array(m + 1).fill(0); r[0] = i; return r; });
  for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  const map = new Array(n).fill(-1);
  for (let i = n, j = m; i > 0 && j > 0;) {
    if (D[i][j] === D[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { map[i - 1] = j - 1; i--; j--; }
    else if (D[i][j] === D[i - 1][j] + 1) i--;
    else j--;
  }
  return map;
}
/** after the text of handwriting was corrected: the strokes of each character teach the new reading */
function learnFromText(o, newText) {
  const ink = o.ink;
  if (ink && ink.leaves) {   // math: the characters that were swapped for others
    const map = alignText(ink.read, newText), groups = [], olds = [], news = [];
    for (const l of ink.leaves) {
      const j = map[l.pos], ch = j >= 0 ? newText[j] : null;
      if (ch && ch !== l.ch && ch.trim() && l.k.length) { groups.push(l.k.map(k => strokePairs(ink.strokes[k]))); olds.push(l.ch); news.push(ch); }
      if (ch) { l.pos = j; l.ch = ch; } else l.pos = -1;
    }
    ink.leaves = ink.leaves.filter(l => l.pos >= 0);
    ink.read = newText;
    const added = groups.length ? Ink.learn(groups, olds, news) : 0;
    if (added) { saveInk(); noteFixes(groups, olds, news); }
    return added;
  }
  if (!ink || !ink.groups) return 0;
  const n = ink.groups.length;
  const toks = [Ink.tokens(newText, true), Ink.tokens(newText)].find(t => t.length === n);
  if (!toks) return 0;
  const groups = ink.groups.map(g => g.map(k => strokePairs(ink.strokes[k])));
  const added = Ink.learn(groups, ink.chars, toks);
  if (added) { saveInk(); noteFixes(groups, ink.chars, toks); }
  ink.chars = toks;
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
// ---------------------------------------------------------------- math notes: pick your math, tap = Answer (mathx.js)
const MATH_ANS_COLOR = '#e8590c';
const strokeBox = o => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < o.pts.length; i += 2) { const x = o.pts[i], y = o.pts[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};
const unionBox = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
function isMathText(o) { return o.type === 'text' && !o.mathAns && !o.rot && !(o.chem && /→|⇌|->|<=>/.test(o.text)); }
/** the math lines in some handwriting and text: a line without = or ? is worked out as if it ended in = */
function readMathFrom(strokes, texts) {
  const byId = new Map(page().objects.map(o => [o.id, o])), out = [];
  const asks = t => /[=?]/.test(t) ? t : t.trim() ? t + '=' : '';
  if (strokes.length) {
    let lines = [];
    try { lines = Ink.recognizeMath(strokes.map(o => ({ pts: strokePairs(o), ref: o.id }))); } catch (e) { console.error(e); }
    for (const L of lines) {
      const st = L.groups.flat().map(id => byId.get(id)).filter(Boolean);
      if (!st.length || !L.text.trim()) continue;
      const box = st.map(strokeBox).reduce(unionBox);
      const bare = !/[=?]/.test(L.text);
      // the answer goes after the last = (or ?), level with it; with none, after the writing
      const end = L.leaves.filter(l => l.ch === '=' || l.ch === '?').pop();
      const eb = end && end.refs.map(id => byId.get(id)).filter(Boolean).map(strokeBox).reduce(unionBox, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
      const cy = eb && isFinite(eb.y0) ? (eb.y0 + eb.y1) / 2 : (box.y0 + box.y1) / 2;
      const size = clamp(L.capH / 0.75, 10, 400);
      out.push({ key: 'h:' + st.map(o => o.id).sort().join(','), text: asks(L.text), bare, alts: (L.alts || []).map(a => asks(a.text)).filter(a => a && a !== asks(L.text)),
        x: box.x1 + size * 0.3, cy, size, y0: box.y0, x0: box.x0, src: st });
    }
  }
  for (const o of texts) {
    const m = textMetrics(o);
    o.text.split('\n').forEach((t, i, all) => {
      if (!t.trim()) return;
      let w = m.w, cy = o.y + o.size * 0.62 + i * o.size * 1.25;
      if (!m.lay) { mctx.font = `${o.size}px ${textFont(o)}`; w = mctx.measureText(m.lines[i] || t).width; }
      else if (all.length === 1) cy = o.y + m.h / 2;
      const tt = o.chem ? t.replace(/\\Delta/g, 'Δ') : t;
      out.push({ key: 't:' + o.id + ':' + i, text: asks(tt), bare: !/[=?]/.test(tt), x: o.x + w + o.size * 0.3, cy, size: o.size, y0: o.y + i * o.size * 1.25, x0: o.x, src: [o] });
    });
  }
  return out.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}
/** values and formulas already on the page that the picked math may use: typed lines, and handwriting read before */
function mathContext(picked) {
  const objs = page().objects, ids = new Set(objs.map(o => o.id)), out = [];
  for (const o of objs) {
    if (picked.has(o.id)) continue;
    if (o.type === 'stroke' && o.mread && o.mread.k.slice(2).split(',').every(id => ids.has(id) && !picked.has(id))) out.push({ y: strokeBox(o).y0, text: o.mread.t });
    else if (isMathText(o) && o.text.includes('=')) o.text.split('\n').forEach((t, i) => { if (t.includes('=')) out.push({ y: o.y + i * o.size * 1.25, text: t }); });
  }
  return out.sort((a, b) => a.y - b.y).map(c => c.text);
}
/** read the picked math and put the answers beside the lines that ask */
function answerMath(objs) {
  if (!window.BoardMath) return;
  const strokes = objs.filter(o => o.type === 'stroke' && o.pts && o.pts.length >= 2), texts = objs.filter(isMathText);
  const src = readMathFrom(strokes, texts);
  if (!src.length) { toast('No math to read in what you picked — write something like 2 × 3 = or x = 5'); return; }
  const ctx = mathContext(new Set(objs.map(o => o.id)));
  const run = list => window.BoardMath.notebook(ctx.map((t, i) => ({ id: 'c' + i, text: t })).concat(list.map(s => ({ id: s.key, text: s.text }))));
  let res = new Map();
  try { res = run(src); } catch (e) { console.error(e); }
  // handwriting that can't be worked out (x for ×, O for 0…): the next likeliest reading that can
  for (const s of src) {
    const r = res.get(s.key);
    if (!s.alts || !s.alts.length || !r || !r.error) continue;
    for (const alt of s.alts) {
      const was = s.text; s.text = alt;
      let r2 = null;
      try { r2 = run(src); } catch (e) { /* not math */ }
      const a = r2 && r2.get(s.key);
      if (a && !a.error && (a.answer || a.kind === 'set' || a.kind === 'rel')) { res = r2; break; }
      s.text = was;
    }
  }
  pushUndo();
  const plain = window.BoardMath.plain;
  const said = [], made = [];
  // handwriting read: remembered on its first stroke, so later lines can use x = 5 or PV = nRT written here
  for (const s of src) if (s.key[0] === 'h') { s.src.forEach(o => delete o.mread); s.src.slice().sort((a, b) => (a.id < b.id ? -1 : 1))[0].mread = { k: s.key, t: s.text }; }
  for (const s of src) {
    const r = res.get(s.key);
    if (!r) { said.push('Read ' + plain(s.text) + ' — not math I know'); continue; }
    if (r.error) { said.push('Read ' + plain(s.text) + ' — ' + r.error); continue; }
    if (r.kind === 'set') { said.push('Noted ' + plain(s.text)); continue; }
    if (r.kind === 'rel') { said.push('Formula ' + plain(s.text)); continue; }
    if (!r.answer) continue;
    const text = (s.bare ? '= ' : '') + r.answer;
    // asked again: the new answer replaces the old one
    const old = page().objects.find(o => o.mathAns && o.mathAns.src === s.key && o.text === o.mathAns.text);   // (changed by hand: theirs now)
    const moved = old && (Math.abs(old.x - old.mathAns.at[0]) > 0.5 || Math.abs(old.y - old.mathAns.at[1]) > 0.5);   // dragged away: stays there
    const x = moved ? old.x : s.x, y = moved ? old.y : s.cy - s.size * 0.62;
    if (old) { page().objects = page().objects.filter(o => o !== old); selection.delete(old.id); }
    const t = { id: uid(), type: 'text', x, y, text, color: MATH_ANS_COLOR, size: s.size * 0.95, rot: 0, hand: true, mathAns: { src: s.key, text, at: [x, y] } };
    page().objects.push(t); made.push(t);
    said.push(plain(s.text).replace(/\s*=\s*$/, '') + ' = ' + r.answer + (r.note ? '  (' + r.note + ')' : ''));
  }
  touch();
  toast(said.slice(0, 3).join('  ·  ') + (said.length > 3 ? '  …' : ''), 5000);
  return made;
}
window.BoardMathNotes = { answer: objs => answerMath(objs || selectedObjs()), read: objs => readMathFrom((objs || selectedObjs()).filter(o => o.type === 'stroke'), (objs || selectedObjs()).filter(isMathText)).map(s => s.text) };
// ---------------------------------------------------------------- atom shells (Bohr diagrams), atoms.js draws them
function addShells(el, q, x, y, size) {
  const info = window.BoardAtoms.shells(el, q);
  if (!info) { toast('No such atom or ion'); return null; }
  const w = size || 220 / page().view.z, h = w * 1.12;
  const o = { id: uid(), type: 'atom', el, q: q || 0, x1: x, y1: y, x2: x + w, y2: y + h, rot: 0, color, size: 2 };
  pushUndo(); page().objects.push(o); touch();
  if (tool !== 'select') setTool('select');
  setSelection([o.id]);
  toast(info.name + ': ' + info.shells.join(', ') + ' — ' + info.Z + ' protons, ' + info.e + ' electrons', 4000);
  return o;
}
function askShells(wx, wy) {
  const v = prompt('Element or ion (Na, Cl-, Fe3+, O2-):');
  if (v == null) return;
  const a = window.BoardAtoms.parseAtom(v);
  if (!a) { toast('Write an element symbol, maybe with a charge: Na, Cl-, Fe3+'); return; }
  const w = 220 / page().view.z;
  addShells(a.el, a.q, wx - w / 2, wy - w * 0.56, w);
}
function molShells(m) {
  const picked = selAtoms().filter(x => x.mol === m).map(x => x.atom);
  const els = [...new Set((picked.length ? picked : m.atoms).map(a => a.el + '|' + (picked.length ? a.q || 0 : 0)))].slice(0, 4);
  const b = boxOf(m), w = Math.max(120, b.h * 0.9);
  els.forEach((k, i) => { const [el, q] = k.split('|'); addShells(el, +q, b.x + b.w + w * 0.15 + i * w * 1.1, b.y, w); });
}
function atomItems(o) {
  const next = d => { const syms = Object.keys(Mol.EL), i = syms.indexOf(o.el) + d; if (i >= 0 && i < syms.length) { pushUndo(); o.el = syms[i]; o.q = 0; touch(); } };
  return [
    { label: 'Next element →', fn: () => next(1) },
    { label: '← Previous element', fn: () => next(-1) },
    { label: 'Lose an electron (+)', fn: () => { pushUndo(); o.q = (o.q || 0) + 1; if (!window.BoardAtoms.shells(o.el, o.q)) o.q--; touch(); } },
    { label: 'Gain an electron (−)', fn: () => { pushUndo(); o.q = Math.max(-4, (o.q || 0) - 1); touch(); } },
    { label: 'Write its shells', fn: () => { const info = window.BoardAtoms.shells(o.el, o.q); const b = boxOf(o); const t = { id: uid(), type: 'text', x: b.x, y: b.y + b.h + 8, text: info.name + ': ' + info.shells.join(', '), color: o.color, size: Math.max(12, b.w * 0.09), rot: 0 }; pushUndo(); page().objects.push(t); touch(); } },
  ];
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
  if (addons.chem) try { b = Rx.balance(o.text); } catch { b = null; }
  if (b && b.changed) items.push({ label: 'Balance the equation', fn: () => balanceText(o) });
  const isEq = addons.chem && /->|→|<=>|⇌|<->|↔/.test(o.text);
  if (isEq) {
    items.push({ label: 'Net ionic equation', fn: () => netIonicText(o) });
    items.push({ label: 'Amounts (moles, limiting reagent)…', fn: () => openCalc('amounts', { eq: o.text, src: o }) });
    if (/<=>|⇌/.test(o.text)) items.push({ label: 'Equilibrium constant K…', fn: () => openCalc('k', { eq: o.text, src: o }) });
    if (addons.chemplus) {
      items.push({ label: 'Watch the atoms move…', fn: () => openAtoms(o.text, o) });
      items.push({ label: 'Energy: ΔH, ΔS, ΔG, K…', fn: () => openCalc('energy', { src: o, cp: 'reaction', cpVals: { eq: o.text } }) });
      if (/<=>|⇌/.test(o.text)) items.push({ label: 'What shifts it (Le Chatelier)…', fn: () => openCalc('energy', { src: o, cp: 'lechat', cpVals: { eq: o.text } }) });
    }
  }
  const at = addons.chem && window.BoardAtoms.parseAtom(o.text);
  if (at) items.push({ label: 'Atom shells (Bohr)', fn: () => { const b = boxOf(o); addShells(at.el, at.q, b.x + b.w + o.size * 0.5, b.y, Math.max(o.size * 5, 120)); } });
  const st = addons.chem && statesFor(o);
  if (st) items.push({ label: 'Add states (s) (l) (g) (aq)', fn: () => { pushUndo(); o.text = st.text; o.chem = true; touch(); toast('States: ' + Chem.formatChem(st.text), 4000); } });
  if (o.ink) {
    items.push({ label: 'Fix the reading (it learns)', fn: () => { if (tool !== 'select') setTool('select'); setSelection([o.id]); startTextEdit(o, false); } });
    if (o.text === o.ink.read) for (const alt of o.ink.alts || []) items.push({ label: 'Read as ' + (o.math ? window.BoardMath.plain(alt) : Chem.formatChem(alt)), fn: () => { pushUndo(); const n = learnFromText(o, alt); o.text = alt; touch(); if (n) toast('Learned ' + n + ' of your characters'); } });
    items.push({ label: 'Back to handwriting', fn: () => inkBack(o) });
    if (addons.ink) items.push({ label: 'Train my handwriting…', fn: openTraining });
  }
  return items;
}

// ---------------------------------------------------------------- heating with the Bunsen burner
// Glassware just above a lit burner (on a tripod, or a test tube held in the flame) warms up: water boils at 100 °C and
// boils away, leaving crystals; dry solids get hotter and break down (Rx.heat). A thermometer standing in it shows the
// temperature. Off the heat things cool back to room temperature.
const ROOM = 20;
function isBurner(o) { return !!o && o.type === 'stamp' && o.kind === 'burner'; }
let heatLast = 0;
/** the burner heating this glass and how strongly (0..1), or null */
function heatFrom(c, burners, evenOff) {
  const b = boxOf(c), bottom = b.y + b.h, cx = b.x + b.w / 2;
  let best = null;
  for (const u of burners) {
    if (u.off && !evenOff) continue;
    const bb = boxOf(u), tip = bb.y, fx = bb.x + bb.w / 2;   // the flame's tip is the top of the burner
    if (Math.abs(cx - fx) > b.w / 2 + bb.w * 0.2) continue;
    const d = (tip - bottom) / bb.h;   // above the tip > 0, down in the flame < 0
    if (d < -0.6 || d > 0.9) continue;
    const k = (d <= 0.15 ? 1 : 1 - (d - 0.15) / 0.75 * 0.7) * (u.flame === 'yellow' ? 0.45 : 1);
    if (!best || k > best.k) best = { u, k };
  }
  return best;
}
const waterKey = () => Rx.keyOf('H2O');
const isWet = c => !!c.fill && c.fill !== 'none' && (!(c.contents || []).length || c.contents.some(x => x.key === waterKey()));
const levelOf = c => (c.level != null ? c.level : Chem.STAMPS[c.kind].liquidTop || 0);
/** called every frame from render: returns true while anything is heating or cooling */
function heatTick(now) {
  const dt = Math.min(0.1, Math.max(0, (now - (heatLast || now)) / 1000));
  heatLast = now;
  if (physActive()) return false;
  const objs = page().objects, burners = objs.filter(isBurner);
  let busy = false;
  for (const u of burners) u.hot = false;
  for (const c of objs) {
    if (!isContainer(c)) continue;
    const src = burners.length ? heatFrom(c, burners) : null;
    const T0 = c.temp != null ? c.temp : ROOM;
    if (!src && T0 <= ROOM + 0.5) { if (c.temp != null) { delete c.temp; c.boiling = false; } continue; }
    busy = true;
    const wet = isWet(c);
    let T = T0;
    if (src) {
      src.u.hot = true;
      const top = wet ? 100 : src.u.flame === 'yellow' ? 280 : 450;
      T = Math.min(top, T + (wet ? 11 : 55) * src.k * dt);
    } else T = ROOM + (T - ROOM) * Math.exp(-dt * (wet ? 0.07 : 0.12));
    c.temp = T;
    const boil = !!src && wet && T >= 99.5;
    if (boil && !c.boiling) toast('Boiling: water boils at 100 °C. Keep heating to boil it dry');
    c.boiling = boil;
    if (boil) evaporate(c, src.k, dt);
    if (src) {
      if (heatReact(c, T, isWet(c))) continue;
      FX.heat(c, { T, wet: isWet(c), boil: c.boiling, level: levelOf(c), k: src.k }, dt);
    }
  }
  for (const t of objs) {   // thermometers standing in glassware
    if (t.type !== 'stamp' || t.kind !== 'thermometer') continue;
    const bb = boxOf(t), c = containerAt(bb.x + bb.w / 2, bb.y + bb.h * 0.92, null);
    if (c) t.reading = c.temp != null ? c.temp : ROOM; else if (t.reading != null) delete t.reading;
  }
  return busy;
}
/** boiling water slowly boils away; when it is gone, what was dissolved is left as crystals */
function evaporate(c, k, dt) {
  const lt0 = Chem.STAMPS[c.kind].liquidTop || 0, bot = FX.bottom(c.kind) - 3;
  c.level = Math.min(bot, levelOf(c) + Math.max(10, bot - lt0) / 28 * k * dt);   // about half a minute in a hot flame
  if (c.level >= bot) dryOut(c);
}
function dryOut(c) {
  pushUndo();
  const before = { liquid: c.liquid, solid: c.solid || null, wet: true };
  const r = Rx.dryUp(c.contents || []);
  c.contents = r.contents; c.level = null; c.fill = 'none'; c.ind = false; c.boiling = false; c.gas = false;
  refreshLook(c, false);
  const ev = [{ id: 'dry', note: '', r: [], p: r.made.map(l => ({ label: l, state: 's' })) }];
  c.fx = FX.record({ events: ev, water: false }, before, c, [], true);
  FX.play(c, c.fx);
  const went = r.gone.length ? ' (' + r.gone.join(', ') + ' went off with the steam)' : '';
  toast(Chem.formatChem(r.made.length ? 'Boiled dry: ' + r.made.join(', ') + ' crystals are left' + went : 'Boiled dry: nothing is left' + went), 4500);
  touch(); updatePanels();
}
/** something in the hot glass breaks down (thermal decomposition, sublimation, charring) */
function heatReact(c, T, wet) {
  const r = Rx.heat(c.contents || [], T, wet);
  if (!r) return false;
  pushUndo();
  const before = { liquid: c.fill && c.fill !== 'none' ? c.liquid : null, solid: c.solid || null, wet };
  c.contents = r.contents.map(({ key, label, state }) => ({ key, label, state }));
  refreshLook(c, r.gas && wet);
  writeEquation(c, r.steps);
  c.fx = FX.record(r, before, c, [], true);
  FX.play(c, c.fx);
  toast(Chem.formatChem(r.notes[0] + '  (' + Math.round(T) + ' °C)'), 4500);
  touch(); updatePanels();
  return true;
}
function burnerItems(u) {
  return [
    { label: u.off ? 'Light the burner' : 'Turn the burner off', fn: () => { pushUndo(); u.off = !u.off; touch(); } },
    u.off ? null : { label: u.flame === 'yellow' ? 'Blue flame (air hole open: hot)' : 'Yellow flame (air hole shut: gentle)', fn: () => { pushUndo(); u.flame = u.flame === 'yellow' ? 'blue' : 'yellow'; touch(); } },
  ].filter(Boolean);
}

// ---------------------------------------------------------------- mixing in glassware
function selectedContainer() { const s = tool === 'select' ? selectedObjs() : []; return s.length === 1 && isContainer(s[0]) ? s[0] : null; }
function containerAt(x, y, skip, test = isContainer) {
  const objs = page().objects;
  for (let i = objs.length - 1; i >= 0; i--) {
    const o = objs[i];
    if (!test(o) || (skip && skip.has(o))) continue;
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
    if (!c) { if (flameTestAt(o, b, set)) n++; continue; }
    const labels = speciesLabels(o);
    try { labels.forEach(l => Rx.species(l)); } catch { if (o.type === 'mol' || o.chem) toast('Can\'t put "' + labels.join(', ') + '" in there'); continue; }
    if (!labels.length) continue;
    addToContainer(c, labels);
    page().objects = page().objects.filter(q => q !== o); selection.delete(o.id); n++;
  }
  if (n) { pruneChem(); selectionChanged(); chemSelChanged(); touch(); }
  return n;
}
/** a metal compound dropped on a Bunsen burner: flame test (the molecule goes back where it was) */
function flameTestAt(o, b, set) {
  const burner = containerAt(b.x + b.w / 2, b.y + b.h / 2, set, q => q.type === 'stamp' && q.kind === 'burner');
  if (!burner) return false;
  const label = speciesLabels(o)[0];
  if (burner.off) { toast('Light the burner first (hold it → Light the burner)'); return false; }
  const r = label && FX.flameTest(burner, label);
  if (!r) { toast(label ? 'No flame colour for ' + Chem.formatChem(label) + ' — try a metal salt (NaCl, KCl, CuSO4…)' : 'Drop a formula on the burner'); return false; }
  toast(Chem.formatChem('Flame test: ' + label + ' → ' + r.word + ' flame (' + r.el + ')'), 4000);
  const bb = boxOf(burner);   // slide the formula beside the burner so the flame shows
  translateObj(o, bb.x + bb.w + 8 - b.x, bb.y + bb.h * 0.15 - b.h / 2 - b.y);
  touch();
  return false;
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
  const before = { liquid: c.fill && c.fill !== 'none' ? (c.liquid || c.liquid0) : null, solid: c.solid || null, wet: cur.some(x => x.key === Rx.keyOf('H2O')) };
  const r = Rx.mix(cur, added);
  c.contents = r.contents.map(({ key, label, state }) => ({ key, label, state }));
  refreshLook(c, r.gas);
  c.fx = FX.record(r, before, c, added);   // kept so it can be played again
  FX.play(c, c.fx);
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
  if (heatFrom(c, page().objects.filter(isBurner), true)) { t.x = b.x + b.w + fs * 0.8; t.y = b.y; }   // a burner is underneath: write it beside
  else { t.x = b.x + b.w / 2 - m.w / 2; t.y = b.y + b.h + Chem.labelHeight(c) + fs * 0.3; }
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
    { label: 'What is inside?', fn: () => toast(Chem.formatChem(has ? Rx.describe(c.contents) : 'Empty') + (has || c.ind ? '  ·  ' + Rx.indicator(c.contents || [])[1] : '') + (c.temp > ROOM + 1 ? '  ·  ' + Math.round(c.temp) + ' °C' : ''), 4000), disabled: !has && !c.ind && !(c.temp > ROOM + 1) },
    { label: c.ind ? 'Take out the indicator' : 'Add universal indicator', fn: () => { pushUndo(); const old = c.fill && c.fill !== 'none' ? c.liquid : null; c.ind = !c.ind; refreshLook(c); FX.swirl(c, old); touch(); if (c.ind) toast(Rx.indicator(c.contents || [])[1], 3000); } },
    c.fx ? { label: 'Play the reaction again ▶', fn: () => { if (!FX.prefs.on) toast('Reaction effects are off (turn them on below)'); FX.play(c, c.fx); }, disabled: !FX.prefs.on } : null,
    { label: 'Pour out as molecules', fn: () => pourOut(c), disabled: !has },
    c.titr ? { label: 'Titration controls', fn: () => { titId = c.id; titInfo(); } } : null,
    c.kind !== 'burette' ? { label: 'Titration…', fn: () => openCalc('titration', { src: c, tit: titFromContents(c) }) } : null,
    { label: 'Empty it', fn: () => { pushUndo(); c.contents = []; c.solid = null; c.gas = false; c.ind = false; c.fill = 'none'; c.level = null; c.titr = null; c.fx = null; touch(); }, disabled: !has && (!c.fill || c.fill === 'none') },
    { label: 'Reaction effects: ' + (FX.prefs.on ? 'on' : 'off'), fn: () => setFxPref('on', !FX.prefs.on) },
    FX.prefs.on ? { label: 'Reaction sounds: ' + (FX.prefs.sound ? 'on' : 'off'), fn: () => setFxPref('sound', !FX.prefs.sound) } : null,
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
  if (CP_TABS.includes(calcTab) && !addons.chemplus) calcTab = 'amounts';
  if (opts.cp) { const st = cpState(calcTab); st.calc = opts.cp; Object.assign(st.vals, opts.cpVals || {}); }
  calcSrc = opts.src || null;
  if (opts.eq !== undefined) { if (calcTab === 'k') CS.keq = opts.eq; else { CS.eq = opts.eq; CS.given = {}; } }
  if (opts.tit) Object.assign(CS.tit, opts.tit);
  calcPop.hidden = false;
  calcRender();
}
function closeCalc() { calcPop.hidden = true; }
function calcRender() {
  $$('#calcTabs [data-ctab], #calcTabs2 [data-ctab]').forEach(b => b.classList.toggle('on', b.dataset.ctab === calcTab));
  calcBody.innerHTML = '';
  if (CP_TABS.includes(calcTab)) renderCP(calcTab);
  else ({ amounts: renderAmounts, ph: renderPH, k: renderK, titration: renderTit, quick: renderQuick })[calcTab]();
  calcRun();
}
/** recalculate and show the working */
function calcRun() {
  let r;
  try { r = CP_TABS.includes(calcTab) ? runCP(calcTab) : ({ amounts: runAmounts, ph: runPH, k: runK, titration: runTit, quick: runQuick })[calcTab](); }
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
$$('#calcTabs [data-ctab], #calcTabs2 [data-ctab]').forEach(b => b.addEventListener('click', () => { calcTab = b.dataset.ctab; calcRender(); }));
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
// ---- Chem+ atom viewer (atoms.js)
const atomPop = $('#atomPop');
let atomView = null, atomSrc = null;
function openAtoms(eq, src) {
  hideMenus();
  if (!addons.chemplus) return;
  if (tvMode) autoCloseCube();
  atomSrc = src || null;
  atomPop.hidden = false;
  if (!atomView) atomView = window.BoardAtoms.mount($('#atomBody'), { onWrite: lines => writeLines(lines, atomSrc && page().objects.includes(atomSrc) ? atomSrc : null) });
  const text = eq || (atomView.plan ? null : window.BoardAtoms.EXAMPLES[0][0]);
  if (text) atomView.load(text);
  else atomView.render();
}
$('#atomClose').addEventListener('click', () => { atomPop.hidden = true; });
atomPop.addEventListener('pointerdown', e => e.stopPropagation());
atomPop.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
$('#atomHead').addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return;
  const r = atomPop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  const mv = ev => { atomPop.style.left = clamp(ev.clientX - dx, 0, innerWidth - 80) + 'px'; atomPop.style.top = clamp(ev.clientY - dy, 0, innerHeight - 40) + 'px'; atomPop.style.right = 'auto'; };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
$$('.atomOpen').forEach(b => b.addEventListener('click', () => openAtoms()));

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

// ---- Chem+ calculators (chemplus.js): gases, energy, rates, electrochemistry
const CP = window.BoardChemPlus, CP_TABS = ['gases', 'energy', 'rates', 'electro'];
CS.cp = {};
function cpState(tab) {
  if (!CS.cp[tab]) CS.cp[tab] = { calc: Object.keys(CP.TABS[tab].calcs)[0], vals: {}, units: {} };
  const st = CS.cp[tab], c = CP.TABS[tab].calcs[st.calc];
  for (const [id, , dim, def] of c.fields) if ((dim === 'eq' || dim === 'text' || dim === 'select') && st.vals[id] === undefined) st.vals[id] = def;
  return st;
}
function renderCP(tab) {
  const st = cpState(tab), T = CP.TABS[tab], c = T.calcs[st.calc];
  const pick = el('select', { cls: 'cpPick', title: 'What to work out', on: { change: () => { st.calc = pick.value; calcRender(); } } },
    ...Object.entries(T.calcs).map(([id, x]) => el('option', { value: id, textContent: x.name, selected: id === st.calc })));
  pick.addEventListener('keydown', e => e.stopPropagation());
  calcBody.append(pick);
  if (c.hint) calcBody.append(note(c.hint));
  else if (!c.fill) calcBody.append(note('Fill in all but one box: the empty one is worked out.'));
  for (const [id, label, dim, def, opts, names] of c.fields) {
    let box;
    if (dim === 'select') {
      box = el('select', { on: { change: () => { st.vals[id] = box.value; if (id === 'dim') { delete st.units.x; calcRender(); } else calcRun(); } } },
        ...opts.map(o => el('option', { value: o, textContent: names ? names[o] : o, selected: String(st.vals[id]) === String(o) })));
      box.addEventListener('keydown', e => e.stopPropagation());
      calcBody.append(crow(clab(label), box));
      continue;
    }
    if (dim === 'eq' || dim === 'text') { calcBody.append(crow(clab(label), cin(() => st.vals[id], v => { st.vals[id] = v; }, def, dim === 'eq' ? 'eq' : ''))); continue; }
    const ud = dim === 'dyn' ? (st.vals.dim || 'P') : dim;
    const kids = [clab(label), cin(() => st.vals[id], v => { st.vals[id] = v; }, '', 'num')];
    if (CP.UNITS[ud]) {
      const list = Object.keys(CP.UNITS[ud]), cur = st.units[id] || (dim === 'dyn' ? list[0] : def);
      st.units[id] = cur;
      const us = el('select', { cls: 'u', title: 'Unit', on: { change: () => { st.units[id] = us.value; calcRun(); } } }, ...list.map(u => el('option', { value: u, textContent: u, selected: u === cur })));
      us.addEventListener('keydown', e => e.stopPropagation());
      kids.push(us);
    } else if (dim) kids.push(unit(dim));
    calcBody.append(crow(...kids));
  }
  calcBody.append(el('div', { cls: 'seg' }, el('button', { cls: 'btn small', textContent: 'Clear', title: 'Empty the boxes', on: { click: () => { CS.cp[tab] = { calc: st.calc, vals: {}, units: {} }; calcRender(); } } })));
}
function runCP(tab) {
  const st = cpState(tab), c = CP.TABS[tab].calcs[st.calc];
  const typed = c.fields.some(([id, , dim]) => dim !== 'select' && dim !== 'eq' && dim !== 'text' && String(st.vals[id] || '').trim());
  const hasText = c.fields.some(([, , dim]) => dim === 'eq' || dim === 'text');
  if (!typed && !hasText && !c.fields.every(f => f[2] === 'select')) return null;
  const r = CP.run(tab, st.calc, st.vals, st.units);
  return { big: r.big, steps: r.steps, head: c.name.replace(/\s{2,}/g, ' · ') };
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
    if (isBurner(hit)) items.push(...burnerItems(hit), '-');
    if (hit && hit.type === 'text') items.push(...textItems(hit), { label: 'Make molecule', fn: () => textToMolecules(hit) }, '-');
    const sx = mouse.sx, sy = mouse.sy;
    items.push({ label: 'New molecule here…', fn: () => askFormula(sx, sy, 'Type a formula: NH3, H2O, CH3COOH…', v => placeFormula(v, wx, wy)) },
      { label: 'Paste', fn: () => paste(wx, wy), disabled: !clipboard }, { label: 'Chemistry calculator…', fn: () => openCalc() },
      ...(addons.chemplus ? [{ label: 'Watch atoms react…', fn: () => openAtoms() }] : []), { label: 'Zoom to fit', fn: fitView });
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
function hideMenus() { $('#menu').hidden = true; $('#bgPop').hidden = true; $('#addonPop').hidden = true; $('#sizePop').hidden = true; }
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
  else if (isBurner(one)) items.push(...burnerItems(one), '-');
  else if (one && one.type === 'mol') items.push({ label: 'Pick atoms (chem select)', fn: () => enterChem(one, wx, wy) }, { label: 'Write its formula', fn: () => { pushUndo(); formulaTextFor(one); touch(); } }, { label: 'Atom shells (Bohr)', fn: () => molShells(one) }, '-');
  else if (one && one.type === 'atom') items.push(...atomItems(one), '-');
  else if (one && one.type === 'text') items.push(...textItems(one), ...(addons.chem ? [{ label: 'Make molecule', fn: () => textToMolecules(one) }] : []), '-');
  const inkSel = selectedObjs().filter(o => o.type === 'stroke');
  if (addons.math && selectedObjs().some(o => o.type === 'stroke' || isMathText(o))) items.push({ label: '= Answer the math', fn: () => answerMath(selectedObjs()) });
  if (inkSel.length && inkOn()) items.push({ label: 'Handwriting → text', fn: () => inkToText(inkSel) }, { label: 'Train my handwriting…', fn: openTraining }, '-');
  if (has) items.push(
    { label: 'Duplicate', fn: () => duplicateSelection(false) },
    { label: 'Bring to front', fn: () => reorderSelection(true) },
    { label: 'Send to back', fn: () => reorderSelection(false) },
    { label: 'Copy', fn: copySelection },
    { label: 'Delete', fn: deleteSelection }, '-');
  items.push(
    { label: 'Paste', fn: () => paste(wx, wy), disabled: !clipboard },
    { label: 'Select all', fn: () => { setTool('select'); setSelection(page().objects.map(o => o.id)); } },
    ...(addons.chem ? [{ label: 'Chemistry calculator…', fn: () => openCalc() }, { label: 'Atom shells (Bohr)…', fn: () => askShells(wx, wy) }] : []),
    ...(addons.chemplus ? [{ label: 'Chem+ calculator…', fn: () => openCalc(CP_TABS.includes(calcTab) ? calcTab : 'gases') }, { label: 'Watch atoms react…', fn: () => openAtoms() }] : []),
    ...(addons.ink ? [{ label: 'Train my handwriting…', fn: openTraining }] : []),
    ...(addons.phys ? [{ label: phys.on ? 'Physics off' : 'Physics…', fn: () => physShow(!phys.on) }] : []),
    { label: 'Zoom to fit', fn: fitView },
    { label: 'Add-ons…', fn: openAddons });
  showMenu(cx, cy, items);
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#menu, #bgPop, #bgBtn, #addonPop, #addonBtn, #sizePop, #selSize')) hideMenus();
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
  $$('.tool[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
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
  const tst = texts.length ? (texts[0].math ? 2 : texts[0].chem ? 1 : 0) : mathText && addons.math ? 2 : formulaOn ? 1 : 0;
  $$('[data-formula]').forEach(b => b.classList.toggle('on', +b.dataset.formula === tst));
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
/** text style: 0 plain, 1 formula (H₂O), 2 math (stacked fractions) */
function setFormula(v) {
  const on = v === 1, m = v === 2;
  const texts = tool === 'select' ? selectedObjs().filter(o => o.type === 'text') : [];
  if (texts.length) { pushUndo(); texts.forEach(o => { o.chem = on; o.math = m; }); touch(); }
  else { formulaOn = on; mathText = m; savePrefs(); }
  if (editingObj) { editingObj.chem = on; editingObj.math = m; formulaOn = on; mathText = m; savePrefs(); placeTextEditor(); }
  updatePanels();
}
$$('[data-formula]').forEach(b => {
  b.addEventListener('pointerdown', e => e.preventDefault());   // don't steal focus from the text box
  b.addEventListener('click', () => setFormula(+b.dataset.formula));
});
function setFxPref(k, v) {
  FX.setPref(k, v);
  updateFxButtons();
  toast(k === 'on' ? 'Reaction effects ' + (v ? 'on' : 'off') : 'Reaction sounds ' + (v ? 'on' : 'off'));
}
function updateFxButtons() {
  $('#fxOn').classList.toggle('on', FX.prefs.on);
  $('#fxSound').classList.toggle('on', FX.prefs.on && FX.prefs.sound);
  $('#fxSound').disabled = !FX.prefs.on;
}
$('#fxOn').addEventListener('click', () => setFxPref('on', !FX.prefs.on));
$('#fxSound').addEventListener('click', () => setFxPref('sound', !FX.prefs.sound));
FX.setRedraw(requestRender);
updateFxButtons();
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
$$('.tool[data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

// ---------------------------------------------------------------- background
function updateBgUI() {
  const p = page();
  $('#hint').classList.toggle('dark', isDark(p.bg));
  $('#bgSwatch').style.background = p.bg; $('#bgNow').style.background = p.bg; $('#bgPick').value = p.bg;
  $$('#bgSwatches .swatch').forEach(s => s.classList.toggle('on', s.dataset.c === p.bg));
  $$('[data-pattern]').forEach(b => b.classList.toggle('on', b.dataset.pattern === p.pattern));
  gridUI();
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
function touch() { pruneJoints(); requestRender(); if (!$('#sizePop').hidden) sizeUI(); clearTimeout(thumbTimer); thumbTimer = setTimeout(updateCurrentThumb, 250); if (!titTimer) try { titInfo(); } catch { /* starting up */ } }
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
  physStop(); physDisarm(); FX.clear();
  finishInteractions();
  current = i; selection.clear();
  structureChanged();
}
function addPage(at = current + 1) {
  physStop(); physDisarm();
  finishInteractions();
  pushUndo();
  const p = newPage(page().bg, page().pattern);
  p.view = { px: W / 2, py: H / 2, z: 1 };
  pages.splice(at, 0, p); current = at; selection.clear();
  structureChanged();
}
function deletePage(i) {
  if (pages.length === 1) return;
  physStop(); physDisarm();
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
  if (physActive()) physStop();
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
    phys: p.phys && typeof p.phys === 'object' && !Array.isArray(p.phys) ? p.phys : undefined,
    view: p.view && isFinite(p.view.z) ? { px: +p.view.px || 0, py: +p.view.py || 0, z: clamp(+p.view.z, 0.05, 30) } : { px: 0, py: 0, z: 1 },
  };
}
function loadText(text, name, handle) {
  try {
    const d = JSON.parse(text);
    if (!d || !Array.isArray(d.pages) || !d.pages.length) throw new Error('this is not a .board file');
    physStop(); physDisarm(); phys.watch = null;
    finishInteractions();
    pages = d.pages.map(normalizePage);
    current = clamp(d.current | 0, 0, pages.length - 1);
    fileHandle = handle || null; fileName = name;
    undoStack = []; redoStack = []; selection.clear(); dirty = false;
    structureChanged(); updateTitle(); toast('Opened ' + name); hintAddons();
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
  physStop(); physDisarm(); phys.watch = null;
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

// ---------------------------------------------------------------- physics sandbox
// Build with the normal tools, press ▶ Play and things fall, roll, bounce and swing. ■ Stop puts everything back.
// Boxes, ellipses, stamps and closed pen shapes move; lines and open pen lines are fixed ground; an arrow that
// starts inside a shape gives it a starting speed. Connectors (rod, rope, spring, hinge, weld, motor) are 'joint' objects.
const Phys = window.BoardPhys, PXM = Phys.PX;
const GRAVITY = { earth: ['Earth', 9.8], moon: ['Moon', 1.62], mars: ['Mars', 3.71], jupiter: ['Jupiter', 24.8], zero: ['No gravity', 0] };
const AIR = { off: 0, low: 0.6, high: 3 };
const JOINT_NAMES = { rod: 'Rod', rope: 'Rope', spring: 'Spring', pin: 'Hinge', weld: 'Weld', motor: 'Motor' };
const ONE_POINT = new Set(['pin', 'weld', 'motor']);
const MAT_COLORS = { plastic: '#1971c2', wood: '#a0522d', metal: '#495057', rubber: '#e03131', ice: '#3bc9db', bouncy: '#d6336c', balloon: '#f06595' };
const PH_STEP = 1 / 120;
// Physics+: angles are maths angles — 0° points right, 90° straight up (the board's y points down)
const DEG = Math.PI / 180;
const norm360 = d => ((d % 360) + 360) % 360;
const dirVec = deg => [Math.cos(deg * DEG), -Math.sin(deg * DEG)];
const angOf = (x, y) => norm360(Math.atan2(-y, x) / DEG);
const num = v => v !== undefined && v !== null && v !== '' && isFinite(v);
const fmtA = d => String(+(+d).toFixed(1));   // an angle: 30°, 22.5°
/** gravity: strength (m/s²) and which way it pulls (°) */
function physGravity(S) { return { g: num(S.gval) ? +S.gval : GRAVITY[S.g][1], deg: num(S.gdeg) ? norm360(+S.gdeg) : 270 }; }
const VCOL = '#2f9e44', WCOL = '#e03131', NCOL = '#1971c2', FCOL = '#f08c00', TCOL = '#7048e8', PUSHCOL = '#c2255c';
const phys = {
  on: false,            // physics mode: bar showing, floor and fixed things marked
  state: 'stop',        // 'stop' | 'play' | 'pause'
  world: null, map: [], snap: null, settings: null,
  arm: null, first: null, // connector being placed, and its first end
  watch: null,          // id of the object whose numbers are shown
  show: { vel: true, force: false, trail: false, values: true },
  speed: 1, acc: 0, last: 0, raf: 0, recT: 0, trailT: 0,
  trails: new Map(), hidden: new Set(), newIds: new Set(),
};
const physSet = () => {
  const p = page();
  if (!p.phys || typeof p.phys !== 'object') p.phys = {};
  const s = p.phys;
  if (typeof s.floorOn !== 'boolean') s.floorOn = true;
  if (!GRAVITY[s.g]) s.g = 'earth';
  if (!(s.air in AIR)) s.air = 'off';
  s.walls = !!s.walls;
  return s;
};
const physActive = () => phys.state !== 'stop';
const objById = id => id ? page().objects.find(o => o.id === id) : null;
const isRound = o => o.type === 'ellipse' && (() => { const b = boxOf(o); return Math.abs(b.w - b.h) <= 0.06 * Math.max(b.w, b.h); })();
function strokeClosed(o) {
  const P = o.pts, n = P.length / 2;
  if (n < 6) return false;
  const b = boundsOf([o]), diag = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
  return diag >= 40 && Math.hypot(P[0] - P[2 * n - 2], P[1] - P[2 * n - 1]) <= Math.max(14, diag * 0.22);
}
/** how a thing takes part: 'move' | 'fixed' | 'off' */
function physMode(o) {
  if (o.type === 'joint') return 'off';
  if (o.ph && o.ph.mode) return o.ph.mode;
  if (BOXY.has(o.type)) return 'move';
  if (o.type === 'stroke') return strokeClosed(o) ? 'move' : 'fixed';
  if (o.type === 'line') return 'fixed';
  return 'off';   // text, arrows (they set speeds), molecules, graphs
}
const canPhys = o => BOXY.has(o.type) || o.type === 'stroke' || o.type === 'line' || o.type === 'arrow';
const matOf = o => (o.ph && Phys.MATERIALS[o.ph.mat]) ? o.ph.mat : 'plastic';

// ---- connector geometry: an end is stored in its object's own frame, so it follows moves, turns and resizes
function farIdx(o) { let k = 0, best = -1; for (let i = 1; i < o.pts.length / 2; i++) { const d = (o.pts[2 * i] - o.pts[0]) ** 2 + (o.pts[2 * i + 1] - o.pts[1]) ** 2; if (d > best) { best = d; k = i; } } return k; }
function frameOf(o, k) {
  if (BOXY.has(o.type)) {
    const b = boxOf(o), c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), w = Math.max(b.w, 1), h = Math.max(b.h, 1);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2, ux: c * w, uy: s * w, vx: -s * h, vy: c * h };
  }
  let x0, y0, x1, y1;
  if (o.type === 'stroke') { const i = Math.min(k || 0, o.pts.length / 2 - 1); x0 = o.pts[0]; y0 = o.pts[1]; x1 = o.pts[2 * i]; y1 = o.pts[2 * i + 1]; }
  else { x0 = o.x1; y0 = o.y1; x1 = o.x2; y1 = o.y2; }
  let ux = x1 - x0, uy = y1 - y0;
  if (Math.hypot(ux, uy) < 1e-6) { ux = 1; uy = 0; }
  return { x: x0, y: y0, ux, uy, vx: -uy, vy: ux };
}
const fromFrame = (f, p) => [f.x + p[0] * f.ux + p[1] * f.vx, f.y + p[0] * f.uy + p[1] * f.vy];
function toFrame(f, x, y) { const dx = x - f.x, dy = y - f.y, det = f.ux * f.vy - f.uy * f.vx || 1e-9; return [(dx * f.vy - dy * f.vx) / det, (f.ux * dy - f.uy * dx) / det]; }
function jointEnd(j, w) {
  const id = j[w], p = w === 'a' ? j.pa : j.pb;
  if (!id) return p;
  const o = objById(id);
  return o ? fromFrame(frameOf(o, w === 'a' ? j.ka : j.kb), p) : null;
}
function jointEnds(j) { const A = jointEnd(j, 'a'), B = jointEnd(j, 'b'); return A && B ? [A, B] : null; }
/** a connector object between objects oa and ob (null = fixed to the board) at world points wa, wb */
function makeJoint(kind, oa, ob, wa, wb, extra) {
  const j = { id: uid(), type: 'joint', kind, a: oa ? oa.id : null, b: ob ? ob.id : null, color: '#343a40', size: 3 };
  const end = (o, p, w) => {
    if (!o) return [p[0], p[1]];
    const k = o.type === 'stroke' ? farIdx(o) : 0;
    if (w === 'a') j.ka = k; else j.kb = k;
    return toFrame(frameOf(o, k), p[0], p[1]);
  };
  j.pa = end(oa, wa, 'a'); j.pb = end(ob, wb || wa, 'b');
  j.len = Math.hypot((wb || wa)[0] - wa[0], (wb || wa)[1] - wa[1]);
  if (kind === 'spring') { j.hz = 1.5; j.zeta = 0.05; }
  if (kind === 'motor') j.speed = 4;
  return Object.assign(j, extra || {});
}
function jointBox(j) {
  const e = jointEnds(j);
  if (!e) return { x: 0, y: 0, w: 0, h: 0 };
  const r = ONE_POINT.has(j.kind) ? 12 : 4;
  const x0 = Math.min(e[0][0], e[1][0]) - r, y0 = Math.min(e[0][1], e[1][1]) - r;
  return { x: x0, y: y0, w: Math.abs(e[0][0] - e[1][0]) + 2 * r, h: Math.abs(e[0][1] - e[1][1]) + 2 * r };
}
function hitJoint(j, x, y, tol) {
  const e = jointEnds(j);
  if (!e) return false;
  if (ONE_POINT.has(j.kind)) return Math.hypot(x - e[0][0], y - e[0][1]) <= tol + 12;
  return distSeg(x, y, e[0][0], e[0][1], e[1][0], e[1][1]) <= tol + 6;
}
function moveJointEnds(j, f) {   // only ends fixed to the board move with the connector itself
  if (!j.a) j.pa = f(j.pa[0], j.pa[1]);
  if (!j.b) j.pb = f(j.pb[0], j.pb[1]);
}
function pruneJoints() {
  const ids = new Set(page().objects.map(o => o.id)), before = page().objects.length;
  page().objects = page().objects.filter(o => o.type !== 'joint' || ((!o.a || ids.has(o.a)) && (!o.b || ids.has(o.b))));
  if (page().objects.length !== before) { selection = new Set([...selection].filter(id => ids.has(id))); }
}

// ---- drawing (board style: marker lines, hatched supports)
function hatchMount(c, x, y, s, up) {   // a little fixed support: a bar with hatching on the far side
  const w = 16 + s * 2, d = up ? -1 : 1;
  c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x + w / 2, y); c.stroke();
  c.save(); c.lineWidth = Math.max(1, s * 0.5); c.beginPath();
  for (let i = 0; i <= 4; i++) { const hx = x - w / 2 + i * w / 4; c.moveTo(hx, y); c.lineTo(hx - 5, y + d * 7); }
  c.stroke(); c.restore();
}
function drawJoint(c, j) {
  const e = jointEnds(j);
  if (!e) return;
  const [[ax, ay], [bx, by]] = e, s = j.size || 3, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
  c.lineWidth = s;
  const dot = (x, y) => { c.beginPath(); c.arc(x, y, s * 1.3, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.stroke(); };
  if (!ONE_POINT.has(j.kind)) {   // supports where an end is fixed to the board
    if (!j.a) hatchMount(c, ax, ay, s, ay <= by);
    if (!j.b) hatchMount(c, bx, by, s, by < ay);
  }
  switch (j.kind) {
    case 'rod':
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); dot(ax, ay); dot(bx, by); break;
    case 'rope': {
      const slack = Math.max(0, (j.len || L) - L), sag = Math.min(Math.sqrt(3 * L * slack / 8), j.len || L) * 2;
      c.save(); c.lineWidth = Math.max(1, s * 0.7);
      c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by); c.stroke(); c.restore();
      c.beginPath(); c.arc(ax, ay, s, 0, Math.PI * 2); c.arc(bx, by, s, 0, Math.PI * 2); c.fillStyle = j.color; c.fill();
      break;
    }
    case 'spring': {
      const n = 12, amp = Math.max(5, s * 2.2), ux = dx / L, uy = dy / L, px = -uy, py = ux, lead = Math.min(10, L * 0.15);
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax + ux * lead, ay + uy * lead);
      for (let i = 1; i <= n; i++) {
        const t = lead + (L - 2 * lead) * (i - 0.5) / n, side = i % 2 ? 1 : -1;
        c.lineTo(ax + ux * t + px * amp * side, ay + uy * t + py * amp * side);
      }
      c.lineTo(bx - ux * lead, by - uy * lead); c.lineTo(bx, by); c.stroke();
      dot(ax, ay); dot(bx, by);
      break;
    }
    case 'pin': {
      if (!j.a) hatchMount(c, ax, ay + 10 + s, s, false);
      if (!j.a) { c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - 7, ay + 10 + s); c.moveTo(ax, ay); c.lineTo(ax + 7, ay + 10 + s); c.stroke(); }
      c.beginPath(); c.arc(ax, ay, 4 + s, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.stroke();
      c.beginPath(); c.arc(ax, ay, s * 0.6, 0, Math.PI * 2); c.fillStyle = j.color; c.fill();
      break;
    }
    case 'weld': {
      const r = 5 + s;
      c.beginPath(); c.moveTo(ax - r, ay - r); c.lineTo(ax + r, ay + r); c.moveTo(ax + r, ay - r); c.lineTo(ax - r, ay + r); c.stroke();
      if (!j.a) hatchMount(c, ax, ay + r + 4, s, false);
      break;
    }
    case 'motor': {
      const r = 9 + s, dir = (j.speed || 0) >= 0 ? 1 : -1;
      c.beginPath(); c.arc(ax, ay, r * 0.45, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.stroke();
      c.beginPath(); c.arc(ax, ay, r, -Math.PI * 0.9, Math.PI * 0.4); c.stroke();
      const t = dir > 0 ? Math.PI * 0.4 : -Math.PI * 0.9, hx = ax + r * Math.cos(t), hy = ay + r * Math.sin(t), ta = t + dir * Math.PI / 2;
      c.beginPath(); c.moveTo(hx - 6 * Math.cos(ta - 0.5), hy - 6 * Math.sin(ta - 0.5)); c.lineTo(hx, hy); c.lineTo(hx - 6 * Math.cos(ta + 0.5), hy - 6 * Math.sin(ta + 0.5)); c.stroke();
      if (!j.a) hatchMount(c, ax, ay + r + 4, s, false);
      break;
    }
  }
}

// ---- turning board objects into bodies
function physOpts(o, fixed) {
  const mat = matOf(o), M = Phys.MATERIALS[mat], ph = o.ph || {};
  const opt = { mat, static: fixed, user: o };
  if (o.ph && o.ph.mat) { opt.f = M.f; opt.e = M.e; }   // a chosen material counts on fixed things too
  if (ph.e !== undefined) opt.e = ph.e;
  if (ph.f !== undefined) opt.f = ph.f;
  return opt;
}
/** add the bodies for one object; returns the entry {o, b, ...} or null (a mass typed in Physics+ wins) */
function addBody(w, o) {
  const e = addBody0(w, o);
  if (e && e.b && e.dyn && o.ph && num(o.ph.kg) && o.ph.kg > 0) e.b.setMass(+o.ph.kg);
  return e;
}
function addBody0(w, o) {
  const mode = physMode(o);
  if (mode === 'off' || !canPhys(o)) return null;
  const fixed = mode === 'fixed', opt = physOpts(o, fixed), e = { o, dyn: !fixed };
  if (BOXY.has(o.type)) {
    const bx = boxOf(o), cx = bx.x + bx.w / 2, cy = bx.y + bx.h / 2, hw = bx.w / 2, hh = bx.h / 2;
    const r = o.type === 'stamp' ? 0 : o.size / 2;
    if (isRound(o)) e.b = w.circle(cx, cy, (hw + hh) / 2 + r, { ...opt, a: o.rot || 0 });
    else if (o.type === 'ellipse') {
      const pts = [], a = o.rot || 0;
      for (let i = 0; i < 24; i++) { const t = i / 24 * Math.PI * 2; pts.push(rotPt(cx + hw * Math.cos(t), cy + hh * Math.sin(t), cx, cy, a)); }
      e.b = w.poly(pts, { ...opt, r });
    } else e.b = w.box(cx, cy, Math.max(bx.w, 1), Math.max(bx.h, 1), o.rot || 0, { ...opt, r });
    Object.assign(e, { hw, hh, rot0: o.rot || 0, a0: e.b.a });
    return e;
  }
  const P = o.type === 'stroke' ? o.pts : [o.x1, o.y1, o.x2, o.y2], pts = [];
  for (let i = 0; i < P.length; i += 2) pts.push([P[i], P[i + 1]]);
  const r = Math.max(o.size / 2, 1.5);
  const closed = o.type === 'stroke' && strokeClosed(o);
  if (fixed && !closed) {   // ground: a chain of thick line pieces
    const s = Phys.simplify(pts, 2);
    if (s.length === 1) s.push([s[0][0] + 0.1, s[0][1]]);
    for (let i = 0; i + 1 < s.length; i++) { const seg = w.segment(s[i][0], s[i][1], s[i + 1][0], s[i + 1][1], r, opt); if (!e.b) e.b = seg; }
    return e;
  }
  let hl = Phys.hull(Phys.simplify(pts, 1.5));
  if (hl.length >= 3 && Math.abs(Phys.polyMass(hl).A) < 40) hl = [];
  if (hl.length >= 3) e.b = w.poly(hl, { ...opt, r });
  else {   // a straight stick
    let a = pts[0], b = pts[pts.length - 1];
    if (o.type === 'stroke') { let best = -1; for (const p of pts) for (const q of pts) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d > best) { best = d; a = p; b = q; } } }
    const L = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), 1);
    e.b = w.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L, 0.5, Math.atan2(b[1] - a[1], b[0] - a[0]), { ...opt, r, d: (Phys.MATERIALS[opt.mat].d) * (2 * r + 0.5) / 0.5 });
  }
  if (e.dyn) e.local = pts.map(p => e.b.toLocal(p[0], p[1]));
  return e;
}
function massOf(o) {
  const w = new Phys.World(), e = addBody(w, { ...o, ph: { ...(o.ph || {}), mode: 'move' } });
  return e && e.b ? e.b.m : 0;
}
function physFloorY() { const S = physSet(); if (S.floor === undefined || S.floor === null) S.floor = toWorld(0, H - 100)[1]; return S.floor; }
function buildWorld() {
  const S = physSet(), w = new Phys.World(), map = [], byId = new Map();
  const G = physGravity(S);
  w.g = G.g * PXM; w.drag = AIR[S.air];
  if (G.deg !== 270) { const [ux, uy] = dirVec(G.deg); w.gx = ux * G.g * PXM; w.gy = uy * G.g * PXM; }
  const objs = page().objects;
  for (const o of objs) { const e = addBody(w, o); if (e && e.b) { map.push(e); byId.set(o.id, e); } }
  if (S.floorOn) { const y = physFloorY(); w.segment(-1e5, y + 5, 1e5, y + 5, 5, { user: null }); }
  if (S.walls) {
    const [xl] = toWorld(8, 0), [xr] = toWorld(W - 8, 0), y = S.floorOn ? physFloorY() : toWorld(0, H)[1];
    w.segment(xl - 5, y - 1e4, xl - 5, y, 5); w.segment(xr + 5, y - 1e4, xr + 5, y, 5);
    phys.wallX = [xl, xr];
  }
  // an arrow that starts inside a moving thing sets its starting speed: 10 px of arrow = 1 m/s
  for (const o of objs) {
    if (o.type !== 'arrow' || physMode(o) !== 'off') continue;
    const b = w.bodyAt(o.x1, o.y1);
    if (!b) continue;
    b.vx += (o.x2 - o.x1) * PXM / 10; b.vy += (o.y2 - o.y1) * PXM / 10;
    phys.hidden.add(o.id);
  }
  // Physics+: a starting speed and a steady push typed in numbers
  for (const e of map) {
    const ph = e.o.ph;
    if (!e.dyn || !ph) continue;
    if (ph.v0 && num(ph.v0.v)) { const [ux, uy] = dirVec(+ph.v0.deg || 0); e.b.vx += ux * ph.v0.v * PXM; e.b.vy += uy * ph.v0.v * PXM; }
    if (ph.w0 && num(ph.w0)) e.b.w -= ph.w0 * DEG;   // °/s, anticlockwise
    if (ph.push && num(ph.push.n) && ph.push.n) { const [ux, uy] = dirVec(+ph.push.deg || 0); e.b.push = { fx: ux * ph.push.n * PXM, fy: uy * ph.push.n * PXM, turn: !!ph.push.turn, a0: e.b.a }; }
  }
  for (const j of objs) {
    if (j.type !== 'joint') continue;
    const ends = jointEnds(j);
    if (!ends) continue;
    const A = j.a ? (byId.get(j.a) || {}).b || null : null, B = j.b ? (byId.get(j.b) || {}).b || null : null;
    if ((A || w.ground) === (B || w.ground)) continue;
    const d = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]), o = { user: j };
    if (j.kind === 'rope') o.L = Math.max(j.len || d, d);
    if (j.kind === 'spring') { o.L = j.len !== undefined ? j.len : d; o.hz = j.hz || 1.5; o.zeta = j.zeta !== undefined ? j.zeta : 0.05; }
    if (j.kind === 'motor') { o.speed = j.speed !== undefined ? j.speed : 4; o.maxT = num(j.torque) && j.torque > 0 ? j.torque * PXM * PXM : 5e8; }
    const jt = w.joint(j.kind, A, B, ends[0], ONE_POINT.has(j.kind) ? ends[0] : ends[1], o);
    jt.obj = j;
    if (j.kind === 'motor' && num(j.delay) && j.delay > 0) { jt.maxT0 = jt.maxT; jt.delay = +j.delay; jt.maxT = 0; }   // turns freely until then
  }
  for (const e of map) { e.y0 = e.b.y; e.x0 = e.b.x; e.ab0 = e.b.a; }
  phys.world = w; phys.map = map; phys.byId = byId;
}
function physSync() {
  for (const e of phys.map) {
    if (!e.dyn) continue;
    const b = e.b, o = e.o;
    if (e.local) {
      const P = o.type === 'stroke' ? o.pts : null;
      e.local.forEach((p, i) => {
        const [x, y] = b.toWorld(p[0], p[1]);
        if (P) { P[2 * i] = x; P[2 * i + 1] = y; } else if (i === 0) { o.x1 = x; o.y1 = y; } else { o.x2 = x; o.y2 = y; }
      });
    } else { setBox(o, b.x, b.y, e.hw, e.hh); o.rot = e.rot0 + b.a - e.a0; }
  }
}

// ---- numbers
const gNow = () => phys.world ? phys.world.g / PXM : physGravity(physSet()).g;
/** which way gravity pulls, as a unit vector on the board */
const gDir = () => { const w = phys.world; if (w && w.gy !== null) { const L = Math.hypot(w.gx, w.gy) || 1; return [w.gx / L, w.gy / L]; } return w ? [0, 1] : dirVec(physGravity(physSet()).deg); };
function heightOf(e) { const S = physSet(); return ((S.floorOn ? physFloorY() : e.y0) - e.b.y) / PXM; }
function energyOf(e) {
  const b = e.b, v2 = (b.vx * b.vx + b.vy * b.vy) / (PXM * PXM);
  const ke = 0.5 * b.m * v2 + 0.5 * b.I * b.w * b.w / (PXM * PXM);
  const w = phys.world;
  const pe = w && w.gy !== null ? -b.m * b.gs * (w.gx * (b.x - e.x0) + w.gy * (b.y - e.y0)) / (PXM * PXM)   // gravity turned: from where it started
    : b.m * gNow() * b.gs * heightOf(e);
  return { ke, pe, v: Math.sqrt(v2), p: b.m * Math.sqrt(v2) };
}
function totalEnergy() {
  let E = 0;
  for (const e of phys.map) if (e.dyn && !e.b.off) { const q = energyOf(e); E += q.ke + q.pe; }
  for (const j of phys.world.joints) E += j.pe || 0;
  return E;
}
const fmtN = v => { const a = Math.abs(v); return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2); };
const watchEntry = () => phys.watch && phys.byId ? phys.byId.get(phys.watch) : null;

// ---- the loop
function physStep(h) {
  const w = phys.world;
  for (const j of w.joints) if (j.delay) j.maxT = w.time >= j.delay ? j.maxT0 : 0;
  w.step(h);
  phys.trailT += h; phys.recT += h;
  if (phys.show.trail && phys.trailT >= 0.04) {
    phys.trailT = 0;
    for (const e of phys.map) {
      if (!e.dyn || e.b.off) continue;
      let t = phys.trails.get(e.o.id);
      if (!t) phys.trails.set(e.o.id, t = []);
      const last = t[t.length - 1];
      if (!last || Math.hypot(last[0] - e.b.x, last[1] - e.b.y) > 1.5) t.push([e.b.x, e.b.y]);
      if (t.length > 1500) t.shift();
    }
  }
  if (phys.recT >= 0.05) { phys.recT = 0; recordGraphs(); }
}
function physFrame(t) {
  phys.raf = 0;
  if (phys.state !== 'play') return;
  const dt = Math.min(0.05, Math.max(0, (t - phys.last) / 1000)); phys.last = t;
  phys.acc += dt * phys.speed;
  let n = 0;
  while (phys.acc >= PH_STEP && n < 16) { physStep(PH_STEP); phys.acc -= PH_STEP; n++; }
  if (n === 16) phys.acc = 0;
  physSync(); physInfo(); requestRender();
  phys.raf = requestAnimationFrame(physFrame);
}
function physStart() {   // stopped -> a fresh world (paused)
  finishInteractions(); hideMenus(); physDisarm();
  phys.snap = snapshot();
  phys.settings = clone(physSet());
  if (selection.size === 1) { const o = selectedObjs()[0]; if (physMode(o) === 'move') phys.watch = o.id; }
  setSelection([]);
  phys.trails.clear(); phys.hidden.clear(); phys.newIds.clear(); phys.recT = phys.trailT = 0;
  for (const g of page().objects) if (g.type === 'graph' && g.series) { for (const s of g.series) s.pts = []; g.t0 = 0; }
  buildWorld();
  if (!phys.map.some(e => e.dyn)) toast('Nothing can move yet: draw a box, a ball or a closed shape (or pick a ready-made set-up)', 3500);
  phys.state = 'pause';
  recordGraphs();
}
function physPlay() {
  if (phys.state === 'play') return;
  if (phys.state === 'stop') physStart();
  phys.state = 'play'; phys.last = performance.now(); phys.acc = 0;
  if (!phys.raf) phys.raf = requestAnimationFrame(physFrame);
  physUI();
}
function physPause() { if (phys.state !== 'play') return; phys.state = 'pause'; physUI(); }
function physStepBtn() {
  if (phys.state === 'stop') physStart();
  phys.state = 'pause';
  for (let i = 0; i < 4; i++) physStep(PH_STEP);
  physSync(); physUI(); requestRender();
}
/** end the run: put everything back (keep = leave things where they are, as one undo step) */
function physStop(keep) {
  if (phys.state === 'stop') return;
  if (phys.raf) cancelAnimationFrame(phys.raf);
  phys.raf = 0;
  if (phys.world) phys.world.grab = null;
  if (drag && drag.mode === 'pgrab') drag = null;
  const settings = clone(physSet());
  const made = page().objects.filter(o => phys.newIds.has(o.id)).map(clone);
  const recorded = page().objects.filter(o => o.type === 'graph' && o.series && !phys.newIds.has(o.id)).map(o => [o.id, clone(o.series)]);
  if (keep) {
    undoStack.push(phys.snap); if (undoStack.length > 300) undoStack.shift();
    redoStack.length = 0; lastCoalesce.key = ''; markDirty();
  } else {
    restore(phys.snap);
    for (const [id, s] of recorded) { const g = objById(id); if (g) g.series = s; }
    if (made.length) { pushUndo(); page().objects.push(...made); }
  }
  page().phys = settings;
  phys.state = 'stop'; phys.world = null; phys.map = []; phys.byId = null; phys.snap = null;
  phys.hidden.clear(); phys.newIds.clear(); phys.trails.clear(); phys.wallX = null;
  physUI(); touch();
}
function physToggle() { phys.state === 'play' ? physPause() : physPlay(); }

/** the part of the screen not covered by the side panel and the physics panel */
function physRoom() {
  const sr = stage.getBoundingClientRect();
  let x0 = 0, x1 = W;
  const sp = $('#sidepanel');
  if (!tvMode && sp) { const r = sp.getBoundingClientRect(); if (r.width && r.right > sr.left) x0 = r.right - sr.left + 10; }
  if (!physPop.hidden) { const r = physPop.getBoundingClientRect(); if (r.width) x1 = Math.max(x0 + 300, r.left - sr.left - 10); }
  return { x0, x1 };
}
// ---- graphs: { type:'graph', series:[{name, color, pts:[[t, y]]}], watch, what }
function addPhysGraph(what) {
  let id = phys.watch;
  if (!id && selection.size === 1) id = selectedObjs()[0].id;
  const o = objById(id);
  if (!o || physMode(o) !== 'move') { toast(physActive() ? 'Tap a moving thing first, then Graph' : 'Pick a thing that moves first (select it), then Graph', 3000); return; }
  phys.watch = id;
  const z = page().view.z, R = physRoom(), [x, y] = toWorld(Math.max(R.x0, R.x1 - 390), 92), w = 380 / z, h = 230 / z;
  const name = o.type === 'ellipse' ? 'ball' : o.type === 'stroke' ? 'shape' : 'box';
  const g = { id: uid(), type: 'graph', x1: x, y1: y, x2: x + w, y2: y + h, color: '#343a40', size: 1, watch: id, what,
    title: ({ energy: 'Energy of the ', angle: 'Turning of the ', xy: 'Position of the ', vel: 'Velocity of the ' }[what] || 'Height and speed of the ') + name, xlab: 't (s)', t0: phys.world ? phys.world.time : 0,
    series: what === 'energy'
      ? [{ name: 'KE (J)', color: '#e03131', pts: [] }, { name: 'PE (J)', color: '#1971c2', pts: [] }, { name: 'total (J)', color: '#343a40', pts: [] }]
      : what === 'angle' ? [{ name: 'angle turned (°)', color: '#7048e8', pts: [] }, { name: 'ω (°/s)', color: '#f08c00', pts: [] }]
      : what === 'xy' ? [{ name: 'x (m)', color: '#c2255c', pts: [] }, { name: 'height (m)', color: '#1971c2', pts: [] }]
      : what === 'vel' ? [{ name: 'vx (m/s)', color: '#c2255c', pts: [] }, { name: 'vy (m/s, up)', color: '#2f9e44', pts: [] }]
      : [{ name: 'height (m)', color: '#1971c2', pts: [] }, { name: 'speed (m/s)', color: '#2f9e44', pts: [] }] };
  if (physActive()) phys.newIds.add(g.id); else pushUndo();
  page().objects.push(g);
  if (phys.world) recordGraphs();
  touch();
  toast(physActive() ? 'Recording…' : 'Graph ready: press ▶ Play to record', 2500);
}
function recordGraphs() {
  if (!phys.world) return;
  const t = phys.world.time;
  for (const g of page().objects) {
    if (g.type !== 'graph' || !g.series) continue;
    const e = phys.byId.get(g.watch);
    if (!e || !e.dyn || e.b.off) continue;
    const q = energyOf(e), tt = t - (g.t0 || 0);
    const b = e.b;
    const vals = g.what === 'energy' ? [q.ke, q.pe, q.ke + q.pe] : g.what === 'angle' ? [-(b.a - e.ab0) / DEG, -b.w / DEG]
      : g.what === 'xy' ? [b.x / PXM, heightOf(e)] : g.what === 'vel' ? [b.vx / PXM, -b.vy / PXM] : [heightOf(e), q.v];
    g.series.forEach((s, i) => { s.pts.push([tt, vals[i]]); if (s.pts.length > 2400) s.pts.shift(); });
  }
}
function niceStep(span, n) { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }
function drawSeriesGraph(c, o) {
  const b = boxOf(o);
  if (b.w < 4 || b.h < 4) return;
  const fs = Math.max(4, Math.min(b.w, b.h) * 0.055);
  const L = b.x + fs * 3.6, R = b.x + b.w - fs * 0.8, T = b.y + fs * 3.4, B = b.y + b.h - fs * 2.8;
  let xmax = 2, ymin = 0, ymax = 1;
  for (const s of o.series) for (const [t, v] of s.pts) { xmax = Math.max(xmax, t); ymin = Math.min(ymin, v); ymax = Math.max(ymax, v); }
  xmax = Math.ceil(xmax / niceStep(xmax, 5)) * niceStep(xmax, 5);
  const ys = niceStep(ymax - ymin, 4); ymax = Math.ceil(ymax * 1.05 / ys) * ys; ymin = Math.floor(ymin / ys) * ys;
  const X = t => L + (R - L) * t / xmax, Y = v => B - (B - T) * (v - ymin) / (ymax - ymin || 1);
  c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(b.x, b.y, b.w, b.h);
  c.font = `${fs}px ${FONT}`; c.fillStyle = o.color; c.strokeStyle = o.color;
  c.save(); c.globalAlpha = 0.18; c.lineWidth = Math.max(0.5, fs * 0.08);
  const xs = niceStep(xmax, 5);
  for (let v = ymin; v <= ymax + 1e-9; v += ys) { c.beginPath(); c.moveTo(L, Y(v)); c.lineTo(R, Y(v)); c.stroke(); }
  for (let t = 0; t <= xmax + 1e-9; t += xs) { c.beginPath(); c.moveTo(X(t), T); c.lineTo(X(t), B); c.stroke(); }
  c.restore();
  c.lineWidth = Math.max(0.8, fs * 0.12);
  c.beginPath(); c.moveTo(L, T); c.lineTo(L, B); c.lineTo(R, B); c.stroke();
  if (ymin < 0) { c.beginPath(); c.moveTo(L, Y(0)); c.lineTo(R, Y(0)); c.stroke(); }
  const lab = v => Math.abs(v) < 1e-9 ? '0' : +v.toPrecision(3) + '';
  c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let v = ymin; v <= ymax + 1e-9; v += ys) c.fillText(lab(v), L - fs * 0.4, Y(v));
  c.textAlign = 'center'; c.textBaseline = 'top';
  for (let t = 0; t <= xmax + 1e-9; t += xs) c.fillText(lab(t), X(t), B + fs * 0.3);
  c.fillText(o.xlab || '', (L + R) / 2, B + fs * 1.5);
  c.fillText(o.title || '', (L + R) / 2, b.y + fs * 0.4);
  // key
  let kx = L;
  c.textAlign = 'left';
  for (const s of o.series) {
    c.fillStyle = s.color; c.fillRect(kx, b.y + fs * 2, fs * 1.2, fs * 0.35);
    c.fillStyle = o.color; c.textBaseline = 'middle'; c.fillText(s.name, kx + fs * 1.5, b.y + fs * 2.2);
    kx += fs * 1.9 + c.measureText(s.name).width + fs;
  }
  c.save(); c.beginPath(); c.rect(L, T - 2, R - L, B - T + 4); c.clip();
  for (const s of o.series) {
    if (s.pts.length < 2) continue;
    c.strokeStyle = s.color; c.lineWidth = Math.max(1, fs * 0.16);
    c.beginPath(); s.pts.forEach(([t, v], i) => (i ? c.lineTo(X(t), Y(v)) : c.moveTo(X(t), Y(v)))); c.stroke();
  }
  c.restore();
  c.strokeStyle = o.color; c.lineWidth = Math.max(0.5, fs * 0.06); c.strokeRect(b.x, b.y, b.w, b.h);
}

// ---- what physics adds to the picture: in board space (under the overlays) ...
function drawPhysWorld(c) {
  if (!phys.on && !physActive()) return;
  const S = physSet(), z = page().view.z, dark = isDark(page().bg), ink = dark ? '#dee2e6' : '#495057';
  // fixed things get hatching, like supports in a textbook drawing
  for (const o of page().objects) {
    if (physMode(o) !== 'fixed' || !(BOXY.has(o.type) || (o.type === 'stroke' && strokeClosed(o)))) continue;
    c.save();
    if (BOXY.has(o.type)) {
      const b = boxOf(o); c.translate(b.x + b.w / 2, b.y + b.h / 2); if (o.rot) c.rotate(o.rot);
      c.beginPath(); if (o.type === 'ellipse') c.ellipse(0, 0, b.w / 2, b.h / 2, 0, 0, Math.PI * 2); else c.rect(-b.w / 2, -b.h / 2, b.w, b.h);
      c.clip();
      c.strokeStyle = o.color; c.globalAlpha = 0.4; c.lineWidth = 1.2 / z;
      const R = Math.hypot(b.w, b.h) / 2, st = 9 / Math.min(z, 1.5);
      c.beginPath(); for (let k = -R * 2; k <= R * 2; k += st) { c.moveTo(k - R, R); c.lineTo(k + R, -R); } c.stroke();
    } else {
      const P = o.pts; c.beginPath(); c.moveTo(P[0], P[1]); for (let i = 2; i < P.length; i += 2) c.lineTo(P[i], P[i + 1]); c.closePath(); c.clip();
      const bb = boundsOf([o]); c.strokeStyle = o.color; c.globalAlpha = 0.4; c.lineWidth = 1.2 / z;
      const st = 9 / Math.min(z, 1.5), R = bb.x1 - bb.x0 + bb.y1 - bb.y0;
      c.beginPath(); for (let k = 0; k <= R * 2; k += st) { c.moveTo(bb.x0 + k - R, bb.y1); c.lineTo(bb.x0 + k, bb.y1 - R); } c.stroke();
    }
    c.restore();
  }
  // floor and walls
  const [vx0, vy0] = toWorld(0, 0), [vx1, vy1] = toWorld(W, H);
  c.save(); c.strokeStyle = ink; c.lineCap = 'round';
  if (S.floorOn) {
    const y = physFloorY();
    if (y > vy0 - 50 && y < vy1 + 50) {
      c.lineWidth = 3 / Math.max(z, 0.5); c.beginPath(); c.moveTo(vx0, y); c.lineTo(vx1, y); c.stroke();
      c.lineWidth = 1.3 / Math.max(z, 0.5); c.beginPath();
      const st = 14 / z, d = 9 / z;
      for (let x = Math.floor(vx0 / st) * st; x < vx1 + st; x += st) { c.moveTo(x, y); c.lineTo(x - d, y + d); }
      c.stroke();
    }
  }
  if (phys.wallX) {
    const y = S.floorOn ? physFloorY() : vy1;
    c.lineWidth = 3 / Math.max(z, 0.5);
    for (const x of phys.wallX) { c.beginPath(); c.moveTo(x, Math.max(vy0, y - 1e4)); c.lineTo(x, y); c.stroke(); }
  }
  c.restore();
  if (!physActive()) return;
  // balls get a spoke, so you can see them roll
  for (const e of phys.map) {
    if (!e.dyn || e.b.shape.t !== 'c') continue;
    const o = e.o, b = boxOf(o), r = b.w / 2;
    c.save(); c.strokeStyle = o.color; c.globalAlpha = 0.55; c.lineWidth = Math.max(1, o.size * 0.6); c.lineCap = 'round';
    c.beginPath(); c.moveTo(b.x + r, b.y + r); c.lineTo(b.x + r + Math.cos(o.rot || 0) * r * 0.85, b.y + r + Math.sin(o.rot || 0) * r * 0.85); c.stroke(); c.restore();
  }
  // trails: dotted marker line
  if (phys.show.trail) {
    for (const [id, t] of phys.trails) {
      const o = objById(id); if (!o || t.length < 2) continue;
      c.save(); c.fillStyle = o.color; c.globalAlpha = 0.55;
      const r = 2 / Math.max(z, 0.4);
      for (let i = 0; i < t.length; i += 2) { c.beginPath(); c.arc(t[i][0], t[i][1], r, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
  }
}
// ... and in screen space, on top
function arrowScreen(c, x, y, dx, dy, col, label, lw = 3) {
  const L = Math.hypot(dx, dy);
  if (L < 3) return;
  const a = Math.atan2(dy, dx), hl = Math.min(12, L * 0.5);
  c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx, y + dy);
  c.moveTo(x + dx - hl * Math.cos(a - 0.45), y + dy - hl * Math.sin(a - 0.45)); c.lineTo(x + dx, y + dy);
  c.lineTo(x + dx - hl * Math.cos(a + 0.45), y + dy - hl * Math.sin(a + 0.45)); c.stroke();
  if (label) haloText(c, label, x + dx + Math.cos(a) * 8, y + dy + Math.sin(a) * 8, col, Math.cos(a));
  c.restore();
}
function haloText(c, t, x, y, col, side = 1) {
  c.save(); c.font = `600 13px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = side < -0.3 ? 'right' : side > 0.3 ? 'left' : 'center';
  c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineJoin = 'round'; c.strokeText(t, x, y);
  c.fillStyle = col; c.fillText(t, x, y); c.restore();
}
function drawPhysOverlay(c) {
  const z = page().view.z;
  // placing a connector: show the first end and a line to the pointer
  if (phys.arm && !physActive()) {   // where it would go: a ring when it snaps to the middle
    const o = physHits(mouse.wx, mouse.wy)[0], p = o && snapPoint(o, mouse.wx, mouse.wy, ONE_POINT.has(phys.arm));
    if (p && (p[0] !== mouse.wx || p[1] !== mouse.wy)) {
      const [sx, sy] = toScreen(p[0], p[1]);
      c.save(); c.strokeStyle = '#1971c2'; c.lineWidth = 2;
      c.beginPath(); c.arc(sx, sy, 9, 0, Math.PI * 2); c.moveTo(sx - 14, sy); c.lineTo(sx + 14, sy); c.moveTo(sx, sy - 14); c.lineTo(sx, sy + 14); c.stroke();
      haloText(c, 'middle', sx + 14, sy - 14, '#1971c2', 1); c.restore();
    }
  }
  if (phys.arm && phys.first) {
    const [sx, sy] = toScreen(phys.first.x, phys.first.y);
    c.save(); c.strokeStyle = '#1971c2'; c.lineWidth = 2; c.setLineDash([6, 5]);
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(mouse.sx, mouse.sy); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#1971c2'; c.beginPath(); c.arc(sx, sy, 5, 0, Math.PI * 2); c.fill(); c.restore();
  }
  if (!physActive()) {
    // before playing: say what speed each "speed arrow" gives
    if (!phys.on) return;
    // Physics+ numbers: starting speed and push, drawn from the middle
    for (const o of page().objects) {
      const ph = o.ph;
      if (!ph || physMode(o) !== 'move' || !(ph.v0 || ph.push || num(ph.w0))) continue;
      const [cx, cy] = physCentre(o), [sx, sy] = toScreen(cx, cy);
      if (ph.v0 && num(ph.v0.v) && ph.v0.v) {
        const [ux, uy] = dirVec(+ph.v0.deg || 0), L = clamp(Math.abs(ph.v0.v) * 10 * page().view.z, 25, 220) * Math.sign(ph.v0.v);
        c.save(); c.setLineDash([7, 5]); arrowScreen(c, sx, sy, ux * L, uy * L, VCOL, 'v₀ = ' + fmtN(+ph.v0.v) + ' m/s at ' + fmtA(norm360(+ph.v0.deg || 0)) + '°', 2.5); c.restore();
      }
      if (ph.push && num(ph.push.n) && ph.push.n) {
        const [ux, uy] = dirVec(+ph.push.deg || 0), L = 70 * Math.sign(ph.push.n);
        arrowScreen(c, sx, sy, ux * L, uy * L, PUSHCOL, 'F = ' + fmtN(+ph.push.n) + ' N at ' + fmtA(norm360(+ph.push.deg || 0)) + '°' + (ph.push.turn ? ' ↻' : ''), 3);
      }
      if (num(ph.w0) && ph.w0) haloText(c, 'ω₀ = ' + fmtN(+ph.w0) + ' °/s', sx, sy + 22, VCOL, 0);
    }
    for (const o of page().objects) {
      if (o.type !== 'arrow' || physMode(o) !== 'off') continue;
      const host = page().objects.find(q => q !== o && physMode(q) === 'move' && physInside(q, o.x1, o.y1));
      if (!host) continue;
      const v = Math.hypot(o.x2 - o.x1, o.y2 - o.y1) / 10, [sx, sy] = toScreen(o.x2, o.y2);
      haloText(c, 'v = ' + fmtN(v) + ' m/s', sx + 8, sy - 10, VCOL, 1);
    }
    return;
  }
  const w = phys.world, we = watchEntry(), nDyn = phys.map.filter(e => e.dyn && !e.b.off).length, few = nDyn <= 4, fewF = nDyn <= 2;
  for (const e of phys.map) {
    if (!e.dyn || e.b.off) continue;
    const b = e.b, [sx, sy] = toScreen(b.x, b.y), focus = we ? e === we : few;
    if (phys.show.vel) {
      const vm = Math.hypot(b.vx, b.vy) / PXM;
      if (vm > 0.05) arrowScreen(c, sx, sy, b.vx / PXM * 10 * z, b.vy / PXM * 10 * z, VCOL, focus ? 'v = ' + fmtN(vm) + ' m/s' : '', 2.5);
    }
    if (b.push) {   // Physics+ push: always shown, it is part of the set-up
      const P = b.push, [fx, fy] = P.turn ? rotPt(P.fx, P.fy, 0, 0, b.a - P.a0) : [P.fx, P.fy], F = Math.hypot(fx, fy) / PXM;
      if (F > 1e-9) { const L = clamp(30 + F / Math.max(b.m * 9.8, 1e-9) * 50, 30, 180); arrowScreen(c, sx, sy, fx / PXM / F * L, fy / PXM / F * L, PUSHCOL, focus ? 'F = ' + fmtN(F) + ' N' : '', 3); }
    }
    if (phys.show.force && (we ? e === we : fewF)) {
      const ref = Math.max(b.m * 9.8, 1e-9), sc = F => clamp(F / ref * 60, 0, 220);
      const draw = (x, y, fx, fy, col, name) => { const F = Math.hypot(fx, fy); if (F < ref * 0.02) return; const k = sc(F) / F; arrowScreen(c, x, y, fx * k, fy * k, col, name + ' = ' + fmtN(F) + ' N', 3); };
      const Wt = b.m * gNow() * b.gs;
      const [gux, guy] = gDir();
      if (Math.abs(Wt) > 1e-9) draw(sx, sy, gux * Wt, guy * Wt, WCOL, 'W');
      for (const k of w.contactsOf(b, PH_STEP)) {
        const [px, py] = toScreen(k.x, k.y);
        draw(px, py, k.nx * k.N, k.ny * k.N, NCOL, 'N');
        draw(px, py, k.fx, k.fy, FCOL, 'f');
      }
      for (const j of w.joints) {
        if (j.A !== b && j.B !== b) continue;
        const s = j.B === b ? 1 : -1, [ex, ey] = s > 0 ? j.ends()[1] : j.ends()[0], [px, py] = toScreen(ex, ey);
        draw(px, py, s * j.fb[0], s * j.fb[1], TCOL, j.kind === 'spring' ? 'Fs' : j.kind === 'motor' || j.kind === 'pin' || j.kind === 'weld' ? 'F' : 'T');
      }
    }
    if (phys.show.values && we === e) {
      // a card at the top of the board, out of the way of the arrows
      const q = energyOf(e), cols = [['m = ' + fmtN(b.m) + ' kg', 'v = ' + fmtN(q.v) + ' m/s', 'h = ' + fmtN(heightOf(e)) + ' m'], ['KE = ' + fmtN(q.ke) + ' J', 'PE = ' + fmtN(q.pe) + ' J', 'p = ' + fmtN(q.p) + ' kg·m/s']];
      c.save(); c.font = `14px ${FONT}`;
      const cw = cols.map(l => Math.max(...l.map(t => c.measureText(t).width))), bw = cw[0] + cw[1] + 40, bh = 3 * 19 + 12;
      const x = (W - bw) / 2, y = 10;
      c.fillStyle = 'rgba(255,255,255,0.92)'; c.strokeStyle = 'rgba(25,113,194,0.7)'; c.lineWidth = 1.5;
      c.beginPath(); if (c.roundRect) c.roundRect(x, y, bw, bh, 8); else c.rect(x, y, bw, bh); c.fill(); c.stroke();
      c.fillStyle = '#343a40'; c.textBaseline = 'top';
      cols[0].forEach((t, i) => c.fillText(t, x + 12, y + 7 + i * 19));
      cols[1].forEach((t, i) => c.fillText(t, x + 28 + cw[0], y + 7 + i * 19));
      c.restore();
    }
  }
  if (we && !we.b.off) {   // ring round the watched thing
    const [sx, sy] = toScreen(we.b.x, we.b.y), r = Math.max(we.b.aabb[2] - we.b.aabb[0], we.b.aabb[3] - we.b.aabb[1]) / 2 * z + 6;
    c.save(); c.strokeStyle = 'rgba(25,113,194,0.6)'; c.setLineDash([5, 4]); c.lineWidth = 1.5; c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.stroke(); c.restore();
  }
}

// ---- pointer: placing connectors, and grabbing things while it runs
/** is the point inside (or on) a thing, for connectors and speed arrows */
function physInside(o, x, y) {
  const tol = 6 / page().view.z;
  if (BOXY.has(o.type)) {
    const b = boxOf(o), cx = b.x + b.w / 2, cy = b.y + b.h / 2, [lx, ly] = rotPt(x, y, cx, cy, -(o.rot || 0)), r = (o.type === 'stamp' ? 0 : o.size / 2) + tol;
    if (o.type === 'ellipse') return ((lx - cx) / (b.w / 2 + r)) ** 2 + ((ly - cy) / (b.h / 2 + r)) ** 2 <= 1;
    return Math.abs(lx - cx) <= b.w / 2 + r && Math.abs(ly - cy) <= b.h / 2 + r;
  }
  if (o.type === 'stroke' && strokeClosed(o)) {
    const P = o.pts; let inside = false;
    for (let i = 0, k = P.length - 2; i < P.length; k = i, i += 2) {
      if ((P[i + 1] > y) !== (P[k + 1] > y) && x < (P[k] - P[i]) * (y - P[i + 1]) / (P[k + 1] - P[i + 1]) + P[i]) inside = !inside;
    }
    if (inside) return true;
  }
  if (o.type === 'stroke' || o.type === 'line' || o.type === 'arrow') return hitObj(o, x, y, tol);
  return false;
}
function physHits(x, y) {
  const out = [], objs = page().objects;
  for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (canPhys(o) && physMode(o) !== 'off' && physInside(o, x, y)) out.push(o); }
  return out;
}
/** the middle of a thing: a box's centre, a drawn shape's centre of mass, a line's midpoint */
function physCentre(o) {
  if (BOXY.has(o.type)) { const b = boxOf(o); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (o.type === 'stroke') {
    const pts = []; for (let i = 0; i < o.pts.length; i += 2) pts.push([o.pts[i], o.pts[i + 1]]);
    if (strokeClosed(o)) { const h = Phys.hull(pts); if (h.length >= 3) { const m = Phys.polyMass(h); if (Math.abs(m.A) > 1) return [m.cx, m.cy]; } }
    const b = boundsOf([o]); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  if (o.x1 !== undefined) return [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
  const b = boxOf(o); return [b.x + b.w / 2, b.y + b.h / 2];
}
/** near the middle of a ball, box or drawn shape: snap to the exact middle (wider for hinges and motors) */
function snapPoint(o, x, y, wide) {
  if (!o || !(BOXY.has(o.type) || (o.type === 'stroke' && strokeClosed(o)))) return [x, y];
  const [cx, cy] = physCentre(o), b = BOXY.has(o.type) ? boxOf(o) : (q => ({ w: q.x1 - q.x0, h: q.y1 - q.y0 }))(boundsOf([o]));
  return Math.hypot(x - cx, y - cy) <= Math.min(b.w, b.h) * (wide ? 0.32 : 0.22) ? [cx, cy] : [x, y];
}
function physArm(kind) {
  physStop(); finishInteractions();
  if (phys.arm === kind) { physDisarm(); return; }
  phys.arm = kind; phys.first = null;
  if (tool !== 'select' && tool !== 'hand') setTool('select');
  physUI();
  toast(ONE_POINT.has(kind) ? `${JOINT_NAMES[kind]}: tap where two things meet (or on one thing to fix it to the board)` : `${JOINT_NAMES[kind]}: tap the first end, then the second (an end on empty board is fixed there)`, 4000);
}
function physDisarm() { if (!phys.arm) return; phys.arm = null; phys.first = null; physUI(); requestRender(); }
function placeJointAt(wx, wy) {
  const kind = phys.arm, hits = physHits(wx, wy);
  if (ONE_POINT.has(kind)) {
    if (!hits.length) { toast('Tap on a shape: the ' + JOINT_NAMES[kind].toLowerCase() + ' goes where you tap'); return; }
    let b = hits[0], a = hits[1] || null;
    if (kind === 'motor' && a) {   // the part whose middle is nearest turns (the wheel)
      const d = o => { const f = frameOf(o, 0), [cx, cy] = BOXY.has(o.type) ? [f.x, f.y] : [(boundsOf([o]).x0 + boundsOf([o]).x1) / 2, (boundsOf([o]).y0 + boundsOf([o]).y1) / 2]; return Math.hypot(cx - wx, cy - wy); };
      if (d(a) < d(b)) [a, b] = [b, a];
    }
    const p = snapPoint(b, wx, wy, true);
    addJoint(makeJoint(kind, a, b, p, p));
    return;
  }
  const o = hits[0] || null, p = snapPoint(o, wx, wy);
  if (!phys.first) { phys.first = { o, x: p[0], y: p[1] }; requestRender(); return; }
  const f = phys.first; phys.first = null;
  if (!f.o && !o) { toast('At least one end has to be on a shape'); requestRender(); return; }
  if (f.o && f.o === o) { toast('The two ends are on the same thing: tap another thing (or empty board) for the second end'); requestRender(); return; }
  if (Math.hypot(p[0] - f.x, p[1] - f.y) < 4) { requestRender(); return; }
  addJoint(makeJoint(kind, f.o, o, [f.x, f.y], p));
}
function addJoint(j) {
  pushUndo(); page().objects.push(j); touch();
  toast(JOINT_NAMES[j.kind] + ' added · keep tapping to add more · Esc when done', 2500);
}
/** pointerdown on the board; true = physics took it */
function physPointerDown(e, sx, sy, wx, wy) {
  if (physActive()) {
    const b = phys.world.bodyAt(wx, wy);
    if (b) {
      if (phys.state === 'play') phys.world.grab = { body: b, lx: 0, ly: 0, tx: wx, ty: wy };
      const [lx, ly] = b.toLocal(wx, wy);
      if (phys.world.grab) { phys.world.grab.lx = lx; phys.world.grab.ly = ly; }
      drag = { mode: 'pgrab', body: b, sx, sy, lx: wx, ly: wy, moved: false };
      canvas.style.cursor = 'grabbing';
    } else drag = { mode: 'pan', lx: sx, ly: sy };
    return true;
  }
  if (phys.arm) { placeJointAt(wx, wy); return true; }
  return false;
}
function physPointerMove(sx, sy) {
  const d = drag;
  if (!d.moved && Math.hypot(sx - d.sx, sy - d.sy) > slop()) d.moved = true;
  const b = d.body;
  if (phys.state === 'play') {
    if (!phys.world.grab) { const [lx, ly] = b.toLocal(mouse.wx, mouse.wy); phys.world.grab = { body: b, lx, ly }; }
    phys.world.grab.tx = mouse.wx; phys.world.grab.ty = mouse.wy;
  } else if (d.moved) {   // paused: just move it
    b.x += mouse.wx - d.lx; b.y += mouse.wy - d.ly; b.vx = b.vy = b.w = 0;
    physSync(); requestRender();
  }
  d.lx = mouse.wx; d.ly = mouse.wy;
}
function physPointerUp(d) {
  if (phys.world) phys.world.grab = null;
  if (!d.moved) {
    const o = d.body.user;
    phys.watch = o && phys.watch !== o.id ? o.id : null;
    physInfo(); requestRender();
  }
}

// ---- the panel and the bar
const physPop = $('#physPop'), physbar = $('#physbar');
function physShow(on) {
  if (!on) { physStop(); physDisarm(); }
  phys.on = on;
  physbar.hidden = !on;
  if (on) { physFloorY(); physPop.hidden = false; } else physPop.hidden = true;
  document.body.classList.toggle('physOn', on);
  $('#physBtn').classList.toggle('on', on);
  physUI(); updateHint(); requestRender();
}
function physInfo() {
  const t = phys.world ? phys.world.time : 0;
  let s = 't = ' + t.toFixed(2) + ' s';
  if (phys.world) s += ' · energy ' + fmtN(totalEnergy()) + ' J';
  $('#physInfo').textContent = s;
}
function physUI() {
  const S = physSet(), st = phys.state;
  $('#physPlay').textContent = st === 'play' ? '❚❚ Pause' : '▶ Play';
  $('#physPlay').classList.toggle('on', st === 'play');
  $('#physStop').disabled = st === 'stop';
  $('#physKeep').disabled = st === 'stop';
  $('#physSpeed').value = String(phys.speed);
  $$('#physPop [data-joint]').forEach(b => b.classList.toggle('on', b.dataset.joint === phys.arm));
  const G = physGravity(S);
  $$('#physG [data-g]').forEach(b => b.classList.toggle('on', b.dataset.g === S.g && !num(S.gval) && G.deg === 270));
  if (document.activeElement !== $('#physGVal')) $('#physGVal').value = +G.g.toFixed(3);
  if (document.activeElement !== $('#physGDeg')) $('#physGDeg').value = +G.deg.toFixed(2);
  $$('#physAir [data-air]').forEach(b => b.classList.toggle('on', b.dataset.air === S.air));
  $('#physFloor').classList.toggle('on', S.floorOn);
  $('#physWalls').classList.toggle('on', S.walls);
  $$('#physShow [data-show]').forEach(b => b.classList.toggle('on', !!phys.show[b.dataset.show]));
  physInfo(); physSelUI(); updateHint();
}
function physSelUI() {
  const box = $('#physSel');
  if (!box) return;
  box.textContent = '';
  if (physActive()) {
    box.append(el('div', { cls: 'tiny', textContent: 'Playing — drag things to throw them, tap one to see its numbers. ■ Stop puts everything back; Keep leaves it where it is.' }));
    return;
  }
  const sel = tool === 'select' ? selectedObjs() : [];
  const things = sel.filter(canPhys), joints = sel.filter(o => o.type === 'joint');
  if (!things.length && !joints.length) {
    box.append(el('div', { cls: 'tiny', textContent: 'Select a shape to set what it is made of, or to fix it in place.' }));
    return;
  }
  const set = (fn, key) => { pushUndo(key); fn(); touch(); physSelUI(); };
  if (things.length) {
    const modes = new Set(things.map(physMode)), mats = new Set(things.map(matOf));
    const one = modes.size === 1 ? [...modes][0] : null, mat = mats.size === 1 ? [...mats][0] : null;
    box.append(el('div', { cls: 'label', textContent: things.length === 1 ? 'This thing' : things.length + ' things' }));
    const seg = el('div', { cls: 'seg' });
    for (const [m, t, tip] of [['move', 'Moves', 'Falls, slides and bounces'], ['fixed', 'Fixed', 'Stays where it is (ground, walls, supports)'], ['off', 'Ignore', 'Just a drawing: things pass through it']]) {
      seg.append(el('button', { cls: 'btn small' + (one === m ? ' on' : ''), textContent: t, title: tip, onclick: () => set(() => things.forEach(o => { o.ph = { ...(o.ph || {}), mode: m }; }), 'phmode') }));
    }
    box.append(seg);
    const mg = el('div', { cls: 'matGrid' });
    for (const [k, M] of Object.entries(Phys.MATERIALS)) {
      mg.append(el('button', { cls: 'btn small' + (mat === k && things.some(o => o.ph && o.ph.mat) ? ' on' : ''), title: `friction ${M.f} · bounce ${M.e}${M.gs ? ' · floats up' : ''}`,
        onclick: () => set(() => things.forEach(o => { o.ph = { ...(o.ph || {}), mat: k }; delete o.ph.e; delete o.ph.f; }), 'phmat') },
        el('span', { cls: 'chip', style: 'background:' + MAT_COLORS[k] }), M.name));
    }
    box.append(el('div', { cls: 'label', textContent: 'Made of' }), mg);
    const recol = el('button', { cls: 'btn small wide', textContent: 'Colour it like its material', onclick: () => set(() => things.forEach(o => { o.color = MAT_COLORS[matOf(o)]; })) });
    box.append(recol);
    if (things.length === 1 && physMode(things[0]) === 'move') {
      const m = massOf(things[0]);
      if (m) box.append(el('div', { cls: 'tiny', textContent: `Mass about ${fmtN(m)} kg (1 m = ${PXM} px of board) · weight ${fmtN(m * gNow())} N` }));
    }
  }
  for (const j of joints.slice(0, 2)) {
    box.append(el('div', { cls: 'label', textContent: JOINT_NAMES[j.kind] }));
    const slider = (name, min, max, stp, get, put, show) => {
      const out = el('b', { textContent: show(get()) });
      const r = el('input', { type: 'range', min, max, step: stp, value: get() });
      r.addEventListener('input', () => { pushUndo('phj' + j.id + name); put(+r.value); out.textContent = show(+r.value); touch(); });
      box.append(el('div', { cls: 'label' }, el('span', { textContent: name }), out), r);
    };
    if (j.kind === 'spring') {
      slider('Stiffness', 0.3, 6, 0.1, () => j.hz || 1.5, v => { j.hz = v; }, v => v < 1 ? 'soft' : v < 3 ? 'medium' : 'stiff');
      slider('Damping', 0, 1, 0.05, () => j.zeta !== undefined ? j.zeta : 0.05, v => { j.zeta = v; }, v => v < 0.02 ? 'none' : v < 0.3 ? 'a little' : 'a lot');
      box.append(el('button', { cls: 'btn small wide', textContent: 'Rest length = as it is now', onclick: () => set(() => { const e = jointEnds(j); if (e) j.len = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]); }) }));
    }
    if (j.kind === 'motor') slider('Speed', -12, 12, 0.5, () => j.speed !== undefined ? j.speed : 4, v => { j.speed = v; }, v => (v > 0 ? '↻ ' : v < 0 ? '↺ ' : '') + Math.abs(v).toFixed(1) + ' rad/s');
    if (j.kind === 'rope') box.append(el('button', { cls: 'btn small wide', textContent: 'Make it tight (length = as it is now)', onclick: () => set(() => { const e = jointEnds(j); if (e) j.len = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]); }) }));
  }
  if (addons.physplus) physPlusUI(box, things, joints.slice(0, 2));
}
/** move a hinge, weld or motor to an exact point on the board (both its ends) */
function placeJointPoint(j, wx, wy) {
  for (const w of ['a', 'b']) {
    const o = objById(j[w]), p = o ? toFrame(frameOf(o, w === 'a' ? j.ka : j.kb), wx, wy) : [wx, wy];
    if (w === 'a') j.pa = p; else j.pb = p;
  }
}
/** Physics+: exact numbers for the picked thing or connector (only while stopped) */
function physPlusUI(box, things, joints) {
  const S = physSet(), G = physGravity(S), f2 = v => +(+v).toFixed(2);
  const edit = (key, fn) => { pushUndo(key); fn(); touch(); physSelUI(); };
  const numIn = (val, step, put, w = 74) => {
    const i = el('input', { type: 'number', step, value: val, inputMode: 'decimal' });
    i.style.width = w + 'px';
    i.addEventListener('change', () => put(i.value));
    i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); });
    return i;
  };
  const row = (...kids) => el('div', { cls: 'sizeRow' }, ...kids.map(k => (typeof k === 'string' ? el('span', { textContent: k }) : k)));
  const head = t => box.append(el('div', { cls: 'label pplus' }, el('span', { textContent: t }), el('b', { textContent: 'Physics+' })));
  if (things.length === 1 || joints.length) box.append(el('div', { cls: 'tiny', textContent: 'Angles: 0° → right, 90° ↑ up, 180° ← left, 270° ↓ down' }));
  if (things.length === 1) {
    const o = things[0], ph = o.ph || {}, [cx, cy] = physCentre(o), base = S.floorOn ? physFloorY() : 0;
    const setPh = (key, fn) => edit(key + o.id, () => { o.ph = { ...(o.ph || {}) }; fn(o.ph); });
    head('Where it is');
    const setPos = (nx, ny) => edit('ppos' + o.id, () => translateObj(o, nx * PXM - cx, base - ny * PXM - cy));
    box.append(row('x', numIn(f2(cx / PXM), 0.01, v => num(v) && setPos(+v, (base - cy) / PXM)), 'm', S.floorOn ? 'height' : 'y',
      numIn(f2((base - cy) / PXM), 0.01, v => num(v) && setPos(cx / PXM, +v)), 'm'));
    const ang = BOXY.has(o.type) ? norm360(-(o.rot || 0) / DEG) : o.type === 'line' ? angOf(o.x2 - o.x1, o.y2 - o.y1) : null;
    if (ang !== null) box.append(row('Turned', numIn(f2(ang), 1, v => num(v) && edit('prot' + o.id, () => rotateObj(o, cx, cy, -(+v - ang) * DEG))), '° anticlockwise'));
    if (BOXY.has(o.type)) {
      const b = boxOf(o), setWH = (w, h) => edit('pwh' + o.id, () => setBox(o, cx, cy, Math.max(w * PXM, 1) / 2, Math.max(h * PXM, 1) / 2));
      box.append(row('Size', numIn(f2(b.w / PXM), 0.01, v => num(v) && +v > 0 && setWH(+v, b.h / PXM), 64), '×', numIn(f2(b.h / PXM), 0.01, v => num(v) && +v > 0 && setWH(b.w / PXM, +v), 64), 'm'));
    }
    if (physMode(o) === 'move') {
      head('Mass and weight');
      const auto = (() => { const w = new Phys.World(), e = addBody0(w, { ...o, ph: { ...ph, mode: 'move' } }); return e && e.b ? e.b.m : 0; })();
      const kg = num(ph.kg) && ph.kg > 0 ? +ph.kg : null, m = kg !== null ? kg : auto;
      box.append(row('m', numIn(+m.toPrecision(3), 'any', v => setPh('pkg', p => { if (num(v) && +v > 0) p.kg = +v; else delete p.kg; })), 'kg',
        kg !== null ? el('button', { cls: 'btn small', textContent: 'From material', title: 'Work the mass out from its size and material again', onclick: () => setPh('pkg', p => { delete p.kg; }) })
          : el('span', { cls: 'tiny', textContent: '(from size × material)' })));
      box.append(el('div', { cls: 'tiny', textContent: `W = m·g = ${fmtN(m)} × ${fmtN(G.g)} = ${fmtN(m * G.g)} N, pulling at ${fmtA(G.deg)}°` }));
      head('Starting speed');
      const v0 = ph.v0 || { v: 0, deg: 0 };
      const setV0 = (k, v) => setPh('pv0', p => { const n = { ...(p.v0 || { v: 0, deg: 0 }) }; n[k] = num(v) ? +v : 0; n.deg = norm360(n.deg); if (!n.v && !n.deg) delete p.v0; else p.v0 = n; });
      box.append(row('v₀', numIn(v0.v || 0, 0.1, v => setV0('v', v)), 'm/s at', numIn(f2(v0.deg || 0), 1, v => setV0('deg', v)), '°'));
      box.append(row('Spin ω₀', numIn(ph.w0 || 0, 10, v => setPh('pw0', p => { if (num(v) && +v) p.w0 = +v; else delete p.w0; })), '°/s (+ anticlockwise)'));
      head('Steady push (a rocket, wind, a hand)');
      const P = ph.push || { n: 0, deg: 90 };
      const setP = (k, v) => setPh('ppush', p => { const n = { ...(p.push || { n: 0, deg: 90 }) }; if (k === 'turn') n.turn = v; else n[k] = num(v) ? +v : 0; n.deg = norm360(n.deg); if (!n.n && !n.turn) delete p.push; else p.push = n; });
      box.append(row('F', numIn(P.n || 0, 0.5, v => setP('n', v)), 'N at', numIn(f2(P.deg !== undefined ? P.deg : 90), 1, v => setP('deg', v)), '°'));
      box.append(el('label', { cls: 'tiny checkRow' }, el('input', { type: 'checkbox', checked: !!P.turn, onchange: e => setP('turn', e.target.checked) }), 'Turns with it (a thruster); off = always the same way'));
      if (num(P.n) && P.n) box.append(el('div', { cls: 'tiny', textContent: `At the start: a = F/m = ${fmtN(P.n / m)} m/s² from the push alone` }));
    }
  }
  for (const j of joints) {
    if (ONE_POINT.has(j.kind)) {
      const ref = objById(j.b) || objById(j.a), at = jointEnd(j, j.b ? 'b' : 'a');
      head(JOINT_NAMES[j.kind] + ': where it holds');
      if (ref && at) {
        const [cx, cy] = physCentre(ref), dx = (at[0] - cx) / PXM, dy = (cy - at[1]) / PXM;
        const setOff = (x, y) => edit('poff' + j.id, () => placeJointPoint(j, cx + x * PXM, cy - y * PXM));
        box.append(row('From its middle: x', numIn(f2(dx), 0.01, v => num(v) && setOff(+v, dy), 64), 'y', numIn(f2(dy), 0.01, v => num(v) && setOff(dx, +v), 64), 'm'));
        const mid = Math.hypot(dx, dy) < 0.005;
        box.append(el('button', { cls: 'btn small wide', textContent: mid ? 'In the exact middle ✓' : 'Put it in the exact middle', disabled: mid, onclick: () => setOff(0, 0) }));
      }
    }
    if (j.kind === 'motor') {
      head('Motor numbers');
      const rpm = S.motorUnit === 'rpm', k = rpm ? 60 / (2 * Math.PI) : 1, sp = j.speed !== undefined ? j.speed : 4;
      const us = el('select', {}, el('option', { value: 'rad', textContent: 'rad/s' }), el('option', { value: 'rpm', textContent: 'rpm' }));
      us.value = rpm ? 'rpm' : 'rad';
      us.addEventListener('change', () => { S.motorUnit = us.value === 'rpm' ? 'rpm' : 'rad'; markDirty(); physSelUI(); });
      box.append(row('Speed', numIn(f2(sp * k), rpm ? 1 : 0.1, v => num(v) && edit('pms' + j.id, () => { j.speed = +v / k; })), us));
      box.append(el('div', { cls: 'tiny', textContent: '+ turns ↻ clockwise, − turns ↺ anticlockwise' }));
      box.append(row('Max torque', numIn(num(j.torque) ? j.torque : '', 1, v => edit('pmt' + j.id, () => { if (num(v) && +v > 0) j.torque = +v; else delete j.torque; })), 'N·m', el('span', { cls: 'tiny', textContent: '(empty: as strong as needed)' })));
      box.append(row('Starts after', numIn(j.delay || 0, 0.1, v => edit('pmd' + j.id, () => { if (num(v) && +v > 0) j.delay = +v; else delete j.delay; })), 's (turns freely before)'));
    }
    if (j.kind === 'spring' || j.kind === 'rope') {
      const e = jointEnds(j), now = e ? Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]) : 0;
      head(JOINT_NAMES[j.kind] + ' length');
      box.append(row(j.kind === 'spring' ? 'Rest length' : 'Length', numIn(f2((j.len !== undefined ? j.len : now) / PXM), 0.01, v => num(v) && +v >= 0 && edit('plen' + j.id, () => { j.len = +v * PXM; })), 'm', el('span', { cls: 'tiny', textContent: '(now ' + fmtN(now / PXM) + ' m)' })));
    }
  }
}

// ---- ready-made set-ups. Built around (0, 0) = middle of the floor, y up is negative.
function presetKit() {
  const objs = [], ink = '#343a40';
  const mk = (o, ph) => { o.id = uid(); if (ph) o.ph = ph; objs.push(o); return o; };
  const K = {
    objs,
    box: (x, y, w, h, mat, rot = 0, ph = {}) => mk({ type: 'rect', x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2, rot, color: MAT_COLORS[mat], size: 3, fill: 'light' }, { mat, ...ph }),
    ball: (x, y, r, mat, ph = {}) => mk({ type: 'ellipse', x1: x - r, y1: y - r, x2: x + r, y2: y + r, rot: 0, color: MAT_COLORS[mat], size: 3, fill: 'light' }, { mat, ...ph }),
    fixedBox: (x, y, w, h, rot = 0) => mk({ type: 'rect', x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2, rot, color: ink, size: 3, fill: 'none' }, { mode: 'fixed' }),
    line: (x1, y1, x2, y2, mat) => mk({ type: 'line', x1, y1, x2, y2, color: mat ? MAT_COLORS[mat] : ink, size: 5 }, mat ? { mat } : null),
    shape: (pts, mode, mat) => { const P = []; for (const p of pts.concat([pts[0]])) P.push(p[0], p[1]); return mk({ type: 'stroke', pts: P, color: mat ? MAT_COLORS[mat] : ink, size: 4 }, { mode, ...(mat ? { mat } : {}) }); },
    arrow: (x1, y1, x2, y2) => mk({ type: 'arrow', x1, y1, x2, y2, color: VCOL, size: 3 }),
    text: (x, y, t, size = 18, color = ink) => mk({ type: 'text', x, y, text: t, color, size, rot: 0, chem: false }),
    joint: (kind, a, b, pa, pb, extra) => { const j = makeJoint(kind, a, b, pa, pb, extra); objs.push(j); return j; },
  };
  return K;
}
const PRESETS = [
  { id: 'drop', group: 'Start here', name: 'Falling & bouncing', note: 'Which one bounces highest? Turn on Trails, then press ▶ Play.', build(K) {
    [['rubber', 'Rubber'], ['bouncy', 'Super ball'], ['plastic', 'Plastic'], ['metal', 'Metal']].forEach(([m, n], i) => {
      const x = -270 + i * 180; K.ball(x, -330, 24, m); K.text(x - 38, -400, n, 16, MAT_COLORS[m]);
    });
  }, show: { trail: true } },
  { id: 'galileo', group: 'Start here', name: 'Heavy vs light', note: 'Do they land together? Then set Air to High and try again.', build(K) {
    K.ball(-150, -360, 30, 'metal'); K.text(-200, -425, 'Metal (heavy)', 16, MAT_COLORS.metal);
    K.ball(150, -360, 30, 'wood'); K.text(105, -425, 'Wood (light)', 16, MAT_COLORS.wood);
  } },
  { id: 'ramp', group: 'Start here', name: 'Ramp & friction', note: 'Same slope, different materials: which ones slide? (friction vs. slope)', build(K) {
    const A = [-420, -300], B = [200, 0], d = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / d, uy = (B[1] - A[1]) / d, nx = uy, ny = -ux, ang = Math.atan2(uy, ux);
    K.line(A[0], A[1], B[0], B[1]);
    K.fixedBox(-420, -150, 30, 300);
    let watch = null;
    [['rubber', 'Rubber'], ['plastic', 'Plastic'], ['ice', 'Ice']].forEach(([m, n], i) => {
      const t = 90 + i * 150, cx = A[0] + ux * t + nx * 30, cy = A[1] + uy * t + ny * 30;
      const b = K.box(cx, cy, 50, 50, m, ang); K.text(cx - 20, cy - 70, n, 15, MAT_COLORS[m]);
      if (m === 'plastic') watch = b;
    });
    return watch;
  }, show: { force: true } },
  { id: 'projectile', group: 'Motion', name: 'Throw (projectile)', note: 'The green arrow is the starting speed. Drag its tip to change it. Where will it land?', build(K) {
    const b = K.ball(-400, -24, 20, 'rubber'); K.arrow(-400, -24, -400 + 60, -24 - 60);
    K.box(-60, -42, 40, 80, 'wood'); K.text(-90, -110, 'target', 15, MAT_COLORS.wood);
    return b;
  }, show: { trail: true } },
  { id: 'collide', group: 'Motion', name: 'Collisions & momentum', note: 'Tap a cart to see its momentum p = m·v. Is the total the same after they hit?', build(K) {
    K.box(-300, -32, 60, 60, 'ice', 0); K.arrow(-300, -32, -230, -32);
    K.box(60, -47, 120, 90, 'ice', 0);
    K.text(-340, -100, 'small cart, moving', 15); K.text(10, -130, 'big cart, still', 15);
  } },
  { id: 'dominoes', group: 'Motion', name: 'Dominoes', note: 'One push… Try more space between them.', build(K) {
    for (let i = 0; i < 10; i++) K.box(-250 + i * 55, -47, 14, 90, 'wood');
    K.ball(-380, -22, 20, 'metal'); K.arrow(-380, -22, -330, -22);
  } },
  { id: 'tower', group: 'Motion', name: 'Knock down the tower', note: 'Drag the ball and throw it at the tower!', build(K) {
    for (let r = 0; r < 5; r++) for (let i = 0; i < 5 - r; i++) K.box(60 + i * 54 + r * 27, -27 - r * 53.5, 50, 50, 'wood');
    K.ball(-350, -30, 28, 'metal'); K.arrow(-350, -30, -230, -60);
  } },
  { id: 'pendulum', group: 'Energy', name: 'Pendulums', note: 'Does a longer string swing faster or slower? Tap a ball, then Graph: energy.', build(K) {
    const a1 = K.ball(-200 + 250 * Math.sin(1), -440 + 250 * Math.cos(1), 20, 'metal'); K.joint('rod', null, a1, [-200, -440], [-200 + 250 * Math.sin(1), -440 + 250 * Math.cos(1)]);
    const a2 = K.ball(200 + 150 * Math.sin(1), -440 + 150 * Math.cos(1), 20, 'metal'); K.joint('rope', null, a2, [200, -440], [200 + 150 * Math.sin(1), -440 + 150 * Math.cos(1)]);
    K.text(-250, -480, 'long', 15); K.text(160, -480, 'short', 15);
    return a1;
  } },
  { id: 'spring', group: 'Energy', name: 'Spring & mass', note: 'Bouncing on a spring: KE ↔ elastic PE. Select a spring to change its stiffness.', build(K) {
    const m1 = K.box(-150, -230, 60, 50, 'metal'); K.joint('spring', null, m1, [-150, -460], [-150, -255], { len: 150 });
    const m2 = K.box(150, -230, 60, 50, 'metal'); K.joint('spring', null, m2, [150, -460], [150, -255], { len: 150, hz: 3 });
    K.text(-190, -500, 'soft spring', 15); K.text(110, -500, 'stiff spring', 15);
    return m1;
  } },
  { id: 'cradle', group: 'Energy', name: "Newton's cradle", note: 'Momentum and energy pass along the line.', build(K) {
    const r = 20, top = -440, L = 260;
    for (let i = 0; i < 5; i++) {
      const x0 = -84 + i * (2 * r + 2), a = i === 0 ? -0.75 : 0, x = x0 + L * Math.sin(a), y = top + L * Math.cos(a);
      const b = K.ball(x, y, r - 1.5, 'metal', { e: 1, f: 0 });
      K.joint('rod', null, b, [x0, top], [x, y]);
    }
    K.fixedBox(0, top - 10, 260, 20);
  } },
  { id: 'seesaw', group: 'Machines', name: 'Seesaw (lever)', note: 'Moments: heavy near the middle can balance light far out. Drag the blocks.', build(K) {
    K.shape([[-40, 0], [40, 0], [0, -70]], 'fixed');
    const plank = K.box(0, -84, 460, 16, 'wood');
    K.joint('pin', null, plank, [0, -84], [0, -84]);
    K.box(-50, -115, 40, 40, 'metal'); K.box(200, -115, 40, 40, 'wood'); K.box(150, -115, 40, 40, 'wood');
  } },
  { id: 'car', group: 'Machines', name: 'Car with motors', note: 'Select a motor (the round arrow) to change its speed. Can it climb the hill?', build(K) {
    const body = K.box(-300, -70, 170, 36, 'plastic');
    const w1 = K.ball(-360, -32, 28, 'rubber'), w2 = K.ball(-240, -32, 28, 'rubber');
    K.joint('motor', body, w1, [-360, -32], [-360, -32]); K.joint('motor', body, w2, [-240, -32], [-240, -32]);
    const hill = { type: 'stroke', pts: [], color: '#343a40', size: 5, id: uid(), ph: { mode: 'fixed' } };
    for (let i = 0; i <= 30; i++) { const x = -60 + i * 16; hill.pts.push(x, -Math.max(0, 70 * Math.sin(Math.PI * (x + 60) / 480))); }
    K.objs.push(hill);
    return body;
  } },
  { id: 'bridge', group: 'Advanced', name: 'Rope bridge', note: 'Planks held by hinges. Drop the ball, or drag it along the bridge.', build(K) {
    K.fixedBox(-310, -95, 40, 190); K.fixedBox(310, -95, 40, 190);
    const n = 9, P = [], planks = [];   // hanging in a gentle curve, the way a rope bridge does
    for (let i = 0; i <= n; i++) { const x = -290 + 580 * i / n; P.push([x, -206 + 45 * (1 - (x / 290) ** 2)]); }
    for (let i = 0; i < n; i++) {
      const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      planks.push(K.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L - 4, 12, 'wood', Math.atan2(b[1] - a[1], b[0] - a[0])));
    }
    K.joint('pin', null, planks[0], P[0], P[0]);
    for (let i = 0; i + 1 < n; i++) K.joint('pin', planks[i], planks[i + 1], P[i + 1], P[i + 1]);
    K.joint('pin', null, planks[n - 1], P[n], P[n]);
    K.ball(-60, -420, 30, 'metal');
  } },
  { id: 'double', group: 'Advanced', name: 'Double pendulum (chaos)', note: 'Two linked swings: tiny changes give totally different paths.', build(K) {
    const top = [0, -470], a = K.ball(170, -470, 18, 'metal'), b = K.ball(340, -470, 18, 'metal');
    K.joint('rod', null, a, top, [170, -470]); K.joint('rod', a, b, [170, -470], [340, -470]);
    K.fixedBox(0, -480, 80, 20);
    return b;
  }, show: { trail: true } },
  { id: 'balloon', group: 'Advanced', name: 'Balloon on a string', note: 'A balloon floats up and pulls the string tight. Try No gravity.', build(K) {
    const bl = K.ball(0, -330, 45, 'balloon'), w = K.box(0, -27, 50, 50, 'wood');
    K.joint('rope', w, bl, [0, -50], [0, -285]);
    K.box(-220, -32, 60, 60, 'plastic'); K.arrow(-220, -32, -160, -62);
  } },
];
function loadPreset(id) {
  const P = PRESETS.find(p => p.id === id);
  if (!P) return;
  physStop(); physDisarm(); finishInteractions();
  if (page().objects.length) addPage(); else pushUndo();
  const K = presetKit(), watch = P.build(K);
  const v = page().view, fy = toWorld(0, H - 100)[1], [cx] = toWorld(W / 2, 0);
  K.text(-430, -560, P.name, 26); K.text(-430, -522, P.note, 16, '#495057');
  for (const o of K.objs) if (o.type === 'joint') { if (!o.a) o.pa = [o.pa[0] + cx, o.pa[1] + fy]; if (!o.b) o.pb = [o.pb[0] + cx, o.pb[1] + fy]; } else translateObj(o, cx, fy);
  page().objects.push(...K.objs);
  const S = physSet(); S.floorOn = true; S.floor = fy; S.g = 'earth'; S.air = 'off'; S.walls = false;
  Object.assign(phys.show, { vel: true, force: false, trail: false, values: true }, P.show || {});
  phys.watch = watch ? watch.id : null;
  // fit the set-up on screen
  if (!phys.on) physShow(true);
  const R = physRoom(), room = R.x1 - R.x0;
  const b = boundsOf(K.objs), pad = 30, bw = b.x1 - b.x0, bh = fy - b.y0;
  v.z = clamp(Math.min((room - pad * 2) / bw, (H - 100 - pad) / bh, 1.4), 0.2, 2);
  v.px = R.x0 + room / 2 - (b.x0 + bw / 2) * v.z; v.py = H - 100 - fy * v.z;
  S.floor = fy;
  viewChanged(); touch();
  physUI();
  toast(P.name + ': press ▶ Play', 2500);
}

// panel wiring
function buildPhysPanel() {
  const sel = $('#physPreset');
  let grp = null;
  sel.append(el('option', { value: '', textContent: 'Pick one…' }));
  for (const p of PRESETS) {
    if (!grp || grp.label !== p.group) { grp = el('optgroup', { label: p.group }); sel.append(grp); }
    grp.append(el('option', { value: p.id, textContent: p.name }));
  }
  sel.addEventListener('change', () => { if (sel.value) loadPreset(sel.value); sel.value = ''; });
  $$('#physPop [data-joint]').forEach(b => b.addEventListener('click', () => physArm(b.dataset.joint)));
  const S = () => physSet();
  const applyG = () => {   // change gravity, even while it runs
    const w = phys.world, G = physGravity(S());
    if (w) { w.g = G.g * PXM; if (G.deg === 270) { w.gx = 0; w.gy = null; } else { const [ux, uy] = dirVec(G.deg); w.gx = ux * G.g * PXM; w.gy = uy * G.g * PXM; } }
    markDirty(); physUI(); requestRender();
  };
  $$('#physG [data-g]').forEach(b => b.addEventListener('click', () => { S().g = b.dataset.g; delete S().gval; delete S().gdeg; applyG(); }));
  $('#physGVal').addEventListener('change', e => { const v = +e.target.value; if (num(e.target.value) && v >= 0 && v <= 1000) S().gval = v; applyG(); });
  $('#physGDeg').addEventListener('change', e => { if (num(e.target.value)) S().gdeg = norm360(+e.target.value); applyG(); });
  for (const id of ['#physGVal', '#physGDeg']) $(id).addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
  $('#physGraphA').addEventListener('click', () => addPhysGraph('angle'));
  $('#physGraphXY').addEventListener('click', () => addPhysGraph('xy'));
  $('#physGraphV').addEventListener('click', () => addPhysGraph('vel'));
  $$('#physAir [data-air]').forEach(b => b.addEventListener('click', () => { S().air = b.dataset.air; if (phys.world) phys.world.drag = AIR[S().air]; markDirty(); physUI(); }));
  $('#physFloor').addEventListener('click', () => { if (physActive()) { toast('Stop first to change the floor'); return; } S().floorOn = !S().floorOn; markDirty(); physUI(); requestRender(); });
  $('#physFloorHere').addEventListener('click', () => { if (physActive()) { toast('Stop first to change the floor'); return; } S().floorOn = true; S().floor = toWorld(0, H - 100)[1]; markDirty(); physUI(); requestRender(); });
  $('#physWalls').addEventListener('click', () => { if (physActive()) { toast('Stop first to change the walls'); return; } S().walls = !S().walls; markDirty(); physUI(); toast(S().walls ? 'Walls at the screen edges when you press Play' : 'No walls'); });
  $$('#physShow [data-show]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.show; phys.show[k] = !phys.show[k]; if (k === 'trail' && !phys.show.trail) phys.trails.clear(); physUI(); requestRender(); }));
  $('#physGraph').addEventListener('click', () => addPhysGraph('motion'));
  $('#physGraphE').addEventListener('click', () => addPhysGraph('energy'));
  $('#physPlay').addEventListener('click', physToggle);
  $('#physStop').addEventListener('click', () => physStop(false));
  $('#physKeep').addEventListener('click', () => { physStop(true); toast('Kept where they are (Undo puts them back)'); });
  $('#physStepBtn').addEventListener('click', physStepBtn);
  $('#physSpeed').addEventListener('change', e => { phys.speed = +e.target.value; });
  $('#physMore').addEventListener('click', () => { physPop.hidden = !physPop.hidden; });
  $('#physOff').addEventListener('click', () => physShow(false));
  $('#physClose').addEventListener('click', () => { physPop.hidden = true; });
  $('#physBtn').addEventListener('click', () => { if (tvMode) autoCloseCube(); physShow(!phys.on); });
  for (const p of [physPop, physbar]) { p.addEventListener('pointerdown', e => e.stopPropagation()); p.addEventListener('wheel', e => e.stopPropagation(), { passive: true }); }
  $('#physHead').addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const r = physPop.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = ev => { physPop.style.left = clamp(ev.clientX - dx, 0, innerWidth - 80) + 'px'; physPop.style.top = clamp(ev.clientY - dy, 0, innerHeight - 40) + 'px'; physPop.style.right = 'auto'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}
/** keys while physics is on; true = handled */
function physKey(e, k, ctrl) {
  if (k === ' ' && !ctrl && (phys.on || physActive())) { e.preventDefault(); physToggle(); return true; }
  if (physActive()) {
    if (k === 'escape' || (ctrl && (k === 'z' || k === 'y'))) { e.preventDefault(); physStop(); return true; }
    if (k === 'home' || (ctrl && k === 's')) return false;
    if (k === '.' ) { physStepBtn(); return true; }
    return true;   // no editing while it runs
  }
  if (phys.arm && k === 'escape') { physDisarm(); return true; }
  return false;
}
function remapJoints(copies, pairs) {
  const m = new Map(pairs);
  for (const c of copies) if (c.type === 'joint') { if (c.a && m.has(c.a)) c.a = m.get(c.a); if (c.b && m.has(c.b)) c.b = m.get(c.b); }
}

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
const CUBE_LAYOUT = { tools: ['#tools', '#histGroup', '#zoomBox'], color: ['#sidepanel'], lab: ['#molPanel', '#stampPanel'], page: ['#pagebar', '#bgBtn'], file: ['#fileGroup', '#bigBtn'], addons: ['#addonList'] };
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
$('#selAns').addEventListener('click', () => answerMath(selectedObjs()));
// ---- Size: keep the shape or stretch, type the size, make it round or square
const evenable = o => (o.type === 'rect' || o.type === 'ellipse') && !o.rot;
const sizable = o => o && o.x1 !== undefined && o.x2 !== undefined && !['line', 'arrow', 'joint'].includes(o.type);
function sizeUI() {
  $$('#sizeMode [data-scale]').forEach(b => b.classList.toggle('on', (b.dataset.scale === 'free') === scaleFree));
  gridUI();
  $('#sizeSnap').checked = scaleSnap;
  const sel = selectedObjs(), one = sel.length === 1 && sizable(sel[0]) ? sel[0] : null;
  $('#sizeOne').hidden = !one;
  if (!one) return;
  const m = $('#sizeUnit').value === 'm', k = m ? PXM : 1, b = boxOf(one);
  for (const [id, v] of [['#sizeW', b.w], ['#sizeH', b.h]]) if (document.activeElement !== $(id)) $(id).value = +(v / k).toFixed(m ? 2 : 0);
  $('#sizeW').step = $('#sizeH').step = m ? '0.01' : '1';
  const even = Math.abs(b.w - b.h) < 0.5;
  $('#sizeEven').hidden = !(one.type === 'rect' || one.type === 'ellipse');
  $('#sizeEven').textContent = (one.type === 'ellipse' ? 'Make circle' : 'Make square') + (even ? ' ✓' : '');
  $('#sizeEven').disabled = even;
}
$('#selSize').addEventListener('click', () => {
  const pop = $('#sizePop');
  if (!pop.hidden) { pop.hidden = true; return; }
  hideMenus();
  $('#sizeUnit').value = (addons.phys || gridStep) && $('#sizeUnit').value === 'm' ? 'm' : gridStep ? 'm' : 'px';
  $('#sizeUnit').hidden = !addons.phys && !gridStep;
  pop.hidden = false; sizeUI();
  const r = $('#selSize').getBoundingClientRect(), pr = pop.getBoundingClientRect();
  pop.style.left = clamp(r.left + r.width / 2 - pr.width / 2, 4, innerWidth - pr.width - 4) + 'px';
  pop.style.top = (r.bottom + 8) + 'px';
});
$$('#sizeMode [data-scale]').forEach(b => b.addEventListener('click', () => {
  scaleFree = b.dataset.scale === 'free'; savePrefs(); sizeUI();
  toast(scaleFree ? 'Stretch: drag a corner to pull it any way (Shift keeps the shape)' : 'Keep shape: corners keep its proportions (Shift stretches)', 3000);
}));
$('#sizeSnap').addEventListener('change', e => { scaleSnap = e.target.checked; savePrefs(); });
function gridUI() { $$('[data-grid]').forEach(b => b.classList.toggle('on', +b.dataset.grid === gridStep)); }
$$('[data-grid]').forEach(b => b.addEventListener('click', () => {
  gridStep = +b.dataset.grid; savePrefs(); gridUI();
  if (!$('#sizePop').hidden) { $('#sizeUnit').hidden = !addons.phys && !gridStep; if (gridStep) $('#sizeUnit').value = 'm'; sizeUI(); }
  toast(gridStep ? `Snap to grid: steps of ${gridStep} square${gridStep === 1 ? '' : 's'} (${gridStep * GRID_PX} px) when you draw, move and resize · Alt drags freely` : 'Snap to grid is off', 3200);
}));
gridUI();
$('#sizeUnit').addEventListener('change', sizeUI);
function setSize(which, v) {
  const o = selectedObjs()[0];
  if (!sizable(o) || !(v > 0)) return;
  const k = $('#sizeUnit').value === 'm' ? PXM : 1, b = boxOf(o);
  let w = which === 'w' ? v * k : b.w, h = which === 'h' ? v * k : b.h;
  if (!scaleFree && b.w > 0 && b.h > 0) { if (which === 'w') h = b.h * w / b.w; else w = b.w * h / b.h; }   // keep the shape
  pushUndo('size' + o.id);
  setBox(o, b.x + b.w / 2, b.y + b.h / 2, Math.max(w, 1) / 2, Math.max(h, 1) / 2);
  touch(); sizeUI();
}
for (const id of ['#sizeW', '#sizeH']) $(id).addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
$('#sizeW').addEventListener('change', e => setSize('w', +e.target.value));
$('#sizeH').addEventListener('change', e => setSize('h', +e.target.value));
$('#sizeEven').addEventListener('click', () => {
  const o = selectedObjs()[0];
  if (!o || !(o.type === 'rect' || o.type === 'ellipse')) return;
  const b = boxOf(o), s = (b.w + b.h) / 2;
  pushUndo(); setBox(o, b.x + b.w / 2, b.y + b.h / 2, s / 2, s / 2); touch(); sizeUI();
  toast(o.type === 'ellipse' ? 'Now a circle' : 'Now a square', 1800);
});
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
  } else if (isBurner(one)) {
    const r = e.currentTarget.getBoundingClientRect();
    showMenu(r.left, r.bottom + 6, burnerItems(one));
  } else if (one.type === 'mol') enterChem(one, b.x - 1e6, b.y - 1e6);
  else if (one.type === 'text') {
    const items = textItems(one);
    if (!items.length) { if (addons.chem) textToMolecules(one); return; }
    const r = e.currentTarget.getBoundingClientRect();
    showMenu(r.left, r.bottom + 6, addons.chem ? items.concat('-', { label: 'Make molecule', fn: () => textToMolecules(one) }) : items);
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
  if (!modal && !editingObj && physKey(e, k, ctrl)) return;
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
  if (TOOL_KEYS[k] && !e.altKey && toolAllowed(TOOL_KEYS[k])) setTool(TOOL_KEYS[k]);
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
  else if (physActive()) t = (phys.state === 'play' ? 'Playing' : 'Paused') + ' — drag things to push or throw them · tap one to see its numbers · drag the board to look around · Space pause/play · Esc stop';
  else if (phys.arm) t = JOINT_NAMES[phys.arm] + ': ' + (ONE_POINT.has(phys.arm) ? 'tap where two things meet (on one thing only = fixed to the board)' : phys.first ? 'now tap the second end' : 'tap the first end (on empty board = fixed there)') + ' · Esc when done';
  else if (phys.on) t = 'Physics: draw boxes, balls and closed shapes (they move), lines (fixed ground), an arrow from inside a shape (its starting speed) · Space or ▶ Play';
  else t = TOOL_HINTS[tool] + ' · wheel / pinch zoom · middle mouse pans';
  $('#hint').textContent = t;
}
let toastTimer = 0;
function toast(msg, ms = 1800) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------------------------------------------------------- add-ons
// Chemistry, Physics and Handwriting to text are off until turned on. Off only hides their buttons, menu entries and
// keys (body class addon-<id>, and data-addon="<id>" on the buttons): things already on the board keep working.
const ADDON_TOOLS = { stamp: 'chem', mol: 'chem' };
const toolAllowed = t => !ADDON_TOOLS[t] || addons[ADDON_TOOLS[t]];
function applyAddons() {
  for (const a of ADDONS) document.body.classList.toggle('addon-' + a.id, !!addons[a.id]);
  buildAddonRows();
  try { selectionChanged(); } catch { /* starting up */ }
}
function buildAddonRows() {
  const box = $('#addonRows');
  box.innerHTML = '';
  for (const a of ADDONS) {
    const row = document.createElement('div');
    row.className = 'addonRow' + (addons[a.id] ? ' on' : '');
    row.dataset.addonRow = a.id;
    row.innerHTML = `<span class="ico"><svg viewBox="0 0 24 24">${a.icon}</svg></span><span><b></b><span class="desc"></span></span>`;
    row.querySelector('b').textContent = a.name;
    row.querySelector('.desc').textContent = a.desc;
    const sw = document.createElement('button');
    sw.className = 'switch' + (addons[a.id] ? ' on' : '');
    sw.title = (addons[a.id] ? 'Turn off ' : 'Turn on ') + a.name;
    sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', String(!!addons[a.id])); sw.setAttribute('aria-label', a.name);
    sw.addEventListener('click', () => setAddon(a.id, !addons[a.id]));
    row.append(sw);
    box.append(row);
  }
}
function setAddon(id, on) {
  addons[id] = !!on;
  if (id === 'chemplus' && on) addons.chem = true;   // Chem+ builds on Chemistry
  if (id === 'chem' && !on) addons.chemplus = false;
  if (id === 'physplus' && on) addons.phys = true;   // Physics+ builds on Physics
  if (id === 'phys' && !on) addons.physplus = false;
  if (!addons.chemplus) {
    $('#atomPop').hidden = true;
    if (CP_TABS.includes(calcTab)) { calcTab = 'amounts'; if (!$('#calcPop').hidden) calcRender(); }
  }
  if (!on) {
    if (id === 'chem') {
      if (ADDON_TOOLS[tool] === 'chem') setTool('select');
      if (cubeTab === 'lab') setCubeTab('tools');
      $('#calcPop').hidden = true;
    }
    if (id === 'phys' && phys.on) physShow(false);
  }
  applyAddons();
  selectionChanged(); updateHint();
  if (tvMode) placeCube();
  savePrefs();
  const a = ADDONS.find(x => x.id === id);
  toast(a.name + (on ? ' is on' + (id === 'chemplus' ? ': new calculator tabs, and hold an equation → Watch the atoms move' : id === 'chem' ? ': Lab stamps and Molecules are in the tools' : id === 'phys' ? ': the pendulum button in the tools' : id === 'math' ? ': write math, select it → = Answer' : id === 'physplus' ? ': in Physics, select a thing (or a motor) and open Settings for exact numbers' : ': hold your writing → To text') : ' is off'), 3500);
}
function openAddons() {
  hideMenus();
  if (tvMode) { setCubeTab('addons'); openCube(); return; }
  const pop = $('#addonPop'), r = $('#addonBtn').getBoundingClientRect();
  pop.hidden = false;
  const pr = pop.getBoundingClientRect();
  pop.style.left = clamp(r.right - pr.width, 4, innerWidth - pr.width - 4) + 'px';
  pop.style.top = (r.bottom + 6) + 'px';
}
$('#addonBtn').addEventListener('click', () => { if (!$('#addonPop').hidden) { $('#addonPop').hidden = true; return; } openAddons(); });
/** a board that uses an add-on that is off: say where to turn it on */
function hintAddons() {
  const objs = pages.flatMap(p => p.objects);
  const need = [];
  if (!addons.chem && objs.some(o => o.type === 'mol' || o.type === 'stamp' || o.type === 'atom')) need.push('Chemistry');
  if (!addons.phys && (pages.some(p => p.phys) || objs.some(o => o.ph))) need.push('Physics');
  if (need.length) setTimeout(() => toast('This board uses ' + need.join(' and ') + ': turn ' + (need.length > 1 ? 'them' : 'it') + ' on in Add-ons', 5000), 1200);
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
buildPhysPanel();
setFill(fillMode);
applyAddons();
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
// Chemistry, Physics and Handwriting used to be always there: tell people once where they went
if (!prefs.addonsHint) { savePrefs(); setTimeout(() => toast('Chemistry, Physics and Handwriting are now add-ons: turn them on in Add-ons' + (tvMode ? ' (the puzzle piece in the cube)' : ''), 6000), 800); }
})();
