'use strict';
/* Board — math (mathx.js): work things out with units, solve formulas, and draw neat math.
 *  evaluate:  "5 cm × (1 m)/(100 cm)" → 0.05 m. Units cancel like in class (cm/cm), and convert ("5 ft in cm").
 *             Powers ^, roots √, fractions, brackets, sin cos tan (degrees), log ln, π, e, R, Nₐ, F.
 *  notebook:  lines of a page, top to bottom: "x = 5" or "P = 2 atm" remember a value; "… =" asks for the
 *             answer; "n = ?" solves for n from a formula written on the page (PV = nRT) or a known one;
 *             any other "… = …" is a formula.
 *  layout:    draws "(a)/(b)" as a stacked fraction, x^2 raised, √(x) under a root sign, for text in Math style.
 * Exposes window.BoardMath = { evaluate, analyze, notebook, format, layout, parse, UNITS, LIB }.
 */
(() => {
const err = (m, extra) => { const e = new Error(m); e.math = true; if (extra) Object.assign(e, extra); return e; };

// ------------------------------------------------------------ units: [scale to SI, dims [m kg s K mol A], offset]
const D0 = [0, 0, 0, 0, 0, 0];
const L1 = [1, 0, 0, 0, 0, 0], M1 = [0, 1, 0, 0, 0, 0], T1 = [0, 0, 1, 0, 0, 0], K1 = [0, 0, 0, 1, 0, 0], N1 = [0, 0, 0, 0, 1, 0], A1 = [0, 0, 0, 0, 0, 1];
const VOL = [3, 0, 0, 0, 0, 0], PRES = [-1, 1, -2, 0, 0, 0], ENER = [2, 1, -2, 0, 0, 0], FORCE = [1, 1, -2, 0, 0, 0], POW = [2, 1, -3, 0, 0, 0];
const CHG = [0, 0, 1, 0, 0, 1], VOLT = [2, 1, -3, 0, 0, -1], OHM = [2, 1, -3, 0, 0, -2], CONC = [-3, 0, 0, 0, 1, 0], FREQ = [0, 0, -1, 0, 0, 0];
const UNITS = {};
const U = (names, scale, dims, offset) => { for (const n of names.split(' ')) UNITS[n] = { name: n, scale, dims, offset: offset || 0 }; };
U('m', 1, L1); U('cm', 0.01, L1); U('mm', 1e-3, L1); U('km', 1e3, L1); U('μm um', 1e-6, L1); U('nm', 1e-9, L1); U('pm', 1e-12, L1); U('Å', 1e-10, L1);
U('in', 0.0254, L1); U('ft', 0.3048, L1); U('yd', 0.9144, L1); U('mi', 1609.344, L1);
U('kg', 1, M1); U('g', 1e-3, M1); U('mg', 1e-6, M1); U('μg ug', 1e-9, M1); U('lb lbs', 0.45359237, M1); U('oz', 0.028349523125, M1);
U('s sec', 1, T1); U('ms', 1e-3, T1); U('μs us', 1e-6, T1); U('ns', 1e-9, T1); U('min', 60, T1); U('h hr hrs', 3600, T1); U('day days', 86400, T1); U('yr year years', 31557600, T1);
U('K', 1, K1); U('°C degC', 1, K1, 273.15); U('°F degF', 5 / 9, K1, 459.67 * 5 / 9);
U('mol', 1, N1); U('mmol', 1e-3, N1); U('μmol umol', 1e-6, N1); U('kmol', 1e3, N1);
U('A', 1, A1); U('mA', 1e-3, A1); U('μA uA', 1e-6, A1);
U('L', 1e-3, VOL); U('mL ml', 1e-6, VOL); U('dL', 1e-4, VOL); U('cL', 1e-5, VOL); U('μL uL', 1e-9, VOL); U('kL', 1, VOL); U('cc', 1e-6, VOL);
U('M', 1e3, CONC); U('mM', 1, CONC); U('μM uM', 1e-3, CONC);
U('Pa', 1, PRES); U('kPa', 1e3, PRES); U('MPa', 1e6, PRES); U('hPa', 100, PRES); U('bar', 1e5, PRES); U('mbar', 100, PRES); U('atm', 101325, PRES);
U('mmHg', 133.322387415, PRES); U('torr Torr', 101325 / 760, PRES); U('psi', 6894.757293168, PRES);
U('J', 1, ENER); U('kJ', 1e3, ENER); U('MJ', 1e6, ENER); U('cal', 4.184, ENER); U('kcal Cal', 4184, ENER); U('eV', 1.602176634e-19, ENER); U('Wh', 3600, ENER); U('kWh', 3.6e6, ENER);
U('N', 1, FORCE); U('kN', 1e3, FORCE); U('W', 1, POW); U('kW', 1e3, POW); U('MW', 1e6, POW);
U('C', 1, CHG); U('mC', 1e-3, CHG); U('V', 1, VOLT); U('mV', 1e-3, VOLT); U('kV', 1e3, VOLT); U('Ω ohm ohms', 1, OHM); U('kΩ', 1e3, OHM);
U('Hz', 1, FREQ); U('kHz', 1e3, FREQ); U('MHz', 1e6, FREQ);
U('°', Math.PI / 180, D0); U('rad', 1, D0);
// a nice unit for each kind of quantity, when the units of an answer are a jumble
const NICE = [['mol', N1], ['K', K1], ['kg', M1], ['m', L1], ['s', T1], ['A', A1], ['L', VOL], ['Pa', PRES], ['J', ENER], ['N', FORCE], ['W', POW], ['C', CHG], ['V', VOLT], ['Ω', OHM], ['M', CONC]];
const CONST = {
  'π': [Math.PI, {}], pi: [Math.PI, {}], e: [Math.E, {}],
  R: [8.314462618, { J: 1, mol: -1, K: -1 }], NA: [6.02214076e23, { mol: -1 }], N_A: [6.02214076e23, { mol: -1 }], 'Nₐ': [6.02214076e23, { mol: -1 }],
  F: [96485.33212, { C: 1, mol: -1 }],
};
const FUNCS = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'log', 'ln', 'exp', 'sqrt', 'abs']);
const NAMED = new Set(['pH', 'pOH', 'pKa', 'pKb', 'Ka', 'Kb', 'Kw', 'Kc', 'Kp', 'Ksp', 'Ea', 'Mr', 'Ar', 'KE', 'PE', 'NA']);

