'use strict';
/* Board — Chem+ atom viewer (atoms.js): watch the atoms of a reaction move.
 * The equation is balanced, every molecule is built (Board's own structures), and each reactant atom is
 * matched to a product atom of the same element so that as few bonds as possible break and form
 * (a greedy start, then swaps until nothing improves). Then it animates:
 *   1. bonds that break flash red and let go
 *   2. atoms travel to where they end up (electrons e⁻ travel too in a redox reaction)
 *   3. new bonds glow green as they form
 * with a line of explanation for each step ("H moves from Cl to N: a proton transfer").
 * It shows where the atoms end up, not the true step-by-step mechanism.
 * Also draws atom shell (Bohr) diagrams: shells(el, q), parseAtom(text), drawShells(ctx, obj, font).
 * Exposes window.BoardAtoms = { plan, mount, EXAMPLES, oxStates, match, shells, parseAtom, drawShells }.
 */
(() => {
const Mol = window.BoardMol, Rx = window.BoardReact;
const EL = Mol.EL;
const err = m => { const e = new Error(m); e.chem = true; return e; };

const EXAMPLES = [
  ['HCl + NH3 -> NH4Cl', 'Acid and base: a proton jumps'],
  ['H2 + O2 -> H2O', 'Hydrogen burns'],
  ['CH4 + O2 -> CO2 + H2O', 'Methane burns'],
  ['Zn + CuSO4 -> ZnSO4 + Cu', 'Zinc steals copper\'s place (redox)'],
  ['Na + Cl2 -> NaCl', 'Sodium gives chlorine electrons'],
  ['N2 + H2 -> NH3', 'Haber process'],
  ['CH4 + Cl2 -> CH3Cl + HCl', 'Chlorine swaps in for hydrogen'],
  ['C2H4 + H2 -> C2H6', 'Adding across a double bond'],
  ['CH3COOH + C2H5OH -> CH3COOC2H5 + H2O', 'Making an ester'],
  ['CaCO3 -> CaO + CO2', 'Limestone breaks down'],
  ['H2O2 -> H2O + O2', 'Peroxide falls apart'],
  ['Fe2O3 + CO -> Fe + CO2', 'Iron from its ore'],
  ['AgNO3 + NaCl -> AgCl + NaNO3', 'Ions swap partners'],
  ['C6H12O6 + O2 -> CO2 + H2O', 'Respiration'],
];

// ------------------------------------------------------------ chemistry of the picture
const pk = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
/** oxidation state of each atom: bond electrons go to the more electronegative atom */
function oxStates(atoms, bonds) {
  const ox = atoms.map(a => a.q || 0);
  for (const b of bonds) {
    const A = atoms[b.a], B = atoms[b.b], ea = (EL[A.el] || {}).en || 2, eb = (EL[B.el] || {}).en || 2;
    if (Math.abs(ea - eb) < 1e-9) continue;
    if (ea > eb) { ox[b.a] -= b.o; ox[b.b] += b.o; } else { ox[b.a] += b.o; ox[b.b] -= b.o; }
  }
  return ox;
}
const cleanF = s => s.replace(/\((s|l|g|aq)\)$/, '').replace(/[↑↓]$/, '').trim();

/** lay a side out: each species is a block of its copies (columns of up to 4), blocks in a row */
function buildSide(list) {
  const atoms = [], bonds = [], blocks = [], mols = [];
  let x = 0;
  list.forEach((sp, si) => {
    const copies = [];
    for (let k = 0; k < sp.coef; k++) {
      const m = Mol.build(sp.f);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const a of m.atoms) { x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); y0 = Math.min(y0, a.y); y1 = Math.max(y1, a.y); }
      copies.push({ m, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
    }
    const rows = Math.min(4, copies.length), cols = Math.ceil(copies.length / rows);
    const cw = Math.max(...copies.map(c => c.w)), ch = Math.max(...copies.map(c => c.h)) + 0.25;
    const bw = cols * cw + (cols - 1) * 0.3, bh = rows * ch;
    copies.forEach((c, k) => {
      const col = Math.floor(k / rows), row = k % rows;
      const ox = x + col * (cw + 0.3) + cw / 2 - c.cx, oy = -bh / 2 + row * ch + ch / 2 - c.cy;
      const off = atoms.length;
      for (const a of c.m.atoms) atoms.push({ el: a.el, q: a.q || 0, x: a.x + ox, y: a.y + oy, mol: -1, sp: si });
      for (const b of c.m.bonds) bonds.push({ a: b.a + off, b: b.b + off, o: b.o });
      // each connected piece is a molecule (or an ion)
      const par = c.m.atoms.map((_, k) => k), f = k => (par[k] === k ? k : (par[k] = f(par[k])));
      for (const b of c.m.bonds) par[f(b.a)] = f(b.b);
      const byRoot = new Map();
      c.m.atoms.forEach((_, k) => { const r = f(k); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(off + k); });
      for (const ids of byRoot.values()) { for (const k of ids) atoms[k].mol = mols.length; mols.push({ sp: si, ids, n: ids.length }); }
    });
    blocks.push({ x0: x, x1: x + bw, y0: -bh / 2, y1: bh / 2, f: sp.f, coef: sp.coef });
    x += bw + 1.3;
  });
  const w = x - 1.3;
  for (const a of atoms) a.x -= w / 2;
  for (const b of blocks) { b.x0 -= w / 2; b.x1 -= w / 2; }
  return { atoms, bonds, blocks, mols, w };
}

/** match reactant atoms to product atoms: fewest bonds broken + made, then shortest trips */
function match(R, P) {
  const n = R.atoms.length;
  const pb = new Map(P.bonds.map(b => [pk(b.a, b.b), b.o]));
  const radj = R.atoms.map(() => []);
  R.bonds.forEach((b, i) => { radj[b.a].push(i); radj[b.b].push(i); });
  const groups = new Map();
  R.atoms.forEach((a, i) => { if (!groups.has(a.el)) groups.set(a.el, { r: [], p: [] }); groups.get(a.el).r.push(i); });
  P.atoms.forEach((a, i) => { if (!groups.has(a.el)) groups.set(a.el, { r: [], p: [] }); groups.get(a.el).p.push(i); });
  for (const [el, g] of groups) if (g.r.length !== g.p.length) throw err('The atoms of ' + el + ' do not balance');
  const dist = (i, j) => Math.hypot(R.atoms[i].x - P.atoms[j].x, R.atoms[i].y - P.atoms[j].y);
  const sig = (side, i) => { const out = []; for (const b of side.bonds) { if (b.a === i) out.push(side.atoms[b.b].el + b.o); else if (b.b === i) out.push(side.atoms[b.a].el + b.o); } return out.sort().join(''); };
  const bondScore = (b, map) => { const o = pb.get(pk(map[b.a], map[b.b])); return o === undefined ? 0 : o === b.o ? 1 : 0.6; };
  const W_D = 0.002;
  const total = map => R.bonds.reduce((s, b) => s - 2 * bondScore(b, map), 0) + map.reduce((s, j, i) => s + W_D * dist(i, j), 0);
  const climb = map => {
    let improved = true, guard = 0;
    while (improved && guard++ < 40) {
      improved = false;
      for (const g of groups.values()) {
        const ids = g.r;
        for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
          const i = ids[x], j = ids[y];
          const touched = new Set([...radj[i], ...radj[j]]);
          let before = 0, after = 0;
          for (const bi of touched) before += bondScore(R.bonds[bi], map);
          before = -2 * before + W_D * (dist(i, map[i]) + dist(j, map[j]));
          [map[i], map[j]] = [map[j], map[i]];
          for (const bi of touched) after += bondScore(R.bonds[bi], map);
          after = -2 * after + W_D * (dist(i, map[i]) + dist(j, map[j]));
          if (after < before - 1e-9) improved = true; else [map[i], map[j]] = [map[j], map[i]];
        }
      }
    }
    return map;
  };
  // a greedy start: same neighbours first, then nearest
  const greedy = () => {
    const map = new Array(n);
    for (const g of groups.values()) {
      const free = new Set(g.p);
      const order = [...g.r].sort((a, b) => R.atoms[a].x - R.atoms[b].x);
      for (const i of order) {
        const si = sig(R, i);
        let best = null, bs = Infinity;
        for (const j of free) { const s = (sig(P, j) === si ? 0 : 10) + dist(i, j); if (s < bs) { bs = s; best = j; } }
        map[i] = best; free.delete(best);
      }
    }
    return map;
  };
  let rnd = 12345;
  const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648;
  let best = climb(greedy()), bestS = total(best);
  const tries = n > 80 ? 3 : 8;
  for (let t = 0; t < tries; t++) {
    const map = new Array(n);
    for (const g of groups.values()) { const p = [...g.p]; for (let k = p.length - 1; k > 0; k--) { const r = Math.floor(rand() * (k + 1)); [p[k], p[r]] = [p[r], p[k]]; } g.r.forEach((i, k) => { map[i] = p[k]; }); }
    climb(map);
    const s = total(map);
    if (s < bestS - 1e-9) { best = map; bestS = s; }
  }
  return best;
}

const SUB = '₀₁₂₃₄₅₆₇₈₉', SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻' };
const pretty = f => (window.BoardChem && window.BoardChem.formatChem) ? window.BoardChem.formatChem(f) : f.replace(/\^([0-9]*[+-])/g, (m, c) => [...c].map(x => SUP[x]).join('')).replace(/([A-Za-z)])(\d+)/g, (m, a, d) => a + [...d].map(x => SUB[x]).join(''));
const chg = q => (q ? (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '−') : '');
const supChg = q => (q ? [...(Math.abs(q) > 1 ? String(Math.abs(q)) : '')].map(x => SUP[x]).join('') + (q > 0 ? '⁺' : '⁻') : '');
const bondTxt = (a, b, o) => a + (o === 1 ? '–' : o === 2 ? '=' : '≡') + b;
const sign = x => (x > 0 ? '+' + x : String(x));
const plural = (k, s) => (k > 1 ? k + ' × ' : '') + s;

