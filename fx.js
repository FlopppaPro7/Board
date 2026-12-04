'use strict';
/* Board reaction effects: what you see (and hear) when things react in glassware.
   Colour swirls, fizz and foam, precipitate clouds, steam, smoke, coloured flames, pops and bangs —
   real chemistry, drawn simply in the board's style.
   app.js calls play() after a mix, view()/hook while drawing a stamp, and tick()/drawTop()/drawScreen() each frame.
   Exposes window.BoardFX. */
(() => {
const Rx = window.BoardReact, M = window.BoardMol;

// ------------------------------------------------------------ glassware shape (in the stamp's 100-box)
// mouth: y of the opening, mx: half width of the opening, bot: inside bottom, x0..x1: inside left/right
const GEO = {
  beaker: { mouth: 2, mx: 36, bot: 98, x0: 16, x1: 84 },
  flask: { mouth: 1, mx: 10, bot: 98, x0: 8, x1: 92 },
  roundflask: { mouth: 1, mx: 9, bot: 98, x0: 12, x1: 88 },
  testtube: { mouth: 2, mx: 38, bot: 94, x0: 14, x1: 86 },
  cylinder: { mouth: 2, mx: 36, bot: 93, x0: 16, x1: 84 },
  funnel: { mouth: 1, mx: 47, bot: 46, x0: 10, x1: 90 },
  dish: { mouth: 4, mx: 46, bot: 64, x0: 4, x1: 96 },
  burette: { mouth: 0, mx: 25, bot: 77, x0: 27, x1: 73 },
  burner: { mouth: 40, mx: 12, bot: 90, x0: 38, x1: 62 },
};
const geo = k => GEO[k] || GEO.beaker;
/** left / right of the liquid surface at height y (walls that slope) */
function surfaceSpan(kind, y) {
  const g = geo(kind);
  if (kind === 'flask') { const d = Math.max(0, Math.min(1, (y - 34) / 57)) * 34; return [40 - d + 3, 60 + d - 3]; }
  if (kind === 'roundflask') { const dy = (y - 68) / 32, d = 40 * Math.sqrt(Math.max(0.05, 1 - dy * dy)); return [50 - d + 3, 50 + d - 3]; }
  if (kind === 'funnel') { const d = 47 * Math.max(0.1, 1 - (y - 3) / 45); return [50 - d + 2, 50 + d - 2]; }
  return [g.x0 + 2, g.x1 - 2];
}

// ------------------------------------------------------------ settings
const LS = 'board_fx';
const prefs = (() => { try { return Object.assign({ on: true, sound: true }, JSON.parse(localStorage.getItem(LS) || '{}')); } catch { return { on: true, sound: true }; } })();
function setPref(k, v) { prefs[k] = v; try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch { /* not saved */ } if (k === 'on' && !v) clear(); }
const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

// ------------------------------------------------------------ little helpers
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const env = (k, a, b) => (k < 0 || k > 1 ? 0 : Math.min(1, k / a, (1 - k) / b));   // fade in over a, out over b
function rgb(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mixCol(a, b, k) {
  const A = rgb(a), B = rgb(b);
  if (!A || !B) return k < 0.5 ? a : b;
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
const rgba = (hex, a) => { const c = rgb(hex) || [255, 255, 255]; return `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})`; };
const SUBS = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
const pretty = l => l.replace(/\^.*$/, '').replace(/\d/g, d => SUBS[d]);
const metalOf = id => (String(id).split(':')[1] || '').match(/^[A-Z][a-z]?/)?.[0] || '';

// flame colours (flame tests and burning metals)
const FLAME = {
  Li: ['#e8364a', 'crimson red'], Na: ['#ffb000', 'bright yellow-orange'], K: ['#c77dff', 'lilac'], Rb: ['#b197fc', 'red-violet'],
  Cs: ['#9775fa', 'blue-violet'], Ca: ['#ff6a3d', 'orange-red'], Sr: ['#ff2a2a', 'red'], Ba: ['#a9e34b', 'apple green'],
  Cu: ['#20c997', 'blue-green'], Mg: ['#ffffff', 'dazzling white'], Zn: ['#96f2d7', 'pale blue-green'], Pb: ['#91a7ff', 'pale blue'],
  Fe: ['#ffc078', 'gold sparks'], B: ['#69db7c', 'bright green'], Mn: ['#d8f5a2', 'yellow-green'],
};
const GASES = new Set(['H2', 'O2', 'N2', 'Cl2', 'F2', 'CO2', 'CO', 'NH3', 'SO2', 'NO2', 'NO', 'CH4', 'C2H6', 'C3H8', 'C4H10', 'C2H4', 'C2H2', 'H2S']);
const WATER_DROP = '#a5d8ff';

// ------------------------------------------------------------ sound (made on the fly, no files)
let AC = null, NB = null, master = null;
function audio() {
  if (!prefs.on || !prefs.sound) return null;
  try {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C(); master = AC.createGain(); master.gain.value = 0.45; master.connect(AC.destination);
      NB = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      const d = NB.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch { return null; }
}
/** filtered noise with an envelope; crackle = random level jumps per second */
function noise(delay, dur, type, f0, f1, q, peak, att, crackle) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay, src = a.createBufferSource(), bq = a.createBiquadFilter(), g = a.createGain(), cg = a.createGain();
  src.buffer = NB; src.loop = true;
  bq.type = type; bq.Q.value = q; bq.frequency.setValueAtTime(f0, t); if (f1) bq.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (crackle) for (let i = 0, n = Math.round(dur * crackle); i < n; i++) cg.gain.setValueAtTime(Math.random() < 0.3 ? rnd(1, 2.2) : rnd(0.05, 0.6), t + (i / n) * dur);
  src.connect(bq); bq.connect(cg); cg.connect(g); g.connect(master);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}
function tone(delay, dur, f0, f1, peak, type) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const SND = {
  plop: d => tone(d, 0.12, 650, 170, 0.22),
  clink: d => { tone(d, 0.18, 2400, 2100, 0.08, 'triangle'); tone(d + 0.05, 0.12, 1700, 1500, 0.05, 'triangle'); },
  fizz: (d, dur, k = 1) => noise(d, dur, 'highpass', 2600, 5200, 0.6, 0.07 * k, 0.06, 35),
  pop: d => { noise(d, 0.2, 'bandpass', 1800, 380, 1, 0.55, 0.004); tone(d, 0.16, 460, 90, 0.4); },
  bang: d => { noise(d, 1.3, 'lowpass', 3000, 110, 0.5, 1, 0.004); tone(d, 0.7, 120, 32, 0.9); noise(d + 0.05, 1.5, 'highpass', 3000, 2000, 0.5, 0.08, 0.1, 40); },
  whoosh: (d, dur) => { noise(d, 0.6, 'bandpass', 250, 1300, 0.8, 0.3, 0.12); noise(d + 0.2, dur, 'bandpass', 900, 600, 0.6, 0.08, 0.2, 14); },
  hiss: (d, dur) => noise(d, dur, 'highpass', 4200, 6500, 0.6, 0.05, 0.35),
  sizzle: (d, dur) => noise(d, dur, 'bandpass', 3600, 2400, 1.4, 0.14, 0.03, 45),
  crackle: (d, dur) => noise(d, dur, 'highpass', 1600, 3200, 0.7, 0.12, 0.05, 55),
  twinkle: d => [0, 0.12, 0.27].forEach((x, i) => tone(d + x, 0.25, 1900 + i * 350, 2300 + i * 350, 0.035, 'triangle')),
  glug: d => [0, 0.1, 0.22].forEach((x, i) => tone(d + x, 0.09, 300 - i * 40, 160, 0.12)),
};

// ------------------------------------------------------------ runs (one per container that is reacting)
const runs = new Map();
let flash = null, last = 0, frame = 0, redraw = () => {};
const MAX = 900;
const sq = run => Math.max(0.3, Math.sqrt(run.w * run.h) / 100);   // pixels per effect unit
function newRun(o, spec) {
  const S = window.BoardChem.STAMPS[o.kind] || {};
  const run = {
    id: o.id, kind: o.kind, t: 0, end: 0.8, w: Math.abs(o.x2 - o.x1) || 80, h: Math.abs(o.y2 - o.y1) || 90,
    parts: [], em: [], once: [], flames: [], glows: [], fogs: [], chunks: {}, spec,
    lt: o.level != null ? o.level : (S.liquidTop || 0), wet: !!spec.wet, liquid: spec.to || spec.from || WATER_DROP,
    col: null, fill: null, pile: null, pileOut: null, shake: null, mat: null, seen: -1,
  };
  return run;
}
const at = (run, t, fn) => { run.once.push({ t, fn }); upto(run, t + 0.5); };
const emit = (run, t0, dur, rate, fn) => { run.em.push({ t0, t1: t0 + dur, rate, acc: 0, fn }); upto(run, t0 + dur); };
const upto = (run, t) => { run.end = Math.max(run.end, t); };
const add = (run, p) => {
  if (count() > MAX) return null;
  p.age = 0; p.vx = p.vx || 0; p.vy = p.vy || 0; p.r0 = p.r;
  run.parts.push(p); return p;
};
const count = () => { let n = 0; for (const r of runs.values()) n += r.parts.length; return n; };
/** the mouth of the glass in 'out' units (centre of the stamp is 0,0) */
function mouth(run) {
  const g = geo(run.kind), s = sq(run);
  return { x: 0, y: (g.mouth - 50) * run.h / 100 / s, hw: Math.max(3, g.mx * run.w / 100 / s) };
}

// ------------------------------------------------------------ the effects
/** something goes in: a drop of liquid, a lump of solid, or a puff of gas */
function splash(run, t0, label, state) {
  const g = geo(run.kind), col = Rx.colorOf ? Rx.colorOf(label) : {};
  let info = null; try { info = M.speciesInfo(label); } catch { /* unknown: treat as a liquid */ }
  const els = info ? Object.keys(info.counts || {}) : [];
  const salt = !!info && !info.charge && els.length > 1 && els.some(e => M.isMetal(e));   // NaCl, CuSO4, NaOH: crystals
  const solid = state === 's' || salt, gas = GASES.has(label) && !solid;
  const x = 50 + rnd(-8, 8);
  if (gas) {
    at(run, t0, r => { for (let i = 0; i < 6; i++) add(r, { k: 'ink', x: 50 + rnd(-10, 10), y: 12 + rnd(0, 20), vx: rnd(-12, 12), vy: rnd(6, 16), sw: rnd(-2, 2), r: rnd(4, 7), gr: 8, life: 1.6, col: label === 'Cl2' ? '#c0eb75' : '#e7f5ff', a: 0.45 }); });
    return;
  }
  if (solid) {
    let ccol = col.solid;
    if (!ccol && salt) { try { ccol = (M.ions(label) || []).map(io => (Rx.colorOf(io.label || io.text + M.chargeText(io.charge)) || {}).tint).find(Boolean); } catch { /* no ions */ } }
    const ch = { k: 'chunk', x, y: 4, vy: 20, ay: 420, r: rnd(3.2, 4.4), life: 99, col: ccol || (salt ? '#f1f3f5' : '#ced4da'), label, rest: false, seed: rnd(0, 6), crystal: salt };
    run.chunks[label] = ch;
    at(run, t0, r => add(r, ch));
    if (run.wet) SND.plop(t0 + 0.3); else SND.clink(t0 + 0.3);
    return;
  }
  const dropCol = label === 'indicator' ? '#69db7c' : (col.tint || (label === 'H2O' ? WATER_DROP : mixCol(run.liquid, '#ffffff', 0.5)));
  at(run, t0, r => add(r, { k: 'drop', x, y: 4, vy: 30, ay: 520, r: 2.6, life: 3, col: dropCol, to: r.wet ? r.lt : geo(r.kind).bot - 2 }));
  if (run.wet) SND.plop(t0 + 0.3);
}
/** the liquid changes colour: clouds of the new colour spread out from where the drop went in */
function swirl(run, t0, dur, from, to) {
  run.col = { from, to, t0: t0 + 0.3, dur };
  at(run, t0, r => {
    const [a, b] = surfaceSpan(r.kind, r.lt + 6), g = geo(r.kind);
    for (let i = 0; i < 10; i++) {
      const ang = rnd(0, Math.PI);
      add(r, { k: 'ink', x: (a + b) / 2 + rnd(-6, 6), y: Math.min(g.bot - 6, r.lt + rnd(2, 10)), vx: Math.cos(ang) * rnd(8, 20), vy: Math.sin(ang) * rnd(6, 16), sw: rnd(-2.5, 2.5), r: rnd(4, 7), gr: rnd(8, 13), life: dur + rnd(0.2, 0.9), col: to, a: 0.65 });
    }
  });
  upto(run, t0 + dur + 0.8);
}
/** bubbles of gas: from a lump (src) or from all over the bottom */
function bubbles(run, t0, dur, rate, o = {}) {
  emit(run, t0, dur, rate, r => spawnBub(r, o));
}
function spawnBub(r, o = {}) {
  if (!r.wet) return;
  const g = geo(r.kind), ch = o.src ? r.chunks[o.src] : null, [a, b] = surfaceSpan(r.kind, g.bot - 8);
  const live = ch && ch.age != null && ch.r > 0.4;
  const x = live ? ch.x + rnd(-ch.r, ch.r) * 0.25 : rnd(a + 2, b - 2), y = live ? ch.y - ch.r * 0.4 : g.bot - rnd(2, 8);
  const sz = o.size || 1;
  add(r, { k: 'bub', x, y, vy: -rnd(18, 34) * (o.speed || 1), ay: -40 * (o.speed || 1), r: rnd(0.9, 2.2) * sz, gr: 0.9 * sz, wob: rnd(8, 22), wf: rnd(6, 13), ph: rnd(0, 6), life: o.life ? rnd(o.life * 0.5, o.life) : 5 });
}
/** a frothy head of foam on the surface */
function foamHead(run, t0, dur, rate, col = '#ffffff') {
  emit(run, t0, dur, rate, r => {
    if (!r.wet) return;
    const [a, b] = surfaceSpan(r.kind, r.lt);
    add(r, { k: 'foam', x: rnd(a, b), y: r.lt - rnd(-1, 4), vy: -rnd(0, 4), r: rnd(1.6, 3.4), gr: rnd(0, 0.8), life: rnd(1.4, 2.6), col, ph: rnd(0, 6) });
  });
}
/** steam (white) or smoke (any colour) rising out of the mouth */
function puff(run, t0, dur, rate, col, o = {}) {
  emit(run, t0, dur, rate, r => spawnPuff(r, col, o));
}
function spawnPuff(r, col, o = {}) {
  const m = mouth(r), big = o.big || 1;
  add(r, { k: o.kind || 'smoke', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.7, y: m.y + rnd(-2, 2), vx: rnd(-8, 8) + (o.wind || 0), vy: -rnd(18, 34) * (o.speed || 1), ay: -6, dr: 0.6,
    r: rnd(3, 6) * big, gr: rnd(6, 11) * big, life: rnd(1.3, 2.3) * (o.long || 1), col, a: o.a || 0.6 });
}
function steam(run, t0, dur, pow) {
  puff(run, t0, dur, 8 + 8 * pow, '#ffffff', { kind: 'steam', a: 0.45 + 0.15 * pow, big: 0.8 + 0.3 * pow });
  emit(run, t0, dur, 4 + 3 * pow, r => { const m = mouth(r); add(r, { k: 'shim', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.6, y: m.y - 2, vy: -rnd(22, 30), r: rnd(6, 10), life: rnd(0.9, 1.4), ph: rnd(0, 6) }); });
  SND.hiss(t0, dur);
}
function heat(run, t0, dur, pow, col = '#ff6b35') {
  run.glows.push({ t0, dur: dur + 0.6, a: clamp(0.18 + 0.18 * pow, 0, 0.7), col });
  steam(run, t0 + 0.2, dur, pow);
  upto(run, t0 + dur + 1);
}
/** fog filling the inside of the glass (white smoke, chlorine) */
function fog(run, t0, dur, col, a) { run.fogs.push({ t0, dur, col, a }); upto(run, t0 + dur); }
/** a flame at the mouth (or on the burner) */
function flame(run, t0, dur, col, size, o = {}) {
  run.flames.push({ t0, dur, col, size, core: o.core || null, rays: o.rays || null, seed: rnd(0, 9), at: o.at || 'mouth' });
  emit(run, t0 + 0.1, dur * 0.9, 10 * size, r => {
    const m = mouth(r), top = o.at === 'burner' ? burnerTop(r) : m;
    add(r, { k: 'ember', out: 1, x: top.x + rnd(-top.hw, top.hw) * 0.6, y: top.y - rnd(4, 14) * size, vx: rnd(-14, 14), vy: -rnd(30, 70), ay: 20, dr: 1, r: rnd(0.6, 1.3), life: rnd(0.5, 1.1), col: mixCol(col, '#fff3bf', 0.5) });
  });
  upto(run, t0 + dur + 0.3);
  if (!o.quiet) SND.whoosh(t0, dur);
}
const burnerTop = r => { const s = sq(r); return { x: 0, y: (38 - 50) * r.h / 100 / s, hw: 12 * r.w / 100 / s }; };
/** sparks flying out (burning iron wool, explosions) */
function sparks(run, t0, dur, rate, col = '#ffa94d') {
  emit(run, t0, dur, rate, r => {
    const m = mouth(r), a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), v = rnd(60, 160);
    add(r, { k: 'spark', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.5, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 170, dr: 0.8, r: 1, life: rnd(0.35, 0.8), col: Math.random() < 0.5 ? col : '#fff3bf' });
  });
  SND.crackle(t0, dur);
}
/** a solid that won't dissolve: a cloud, then specks that sink and pile up */
function precip(run, t0, col) {
  at(run, t0, r => {
    const [a, b] = surfaceSpan(r.kind, r.lt + 8), g = geo(r.kind);
    for (let i = 0; i < 7; i++) add(r, { k: 'ink', x: (a + b) / 2 + rnd(-12, 12), y: Math.min(g.bot - 8, r.lt + rnd(4, 14)), vx: rnd(-10, 10), vy: rnd(0, 8), sw: rnd(-1.5, 1.5), r: rnd(5, 8), gr: rnd(7, 11), life: rnd(2.2, 3), col, a: 0.75 });
  });
  emit(run, t0 + 0.1, 1.7, 75, r => {
    const g = geo(r.kind), y = rnd(r.lt + 3, (r.lt + g.bot) / 2), [a, b] = surfaceSpan(r.kind, y);
    add(r, { k: 'dot', x: rnd(a + 1, b - 1), y, vy: rnd(2, 8), ay: 16, vmax: 24, r: rnd(0.7, 1.6), wob: rnd(3, 8), wf: rnd(2, 5), ph: rnd(0, 6), life: 6, col });
  });
  run.pile = { col, t0: t0 + 0.8, dur: 2.2 };
  upto(run, t0 + 3.4);
}
/** a bang: flash, fireball, shock ring, sparks, splashes, and the glass shakes */
function boom(run, t0, pow) {
  at(run, t0, r => {
    const m = mouth(r), R = Math.max(r.w, r.h) / sq(r);
    if (!reduced()) { flash = { t: 0, dur: 0.3 + 0.12 * pow, a: Math.min(0.8, 0.3 * pow) }; r.shake = { t0: r.t, dur: 0.55, amp: 2.2 * pow }; }
    add(r, { k: 'ring', out: 1, x: m.x, y: m.y, r: 3, gr: R * 2.4 * pow, life: 0.45, col: '#ffffff' });
    if (pow > 1.4) add(r, { k: 'ring', out: 1, x: m.x, y: m.y, r: 2, gr: R * 1.5 * pow, life: 0.6, col: '#ffe066' });
    for (let i = 0; i < 9 * pow; i++) {
      const a = -Math.PI / 2 + rnd(-1.4, 1.4), v = rnd(30, 110) * pow;
      add(r, { k: 'fire', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.4, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, dr: 3.5, ay: -12, r: rnd(3, 7) * pow, gr: rnd(9, 18), life: rnd(0.6, 1.1) });
    }
    for (let i = 0; i < 16 * pow; i++) {
      const a = rnd(-Math.PI * 1.05, 0.05), v = rnd(90, 230) * Math.sqrt(pow);
      add(r, { k: 'spark', out: 1, x: m.x, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ay: 180, dr: 1.1, r: 1.2, life: rnd(0.35, 0.85), col: Math.random() < 0.5 ? '#ffd43b' : '#ff922b' });
    }
    if (r.wet) for (let i = 0; i < 9 * pow; i++) add(r, { k: 'drop', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.6, y: m.y, vx: rnd(-60, 60), vy: -rnd(50, 130), ay: 320, r: rnd(1.2, 2.6), life: 1.2, col: r.liquid });
  });
  puff(run, t0 + 0.12, 0.9, 10 * pow, '#adb5bd', { big: 1.1 * pow, a: 0.5, long: 1.2 });
  (pow > 1.5 ? SND.bang : SND.pop)(t0);
  upto(run, t0 + 2.2);
}
/** a lump of reactive metal whizzing round on the surface (sodium, potassium) */
function skate(run, t0, dur, label, flameCol) {
  at(run, t0, r => {
    const ch = r.chunks[label], [a, b] = surfaceSpan(r.kind, r.lt);
    const x = ch && ch.age != null ? clamp(ch.x, a + 3, b - 3) : (a + b) / 2;
    if (ch) ch.dead = true;
    r.blob = add(r, { k: 'blob', x, y: r.lt - 0.6, vx: (Math.random() < 0.5 ? -1 : 1) * rnd(40, 60), r: 4.6, life: dur, col: '#dee2e6', fl: flameCol, seed: rnd(0, 9) });
  });
  puff(run, t0 + 0.3, dur, 9, '#ffffff', { kind: 'steam', a: 0.5 });
  SND.sizzle(t0, dur);
}
/** a lump dissolving or being eaten away */
function shrink(run, label, t0, dur, to = 0) {
  at(run, t0, r => { const ch = r.chunks[label]; if (ch) { ch.s0 = r.t; ch.sdur = dur; ch.sto = to; } });
}
/** a lump that was already in the glass (metal waiting for the acid) */
function lumpAt(run, label, col) {
  if (run.chunks[label]) return;
  const g = geo(run.kind), [a, b] = surfaceSpan(run.kind, g.bot - 4);
  const ch = { k: 'chunk', x: rnd(a + 8, b - 8), y: g.bot - 4, r: 4, life: 99, col: col || '#ced4da', label, rest: true, seed: rnd(0, 6) };
  run.chunks[label] = ch;
  at(run, 0, r => add(r, ch));
}
/** a less reactive metal coats the lump (copper on zinc) with a few glints */
function coat(run, label, t0, col) {
  at(run, t0, r => { const ch = r.chunks[label]; if (ch) { ch.coat = col; ch.c0 = r.t; } });
  emit(run, t0 + 0.4, 2, 6, r => {
    const ch = r.chunks[label], g = geo(r.kind);
    const x = ch && ch.age != null ? ch.x + rnd(-6, 6) : rnd(g.x0 + 6, g.x1 - 6), y = ch && ch.age != null ? ch.y + rnd(-5, 3) : g.bot - rnd(2, 6);
    add(r, { k: 'glint', x, y, r: rnd(2, 3.5), life: rnd(0.5, 0.9), col: '#fff9db' });
  });
  SND.twinkle(t0 + 0.6);
}
/** smell: wavy lines curling out of the mouth */
function wisps(run, t0, dur, col) {
  emit(run, t0, dur, 3, r => { const m = mouth(r); add(r, { k: 'wisp', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.5, y: m.y - 3, vx: rnd(-6, 6), vy: -rnd(16, 24), r: rnd(8, 12), life: rnd(1.4, 2), col, ph: rnd(0, 6) }); });
}
/** water droplets mist the inside of the glass (hydrogen burning makes water) */
function condense(run, t0) {
  at(run, t0, r => {
    const g = geo(r.kind);
    for (let i = 0; i < 22; i++) { const y = rnd(6, Math.max(10, (r.wet ? r.lt : g.bot) - 4)), [a, b] = surfaceSpan(r.kind, y); add(r, { k: 'cond', x: Math.random() < 0.5 ? a + rnd(0, 6) : b - rnd(0, 6), y, r: rnd(0.8, 1.7), life: 3.2 + rnd(0, 0.8) }); }
  });
}
/** big foam (elephant's toothpaste): froth fills the glass and spills out of the top */
function toothpaste(run, t0, dur) {
  const col = mixCol(run.liquid, '#ffffff', 0.75);
  emit(run, t0, dur, 60, r => {
    const g = geo(r.kind), [a, b] = surfaceSpan(r.kind, g.bot - 10);
    add(r, { k: 'foam', x: rnd(a, b), y: g.bot - rnd(0, 8), vy: -rnd(30, 60), r: rnd(2.5, 5), gr: 0.6, life: rnd(1.6, 2.6), col, ph: rnd(0, 6), rise: 1 });
  });
  emit(run, t0 + 0.5, dur, 40, r => {
    const m = mouth(r);
    add(r, { k: 'foam', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.6, y: m.y, vx: rnd(-22, 22), vy: -rnd(30, 70), ay: 45, dr: 0.7, r: rnd(3, 6.5), gr: 0.5, life: rnd(1.8, 2.6), col, ph: rnd(0, 6) });
  });
  SND.fizz(t0, dur + 0.5, 1.6);
}

// ------------------------------------------------------------ what each reaction looks like
function effectsFor(run, e, t, spec, said) {
  const R = new Set(e.r), P = e.p.map(x => x[0]), gasP = e.p.filter(x => x[1] === 'g').map(x => x[0]);
  const id = String(e.id), has = (...ls) => ls.every(l => R.has(l)), left = new Set(spec.left || []);
  const solidP = e.p.filter(x => x[1] === 's').map(x => x[0]);
  const m = metalOf(id), mcol = (Rx.colorOf(m) || {}).solid;
  const gone = l => !left.has(l);
  let handledGas = false, handledSolid = false;
  if (/^h\d+$/.test(id)) {   // something breaking down in the burner's heat
    handledGas = handledSolid = true;
    if (gasP.includes('NO2')) { fog(run, t + 0.1, 3.2, '#c2571a', 0.45); puff(run, t + 0.2, 3, 10, '#c2571a', { a: 0.6, big: 1.1 }); SND.crackle(t, 1.8); }
    if (gasP.includes('I2')) { fog(run, t + 0.1, 3.4, '#9c36b5', 0.55); puff(run, t + 0.3, 3, 9, '#9c36b5', { a: 0.5 }); }
    if (gasP.includes('NH3') && gasP.includes('HCl')) { fog(run, t + 0.2, 3, '#f8f9fa', 0.5); puff(run, t + 0.4, 2.8, 12, '#f8f9fa', { a: 0.7, big: 1.2 }); }
    if (gasP.includes('H2O')) { condense(run, t + 0.3); puff(run, t + 0.3, 2.4, 9, '#ffffff', { kind: 'steam', a: 0.5 }); SND.hiss(t + 0.2, 2); }
    if (gasP.includes('CO2')) puff(run, t + 0.2, 2.4, 6, '#f1f3f5', { kind: 'steam', a: 0.3, big: 0.7 });
    if (gasP.includes('O2')) {
      if (run.wet) { bubbles(run, t + 0.1, 2.6, 40); SND.fizz(t + 0.1, 2.6, 0.7); }
      else { sparks(run, t + 0.1, 1.6, 12, R.has('KMnO4') ? '#e599f7' : '#ffd8a8'); }
    }
    if (P.includes('C')) puff(run, t + 0.4, 2.8, 10, '#343a40', { a: 0.55, big: 1.1 });
    return;
  }
  if (id === 'dry') {   // boiled dry: crystals glint as they form
    emit(run, t + 0.2, 2, 9, r => { const g = geo(r.kind), [a, b] = surfaceSpan(r.kind, g.bot - 4); add(r, { k: 'glint', x: rnd(a + 2, b - 2), y: g.bot - rnd(1, 9), r: rnd(1.6, 3), life: rnd(0.5, 0.9), col: '#ffffff' }); });
    SND.twinkle(t + 0.4);
    return;
  }
  if (id.startsWith('water:')) {
    handledGas = true;
    if (m === 'K' || m === 'Na' || m === 'Li') {
      const dur = { K: 1.7, Na: 2.6, Li: 3.4 }[m];
      skate(run, t + 0.1, dur, m, m === 'Li' ? null : FLAME[m][0]);
      if (m === 'K') boom(run, t + dur + 0.05, 1.1);
      if (m === 'Na') boom(run, t + dur + 0.05, 0.7);
      heat(run, t + 0.3, dur, m === 'Li' ? 0.5 : 1);
    } else {
      lumpAt(run, m, mcol);
      bubbles(run, t + 0.1, 3, 40, { src: m });
      shrink(run, m, t + 0.2, 3);
      fog(run, t + 0.5, 3, '#f1f3f5', 0.3);   // a little milky (the hydroxide only partly dissolves)
      heat(run, t + 0.4, 2.4, 0.5);
      SND.fizz(t, 3);
    }
  } else if (has('H2', 'O2')) {
    flame(run, t + 0.05, 0.35, '#a5d8ff', 0.8, { quiet: true });
    boom(run, t + 0.1, 1.3);
    condense(run, t + 0.4);
  } else if (has('H2', 'Cl2')) {
    boom(run, t + 0.1, 2.1);
    fog(run, t + 0.2, 1.6, '#f8f9fa', 0.35);
  } else if (has('Mg', 'O2')) {
    if (!reduced()) at(run, t + 0.1, () => { flash = { t: 0, dur: 0.9, a: 0.55 }; });
    flame(run, t + 0.1, 2.6, '#fffdf2', 1.4, { core: '#ffffff', rays: '#ffd43b' });
    run.glows.push({ t0: t + 0.1, dur: 2.8, a: 0.6, col: '#fff9db' });
    puff(run, t + 0.6, 2.4, 14, '#f8f9fa', { big: 1.2, a: 0.7 });
    SND.crackle(t + 0.1, 2.4);
    handledSolid = true;
  } else if (has('C', 'O2')) {
    flame(run, t + 0.1, 2.6, '#ff922b', 1.1, { core: '#ffe066' });
    puff(run, t + 0.8, 2.4, 9, '#868e96', { big: 1.1, a: 0.55 });
    SND.crackle(t + 0.1, 2.5);
  } else if (has('S', 'O2')) {
    flame(run, t + 0.1, 3, '#4c6ef5', 1, { core: '#91a7ff' });
    wisps(run, t + 0.8, 2.6, '#c0a000');
  } else if (has('Fe', 'O2')) {
    sparks(run, t + 0.1, 2.6, 45);
    run.glows.push({ t0: t + 0.1, dur: 2.8, a: 0.45, col: '#ff922b' });
    handledSolid = true;
  } else if (has('Cu', 'O2')) {
    run.glows.push({ t0: t + 0.1, dur: 2.4, a: 0.4, col: '#ff6b35' });
    flame(run, t + 0.2, 2, FLAME.Cu[0], 0.7);
  } else if (has('Na', 'O2')) {
    flame(run, t + 0.1, 2.5, FLAME.Na[0], 1.1, { core: '#fff3bf' });
    puff(run, t + 0.7, 2, 9, '#f8f9fa', { a: 0.6 });
  } else if (has('Na', 'Cl2')) {
    if (!reduced()) at(run, t + 0.1, () => { flash = { t: 0, dur: 0.4, a: 0.3 }; });
    flame(run, t + 0.1, 2.4, FLAME.Na[0], 1.1, { core: '#fff3bf' });
    fog(run, t + 0.4, 3, '#f8f9fa', 0.7);
    puff(run, t + 0.5, 2.6, 14, '#f8f9fa', { big: 1.2, a: 0.7 });
    handledSolid = true;
  } else if (has('Fe', 'S')) {
    run.glows.push({ t0: t + 0.1, dur: 3, a: 0.65, col: '#ff6b35' });
    puff(run, t + 0.6, 2.4, 6, '#ffe066', { a: 0.4 });
    SND.crackle(t + 0.1, 2.6);
  } else if (has('NH3', 'HCl')) {
    fog(run, t + 0.1, 3.4, '#f8f9fa', 0.75);
    puff(run, t + 0.3, 3, 16, '#f8f9fa', { big: 1.3, a: 0.75, long: 1.3 });
    SND.hiss(t, 2);
    handledSolid = true;
  } else if (has('H2O2', 'MnO2')) {
    toothpaste(run, t + 0.1, 2.8);
    heat(run, t + 0.4, 2.6, 0.6);
    handledGas = true;
  } else if (has('H2SO4', 'H2O')) {
    heat(run, t + 0.1, 2.4, 1.6);
  } else if (id.startsWith('burn:')) {
    flame(run, t + 0.1, 3, '#ff922b', 1.25, { core: '#4dabf7' });
    puff(run, t + 1, 2.4, 8, '#868e96', { big: 1.1, a: 0.45 });
    steam(run, t + 0.4, 2.6, 0.5);
    handledGas = true;
  } else if (id.startsWith('ox:')) {
    heat(run, t + 0.2, 2.6, 1);
    fog(run, t + 0.3, 2.6, '#f8f9fa', 0.3);
  } else if (id.startsWith('acid:') || id.startsWith('dacid:')) {
    handledGas = true;
    const fast = ['K', 'Na', 'Li', 'Ba', 'Sr', 'Ca', 'Mg'].includes(m), mid = ['Al', 'Zn', 'Cr'].includes(m);
    lumpAt(run, m, mcol);
    const rate = fast ? 70 : mid ? 38 : 14, dur = fast ? 2.6 : 3.4;
    bubbles(run, t + 0.1, dur, rate, { src: m, speed: fast ? 1.3 : 1 });
    if (gone(m)) shrink(run, m, t + 0.2, dur);
    if (fast) { heat(run, t + 0.4, dur, 0.7); foamHead(run, t + 0.4, dur, 18); }
    SND.fizz(t + 0.1, dur, fast ? 1.3 : 0.6);
  } else if (id.startsWith('disp:')) {
    const out = solidP[0] || P.find(l => !/\^/.test(l));
    lumpAt(run, m, mcol);
    coat(run, m, t + 0.3, (Rx.colorOf(out) || {}).solid || '#c26b2e');
    if (gone(m)) shrink(run, m, t + 0.6, 3, 0.55);
    handledSolid = true;
  } else if (id.startsWith('eat:')) {
    run.pileOut = { t0: t + 0.2, dur: 2.6 };
    emit(run, t + 0.2, 2.4, 22, r => { const g = geo(r.kind), [a, b] = surfaceSpan(r.kind, g.bot - 4); add(r, { k: 'dot', x: rnd(a, b), y: g.bot - rnd(1, 6), vy: -rnd(6, 14), r: rnd(0.6, 1.3), life: 1.2, col: spec.sFrom || '#f8f9fa', fade: 1 }); });
  } else if (id.startsWith('dis:')) {
    const what = e.r[0], ch = run.chunks[what], tint = e.p.map(x => (Rx.colorOf(x[0]) || {}).tint).find(Boolean);
    if (ch) {
      shrink(run, what, t + 0.15, 1.6);
      if (tint) emit(run, t + 0.15, 1.5, 14, r => { const c = r.chunks[what]; if (c && c.age != null && c.r > 0.5) add(r, { k: 'ink', x: c.x + rnd(-2, 2), y: c.y - 1, vx: rnd(-6, 6), vy: -rnd(2, 10), sw: rnd(-2, 2), r: rnd(2, 4), gr: 6, life: rnd(1.2, 2), col: tint, a: 0.6 }); });
    }
  } else if (/neutrali|acid \+ base/i.test(e.note || '')) {
    heat(run, t + 0.2, 1.8, 0.6);
  } else if (R.has('H2O') && /strong acid|weak acid|weak base|carbonic/i.test(e.note || '')) {
    // dissolving acids: shimmering streaks where the liquids mix
    emit(run, t + 0.1, 0.9, 10, r => { const [a, b] = surfaceSpan(r.kind, r.lt + 6); add(r, { k: 'ink', x: rnd(a + 6, b - 6), y: r.lt + rnd(2, 10), vx: rnd(-6, 6), vy: rnd(4, 12), sw: rnd(-3, 3), r: rnd(2, 4), gr: 5, life: 1.3, col: '#ffffff', a: 0.35 }); });
  } else if (has('Cl2', 'H2O')) {
    fog(run, t + 0.1, 1.6, '#c0eb75', 0.35);
  }
  // gases given off
  if (!handledGas) for (const g of gasP) {
    if (said.has('gas:' + g)) continue;
    said.add('gas:' + g);
    if (g === 'CO2') {
      bubbles(run, t + 0.1, 2.8, 95, { speed: 1.4, size: 0.8 });
      foamHead(run, t + 0.3, 2.6, 30);
      if (run.wet) puff(run, t + 0.4, 2.2, 6, '#f1f3f5', { kind: 'steam', a: 0.3, big: 0.7 });
      SND.fizz(t + 0.1, 2.8, 1.4);
    } else if (g === 'NH3') {
      bubbles(run, t + 0.1, 2, 18);
      wisps(run, t + 0.4, 2.4, '#82c91e');
    } else if (g === 'Cl2') {
      fog(run, t + 0.1, 2.4, '#c0eb75', 0.45);
    } else {
      bubbles(run, t + 0.1, 2.4, 30);
      SND.fizz(t + 0.1, 2.4, 0.6);
    }
  }
  // solids that come out of the liquid
  if (!handledSolid && run.wet) for (const s of solidP) {
    if (said.has('ppt:' + s)) continue;
    said.add('ppt:' + s);
    precip(run, t + 0.15, (Rx.colorOf(s) || {}).solid || '#e9ecef');
  }
}

// ------------------------------------------------------------ starting effects
/** what to keep on the container so the reaction can be played again */
function record(r, before, c, added, heated) {
  const lab = (c.fill && c.fill !== 'none') ? c.liquid : null;
  return {
    ev: (r.events || []).map(e => ({ id: e.id, r: e.r.map(t => t.label), p: e.p.map(t => [t.label, t.state || '']), note: e.note || '' })),
    add: added.map(a => [a.label, a.state || '']),
    from: before.liquid || null, to: lab, sFrom: before.solid || null, sTo: c.solid || null,
    wet: !!(r.water || before.wet), left: (c.contents || []).map(x => x.label), heat: !!heated,
  };
}
function play(o, spec) {
  if (!prefs.on || !o || !spec) return;
  const run = newRun(o, spec);
  runs.set(o.id, run);
  const add0 = spec.add || [];
  add0.forEach(([label, state], i) => splash(run, i * 0.14, label, state));
  const t = add0.length ? 0.4 + (add0.length - 1) * 0.14 : 0.05;
  const made = !spec.from && spec.to && (spec.ev || []).length && !(spec.add || []).some(a => a[0] === 'H2O');
  if (!spec.from && spec.to) { const f0 = made ? t + 0.6 : 0.05; run.fill = { t0: f0, dur: made ? 1.4 : 0.8 }; if (!made) SND.glug(0.05); }
  if (spec.from && spec.to && spec.from !== spec.to) swirl(run, t, 1.7, spec.from, spec.to);
  if (spec.heat && spec.sFrom && spec.sTo && spec.sFrom !== spec.sTo) run.solidX = { from: spec.sFrom, to: spec.sTo, t0: t + 0.3, dur: 2.4 };   // the solid changes colour
  else if (spec.sFrom && spec.sFrom !== spec.sTo && !run.pileOut) run.pileOut = { t0: t + 0.2, dur: 2.2 };
  const said = new Set();
  (spec.ev || []).forEach((e, i) => effectsFor(run, e, t + i * 0.35, spec, said));
  if (spec.sTo && spec.sTo !== spec.sFrom && !run.pile && !run.solidX) run.pile = { col: spec.sTo, t0: t + 0.3, dur: 1.6 };
  upto(run, t + 1);
  last = performance.now();
  redraw();
}
/** just a colour change (indicator in, out) */
function swirlOnly(o, from) {
  if (!o.liquid || from === o.liquid) return;
  play(o, { ev: [], add: [['indicator', '']], from: from || null, to: o.liquid, sFrom: o.solid || null, sTo: o.solid || null, wet: true });
}
/** flame test: a metal compound held in the burner flame colours it */
function flameTest(o, label) {
  let info; try { info = M.speciesInfo(label); } catch { return null; }
  const el = Object.keys(info.counts || {}).find(e => FLAME[e]);
  if (!el) return null;
  if (prefs.on) {
    const run = newRun(o, { ev: [], wet: false });
    runs.set(o.id, run);
    flame(run, 0.05, 3.2, FLAME[el][0], 1, { at: 'burner', core: el === 'Mg' ? '#ffffff' : null, rays: el === 'Mg' ? '#ffd43b' : null });
    if (el === 'Fe') sparks(run, 0.1, 2.6, 25);
    SND.crackle(0.05, 2.6);
    last = performance.now(); redraw();
  }
  return { el, color: FLAME[el][0], word: FLAME[el][1] };
}
function clear() { runs.clear(); flash = null; redraw(); }

/** called every frame while a burner heats this container: st = { T, wet, boil, level, k (how much heat 0..1) } */
function heatUp(o, st, dt) {
  if (!prefs.on) return;
  let run = runs.get(o.id);
  if (!run || run.kind !== o.kind) { run = newRun(o, { ev: [], wet: st.wet }); runs.set(o.id, run); last = performance.now(); }
  run.wet = st.wet;
  if (st.wet && st.level != null) { run.lt = st.level; run.liquid = o.liquid || run.liquid; }
  run.end = Math.max(run.end, run.t + 0.8);
  run.heatAt = run.t; run.heatT = st.T; run.heatK = st.k;
  const T = st.T, k = st.k;
  const n = rate => { const x = Math.max(0, rate) * dt; return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); };
  if (st.wet) {
    for (let i = n(5 * k * clamp((T - 35) / 65, 0, 1)); i--;) {   // shimmering hot streaks rising
      const g = geo(o.kind), [a, b] = surfaceSpan(o.kind, g.bot - 6);
      add(run, { k: 'ink', x: rnd(a + 4, b - 4), y: g.bot - rnd(2, 10), vx: rnd(-3, 3), vy: -rnd(8, 16), sw: rnd(-2, 2), r: rnd(2, 3.5), gr: 4, life: 1.4, col: '#ffffff', a: 0.3 });
    }
    if (st.boil) {
      for (let i = n(55 * k); i--;) spawnBub(run, { size: rnd(1.2, 2), speed: 1.4 });
      for (let i = n(12 * k); i--;) { const [a, b] = surfaceSpan(o.kind, run.lt); add(run, { k: 'ripple', x: rnd(a + 3, b - 3), y: run.lt, r: 1, gr: 18, life: 0.5, col: '#ffffff' }); }
      for (let i = n(11 * k); i--;) spawnPuff(run, '#ffffff', { kind: 'steam', a: 0.5, big: 1 });
      if (run.t - (run.boilSnd || -9) > 1.2) { run.boilSnd = run.t; noise(0, 1.4, 'bandpass', 700, 420, 1.2, 0.05 * k, 0.25, 26); }
    } else if (T > 65) {
      for (let i = n(30 * k * (T - 65) / 35); i--;) spawnBub(run, { size: 0.55, speed: 0.6, life: 1.6 });   // tiny bubbles that collapse before the top
      if (T > 85) for (let i = n(3 * k); i--;) spawnPuff(run, '#ffffff', { kind: 'steam', a: 0.25, big: 0.6 });
    }
  } else if (T > 120) {
    for (let i = n(3 + 4 * k); i--;) { const m = mouth(run); add(run, { k: 'shim', out: 1, x: m.x + rnd(-m.hw, m.hw) * 0.6, y: m.y - 2, vy: -rnd(22, 30), r: rnd(6, 10), life: rnd(0.9, 1.4), ph: rnd(0, 6) }); }
  }
  redraw();
}

// ------------------------------------------------------------ every frame
function tick(now) {
  frame++;
  if (!runs.size && !flash) { last = now; return; }
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (flash) { flash.t += dt; if (flash.t > flash.dur) flash = null; }
  for (const [id, run] of runs) {
    run.t += dt;
    for (const ev of run.once) if (!ev.done && run.t >= ev.t) { ev.done = true; ev.fn(run); }
    for (const em of run.em) {
      if (run.t < em.t0 || run.t > em.t1) continue;
      em.acc += em.rate * dt;
      while (em.acc >= 1) { em.acc -= 1; em.fn(run, (run.t - em.t0) / (em.t1 - em.t0)); }
    }
    step(run, dt);
    if ((run.t > run.end && !run.parts.some(p => p.k !== 'chunk')) || run.t > run.end + 4) runs.delete(id);
  }
}
function step(run, dt) {
  const g = geo(run.kind), keep = [];
  for (const p of run.parts) {
    p.age += dt;
    if (p.dead || p.age >= p.life) continue;
    if (p.ay) p.vy += p.ay * dt;
    if (p.dr) { const f = Math.exp(-p.dr * dt); p.vx *= f; p.vy *= f; }
    if (p.vmax && p.vy > p.vmax) p.vy = p.vmax;
    if (p.sw) { const a = p.sw * dt, c = Math.cos(a), s = Math.sin(a), vx = p.vx; p.vx = vx * c - p.vy * s; p.vy = vx * s + p.vy * c; p.vx *= 0.985; p.vy *= 0.985; }
    p.x += p.vx * dt + (p.wob ? Math.sin(p.age * p.wf + p.ph) * p.wob * dt : 0);
    p.y += p.vy * dt;
    if (p.gr) p.r += p.gr * dt;
    if (p.k === 'bub' && p.y <= run.lt) {   // pops at the surface
      if (Math.random() < 0.35) add(run, { k: 'spray', x: p.x, y: run.lt - 1, vx: rnd(-10, 10), vy: -rnd(20, 45), ay: 160, r: rnd(0.5, 1), life: 0.5 });
      continue;
    }
    if (p.k === 'drop' && !p.out && p.y >= p.to) {   // lands: ripple + splash
      if (run.wet) {
        add(run, { k: 'ripple', x: p.x, y: run.lt, r: 1, gr: 30, life: 0.6, col: p.col });
        for (let i = 0; i < 4; i++) add(run, { k: 'spray', x: p.x, y: run.lt - 1, vx: rnd(-18, 18), vy: -rnd(25, 50), ay: 200, r: rnd(0.6, 1.1), life: 0.5, col: p.col });
        if (p.col !== WATER_DROP && rgb(p.col)) add(run, { k: 'ink', x: p.x, y: run.lt + 3, vx: rnd(-4, 4), vy: 8, sw: rnd(-2, 2), r: 3, gr: 6, life: 1.1, col: p.col, a: 0.5 });
      }
      continue;
    }
    if (p.k === 'chunk') {
      if (!p.rest) {
        if (run.wet && p.y > run.lt) { if (!p.wetted) { p.wetted = true; p.vy *= 0.25; } if (p.vy > 55) p.vy = 55; }
        if (p.y >= g.bot - p.r * 0.8) { p.y = g.bot - p.r * 0.8; p.vy = 0; p.ay = 0; p.rest = true; }
      }
      if (p.s0 != null) { const k = smooth((run.t - p.s0) / p.sdur); p.r = p.r0 * (1 - k * (1 - p.sto)); if (p.r < 0.25) continue; }
    }
    if (p.k === 'dot' && !p.fade && p.y >= g.bot - 2 - pileH(run) * 13) continue;   // settles on the pile
    if (p.k === 'blob') {
      const [a, b] = surfaceSpan(run.kind, run.lt);
      p.vx += rnd(-160, 160) * dt;
      const sp = Math.abs(p.vx); if (sp < 30 || sp > 75) p.vx = Math.sign(p.vx || 1) * clamp(sp, 30, 75);
      if (p.x < a + p.r) { p.x = a + p.r; p.vx = Math.abs(p.vx); }
      if (p.x > b - p.r) { p.x = b - p.r; p.vx = -Math.abs(p.vx); }
      p.r = Math.max(0.6, p.r0 * (1 - 0.8 * p.age / p.life));
      if (Math.random() < dt * 45) add(run, { k: 'spray', x: p.x + rnd(-2, 2), y: run.lt - 1, vx: rnd(-22, 22), vy: -rnd(10, 35), ay: 160, r: rnd(0.4, 0.9), life: 0.45 });
      if (Math.random() < dt * 30) add(run, { k: 'ripple', x: p.x, y: run.lt, r: 1, gr: 14, life: 0.4, col: '#ffffff' });
    }
    keep.push(p);
  }
  run.parts = keep;
}
const pileH = run => (run.pile ? smooth((run.t - run.pile.t0) / run.pile.dur) : 0);

// ------------------------------------------------------------ drawing
/** the container as it should look right now (colour fading, filling up, shaking) */
function view(o) {
  const run = runs.get(o.id);
  if (!run || run.kind !== o.kind) return o;
  const v = Object.assign({}, o);
  if (run.col) v.liquid = mixCol(run.col.from, run.col.to, smooth((run.t - run.col.t0) / run.col.dur));
  if (run.fill) { const g = geo(o.kind); v.level = g.bot - (g.bot - run.lt) * smooth((run.t - run.fill.t0) / run.fill.dur); }
  if (run.spec.sFrom !== run.spec.sTo || run.pile || run.pileOut || run.solidX) v.solid = null;   // drawn by the effect instead
  if (run.t < run.end - 0.4) v.gas = false;
  if (run.shake) {
    const k = (run.t - run.shake.t0) / run.shake.dur;
    if (k >= 0 && k < 1) { const a = run.shake.amp * (1 - k) * (1 - k), dx = Math.sin(run.t * 95) * a, dy = Math.cos(run.t * 71) * a * 0.6; v.x1 += dx; v.x2 += dx; v.y1 += dy; v.y2 += dy; }
  }
  return v;
}
/** called by drawStamp: 'in' draws inside the glass now, 'out' remembers where the glass is for drawTop */
function hook(c, layer, w, h, S, o) {
  const run = runs.get(o.id);
  if (!run) return;
  run.w = w; run.h = h;
  if (layer === 'in') drawIn(c, run, w, h);
  else { run.mat = c.getTransform(); run.seen = frame; }
}
function solidLayer(c, w, h, col, k) {
  if (k <= 0.01) return;
  const hh = h * 0.13 * k, top = h / 2 - hh;
  c.fillStyle = col; c.fillRect(-w / 2, top, w, hh + 1);
  c.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 0; i < 14; i++) c.fillRect(-w / 2 + w * ((i * 37) % 100) / 100, top + hh * ((i * 53) % 100) / 100, Math.max(1, w * 0.02), Math.max(1, w * 0.02));
}
function drawIn(c, run, w, h) {
  const s = sq(run), X = x => -w / 2 + x * w / 100, Y = y => -h / 2 + y * h / 100, t = run.t;
  for (const gl of run.glows) {   // heat glow from the bottom
    const k = env((t - gl.t0) / gl.dur, 0.15, 0.35);
    if (k <= 0) continue;
    const top = run.wet ? Y(run.lt) : -h / 2;
    const gr = c.createLinearGradient(0, h / 2, 0, top);
    gr.addColorStop(0, rgba(gl.col, gl.a * k * (0.85 + 0.15 * Math.sin(t * 11))));
    gr.addColorStop(1, rgba(gl.col, 0));
    c.fillStyle = gr; c.fillRect(-w / 2, top, w, h / 2 - top);
  }
  if (run.solidX) solidLayer(c, w, h, mixCol(run.solidX.from, run.solidX.to, smooth((t - run.solidX.t0) / run.solidX.dur)), 1);
  if (run.heatAt != null && t - run.heatAt < 0.3) {   // the flame underneath
    const hot = run.wet ? 0.12 : clamp((run.heatT - 100) / 400, 0.08, 0.45), top = run.wet ? Y(run.lt) : -h / 2;
    const gr = c.createLinearGradient(0, h / 2, 0, h / 2 - h * 0.35);
    gr.addColorStop(0, rgba(run.wet ? '#ff922b' : '#f03e3e', hot * (run.heatK || 1) * (0.85 + 0.15 * Math.sin(t * 13))));
    gr.addColorStop(1, rgba('#ff922b', 0));
    c.fillStyle = gr; c.fillRect(-w / 2, Math.max(top, h / 2 - h * 0.35), w, h);
  }
  if (run.pileOut && run.spec.sFrom) solidLayer(c, w, h, run.spec.sFrom, 1 - smooth((t - run.pileOut.t0) / run.pileOut.dur));
  if (run.pile) solidLayer(c, w, h, run.pile.col, pileH(run));
  else if (run.spec.sFrom && run.spec.sFrom === run.spec.sTo && run.pileOut) solidLayer(c, w, h, run.spec.sFrom, 1);
  for (const p of run.parts) if (!p.out) drawPart(c, p, run, X(p.x), Y(p.y), s);
  for (const f of run.fogs) {
    const k = env((t - f.t0) / f.dur, 0.25, 0.4);
    if (k > 0) { c.fillStyle = rgba(f.col, f.a * k); c.fillRect(-w / 2, -h / 2, w, h); }
  }
}
function drawPart(c, p, run, x, y, s) {
  const k = p.age / p.life, r = Math.max(0.2, p.r * s);
  switch (p.k) {
    case 'bub': {
      c.strokeStyle = 'rgba(25,60,95,0.6)'; c.lineWidth = Math.max(0.7, s * 0.6);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'spray': c.fillStyle = rgba(p.col || '#ffffff', 0.85 * (1 - k)); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); break;
    case 'ripple': c.strokeStyle = rgba(mixCol(p.col || '#ffffff', '#ffffff', 0.4), 0.8 * (1 - k)); c.lineWidth = Math.max(0.7, s * 0.7); c.beginPath(); c.ellipse(x, y, r, r * 0.22, 0, 0, Math.PI * 2); c.stroke(); break;
    case 'drop': {
      c.fillStyle = p.col; c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = Math.max(0.6, s * 0.5);
      c.beginPath(); c.moveTo(x, y - r * 1.8); c.quadraticCurveTo(x + r * 1.1, y - r * 0.2, x, y + r); c.quadraticCurveTo(x - r * 1.1, y - r * 0.2, x, y - r * 1.8); c.fill(); c.stroke();
      break;
    }
    case 'chunk': {
      c.save(); c.translate(x, y); c.rotate(p.crystal ? p.seed * 0.1 - 0.3 : p.seed);
      c.fillStyle = p.col; c.strokeStyle = 'rgba(20,20,20,0.75)'; c.lineWidth = Math.max(0.8, s * 0.8);
      c.beginPath();
      if (p.crystal) { c.rect(-r, -r * 0.8, r * 2, r * 1.6); c.moveTo(-r, -r * 0.8); c.lineTo(-r * 0.5, -r * 1.2); c.lineTo(r * 1.5, -r * 1.2); c.lineTo(r, -r * 0.8); }
      else for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, rr = r * (0.8 + 0.25 * Math.sin(p.seed * 3 + i * 2.1)); c.lineTo(Math.cos(a) * rr * 1.25, Math.sin(a) * rr * 0.85); }
      c.closePath(); c.fill();
      if (p.coat) { c.fillStyle = rgba(p.coat, smooth((run.t - p.c0) / 1.6) * 0.9); c.fill(); }
      c.stroke(); c.restore();
      break;
    }
    case 'ink': {
      const a = (p.a || 0.5) * Math.min(1, k * 8) * (1 - k);
      const gr = c.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rgba(p.col, a)); gr.addColorStop(0.6, rgba(p.col, a * 0.6)); gr.addColorStop(1, rgba(p.col, 0));
      c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'dot': c.fillStyle = p.fade ? rgba(p.col, 1 - k) : p.col; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 0.5; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); if (!p.fade) c.stroke(); break;
    case 'foam': {
      const a = Math.min(1, k * 6) * (k > 0.7 ? (1 - k) / 0.3 : 1), rr = r * (1 + 0.08 * Math.sin(run.t * 9 + p.ph));
      c.fillStyle = rgba(p.col, 0.95 * a); c.strokeStyle = `rgba(120,130,140,${(0.55 * a).toFixed(3)})`; c.lineWidth = Math.max(0.6, s * 0.5);
      c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fill(); c.stroke();
      break;
    }
    case 'glint': {
      const a = Math.sin(k * Math.PI), rr = r * (0.4 + a);
      c.strokeStyle = rgba(p.col, a); c.lineWidth = Math.max(0.8, s * 0.7);
      c.beginPath(); c.moveTo(x - rr, y); c.lineTo(x + rr, y); c.moveTo(x, y - rr); c.lineTo(x, y + rr); c.stroke();
      c.fillStyle = rgba('#ffffff', a); c.beginPath(); c.arc(x, y, rr * 0.25, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'cond': c.strokeStyle = `rgba(80,120,160,${(0.6 * Math.min(1, k * 5) * Math.min(1, (1 - k) * 4)).toFixed(3)})`; c.lineWidth = 0.7; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); break;
    case 'blob': {   // reactive metal on the water: a shiny ball, maybe on fire
      if (p.fl) {
        const fh = (9 + 4 * Math.sin(run.t * 23 + p.seed)) * s + r * 1.8;
        const g = c.createRadialGradient(x, y - fh * 0.4, 0, x, y - fh * 0.4, fh * 1.3);
        g.addColorStop(0, rgba(p.fl, 0.45)); g.addColorStop(1, rgba(p.fl, 0));
        c.fillStyle = g; c.beginPath(); c.arc(x, y - fh * 0.4, fh * 1.3, 0, Math.PI * 2); c.fill();
        flameShape(c, x, y - r * 0.4, r * 2, fh, run.t, p.seed); c.fillStyle = rgba(p.fl, 0.9); c.fill();
        flameShape(c, x, y - r * 0.4, r * 1.1, fh * 0.55, run.t, p.seed + 2); c.fillStyle = rgba(mixCol(p.fl, '#ffffff', 0.6), 0.95); c.fill();
      }
      c.fillStyle = p.col; c.strokeStyle = 'rgba(20,20,20,0.8)'; c.lineWidth = Math.max(0.7, s * 0.7);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'steam': {   // soft white puff with a faint grey edge so it shows on a white board
      const a = (p.a || 0.5) * Math.min(1, k * 5) * (1 - k);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(p.col, a)); g.addColorStop(0.7, rgba(mixCol(p.col, '#adb5bd', 0.35), a * 0.7)); g.addColorStop(1, rgba('#adb5bd', 0));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      c.strokeStyle = `rgba(134,142,150,${(0.3 * a).toFixed(3)})`; c.lineWidth = Math.max(0.6, s * 0.5); c.beginPath(); c.arc(x, y, r * 0.8, 0, Math.PI * 2); c.stroke();
      break;
    }
    case 'smoke': {
      const a = (p.a || 0.6) * Math.min(1, k * 5) * (1 - k);
      c.fillStyle = rgba(p.col, a); c.strokeStyle = `rgba(60,60,60,${(0.45 * a).toFixed(3)})`; c.lineWidth = Math.max(0.6, s * 0.6);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      break;
    }
    case 'shim': {
      c.strokeStyle = `rgba(150,150,150,${(0.35 * Math.sin(k * Math.PI)).toFixed(3)})`; c.lineWidth = Math.max(0.6, s * 0.5);
      c.beginPath();
      for (let i = 0; i <= 8; i++) { const yy = y + (i - 4) * r * s * 0.15, xx = x + Math.sin(i * 1.2 + run.t * 9 + p.ph) * 2 * s; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }
      c.stroke();
      break;
    }
    case 'wisp': {
      c.strokeStyle = rgba(p.col, 0.6 * Math.sin(k * Math.PI)); c.lineWidth = Math.max(0.8, s * 0.9); c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i <= 10; i++) { const yy = y + (i - 5) * r * s * 0.18, xx = x + Math.sin(i * 0.9 + run.t * 4 + p.ph) * 3 * s * (1 + k); i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }
      c.stroke();
      break;
    }
    case 'ember': c.fillStyle = rgba(p.col, 1 - k); c.beginPath(); c.arc(x, y, Math.max(0.6, r), 0, Math.PI * 2); c.fill(); break;
    case 'spark': {
      c.strokeStyle = rgba(p.col, 1 - k * k); c.lineWidth = Math.max(0.8, s * 0.9); c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - p.vx * 0.035 * s, y - p.vy * 0.035 * s); c.stroke();
      break;
    }
    case 'fire': {
      const col = k < 0.25 ? mixCol('#fff3bf', '#ffd43b', k / 0.25) : k < 0.55 ? mixCol('#ffd43b', '#ff6b35', (k - 0.25) / 0.3) : mixCol('#ff6b35', '#868e96', (k - 0.55) / 0.45);
      c.fillStyle = rgba(col, 0.9 * (1 - k * k)); c.strokeStyle = `rgba(80,40,20,${(0.3 * (1 - k)).toFixed(3)})`; c.lineWidth = Math.max(0.6, s * 0.6);
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      break;
    }
    case 'ring': c.strokeStyle = rgba(p.col, 0.8 * (1 - k)); c.lineWidth = Math.max(1, s * 2.5 * (1 - k)); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); break;
  }
}
function flameShape(c, cx, by, bw, fh, t, seed) {
  const wob = Math.sin(t * 17 + seed) * 0.1 + Math.sin(t * 31 + seed * 2) * 0.06;
  c.beginPath(); c.moveTo(cx - bw / 2, by);
  c.quadraticCurveTo(cx - bw * 0.62, by - fh * 0.5, cx + fh * wob, by - fh);
  c.quadraticCurveTo(cx + bw * 0.62, by - fh * 0.5, cx + bw / 2, by);
  c.quadraticCurveTo(cx, by + bw * 0.18, cx - bw / 2, by); c.closePath();
}
function drawFlame(c, run, f, s) {
  const k = (run.t - f.t0) / f.dur;
  if (k < 0 || k > 1) return;
  const grow = Math.min(1, k / 0.12) * (k > 0.8 ? (1 - k) / 0.2 : 1);
  let bx, by, bw;
  if (f.at === 'burner') { const b = burnerTop(run); bx = b.x * s; by = b.y * s; bw = run.w * 0.5; }
  else { const m = mouth(run); bx = m.x * s; by = m.y * s; bw = Math.min(m.hw * 2 * s, Math.max(run.w, run.h) * 0.5); }
  const fh = (f.at === 'burner' ? run.h * 0.5 : Math.max(bw * 1.3, 26 * s)) * f.size * grow * (0.92 + 0.08 * Math.sin(run.t * 13 + f.seed));
  if (fh < 1) return;
  if (f.rays) {   // dazzling: a halo and light rays
    const cx = bx, cy = by - fh * 0.45, R = fh * 1.6;
    const hg = c.createRadialGradient(cx, cy, 0, cx, cy, R);
    hg.addColorStop(0, rgba(f.rays, 0.55 * grow)); hg.addColorStop(1, rgba(f.rays, 0));
    c.fillStyle = hg; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    c.strokeStyle = rgba(f.rays, 0.9 * grow); c.lineWidth = Math.max(1.2, s * 1.4); c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + run.t * 0.6, r0 = fh * (0.7 + 0.08 * Math.sin(run.t * 20 + i)), r1 = r0 + fh * (0.35 + 0.2 * Math.sin(run.t * 13 + i * 2)); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); }
    c.stroke();
  }
  const g = c.createRadialGradient(bx, by - fh * 0.45, 0, bx, by - fh * 0.45, fh * 1.1);
  g.addColorStop(0, rgba(f.col, 0.35 * grow)); g.addColorStop(1, rgba(f.col, 0));
  c.fillStyle = g; c.beginPath(); c.arc(bx, by - fh * 0.45, fh * 1.1, 0, Math.PI * 2); c.fill();
  for (const [dx, sc, sd] of [[-0.25, 0.6, 3], [0.25, 0.65, 5]]) { flameShape(c, bx + dx * bw, by, bw * 0.5, fh * sc, run.t, f.seed + sd); c.fillStyle = rgba(f.col, 0.55 * grow); c.fill(); }
  flameShape(c, bx, by, bw, fh, run.t, f.seed); c.fillStyle = rgba(f.col, 0.85 * grow); c.fill();
  c.strokeStyle = rgba(mixCol(f.col, '#000000', 0.45), (f.rays ? 0.7 : 0.35) * grow); c.lineWidth = Math.max(0.8, s * 0.8); c.stroke();
  flameShape(c, bx, by, bw * 0.55, fh * 0.55, run.t, f.seed + 1); c.fillStyle = rgba(mixCol(f.col, '#ffffff', 0.6), 0.9 * grow); c.fill();
  if (f.core) { flameShape(c, bx, by, bw * 0.35, fh * 0.28, run.t * 0.5, f.seed + 4); c.fillStyle = rgba(f.core, 0.85 * grow); c.fill(); }
}
/** effects outside the glass, drawn after everything else on the page so smoke and flames go on top */
function drawTop(ctx) {
  for (const run of runs.values()) {
    if (run.seen !== frame || !run.mat) continue;
    const s = sq(run);
    ctx.save(); ctx.setTransform(run.mat);
    for (const f of run.flames) drawFlame(ctx, run, f, s);
    for (const p of run.parts) if (p.out) drawPart(ctx, p, run, p.x * s, p.y * s, s);
    ctx.restore();
  }
}
/** screen flash for explosions (screen space) */
function drawScreen(ctx, W, H) {
  if (!flash) return;
  const k = flash.t / flash.dur;
  ctx.fillStyle = `rgba(255,250,230,${(flash.a * (1 - k) * (1 - k)).toFixed(3)})`;
  ctx.fillRect(0, 0, W, H);
}
const busy = () => runs.size > 0 || !!flash;
const playing = id => runs.has(id);

window.BoardFX = { play, record, heat: heatUp, bottom: kind => geo(kind).bot, swirl: swirlOnly, flameTest, view, hook, tick, drawTop, drawScreen, busy, playing, clear, prefs, setPref, setRedraw: fn => { redraw = fn; }, FLAME };
})();