// ------------------------------------------------------------ quantities: SI value, dimensions, and the units as written
const dimsEq = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
const dimsAdd = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);
const isPlain = q => q.d.every(x => Math.abs(x) < 1e-9);
function Q(v, d, u) { return { v, d: d || D0, u: u || {} }; }
function unitQ(name) { const un = UNITS[name], q = Q(un.scale, un.dims, { [name]: 1 }); if (un.offset) q.bare = name; return q; }
function mulU(a, b, k = 1) {
  const u = { ...a };
  for (const [n, p] of Object.entries(b)) { u[n] = (u[n] || 0) + k * p; if (Math.abs(u[n]) < 1e-9) delete u[n]; }
  return u;
}
function qmul(a, b) {
  if (b.bare && isPlain(a) && !Object.keys(a.u).length) { const un = UNITS[b.bare]; const q = Q(a.v * un.scale + un.offset, b.d, { ...b.u }); q.tw = [a.v, b.bare]; return q; }
  return Q(a.v * b.v, dimsAdd(a.d, b.d), mulU(a.u, b.u));
}
const qdiv = (a, b) => { if (b.v === 0) throw err('Dividing by zero'); return Q(a.v / b.v, dimsAdd(a.d, b.d, -1), mulU(a.u, b.u, -1)); };
function qpow(a, b) {
  if (!isPlain(b)) throw err('A power can not have units');
  const n = b.v;
  if (!isPlain(a) && !a.d.every(x => Math.abs(x * n - Math.round(x * n)) < 1e-9)) throw err('That root of the units does not work out');
  const u = {}; for (const [k, p] of Object.entries(a.u)) u[k] = p * n;
  const v = Math.pow(a.v, n);
  if (Number.isNaN(v)) throw err('No real answer (root of a negative number)');
  return Q(v, a.d.map(x => x * n), u);
}
function qadd(a, b, sign) {
  if (!dimsEq(a.d, b.d)) throw err('Can not ' + (sign > 0 ? 'add ' : 'take ') + unitText(b.u, b.d) + (sign > 0 ? ' to ' : ' from ') + unitText(a.u, a.d), { dims: true });
  // temperatures: 30 °C − 20 °C is a difference of 10 K
  const tempA = onlyTemp(a.u), tempB = onlyTemp(b.u);
  if (sign < 0 && tempA && tempB) return Q(a.v - b.v, a.d, { K: 1 });
  const u = Object.keys(a.u).length ? a.u : b.u;
  return Q(a.v + sign * b.v, a.d, u);
}
const onlyTemp = u => { const k = Object.keys(u); return k.length === 1 && u[k[0]] === 1 && UNITS[k[0]] && UNITS[k[0]].offset ? k[0] : null; };

// ------------------------------------------------------------ reading text
const SUPS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
const SUBS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
const LETTER = /[A-Za-zΔαβγδεθλμνπρστφωΩÅ°ₐ]/;
function tokenize(text) {
  let s = String(text).replace(/\\Delta/g, 'Δ').replace(/\\pi/g, 'π').replace(/\\sqrt/g, '√').replace(/\\times/g, '×').replace(/\\div/g, '÷');
  // ²³ → ^2, ₁ → _1
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, m => '^(' + [...m].map(c => SUPS[c]).join('') + ')').replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, m => '_' + [...m].map(c => SUBS[c]).join(''));
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; if (out.length) out[out.length - 1].sp = true; continue; }
    let m;
    if ((m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+(?![A-Za-z]))?/))) { out.push({ t: 'num', v: parseFloat(m[0]), s: m[0] }); i += m[0].length; continue; }
    if (c === '°' && /[CF]/.test(s[i + 1] || '') && !LETTER.test(s[i + 2] || '')) { out.push({ t: 'id', s: '°' + s[i + 1] }); i += 2; continue; }
    if (LETTER.test(c)) {
      let j = i + 1;
      if (c === 'Δ') while (j < s.length && /[A-Za-z]/.test(s[j]) && j === i + 1) j++;   // ΔH, ΔT: Δ and one letter
      while (j < s.length && /[A-Za-z]/.test(s[j]) && c !== 'Δ' && c !== '°' && c !== 'π' && !/[α-ω]/.test(c)) j++;
      if (c === 'μ' || c === 'Ω' && /k/.test(s[i - 1] || '')) while (j < s.length && /[A-Za-z]/.test(s[j])) j++;
      // a subscript: P_1, V_2, c_water, or digits stuck to a letter: P1, V2
      if (s[j] === '_' && /[A-Za-z0-9]/.test(s[j + 1] || '')) { j++; while (j < s.length && /[A-Za-z0-9]/.test(s[j])) j++; }
      else if (/\d/.test(s[j] || '') && j - i <= 2 && !(out.length && out[out.length - 1].t === 'num' && !out[out.length - 1].sp)) { let k = j; while (k < s.length && /\d/.test(s[k])) k++; if (!/[.\d]/.test(s[k] || '') && k - j <= 2) j = k; }
      out.push({ t: 'id', s: s.slice(i, j).replace(/_(?=\d)/, '_') }); i = j; continue;
    }
    const OPS = { '+': '+', '-': '-', '−': '-', '–': '-', '×': '*', '*': '*', '·': '*', '⋅': '*', '÷': '/', '/': '/', ':': '/', '^': '^', '(': '(', ')': ')', '[': '(', ']': ')', '{': '(', '}': ')',
      '√': '√', '!': '!', '%': '%', ',': ',', '=': '=', '≈': '=', '?': '?', '→': '→', '⟶': '→' };
    if (s.slice(i, i + 2) === '->') { out.push({ t: 'op', s: '→' }); i += 2; continue; }
    if (s.slice(i, i + 2) === '**') { out.push({ t: 'op', s: '^' }); i += 2; continue; }
    if (OPS[c]) { out.push({ t: 'op', s: OPS[c] }); i++; continue; }
    throw err('Could not read "' + c + '"');
  }
  return out;
}