/** work out the whole picture of a reaction */
function plan(eqText) {
  const CP = window.BoardChemPlus;
  const sp = CP.species(eqText);
  if (sp.list.some(s => /^e\^?-?$/.test(s.f) || /^e\^-/.test(s.f))) throw err('Half-equations with e⁻ cannot be shown: type the whole reaction');
  const list = sp.list.map(s => ({ ...s, f: cleanF(s.f) }));
  const R = buildSide(list.filter(s => s.side > 0)), P = buildSide(list.filter(s => s.side < 0));
  if (R.atoms.length > 160) throw err('Too many atoms to animate (' + R.atoms.length + ')');
  if (!R.atoms.length || !P.atoms.length) throw err('Type reactants and products');
  const map = match(R, P), inv = [];
  map.forEach((j, i) => { inv[j] = i; });
  const pb = new Map(P.bonds.map(b => [pk(b.a, b.b), b]));
  const rbMapped = new Map(R.bonds.map(b => [pk(map[b.a], map[b.b]), b]));
  const broken = [], kept = [], changed = [], formed = [];
  for (const b of R.bonds) {
    const q = pb.get(pk(map[b.a], map[b.b]));
    if (!q) broken.push(b); else if (q.o === b.o) kept.push({ a: b.a, b: b.b, o: b.o, o2: b.o }); else changed.push({ a: b.a, b: b.b, o: b.o, o2: q.o });
  }
  for (const b of P.bonds) if (!rbMapped.has(pk(b.a, b.b))) formed.push({ a: inv[b.a], b: inv[b.b], o: b.o });   // in reactant atom numbers
  // narration
  const steps = { break: [], move: [], electrons: [], form: [], sum: [] };
  const tally = (arr, key) => { const m = new Map(); for (const k of arr) m.set(k, (m.get(k) || 0) + 1); for (const [k, c] of m) steps[key].push(plural(c, k)); };
  const el = i => R.atoms[i].el;
  tally(broken.map(b => bondTxt(...[el(b.a), el(b.b)].sort(), b.o) + ' breaks'), 'break');
  tally(changed.map(b => bondTxt(...[el(b.a), el(b.b)].sort(), b.o) + ' becomes ' + bondTxt(...[el(b.a), el(b.b)].sort(), b.o2)), 'break');
  tally(formed.map(b => bondTxt(...[el(b.a), el(b.b)].sort(), b.o) + ' forms'), 'form');
  // atom moves: partners lost and gained
  const nb = (bonds, i) => bonds.filter(b => b.a === i || b.b === i).map(b => (b.a === i ? b.b : b.a));
  const moves = [];
  const oxR0 = oxStates(R.atoms, R.bonds), oxP0 = oxStates(P.atoms, P.bonds);
  const productCharged = P.atoms.some(a => a.q);
  for (let i = 0; i < R.atoms.length; i++) {
    const lost = broken.filter(b => b.a === i || b.b === i).map(b => el(b.a === i ? b.b : b.a));
    const gained = formed.filter(b => b.a === i || b.b === i).map(b => el(b.a === i ? b.b : b.a));
    if (!lost.length && !gained.length) continue;
    const L = [...new Set(lost)].join(' and '), G = [...new Set(gained)].join(' and ');
    let t;
    if (lost.length && gained.length) {
      t = el(i) + ' moves from ' + L + ' to ' + G;
      if (el(i) === 'H' && productCharged && R.atoms[i].q === 0 && nb(R.bonds, i).length === 1 && oxR0[i] === oxP0[map[i]]) t += ' (a proton transfer: the acid gives H⁺ to the base)';
    } else if (lost.length) {
      if (nb(R.bonds, i).length === lost.length) t = el(i) + ' lets go of ' + L;
      else continue;
    } else t = el(i) + ' bonds to ' + G;
    moves.push(t);
  }
  tally(moves, 'move');
  // ions
  const ionLines = [];
  const molName = (side, m, list) => {   // NH4, SO4, OH: elements in the order the formula wrote them
    const f = list[m.sp].f, cnt = new Map();
    for (const k of m.ids) cnt.set(side.atoms[k].el, (cnt.get(side.atoms[k].el) || 0) + 1);
    const els = [...cnt.keys()].sort((a, b) => f.indexOf(a) - f.indexOf(b));
    const q = m.ids.reduce((t, k) => t + side.atoms[k].q, 0);
    return { q, txt: pretty(els.map(e => e + (cnt.get(e) > 1 ? cnt.get(e) : '')).join('') + (q ? '^' + (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '-') : '')) };
  };
  const rList = list.filter(x => x.side > 0), pList = list.filter(x => x.side < 0);
  const sameIon = (from, to, m, mapTo) => {   // the same atoms make one molecule with the same charge on the other side
    const ids = m.ids.map(k => mapTo[k]);
    const mol = to.atoms[ids[0]].mol, tm = to.mols[mol];
    return tm.n === m.n && ids.every(k => to.atoms[k].mol === mol) && molName(to, tm, from === R ? pList : rList).q === molName(from, m, from === R ? rList : pList).q;
  };
  for (const m of P.mols) { const nm = molName(P, m, pList); if (nm.q && !sameIon(P, R, m, inv)) ionLines.push(nm.txt + ' forms (an ion)'); }
  for (const m of R.mols) { const nm = molName(R, m, rList); if (nm.q && !sameIon(R, P, m, map)) ionLines.push(nm.txt + (m.n === 1 ? ' stops being an ion' : ' is no longer an ion')); }
  tally(ionLines, 'move');
  const ionicP = P.mols.some(m => m.ids.reduce((t, k) => t + P.atoms[k].q, 0) !== 0);
  // electrons
  const oxR = oxStates(R.atoms, R.bonds), oxP = oxStates(P.atoms, P.bonds);
  const d = R.atoms.map((a, i) => oxP[map[i]] - oxR[i]);
  const donors = [], takers = [];
  d.forEach((x, i) => { if (x > 0) donors.push([i, x]); else if (x < 0) takers.push([i, -x]); });
  const eTotal = donors.reduce((s, x) => s + x[1], 0);
  const elec = [];
  if (eTotal > 0) {
    const grp = new Map();
    R.atoms.forEach((a, i) => { if (d[i]) { const k = a.el + '|' + oxR[i] + '|' + oxP[map[i]]; grp.set(k, (grp.get(k) || 0) + 1); } });
    for (const [k, c] of grp) {
      const [e, o1, o2] = k.split('|'); const dd = o2 - o1;
      steps.electrons.push(plural(c, e) + (dd > 0 ? ' loses ' + dd + ' e⁻ (oxidised, ' + sign(+o1) + ' → ' + sign(+o2) + ')' : ' gains ' + -dd + ' e⁻ (reduced, ' + sign(+o1) + ' → ' + sign(+o2) + ')'));
    }
    steps.electrons.push(eTotal + ' electron' + (eTotal > 1 ? 's' : '') + ' move in all: a redox reaction');
    // particles: pair donors with takers
    const D = donors.map(x => [...x]), T = takers.map(x => [...x]);
    let a = 0, b = 0;
    while (a < D.length && b < T.length && elec.length < 400) {
      elec.push({ from: D[a][0], to: T[b][0] });
      if (--D[a][1] === 0) a++;
      if (--T[b][1] === 0) b++;
    }
  }
  steps.sum.push(broken.length + ' bond' + (broken.length === 1 ? '' : 's') + ' broken, ' + formed.length + ' made' + (changed.length ? ', ' + changed.length + ' changed' : ''));
  if (ionicP) steps.sum.push('The ions in the product are held by attraction (ionic), not shared bonds');
  try { const h = CP.bondEnthalpy(sp.text); steps.sum.push('From bond enthalpies: ΔH ≈ ' + Math.round(h.H) + ' kJ/mol (' + (Math.abs(h.H) < 10 ? 'about zero: the bonds made and broken cancel' : h.H < 0 ? 'exothermic' : 'endothermic') + ')'); } catch { /* ionic or no data */ }
  if (!broken.length && !formed.length && !changed.length && !eTotal) steps.sum.push(ionicP ? 'The ions just swap partners: no bonds break or form, and no electrons move' : 'Nothing changes: the same bonds before and after');
  return { text: sp.text, R, P, map, broken, kept, changed, formed, elec, eTotal, steps, oxR, oxP };
}

