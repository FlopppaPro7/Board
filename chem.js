'use strict';
/* Board chemistry add-on: formula text formatting + lab glassware stamps.
   Exposes window.BoardChem = { formatChem, STAMPS, STAMP_ORDER, drawStamp }. */
(() => {
// ------------------------------------------------------------ formula text
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ' };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ',
  s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ', T: 'ᵀ' };
const WORDS = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν',
  pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', omega: 'ω', Omega: 'Ω', deg: '°', pm: '±', cdot: '·', times: '×',
  heat: 'Δ', eq: '⇌', up: '↑', down: '↓', approx: '≈' };
const mapRun = (s, t) => [...s].map(c => t[c] ?? c).join('');

/** H2O -> H₂O, Fe^3+ / Fe3+ -> Fe³⁺, -> → , <=> ⇌, x^2 -> x², \Delta -> Δ, CuSO4.5H2O -> CuSO₄·5H₂O */
function formatChem(raw) {
  let s = raw;
  s = s.replace(/\\([A-Za-z]+)/g, (m, w) => WORDS[w] ?? m);
  s = s.replace(/<=>/g, '⇌').replace(/<->/g, '↔').replace(/->/g, '→').replace(/<-/g, '←').replace(/=>/g, '⇒');
  // explicit ^ / _  :  ^{...}, ^2, ^3+, ^+, ^n   and  _{...}, _2, _n
  s = s.replace(/\^\{([^}]*)\}/g, (m, g) => mapRun(g, SUP)).replace(/_\{([^}]*)\}/g, (m, g) => mapRun(g, SUB));
  s = s.replace(/\^(\d+[+-]?|[+-]|[A-Za-z])/g, (m, g) => mapRun(g, SUP));
  s = s.replace(/_(\d+|[A-Za-z])/g, (m, g) => mapRun(g, SUB));
  // ion charges written without ^ (only at the end of a formula):  Fe3+ -> Fe³⁺, Cl- -> Cl⁻,
  // NH4+ -> NH₄⁺, SO42- -> SO₄²⁻ (one element: the number is the charge; several: the last digit is)
  s = s.replace(/(^|[^A-Za-z)\]])([A-Za-z(\[][A-Za-z0-9()\[\]]*?)(\d*)([+-])(?=$|[\s,;.)\]]|[→⇌↔←]|\((?:aq|s|l|g)\))/gm, (m, pre, body, d, sign) => {
    if (!/[A-Za-z)\]]$/.test(body)) return m;
    const caps = (body.match(/[A-Z]/g) || []).length;
    if (caps <= 1 && !/\d|[()\[\]]/.test(body)) return pre + body + mapRun(d + sign, SUP);
    if (d.length >= 2) return pre + body + mapRun(d.slice(0, -1), SUB) + mapRun(d.slice(-1) + sign, SUP);
    return pre + body + mapRun(d, SUB) + mapRun(sign, SUP);
  });
  // atom counts: H2O, (OH)2, [Fe(CN)6]
  s = s.replace(/([A-Za-z)\]])(\d+)/g, (m, a, g) => a + mapRun(g, SUB));
  // hydrate dot: CuSO₄.5H₂O -> CuSO₄·5H₂O
  s = s.replace(/([A-Za-z)\]₀-₉])\.(\d*[A-Z])/g, '$1·$2');
  return s;
}

