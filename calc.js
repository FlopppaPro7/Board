'use strict';
/* Board calculations: pH (any mix of acids, bases and salts), titration curves, stoichiometry
   (moles, limiting reagent, yield), equilibrium constants (K expression, K from concentrations,
   ICE tables) and the everyday formulas (n = m/M, c = n/V, C1V1 = C2V2, PV = nRT, pH <-> [H+]).
   Every answer comes with the working, written in board formula text ("[H^+] = 0.10 M").
   Exposes window.BoardCalc. */
(() => {
const M = window.BoardMol;
const KW = 1e-14, R = 8.314;
const keyOf = l => M.speciesInfo(l).key;

// ------------------------------------------------------------ numbers
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** 3 significant figures; very big / small numbers as 1.8 × 10⁻⁵ */
function fmt(x, sf = 3) {
  if (x === undefined || x === null || Number.isNaN(x)) return '?';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e-3 && a < 1e5) {
    let s = x.toPrecision(sf);
    if (s.includes('e')) s = String(+s);
    return s;
  }
  const [ms, es] = x.toExponential(sf - 1).split('e');
  return ms + ' × 10' + String(+es).split('').map(c => SUP[c]).join('');
}
/** pH-style numbers: 2 decimals */
const fp = x => (Number.isFinite(x) ? x.toFixed(2) : '?');
/** read a number typed by a person: "1.8e-5", "1.8x10^-5", "1.8 × 10⁻⁵", "0,5" */
function num(v) {
  if (typeof v === 'number') return v;
  let s = String(v || '').trim();
  if (!s) return NaN;
  const unsup = { '⁻': '-', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
  s = s.replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => unsup[c]).replace(/−/g, '-').replace(/,/g, '.').replace(/\s+/g, '');
  const m = s.match(/^([-+]?\d*\.?\d+)(?:[x×*]10\^?([-+]?\d+))?$/i);
  if (m) return +m[1] * (m[2] !== undefined ? 10 ** +m[2] : 1);
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
const strip = l => String(l).trim().replace(/\((s|l|g|aq)\)\s*$/, '').replace(/^\d+\s*/, '').trim();

// ------------------------------------------------------------ acids and bases
// families: members from the most protonated form down, Ka of each step (strong ≈ 1e8)
const FAMILIES = [
  [['HCl', 'Cl^-'], [1e8], 'hydrochloric acid'],
  [['HBr', 'Br^-'], [1e8], 'hydrobromic acid'],
  [['HI', 'I^-'], [1e8], 'hydroiodic acid'],
  [['HNO3', 'NO3^-'], [1e8], 'nitric acid'],
  [['HClO4', 'ClO4^-'], [1e8], 'perchloric acid'],
  [['H2SO4', 'HSO4^-', 'SO4^2-'], [1e8, 1.0e-2], 'sulfuric acid'],
  [['CH3COOH', 'CH3COO^-'], [1.8e-5], 'ethanoic (acetic) acid'],
  [['HCOOH', 'HCOO^-'], [1.8e-4], 'methanoic (formic) acid'],
  [['C6H5COOH', 'C6H5COO^-'], [6.3e-5], 'benzoic acid'],
  [['HF', 'F^-'], [6.8e-4], 'hydrofluoric acid'],
  [['HCN', 'CN^-'], [6.2e-10], 'hydrocyanic acid'],
  [['HNO2', 'NO2^-'], [4.5e-4], 'nitrous acid'],
  [['HClO', 'ClO^-'], [3.0e-8], 'hypochlorous acid'],
  [['H3PO4', 'H2PO4^-', 'HPO4^2-', 'PO4^3-'], [7.5e-3, 6.2e-8, 4.8e-13], 'phosphoric acid'],
  [['H2CO3', 'HCO3^-', 'CO3^2-'], [4.3e-7, 4.8e-11], 'carbonic acid'],
  [['H2SO3', 'HSO3^-', 'SO3^2-'], [1.4e-2, 6.3e-8], 'sulfurous acid'],
  [['H2S', 'HS^-', 'S^2-'], [9.1e-8, 1e-19], 'hydrogen sulfide'],
  [['H2C2O4', 'HC2O4^-', 'C2O4^2-'], [5.6e-2, 5.4e-5], 'ethanedioic (oxalic) acid'],
  [['NH4^+', 'NH3'], [5.6e-10], 'ammonia'],
  [['CH3NH3^+', 'CH3NH2'], [2.3e-11], 'methylamine'],
  [['C6H5NH3^+', 'C6H5NH2'], [2.3e-5], 'phenylamine (aniline)'],
].map(([mem, ka, name]) => ({ mem, ka, name, z0: M.speciesInfo(mem[0]).charge }));
const FAM_BY_KEY = new Map();
FAMILIES.forEach(f => f.mem.forEach((l, i) => FAM_BY_KEY.set(keyOf(l), { f, i })));
FAM_BY_KEY.set(keyOf('CO2'), { f: FAMILIES.find(f => f.mem[0] === 'H2CO3'), i: 0 });
const STRONG = 1e3;   // Ka above this counts as a strong acid step

/** what a substance puts in the water, per mole: [{n, fam, i} | {n, z}] (z: a spectator ion's charge) */
function parts(label) {
  const l = strip(label), info = M.speciesInfo(l);
  const out = [];
  if (info.key === keyOf('H3O^+') || info.key === 'H^+') return [{ n: 1, f: FAM_BY_KEY.get(keyOf('HCl')).f, i: 0 }];   // H⁺ on its own: like HCl
  if (info.key === keyOf('OH^-')) return [{ n: 1, z: 1 }];   // OH⁻ on its own: like NaOH
  if (info.key === 'H2O') return [];
  const fam = FAM_BY_KEY.get(info.key);
  if (fam) {
    out.push({ n: 1, ...fam });
    const q = fam.f.z0 - fam.i;
    if (q) out.push({ n: Math.abs(q), z: -Math.sign(q) });   // an ion written on its own comes with Na⁺ / Cl⁻
    return out;
  }
  let io = null;
  try { io = M.ions(l); } catch { io = null; }
  if (io) {
    for (const x of io) {
      if (x.body === 'OH') continue;   // hydroxide: its partner's charge already says how much base
      const k = FAM_BY_KEY.get(keyOf(x.label));
      out.push(k ? { n: x.n, ...k } : { n: x.n, z: x.charge });
    }
    return out;
  }
  if (info.charge) out.push({ n: 1, z: info.charge }, { n: Math.abs(info.charge), z: -Math.sign(info.charge) });   // other ion: no acid/base
  return out;
}
/** average number of H⁺ lost from the most protonated form at this [H⁺] */
function lost(ka, h) {
  let t = 1, s = 1, w = 0;
  for (let i = 0; i < ka.length; i++) { t *= ka[i] / h; s += t; w += (i + 1) * t; }
  return w / s;
}
/** comps: [{c (mol/L), f, i} | {c, z}] -> exact pH from the charge balance */
function solvePH(comps) {
  const f = pH => {
    const h = 10 ** -pH;
    let q = h - KW / h;
    for (const x of comps) q += x.f ? x.c * (x.f.z0 - lost(x.f.ka, h)) : x.c * x.z;
    return q;
  };
  let lo = -2, hi = 16;
  for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const compsOf = list => list.flatMap(({ label, c }) => parts(label).map(p => (p.f ? { c: c * p.n, f: p.f, i: p.i } : { c: c * p.n, z: p.z })));
/** kind of a single substance: strong/weak acid/base, salt, neutral */
function kindOf(label) {
  const ps = parts(label);
  const fam = ps.filter(p => p.f && !(p.i === p.f.ka.length && p.f.ka[p.i - 1] >= STRONG)), spect = ps.filter(p => !p.f);
  const base = spect.reduce((s, p) => s + p.n * p.z, 0);   // e.g. Na⁺ from NaOH, nothing left to balance it
  let io = null;
  try { io = M.ions(strip(label)); } catch { io = null; }
  const oh = io ? io.filter(x => x.body === 'OH').reduce((s, x) => s + x.n, 0) : (M.speciesInfo(strip(label)).key === keyOf('OH^-') ? 1 : 0);
  if (oh) return { kind: 'strong base', n: oh };
  if (fam.length === 1) {
    const { f, i } = fam[0];
    if (i < f.ka.length && f.ka[i] >= STRONG) {
      let n = 0; for (let k = i; k < f.ka.length && f.ka[k] >= 1e-2; k++) n++;   // H2SO4: both H⁺ (the 2nd nearly all)
      return { kind: 'strong acid', n, f, i };
    }
    const canGive = i < f.ka.length, canTake = i > 0;
    if (canTake && f.ka[i - 1] >= STRONG && !canGive) return { kind: 'neutral', note: f.mem[i] + ' does not take H⁺ back (strong acid partner)' };
    if (canTake && f.ka[i - 1] >= STRONG) return { kind: 'weak acid', f, i, ka: f.ka[i] };   // HSO4⁻
    if (!canTake) return { kind: 'weak acid', f, i, ka: f.ka[i] };
    if (!canGive || f.ka[i] < 1e-12) return { kind: 'weak base', f, i, kb: KW / f.ka[i - 1] };
    return { kind: 'amphoteric', f, i, ka: f.ka[i], kb: KW / f.ka[i - 1] };
  }
  if (!fam.length) return { kind: 'neutral' };
  return { kind: 'mixture' };
}
const KIND_WORD = { 'strong acid': 'a strong acid', 'weak acid': 'a weak acid', 'strong base': 'a strong base', 'weak base': 'a weak base', amphoteric: 'amphoteric (can give or take H⁺)', neutral: 'neutral (no acid or base)', mixture: 'a salt' };

/** pH of substances in water: list [{label, c}] (mol/L, after mixing). Returns {pH, pOH, h, oh, steps} */
function pH(list) {
  list = list.filter(x => x.label && x.c > 0);
  if (!list.length) throw new Error('Type a substance and its concentration');
  for (const x of list) M.speciesInfo(strip(x.label));
  const exact = solvePH(compsOf(list));
  const h = 10 ** -exact, steps = [];
  const L = x => strip(x.label);
  if (list.length === 1) {
    const x = list[0], k = kindOf(x.label), c = x.c;
    steps.push(L(x) + ' is ' + KIND_WORD[k.kind]);
    if (k.kind === 'strong acid') {
      const hh = c * k.n;
      steps.push('[H^+] = ' + (k.n > 1 ? k.n + ' × ' + fmt(c) + ' = ' : 'c = ') + fmt(hh) + ' M' + (k.n > 1 ? '  (about: the 2nd H⁺ is not all given away)' : ''));
      steps.push('pH = −log[H^+] = −log(' + fmt(hh) + ') = ' + fp(-Math.log10(hh)));
    } else if (k.kind === 'strong base') {
      const oh = c * k.n, pOH = -Math.log10(oh);
      steps.push('[OH^-] = ' + (k.n > 1 ? k.n + ' × ' + fmt(c) + ' = ' : 'c = ') + fmt(oh) + ' M');
      steps.push('pOH = −log[OH^-] = ' + fp(pOH));
      steps.push('pH = 14 − pOH = ' + fp(14 - pOH));
    } else if (k.kind === 'amphoteric') {
      const p1 = -Math.log10(k.f.ka[k.i - 1]), p2 = -Math.log10(k.f.ka[k.i]);
      steps.push(k.f.mem[k.i] + ' can give H⁺ (pKa = ' + fp(p2) + ') or take H⁺ (pKa = ' + fp(p1) + ')');
      steps.push('pH ≈ (pKa1 + pKa2) / 2 = (' + fp(p1) + ' + ' + fp(p2) + ') / 2 = ' + fp((p1 + p2) / 2));
    } else if (k.kind === 'weak acid') {
      const ka = k.ka, x0 = Math.sqrt(ka * c), xq = (-ka + Math.sqrt(ka * ka + 4 * ka * c)) / 2;
      const HA = k.f.mem[k.i], A = k.f.mem[k.i + 1];
      steps.push(HA + ' ⇌ H^+ + ' + A + '      Ka = ' + fmt(ka));
      steps.push('Ka = [H^+][' + A + '] / [' + HA + '] = x^2 / (' + fmt(c) + ' − x)');
      if (x0 / c < 0.05) steps.push('x is small, so x ≈ √(Ka × c) = √(' + fmt(ka) + ' × ' + fmt(c) + ') = ' + fmt(x0) + ' M');
      else steps.push('x is not small (' + fmt(100 * x0 / c, 2) + '% ionised), so solve x^2 + Ka·x − Ka·c = 0: x = ' + fmt(xq) + ' M');
      const x = x0 / c < 0.05 ? x0 : xq;
      steps.push('pH = −log(' + fmt(x) + ') = ' + fp(-Math.log10(x)));
    } else if (k.kind === 'weak base') {
      const kb = k.kb, x0 = Math.sqrt(kb * c), xq = (-kb + Math.sqrt(kb * kb + 4 * kb * c)) / 2;
      const B = k.f.mem[k.i], BH = k.f.mem[k.i - 1];
      steps.push(B + ' + H2O ⇌ ' + BH + ' + OH^-      Kb = Kw / Ka(' + BH + ') = ' + fmt(kb));
      steps.push('Kb = [' + BH + '][OH^-] / [' + B + '] = x^2 / (' + fmt(c) + ' − x)');
      const x = x0 / c < 0.05 ? x0 : xq;
      steps.push(x0 / c < 0.05 ? 'x ≈ √(Kb × c) = ' + fmt(x) + ' M = [OH^-]' : 'solve x^2 + Kb·x − Kb·c = 0: x = [OH^-] = ' + fmt(x) + ' M');
      steps.push('pOH = −log(' + fmt(x) + ') = ' + fp(-Math.log10(x)) + ',   pH = 14 − pOH = ' + fp(14 + Math.log10(x)));
    }
  } else if (list.length === 2) {
    // buffer: two neighbours of the same family (CH3COOH + CH3COONa, NH3 + NH4Cl)
    const a = parts(list[0].label).find(p => p.f), b = parts(list[1].label).find(p => p.f);
    if (a && b && a.f === b.f && Math.abs(a.i - b.i) === 1) {
      const [acid, base] = a.i < b.i ? [list[0], list[1]] : [list[1], list[0]], f = a.f, i = Math.min(a.i, b.i);
      const pKa = -Math.log10(f.ka[i]), r = base.c / acid.c;
      steps.push('Buffer: ' + f.mem[i] + ' / ' + f.mem[i + 1] + ',  pKa = ' + fp(pKa));
      steps.push('pH = pKa + log([' + f.mem[i + 1] + '] / [' + f.mem[i] + ']) = ' + fp(pKa) + ' + log(' + fmt(base.c) + ' / ' + fmt(acid.c) + ') = ' + fp(pKa + Math.log10(r)));
    }
  }
  steps.push('pH = ' + fp(exact) + '   ([H^+] = ' + fmt(h) + ' M,  pOH = ' + fp(14 - exact) + ',  [OH^-] = ' + fmt(KW / h) + ' M)');
  return { pH: exact, pOH: 14 - exact, h, oh: KW / h, steps };
}

// ------------------------------------------------------------ indicators and titration
const INDICATORS = {
  'phenolphthalein': { lo: 8.2, hi: 10.0, a: '#eef6fc', b: '#e64980', aw: 'colourless', bw: 'pink' },
  'methyl orange': { lo: 3.1, hi: 4.4, a: '#e03131', b: '#fab005', aw: 'red', bw: 'yellow' },
  'methyl red': { lo: 4.4, hi: 6.2, a: '#e03131', b: '#fab005', aw: 'red', bw: 'yellow' },
  'bromothymol blue': { lo: 6.0, hi: 7.6, a: '#fab005', b: '#1c7ed6', aw: 'yellow', bw: 'blue' },
  'litmus': { lo: 4.5, hi: 8.3, a: '#e03131', b: '#1c7ed6', aw: 'red', bw: 'blue' },
  'universal': null,
};
const UNIVERSAL = [[0, '#c92a2a'], [3, '#f76707'], [5, '#fab005'], [7, '#40c057'], [9, '#1c7ed6'], [11, '#4c6ef5'], [14, '#7048e8']];
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mixHex = (p, q, t) => '#' + hex(p).map((v, i) => Math.round(v + (hex(q)[i] - v) * Math.min(1, Math.max(0, t))).toString(16).padStart(2, '0')).join('');
/** colour (and colour word) of an indicator at a pH */
function indicatorColor(name, ph) {
  const I = INDICATORS[name];
  if (!I) {
    const p = Math.min(14, Math.max(0, ph));
    for (let k = 1; k < UNIVERSAL.length; k++) if (p <= UNIVERSAL[k][0]) { const [x0, c0] = UNIVERSAL[k - 1], [x1, c1] = UNIVERSAL[k]; return { color: mixHex(c0, c1, (p - x0) / (x1 - x0)), word: p < 3 ? 'red' : p < 5 ? 'orange' : p < 6.5 ? 'yellow' : p < 7.5 ? 'green' : p < 10 ? 'blue' : 'purple' }; }
  }
  const t = (ph - I.lo) / (I.hi - I.lo);
  return { color: mixHex(I.a, I.b, t), word: t <= 0 ? I.aw : t >= 1 ? I.bw : (t < 0.5 ? 'faint ' : '') + I.bw };
}
/** good indicator for an end point at this pH */
function pickIndicator(ph) { return ph < 5.2 ? 'methyl orange' : ph < 7.8 ? 'bromothymol blue' : 'phenolphthalein'; }
/** how many H⁺ a substance can give or take, counting only steps a titration shows */
function capacity(label) {
  let give = 0, take = 0;
  for (const p of parts(label)) {
    if (!p.f) continue;
    for (let k = p.i; k < p.f.ka.length; k++) if (p.f.ka[k] > 1e-11) give += p.n;
    for (let k = p.i - 1; k >= 0; k--) if (p.f.ka[k] > 1e-11 && p.f.ka[k] < STRONG) take += p.n;
  }
  let io = null;
  try { io = M.ions(strip(label)); } catch { io = null; }
  if (io) take += io.filter(x => x.body === 'OH').reduce((s, x) => s + x.n, 0);
  else if (M.speciesInfo(strip(label)).key === keyOf('OH^-')) take += 1;
  return { give, take };
}
/** setup {analyte:{label, c (M), v (mL)}, titrant:{label, c}} -> pH after adding vb mL */
function titrationPH(s, vb) {
  const vt = s.analyte.v + vb;
  return solvePH(compsOf([{ label: s.analyte.label, c: s.analyte.c * s.analyte.v / vt }, { label: s.titrant.label, c: s.titrant.c * vb / vt }]));
}
/** the whole curve, where the end points are and what to use as an indicator */
function titration(s) {
  for (const x of [s.analyte, s.titrant]) { if (!x.label) throw new Error('Type both substances'); M.speciesInfo(strip(x.label)); if (!(x.c > 0)) throw new Error('Give the concentration of ' + strip(x.label)); }
  if (!(s.analyte.v > 0)) throw new Error('Give the volume in the flask');
  const A = capacity(s.analyte.label), T = capacity(s.titrant.label);
  const pA = titrationPH(s, 0), pT = solvePH(compsOf([{ label: s.titrant.label, c: s.titrant.c }]));
  let per;   // mol of H⁺ moved per mole of analyte / titrant
  if (pT > pA) { if (!A.give || !T.take) throw new Error(strip(s.titrant.label) + ' can\'t neutralise ' + strip(s.analyte.label)); per = [A.give, T.take]; }
  else { if (!A.take || !T.give) throw new Error(strip(s.titrant.label) + ' can\'t neutralise ' + strip(s.analyte.label)); per = [A.take, T.give]; }
  const veq = s.analyte.c * s.analyte.v * per[0] / (s.titrant.c * per[1]);   // mL to the last end point
  const vmax = Math.min(100, Math.max(10, Math.ceil(Math.max(veq * 1.5, veq + 5) / 5) * 5));
  const N = 600, pts = [];
  for (let k = 0; k <= N; k++) { const v = vmax * k / N; pts.push([v, titrationPH(s, v)]); }
  // end points: the steep parts. Theory says where they can be (k × first one); keep the ones that really jump
  const single = s.analyte.c * s.analyte.v / (s.titrant.c * per[1]);
  const eqs = [];
  for (let k = 1; k <= per[0]; k++) {
    const v = single * k;
    if (v > vmax) break;
    const d = Math.min(0.5, v * 0.02), p0 = titrationPH(s, Math.max(0, v - d)), p1 = titrationPH(s, v + d);
    if (Math.abs(p1 - p0) / (2 * d) > 4 * Math.abs(pts[N][1] - pA) / vmax) eqs.push({ v, pH: titrationPH(s, v) });
  }
  const last = eqs[eqs.length - 1];
  return { pts, vmax, veq, eqs, start: pA, end: pts[N][1], indicator: last ? pickIndicator(last.pH) : null, rising: pT > pA, per, single };
}

// ------------------------------------------------------------ stoichiometry
const molar = l => M.molarMass(M.speciesInfo(strip(l)).counts);
/** equation text -> [{label, coef, state, side (0 reactant, 1 product), M}] (balances it first if needed) */
function terms(text) {
  let t = text;
  const Rx = window.BoardReact;
  let balanced = false;
  try { const b = Rx && Rx.balance(text); if (b && b.changed) { t = b.text; balanced = true; } } catch { /* keep as written */ }
  const ps = M.splitEquation(t);
  let side = 0;
  const out = [];
  for (const p of ps) {
    if (p.op) { if (p.op !== '+') side = 1; continue; }
    const m = p.s.match(/^(\d*)\s*(.+?)(?:\((s|l|g|aq)\))?\s*$/);
    const label = m[2].trim();
    if (/^e\^?[-−]$/.test(label)) continue;
    out.push({ label, coef: +m[1] || 1, state: m[3] || '', side, M: molar(label) });
  }
  if (!out.some(x => x.side === 1)) throw new Error('Write a whole equation with an arrow, e.g. N2 + 3H2 -> 2NH3');
  return { list: out, text: t, balanced };
}
/** given amounts -> moles. g: {mass} | {mol} | {c (M), v (mL)} | {gas (L), at: 'rtp'|'stp'} */
function molesOf(x, g) {
  if (g.mol > 0) return { n: g.mol, how: 'n(' + x.label + ') = ' + fmt(g.mol) + ' mol' };
  if (g.mass > 0) return { n: g.mass / x.M, how: 'n(' + x.label + ') = m / M = ' + fmt(g.mass) + ' g ÷ ' + x.M.toFixed(2) + ' g/mol = ' + fmt(g.mass / x.M) + ' mol' };
  if (g.c > 0 && g.v > 0) return { n: g.c * g.v / 1000, how: 'n(' + x.label + ') = c × V = ' + fmt(g.c) + ' M × ' + fmt(g.v / 1000) + ' L = ' + fmt(g.c * g.v / 1000) + ' mol' };
  if (g.gas > 0) { const vm = g.at === 'stp' ? 22.4 : 24.0; return { n: g.gas / vm, how: 'n(' + x.label + ') = V / Vm = ' + fmt(g.gas) + ' L ÷ ' + vm + ' L/mol = ' + fmt(g.gas / vm) + ' mol' }; }
  return null;
}
/** text: equation; given: {index: amount}; actual: {index: grams made (for % yield)} */
function stoich(text, given, actual) {
  const { list, text: eq, balanced } = terms(text);
  const steps = [];
  if (balanced) steps.push('Balanced: ' + eq);
  const known = [];
  list.forEach((x, i) => { const g = given && given[i]; const r = g && molesOf(x, g); if (r) { known.push({ i, ...r }); steps.push(r.how); } });
  if (!known.length) throw new Error('Give an amount (grams, moles or volume) for at least one substance');
  // extent ξ: reactants -> the one that runs out first; products only -> work back
  const reacts = known.filter(k => list[k.i].side === 0);
  let xi, limiting = null;
  if (reacts.length) {
    const r = reacts.map(k => ({ ...k, xi: k.n / list[k.i].coef })).sort((a, b) => a.xi - b.xi);
    xi = r[0].xi;
    if (reacts.length > 1) {
      limiting = r[0].i;
      const L = list[limiting];
      for (const k of r.slice(1)) {
        const X = list[k.i], need = xi * X.coef;
        steps.push(L.label + ' : ' + X.label + ' = ' + L.coef + ' : ' + X.coef + '  →  ' + fmt(r[0].n) + ' mol ' + L.label + ' needs ' + fmt(need) + ' mol ' + X.label + ' (have ' + fmt(k.n) + ')');
      }
      steps.push(L.label + ' is the limiting reagent (it runs out first)');
    }
  } else {
    const k = known[0];
    xi = k.n / list[k.i].coef;
  }
  const rows = list.map((x, i) => {
    const n = xi * x.coef, k = known.find(q => q.i === i);
    const row = { label: x.label, side: x.side, coef: x.coef, M: x.M, n, mass: n * x.M, state: x.state, given: !!k };
    if (k && x.side === 0) row.left = k.n - n;
    return row;
  });
  const base = known.find(k => k.i === (limiting !== null ? limiting : known[0].i)), B = list[base.i];
  for (const [i, row] of rows.entries()) {
    if (i === base.i) continue;
    const x = list[i];
    let s = 'n(' + x.label + ') = ' + x.coef + '/' + B.coef + ' × ' + fmt(base.n) + ' = ' + fmt(row.n) + ' mol';
    s += ',  m = ' + fmt(row.n) + ' × ' + x.M.toFixed(2) + ' = ' + fmt(row.mass) + ' g';
    if (x.state === 'g' || ['H2', 'O2', 'N2', 'Cl2', 'CO2', 'NH3', 'CH4', 'SO2'].includes(x.label) && x.side === 1) s += ',  V = ' + fmt(row.n * 24) + ' L at RTP';
    if (row.left > 1e-12) s += '  (' + fmt(row.left) + ' mol left over)';
    if (!(known.some(k => k.i === i) && x.side === 1)) steps.push(s);
  }
  if (actual) for (const [i, m] of Object.entries(actual)) {
    const row = rows[i];
    if (row && m > 0 && row.side === 1) { row.yield = 100 * m / row.mass; steps.push('% yield of ' + row.label + ' = ' + fmt(m) + ' ÷ ' + fmt(row.mass) + ' × 100 = ' + fmt(row.yield) + '%'); }
  }
  return { rows, steps, limiting, text: eq };
}

// ------------------------------------------------------------ equilibrium constant
/** the species that go into K: not solids or liquids (water as solvent) */
function kTerms(text) {
  const { list } = terms(text);
  const water = list.some(x => x.state === 'aq');
  return list.filter(x => x.state !== 's' && x.state !== 'l' && !(x.label === 'H2O' && (water || !x.state) && list.some(y => y.state === 'aq' || /\^/.test(y.label))));
}
const pw = (s, n) => (n > 1 ? s + '^' + n : s);
/** "Kc = [NH3]^2 / ([N2][H2]^3)"; Kp with partial pressures when everything is a gas */
function kExpression(text) {
  const t = kTerms(text), all = terms(text).list;
  const top = t.filter(x => x.side === 1), bot = t.filter(x => x.side === 0);
  const br = x => pw('[' + x.label + ']', x.coef), pr = x => pw('p(' + x.label + ')', x.coef);
  const frac = (f, a, b) => (a.length ? a.map(f).join('') : '1') + (b.length ? ' / ' + (b.length > 1 ? '(' + b.map(f).join('') + ')' : b.map(f).join('')) : '');
  const lines = ['Kc = ' + frac(br, top, bot)];
  const gases = t.filter(x => x.state === 'g');
  if (gases.length && gases.length === t.length) lines.push('Kp = ' + frac(pr, top, bot));
  const left = all.filter(x => !t.some(y => y.label === x.label && y.side === x.side));
  if (left.length) lines.push('(' + left.map(x => x.label + (x.state ? '(' + x.state + ')' : '')).join(', ') + ' not in K: pure solid / liquid / solvent)');
  const dn = t.filter(x => x.side === 1).reduce((s, x) => s + x.coef, 0) - t.filter(x => x.side === 0).reduce((s, x) => s + x.coef, 0);
  const unit = dn === 0 ? 'no units' : 'mol/L' + (dn === 1 ? '' : ' to the power ' + dn) + ' → (mol dm^-3)^' + dn;
  lines.push('Units of Kc: ' + (dn === 0 ? 'none (they cancel)' : dn === 1 ? 'mol dm^-3' : dn === -1 ? 'dm^3 mol^-1' : '(mol dm^-3)^' + dn));
  return { lines, terms: t, dn, unit };
}
/** K from equilibrium concentrations: conc {label: mol/L} */
function kValue(text, conc) {
  const t = kTerms(text);
  let k = 1;
  const sub = [];
  for (const x of t) {
    const c = conc[x.label];
    if (!(c > 0)) throw new Error('Give the equilibrium concentration of ' + x.label);
    k *= (x.side ? 1 : -1) > 0 ? c ** x.coef : 1 / c ** x.coef;
    sub.push({ x, c });
  }
  const top = sub.filter(s => s.x.side === 1).map(s => pw('(' + fmt(s.c) + ')', s.x.coef)).join(' × ') || '1';
  const bot = sub.filter(s => s.x.side === 0).map(s => pw('(' + fmt(s.c) + ')', s.x.coef)).join(' × ');
  const ex = kExpression(text);
  return { k, steps: [ex.lines[0], 'Kc = ' + top + (bot ? ' / (' + bot + ')' : '') + ' = ' + fmt(k), ex.lines[ex.lines.length - 1]] };
}
/** ICE table: initial concentrations {label: M} and K -> equilibrium concentrations */
function ice(text, init, K) {
  const t = kTerms(text);
  if (!(K > 0)) throw new Error('Give the value of K');
  const c0 = t.map(x => Math.max(0, init[x.label] || 0));
  const sgn = t.map(x => (x.side ? 1 : -1));
  // x is the extent (mol/L); every concentration must stay ≥ 0
  let lo = -Infinity, hi = Infinity;
  t.forEach((x, k) => { const lim = c0[k] / x.coef; if (sgn[k] < 0) hi = Math.min(hi, lim); else lo = Math.max(lo, -lim); });
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new Error('Give a starting amount on both sides (or all reactants)');
  const lnQ = x => t.reduce((s, y, k) => s + sgn[k] * y.coef * Math.log(Math.max(1e-300, c0[k] + sgn[k] * y.coef * x)), 0);
  const target = Math.log(K);
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (lnQ(m) < target) lo = m; else hi = m; }
  const x = (lo + hi) / 2, eq = t.map((y, k) => c0[k] + sgn[k] * y.coef * x);
  const col = (y, k) => y.label;
  const pad = s => s;
  const steps = [
    kExpression(text).lines[0] + ' = ' + fmt(K),
    'I:  ' + t.map((y, k) => '[' + col(y, k) + '] = ' + fmt(c0[k])).join(',  '),
    'C:  ' + t.map((y, k) => pad((sgn[k] > 0 ? '+' : '−') + (y.coef > 1 ? y.coef : '') + 'x')).join(',  '),
    'E:  ' + t.map((y, k) => (c0[k] ? fmt(c0[k]) + (sgn[k] > 0 ? ' + ' : ' − ') : sgn[k] > 0 ? '' : '−') + (y.coef > 1 ? y.coef : '') + 'x').join(',  '),
    'Solving: x = ' + fmt(x) + ' M',
    'At equilibrium: ' + t.map((y, k) => '[' + y.label + '] = ' + fmt(eq[k]) + ' M').join(',  '),
  ];
  return { x, eq: Object.fromEntries(t.map((y, k) => [y.label, eq[k]])), steps };
}

// ------------------------------------------------------------ quick formulas (fill in all but one)
// each: fields [id, label, unit], and solve(v) for the missing one -> { id: value, step }
const QUICK = {
  moles: {
    name: 'Moles  n = m / M', formula: true,
    fields: [['m', 'mass', 'g'], ['n', 'moles', 'mol']],
    solve(v, f) {
      const Mm = molar(f);
      if (v.m > 0) { const n = v.m / Mm; return { n, steps: ['M(' + strip(f) + ') = ' + Mm.toFixed(2) + ' g/mol', 'n = m / M = ' + fmt(v.m) + ' ÷ ' + Mm.toFixed(2) + ' = ' + fmt(n) + ' mol'] }; }
      if (v.n > 0) { const m = v.n * Mm; return { m, steps: ['M(' + strip(f) + ') = ' + Mm.toFixed(2) + ' g/mol', 'm = n × M = ' + fmt(v.n) + ' × ' + Mm.toFixed(2) + ' = ' + fmt(m) + ' g'] }; }
      return { steps: ['M(' + strip(f) + ') = ' + Mm.toFixed(2) + ' g/mol'] };
    },
  },
  conc: {
    name: 'Concentration  c = n / V',
    fields: [['c', 'concentration', 'mol/L'], ['n', 'moles', 'mol'], ['V', 'volume', 'mL']],
    solve(v) {
      if (v.c === undefined) { const c = v.n / (v.V / 1000); return { c, steps: ['c = n / V = ' + fmt(v.n) + ' ÷ ' + fmt(v.V / 1000) + ' L = ' + fmt(c) + ' mol/L'] }; }
      if (v.n === undefined) { const n = v.c * v.V / 1000; return { n, steps: ['n = c × V = ' + fmt(v.c) + ' × ' + fmt(v.V / 1000) + ' L = ' + fmt(n) + ' mol'] }; }
      const V = v.n / v.c * 1000; return { V, steps: ['V = n / c = ' + fmt(v.n) + ' ÷ ' + fmt(v.c) + ' = ' + fmt(V / 1000) + ' L = ' + fmt(V) + ' mL'] };
    },
  },
  dilution: {
    name: 'Dilution  C1V1 = C2V2',
    fields: [['C1', 'C1', 'M'], ['V1', 'V1', 'mL'], ['C2', 'C2', 'M'], ['V2', 'V2', 'mL']],
    solve(v) {
      const miss = ['C1', 'V1', 'C2', 'V2'].find(k => v[k] === undefined);
      const r = { C1: v.C2 * v.V2 / v.V1, V1: v.C2 * v.V2 / v.C1, C2: v.C1 * v.V1 / v.V2, V2: v.C1 * v.V1 / v.C2 }[miss];
      const eq = { C1: 'C1 = C2V2 / V1', V1: 'V1 = C2V2 / C1', C2: 'C2 = C1V1 / V2', V2: 'V2 = C1V1 / C2' }[miss];
      const steps = [eq + ' = ' + fmt(r) + (miss[0] === 'C' ? ' M' : ' mL')];
      if (miss === 'V2') steps.push('add ' + fmt(r - v.V1) + ' mL of water');
      return { [miss]: r, steps };
    },
  },
  gas: {
    name: 'Ideal gas  PV = nRT',
    fields: [['P', 'pressure', 'kPa'], ['V', 'volume', 'L'], ['n', 'moles', 'mol'], ['T', 'temperature', 'K']],
    solve(v) {
      const miss = ['P', 'V', 'n', 'T'].find(k => v[k] === undefined);
      const r = { P: v.n * R * v.T / v.V, V: v.n * R * v.T / v.P, n: v.P * v.V / (R * v.T), T: v.P * v.V / (v.n * R) }[miss];
      const eq = { P: 'P = nRT / V', V: 'V = nRT / P', n: 'n = PV / RT', T: 'T = PV / nR' }[miss];
      return { [miss]: r, steps: ['R = 8.314 (kPa·L / mol·K)', eq + ' = ' + fmt(r) + ' ' + { P: 'kPa', V: 'L', n: 'mol', T: 'K (' + fmt(r - 273.15) + ' °C)' }[miss]] };
    },
  },
  ph: {
    name: 'pH ↔ [H+] ↔ pOH ↔ [OH−]', one: true,
    fields: [['pH', 'pH', ''], ['h', '[H+]', 'M'], ['pOH', 'pOH', ''], ['oh', '[OH−]', 'M']],
    solve(v) {
      let p;
      const steps = [];
      if (v.pH !== undefined) p = v.pH;
      else if (v.h !== undefined) { p = -Math.log10(v.h); steps.push('pH = −log[H^+] = −log(' + fmt(v.h) + ') = ' + fp(p)); }
      else if (v.pOH !== undefined) { p = 14 - v.pOH; steps.push('pH = 14 − pOH = 14 − ' + fp(v.pOH) + ' = ' + fp(p)); }
      else { p = 14 + Math.log10(v.oh); steps.push('pOH = −log[OH^-] = ' + fp(14 - p) + ',  pH = 14 − pOH = ' + fp(p)); }
      const h = 10 ** -p;
      steps.push('[H^+] = 10^-pH = ' + fmt(h) + ' M,   pOH = ' + fp(14 - p) + ',   [OH^-] = Kw / [H^+] = ' + fmt(KW / h) + ' M');
      steps.push(p < 7 ? 'acidic' : p > 7 ? 'alkaline (basic)' : 'neutral');
      return { pH: p, h, pOH: 14 - p, oh: KW / h, steps };
    },
  },
  ka: {
    name: 'Ka ↔ pKa ↔ Kb ↔ pKb', one: true,
    fields: [['Ka', 'Ka', ''], ['pKa', 'pKa', ''], ['Kb', 'Kb (partner)', ''], ['pKb', 'pKb', '']],
    solve(v) {
      let ka;
      if (v.Ka !== undefined) ka = v.Ka; else if (v.pKa !== undefined) ka = 10 ** -v.pKa; else if (v.Kb !== undefined) ka = KW / v.Kb; else ka = 10 ** -(14 - v.pKb);
      const kb = KW / ka;
      return { Ka: ka, pKa: -Math.log10(ka), Kb: kb, pKb: -Math.log10(kb), steps: ['pKa = −log Ka,   Ka × Kb = Kw = 1.0 × 10⁻¹⁴', 'Ka = ' + fmt(ka) + ',  pKa = ' + fp(-Math.log10(ka)) + ',  Kb = ' + fmt(kb) + ',  pKb = ' + fp(-Math.log10(kb))] };
    },
  },
  ksp: {
    name: 'Solubility  Ksp', formula: true,
    fields: [['Ksp', 'Ksp', ''], ['s', 'solubility', 'mol/L']],
    solve(v, f) {
      const io = M.ions(strip(f));
      if (!io) throw new Error('Type an ionic solid, e.g. AgCl, PbI2, Ca(OH)2');
      const a = io[0], b = io[1], p = a.n, q = b.n, k = p ** p * q ** q;
      const expr = 'Ksp = [' + a.label + ']' + (p > 1 ? '^' + p : '') + '[' + b.label + ']' + (q > 1 ? '^' + q : '');
      const form = 'Ksp = ' + (k > 1 ? k : '') + 's^' + (p + q);
      if (v.Ksp !== undefined) { const s = (v.Ksp / k) ** (1 / (p + q)); return { s, steps: [expr, '[' + a.label + '] = ' + (p > 1 ? p : '') + 's,  [' + b.label + '] = ' + (q > 1 ? q : '') + 's  →  ' + form, 's = ' + fmt(s) + ' mol/L = ' + fmt(s * molar(f)) + ' g/L'] }; }
      const Ksp = k * v.s ** (p + q); return { Ksp, steps: [expr, form + ' = ' + fmt(Ksp)] };
    },
  },
};
/** run a quick formula: vals {id: text}, formula text for the ones that need it */
function quick(id, vals, formula) {
  const Q = QUICK[id];
  if (!Q) throw new Error('Unknown calculation');
  if (Q.formula) { if (!formula) throw new Error('Type a formula'); M.speciesInfo(strip(formula)); }
  const v = {};
  for (const [k] of Q.fields) { const x = num(vals[k]); if (Number.isFinite(x)) v[k] = x; }
  const have = Object.keys(v).length, need = Q.one || Q.formula ? 1 : Q.fields.length - 1;
  if (have < need) throw new Error(Q.one || Q.formula ? 'Fill in one box' : 'Fill in ' + need + ' of the ' + Q.fields.length + ' boxes');
  if (!Q.one && !Q.formula && have > need) throw new Error('Leave the one you want empty');
  return Q.solve(v, formula);
}

window.BoardCalc = { fmt, fp, num, pH, solvePH, parts, kindOf, titration, titrationPH, INDICATORS, indicatorColor, pickIndicator,
  stoich, terms, molesOf, kExpression, kValue, ice, QUICK, quick, FAMILIES };
})();