// ------------------------------------------------------------ parsing: implicit multiplication (2x, 5 cm, nRT) binds tighter than × and /
function parse(text) {
  const toks = Array.isArray(text) ? text : tokenize(text);
  let i = 0;
  const peek = (k = 0) => toks[i + k], isOp = (t, s) => t && t.t === 'op' && t.s === s;
  const startsAtom = t => t && (t.t === 'num' || t.t === 'id' || isOp(t, '(') || isOp(t, '√'));
  const isConvWord = k => { const t = peek(k), n = peek(k + 1); return t && t.t === 'id' && (t.s === 'in' || t.s === 'to') && n && n.t === 'id' && !(n.s === 'to' || n.s === 'in' && peek(k + 2) && peek(k + 2).t === 'id'); };
  function expr() {
    let a = add();
    if (isOp(peek(), '→') || isConvWord(0)) { i++; const u = add(); a = { t: 'conv', a, u }; }
    return a;
  }
  function add() {
    let a = mul();
    while (isOp(peek(), '+') || isOp(peek(), '-')) { const op = toks[i++].s; a = { t: op === '+' ? 'add' : 'sub', a, b: mul() }; }
    return a;
  }
  function mul() {
    let a = imp();
    while (isOp(peek(), '*') || isOp(peek(), '/')) { const op = toks[i++].s; a = { t: op === '*' ? 'mul' : 'div', a, b: imp() }; }
    return a;
  }
  function imp() {
    if (isOp(peek(), '-')) { i++; return { t: 'neg', a: imp() }; }
    if (isOp(peek(), '+')) { i++; return imp(); }
    let a = pow();
    while (startsAtom(peek()) && !isConvWord(0) && !(peek().t === 'num' && (a.t === 'num' || a.t === 'pow'))) a = { t: 'mul', a, b: pow(), imp: true };
    return a;
  }
  function pow() {
    const a = post();
    if (isOp(peek(), '^')) { i++; let b; if (isOp(peek(), '-')) { i++; b = { t: 'neg', a: pow() }; } else if (isOp(peek(), '+')) { i++; b = pow(); } else b = pow(); return { t: 'pow', a, b }; }
    return a;
  }
  function post() {
    let a = atom();
    while (isOp(peek(), '!') || isOp(peek(), '%')) a = { t: toks[i++].s === '!' ? 'fact' : 'pct', a };
    return a;
  }
  function atom() {
    const t = toks[i];
    if (!t) throw err('Something is missing at the end');
    if (t.t === 'num') { i++; return { t: 'num', v: t.v }; }
    if (isOp(t, '(')) { i++; const a = expr(); if (!isOp(peek(), ')')) throw err('A bracket is not closed'); i++; return { t: 'grp', a }; }
    if (isOp(t, '√')) { i++; return { t: 'fn', f: 'sqrt', a: pow() }; }
    if (t.t === 'id') {
      i++;
      if (FUNCS.has(t.s)) { const a = isOp(peek(), '(') ? atom() : pow(); return { t: 'fn', f: t.s, a }; }
      return { t: 'id', s: t.s };
    }
    throw err('Did not expect "' + t.s + '"');
  }
  const a = expr();
  if (i < toks.length) throw err('Did not expect "' + (toks[i].s || toks[i].v) + '"');
  return a;
}

// ------------------------------------------------------------ evaluating
const isName = s => NAMED.has(s) || /^Δ?[A-Za-zα-ωΩ][a-z]*(_?[A-Za-z0-9]+)?$/.test(s) && !/^[A-Z][a-z]/.test(s.replace(/^Δ/, '')) || /^[A-Z](_?\d+)$/.test(s) || /^[A-Za-zα-ω]$/.test(s) || /^Δ[A-Za-z]$/.test(s);
/** an identifier: a value on the page, a constant, a unit, or several of these side by side (PV = P × V) */
function resolve(name, env) {
  const look = (n) => {
    if (env.unknown && env.unknown.name === n) { env.used = true; return { q: env.unknown.q, c: 0, kind: 'var' }; }
    if (env.scope.has(n)) return { q: env.scope.get(n), c: 0, kind: 'var' };
    if (n.includes('_') && env.scope.has(n.replace('_', ''))) return { q: env.scope.get(n.replace('_', '')), c: 0, kind: 'var' };
    if (!n.includes('_') && /\d$/.test(n) && env.scope.has(n.replace(/(\d+)$/, '_$1'))) return { q: env.scope.get(n.replace(/(\d+)$/, '_$1')), c: 0, kind: 'var' };
    if (CONST[n]) return { q: Q(CONST[n][0], dimsOfU(CONST[n][1]), { ...CONST[n][1] }), c: 0.3, kind: 'const' };
    if (UNITS[n]) return { q: unitQ(n), c: 0.5, kind: 'unit' };
    return null;
  };
  const whole = look(name);
  if (whole) return whole.q;
  // split into known pieces, fewest pieces first
  const n = name.length, best = new Array(n + 1).fill(null);
  best[0] = { c: 0, parts: [] };
  for (let a = 0; a < n; a++) {
    if (!best[a]) continue;
    for (let b = a + 1; b <= n; b++) {
      let piece = name.slice(a, b);
      if (piece === 'Δ') continue;
      if (/^\d/.test(piece)) continue;
      const r = look(piece);
      const unknown = !r && (b - a === 1 || /^Δ[A-Za-z]$/.test(piece)) && LETTER.test(piece[0]);
      if (!r && !unknown) continue;
      const c = best[a].c + 1 + (r ? r.c : 5);
      if (!best[b] || c < best[b].c) best[b] = { c, parts: best[a].parts.concat([{ s: piece, r }]) };
    }
  }
  const sol = best[n];
  if (!sol) throw err('"' + name + '" is not known', { unknown: [name] });
  const missing = sol.parts.filter(p => !p.r).map(p => p.s);
  if (missing.length) throw err(missing.join(', ') + (missing.length > 1 ? ' are' : ' is') + ' not known', { unknown: missing });
  return sol.parts.reduce((q, p) => qmul(q, p.r.q), Q(1));
}
function dimsOfU(u) { let d = D0; for (const [n, p] of Object.entries(u)) d = dimsAdd(d, UNITS[n].dims, p); return d; }
function angleIn(q) { if (!isPlain(q)) throw err('An angle can not have other units'); return q.u['°'] || q.u.rad ? q.v : q.v * Math.PI / 180; }
function ev(n, env) {
  switch (n.t) {
    case 'num': return Q(n.v);
    case 'grp': return ev(n.a, env);
    case 'id': return resolve(n.s, env);
    case 'neg': { const a = ev(n.a, env); if (a.tw) { const un = UNITS[a.tw[1]], q = Q(-a.tw[0] * un.scale + un.offset, a.d, a.u); q.tw = [-a.tw[0], a.tw[1]]; return q; } return Q(-a.v, a.d, a.u); }
    case 'add': return qadd(ev(n.a, env), ev(n.b, env), 1);
    case 'sub': return qadd(ev(n.a, env), ev(n.b, env), -1);
    case 'mul': return qmul(ev(n.a, env), ev(n.b, env));
    case 'div': return qdiv(ev(n.a, env), ev(n.b, env));
    case 'pow': return qpow(ev(n.a, env), ev(n.b, env));
    case 'pct': { const a = ev(n.a, env); return Q(a.v / 100, a.d, a.u); }
    case 'fact': {
      const a = ev(n.a, env);
      if (!isPlain(a) || a.v < 0 || a.v > 170 || Math.abs(a.v - Math.round(a.v)) > 1e-9) throw err('! needs a whole number');
      let r = 1; for (let k = 2; k <= Math.round(a.v); k++) r *= k; return Q(r);
    }
    case 'fn': {
      const a = ev(n.a, env);
      if (n.f === 'sqrt') return qpow(a, Q(0.5));
      if (n.f === 'abs') return Q(Math.abs(a.v), a.d, a.u);
      if (/^(sin|cos|tan)$/.test(n.f)) return Q(Math[n.f](angleIn(a)));
      if (!isPlain(a)) throw err(n.f + ' needs a plain number (no units)');
      if (/^a(rc)?(sin|cos|tan)$/.test(n.f)) { const f = 'a' + n.f.replace(/^a(rc)?/, ''); const r = Math[f](a.v); if (Number.isNaN(r)) throw err('No angle has that ' + f.slice(1)); return Q(r, D0, { '°': 1 }); }
      const r = n.f === 'log' ? Math.log10(a.v) : n.f === 'ln' ? Math.log(a.v) : Math.exp(a.v);
      if (Number.isNaN(r) || !Number.isFinite(r) && n.f !== 'exp') throw err('log of zero or a negative number');
      return Q(r);
    }
    case 'conv': {
      const a = ev(n.a, env), u = ev(n.u, { ...env, scope: new Map() });
      if (!dimsEq(a.d, u.d)) throw err('Can not turn ' + unitText(a.u, a.d) + ' into ' + unitText(u.u, u.d));
      return { ...a, u: u.u, forced: true };
    }
  }
  throw err('Could not work that out');
}