// ------------------------------------------------------------ stamps
// Every stamp is drawn in a 100 x 100 box that gets stretched to the stamp's real size.
//   draw(c)  outline strokes          body(c)  inside of a container (for liquid)      liquidTop  0-100
//   marks(c) thin graduation strokes  fx(c, o) extra coloured parts (flame, mercury)
const STAMPS = {
  beaker: {
    name: 'Beaker', w: 80, h: 90, liquidTop: 45,
    draw: c => { c.moveTo(4, 2); c.quadraticCurveTo(11, 2, 14, 10); c.lineTo(14, 94); c.quadraticCurveTo(14, 100, 20, 100); c.lineTo(80, 100); c.quadraticCurveTo(86, 100, 86, 94); c.lineTo(86, 3); },
    body: c => { c.moveTo(14, 8); c.lineTo(14, 94); c.quadraticCurveTo(14, 100, 20, 100); c.lineTo(80, 100); c.quadraticCurveTo(86, 100, 86, 94); c.lineTo(86, 8); c.closePath(); },
    marks: c => { for (const y of [30, 45, 60, 75]) { c.moveTo(y % 30 ? 76 : 70, y); c.lineTo(86, y); } },
  },
  flask: {
    name: 'Conical flask', w: 80, h: 100, liquidTop: 62,
    draw: c => { c.moveTo(36, 1); c.lineTo(64, 1); c.moveTo(40, 1); c.lineTo(40, 34); c.lineTo(6, 91); c.quadraticCurveTo(2, 100, 12, 100); c.lineTo(88, 100); c.quadraticCurveTo(98, 100, 94, 91); c.lineTo(60, 34); c.lineTo(60, 1); },
    body: c => { c.moveTo(40, 30); c.lineTo(40, 34); c.lineTo(6, 91); c.quadraticCurveTo(2, 100, 12, 100); c.lineTo(88, 100); c.quadraticCurveTo(98, 100, 94, 91); c.lineTo(60, 34); c.lineTo(60, 30); c.closePath(); },
    marks: c => { c.moveTo(70, 70); c.lineTo(78, 70); c.moveTo(76, 80); c.lineTo(84, 80); },
  },
  roundflask: {
    name: 'Round-bottom flask', w: 80, h: 100, liquidTop: 64,
    draw: c => { c.moveTo(37, 1); c.lineTo(63, 1); c.moveTo(41, 1); roundBody(c); c.lineTo(59, 1); },
    body: c => { c.moveTo(41, 30); roundBody(c); c.closePath(); },
  },
  testtube: {
    name: 'Test tube', w: 30, h: 110, liquidTop: 58,
    draw: c => { c.moveTo(0, 2); c.lineTo(100, 2); c.moveTo(12, 2); c.lineTo(12, 86); c.ellipse(50, 86, 38, 10.4, 0, Math.PI, 0, true); c.lineTo(88, 2); },
    body: c => { c.moveTo(12, 4); c.lineTo(12, 86); c.ellipse(50, 86, 38, 10.4, 0, Math.PI, 0, true); c.lineTo(88, 4); c.closePath(); },
  },
  cylinder: {
    name: 'Measuring cylinder', w: 34, h: 130, liquidTop: 50,
    draw: c => { c.moveTo(4, 0); c.lineTo(14, 3); c.lineTo(14, 94); c.moveTo(86, 2); c.lineTo(86, 94); c.moveTo(0, 94); c.lineTo(100, 94); c.lineTo(100, 100); c.lineTo(0, 100); c.closePath(); },
    body: c => { c.moveTo(14, 4); c.lineTo(14, 94); c.lineTo(86, 94); c.lineTo(86, 4); c.closePath(); },
    marks: c => { for (let y = 14; y <= 86; y += 8) { c.moveTo((y - 14) % 16 ? 68 : 52, y); c.lineTo(86, y); } },
  },
  funnel: {
    name: 'Funnel', w: 70, h: 80, liquidTop: 22,
    draw: c => { c.moveTo(0, 1); c.lineTo(100, 1); c.lineTo(57, 48); c.lineTo(57, 100); c.moveTo(43, 100); c.lineTo(43, 48); c.lineTo(0, 1); },
    body: c => { c.moveTo(3, 3); c.lineTo(97, 3); c.lineTo(57, 48); c.lineTo(43, 48); c.closePath(); },
  },
  burner: {
    name: 'Bunsen burner', w: 50, h: 110,
    draw: c => {
      c.moveTo(6, 100); c.lineTo(94, 100); c.lineTo(82, 91); c.lineTo(18, 91); c.closePath();
      c.moveTo(38, 91); c.lineTo(38, 40); c.moveTo(62, 91); c.lineTo(62, 40); c.moveTo(34, 40); c.lineTo(66, 40);
      c.moveTo(34, 66); c.lineTo(66, 66); c.lineTo(66, 75); c.lineTo(34, 75); c.closePath();
    },
    fx: (c, path, o) => {   // o.off: no flame; o.flame 'yellow': safety flame (air hole shut), otherwise the hot blue flame
      if (o.off) return;
      const t = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000, wob = o.hot ? Math.sin(t * 19) * 3 + Math.sin(t * 31) * 1.5 : 0;
      if (o.flame === 'yellow') {
        path(p => { p.moveTo(50 + wob, -8); p.quadraticCurveTo(22, 18, 38, 38); p.lineTo(62, 38); p.quadraticCurveTo(78, 18, 50 + wob, -8); p.closePath(); });
        c.fillStyle = '#ffd43b'; c.globalAlpha = 0.8; c.fill();
        path(p => { p.moveTo(50, 12); p.quadraticCurveTo(38, 26, 44, 37); p.lineTo(56, 37); p.quadraticCurveTo(62, 26, 50, 12); p.closePath(); });
        c.fillStyle = '#ff922b'; c.globalAlpha = 0.6; c.fill(); c.globalAlpha = 1;
        return;
      }
      path(p => { p.moveTo(50 + wob, 0); p.quadraticCurveTo(26, 22, 38, 38); p.lineTo(62, 38); p.quadraticCurveTo(74, 22, 50 + wob, 0); p.closePath(); });
      c.fillStyle = '#748ffc'; c.globalAlpha = 0.6; c.fill();
      path(p => { p.moveTo(50 + wob * 0.5, 15); p.quadraticCurveTo(41, 27, 45, 37); p.lineTo(55, 37); p.quadraticCurveTo(59, 27, 50 + wob * 0.5, 15); p.closePath(); });
      c.fillStyle = '#4dabf7'; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1;
    },
  },
  burette: {
    name: 'Burette', w: 24, h: 160, liquidTop: 18,
    draw: c => {
      c.moveTo(25, 0); c.lineTo(25, 78); c.moveTo(75, 0); c.lineTo(75, 78);
      c.moveTo(4, 78); c.lineTo(96, 78); c.lineTo(96, 85); c.lineTo(4, 85); c.closePath();
      c.moveTo(38, 85); c.lineTo(45, 100); c.lineTo(55, 100); c.lineTo(62, 85);
    },
    body: c => { c.moveTo(25, 2); c.lineTo(25, 78); c.lineTo(75, 78); c.lineTo(75, 2); c.closePath(); },
    marks: c => { for (let y = 8; y <= 72; y += 4) { c.moveTo((y - 8) % 16 ? 60 : 45, y); c.lineTo(75, y); } },
  },
  thermometer: {
    name: 'Thermometer', w: 16, h: 120,
    draw: c => { c.moveTo(28, 87); c.lineTo(28, 5); c.quadraticCurveTo(50, -2, 72, 5); c.lineTo(72, 87); c.moveTo(100, 93); c.ellipse(50, 93, 50, 6.7, 0, 0, Math.PI * 2); },
    marks: c => { for (let y = 15; y <= 80; y += 6.5) { c.moveTo(72, y); c.lineTo(y % 13 < 1 ? 52 : 60, y); } },
    fx: (c, path, o, w, h) => {   // o.reading: °C when it stands in something (the column goes -10 … 110 °C)
      const top = o.reading == null ? 40 : 87 - 79 * Math.max(0, Math.min(1, (o.reading + 10) / 120));
      path(p => { p.moveTo(100, 93); p.ellipse(50, 93, 50, 6.7, 0, 0, Math.PI * 2); p.rect(40, top, 20, 90 - top); });
      c.fillStyle = '#e03131'; c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1;
      if (o.reading != null) {
        const fs = Math.max(9, Math.min(22, h * 0.13));
        c.font = `600 ${fs}px "Segoe UI", system-ui, -apple-system, Arial, sans-serif`; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = '#c92a2a'; c.fillText(Math.round(o.reading) + ' °C', w / 2 + fs * 0.4, -h / 2 + h * top / 100);
      }
    },
  },
  stand: {
    name: 'Retort stand', w: 90, h: 150,
    draw: c => {
      c.moveTo(0, 100); c.lineTo(72, 100); c.lineTo(72, 95); c.lineTo(0, 95); c.closePath();
      c.moveTo(20, 95); c.lineTo(20, 0);
      c.moveTo(14, 30); c.lineTo(27, 30); c.lineTo(27, 37); c.lineTo(14, 37); c.closePath();
      c.moveTo(27, 33.5); c.lineTo(72, 33.5);
      c.moveTo(72, 28); c.lineTo(86, 28); c.lineTo(86, 39); c.lineTo(72, 39); c.closePath();
    },
  },
  tripod: {
    name: 'Tripod + gauze', w: 80, h: 70,
    draw: c => {
      c.moveTo(0, 12); c.lineTo(100, 12); c.lineTo(100, 18); c.lineTo(0, 18); c.closePath();
      c.moveTo(10, 18); c.lineTo(0, 100); c.moveTo(90, 18); c.lineTo(100, 100); c.moveTo(50, 18); c.lineTo(50, 92);
      c.moveTo(-4, 6); c.lineTo(104, 6);
    },
    marks: c => { for (let x = 4; x < 100; x += 8) { c.moveTo(x, 3); c.lineTo(x + 4, 9); } },
  },
  dish: {
    name: 'Petri dish', w: 90, h: 34, liquidTop: 0,
    draw: c => { c.moveTo(100, 35); c.ellipse(50, 35, 50, 33, 0, 0, Math.PI * 2); c.moveTo(0, 35); c.lineTo(0, 66); c.ellipse(50, 66, 50, 33, 0, Math.PI, 0, true); c.lineTo(100, 35); },
    body: c => { c.moveTo(100, 35); c.ellipse(50, 35, 50, 33, 0, 0, Math.PI * 2); },
  },
};
STAMPS.dish.h = 34;
function roundBody(c) {
  // neck (x 41..59) into a ball centred at (50,68), radius 40 x 32 in the 100-box (round on screen at 80 x 100)
  const cx = 50, cy = 68, rx = 40, ry = 32, nx = 9 / rx;
  const ny = -Math.sqrt(1 - nx * nx);
  const a0 = Math.atan2(ny, -nx), a1 = Math.atan2(ny, nx);
  c.lineTo(41, cy + ny * ry);
  c.ellipse(cx, cy, rx, ry, 0, a0, a1, true);
}
const STAMP_ORDER = ['beaker', 'flask', 'roundflask', 'testtube', 'cylinder', 'funnel', 'burner', 'burette', 'thermometer', 'stand', 'tripod', 'dish'];