// ------------------------------------------------------------ the viewer
const PH = [   // phases: name, seconds
  ['start', 0.7], ['break', 1.2], ['move', 2.4], ['form', 1.2], ['end', 1.0],
];
const PH_T = PH.reduce((s, p) => s + p[1], 0);
const ease = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = t => Math.max(0, Math.min(1, t));

function mount(root, opts = {}) {
  const h = (tag, props, ...kids) => { const e = document.createElement(tag); const { dataset, ...rest } = props || {}; Object.assign(e, rest); Object.assign(e.dataset, dataset || {}); for (const k of kids) if (k != null) e.append(k); return e; };
  root.innerHTML = '';
  const inp = h('input', { type: 'text', placeholder: 'e.g. HCl + NH3 -> NH4Cl', autocomplete: 'off', spellcheck: false, autocapitalize: 'off', className: 'atomEq' });
  const ex = h('select', { className: 'atomEx', title: 'Examples' }, h('option', { value: '', textContent: 'Examples…' }), ...EXAMPLES.map(([e, n]) => h('option', { value: e, textContent: n + ':  ' + e })));
  const go = h('button', { className: 'btn small', textContent: 'Show', title: 'Balance it and show the atoms (Enter)' });
  const eqLine = h('div', { className: 'atomEqLine' });
  const cv = h('canvas', { className: 'atomCanvas' });
  const phase = h('div', { className: 'atomPhase' });
  const play = h('button', { className: 'btn small', textContent: '❚❚', title: 'Play / pause (space)' });
  const step = h('button', { className: 'btn small', textContent: 'Step ▸', title: 'Go to the next step' });
  const back = h('button', { className: 'btn small', textContent: '↺', title: 'From the start' });
  const speed = h('select', { className: 'atomSpeed', title: 'Speed' }, ...[['0.5', '½×'], ['1', '1×'], ['2', '2×']].map(([v, t]) => h('option', { value: v, textContent: t, selected: v === '1' })));
  const look = h('button', { className: 'btn small', textContent: 'Letters', title: 'Balls or letters' });
  const write = h('button', { className: 'btn small', textContent: 'Write on board', title: 'Write the equation and what happens on the board' });
  const steps = h('div', { className: 'atomSteps' });
  const errBox = h('div', { className: 'err' });
  const honest = h('div', { className: 'note', textContent: 'Shows where each atom ends up (the fewest bonds broken), not the real step-by-step mechanism.' });
  root.append(h('div', { className: 'crow' }, inp, go), h('div', { className: 'crow' }, ex), eqLine, cv, phase, h('div', { className: 'seg atomCtl' }, back, play, step, speed, look, write), errBox, steps, honest);
  const c = cv.getContext('2d');
  let P = null, t = 0, playing = false, last = 0, raf = 0, balls = true, stopAt = null;

  function load(eq) {
    errBox.textContent = '';
    try { P = plan(eq); } catch (e) { P = null; errBox.textContent = e && e.chem ? e.message : 'Could not read that equation'; render(); renderSteps(); return false; }
    inp.value = eq;
    eqLine.textContent = pretty(P.text.replace('->', '→').replace('<=>', '⇌'));
    t = 0; stopAt = null; renderSteps(); setPlaying(true);
    return true;
  }
  function renderSteps() {
    steps.innerHTML = '';
    if (!P) return;
    const sec = (key, title) => { if (!P.steps[key].length) return; steps.append(h('div', { className: 'atomStepHead', textContent: title, dataset: { k: key } })); for (const l of P.steps[key]) steps.append(h('div', { className: 'line', textContent: l })); };
    sec('break', '1. Bonds break'); sec('move', '2. Atoms move'); sec('electrons', 'Electrons'); sec('form', '3. New bonds form'); sec('sum', 'In all');
  }
  function lines() {
    if (!P) return [];
    const out = ['Atoms in ' + P.text];
    const add = (title, k) => { if (P.steps[k].length) out.push(title + ': ' + P.steps[k].join('; ')); };
    add('Bonds break', 'break'); add('Atoms move', 'move'); add('Electrons', 'electrons'); add('New bonds', 'form'); add('In all', 'sum');
    return out;
  }
  function setPlaying(on) { playing = on; play.textContent = on ? '❚❚' : '▶'; if (on) { if (t >= PH_T) t = 0; last = performance.now(); loop(); } }
  function loop() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(now => {
      if (!root.isConnected || root.closest('[hidden]')) { playing = false; play.textContent = '▶'; return; }
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (playing) {
        t += dt * +speed.value;
        if (stopAt !== null && t >= stopAt) { t = stopAt; stopAt = null; playing = false; play.textContent = '▶'; }
        if (t >= PH_T) { t = PH_T; playing = false; play.textContent = '▶'; }
      }
      render();
      if (playing) loop();
    });
  }
  function phaseAt(tt) { let a = 0; for (const [n, d] of PH) { if (tt < a + d) return { n, p: (tt - a) / d, a, d }; a += d; } return { n: 'end', p: 1, a: PH_T - 1, d: 1 }; }
  const phaseStart = n => { let a = 0; for (const [m, d] of PH) { if (m === n) return a; a += d; } return PH_T; };

  // ---------------------------------------------------------------- drawing
  function render() {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 340, H = cv.clientHeight || 220;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    if (!P) { phase.textContent = ''; c.fillStyle = '#868e96'; c.font = '14px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('Type a reaction above', W / 2, H / 2); return; }
    const { R, P: Q, map } = P;
    // fit both layouts
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of [R, Q]) for (const a of s.atoms) { x0 = Math.min(x0, a.x); x1 = Math.max(x1, a.x); y0 = Math.min(y0, a.y); y1 = Math.max(y1, a.y); }
    const pad = 0.9, s = Math.min(W / (x1 - x0 + 2 * pad), (H - 22) / (y1 - y0 + 2 * pad), 60);
    const ox = W / 2 - (x0 + x1) / 2 * s, oy = (H - 18) / 2 - (y0 + y1) / 2 * s;
    const ph = phaseAt(t);
    const tm = ph.n === 'start' || ph.n === 'break' ? 0 : ph.n === 'move' ? ease(ph.p) : 1;
    // atom positions
    const pos = R.atoms.map((a, i) => {
      const b = Q.atoms[map[i]];
      const m = R.mols[a.mol];
      // one curve per molecule, so molecules that stay whole keep their shape
      let cxs = 0, cys = 0, cxe = 0, cye = 0;
      for (const k of m.ids) { cxs += R.atoms[k].x; cys += R.atoms[k].y; cxe += Q.atoms[map[k]].x; cye += Q.atoms[map[k]].y; }
      const dx = (cxe - cxs) / m.n, dy = (cye - cys) / m.n, L = Math.hypot(dx, dy) || 1;
      const bend = (a.mol % 2 ? 1 : -1) * Math.min(1.6, L * 0.3);
      const cx = (a.x + b.x) / 2 - dy / L * bend, cy = (a.y + b.y) / 2 + dx / L * bend;
      const u = tm, x = (1 - u) * (1 - u) * a.x + 2 * u * (1 - u) * cx + u * u * b.x, y = (1 - u) * (1 - u) * a.y + 2 * u * (1 - u) * cy + u * u * b.y;
      return [ox + x * s, oy + y * s];
    });
    const r = balls ? s * 0.3 : s * 0.26;
    const bondLine = (i, j, o, col, alpha, frac = 1, wid = 1) => {
      const [ax, ay] = pos[i], [bx, by] = pos[j], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 1e-3 || alpha <= 0) return;
      const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, rr = balls ? r * 0.6 : r * 1.05;
      if (2 * rr >= L) return;
      const g = Math.max(2.4, s * 0.09), offs = o === 2 ? [-g, g] : o === 3 ? [-g * 1.6, 0, g * 1.6] : [0];
      const sx = ax + ux * rr, sy = ay + uy * rr, ex = bx - ux * rr, ey = by - uy * rr, mx = (sx + ex) / 2, my = (sy + ey) / 2, hl = frac / 2;
      c.save(); c.globalAlpha = alpha; c.strokeStyle = col; c.lineWidth = Math.max(1.5, s * 0.07) * wid; c.lineCap = 'round';
      c.beginPath();
      for (const of of offs) { c.moveTo(mx + (sx - mx) * hl * 2 + nx * of, my + (sy - my) * hl * 2 + ny * of); c.lineTo(mx + (ex - mx) * hl * 2 + nx * of, my + (ey - my) * hl * 2 + ny * of); }
      c.stroke(); c.restore();
    };
    const INK = '#343a40', RED = '#e03131', GREEN = '#2f9e44';
    // labels under the blocks
    const blockLabels = (side, alpha) => {
      if (alpha <= 0) return;
      c.save(); c.globalAlpha = alpha; c.fillStyle = '#868e96'; c.font = '600 13px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      side.blocks.forEach((b, k) => {
        c.fillText((b.coef > 1 ? b.coef + ' ' : '') + pretty(b.f), ox + (b.x0 + b.x1) / 2 * s, H - 6);
        if (k) c.fillText('+', ox + (side.blocks[k - 1].x1 + b.x0) / 2 * s, H - 6);
      });
      c.restore();
    };
    blockLabels(R, 1 - clamp01(tm * 3));
    blockLabels(Q, clamp01(tm * 3 - 2));
    // kept bonds
    for (const b of P.kept) bondLine(b.a, b.b, b.o, INK, 1);
    for (const b of P.changed) {
      const o = ph.n === 'form' && ph.p > 0.5 || ph.n === 'end' ? b.o2 : b.o;
      const hot = ph.n === 'break' || ph.n === 'form';
      bondLine(b.a, b.b, o, hot ? (ph.n === 'break' ? RED : GREEN) : INK, 1);
    }
    // breaking bonds
    for (const b of P.broken) {
      let a = 0, col = INK, wid = 1;
      if (ph.n === 'start') a = 1;
      else if (ph.n === 'break') { col = RED; a = 1 - 0.55 * ph.p; wid = 1 + 0.6 * Math.abs(Math.sin(ph.p * Math.PI * 3)); }
      else if (ph.n === 'move') { col = RED; a = 0.45 * (1 - clamp01(ph.p * 3)); }
      if (a > 0) { if (ph.n !== 'start') c.setLineDash([Math.max(3, s * 0.12), Math.max(3, s * 0.1)]); bondLine(b.a, b.b, b.o, col, a, 1, wid); c.setLineDash([]); }
    }
    // forming bonds
    for (const b of P.formed) {
      if (ph.n === 'form') bondLine(b.a, b.b, b.o, GREEN, 1, ease(clamp01(ph.p * 1.4)), 1 + 0.5 * (1 - ph.p));
      else if (ph.n === 'end') { bondLine(b.a, b.b, b.o, ph.p < 0.6 ? GREEN : INK, 1); }
    }
    // atoms
    const active = new Set();
    for (const b of [...P.broken, ...P.formed, ...P.changed]) { active.add(b.a); active.add(b.b); }
    for (const e of P.elec) { active.add(e.from); active.add(e.to); }
    const glow = ph.n === 'break' || ph.n === 'move' || ph.n === 'form';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    R.atoms.forEach((a, i) => {
      const [x, y] = pos[i], E = EL[a.el] || { col: '#cccccc' };
      const q = tm < 0.5 ? a.q : Q.atoms[map[i]].q;
      if (glow && active.has(i)) { c.save(); c.globalAlpha = 0.22; c.fillStyle = '#fab005'; c.beginPath(); c.arc(x, y, r * 1.55, 0, Math.PI * 2); c.fill(); c.restore(); }
      if (balls) {
        c.beginPath(); c.arc(x, y, a.el === 'H' ? r * 0.8 : r, 0, Math.PI * 2); c.fillStyle = E.col; c.fill();
        c.lineWidth = 1; c.strokeStyle = '#343a40'; c.stroke();
        const n = parseInt(E.col.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
        c.fillStyle = lum > 0.55 ? '#212529' : '#ffffff';
        c.font = `600 ${Math.max(9, r * (a.el.length > 1 ? 0.8 : 0.95))}px system-ui, sans-serif`;
      } else { c.fillStyle = Mol.labelColor(a.el); c.font = `600 ${Math.max(10, r * 1.5)}px Cambria, Georgia, serif`; }
      c.fillText(a.el, x, y + 0.5);
      if (q) { c.fillStyle = q > 0 ? '#1c7ed6' : '#e03131'; c.font = `700 ${Math.max(9, r * 0.85)}px system-ui, sans-serif`; c.fillText(chg(q), x + r * 0.95, y - r * 0.85); }
    });
    // electrons
    if (P.elec.length && (ph.n === 'move' || ph.n === 'break' && ph.p > 0.6)) {
      const shown = P.elec.slice(0, 24), u = ph.n === 'move' ? ease(clamp01(ph.p * 1.15)) : 0;
      shown.forEach((e, k) => {
        const [ax, ay] = pos[e.from], [bx, by] = pos[e.to];
        const ang = k * 2.39996, jitter = r * 0.55;
        const lift = Math.sin(u * Math.PI) * s * 0.6;
        const x = ax + (bx - ax) * u + Math.cos(ang) * jitter, y = ay + (by - ay) * u + Math.sin(ang) * jitter - lift;
        c.beginPath(); c.arc(x, y, Math.max(3, s * 0.08), 0, Math.PI * 2); c.fillStyle = '#fab005'; c.fill(); c.strokeStyle = '#e67700'; c.lineWidth = 1; c.stroke();
        if (k < 6) { c.fillStyle = '#e67700'; c.font = `700 ${Math.max(9, s * 0.18)}px system-ui, sans-serif`; c.fillText('e⁻', x + s * 0.17, y - s * 0.14); }
      });
    }
    // phase text
    const say = { start: 'Reactants', break: '1. Bonds break' + (P.broken.length || P.changed.length ? '' : ' (none here)'), move: '2. Atoms move' + (P.eTotal ? ' and ' + P.eTotal + ' e⁻ go across' : ''), form: '3. New bonds form' + (P.formed.length || P.changed.length ? '' : ' (none here)'), end: 'Products' }[ph.n];
    if (phase.textContent !== say) {
      phase.textContent = say;
      const key = { break: 'break', move: 'move', form: 'form', end: 'sum' }[ph.n];
      steps.querySelectorAll('.atomStepHead').forEach(x => x.classList.toggle('on', x.dataset.k === key || (ph.n === 'move' && x.dataset.k === 'electrons')));
    }
  }

  // ---------------------------------------------------------------- controls
  const stop = e => e.stopPropagation();
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') load(inp.value); });
  go.addEventListener('click', () => load(inp.value));
  ex.addEventListener('change', () => { if (ex.value) load(ex.value); ex.value = ''; });
  play.addEventListener('click', () => { if (!P) return; stopAt = null; setPlaying(!playing); });
  step.addEventListener('click', () => {
    if (!P) return;
    const ph = phaseAt(t);
    let next = ph.a + ph.d;
    if (t >= PH_T - 1e-6) { t = 0; next = phaseStart('break'); render(); }
    stopAt = Math.min(PH_T, next); setPlaying(true);
  });
  back.addEventListener('click', () => { if (!P) return; t = 0; stopAt = null; setPlaying(true); });
  look.addEventListener('click', () => { balls = !balls; look.textContent = balls ? 'Letters' : 'Balls'; render(); });
  write.addEventListener('click', () => { const l = lines(); if (l.length && opts.onWrite) opts.onWrite(l); });
  root.addEventListener('keydown', e => { if (e.key === ' ' && e.target === root) { e.preventDefault(); play.click(); } });
  [speed, ex].forEach(x => x.addEventListener('keydown', stop));
  if (window.ResizeObserver) new ResizeObserver(() => render()).observe(cv);
  render();
  return { load, lines, get plan() { return P; }, get t() { return t; }, seek(x) { t = Math.max(0, Math.min(PH_T, x)); playing = false; play.textContent = '▶'; render(); }, PH_T, render };
}