// ------------------------------------------------------------ showing an answer
const SUP_CH = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', '−': '⁻', '.': '·' };
const supOf = n => [...String(n)].map(c => SUP_CH[c] || c).join('');
function fmtNum(x, sig = 6) {
  if (!Number.isFinite(x)) return x > 0 ? '∞' : x < 0 ? '−∞' : '?';
  if (x === 0) return '0';
  const ax = Math.abs(x);
  if (ax >= 1e9 || ax < 1e-4) {
    const e = Math.floor(Math.log10(ax)); let m = x / Math.pow(10, e);
    let ms = String(parseFloat(m.toPrecision(Math.min(sig, 4))));
    if (Math.abs(parseFloat(ms)) >= 10) { ms = String(parseFloat((m / 10).toPrecision(4))); return ms.replace('-', '−') + ' × 10' + supOf(e + 1); }
    return ms.replace('-', '−') + ' × 10' + supOf(e);
  }
  let s = String(parseFloat(x.toPrecision(sig)));
  if (/e/.test(s)) s = x.toFixed(Math.max(0, sig - 1 - Math.floor(Math.log10(ax))));
  return s.replace('-', '−');
}
function unitText(u, d) {
  const names = Object.entries(u).filter(([, p]) => Math.abs(p) > 1e-9);
  if (!names.length) return d && !isPlain({ d }) ? siText(d) : '';
  const pw = (n, p) => n + (Math.abs(p - 1) < 1e-9 ? '' : supOf(fmtNum(p).replace('−', '-')));
  const pos = names.filter(([, p]) => p > 0), neg = names.filter(([, p]) => p < 0);
  let s = pos.map(([n, p]) => pw(n, p)).join('·') || '1';
  if (neg.length) s += '/' + (neg.length > 1 ? '(' + neg.map(([n, p]) => pw(n, -p)).join('·') + ')' : pw(neg[0][0], -neg[0][1]));
  return s.replace(/^1\//, '1/');
}
function siText(d) { const base = ['m', 'kg', 's', 'K', 'mol', 'A']; const u = {}; d.forEach((p, i) => { if (Math.abs(p) > 1e-9) u[base[i]] = p; }); return unitText(u); }
/** tidy the units of an answer: cm·m/cm → m, atm·L·mol/J → mol, kg·m/s² → N */
function tidy(q, hint) {
  let u = { ...q.u };
  // the same kind of unit twice (m and cm): keep one
  const simple = n => UNITS[n] && !UNITS[n].offset && UNITS[n].dims.filter(x => x).length === 1 && UNITS[n].dims.some(x => x === 1);
  const names = Object.keys(u);
  for (let a = 0; a < names.length; a++) for (let b = 0; b < names.length; b++) {
    const A = names[a], B = names[b];
    if (a === b || !(A in u) || !(B in u) || !simple(A) || !simple(B) || !dimsEq(UNITS[A].dims, UNITS[B].dims)) continue;
    const keep = Math.abs(u[A]) >= Math.abs(u[B]) && (u[A] > 0 || u[B] < 0) ? A : B, drop = keep === A ? B : A;
    u[keep] += u[drop]; delete u[drop];
    if (Math.abs(u[keep]) < 1e-9) delete u[keep];
  }
  const out = { ...q, u };
  const n = Object.keys(u).length;
  if (!n) return isPlain(q) ? out : { ...out, u: niceFor(q.d, hint) || {} };
  // a jumble (or units that do not match the dimensions: temperature offsets): pick a plain unit
  const messy = n >= 3 || (n === 2 && Object.values(u).some(p => Math.abs(p) !== 1)) || !dimsEq(dimsOfU(u), q.d);
  if (messy) { const nu = niceFor(q.d, hint); if (nu) out.u = nu; }
  return out;
}
function niceFor(d, hint) {
  for (const h of hint || []) if (UNITS[h] && dimsEq(UNITS[h].dims, d)) return { [h]: 1 };
  if (dimsEq(d, PRES) && (hint || []).some(h => /^(m?L|dm)$/.test(h))) return { atm: 1 };
  const n = NICE.find(([, dd]) => dimsEq(dd, d));
  return n ? { [n[0]]: 1 } : null;
}
/** value of q in its own units (or the units given) */
function valueIn(q, u) {
  const t = onlyTemp(u);
  if (t) return (q.v - UNITS[t].offset) / UNITS[t].scale;
  let k = 1; for (const [n, p] of Object.entries(u)) k *= Math.pow(UNITS[n].scale, p);
  return q.v / k;
}
function format(q, opts = {}) {
  const t = q.forced ? q : tidy(q, opts.hint);
  if (!dimsEq(dimsOfU(t.u), t.d)) { const v = q.v; return fmtNum(v) + (isPlain(q) ? '' : ' ' + siText(q.d)); }
  const ut = unitText(t.u);
  return fmtNum(valueIn(t, t.u), opts.sig) + (ut ? ' ' + ut : '');
}

// ------------------------------------------------------------ one line, and a page of lines
const splitTop = s => { const out = []; let d = 0, cur = ''; for (const c of s) { if ('([{'.includes(c)) d++; if (')]}'.includes(c)) d--; if ((c === '=' || c === '≈') && d === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
/**
 * what a line says: { kind: 'ask', expr, unit } ("… =", "… = ?"), { kind: 'solve', name, unit } ("n = ?"),
 * { kind: 'set', name, expr } ("x = 5"), { kind: 'rel', lhs, rhs } (a formula), { kind: 'expr', expr }, or null
 */
function analyze(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  const parts = splitTop(s);
  if (parts.length === 1) return { kind: 'expr', expr: s };
  const last = parts[parts.length - 1].trim();
  const askM = last.match(/^\?\s*(.*)$/);
  if (last === '' || askM) {
    const unit = askM ? askM[1].trim() : '';
    const e = parts[parts.length - 2].trim();
    if (!e) return null;
    if (parts.length === 2 && isName(e) && !UNITS[e] && !CONST[e]) return { kind: 'solve', name: e, unit, expr: e };
    return { kind: 'ask', expr: e, unit, name: parts.length === 3 && isName(parts[0].trim()) ? parts[0].trim() : null };
  }
  if (parts.length === 2) {
    const l = parts[0].trim(), r = last;
    if (isName(l) && (!UNITS[l] || /^(Δ?[A-Za-z]|[A-Za-z]_?\d+)$/.test(l))) return { kind: 'set', name: l, expr: r, lhs: l, rhs: r };
    return { kind: 'rel', lhs: l, rhs: r };
  }
  return { kind: 'rel', lhs: parts[0].trim(), rhs: last };
}
const normName = n => n.replace(/_(\d+)$/, '$1');
function evaluate(text, scope) {
  return ev(parse(text), { scope: scope || new Map() });
}

// formulas the solver knows, with what each letter must be
const DIM = { pressure: PRES, volume: VOL, amount: N1, temperature: K1, mass: M1, molarmass: [0, 1, 0, 0, -1, 0], conc: CONC, length: L1, time: T1,
  speed: [1, 0, -1, 0, 0, 0], accel: [1, 0, -2, 0, 0, 0], force: FORCE, energy: ENER, density: [-3, 1, 0, 0, 0, 0], charge: CHG, current: A1,
  voltage: VOLT, resistance: OHM, power: POW, area: [2, 0, 0, 0, 0, 0], heatcap: [2, 0, -2, -1, 0, 0], molarE: [2, 1, -2, 0, -1, 0], molarS: [2, 1, -2, -1, -1, 0] };
const LIB = [
  ['PV = nRT', { P: 'pressure', V: 'volume', n: 'amount', T: 'temperature' }],
  ['n = m/M', { n: 'amount', m: 'mass', M: 'molarmass' }],
  ['c = n/V', { c: 'conc', n: 'amount', V: 'volume' }],
  ['d = m/V', { d: 'density', m: 'mass', V: 'volume' }],
  ['ρ = m/V', { 'ρ': 'density', m: 'mass', V: 'volume' }],
  ['q = mcΔT', { q: 'energy', m: 'mass', c: 'heatcap', 'ΔT': 'temperature' }],
  ['Q = mcΔT', { Q: 'energy', m: 'mass', c: 'heatcap', 'ΔT': 'temperature' }],
  ['P1V1 = P2V2', { P1: 'pressure', V1: 'volume', P2: 'pressure', V2: 'volume' }],
  ['V1/T1 = V2/T2', { V1: 'volume', T1: 'temperature', V2: 'volume', T2: 'temperature' }],
  ['P1/T1 = P2/T2', { P1: 'pressure', T1: 'temperature', P2: 'pressure', T2: 'temperature' }],
  ['P1V1/T1 = P2V2/T2', { P1: 'pressure', V1: 'volume', T1: 'temperature', P2: 'pressure', V2: 'volume', T2: 'temperature' }],
  ['C1V1 = C2V2', { C1: 'conc', V1: 'volume', C2: 'conc', V2: 'volume' }],
  ['c1V1 = c2V2', { c1: 'conc', V1: 'volume', c2: 'conc', V2: 'volume' }],
  ['M1V1 = M2V2', { M1: 'conc', V1: 'volume', M2: 'conc', V2: 'volume' }],
  ['ΔG = ΔH − TΔS', { 'ΔG': 'molarE', 'ΔH': 'molarE', T: 'temperature', 'ΔS': 'molarS' }],
  ['F = ma', { F: 'force', m: 'mass', a: 'accel' }],
  ['v = d/t', { v: 'speed', d: 'length', t: 'time' }],
  ['P = F/A', { P: 'pressure', F: 'force', A: 'area' }],
  ['W = Fd', { W: 'energy', F: 'force', d: 'length' }],
  ['E = Pt', { E: 'energy', P: 'power', t: 'time' }],
  ['P = IV', { P: 'power', I: 'current', V: 'voltage' }],
  ['V = IR', { V: 'voltage', I: 'current', R: 'resistance' }],
  ['Q = It', { Q: 'charge', I: 'current', t: 'time' }],
];
const keyName = n => normName(n);
/** solve lhs = rhs for the unknown: returns [values as quantities] */
function solveRel(lhsAst, rhsAst, name, scope, wantDims) {
  const envAt = q => ({ scope, unknown: { name, q }, used: false });
  const sideDims = (dx) => { const e1 = envAt(Q(1, dx, {})), l = ev(lhsAst, e1), r = ev(rhsAst, e1); return { l, r, used: e1.used }; };
  // the dimensions of the unknown: whatever makes both sides agree
  const tries = [];
  if (wantDims) tries.push(wantDims);
  let first = null;
  try { first = sideDims(D0); } catch (e) { if (!e.dims) throw e; }
  if (first && !first.used) return null;
  if (first) { const diff = dimsAdd(first.r.d, first.l.d, -1); for (const p of [1, -1, 2, -2, 0.5, -0.5]) tries.push(diff.map(x => x / p)); }
  for (const u of Object.values(UNITS)) tries.push(u.dims);
  for (const [, d] of NICE) tries.push(d);
  let dx = null;
  for (const d of tries) {
    if (!d.every(x => Math.abs(x - Math.round(x)) < 1e-9)) continue;
    try { const s = sideDims(d); if (s.used && dimsEq(s.l.d, s.r.d)) { dx = d; break; } } catch { /* try the next */ }
  }
  if (!dx) return null;
  const f = v => { const e = envAt(Q(v, dx, {})); const l = ev(lhsAst, e).v, r = ev(rhsAst, e).v; return { y: l - r, s: Math.abs(l) + Math.abs(r) }; };
  const xs = [0];
  for (let e = -30; e <= 30; e += 0.25) { xs.push(Math.pow(10, e)); xs.push(-Math.pow(10, e)); }
  xs.sort((a, b) => a - b);
  const roots = [];
  let prev = null;
  for (const x of xs) {
    let y; try { y = f(x); } catch { prev = null; continue; }
    if (!Number.isFinite(y.y)) { prev = null; continue; }
    if (y.y === 0) roots.push(x);
    else if (prev && Math.sign(prev.y) !== Math.sign(y.y)) {
      let a = prev.x, b = x, fa = prev.y;
      for (let k = 0; k < 200; k++) { const m = (a + b) / 2; let fm; try { fm = f(m).y; } catch { break; } if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m; if (Math.abs(b - a) <= Math.abs(m) * 1e-14) break; }
      const r = (a + b) / 2, fr = f(r);
      if (Math.abs(fr.y) <= Math.max(1e-9, fr.s * 1e-7)) roots.push(r);   // not a jump across a pole
    }
    prev = { x, y: y.y };
  }
  const uniq = [];
  for (const r of roots) if (!uniq.some(u => Math.abs(u - r) <= Math.abs(r) * 1e-9 + 1e-300)) uniq.push(r);
  uniq.sort((a, b) => (a >= 0) === (b >= 0) ? Math.abs(a) - Math.abs(b) : a >= 0 ? -1 : 1);
  return { dims: dx, roots: uniq.slice(0, 3).map(r => Q(r, dx, {})) };
}
/** units used for a quantity of these dimensions somewhere on the page */
function likeScope(q, scope) {
  if (Object.keys(q.u).length) return q;
  for (const v of [...scope.values()].reverse()) if (dimsEq(v.d, q.d) && Object.keys(v.u).length && dimsEq(dimsOfU(v.u), v.d)) return { ...q, u: { ...v.u } };
  return q;
}
function hintsFor(scope) { const h = []; for (const q of scope.values()) for (const n of Object.keys(q.u || {})) if (!h.includes(n)) h.push(n); return h; }

/**
 * work through a page: lines [{ id, text }] top to bottom → Map(id → { answer, note, error, kind })
 */
function notebook(lines) {
  const scope = new Map(), rels = [], out = new Map();
  const info = lines.map(l => ({ ...l, a: (() => { try { return analyze(l.text); } catch { return null; } })() })).filter(l => l.a);
  const addRel = (l, a) => { try { rels.push({ lhs: parse(a.lhs), rhs: parse(a.rhs), text: a.lhs + ' = ' + a.rhs }); out.set(l.id, { kind: 'rel' }); } catch { /* not math */ } };
  for (const l of info) if (l.a.kind === 'rel') addRel(l, l.a);   // formulas count wherever they are on the page
  for (const l of info) {   // values and questions, top to bottom
    const a = l.a;
    if (a.kind === 'set') {
      try { const q = evaluate(a.expr, scope); scope.set(keyName(a.name), q); out.set(l.id, { kind: 'set', name: a.name, q }); }
      catch (e) { if (e.unknown) addRel(l, a); else out.set(l.id, { kind: 'set', error: e.message }); }
    } else if (a.kind === 'ask' || a.kind === 'solve') answer(l);
  }
  return out;
  function answer(l) {
    try { answer1(l); } catch (e) { out.set(l.id, { kind: l.a.kind, error: e.message }); }
  }
  function answer1(l) {
    const a = l.a;
    const target = a.unit ? (() => { try { return ev(parse(a.unit), { scope: new Map() }); } catch { return null; } })() : null;
    const show = (q, hint) => {
      if (target) {
        if (!dimsEq(q.d, target.d)) throw err('The answer is ' + format(q, { hint }) + ', not in ' + a.unit);
        return format({ ...q, u: target.u, forced: true });
      }
      return format(likeScope(q, scope), { hint });
    };
    if (a.kind === 'ask' && !(a.kind === 'solve')) {
      try {
        const q = evaluate(a.expr, scope);
        out.set(l.id, { kind: 'ask', answer: show(q, hintsFor(scope)), q });
        if (a.name) scope.set(keyName(a.name), q);
        return;
      } catch (e) {
        if (!e.unknown) { out.set(l.id, { kind: 'ask', error: e.message }); return; }
        out.set(l.id, { kind: 'ask', error: e.message });
        return;
      }
    }
    // solve for a name: a value already known, a formula on the page, or one Board knows
    const name = keyName(a.name);
    if (scope.has(name)) { out.set(l.id, { kind: 'ask', answer: show(scope.get(name), hintsFor(scope)), q: scope.get(name) }); return; }
    let done = false;
    for (const r of rels) {
      let s = null;
      try { s = solveRel(r.lhs, r.rhs, name, scope, target ? target.d : null); } catch { s = null; }
      if (!s || !s.roots.length) continue;
      const hint = hintsFor(scope);
      out.set(l.id, { kind: 'solve', answer: s.roots.map(q => show(q, hint)).join(' or '), note: 'from ' + r.text, q: s.roots[0] });
      scope.set(name, s.roots[0]); done = true; break;
    }
    if (done) return;
    for (const [f, dims] of LIB) {
      const vars = Object.keys(dims);
      if (!vars.includes(name)) continue;
      if (!vars.every(v => v === name || (scope.has(v) && dimsEq(scope.get(v).d, DIM[dims[v]])))) continue;
      const [lh, rh] = splitTop(f);
      let s = null;
      try { s = solveRel(parse(lh), parse(rh), name, scope, DIM[dims[name]]); } catch { s = null; }
      if (!s || !s.roots.length) continue;
      const hint = hintsFor(scope);
      out.set(l.id, { kind: 'solve', answer: s.roots.filter(q => q.v >= 0 || s.roots.length === 1).map(q => show(q, hint)).join(' or '), note: 'from ' + f, q: s.roots[0] });
      scope.set(name, s.roots[0]); done = true; break;
    }
    if (!done) out.set(l.id, { kind: 'solve', error: 'Write a formula with ' + a.name + ' in it, and the other values' });
  }
}

// ------------------------------------------------------------ neat math: stacked fractions, powers, roots
/*
 * layout(ctx, text, size, font) -> { w, h, lines: [{ node, asc, desc }] , draw(ctx, x, y) }
 * The text is split into pieces: "(a)/(b)" and "a/b" stack, x^2 / x^(n+1) rise, x_1 drops, √(x) gets a root sign,
 * * becomes ×, - becomes −.
 */
function layout(ctx, text, size, font) {
  const lines = String(text).split('\n').map(l => {
    let node;
    try { node = box(build(l), size, ctx, font, 0); } catch { node = txt(l, size, ctx, font); }
    return node;
  });
  const gap = size * 0.25;
  let w = 0, h = 0;
  const tops = [];
  for (const n of lines) { tops.push(h); w = Math.max(w, n.w); h += Math.max(size * 1.25, n.asc + n.desc + gap); }
  return {
    w: Math.max(w, size * 0.4), h, lines,
    draw(c, x, y) { lines.forEach((n, i) => { const lh = Math.max(size * 1.25, n.asc + n.desc + gap); n.draw(c, x, y + tops[i] + (lh - n.asc - n.desc) / 2 + n.asc); }); },
  };
}
// display parse: a light tree that keeps what was written
function build(s) {
  s = s.replace(/\\Delta/g, 'Δ').replace(/\\pi/g, 'π').replace(/\\sqrt/g, '√').replace(/->/g, '→').replace(/<=>/g, '⇌').replace(/\*/g, '×');
  let i = 0;
  const row = (stop) => {
    const items = [];
    while (i < s.length && !stop.includes(s[i])) {
      const c = s[i];
      if ('([{'.includes(c)) { const close = { '(': ')', '[': ']', '{': '}' }[c]; i++; const inner = row([close]); i++; items.push({ t: 'grp', open: c, close, a: inner }); continue; }
      if (c === '^' || c === '_') { i++; const a = piece(); items.push({ t: c === '^' ? 'sup' : 'sub', a }); continue; }
      if (c === '√') { i++; const a = piece(); items.push({ t: 'sqrt', a }); continue; }
      if (c === '/') { i++; items.push({ t: 'slash' }); continue; }
      let m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
      if (m) { items.push({ t: 'txt', s: m[0] }); i += m[0].length; continue; }
      items.push({ t: 'txt', s: c === '-' ? '−' : c }); i++;
    }
    return fracs(items);
  };
  const piece = () => {   // what follows ^ _ √: a group (its brackets dropped) or one number / letter run
    if (s[i] === '(' || s[i] === '{') { const close = s[i] === '(' ? ')' : '}'; i++; const inner = row([close]); i++; return inner; }
    if (s[i] === '-' || s[i] === '−') { i++; const rest = piece(); return { t: 'row', items: [{ t: 'txt', s: '−' }].concat(rest.t === 'row' ? rest.items : [rest]) }; }
    const m = s.slice(i).match(/^(\d+\.?\d*|[A-Za-zΔπα-ω°]+|.)/);
    i += m[0].length;
    return { t: 'row', items: [{ t: 'txt', s: m[0] }] };
  };
  // a/b: the numerator runs back to the last + − × ÷ = (or the start), the denominator on to the next one
  const BREAK = new Set(['+', '−', '×', '÷', '=', ',', '→', '⇌', '<', '>', '≈', '·']);
  const isBreak = it => it.t === 'txt' && BREAK.has(it.s.trim()) || it.t === 'txt' && it.s === ' ' && false;
  function fracs(items) {
    let k;
    while ((k = items.findIndex(it => it.t === 'slash')) >= 0) {
      let a = k - 1; while (a >= 0 && !isBreak(items[a]) && items[a].t !== 'slash') a--;
      let b = k + 1; while (b < items.length && !isBreak(items[b]) && items[b].t !== 'slash') b++;
      const strip = list => { const l = trimSp(list); return l.length === 1 && l[0].t === 'grp' && l[0].open === '(' ? l[0].a : { t: 'row', items: l }; };
      const num = strip(items.slice(a + 1, k)), den = strip(items.slice(k + 1, b));
      if (!num.items || !num.items.length || !den.items || !den.items.length) { items[k] = { t: 'txt', s: '/' }; continue; }
      const sp = items.slice(a + 1, k).length && items[a + 1].t === 'txt' && items[a + 1].s === ' ';
      items.splice(a + 1, b - a - 1, ...(sp ? [{ t: 'txt', s: ' ' }] : []), { t: 'frac', n: num, d: den });
    }
    return { t: 'row', items };
  }
  const trimSp = l => { let a = 0, b = l.length; while (a < b && l[a].t === 'txt' && l[a].s === ' ') a++; while (b > a && l[b - 1].t === 'txt' && l[b - 1].s === ' ') b--; return l.slice(a, b); };
  return row([]);
}
function txt(s, size, ctx, font) {
  ctx.font = `${size}px ${font}`;
  const w = ctx.measureText(s).width;
  return { w, asc: size * 0.8, desc: size * 0.25, draw(c, x, y) { c.font = `${size}px ${font}`; c.textBaseline = 'alphabetic'; c.fillText(s, x, y); } };
}
const OPS_SP = new Set(['×', '÷', '=', '+', '−', '→', '⇌', '<', '>', '≈', '≤', '≥']);
function box(n, size, ctx, font, depth) {
  const sub = Math.max(6, size * 0.62);
  switch (n.t) {
    case 'txt': {
      const s = !n.unary && OPS_SP.has(n.s) ? ' ' + n.s + ' ' : n.s;
      return txt(s, size, ctx, font);
    }
    case 'row': {
      const kids = [];
      // spaces typed next to an operator are already in its spacing; a minus or plus at the start is a sign
      const isOp = it => it && it.t === 'txt' && OPS_SP.has(it.s);
      const items = n.items.filter((it, k) => !(it.t === 'txt' && it.s === ' ' && (isOp(n.items[k - 1]) || isOp(n.items[k + 1]) || k === 0 || k === n.items.length - 1)));
      items.forEach((it, k) => { if (isOp(it) && (it.s === '−' || it.s === '+') && (k === 0 || isOp(items[k - 1]))) it.unary = true; });
      for (const it of items) {
        if ((it.t === 'sup' || it.t === 'sub') && kids.length) {
          const base = kids.pop(), e = box(it.a, sub, ctx, font, depth + 1), up = it.t === 'sup';
          const shift = up ? Math.max(size * 0.42, base.asc - e.asc * 0.6) : size * 0.22;
          kids.push({ w: base.w + e.w + size * 0.04, asc: up ? Math.max(base.asc, shift + e.asc) : base.asc, desc: up ? base.desc : Math.max(base.desc, shift + e.desc),
            draw(c, x, y) { base.draw(c, x, y); e.draw(c, x + base.w + size * 0.04, y + (up ? -shift : shift)); } });
          continue;
        }
        kids.push(box(it.t === 'sup' || it.t === 'sub' ? it.a : it, size, ctx, font, depth));
      }
      let w = 0, asc = size * 0.8, desc = size * 0.25;
      for (const k of kids) { w += k.w; asc = Math.max(asc, k.asc); desc = Math.max(desc, k.desc); }
      return { w, asc, desc, draw(c, x, y) { let cx = x; for (const k of kids) { k.draw(c, cx, y); cx += k.w; } } };
    }
    case 'grp': {
      const a = box(n.a, size, ctx, font, depth), tall = a.asc + a.desc > size * 1.4;
      if (!tall) {
        const o = txt(n.open, size, ctx, font), cl = txt(n.close, size, ctx, font);
        return { w: o.w + a.w + cl.w, asc: Math.max(a.asc, o.asc), desc: Math.max(a.desc, o.desc), draw(c, x, y) { o.draw(c, x, y); a.draw(c, x + o.w, y); cl.draw(c, x + o.w + a.w, y); } };
      }
      const bw = size * 0.32, top = a.asc + size * 0.05, bot = a.desc + size * 0.05;
      const br = (c, x, y, open, right) => {
        c.save(); c.lineWidth = Math.max(1, size * 0.06); c.strokeStyle = c.fillStyle; c.lineCap = 'round'; c.beginPath();
        const x0 = right ? x + bw * 0.2 : x + bw * 0.8, x1 = right ? x + bw * 0.8 : x + bw * 0.2;
        if (open === '(' || open === ')') { c.moveTo(x0, y - top); c.quadraticCurveTo(x1, y - top + (top + bot) / 2, x0, y + bot); }
        else { c.moveTo(x0, y - top); c.lineTo(x1, y - top); c.lineTo(x1, y + bot); c.lineTo(x0, y + bot); }
        c.stroke(); c.restore();
      };
      return { w: a.w + bw * 2, asc: top, desc: bot, draw(c, x, y) { br(c, x, y, n.open, false); a.draw(c, x + bw, y); br(c, x + bw + a.w, y, n.close, true); } };
    }
    case 'frac': {
      const fs = depth ? Math.max(7, size * 0.85) : size;
      const a = box(n.n, fs, ctx, font, depth + 1), b = box(n.d, fs, ctx, font, depth + 1);
      const axis = size * 0.3, gap = size * 0.12, pad = size * 0.12, w = Math.max(a.w, b.w) + pad * 2, lw = Math.max(1, size * 0.06);
      return { w: w + size * 0.08, asc: axis + gap + a.asc + a.desc, desc: Math.max(size * 0.25, gap + b.asc + b.desc - axis),
        draw(c, x, y) {
          a.draw(c, x + (w - a.w) / 2, y - axis - gap - a.desc);
          b.draw(c, x + (w - b.w) / 2, y - axis + gap + b.asc);
          c.save(); c.lineWidth = lw; c.strokeStyle = c.fillStyle; c.beginPath(); c.moveTo(x + size * 0.04, y - axis); c.lineTo(x + w + size * 0.04, y - axis); c.stroke(); c.restore();
        } };
    }
    case 'sqrt': {
      const a = box(n.a, size, ctx, font, depth), rw = size * 0.55, top = a.asc + size * 0.12, lw = Math.max(1, size * 0.06);
      return { w: rw + a.w + size * 0.1, asc: top + lw, desc: a.desc,
        draw(c, x, y) {
          c.save(); c.lineWidth = lw; c.strokeStyle = c.fillStyle; c.lineJoin = 'round'; c.beginPath();
          c.moveTo(x, y - size * 0.3); c.lineTo(x + rw * 0.25, y - size * 0.38); c.lineTo(x + rw * 0.55, y + a.desc * 0.8); c.lineTo(x + rw, y - top); c.lineTo(x + rw + a.w + size * 0.08, y - top);
          c.stroke(); c.restore();
          a.draw(c, x + rw + size * 0.04, y);
        } };
    }
    case 'slash': return txt('/', size, ctx, font);
  }
  return txt('', size, ctx, font);
}
/** "(a)/(b)" -> "a/b" style text without the 2-D bits, for plain places (toasts) */
const plain = s => String(s).replace(/\^\(([^()]*)\)/g, (m, e) => [...e].map(c => SUP_CH[c] || c).join('')).replace(/\^(-?\d+)/g, (m, e) => [...e].map(c => SUP_CH[c] || c).join('')).replace(/\*/g, '×');

window.BoardMath = { evaluate, analyze, notebook, format, parse, tokenize, layout, plain, fmtNum, UNITS, LIB, isName, _t: { solveRel, tidy, resolve } };
})();
