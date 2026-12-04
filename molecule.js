'use strict';
/* Board molecules: read a formula (NH3, CH3COOH, CuSO4.5H2O, SO4^2-, "water"...), build atoms + bonds,
   lay them out as a displayed (structural) formula, draw them, and work out formula / molar mass.
   Exposes window.BoardMol. Positions from build() are in bond-length units around (0,0). */
(() => {
// ------------------------------------------------------------ elements
// symbol  mass  electronegativity  valence-electrons  usual valences  colour
const RAW = `H 1.008 2.20 1 1 #ffffff|He 4.0026 0 2 0 #d9ffff|Li 6.94 0.98 1 1 #cc80ff|Be 9.0122 1.57 2 2 #c2ff00|B 10.81 2.04 3 3 #ffb5b5
C 12.011 2.55 4 4 #909090|N 14.007 3.04 5 3 #3050f8|O 15.999 3.44 6 2 #ff0d0d|F 18.998 3.98 7 1 #90e050|Ne 20.180 0 8 0 #b3e3f5
Na 22.990 0.93 1 1 #ab5cf2|Mg 24.305 1.31 2 2 #8aff00|Al 26.982 1.61 3 3 #bfa6a6|Si 28.085 1.90 4 4 #f0c8a0|P 30.974 2.19 5 3,5 #ff8000
S 32.06 2.58 6 2,4,6 #ffff30|Cl 35.45 3.16 7 1,3,5,7 #1ff01f|Ar 39.948 0 8 0 #80d1e3|K 39.098 0.82 1 1 #8f40d4|Ca 40.078 1.00 2 2 #3dff00
Sc 44.956 1.36 3 3 #e6e6e6|Ti 47.867 1.54 4 4 #bfc2c7|V 50.942 1.63 5 5 #a6a6ab|Cr 51.996 1.66 6 3,6 #8a99c7|Mn 54.938 1.55 7 2,4,7 #9c7ac7
Fe 55.845 1.83 8 2,3 #e06633|Co 58.933 1.88 9 2,3 #f090a0|Ni 58.693 1.91 10 2 #50d050|Cu 63.546 1.90 11 2,1 #c88033|Zn 65.38 1.65 12 2 #7d80b0
Ga 69.723 1.81 3 3 #c28f8f|Ge 72.630 2.01 4 4 #668f8f|As 74.922 2.18 5 3,5 #bd80e3|Se 78.971 2.55 6 2,4,6 #ffa100|Br 79.904 2.96 7 1,3,5 #a62929
Kr 83.798 3.00 8 0,2 #5cb8d1|Rb 85.468 0.82 1 1 #702eb0|Sr 87.62 0.95 2 2 #00ff00|Y 88.906 1.22 3 3 #94ffff|Zr 91.224 1.33 4 4 #94e0e0
Nb 92.906 1.6 5 5 #73c2c9|Mo 95.95 2.16 6 6 #54b5b5|Tc 98 1.9 7 7 #3b9e9e|Ru 101.07 2.2 8 3 #248f8f|Rh 102.91 2.28 9 3 #0a7d8c
Pd 106.42 2.20 10 2 #006985|Ag 107.87 1.93 11 1 #c0c0c0|Cd 112.41 1.69 12 2 #ffd98f|In 114.82 1.78 3 3 #a67573|Sn 118.71 1.96 4 2,4 #668080
Sb 121.76 2.05 5 3,5 #9e63b5|Te 127.60 2.1 6 2,4,6 #d47a00|I 126.90 2.66 7 1,3,5,7 #940094|Xe 131.29 2.6 8 0,2,4,6 #429eb0
Cs 132.91 0.79 1 1 #57178f|Ba 137.33 0.89 2 2 #00c900|La 138.91 1.10 3 3 #70d4ff|Ce 140.12 1.12 3 3 #ffffc7|Pr 140.91 1.13 3 3 #d9ffc7
Nd 144.24 1.14 3 3 #c7ffc7|Pm 145 1.13 3 3 #a3ffc7|Sm 150.36 1.17 3 3 #8fffc7|Eu 151.96 1.2 3 3 #61ffc7|Gd 157.25 1.2 3 3 #45ffc7
Tb 158.93 1.2 3 3 #30ffc7|Dy 162.50 1.22 3 3 #1fffc7|Ho 164.93 1.23 3 3 #00ff9c|Er 167.26 1.24 3 3 #00e675|Tm 168.93 1.25 3 3 #00d452
Yb 173.05 1.1 3 3 #00bf38|Lu 174.97 1.27 3 3 #00ab24|Hf 178.49 1.3 4 4 #4dc2ff|Ta 180.95 1.5 5 5 #4da6ff|W 183.84 2.36 6 6 #2194d6
Re 186.21 1.9 7 7 #267dab|Os 190.23 2.2 8 4 #266696|Ir 192.22 2.2 9 4 #175487|Pt 195.08 2.28 10 2,4 #d0d0e0|Au 196.97 2.54 11 1,3 #ffd123
Hg 200.59 2.00 12 2,1 #b8b8d0|Tl 204.38 1.62 3 1,3 #a6544d|Pb 207.2 2.33 4 2,4 #575961|Bi 208.98 2.02 5 3 #9e4fb5|Po 209 2.0 6 2,4 #ab5c00
At 210 2.2 7 1 #754f45|Rn 222 2.2 8 0 #428296|Fr 223 0.7 1 1 #420066|Ra 226 0.9 2 2 #007d00|Ac 227 1.1 3 3 #70abfa
Th 232.04 1.3 4 4 #00baff|Pa 231.04 1.5 5 5 #00a1ff|U 238.03 1.38 6 6 #008fff|Np 237 1.36 5 5 #0080ff|Pu 244 1.28 4 4 #006bff
Am 243 1.3 3 3 #545cf2|Cm 247 1.3 3 3 #785ce3|Bk 247 1.3 3 3 #8a4fe3|Cf 251 1.3 3 3 #a136d4|Es 252 1.3 3 3 #b31fd4
Fm 257 1.3 3 3 #b31fba|Md 258 1.3 3 3 #b30da6|No 259 1.3 3 3 #bd0d87|Lr 266 1.3 3 3 #c70066|Rf 267 1.3 4 4 #cc0059
Db 268 1.3 5 5 #d1004f|Sg 269 1.3 6 6 #d90045|Bh 270 1.3 7 7 #e00038|Hs 277 1.3 8 8 #e6002e|Mt 278 1.3 9 9 #eb0026
Ds 281 1.3 10 10 #eb0026|Rg 282 1.3 11 11 #eb0026|Cn 285 1.3 12 2 #eb0026|Nh 286 1.3 3 3 #eb0026|Fl 289 1.3 4 4 #eb0026
Mc 290 1.3 5 5 #eb0026|Lv 293 1.3 6 6 #eb0026|Ts 294 1.3 7 7 #eb0026|Og 294 1.3 8 0 #eb0026`;
const EL = {};
const NONMETALS = new Set('H He B C N O F Ne Si P S Cl Ar Ge As Se Br Kr Sb Te I Xe At Rn'.split(' '));
for (const line of RAW.split(/[|\n]/)) {
  const [s, m, en, ve, val, col] = line.trim().split(/\s+/);
  EL[s] = { s, m: +m, en: +en, ve: +ve, val: val.split(',').map(Number), col, metal: !NONMETALS.has(s) };
}
const HAL = new Set(['F', 'Cl', 'Br', 'I', 'At']);
const isMetal = el => !!EL[el] && EL[el].metal;
const en = el => (EL[el] ? EL[el].en || 4.5 : 2);   // noble gases sort last as "centres"
// darker label colours so letters stay readable on a white board
const LABEL = { H: '#5c636a', C: '#212529', N: '#1c4fd8', O: '#e03131', F: '#2b8a3e', Cl: '#2f9e44', Br: '#a61e4d', I: '#7048e8',
  S: '#b08900', P: '#e8590c', Na: '#7048e8', K: '#7048e8', Li: '#9c36b5', Mg: '#2b8a3e', Ca: '#2b8a3e', Fe: '#c2410c', Cu: '#b4691f',
  Zn: '#495a8a', Ag: '#6c757d', Al: '#868e96', B: '#c92a2a', Si: '#a0703c' };
function labelColor(el) {
  if (LABEL[el]) return LABEL[el];
  const c = (EL[el] || {}).col || '#666666', n = parseInt(c.slice(1), 16);
  const k = 0.55, r = (n >> 16) * k, g = ((n >> 8) & 255) * k, b = (n & 255) * k;
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
function lum(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

// ------------------------------------------------------------ names people type
const NAMES = {
  water: 'H2O', ammonia: 'NH3', methane: 'CH4', ethane: 'CH3CH3', propane: 'CH3CH2CH3', butane: 'CH3CH2CH2CH3',
  ethene: 'CH2=CH2', ethylene: 'CH2=CH2', ethyne: 'HC#CH', acetylene: 'HC#CH', propene: 'CH2=CHCH3',
  methanol: 'CH3OH', ethanol: 'CH3CH2OH', alcohol: 'CH3CH2OH', propanol: 'CH3CH2CH2OH',
  'carbon dioxide': 'CO2', 'carbon monoxide': 'CO', oxygen: 'O2', nitrogen: 'N2', hydrogen: 'H2', chlorine: 'Cl2', fluorine: 'F2',
  ozone: 'O3', 'hydrogen peroxide': 'H2O2', 'hydrochloric acid': 'HCl', 'hydrogen chloride': 'HCl', 'sulfuric acid': 'H2SO4',
  'sulphuric acid': 'H2SO4', 'nitric acid': 'HNO3', 'phosphoric acid': 'H3PO4', 'carbonic acid': 'H2CO3',
  'acetic acid': 'CH3COOH', 'ethanoic acid': 'CH3COOH', vinegar: 'CH3COOH', 'formic acid': 'HCOOH', 'methanoic acid': 'HCOOH',
  benzene: 'C6H6', phenol: 'C6H5OH', toluene: 'C6H5CH3', formaldehyde: 'CH2O', methanal: 'CH2O', acetone: 'CH3COCH3', propanone: 'CH3COCH3',
  urea: 'CO(NH2)2', 'hydrogen cyanide': 'HCN', 'sulfur dioxide': 'SO2', 'sulphur dioxide': 'SO2', 'sulfur trioxide': 'SO3',
  chloroform: 'CHCl3', methylamine: 'CH3NH2', 'salt': 'NaCl', 'table salt': 'NaCl', 'sodium chloride': 'NaCl',
  'sodium hydroxide': 'NaOH', 'potassium hydroxide': 'KOH', 'calcium hydroxide': 'Ca(OH)2', limewater: 'Ca(OH)2',
  'baking soda': 'NaHCO3', 'sodium bicarbonate': 'NaHCO3', 'sodium hydrogencarbonate': 'NaHCO3', 'calcium carbonate': 'CaCO3',
  chalk: 'CaCO3', limestone: 'CaCO3', 'copper sulfate': 'CuSO4', 'copper sulphate': 'CuSO4', 'silver nitrate': 'AgNO3',
  'barium chloride': 'BaCl2', 'sodium sulfate': 'Na2SO4', 'potassium permanganate': 'KMnO4', 'ammonium chloride': 'NH4Cl',
  'calcium oxide': 'CaO', quicklime: 'CaO', 'magnesium oxide': 'MgO', 'iron oxide': 'Fe2O3', rust: 'Fe2O3', glucose: 'HOCH2(CHOH)4CHO',
};

// ------------------------------------------------------------ parsing
const SUBD = '₀₁₂₃₄₅₆₇₈₉', SUPD = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function normalize(s) {
  s = String(s).trim();
  s = s.replace(/[₀-₉]/g, ch => SUBD.indexOf(ch));
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, run => '^' + [...run].map(ch => ch === '⁺' ? '+' : ch === '⁻' ? '-' : SUPD.indexOf(ch)).join(''));
  s = s.replace(/[·•∙*]/g, '.').replace(/[−–]/g, '-').replace(/≡/g, '#');
  s = s.replace(/\((s|l|g|aq)\)/gi, '').replace(/[↑↓]/g, '');
  return s.trim();
}
function err(msg) { const e = new Error(msg); e.chem = true; return e; }

/** "Fe3+" -> {body:'Fe', charge:3}; "NH4+" -> {body:'NH4', charge:1}; "SO42-" / "SO4^2-" / "SO4 2-" -> {body:'SO4', charge:-2} */
function splitCharge(s) {
  let m = s.match(/\^\{?(\d*)([+-])\}?$/);
  if (m) return { body: s.slice(0, m.index), charge: (m[2] === '-' ? -1 : 1) * (+m[1] || 1) };
  m = s.match(/(\s*)(\d*)([+-])$/);
  if (!m) return { body: s, charge: 0 };
  const sign = m[3] === '-' ? -1 : 1, d = m[2];
  let body = s.slice(0, m.index);
  if (/[-=#]$/.test(body)) return { body: s, charge: 0 };   // a dangling bond, not a charge
  if (m[1] || /^[A-Z][a-z]?$/.test(body)) return { body, charge: sign * (+d || 1) };   // Fe3+, O2-, "SO4 2-"
  if (d.length >= 2) return { body: body + d.slice(0, -1), charge: sign * +d.slice(-1) };   // SO42- -> SO4, 2-
  return { body: body + d, charge: sign };                                                // NH4+ -> NH4, +
}

function parseItems(s) {
  let i = 0;
  const num = () => { const m = /^\d+/.exec(s.slice(i)); if (!m) return 0; i += m[0].length; return +m[0]; };
  function seq(close) {
    const items = [];
    while (i < s.length) {
      const ch = s[i];
      if (ch === '(' || ch === '[') { i++; const inner = seq(ch === '(' ? ')' : ']'); items.push({ group: inner, n: num() || 1 }); }
      else if (ch === ')' || ch === ']') { if (!close) throw err('Extra ' + ch); i++; return items; }
      else if (/[A-Z]/.test(ch)) {
        const two = s.slice(i, i + 2);
        let el;
        if (/^[A-Z][a-z]$/.test(two) && EL[two]) { el = two; i += 2; }
        else if (EL[ch]) { el = ch; i++; }
        else throw err('Unknown element "' + (/^[A-Z][a-z]$/.test(two) ? two : ch) + '"');
        items.push({ el, n: num() || 1 });
      }
      else if (ch === '-' || ch === '=' || ch === '#') { items.push({ bond: ch === '-' ? 1 : ch === '=' ? 2 : 3 }); i++; }
      else if (ch === ' ') i++;
      else throw err('Can\'t read "' + ch + '"');
    }
    if (close) throw err('Missing ' + close);
    return items;
  }
  const items = seq(null);
  if (!items.some(it => it.el || it.group)) throw err('No elements found');
  return items;
}

/** Parse one species: "2H2O", "CuSO4.5H2O", "SO4^2-". Returns { coef, parts:[{coef, items, charge, text}], text } */
function parseSpecies(raw) {
  let s = normalize(raw);
  if (!s) throw err('Type a formula, e.g. NH3');
  let coef = 1;
  const cm = s.match(/^(\d+)\s*(?=[A-Z(\[])/);
  if (cm) { coef = +cm[1]; s = s.slice(cm[0].length); }
  const parts = s.split('.').map(p => p.trim()).filter(Boolean).map(p => {
    let c = 1;
    const m = p.match(/^(\d+)\s*(?=[A-Z(\[])/);
    if (m) { c = +m[1]; p = p.slice(m[0].length); }
    const { body, charge } = splitCharge(p);
    return { coef: c, items: parseItems(body.trim()), charge, text: body.trim() };
  });
  return { coef, parts, text: s };
}

/** Accept what people actually type on a phone: "nh3", "Ch3cooh", "nacl", "water". */
function readSpecies(raw) {
  const t = String(raw).trim();
  const name = NAMES[t.toLowerCase().replace(/\s+/g, ' ')];
  if (name) return { ...parseSpecies(name), src: name };
  let first;
  try { return { ...parseSpecies(t), src: t }; } catch (e) { first = e; }
  const up = t.replace(/[a-z]/g, ch => ch.toUpperCase());
  try { return { ...parseSpecies(up), src: up }; } catch { /* try smarter casing */ }
  const fixed = recase(t);
  if (fixed) try { return { ...parseSpecies(fixed), src: fixed }; } catch { /* give up */ }
  throw first;
}
// split runs of letters into real element symbols, single letters first: "nacl" -> NaCl, "co2" -> CO2
function recase(t) {
  const out = [];
  const re = /[A-Za-z]+|[^A-Za-z]+/g;
  let m;
  while ((m = re.exec(t))) {
    if (!/[A-Za-z]/.test(m[0])) { out.push(m[0]); continue; }
    const w = m[0].toLowerCase(), seg = [];
    const go = i => {
      if (i === w.length) return true;
      const one = w[i].toUpperCase();
      if (EL[one]) { seg.push(one); if (go(i + 1)) return true; seg.pop(); }
      if (i + 1 < w.length) { const two = w[i].toUpperCase() + w[i + 1]; if (EL[two]) { seg.push(two); if (go(i + 2)) return true; seg.pop(); } }
      return false;
    };
    if (!go(0)) return null;
    out.push(seg.join(''));
  }
  return out.join('');
}

function addCounts(items, mult, into) {
  for (const it of items) {
    if (it.el) into[it.el] = (into[it.el] || 0) + it.n * mult;
    else if (it.group) addCounts(it.group, mult * it.n, into);
  }
  return into;
}
function itemsText(items) {
  return items.map(it => it.bond ? ['', '-', '=', '#'][it.bond] : it.el ? it.el + (it.n > 1 ? it.n : '')
    : '(' + itemsText(it.group) + ')' + (it.n > 1 ? it.n : '')).join('');
}

// ------------------------------------------------------------ ions
const POLY = { // Hill-ish key -> [charge, nice text]
  H4N: [1, 'NH4'], H3O: [1, 'H3O'], HO: [-1, 'OH'], NO3: [-1, 'NO3'], NO2: [-1, 'NO2'], O4S: [-2, 'SO4'], O3S: [-2, 'SO3'],
  HO4S: [-1, 'HSO4'], CO3: [-2, 'CO3'], CHO3: [-1, 'HCO3'], O4P: [-3, 'PO4'], HO4P: [-2, 'HPO4'], H2O4P: [-1, 'H2PO4'],
  ClO: [-1, 'ClO'], ClO2: [-1, 'ClO2'], ClO3: [-1, 'ClO3'], ClO4: [-1, 'ClO4'], MnO4: [-1, 'MnO4'], CrO4: [-2, 'CrO4'],
  Cr2O7: [-2, 'Cr2O7'], CN: [-1, 'CN'], CNS: [-1, 'SCN'], C2H3O2: [-1, 'CH3COO'], CHO2: [-1, 'HCOO'], O3S2: [-2, 'S2O3'],
  C2O4: [-2, 'C2O4'], BrO3: [-1, 'BrO3'], IO3: [-1, 'IO3'], O3Si: [-2, 'SiO3'], O2: [-2, 'O2'],
};
const MONO_ANION = { F: -1, Cl: -1, Br: -1, I: -1, O: -2, S: -2, Se: -2, N: -3, P: -3, H: -1, C: -4 };
const FIXED_CATION = { Li: 1, Na: 1, K: 1, Rb: 1, Cs: 1, Ag: 1, Be: 2, Mg: 2, Ca: 2, Sr: 2, Ba: 2, Ra: 2, Zn: 2, Cd: 2, Al: 3, Ga: 3, Sc: 3 };
function hillKey(counts) {
  const ks = Object.keys(counts).filter(k => counts[k] > 0);
  const order = counts.C ? ['C', 'H', ...ks.filter(k => k !== 'C' && k !== 'H').sort()] : ks.sort();
  return order.filter(k => counts[k]).map(k => k + (counts[k] > 1 ? counts[k] : '')).join('');
}
/** Split an ionic formula into ions, or null if it isn't ionic. Each ion: { items, charge, n, text } */
function ionicSplit(items) {
  const top = items.filter(it => !it.bond);
  if (top.length < 2 && !(top[0] && top[0].group && top[0].n > 1)) return null;
  const isCat = it => (it.el && isMetal(it.el)) || (it.group && POLY[hillKey(addCounts(it.group, 1, {}))]?.[0] > 0);
  const lead = [];
  let i = 0;
  while (i < top.length && isCat(top[i]) && !(lead.length && top[i].el)) lead.push(top[i++]);   // KMnO4: only K is the cation
  let cats = lead, rest = top.slice(i);
  if (!cats.length) {   // NH4Cl written without brackets, or metal at the end (CH3COONa)
    if (top[0].el === 'N' && top[1] && top[1].el === 'H' && top[1].n === 4 && top.length > 2) { cats = [{ group: [{ el: 'N', n: 1 }, { el: 'H', n: 4 }], n: 1 }]; rest = top.slice(2); }
    else {
      let j = top.length;
      while (j > 0 && top[j - 1].el && isMetal(top[j - 1].el)) j--;
      if (j === top.length || j === 0) return null;
      cats = top.slice(j); rest = top.slice(0, j);
    }
  }
  if (!rest.length) return null;   // just a metal (or alloy)
  const ions = [];
  for (const c of cats) {
    if (c.el) ions.push({ items: [{ el: c.el, n: 1 }], charge: FIXED_CATION[c.el] || 0, n: c.n, text: c.el, metal: c.el });
    else ions.push({ items: c.group, charge: 1, n: c.n, text: itemsText(c.group) });
  }
  const anions = [];
  const restCounts = addCounts(rest, 1, {});
  const restEls = Object.keys(restCounts);
  if (rest.every(it => it.group)) {
    for (const g of rest) { const p = POLY[hillKey(addCounts(g.group, 1, {}))]; anions.push({ items: g.group, charge: p ? p[0] : 0, n: g.n, text: itemsText(g.group) }); }
  } else if (restEls.length === 1 && MONO_ANION[restEls[0]] !== undefined) {
    anions.push({ items: [{ el: restEls[0], n: 1 }], charge: MONO_ANION[restEls[0]], n: restCounts[restEls[0]], text: restEls[0] });
  } else {
    const p = POLY[hillKey(restCounts)];
    anions.push({ items: rest, charge: p ? p[0] : 0, n: 1, text: p ? p[1] : itemsText(rest) });
  }
  // fill in unknown charges so the whole thing is neutral
  const sum = list => list.reduce((s, x) => s + x.charge * x.n, 0);
  const catN = ions.reduce((s, x) => s + x.n, 0);
  if (ions.some(x => !x.charge) && anions.every(a => a.charge)) {
    const each = -sum(anions) / catN;
    ions.forEach(x => { if (!x.charge) x.charge = Number.isInteger(each) && each > 0 ? each : 2; });
  }
  ions.forEach(x => { if (!x.charge) x.charge = 2; });
  if (anions.some(a => !a.charge)) {
    const unk = anions.filter(a => !a.charge), un = unk.reduce((s, a) => s + a.n, 0);
    const each = -(sum(ions) + sum(anions)) / un;
    unk.forEach(a => { a.charge = Number.isInteger(each) && each < 0 ? each : -1; });
  }
  // peroxide etc: monatomic guess doesn't balance -> one polyatomic ion
  if (anions.length === 1 && anions[0].items.length === 1 && anions[0].n > 1 && sum(ions) + sum(anions) !== 0) {
    const a = anions[0], q = -sum(ions);
    a.items = [{ el: a.items[0].el, n: a.n }]; a.text = a.items[0].el + a.n; a.n = 1; a.charge = q || -2;
  }
  return ions.concat(anions);
}

// ------------------------------------------------------------ building one covalent piece
function valenceOptions(el, q) {
  const E = EL[el];
  if (!E) return [0];
  let opts;
  if (el === 'H') opts = [1 - Math.abs(q)];
  else if (E.ve >= 5 && E.ve <= 8 && !E.metal) opts = E.val.map(v => v + q);
  else if (E.ve === 4 && !E.metal) opts = E.val.map(v => v - Math.abs(q));
  else opts = E.val.map(v => v - q);
  return [...new Set(opts.map(v => Math.max(0, v)))].sort((a, b) => a - b);
}
function pickValence(el, q, deg, k) {
  const opts = valenceOptions(el, q), ok = opts.filter(v => v >= deg);
  if (!ok.length) return opts[opts.length - 1];
  return ok[Math.min(k, ok.length - 1)];
}

function covalent(items, charge) {
  const atoms = [], bonds = [];
  const add = el => { atoms.push({ el, q: 0, h: 0 }); return atoms.length - 1; };
  const bond = (a, b, o) => bonds.push({ a, b, o });
  const bsum = i => bonds.reduce((s, b) => s + (b.a === i || b.b === i ? b.o : 0), 0);
  const deg = i => bsum(i) + atoms[i].h;
  const baseFree = i => (EL[atoms[i].el].val[0]) - deg(i);
  const flat = addCounts(items, 1, {});
  const heavyN = Object.keys(flat).reduce((s, k) => s + (k === 'H' ? 0 : flat[k]), 0);
  let hFree = 0;

  if (!heavyN) {   // H2, H+, H-
    const n = flat.H || 1;
    for (let k = 0; k < n; k++) { add('H'); if (k) bond(k - 1, k, 1); }
    if (n === 1) atoms[0].q = charge;
    return { atoms, bonds };
  }
  const ring6 = (benzene) => {
    const r = [];
    for (let k = 0; k < 6; k++) r.push(add('C'));
    for (let k = 0; k < 6; k++) bond(r[k], r[(k + 1) % 6], k % 2 ? 1 : 2);
    for (let k = benzene ? 0 : 1; k < 6; k++) atoms[r[k]].h = 1;
    return r[0];
  };
  const hasBond = items.some(it => it.bond);
  const hasHeavyGroup = items.some(it => it.group && Object.keys(addCounts(it.group, 1, {})).some(e => e !== 'H'));
  let switches = 0, prevH = null;
  for (const it of items) if (it.el) { const h = it.el === 'H'; if (prevH !== null && h !== prevH) switches++; prevH = h; }
  const isBenzene = Object.keys(flat).length === 2 && flat.C === 6 && flat.H === 6 && !hasBond;

  if (isBenzene) ring6(true);
  else if (hasBond || hasHeavyGroup || switches > 2) {
    // ---- condensed formula, read left to right: CH3CH2OH, CH3COOH, (CH3)3CH, CO(NH2)2, CH2=CH2
    const proc = (list, st) => {
      for (let idx = 0; idx < list.length; idx++) {
        const it = list[idx];
        if (it.bond) { st.order = it.bond; continue; }
        if (it.group) {
          const moreAfter = list.slice(idx + 1).some(x => x.group || (x.el && x.el !== 'H'));
          for (let k = 0; k < it.n; k++) {
            const start = atoms.length;
            const sub = { attach: st.attach, last: st.attach, order: 1, pendH: 0, pend: [], run: null, first: null };
            proc(it.group, sub);
            if (st.attach == null) { if (sub.first != null) st.pend.push(sub.first); continue; }
            // (CH2)4 or (CHOH)4 in the middle is a repeat of the chain; (CH3) or (OH) is a side branch
            let exit = -1;
            for (let a = atoms.length - 1; a >= start; a--) if (atoms[a].el !== 'H' && baseFree(a) >= 1) { exit = a; break; }
            if (moreAfter && exit >= 0) st.attach = exit;
          }
          st.last = st.attach; st.run = null; continue;
        }
        if (it.el === 'H') {
          if (st.run && st.run.length > 1) {
            let rem = it.n;
            for (const a of st.run) { const g = Math.min(rem, Math.max(0, baseFree(a))); atoms[a].h += g; rem -= g; }
            if (rem) atoms[st.run[st.run.length - 1]].h += rem;
          } else if (st.last != null) atoms[st.last].h += it.n;
          else st.pendH += it.n;
          continue;
        }
        const nxt = list[idx + 1];
        if (it.el === 'C' && it.n === 6 && nxt && nxt.el === 'H' && nxt.n === 5) {   // phenyl C6H5
          const c0 = ring6(false);
          if (st.attach != null) bond(st.attach, c0, st.order);
          if (st.first == null) st.first = c0;
          for (const p of st.pend) bond(p, c0, 1);
          st.pend = []; st.attach = st.last = c0; st.run = null; st.order = 1; idx++;
          continue;
        }
        const run = [];
        for (let k = 0; k < it.n; k++) {
          const a = add(it.el); run.push(a);
          if (st.first == null) st.first = a;
          if (st.pendH) { atoms[a].h += st.pendH; st.pendH = 0; }
          const after = k === it.n - 1 ? nxt : { el: it.el };
          if (st.attach != null && (it.el === 'O' || it.el === 'S') && st.order === 1 && baseFree(st.attach) >= 3 && after && !after.bond && after.el !== 'H') {
            bond(st.attach, a, 2); st.last = a;   // C=O inside COOH / CO / COO
          } else {
            if (st.attach != null) bond(st.attach, a, st.order);
            for (const p of st.pend) bond(p, a, 1);
            st.pend = []; st.attach = st.last = a;
          }
          st.order = 1;
        }
        st.run = run;
      }
    };
    const st = { attach: null, last: null, order: 1, pendH: 0, pend: [], run: null, first: null };
    proc(items, st);
    hFree = st.pendH;
  } else if (flat.C) {
    // ---- carbon chain + other atoms hung on it (C2H6O -> ethanol, C2H4O2 -> ethanoic acid)
    const cs = [];
    for (let k = 0; k < flat.C; k++) { cs.push(add('C')); if (k) bond(cs[k - 1], cs[k], 1); }
    const others = Object.keys(flat).filter(e => e !== 'C' && e !== 'H')
      .sort((a, b) => (HAL.has(b) - HAL.has(a)) || en(b) - en(a));
    for (const e of others) for (let k = 0; k < flat[e]; k++) {
      const a = add(e);
      let t = -1;
      if (HAL.has(e)) { let best = -1; for (const c of cs) if (baseFree(c) > best) { best = baseFree(c); t = c; } }
      else {
        for (let j = cs.length - 1; j >= 0; j--) if (baseFree(cs[j]) >= 2) { t = cs[j]; break; }
        if (t < 0) { let best = 0; for (let j = 0; j < a; j++) if (baseFree(j) > best) { best = baseFree(j); t = j; } }
        if (t < 0) t = cs[cs.length - 1];
      }
      bond(t, a, 1);
    }
    hFree = flat.H || 0;
  } else {
    // ---- inorganic: least electronegative atom in the middle (NH3, H2SO4, CO2, PCl5, XeF4)
    const els = Object.keys(flat).filter(e => e !== 'H').sort((a, b) => en(a) - en(b));
    const centres = [];
    for (let k = 0; k < flat[els[0]]; k++) { centres.push(add(els[0])); if (k) bond(centres[k - 1], centres[k], 1); }
    const cap = i => Math.max(...EL[atoms[i].el].val) - deg(i);
    for (const e of els.slice(1)) for (let k = 0; k < flat[e]; k++) {
      const a = add(e);
      let t = centres[0], best = -99;
      for (const c of centres) if (cap(c) > best) { best = cap(c); t = c; }
      bond(t, a, 1);
    }
    hFree = flat.H || 0;
  }
  resolve(atoms, bonds, hFree, charge);
  return { atoms, bonds };
}

/** Choose charges, valences and bond orders so every atom is happy, then hand out the hydrogens. */
function resolve(atoms, bonds, hFree, charge) {
  const n = atoms.length;
  const heavyDeg = i => bonds.reduce((s, b) => s + (b.a === i || b.b === i ? 1 : 0), 0);
  const bsum = i => bonds.reduce((s, b) => s + (b.a === i || b.b === i ? b.o : 0), 0);
  const order0 = bonds.map(b => b.o);
  const idx = [...Array(n).keys()].filter(i => !EL[atoms[i].el].metal || atoms.length === 1);
  const negCand = idx.slice().sort((a, b) => (heavyDeg(a) - heavyDeg(b)) || en(atoms[b].el) - en(atoms[a].el));
  const posCand = idx.filter(i => EL[atoms[i].el].ve >= 5 && atoms[i].el !== 'H').sort((a, b) => (heavyDeg(b) - heavyDeg(a)) || en(atoms[a].el) - en(atoms[b].el));
  function* choose(list, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i < list.length; i++) { acc.push(list[i]); yield* choose(list, k, i + 1, acc); acc.pop(); }
  }
  const combos = [];
  if (charge === 0) combos.push([]);
  else {
    const list = charge < 0 ? negCand : (posCand.length ? posCand : idx), k = Math.min(Math.abs(charge), list.length);
    for (const c of choose(list, k)) { combos.push(c); if (combos.length > 60) break; }
    if (!combos.length) combos.push([]);
  }
  // multiple bonds go to C=O / S=O / N=O first, then along the chain
  const term = i => heavyDeg(i) <= 1 && ['O', 'S', 'N'].includes(atoms[i].el);
  const edgeOrder = bonds.map((b, i) => i).sort((x, y) => (term(bonds[y].a) || term(bonds[y].b)) - (term(bonds[x].a) || term(bonds[x].b)));
  const tryIt = (combo, sep, k) => {
    bonds.forEach((b, i) => { b.o = order0[i]; });
    atoms.forEach(a => { a.q = 0; });
    const sgn = charge < 0 ? -1 : 1;
    combo.forEach(i => { atoms[i].q += sgn; });
    if (combo.length && combo.length < Math.abs(charge)) atoms[combo[0]].q += sgn * (Math.abs(charge) - combo.length);
    if (sep) { atoms[sep[0]].q += 1; atoms[sep[1]].q -= 1; }
    const free = atoms.map((a, i) => pickValence(a.el, a.q, bsum(i) + a.h, k) - bsum(i) - a.h);
    if (free.some(f => f < 0)) return false;
    const F = free.reduce((s, f) => s + f, 0);
    if (F < hFree || (F - hFree) % 2) return false;
    let u = (F - hFree) / 2, steps = 0;
    const rec = (j, rem) => {
      if (rem === 0) return true;
      if (j >= edgeOrder.length || ++steps > 40000) return false;
      const b = bonds[edgeOrder[j]], max = Math.min(free[b.a], free[b.b], 3 - b.o, rem);
      for (let e = max; e >= 0; e--) {
        free[b.a] -= e; free[b.b] -= e; b.o += e;
        if (rec(j + 1, rem - e)) return true;
        free[b.a] += e; free[b.b] += e; b.o -= e;
      }
      return false;
    };
    if (!rec(0, u)) return false;
    atoms.forEach((a, i) => { a.h += free[i]; });
    return true;
  };
  for (const combo of combos) for (let k = 0; k < 3; k++) if (tryIt(combo, null, k)) return true;
  for (const combo of combos) for (const p of posCand) for (const m of negCand) if (p !== m && !combo.includes(m) && tryIt(combo, [p, m], 0)) return true;
  // could not satisfy everything (radicals like NO2): keep the skeleton, give H to whoever has room
  bonds.forEach((b, i) => { b.o = order0[i]; });
  atoms.forEach(a => { a.q = 0; });
  (combos[0] || []).forEach(i => { atoms[i].q += charge < 0 ? -1 : 1; });
  if (!combos[0] || !combos[0].length) { if (charge && atoms[0]) atoms[0].q = charge; }
  const oxy = !atoms.some(a => a.el === 'C');
  for (let h = 0; h < hFree; h++) {
    let best = 0, bi = 0;
    atoms.forEach((a, i) => {
      const f = pickValence(a.el, a.q, bsum(i) + a.h, 0) - bsum(i) - a.h + (oxy && a.el === 'O' ? 0.5 : 0);
      if (f > best) { best = f; bi = i; }
    });
    atoms[bi].h++;
  }
  return false;
}

/** Make the hydrogens real atoms. */
function explodeH(piece) {
  const atoms = piece.atoms.map(a => ({ el: a.el, q: a.q })), bonds = piece.bonds.map(b => ({ ...b }));
  piece.atoms.forEach((a, i) => { for (let k = 0; k < a.h; k++) { atoms.push({ el: 'H', q: 0 }); bonds.push({ a: i, b: atoms.length - 1, o: 1 }); } });
  return { atoms, bonds };
}

// ------------------------------------------------------------ whole species
function buildPart(part) {
  const ions = ionicSplit(part.items);
  const pieces = [];
  if (ions) {
    for (const ion of ions) for (let k = 0; k < ion.n; k++) pieces.push(explodeH(covalent(ion.items, ion.charge)));
  } else if (part.items.length === 1 && part.items[0].el && isMetal(part.items[0].el) && part.items[0].n > 1 && !part.charge) {
    for (let k = 0; k < part.items[0].n; k++) pieces.push({ atoms: [{ el: part.items[0].el, q: 0 }], bonds: [] });   // metal: separate atoms
  } else {
    pieces.push(explodeH(covalent(part.items, part.charge)));
  }
  return pieces;
}
/** Build a species from text. Returns { atoms:[{el,q,x,y}], bonds:[{a,b,o}], src } with x,y in bond lengths around 0,0. */
function build(text) {
  const sp = readSpecies(text);
  const pieces = [];
  for (let c = 0; c < sp.coef; c++) for (const part of sp.parts) for (let k = 0; k < part.coef; k++) pieces.push(...buildPart(part));
  if (pieces.reduce((s, p) => s + p.atoms.length, 0) > 400) throw err('That is too big to draw');
  const atoms = [], bonds = [];
  for (const p of pieces) {
    const off = atoms.length;
    atoms.push(...p.atoms);
    bonds.push(...p.bonds.map(b => ({ a: b.a + off, b: b.b + off, o: b.o })));
  }
  layout(atoms, bonds);
  return { atoms, bonds, src: sp.src };
}

// ------------------------------------------------------------ layout (displayed formula: bonds at right angles)
const UP = -Math.PI / 2, DOWN = Math.PI / 2;
function components(n, bonds) {
  const p = [...Array(n).keys()];
  const f = x => (p[x] === x ? x : (p[x] = f(p[x])));
  for (const b of bonds) p[f(b.a)] = f(b.b);
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = f(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  return [...groups.values()];
}
function findRing(ids, adj) {
  const set = new Set(ids), parent = new Map(), depth = new Map();
  for (const s of ids) {
    if (depth.has(s)) continue;
    const stack = [[s, -1]]; depth.set(s, 0); parent.set(s, -1);
    while (stack.length) {
      const [v] = stack.pop();
      for (const { j } of adj[v]) {
        if (!set.has(j) || j === parent.get(v)) continue;
        if (depth.has(j)) {
          if (depth.get(j) < depth.get(v)) {   // back edge: walk up to j
            const ring = [v];
            let x = v;
            while (x !== j && x !== -1) { x = parent.get(x); ring.push(x); }
            if (x === j && ring.length >= 3 && ring.length <= 12) return ring;
          }
          continue;
        }
        depth.set(j, depth.get(v) + 1); parent.set(j, v); stack.push([j, v]);
      }
    }
  }
  return null;
}
function layoutComp(ids, atoms, adj) {
  // start from the first atom; if that crowds things, start from the busiest atom instead
  const deg = i => adj[i].filter(e => atoms[e.j].el !== 'H').length;
  const busiest = ids.reduce((b, i) => (deg(i) > deg(b) ? i : b), ids[0]);
  const roots = busiest !== ids[0] ? [ids[0], busiest] : [ids[0]];
  for (let r = 0; r < roots.length; r++) {
    const ok = placeFrom(roots[r], ids, atoms, adj, r === roots.length - 1);
    if (ok) return;
  }
}
function placeFrom(rootId, ids, atoms, adj, last) {
  const pos = new Map();
  const near = (x, y, skip) => { for (const [k, p] of pos) if (k !== skip && Math.hypot(p.x - x, p.y - y) < 0.62) return true; return false; };
  const queue = [];
  const ring = ids.length > 2 ? findRing(ids, adj) : null;
  if (ring) {
    const m = ring.length, R = 1 / (2 * Math.sin(Math.PI / m));
    ring.forEach((i, k) => {
      const a = -Math.PI / 2 + Math.PI / m + (2 * Math.PI * k) / m;
      pos.set(i, { x: R * Math.cos(a), y: R * Math.sin(a) });
    });
    ring.forEach(i => { const p = pos.get(i); queue.push({ i, dir: Math.atan2(p.y, p.x), ring: true }); });
  } else {
    pos.set(rootId, { x: 0, y: 0 });
    queue.push({ i: rootId, dir: 0, root: true });
  }
  const size = (start, from) => {   // atoms reachable from start without going back through `from`
    const seen = new Set([from, start]), st = [start];
    let c = 0;
    while (st.length && c < 200) { const v = st.pop(); c++; for (const { j } of adj[v]) if (!seen.has(j) && !pos.has(j)) { seen.add(j); st.push(j); } }
    return c;
  };
  while (queue.length) {
    const { i, dir, root, ring: inRing } = queue.shift();
    const kids = adj[i].map(e => e.j).filter(j => !pos.has(j));
    if (!kids.length) continue;
    const sz = new Map(kids.map(j => [j, size(j, i)]));
    kids.sort((a, b) => (sz.get(b) - sz.get(a)) || (b - a));
    const big = kids.filter(j => sz.get(j) > 1), small = kids.filter(j => sz.get(j) <= 1);
    let plan = new Map();
    const usedPlaced = adj[i].filter(e => pos.has(e.j)).length;
    if (inRing) {
      const k = kids.length;
      kids.forEach((j, t) => plan.set(j, [dir + (t - (k - 1) / 2) * (Math.PI / 3)]));
    } else if (root && kids.length <= 4) {
      const bigOrder = [0, Math.PI, UP, DOWN], smallOrder = [0, Math.PI, DOWN, UP];
      const taken = [];
      for (const j of big) { const a = bigOrder.find(x => !taken.includes(x)); taken.push(a); plan.set(j, [a]); }
      for (const j of small) { const a = smallOrder.find(x => !taken.includes(x)); taken.push(a); plan.set(j, [a]); }
    } else if (!root && kids.length + usedPlaced <= 4) {
      const fwd = dir, up = dir + UP, down = dir + DOWN;
      if (kids.length === 1) plan.set(kids[0], [fwd, up, down]);
      else {
        const taken = [];
        const take = (j, order) => { const a = order.find(x => !taken.includes(x)) ?? fwd; taken.push(a); plan.set(j, [a, ...order]); };
        for (const j of big) take(j, [fwd, up, down]);
        for (const j of small) take(j, [up, down, fwd]);
      }
    } else {
      const k = kids.length, back = root ? -Math.PI / 2 : dir + Math.PI, slots = root ? k : k + 1;
      kids.forEach((j, t) => plan.set(j, [back + (2 * Math.PI * (t + (root ? 0 : 1))) / slots]));
    }
    const p = pos.get(i);
    for (const j of kids) {
      const tries = [...plan.get(j)];
      for (let a = 0; a < 8; a++) tries.push(dir + (a * Math.PI) / 4);
      let ang = tries[0];
      for (const a of tries) if (!near(p.x + Math.cos(a), p.y + Math.sin(a), j)) { ang = a; break; }
      const x = p.x + Math.cos(ang), y = p.y + Math.sin(ang);
      pos.set(j, { x: Math.abs(x) < 1e-9 ? 0 : x, y: Math.abs(y) < 1e-9 ? 0 : y });
      queue.push({ i: j, dir: ang });
    }
  }
  ids.forEach(i => { if (!pos.has(i)) pos.set(i, { x: 0, y: 0 }); const q = pos.get(i); atoms[i].x = q.x; atoms[i].y = q.y; });
  // anything sitting on top of something else? let it spread out like springs
  let crowded = false;
  for (let a = 0; a < ids.length && !crowded; a++) for (let b = a + 1; b < ids.length; b++) {
    const A = atoms[ids[a]], B = atoms[ids[b]];
    if (Math.hypot(A.x - B.x, A.y - B.y) < 0.6) { crowded = true; break; }
  }
  if (crowded && !last) return false;
  if (crowded) relax(ids, atoms, adj);
  return true;
}
function relax(ids, atoms, adj) {
  ids.forEach((i, k) => { atoms[i].x += Math.cos(k * 2.4) * 0.05; atoms[i].y += Math.sin(k * 2.4) * 0.05; });
  for (let it = 0; it < 400; it++) {
    const fx = new Map(ids.map(i => [i, 0])), fy = new Map(ids.map(i => [i, 0]));
    for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const i = ids[a], j = ids[b], dx = atoms[j].x - atoms[i].x, dy = atoms[j].y - atoms[i].y, d = Math.hypot(dx, dy) || 0.01;
      if (d < 1.7) { const f = (1.7 - d) * 0.08 / d; fx.set(i, fx.get(i) - dx * f); fy.set(i, fy.get(i) - dy * f); fx.set(j, fx.get(j) + dx * f); fy.set(j, fy.get(j) + dy * f); }
    }
    for (const i of ids) for (const { j } of adj[i]) if (i < j) {
      const dx = atoms[j].x - atoms[i].x, dy = atoms[j].y - atoms[i].y, d = Math.hypot(dx, dy) || 0.01, f = (d - 1) * 0.25 / d;
      fx.set(i, fx.get(i) + dx * f); fy.set(i, fy.get(i) + dy * f); fx.set(j, fx.get(j) - dx * f); fy.set(j, fy.get(j) - dy * f);
    }
    for (const i of ids) { atoms[i].x += fx.get(i); atoms[i].y += fy.get(i); }
  }
}
/** Lay out atoms (x,y in bond lengths); separate pieces (ions, hydrate water) go side by side. */
function layout(atoms, bonds) {
  const adj = atoms.map(() => []);
  bonds.forEach(b => { adj[b.a].push({ j: b.b, o: b.o }); adj[b.b].push({ j: b.a, o: b.o }); });
  const comps = components(atoms.length, bonds).sort((a, b) => a[0] - b[0]);
  let x = 0;
  const boxes = [];
  for (const ids of comps) {
    layoutComp(ids, atoms, adj);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of ids) { x0 = Math.min(x0, atoms[i].x); x1 = Math.max(x1, atoms[i].x); y0 = Math.min(y0, atoms[i].y); y1 = Math.max(y1, atoms[i].y); }
    const dx = x - x0 + 0.5, dy = -(y0 + y1) / 2;
    for (const i of ids) { atoms[i].x += dx; atoms[i].y += dy; }
    boxes.push([x, x + (x1 - x0) + 1]);
    x += (x1 - x0) + 1 + 0.9;
  }
  // wrap very long rows (5 H2O in a hydrate...) is not needed; just centre everything
  let cx = 0, cy = 0;
  atoms.forEach(a => { cx += a.x; cy += a.y; });
  const lo = Math.min(...atoms.map(a => a.x)), hi = Math.max(...atoms.map(a => a.x));
  cx = (lo + hi) / 2; cy = atoms.length ? cy / atoms.length : 0;
  const ys = atoms.map(a => a.y), mid = (Math.min(...ys) + Math.max(...ys)) / 2;
  atoms.forEach(a => { a.x -= cx; a.y -= mid; });
  return atoms;
}

// ------------------------------------------------------------ chemistry of a drawn molecule
function bondSumOf(o, id) { let s = 0; for (const b of o.bonds) if (b.a === id || b.b === id) s += b.o; return s; }
function lonePairs(o, a) {
  const E = EL[a.el];
  if (!E || a.el === 'H' || E.ve > 8 || (E.metal && E.ve <= 3)) return 0;
  return Math.max(0, Math.floor((E.ve - (a.q || 0) - bondSumOf(o, a.id)) / 2));
}
/** how many more bonds this atom wants (for "add H") */
function freeValence(o, a) {
  const s = bondSumOf(o, a.id);
  const opts = valenceOptions(a.el, a.q || 0).filter(v => v >= s);
  return opts.length ? opts[0] - s : 0;
}
function counts(o, ids) {
  const c = {};
  let q = 0;
  for (const a of o.atoms) if (!ids || ids.has(a.id)) { c[a.el] = (c[a.el] || 0) + 1; q += a.q || 0; }
  return { counts: c, charge: q };
}
/** H2O, NH3, CH4, H2SO4, NaCl, C2H6O ... (Hill order for carbon compounds) */
function niceFormula(cnt) {
  const ks = Object.keys(cnt).filter(k => cnt[k] > 0);
  let order;
  if (cnt.C) order = ['C', 'H', ...ks.filter(k => k !== 'C' && k !== 'H').sort()].filter(k => cnt[k]);
  else {
    const metals = ks.filter(isMetal).sort((a, b) => en(a) - en(b)), rest = ks.filter(k => !isMetal(k) && k !== 'H').sort((a, b) => en(a) - en(b));
    const hLast = cnt.H && rest.length === 1 && ['B', 'N', 'P', 'Si', 'As', 'Ge', 'Sb'].includes(rest[0]) && !metals.length;
    order = cnt.H ? (hLast ? [...rest, 'H'] : metals.length ? [...metals, ...rest, 'H'] : ['H', ...rest]) : [...metals, ...rest];
  }
  return order.map(k => k + (cnt[k] > 1 ? cnt[k] : '')).join('');
}
const chargeText = q => (q ? '^' + (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : '-') : '');
function molarMass(cnt) { let m = 0; for (const k in cnt) m += (EL[k] ? EL[k].m : 0) * cnt[k]; return m; }
/** text -> { counts, charge, key } (key is the same for CH3COOH and C2H4O2) */
function speciesInfo(text) {
  const sp = readSpecies(text), c = {};
  let q = 0;
  for (const part of sp.parts) {
    addCounts(part.items, part.coef, c);
    q += part.charge * part.coef;
  }
  return { counts: c, charge: q, coef: sp.coef, key: hillKey(c) + chargeText(q), src: sp.src };
}
/** ions an ionic formula falls apart into: [{label:'Na^+', n:1, charge:1, metal:'Na'}], or null */
function ions(text) {
  const sp = readSpecies(text);
  if (sp.parts.length !== 1 || sp.parts[0].charge) return null;
  const list = ionicSplit(sp.parts[0].items);
  if (!list) return null;
  return list.map(x => ({ label: x.text + chargeText(x.charge), body: x.text, n: x.n, charge: x.charge, metal: x.metal || null }));
}

// ------------------------------------------------------------ drawing
function atomRadius(o, a) {
  const fs = o.fs;
  if (o.style === 'balls') return a.el === 'H' ? fs * 0.32 : fs * (a.el.length > 1 ? 0.52 : 0.46);
  return fs * (a.el.length > 1 ? 0.56 : 0.42);
}
/** directions (radians) for this atom's lone pairs, away from its bonds */
function lonePairAngles(o, a, byId, n) {
  const used = [];
  for (const b of o.bonds) {
    const other = b.a === a.id ? byId.get(b.b) : b.b === a.id ? byId.get(b.a) : null;
    if (other) used.push(Math.atan2(other.y - a.y, other.x - a.x));
  }
  if (a.q) used.push(-Math.PI / 4);   // leave room for the charge sign
  const cands = [UP, DOWN, Math.PI, 0, -Math.PI / 4, -3 * Math.PI / 4, Math.PI / 4, 3 * Math.PI / 4];
  const out = [];
  const gap = (x, y) => { const d = Math.abs(((x - y) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return d; };
  for (let k = 0; k < n; k++) {
    let best = cands[0], score = -1;
    for (const c of cands) {
      if (out.includes(c)) continue;
      const s = Math.min(Math.PI, ...used.concat(out).map(u => gap(c, u)));
      if (s > score + 1e-6) { score = s; best = c; }
    }
    out.push(best);
  }
  return out;
}
function draw(c, o, FONT) {
  const fs = o.fs, byId = new Map(o.atoms.map(a => [a.id, a])), balls = o.style === 'balls', colored = o.style === 'colors';
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = o.color; c.lineWidth = o.size;
  for (const b of o.bonds) {
    const p = byId.get(b.a), q = byId.get(b.b);
    if (!p || !q) continue;
    const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, r1 = balls ? 0 : atomRadius(o, p), r2 = balls ? 0 : atomRadius(o, q);
    if (r1 + r2 >= L - 0.5) continue;
    const g = Math.max(fs * 0.13, o.size * 1.2), offs = b.o === 2 ? [-g, g] : b.o === 3 ? [-g * 1.6, 0, g * 1.6] : [0];
    c.beginPath();
    for (const off of offs) {
      c.moveTo(p.x + ux * r1 + nx * off, p.y + uy * r1 + ny * off);
      c.lineTo(q.x - ux * r2 + nx * off, q.y - uy * r2 + ny * off);
    }
    c.stroke();
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const a of o.atoms) {
    const r = atomRadius(o, a), E = EL[a.el] || { col: '#cccccc' };
    let txtCol = colored ? labelColor(a.el) : o.color;
    if (balls) {
      c.beginPath(); c.arc(a.x, a.y, r, 0, Math.PI * 2);
      c.fillStyle = E.col; c.fill();
      c.lineWidth = Math.max(0.6, o.size * 0.6); c.strokeStyle = '#343a40'; c.stroke();
      txtCol = lum(E.col) > 0.55 ? '#212529' : '#ffffff';
      c.font = `600 ${fs * (a.el.length > 1 ? 0.48 : 0.56)}px ${FONT}`;
    } else c.font = `${fs}px ${FONT}`;
    c.fillStyle = txtCol;
    c.fillText(a.el, a.x, a.y + fs * 0.04);
    if (a.q) {
      const t = (Math.abs(a.q) > 1 ? Math.abs(a.q) : '') + (a.q > 0 ? '+' : '−');
      c.font = `${fs * 0.56}px ${FONT}`; c.textAlign = 'left';
      c.fillStyle = colored || balls ? labelColor(a.el) : o.color;
      c.fillText(t, a.x + r * 0.78, a.y - fs * 0.42);
      c.textAlign = 'center';
    }
    if (o.lp) {
      const n = lonePairs(o, a);
      if (n) {
        c.fillStyle = colored ? labelColor(a.el) : balls ? '#343a40' : o.color;
        const d = r + fs * 0.2, s = fs * 0.12, dr = Math.max(fs * 0.055, 1);
        for (const ang of lonePairAngles(o, a, byId, n)) {
          const cx = a.x + Math.cos(ang) * d, cy = a.y + Math.sin(ang) * d, px = -Math.sin(ang) * s, py = Math.cos(ang) * s;
          c.beginPath(); c.arc(cx + px, cy + py, dr, 0, Math.PI * 2); c.arc(cx - px, cy - py, dr, 0, Math.PI * 2); c.fill();
        }
      }
    }
  }
  c.restore();
}
function bounds(o) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pad = o.fs * (o.lp ? 0.85 : 0.6);
  for (const a of o.atoms) { x0 = Math.min(x0, a.x - pad); x1 = Math.max(x1, a.x + pad); y0 = Math.min(y0, a.y - pad); y1 = Math.max(y1, a.y + pad); }
  if (!o.atoms.length) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** "N2 + 3H2 -> 2NH3" -> [{s:'N2'}, {op:'+'}, {s:'3H2'}, {op:'→'}, {s:'2NH3'}] */
function splitEquation(text) {
  const t = String(text).replace(/<=>|⇌/g, ' ⇌ ').replace(/<->|↔/g, ' ↔ ').replace(/->|→|⟶/g, ' → ').replace(/\s=\s/g, ' → ');
  const out = [];
  const re = /\s*([→⇌↔])\s*|(?<!\^\d*)\s*\+\s*(?=[A-Z0-9(\[a-z])|\s+\+\s+/g;   // not the + of a charge: Fe^3+(aq)
  let last = 0, m;
  while ((m = re.exec(t))) {
    // "Na+ + Cl-": a + that is followed by a space and another + is the ion's charge, so it is not matched here
    const before = t.slice(last, m.index).trim();
    if (before) out.push({ s: before });
    out.push({ op: m[1] || '+' });
    last = m.index + m[0].length;
  }
  const rest = t.slice(last).trim();
  if (rest) out.push({ s: rest });
  return out;
}

window.BoardMol = { EL, build, layout, draw, bounds, counts, niceFormula, molarMass, chargeText, lonePairs, freeValence,
  speciesInfo, ions, readSpecies, splitEquation, isMetal, labelColor, atomRadius, lonePairAngles, hillKey };
})();