// ------------------------------------------------------------ atom shells (Bohr diagrams)
// electrons per shell: filled in the usual order (1s 2s 2p 3s 3p 4s 3d …), with the real exceptions;
// a positive ion loses electrons from its outer shell first, a negative ion gains them as the next element would
const SUBSHELLS = [[1, 2], [2, 2], [2, 6], [3, 2], [3, 6], [4, 2], [3, 10], [4, 6], [5, 2], [4, 10], [5, 6], [6, 2], [4, 14], [5, 10], [6, 6], [7, 2], [5, 14], [6, 10], [7, 6]];
const SHELL_EXCEPT = { Cr: [2, 8, 13, 1], Cu: [2, 8, 18, 1], Nb: [2, 8, 18, 12, 1], Mo: [2, 8, 18, 13, 1], Ru: [2, 8, 18, 15, 1], Rh: [2, 8, 18, 16, 1], Pd: [2, 8, 18, 18],
  Ag: [2, 8, 18, 18, 1], La: [2, 8, 18, 18, 9, 2], Ce: [2, 8, 18, 19, 9, 2], Gd: [2, 8, 18, 25, 9, 2], Pt: [2, 8, 18, 32, 17, 1], Au: [2, 8, 18, 32, 18, 1],
  Ac: [2, 8, 18, 32, 18, 9, 2], Th: [2, 8, 18, 32, 18, 10, 2], Pa: [2, 8, 18, 32, 20, 9, 2], U: [2, 8, 18, 32, 21, 9, 2], Np: [2, 8, 18, 32, 22, 9, 2], Cm: [2, 8, 18, 32, 25, 9, 2], Lr: [2, 8, 18, 32, 32, 8, 3] };