/** Draw a stamp object { kind, x1,y1,x2,y2, rot, color, size, fill, liquid } on context c.
    hook(c, layer, w, h, S, o), if given, draws extra effects in the stamp's own frame (centre at 0,0):
    layer 'in' is clipped to the inside of the glass, layer 'out' comes last. */
function drawStamp(c, o, hook) {
  const S = STAMPS[o.kind] || STAMPS.beaker;
  const x = Math.min(o.x1, o.x2), y = Math.min(o.y1, o.y2), w = Math.abs(o.x2 - o.x1), h = Math.abs(o.y2 - o.y1);
  if (w < 0.5 || h < 0.5) return;
  c.save();
  c.translate(x + w / 2, y + h / 2);
  if (o.rot) c.rotate(o.rot);
  // build a path in 100-box coordinates, then go back to normal space so line width stays even
  const path = fn => { c.save(); c.translate(-w / 2, -h / 2); c.scale(w / 100, h / 100); c.beginPath(); fn(c); c.restore(); };
  if (S.body && o.fill && o.fill !== 'none') {
    path(S.body);
    c.save(); c.clip();
    c.fillStyle = o.liquid || '#4dabf7';
    c.globalAlpha = o.fill === 'light' ? 0.35 : 0.85;
    c.fillRect(-w / 2, -h / 2 + h * (o.level != null ? o.level : S.liquidTop || 0) / 100, w, h);
    c.globalAlpha = 1;
    if (o.gas) {     // fizzing bubbles
      c.strokeStyle = 'rgba(25,60,95,0.55)'; c.lineWidth = Math.max(0.8, w * 0.012);
      const lt = -h / 2 + h * (S.liquidTop || 0) / 100;
      for (let i = 0; i < 9; i++) {
        const bx = -w * 0.3 + w * 0.6 * ((i * 41) % 100) / 100, by = lt + (h / 2 - lt) * (0.1 + 0.8 * ((i * 67) % 100) / 100);
        c.beginPath(); c.arc(bx, by, Math.max(1.2, w * (0.025 + 0.02 * (i % 3))), 0, Math.PI * 2); c.stroke();
      }
    }
    c.restore();
  }
  if (S.body && o.solid) {   // precipitate / crystals / powder sitting on the bottom (with or without liquid)
    path(S.body);
    c.save(); c.clip();
    const top = h / 2 - h * 0.13;
    c.fillStyle = o.solid; c.fillRect(-w / 2, top, w, h);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (let i = 0; i < 14; i++) c.fillRect(-w / 2 + w * ((i * 37) % 100) / 100, top + (h * 0.13) * ((i * 53) % 100) / 100, Math.max(1, w * 0.02), Math.max(1, w * 0.02));
    c.restore();
  }
  if (hook && S.body) { path(S.body); c.save(); c.clip(); hook(c, 'in', w, h, S, o); c.restore(); }
  if (o.drip) {   // a drop falling from a burette tip
    c.fillStyle = o.liquid || '#4dabf7'; c.globalAlpha = 0.9;
    c.beginPath(); c.ellipse(0, h / 2 + h * 0.035, Math.max(1.5, w * 0.09), Math.max(2, h * 0.016), 0, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
  }
  if (S.fx) S.fx(c, path, o, w, h);
  c.strokeStyle = o.color; c.lineWidth = o.size; c.lineCap = 'round'; c.lineJoin = 'round';
  path(S.draw); c.stroke();
  if (S.marks) { path(S.marks); c.lineWidth = Math.max(0.5, o.size * 0.6); c.stroke(); }
  if (o.contents && o.contents.length) {   // what is inside, written under the glassware
    let t = o.contents.map(x => x.label + (x.state === 's' ? '(s)' : '')).join(', ');
    if (t.length > 60) t = t.slice(0, 58) + '…';
    const fs = Math.max(7, Math.min(28, Math.max(w, 60) * 0.16));
    c.fillStyle = o.color; c.font = `${fs}px "Segoe UI", system-ui, -apple-system, Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'top';
    c.fillText(formatChem(t), 0, h / 2 + fs * 0.35);
  }
  if (hook) hook(c, 'out', w, h, S, o);
  c.restore();
}
/** height of the contents label under a stamp (so things placed below it don't overlap) */
function labelHeight(o) {
  if (!o.contents || !o.contents.length) return 0;
  const w = Math.abs(o.x2 - o.x1);
  return Math.max(7, Math.min(28, Math.max(w, 60) * 0.16)) * 1.6;
}

window.BoardChem = { formatChem, STAMPS, STAMP_ORDER, drawStamp, labelHeight };
})();