const SYMS = () => Object.keys((window.BoardMol && window.BoardMol.EL) || {});
function fillShells(e) {
  const sh = [];
  for (const [n, cap] of SUBSHELLS) { if (e <= 0) break; const k = Math.min(cap, e); sh[n - 1] = (sh[n - 1] || 0) + k; e -= k; }
  return Array.from(sh, v => v || 0);
}
/** "Na", "Cl-", "Cl^-", "Fe3+", "Fe^3+", "O2-", "O²⁻" -> { el, q } or null */
function parseAtom(text) {
  const t = String(text || '').trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, c => '0123456789+-'['⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'.indexOf(c)]).replace(/\s+/g, '');
  const m = t.match(/^([A-Z][a-z]?)\^?\(?(\d*)([+-]?)\)?$/);
  if (!m || !SYMS().includes(m[1])) return null;
  if (m[2] && !m[3]) return null;   // Fe3 is not an ion
  const q = m[3] ? (m[3] === '+' ? 1 : -1) * (m[2] ? +m[2] : 1) : 0;
  return Math.abs(q) <= 8 ? { el: m[1], q } : null;
}
/** element (and charge) -> { Z, e, shells: [2, 8, 1], name: 'Na⁺' } */
function shells(el, q = 0) {
  const Z = SYMS().indexOf(el) + 1;
  if (Z < 1) return null;
  let sh = (SHELL_EXCEPT[el] || fillShells(Z)).slice();
  const e = Z - q;
  if (e < 0) return null;
  if (q > 0) { let left = q; for (let n = sh.length - 1; n >= 0 && left > 0; n--) { const k = Math.min(sh[n], left); sh[n] -= k; left -= k; } while (sh.length && !sh[sh.length - 1]) sh.pop(); }
  else if (q < 0) sh = fillShells(e);
  const sup = n => String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
  const name = el + (q ? (Math.abs(q) > 1 ? sup(Math.abs(q)) : '') + (q > 0 ? '⁺' : '⁻') : '');
  return { Z, e, shells: sh, name };
}
/** draw a Bohr diagram object { type:'atom', el, q, x1, y1, x2, y2, color } */
function drawShells(c, o, font) {
  const info = shells(o.el, o.q || 0);
  if (!info) return;
  const x = Math.min(o.x1, o.x2), y = Math.min(o.y1, o.y2), w = Math.abs(o.x2 - o.x1), h = Math.abs(o.y2 - o.y1);
  const labH = Math.min(w, h) * 0.12, S = Math.min(w, h - labH * 1.3), cx = x + w / 2, cy = y + (h - labH * 1.3) / 2;
  const n = info.shells.length, R = S / 2 * 0.94, r0 = Math.max(S * 0.1, R / (n + 1.6) * 1.15), step = n ? (R - r0) / n : 0;
  c.save();
  // shells
  c.lineWidth = Math.max(1, S * 0.008); c.strokeStyle = o.color; c.globalAlpha = 0.55;
  for (let k = 1; k <= n; k++) { c.beginPath(); c.arc(cx, cy, r0 + step * k, 0, Math.PI * 2); c.stroke(); }
  c.globalAlpha = 1;
  // nucleus: protons (and neutrons, roughly) — the symbol on it
  c.beginPath(); c.arc(cx, cy, r0, 0, Math.PI * 2); c.fillStyle = '#ffe3e3'; c.fill(); c.strokeStyle = '#e03131'; c.lineWidth = Math.max(1, S * 0.012); c.stroke();
  c.fillStyle = '#c92a2a'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const fs = Math.max(6, r0 * (o.el.length > 1 ? 0.75 : 0.95));
  c.font = `bold ${fs}px ${font}`; c.fillText(o.el, cx, cy - r0 * 0.12);
  c.font = `${Math.max(5, r0 * 0.34)}px ${font}`; c.fillText(info.Z + 'p', cx, cy + r0 * 0.55);
  // electrons, spread evenly round each shell (the first ones start at the top)
  const dot = Math.max(1.6, Math.min(step * 0.16, S * 0.022));
  info.shells.forEach((k, i) => {
    const rr = r0 + step * (i + 1);
    for (let j = 0; j < k; j++) {
      const a = -Math.PI / 2 + (j / k) * Math.PI * 2 + i * 0.35;
      c.beginPath(); c.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, dot, 0, Math.PI * 2);
      c.fillStyle = '#1c7ed6'; c.fill();
    }
  });
  // ions in brackets with the charge
  if (o.q) {
    c.strokeStyle = o.color; c.lineWidth = Math.max(1, S * 0.012); const b = R + S * 0.03, t = S * 0.05;
    c.beginPath(); c.moveTo(cx - b + t, cy - b); c.lineTo(cx - b, cy - b); c.lineTo(cx - b, cy + b); c.lineTo(cx - b + t, cy + b);
    c.moveTo(cx + b - t, cy - b); c.lineTo(cx + b, cy - b); c.lineTo(cx + b, cy + b); c.lineTo(cx + b - t, cy + b); c.stroke();
    c.fillStyle = o.color; c.font = `bold ${Math.max(6, S * 0.09)}px ${font}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillText((Math.abs(o.q) > 1 ? Math.abs(o.q) : '') + (o.q > 0 ? '+' : '−'), cx + b + S * 0.015, cy - b + S * 0.07);
  }
  // label: Na⁺ 2, 8
  c.fillStyle = o.color; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `${labH}px ${font}`;
  c.fillText(info.name + '   ' + info.shells.join(', '), cx, y + h - labH * 0.15);
  c.restore();
}

window.BoardAtoms = { plan, mount, EXAMPLES, oxStates, match, shells, parseAtom, drawShells };
})();
