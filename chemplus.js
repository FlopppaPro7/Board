'use strict';
/* Board — Chem+ calculations (chemplus.js): high school to university chemistry.
 *  Gases:   PV = nRT, combined gas law, gas density / molar mass, Dalton's partial pressures, Graham's law,
 *           molar volume, van der Waals, unit converter (atm, kPa, mmHg, bar…)
 *  Energy:  q = mcΔT and ΔH per mole, ΔH° / ΔS° / ΔG° / K of a reaction from data tables (Hess's law),
 *           ΔH from bond enthalpies, ΔG = ΔH − TΔS, ΔG° = −RT ln K, Kp = Kc(RT)^Δn, van 't Hoff,
 *           Le Chatelier, Clausius–Clapeyron
 *  Rates:   orders and k from initial rates, integrated rate laws, half-life, radioactive decay, Arrhenius
 *  Electro: cells from standard reduction potentials (E°cell, overall equation, ΔG°, K, cell notation),
 *           Nernst equation, electrolysis (Faraday), ΔG = −nFE
 * Every answer comes with the working, in board formula text. Values are SI-ish "base" units inside
 * (kPa, L, K, mol, g, kJ, s); each field can be typed in other units.
 * Exposes window.BoardChemPlus = { TABS, run, UNITS, toBase, fromBase, THERMO, BOND, POTENTIALS, cell, thermo, bondEnthalpy, ... }.
 */
(() => {
const Mol = window.BoardMol, Rx = window.BoardReact, Calc = window.BoardCalc;
const fmt = (x, sf) => Calc.fmt(x, sf);
const R = 8.314, F = 96485, RATM = 0.082057, RBAR = 0.083145;

// ------------------------------------------------------------ units
const UNITS = {
  P: { atm: 101.325, kPa: 1, bar: 100, mmHg: 0.133322, torr: 0.133322, Pa: 0.001, psi: 6.89476 },
  Vol: { L: 1, mL: 0.001, 'dm³': 1, 'cm³': 0.001, 'm³': 1000 },
  T: { K: 'K', '°C': 'C', '°F': 'F' },
  m: { g: 1, kg: 1000, mg: 0.001 },
  E: { kJ: 1, J: 0.001, kcal: 4.184, cal: 0.004184 },
  t: { s: 1, min: 60, h: 3600, d: 86400, yr: 31557600 },
  n: { mol: 1, mmol: 0.001 },
  c: { M: 1, mM: 0.001 },
};
const DIM_NAMES = { P: 'Pressure', Vol: 'Volume', T: 'Temperature', E: 'Energy', m: 'Mass', t: 'Time' };
function toBase(dim, v, u) {
  if (dim === 'T') return u === '°C' ? v + 273.15 : u === '°F' ? (v - 32) * 5 / 9 + 273.15 : v;
  const k = UNITS[dim] && UNITS[dim][u];
  return typeof k === 'number' ? v * k : v;
}
function fromBase(dim, v, u) {
  if (dim === 'T') return u === '°C' ? v - 273.15 : u === '°F' ? (v - 273.15) * 9 / 5 + 32 : v;
  const k = UNITS[dim] && UNITS[dim][u];
  return typeof k === 'number' ? v / k : v;
}
const BASE = { P: 'kPa', Vol: 'L', T: 'K', m: 'g', E: 'kJ', t: 's', n: 'mol', c: 'M' };
const show = (dim, v, u) => fmt(fromBase(dim, v, u)) + ' ' + u;
const err = m => { const e = new Error(m); e.chem = true; return e; };
const lnr = Math.log;

// a field: [id, label, dim or plain unit text, default unit, options]
// fill rule: 'one' = leave exactly one empty (it is worked out); 'all' = fill every box
const need = (v, ids, k) => {
  const have = ids.filter(i => v[i] !== undefined), miss = ids.filter(i => v[i] === undefined);
  if (miss.length !== (k || 1)) throw err(miss.length ? 'Fill in all the boxes but the one you want' : 'Leave the one you want empty');
  return { have, miss: miss[0] };
};

// ------------------------------------------------------------ data: standard enthalpies of formation and entropies (298 K)
// formula(state) ΔHf° kJ/mol, S° J/(mol·K). The first state listed for a formula is the one assumed when none is given.
const THERMO_RAW = `H2(g) 0 130.7|O2(g) 0 205.2|N2(g) 0 191.6|Cl2(g) 0 223.1|F2(g) 0 202.8|Br2(l) 0 152.2|Br2(g) 30.9 245.5|I2(s) 0 116.1|I2(g) 62.4 260.7
C(s) 0 5.7|S(s) 0 32.1|P4(s) 0 164.4|Na(s) 0 51.3|K(s) 0 64.7|Li(s) 0 29.1|Mg(s) 0 32.7|Ca(s) 0 41.6|Ba(s) 0 62.5|Al(s) 0 28.3|Fe(s) 0 27.3|Cu(s) 0 33.2
Zn(s) 0 41.6|Ag(s) 0 42.6|Pb(s) 0 64.8|Hg(l) 0 75.9|He(g) 0 126.2|Ar(g) 0 154.8|O3(g) 142.7 238.9|H(g) 218.0 114.7|O(g) 249.2 161.1|Cl(g) 121.3 165.2
H2O(l) -285.8 69.9|H2O(g) -241.8 188.8|H2O2(l) -187.8 109.6|CO(g) -110.5 197.7|CO2(g) -393.5 213.8|CO2(aq) -413.8 117.6|CH4(g) -74.6 186.3
C2H6(g) -84.0 229.2|C2H4(g) 52.4 219.3|C2H2(g) 227.4 200.9|C3H8(g) -103.8 270.3|C4H10(g) -125.6 310.2|C6H6(l) 49.1 173.4|C8H18(l) -250.1 361.1
CH3OH(l) -239.2 126.8|CH3OH(g) -201.0 239.9|C2H5OH(l) -277.6 160.7|C2H5OH(g) -234.8 281.6|C6H12O6(s) -1273.3 212.1|C12H22O11(s) -2226.1 360.2
CH3COOH(l) -484.3 159.8|CH3COOH(aq) -486.0 178.7|HCOOH(l) -425.0 129.0|CH3CHO(l) -192.2 160.2|CH3COCH3(l) -248.4 199.8|CH3COOC2H5(l) -479.3 257.7
CH3Cl(g) -81.9 234.6|CCl4(l) -128.2 216.2|CS2(l) 89.0 151.3|HCN(g) 135.1 201.8|CO(NH2)2(s) -333.1 104.6
NH3(g) -45.9 192.8|NH3(aq) -80.3 111.3|N2H4(l) 50.6 121.2|NO(g) 91.3 210.8|NO2(g) 33.2 240.1|N2O4(g) 11.1 304.4|N2O(g) 81.6 220.0|HNO3(l) -174.1 155.6
HCl(g) -92.3 186.9|HF(g) -273.3 173.8|HBr(g) -36.3 198.7|HI(g) 26.5 206.6|H2S(g) -20.6 205.8|SO2(g) -296.8 248.2|SO3(g) -395.7 256.8|H2SO4(l) -814.0 156.9
PCl3(g) -287.0 311.8|PCl5(g) -374.9 364.6|SiO2(s) -910.7 41.5
NaCl(s) -411.2 72.1|NaOH(s) -425.8 64.5|NaOH(aq) -470.1 48.1|NaHCO3(s) -950.8 101.7|Na2CO3(s) -1130.7 135.0|Na2O(s) -414.2 75.1|KCl(s) -436.5 82.6
KClO3(s) -397.7 143.1|KOH(s) -424.6 81.2|KNO3(s) -494.6 133.1|LiOH(s) -484.9 42.8|CaCO3(s) -1207.6 91.7|CaO(s) -634.9 38.1|Ca(OH)2(s) -985.2 83.4
CaCl2(s) -795.4 108.4|MgO(s) -601.6 27.0|MgCO3(s) -1095.8 65.7|Mg(OH)2(s) -924.5 63.2|MgCl2(s) -641.3 89.6|BaSO4(s) -1473.2 132.2|BaCl2(s) -855.0 123.7
Al2O3(s) -1675.7 50.9|Fe2O3(s) -824.2 87.4|Fe3O4(s) -1118.4 146.4|FeO(s) -272.0 60.8|FeS2(s) -178.2 52.9|CuO(s) -157.3 42.6|Cu2O(s) -168.6 93.1
CuSO4(s) -771.4 109.2|ZnO(s) -350.5 43.7|ZnS(s) -206.0 57.7|PbO(s) -219.0 66.5|AgCl(s) -127.0 96.3|AgNO3(s) -124.4 140.9|Ag2O(s) -31.1 121.3
NH4Cl(s) -314.4 94.6|NH4NO3(s) -365.6 151.1|HCl(aq) -167.2 56.5|HNO3(aq) -207.4 146.4|H2SO4(aq) -909.3 20.1
H^+(aq) 0 0|OH^-(aq) -230.0 -10.8|Na^+(aq) -240.1 59.0|K^+(aq) -252.4 102.5|Li^+(aq) -278.5 13.4|Ag^+(aq) 105.6 72.7|NH4^+(aq) -132.5 113.4
Mg^2+(aq) -466.9 -138.1|Ca^2+(aq) -542.8 -53.1|Ba^2+(aq) -537.6 9.6|Cu^2+(aq) 64.8 -99.6|Zn^2+(aq) -153.9 -112.1|Fe^2+(aq) -89.1 -137.7|Fe^3+(aq) -48.5 -315.9
Al^3+(aq) -531.0 -321.7|Pb^2+(aq) -1.7 10.5|Cl^-(aq) -167.2 56.5|Br^-(aq) -121.6 82.4|I^-(aq) -55.2 111.3|F^-(aq) -332.6 -13.8|NO3^-(aq) -207.4 146.4
SO4^2-(aq) -909.3 20.1|CO3^2-(aq) -677.1 -56.9|HCO3^-(aq) -692.0 91.2|PO4^3-(aq) -1277.4 -220.5|CH3COO^-(aq) -486.0 86.6`;
const THERMO = new Map();   // key|state -> {f, s, H, S}; key|'' -> default
const keyOf = f => Mol.speciesInfo(f).key;
for (const e of THERMO_RAW.split(/[|\n]/)) {
  const m = e.trim().match(/^(.+)\((s|l|g|aq)\)\s+(-?[\d.]+)\s+(-?[\d.]+)$/);
  if (!m) continue;
  const k = keyOf(m[1]), rec = { f: m[1], s: m[2], H: +m[3], S: +m[4] };
  THERMO.set(k + '|' + m[2], rec);
  if (!THERMO.has(k + '|')) THERMO.set(k + '|', rec);
}

// average bond enthalpies, kJ/mol (data books differ a little)
const BOND = { 'H-H': 436, 'C-H': 413, 'C-C': 347, 'C=C': 614, 'C#C': 839, 'C-O': 358, 'C=O': 799, 'C#O': 1077, 'O-H': 463, 'O-O': 146, 'O=O': 498,
  'N-H': 391, 'N-N': 163, 'N=N': 418, 'N#N': 945, 'C-N': 305, 'C=N': 615, 'C#N': 891, 'N-O': 201, 'N=O': 607, 'H-F': 568, 'H-Cl': 432, 'H-Br': 366,
  'H-I': 298, 'F-F': 158, 'Cl-Cl': 243, 'Br-Br': 193, 'I-I': 151, 'C-F': 485, 'C-Cl': 339, 'C-Br': 276, 'C-I': 240, 'S-H': 363, 'S-S': 266,
  'S=O': 523, 'C-S': 272, 'C=S': 573, 'P-Cl': 326, 'P-H': 322, 'Si-O': 452, 'Si-H': 318, 'O-F': 190, 'O-Cl': 203, 'N-F': 272, 'N-Cl': 200, 'S-Cl': 255 };

// van der Waals constants: a (L²·bar/mol²), b (L/mol)
const VDW = { He: [0.0346, 0.0238], H2: [0.2476, 0.02661], N2: [1.370, 0.0387], O2: [1.382, 0.03186], Ar: [1.355, 0.03201], CO2: [3.640, 0.04267],
  CH4: [2.303, 0.04310], NH3: [4.225, 0.0371], H2O: [5.536, 0.03049], Cl2: [6.343, 0.05422], CO: [1.505, 0.03985], C2H6: [5.562, 0.0638] };

// standard reduction potentials at 25 °C, written as reductions
const POT_RAW = `F2 + 2e^- -> 2F^- | 2.87
H2O2 + 2H^+ + 2e^- -> 2H2O | 1.78
MnO4^- + 8H^+ + 5e^- -> Mn^2+ + 4H2O | 1.51
Au^3+ + 3e^- -> Au | 1.50
Cl2 + 2e^- -> 2Cl^- | 1.36
Cr2O7^2- + 14H^+ + 6e^- -> 2Cr^3+ + 7H2O | 1.33
O2 + 4H^+ + 4e^- -> 2H2O | 1.23
Br2 + 2e^- -> 2Br^- | 1.07
NO3^- + 4H^+ + 3e^- -> NO + 2H2O | 0.96
Ag^+ + e^- -> Ag | 0.80
Fe^3+ + e^- -> Fe^2+ | 0.77
I2 + 2e^- -> 2I^- | 0.54
Cu^+ + e^- -> Cu | 0.52
O2 + 2H2O + 4e^- -> 4OH^- | 0.40
Cu^2+ + 2e^- -> Cu | 0.34
Sn^4+ + 2e^- -> Sn^2+ | 0.15
2H^+ + 2e^- -> H2 | 0.00
Pb^2+ + 2e^- -> Pb | -0.13
Sn^2+ + 2e^- -> Sn | -0.14
Ni^2+ + 2e^- -> Ni | -0.25
Co^2+ + 2e^- -> Co | -0.28
Cd^2+ + 2e^- -> Cd | -0.40
Fe^2+ + 2e^- -> Fe | -0.44
Cr^3+ + 3e^- -> Cr | -0.74
Zn^2+ + 2e^- -> Zn | -0.76
2H2O + 2e^- -> H2 + 2OH^- | -0.83
Mn^2+ + 2e^- -> Mn | -1.18
Al^3+ + 3e^- -> Al | -1.66
Mg^2+ + 2e^- -> Mg | -2.37
Na^+ + e^- -> Na | -2.71
Ca^2+ + 2e^- -> Ca | -2.87
Ba^2+ + 2e^- -> Ba | -2.91
K^+ + e^- -> K | -2.93
Li^+ + e^- -> Li | -3.04`;
const terms = side => side.split(/\s\+\s/).map(t => t.trim()).filter(Boolean).map(t => { const m = t.match(/^(\d*)(.+)$/); return [m[1] ? +m[1] : 1, m[2]]; });
const POTENTIALS = POT_RAW.split('\n').map(line => {
  const [eq, E] = line.split('|').map(s => s.trim());
  const [l, r] = eq.split('->').map(s => s.trim());
  const left = terms(l), right = terms(r);
  const e = left.find(t => /^e\^-$/.test(t[1]));
  const ox = left.filter(t => t !== e), red = right;
  const main = ox[0][1], prod = red[0][1];
  return { eq, E: +E, n: e[0], ox, red, label: Calc.fmt ? `${main} / ${prod}` : main, main, prod };
});
// a metal on its own: the electrode is the metal; otherwise platinum
const isElementSolid = f => /^[A-Z][a-z]?$/.test(f) && Mol.EL[f] && Mol.isMetal && Mol.isMetal(f);

// ------------------------------------------------------------ reactions from an equation
/** balance an equation and list its species: [{ coef, f (formula), state, side: 1 reactant / -1 product }] */
function species(eqText) {
  if (!eqText || !/->|→|<=>|⇌|=/.test(eqText)) throw err('Type an equation, e.g. CH4 + O2 -> CO2 + H2O');
  let b = null;
  try { b = Rx.balance(eqText); } catch { b = null; }
  const text = b ? b.text : eqText;
  const parts = Mol.splitEquation(text);
  const ai = parts.findIndex(p => p.op && p.op !== '+');
  const out = [];
  parts.forEach((p, i) => {
    if (!p.s) return;
    const m = p.s.match(/^(\d+)\s*(.+)$/);
    const coef = m ? +m[1] : 1, rest = (m ? m[2] : p.s).replace(/[↑↓]$/, '');
    const st = rest.match(/\((s|l|g|aq)\)$/);
    out.push({ coef, f: rest.replace(/\((s|l|g|aq)\)$/, ''), state: st ? st[1] : '', side: i < ai ? 1 : -1 });
  });
  if (!b) throw err('Could not balance that equation');
  return { list: out, text: b.text, balanced: b.changed };
}
const gasState = s => s.state ? s.state === 'g' : Rx.stateOf(s.f) === 'g';

// ------------------------------------------------------------ energy
function thermo(eqText, T = 298.15) {
  const { list, text } = species(eqText);
  let H = 0, S = 0;
  const lines = [], missing = [];
  for (const s of list) {
    let k;
    try { k = keyOf(s.f); } catch { missing.push(s.f); continue; }
    const rec = THERMO.get(k + '|' + s.state) || (!s.state && THERMO.get(k + '|'));
    if (!rec) { missing.push(s.f + (s.state ? '(' + s.state + ')' : '')); continue; }
    H += s.side * -1 * s.coef * rec.H;   // products count +, reactants −
    S += s.side * -1 * s.coef * rec.S;
    lines.push({ s, rec });
  }
  if (missing.length) throw err('No data for ' + missing.join(', ') + ' (try adding states, e.g. H2O(l))');
  const G = H - T * S / 1000, K = Math.exp(-G * 1000 / (R * T));
  const steps = ['Equation: ' + text];
  const fmtSide = side => lines.filter(l => l.s.side === side).map(l => (l.s.coef > 1 ? l.s.coef + '×' : '') + '(' + fmt(l.rec.H, 4) + ')').join(' + ') || '0';
  steps.push('Hess\'s law: ΔH° = ΣΔHf°(products) − ΣΔHf°(reactants)');
  steps.push('ΔH° = [' + fmtSide(-1) + '] − [' + fmtSide(1) + '] = ' + fmt(H, 4) + ' kJ/mol');
  steps.push('ΔS° = ΣS°(products) − ΣS°(reactants) = ' + fmt(S, 4) + ' J/(mol·K)');
  steps.push('ΔG = ΔH − TΔS = ' + fmt(H, 4) + ' − ' + fmt(T, 4) + ' × ' + fmt(S / 1000, 3) + ' = ' + fmt(G, 4) + ' kJ/mol (at ' + fmt(T, 4) + ' K)');
  steps.push('K = e^(−ΔG/RT) = ' + fmt(K));
  steps.push(H < 0 ? 'Exothermic (gives out heat)' : H > 0 ? 'Endothermic (takes in heat)' : 'No heat change');
  const cross = S !== 0 ? H * 1000 / S : NaN;
  if (H < 0 && S > 0) steps.push('Spontaneous at every temperature (ΔH < 0, ΔS > 0)');
  else if (H > 0 && S < 0) steps.push('Never spontaneous (ΔH > 0, ΔS < 0)');
  else if (cross > 0) steps.push((H < 0 ? 'Spontaneous below ' : 'Spontaneous above ') + fmt(cross, 4) + ' K (' + fmt(cross - 273.15, 4) + ' °C), where ΔG = 0');
  steps.push(G < 0 ? 'At ' + fmt(T, 4) + ' K: spontaneous (ΔG < 0)' : 'At ' + fmt(T, 4) + ' K: not spontaneous (ΔG > 0)');
  steps.push('Data used: ' + lines.map(l => l.rec.f + '(' + l.rec.s + ') ' + fmt(l.rec.H, 4) + ', ' + fmt(l.rec.S, 4)).join('; '));
  return { H, S, G, K, steps, text };
}
function bondKey(a, b, o) { const s = o === 1 ? '-' : o === 2 ? '=' : '#', k1 = a + s + b, k2 = b + s + a; return BOND[k1] !== undefined ? k1 : BOND[k2] !== undefined ? k2 : [a, b].sort().join(s); }
function bondsOf(f) {
  const m = Mol.build(f);
  if (m.atoms.some(a => a.q) || m.atoms.some(a => Mol.isMetal(a.el))) throw err(f + ' is ionic: bond enthalpies are for covalent molecules (gases)');
  const out = {};
  for (const b of m.bonds) {
    let k = bondKey(m.atoms[b.a].el, m.atoms[b.b].el, b.o);
    if (k === 'C=O') { const c = m.atoms[b.a].el === 'C' ? b.a : b.b; if (m.bonds.filter(x => (x.a === c || x.b === c) && x.o === 2).length === 2 && f.replace(/\s/g, '') === 'CO2') k = 'C=O(CO2)'; }
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}
function bondEnthalpy(eqText) {
  const { list, text } = species(eqText);
  const broken = {}, formed = {};
  for (const s of list) {
    const b = bondsOf(s.f), into = s.side > 0 ? broken : formed;
    for (const k in b) into[k] = (into[k] || 0) + b[k] * s.coef;
  }
  const val = k => k === 'C=O(CO2)' ? 805 : BOND[k] !== undefined ? BOND[k] : BOND[k.split(/[-=#]/).reverse().join(k.match(/[-=#]/)[0])];
  const sum = (o, side) => {
    let t = 0; const parts = [];
    for (const k of Object.keys(o).sort()) {
      if (val(k) === undefined) throw err('No bond enthalpy for ' + k.replace('#', '≡'));
      t += o[k] * val(k); parts.push(o[k] + ' × ' + k.replace('#', '≡').replace('(CO2)', '') + ' (' + val(k) + ')');
    }
    return { t, txt: parts.join(' + ') || '0' };
  };
  const B = sum(broken), Fm = sum(formed), H = B.t - Fm.t;
  return { H, text, steps: ['Equation: ' + text, 'Bonds broken (reactants): ' + B.txt + ' = ' + fmt(B.t, 4) + ' kJ', 'Bonds made (products): ' + Fm.txt + ' = ' + fmt(Fm.t, 4) + ' kJ',
    'ΔH = Σ(broken) − Σ(made) = ' + fmt(B.t, 4) + ' − ' + fmt(Fm.t, 4) + ' = ' + fmt(H, 4) + ' kJ/mol', H < 0 ? 'Exothermic: more energy released making bonds than used breaking them' : 'Endothermic: more energy used breaking bonds than released making them',
    'Average bond enthalpies (gas phase), so the answer is approximate'] };
}
function leChatelier(eqText, dH) {
  const { list, text } = species(eqText);
  const r = list.filter(s => s.side > 0), p = list.filter(s => s.side < 0);
  const gas = l => l.filter(gasState).reduce((t, s) => t + s.coef, 0);
  const gr = gas(r), gp = gas(p);
  let H = dH;
  if (H === undefined) { try { H = thermo(eqText).H; } catch { H = undefined; } }
  const nm = s => s.f + (s.state ? '(' + s.state + ')' : '');
  const skip = s => s.state === 's' || s.state === 'l';
  const steps = ['Equilibrium: ' + text.replace('->', '<=>')];
  for (const s of r) if (!skip(s)) steps.push('Add ' + nm(s) + ' → shifts right (more products); remove it → shifts left');
  for (const s of p) if (!skip(s)) steps.push('Add ' + nm(s) + ' → shifts left (more reactants); remove it → shifts right');
  if (gr === gp) steps.push('Pressure: ' + gr + ' mol gas on each side, so pressure changes do not shift it');
  else steps.push('Raise the pressure → shifts ' + (gp < gr ? 'right' : 'left') + ' (to the side with fewer gas moles: ' + Math.min(gr, gp) + ' vs ' + Math.max(gr, gp) + ')');
  if (H === undefined) steps.push('Temperature: give ΔH to know (raising T favours the endothermic direction)');
  else steps.push('ΔH = ' + fmt(H, 4) + ' kJ/mol: raise the temperature → shifts ' + (H > 0 ? 'right (forward is endothermic), K gets bigger' : 'left (forward is exothermic), K gets smaller'));
  steps.push('A catalyst: no shift, equilibrium is reached faster');
  steps.push('Adding an inert gas at constant volume: no shift');
  return { steps, text };
}

// ------------------------------------------------------------ electrochemistry
function lcm(a, b) { const g = (x, y) => (y ? g(y, x % y) : x); return a / g(a, b) * b; }
function stateFor(f) { if (/^e\^/.test(f)) return ''; if (f === 'H2O') return 'l'; const s = Rx.stateOf(f); return s || (isElementSolid(f) ? 's' : ''); }
/** a galvanic cell from two half-cells (indexes into POTENTIALS) */
function cell(i, j) {
  const a = POTENTIALS[i], b = POTENTIALS[j];
  if (!a || !b) throw err('Pick two half-cells');
  if (i === j) throw err('Pick two different half-cells');
  const cat = a.E >= b.E ? a : b, an = cat === a ? b : a;
  const n = lcm(cat.n, an.n), kc = n / cat.n, ka = n / an.n;
  const net = new Map();
  const add = (list, k, sign) => { for (const [c, f] of list) net.set(f, (net.get(f) || 0) + sign * c * k); };
  add(cat.ox, kc, 1); add(cat.red, kc, -1);   // cathode: reduction as written (left = reactants)
  add(an.red, ka, 1); add(an.ox, ka, -1);     // anode: reversed
  const left = [], right = [];
  for (const [f, c] of net) { if (c > 0) left.push((c > 1 ? c : '') + f); else if (c < 0) right.push((-c > 1 ? -c : '') + f); }
  const overall = left.join(' + ') + ' -> ' + right.join(' + ');
  const E = cat.E - an.E, G = -n * F * E / 1000, K = Math.exp(n * F * E / (R * 298.15));
  const st = f => f + (stateFor(f) ? '(' + stateFor(f) + ')' : '');
  const electrode = h => { const solid = [...h.red, ...h.ox].map(t => t[1]).find(isElementSolid); return solid || null; };
  const half = (h, isAnode) => {
    const el = electrode(h), sol = [...h.ox, ...h.red].map(t => t[1]).filter(f => f !== el && f !== 'H2O' && !/^e\^/.test(f));
    const mid = sol.map(st).join(', ');
    return isAnode ? (el ? st(el) + ' | ' + mid : 'Pt(s) | ' + mid) : (el ? mid + ' | ' + st(el) : mid + ' | Pt(s)');
  };
  const notation = half(an, true) + ' || ' + half(cat, false);
  const steps = [
    'Cathode (reduction, + electrode): ' + cat.eq + '   E° = ' + cat.E.toFixed(2) + ' V',
    'Anode (oxidation, − electrode): ' + an.eq.replace('->', '<-') + '   E° = ' + an.E.toFixed(2) + ' V',
    'E°cell = E°(cathode) − E°(anode) = ' + cat.E.toFixed(2) + ' − (' + an.E.toFixed(2) + ') = ' + E.toFixed(2) + ' V',
    'Overall (' + n + ' e^- moved): ' + overall,
    'ΔG° = −nFE° = −' + n + ' × 96485 × ' + E.toFixed(2) + ' = ' + fmt(G, 4) + ' kJ/mol',
    'K = e^(nFE°/RT) = ' + fmt(K),
    'Cell: ' + notation,
    'Electrons flow through the wire from the anode (' + (electrode(an) || 'Pt') + ') to the cathode (' + (electrode(cat) || 'Pt') + ')',
  ];
  return { E, G, K, n, overall, notation, cathode: cat, anode: an, steps };
}

// ------------------------------------------------------------ rates
function solve3(A, b) {   // 3×3 linear system, Gaussian elimination
  const M = A.map((r, i) => [...r, b[i]]), n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const supNum = x => String(x).replace(/-/g, '⁻').replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).replace('.', '·');
const niceOrder = x => { const h = Math.round(x * 2) / 2; return Math.abs(h - x) < 0.15 ? h : Math.round(x * 100) / 100; };
function initialRates(rows) {   // rows: [{a, b, r}] (b may be undefined)
  rows = rows.filter(x => x.a > 0 && x.r > 0);
  if (rows.length < 2) throw err('Give at least two experiments ([A] and rate)');
  const useB = rows.filter(x => x.b > 0).length === rows.length && new Set(rows.map(x => x.b)).size > 1;
  let x, y = 0;
  const steps = [];
  if (!useB) {
    // least squares of ln r against ln [A]
    const X = rows.map(q => lnr(q.a)), Y = rows.map(q => lnr(q.r)), mx = X.reduce((s, v) => s + v, 0) / X.length, my = Y.reduce((s, v) => s + v, 0) / Y.length;
    const sxx = X.reduce((s, v) => s + (v - mx) ** 2, 0);
    if (sxx < 1e-12) throw err('[A] must change between experiments');
    x = X.reduce((s, v, i) => s + (v - mx) * (Y[i] - my), 0) / sxx;
    steps.push('Order in A: rate ∝ [A]^x, x = Δln(rate) / Δln[A] = ' + fmt(x, 3));
  } else {
    if (rows.length < 3) throw err('With [A] and [B], give at least three experiments');
    // ln r = ln k + x ln A + y ln B  (least squares)
    const Z = rows.map(q => [1, lnr(q.a), lnr(q.b)]), Y = rows.map(q => lnr(q.r));
    const AtA = [0, 1, 2].map(i => [0, 1, 2].map(j => Z.reduce((s, z) => s + z[i] * z[j], 0))), Atb = [0, 1, 2].map(i => Z.reduce((s, z, k) => s + z[i] * Y[k], 0));
    const sol = solve3(AtA, Atb);
    if (!sol) throw err('Change [A] and [B] separately in the experiments');
    x = sol[1]; y = sol[2];
    steps.push('Comparing experiments: order in A = ' + fmt(x, 3) + ', order in B = ' + fmt(y, 3));
  }
  x = niceOrder(x); y = niceOrder(y);
  const order = x + y;
  const ks = rows.map(q => q.r / (q.a ** x * (useB ? q.b ** y : 1))), k = ks.reduce((s, v) => s + v, 0) / ks.length;
  const ku = order === 1 ? 's⁻¹' : order === 0 ? 'M s⁻¹' : 'M' + supNum(1 - order) + ' s⁻¹';
  steps.push('Rate = k[A]' + (x !== 1 ? '^' + x : '') + (useB ? '[B]' + (y !== 1 ? '^' + y : '') : '') + '   (overall order ' + order + ')');
  steps.push('k = rate / ([A]' + (x !== 1 ? '^' + x : '') + (useB ? '[B]' + (y !== 1 ? '^' + y : '') : '') + ') = ' + fmt(k) + ' ' + ku + (rows.length > 2 ? ' (average of ' + rows.length + ' experiments)' : ''));
  return { x, y, k, order, steps, big: 'rate = ' + fmt(k) + ' [A]' + (x !== 1 ? '^' + x : '') + (useB ? '[B]' + (y !== 1 ? '^' + y : '') : '') };
}

// ------------------------------------------------------------ the calculators, one tab each
const T298 = 298.15;
const tab = (name, calcs) => ({ name, calcs });
const TABS = {
  gases: tab('Gases', {
    ideal: {
      name: 'Ideal gas  PV = nRT',
      fields: [['P', 'pressure', 'P', 'atm'], ['V', 'volume', 'Vol', 'L'], ['n', 'moles', 'n', 'mol'], ['T', 'temperature', 'T', 'K']],
      solve(v, u) {
        const { miss } = need(v, ['P', 'V', 'n', 'T']);
        const r = { P: v.n * R * v.T / v.V, V: v.n * R * v.T / v.P, n: v.P * v.V / (R * v.T), T: v.P * v.V / (v.n * R) }[miss];
        const eq = { P: 'P = nRT / V', V: 'V = nRT / P', n: 'n = PV / RT', T: 'T = PV / nR' }[miss];
        const steps = convSteps(v, u, this.fields);
        steps.push('R = 8.314 kPa·L/(mol·K) = 0.08206 L·atm/(mol·K)', eq + ' = ' + show(dimOf(this, miss), r, u[miss]));
        if (miss === 'T') steps.push('= ' + fmt(r - 273.15) + ' °C');
        return { res: { [miss]: r }, steps };
      },
    },
    combined: {
      name: 'Combined gas law  P1V1/T1 = P2V2/T2',
      fields: [['P1', 'P1', 'P', 'atm'], ['V1', 'V1', 'Vol', 'L'], ['T1', 'T1', 'T', 'K'], ['P2', 'P2', 'P', 'atm'], ['V2', 'V2', 'Vol', 'L'], ['T2', 'T2', 'T', 'K']],
      hint: 'Something kept the same? Type it twice (same T: Boyle\'s law, same P: Charles\'s law, same V: Gay-Lussac\'s law).',
      solve(v, u) {
        const { miss } = need(v, ['P1', 'V1', 'T1', 'P2', 'V2', 'T2']);
        const k1 = v.P1 * v.V1 / v.T1, k2 = v.P2 * v.V2 / v.T2;
        const r = { P1: k2 * v.T1 / v.V1, V1: k2 * v.T1 / v.P1, T1: v.P1 * v.V1 / k2, P2: k1 * v.T2 / v.V2, V2: k1 * v.T2 / v.P2, T2: v.P2 * v.V2 / k1 }[miss];
        const eq = { P1: 'P1 = P2V2T1 / (T2V1)', V1: 'V1 = P2V2T1 / (T2P1)', T1: 'T1 = P1V1T2 / (P2V2)', P2: 'P2 = P1V1T2 / (T1V2)', V2: 'V2 = P1V1T2 / (T1P2)', T2: 'T2 = P2V2T1 / (P1V1)' }[miss];
        const steps = convSteps(v, u, this.fields);
        steps.push('Temperatures in kelvin', eq + ' = ' + show(dimOf(this, miss), r, u[miss]));
        return { res: { [miss]: r }, steps };
      },
    },
    density: {
      name: 'Gas density and molar mass  M = dRT / P',
      fields: [['d', 'density', 'g/L'], ['P', 'pressure', 'P', 'atm'], ['T', 'temperature', 'T', 'K'], ['M', 'molar mass', 'g/mol']],
      solve(v, u) {
        const { miss } = need(v, ['d', 'P', 'T', 'M']);
        const r = { M: v.d * R * v.T / v.P, d: v.M * v.P / (R * v.T), P: v.d * R * v.T / v.M, T: v.M * v.P / (v.d * R) }[miss];
        const eq = { M: 'M = dRT / P', d: 'd = PM / RT', P: 'P = dRT / M', T: 'T = PM / dR' }[miss];
        const steps = convSteps(v, u, this.fields);
        steps.push('From PV = nRT with n = m/M and d = m/V', eq + ' = ' + (dimOf(this, miss) ? show(dimOf(this, miss), r, u[miss]) : fmt(r) + ' ' + plainUnit(this, miss)));
        if (miss === 'M') { const g = guessGas(r); if (g) steps.push('Close to ' + g); }
        return { res: { [miss]: r }, steps };
      },
    },
    dalton: {
      name: 'Partial pressures (Dalton\'s law)', fill: 'custom',
      fields: [['g1', 'gas 1', 'text', 'N2'], ['n1', 'moles of gas 1', 'n', 'mol'], ['g2', 'gas 2', 'text', 'O2'], ['n2', 'moles of gas 2', 'n', 'mol'], ['g3', 'gas 3', 'text', 'Ar'], ['n3', 'moles of gas 3', 'n', 'mol'], ['P', 'total pressure', 'P', 'atm']],
      hint: 'Give the moles (or mass ratio as moles) of two or three gases and the total pressure.',
      solve(v, u, t) {
        const gs = [1, 2, 3].map(i => ({ g: (t['g' + i] || 'gas ' + i).trim(), n: v['n' + i] })).filter(x => x.n > 0);
        if (gs.length < 2 || !(v.P > 0)) throw err('Give the moles of at least two gases and the total pressure');
        const tot = gs.reduce((s, x) => s + x.n, 0);
        const steps = ['Total moles = ' + gs.map(x => fmt(x.n)).join(' + ') + ' = ' + fmt(tot) + ' mol'];
        for (const x of gs) steps.push('P(' + x.g + ') = x × P = ' + fmt(x.n) + '/' + fmt(tot) + ' × ' + show('P', v.P, u.P) + ' = ' + show('P', x.n / tot * v.P, u.P) + '  (mole fraction ' + fmt(x.n / tot) + ')');
        steps.push('The partial pressures add up to the total pressure');
        return { res: {}, steps, big: gs.map(x => 'P(' + x.g + ') = ' + show('P', x.n / tot * v.P, u.P)).join(', ') };
      },
    },
    graham: {
      name: 'Effusion (Graham\'s law)', fill: 'custom',
      fields: [['f1', 'gas 1', 'text', 'H2'], ['f2', 'gas 2', 'text', 'O2']],
      solve(v, u, t) {
        if (!t.f1 || !t.f2) throw err('Type two gases, e.g. H2 and O2');
        const M1 = molar(t.f1), M2 = molar(t.f2), k = Math.sqrt(M2 / M1);
        return { res: {}, big: 'rate(' + t.f1 + ') / rate(' + t.f2 + ') = ' + fmt(k), steps: ['M(' + t.f1 + ') = ' + M1.toFixed(2) + ' g/mol, M(' + t.f2 + ') = ' + M2.toFixed(2) + ' g/mol',
          'rate1 / rate2 = √(M2 / M1) = √(' + M2.toFixed(2) + ' / ' + M1.toFixed(2) + ') = ' + fmt(k), k > 1 ? t.f1 + ' escapes ' + fmt(k) + ' times faster (lighter molecules move faster)' : t.f2 + ' escapes ' + fmt(1 / k) + ' times faster (lighter molecules move faster)',
          'Time for the same amount to escape: t1 / t2 = ' + fmt(1 / k)] };
      },
    },
    molarvol: {
      name: 'Molar volume  Vm = RT / P', fill: 'custom',
      fields: [['T', 'temperature', 'T', '°C'], ['P', 'pressure', 'P', 'atm'], ['V', 'gas volume', 'Vol', 'L'], ['n', 'moles', 'n', 'mol']],
      hint: 'Give T and P, then a volume or moles. STP: 0 °C and 1 atm (22.4 L/mol); room temperature: 25 °C (24.5 L/mol).',
      solve(v, u) {
        if (!(v.T > 0) || !(v.P > 0)) throw err('Give the temperature and pressure');
        const Vm = R * v.T / v.P, steps = convSteps(v, u, this.fields);
        steps.push('Vm = RT / P = 8.314 × ' + fmt(v.T) + ' / ' + fmt(v.P) + ' = ' + fmt(Vm) + ' L/mol');
        const res = {};
        if (v.V > 0 && v.n === undefined) { res.n = v.V / Vm; steps.push('n = V / Vm = ' + fmt(v.V) + ' / ' + fmt(Vm) + ' = ' + fmt(res.n) + ' mol'); }
        else if (v.n > 0 && v.V === undefined) { res.V = v.n * Vm; steps.push('V = n × Vm = ' + fmt(v.n) + ' × ' + fmt(Vm) + ' = ' + show('Vol', res.V, u.V)); }
        return { res, steps, big: 'Vm = ' + fmt(Vm) + ' L/mol' + (res.n !== undefined ? ', n = ' + fmt(res.n) + ' mol' : res.V !== undefined ? ', V = ' + show('Vol', res.V, u.V) : '') };
      },
    },
    vdw: {
      name: 'Real gas (van der Waals)', fill: 'custom',
      fields: [['g', 'gas', 'select', 'CO2', Object.keys(VDW)], ['n', 'moles', 'n', 'mol'], ['V', 'volume', 'Vol', 'L'], ['T', 'temperature', 'T', 'K']],
      solve(v, u, t) {
        const [a, b] = VDW[t.g] || VDW.CO2;
        if (!(v.n > 0 && v.V > 0 && v.T > 0)) throw err('Give moles, volume and temperature');
        if (v.V <= v.n * b) throw err('The volume is smaller than the molecules themselves (nb)');
        const Pr = v.n * RBAR * v.T / (v.V - v.n * b) - a * v.n * v.n / (v.V * v.V), Pi = v.n * RBAR * v.T / v.V;
        const steps = convSteps(v, u, this.fields);
        steps.push(t.g + ': a = ' + a + ' L²·bar/mol², b = ' + b + ' L/mol');
        steps.push('(P + an²/V²)(V − nb) = nRT  →  P = nRT/(V − nb) − an²/V² = ' + fmt(Pr) + ' bar = ' + fmt(Pr * 100 / 101.325) + ' atm');
        steps.push('Ideal gas: P = nRT/V = ' + fmt(Pi) + ' bar; the real gas is ' + fmt(Math.abs(1 - Pr / Pi) * 100) + '% ' + (Pr < Pi ? 'lower (attractions win)' : 'higher (molecule size wins)'));
        steps.push('Compressibility Z = PV/nRT = ' + fmt(Pr * v.V / (v.n * RBAR * v.T)));
        return { res: {}, steps, big: 'P = ' + fmt(Pr) + ' bar (ideal ' + fmt(Pi) + ' bar)' };
      },
    },
    convert: {
      name: 'Unit converter', fill: 'custom',
      fields: [['dim', 'quantity', 'select', 'P', ['P', 'Vol', 'T', 'E', 'm', 't'], DIM_NAMES], ['x', 'value', 'dyn', '']],
      solve(v, u, t) {
        const dim = t.dim || 'P';
        if (v.x === undefined) throw err('Type a value');
        const base = v.x, steps = [];
        for (const k of Object.keys(UNITS[dim])) steps.push('= ' + fmt(fromBase(dim, base, k), 4) + ' ' + k);
        return { res: {}, steps, big: fmt(fromBase(dim, base, u.x), 4) + ' ' + u.x };
      },
    },
  }),
  energy: tab('Energy', {
    reaction: {
      name: 'ΔH°, ΔS°, ΔG° and K of a reaction (data tables)', fill: 'custom',
      fields: [['eq', 'equation', 'eq', 'CH4(g) + 2O2(g) -> CO2(g) + 2H2O(l)'], ['T', 'temperature', 'T', 'K']],
      hint: 'Uses standard enthalpies of formation and entropies at 298 K (Hess\'s law). Add states like H2O(l) or H2O(g).',
      solve(v, u, t) {
        const r = thermo(t.eq, v.T > 0 ? v.T : T298);
        return { res: {}, steps: r.steps, big: 'ΔH° = ' + fmt(r.H, 4) + ' kJ/mol, ΔG = ' + fmt(r.G, 4) + ' kJ/mol' };
      },
    },
    bonds: {
      name: 'ΔH from bond enthalpies', fill: 'custom',
      fields: [['eq', 'equation', 'eq', 'CH4 + 2O2 -> CO2 + 2H2O']],
      hint: 'Bonds come from the molecules\' structures (as drawn by Board). For covalent molecules in the gas phase.',
      solve(v, u, t) { const r = bondEnthalpy(t.eq); return { res: {}, steps: r.steps, big: 'ΔH ≈ ' + fmt(r.H, 4) + ' kJ/mol' }; },
    },
    heat: {
      name: 'Heat  q = mcΔT (calorimetry)', fill: 'custom',
      fields: [['m', 'mass of water / solution', 'm', 'g'], ['c', 'specific heat c', 'J/(g·K)'], ['dT', 'temperature change ΔT', 'K (= °C)'], ['q', 'heat q', 'E', 'J'], ['n', 'moles that reacted (optional)', 'n', 'mol']],
      hint: 'Water: c = 4.18 J/(g·K). Fill three of m, c, ΔT, q. Add moles to get ΔH per mole (temperature went up → ΔH negative).',
      solve(v, u) {
        if (v.c === undefined && !(v.m && v.dT && v.q)) v.c = 4.18;
        const ids = ['m', 'c', 'dT', 'q'], miss = ids.filter(i => v[i] === undefined);
        if (miss.length !== 1) throw err('Fill in three of m, c, ΔT and q');
        const qJ = v.q !== undefined ? v.q * 1000 : undefined;   // q in base kJ -> J
        const r = { q: v.m * v.c * v.dT / 1000, m: qJ / (v.c * v.dT), c: qJ / (v.m * v.dT), dT: qJ / (v.m * v.c) }[miss[0]];
        const vv = { ...v, [miss[0]]: r };
        const steps = ['q = mcΔT = ' + fmt(vv.m) + ' g × ' + fmt(vv.c) + ' J/(g·K) × ' + fmt(vv.dT) + ' K = ' + fmt(vv.q * 1000) + ' J = ' + fmt(vv.q) + ' kJ'];
        if (miss[0] !== 'q') steps.push({ m: 'm = q / (cΔT)', c: 'c = q / (mΔT)', dT: 'ΔT = q / (mc)' }[miss[0]] + ' = ' + fmt(r) + ' ' + { m: 'g', c: 'J/(g·K)', dT: 'K' }[miss[0]]);
        let big = null;
        if (v.n > 0) { const dH = -vv.q / v.n; steps.push('ΔH = −q / n = −' + fmt(vv.q) + ' / ' + fmt(v.n) + ' = ' + fmt(dH) + ' kJ/mol (if the temperature went up)'); big = 'ΔH = ' + fmt(dH) + ' kJ/mol'; }
        return { res: { [miss[0]]: miss[0] === 'q' ? r : r }, steps, big };
      },
    },
    gibbs: {
      name: 'ΔG = ΔH − TΔS',
      fields: [['H', 'ΔH', 'kJ/mol'], ['S', 'ΔS', 'J/(mol·K)'], ['T', 'temperature', 'T', 'K'], ['G', 'ΔG', 'kJ/mol']],
      solve(v, u) {
        const { miss } = need(v, ['H', 'S', 'T', 'G']);
        const r = { G: v.H - v.T * v.S / 1000, H: v.G + v.T * v.S / 1000, S: (v.H - v.G) / v.T * 1000, T: (v.H - v.G) / (v.S / 1000) }[miss];
        const vv = { ...v, [miss]: r };
        const steps = ['ΔS in kJ: ' + fmt(vv.S / 1000) + ' kJ/(mol·K)', { G: 'ΔG = ΔH − TΔS', H: 'ΔH = ΔG + TΔS', S: 'ΔS = (ΔH − ΔG) / T', T: 'T = (ΔH − ΔG) / ΔS' }[miss] + ' = ' + (miss === 'T' ? show('T', r, u.T) : fmt(r) + ' ' + plainUnit(this, miss))];
        steps.push(vv.G < 0 ? 'ΔG < 0: spontaneous' : vv.G > 0 ? 'ΔG > 0: not spontaneous' : 'ΔG = 0: at equilibrium');
        if (vv.S && vv.H * vv.S > 0) steps.push('Changes over at T = ΔH/ΔS = ' + fmt(vv.H * 1000 / vv.S) + ' K');
        return { res: { [miss]: r }, steps };
      },
    },
    gk: {
      name: 'ΔG° = −RT ln K',
      fields: [['G', 'ΔG°', 'kJ/mol'], ['T', 'temperature', 'T', 'K'], ['K', 'K', '']],
      solve(v, u) {
        const { miss } = need(v, ['G', 'T', 'K']);
        const r = { K: Math.exp(-v.G * 1000 / (R * v.T)), G: -R * v.T * lnr(v.K) / 1000, T: -v.G * 1000 / (R * lnr(v.K)) }[miss];
        const eq = { K: 'K = e^(−ΔG°/RT) = e^(' + fmt(-v.G * 1000 / (R * v.T)) + ')', G: 'ΔG° = −RT ln K', T: 'T = −ΔG° / (R ln K)' }[miss];
        return { res: { [miss]: r }, steps: ['R = 8.314 J/(mol·K), ΔG° in J', eq + ' = ' + (miss === 'T' ? show('T', r, u.T) : fmt(r) + (miss === 'G' ? ' kJ/mol' : '')),
          (miss === 'K' ? r : v.K) > 1 ? 'K > 1: products are favoured' : 'K < 1: reactants are favoured'] };
      },
    },
    kpkc: {
      name: 'Kp = Kc(RT)^Δn', fill: 'custom',
      fields: [['eq', 'equation (for Δn)', 'eq', 'N2(g) + 3H2(g) <=> 2NH3(g)'], ['dn', 'or Δn (gas moles)', ''], ['T', 'temperature', 'T', 'K'], ['Kc', 'Kc', ''], ['Kp', 'Kp (atm)', '']],
      solve(v, u, t) {
        let dn = v.dn;
        const steps = [];
        if (dn === undefined) {
          if (!t.eq) throw err('Type the equation or Δn');
          const { list, text } = species(t.eq);
          const gp = list.filter(s => s.side < 0 && gasState(s)).reduce((a, s) => a + s.coef, 0), gr = list.filter(s => s.side > 0 && gasState(s)).reduce((a, s) => a + s.coef, 0);
          dn = gp - gr; steps.push(text + ':  Δn = ' + gp + ' − ' + gr + ' = ' + dn + ' (gas moles, products − reactants)');
        } else steps.push('Δn = ' + dn);
        if (!(v.T > 0)) throw err('Give the temperature');
        const f = (RATM * v.T) ** dn;
        steps.push('(RT)^Δn = (0.08206 × ' + fmt(v.T) + ')^' + dn + ' = ' + fmt(f));
        if (v.Kc !== undefined && v.Kp === undefined) { const Kp = v.Kc * f; steps.push('Kp = Kc(RT)^Δn = ' + fmt(v.Kc) + ' × ' + fmt(f) + ' = ' + fmt(Kp)); return { res: {}, steps, big: 'Kp = ' + fmt(Kp) }; }
        if (v.Kp !== undefined && v.Kc === undefined) { const Kc = v.Kp / f; steps.push('Kc = Kp / (RT)^Δn = ' + fmt(v.Kp) + ' / ' + fmt(f) + ' = ' + fmt(Kc)); return { res: {}, steps, big: 'Kc = ' + fmt(Kc) }; }
        throw err('Give Kc or Kp (one of them)');
      },
    },
    vanthoff: {
      name: 'K at another temperature (van \'t Hoff)',
      fields: [['K1', 'K1', ''], ['T1', 'T1', 'T', 'K'], ['K2', 'K2', ''], ['T2', 'T2', 'T', 'K'], ['H', 'ΔH°', 'kJ/mol']],
      solve(v, u) {
        const { miss } = need(v, ['K1', 'T1', 'K2', 'T2', 'H']);
        const d = (a, b) => 1 / a - 1 / b;
        let r;
        if (miss === 'K2') r = v.K1 * Math.exp(-v.H * 1000 / R * d(v.T2, v.T1));
        else if (miss === 'K1') r = v.K2 / Math.exp(-v.H * 1000 / R * d(v.T2, v.T1));
        else if (miss === 'H') r = -R * lnr(v.K2 / v.K1) / d(v.T2, v.T1) / 1000;
        else if (miss === 'T2') r = 1 / (1 / v.T1 - R * lnr(v.K2 / v.K1) / (v.H * 1000));
        else r = 1 / (1 / v.T2 + R * lnr(v.K2 / v.K1) / (v.H * 1000));
        return { res: { [miss]: r }, steps: ['ln(K2/K1) = −(ΔH°/R)(1/T2 − 1/T1)', miss + ' = ' + (dimOf(this, miss) ? show('T', r, u[miss]) : fmt(r) + (miss === 'H' ? ' kJ/mol' : ''))] };
      },
    },
    lechat: {
      name: 'Le Chatelier: what shifts the equilibrium', fill: 'custom',
      fields: [['eq', 'equilibrium', 'eq', 'N2(g) + 3H2(g) <=> 2NH3(g)'], ['H', 'ΔH (optional)', 'kJ/mol']],
      hint: 'Without ΔH, it is looked up in the data table when it can be.',
      solve(v, u, t) { const r = leChatelier(t.eq, v.H); return { res: {}, steps: r.steps }; },
    },
    clausius: {
      name: 'Vapour pressure (Clausius–Clapeyron)',
      fields: [['P1', 'P1', 'P', 'mmHg'], ['T1', 'T1', 'T', '°C'], ['P2', 'P2', 'P', 'mmHg'], ['T2', 'T2', 'T', '°C'], ['H', 'ΔHvap', 'kJ/mol']],
      hint: 'Water: ΔHvap = 40.7 kJ/mol, boils at 100 °C (760 mmHg). Normal boiling point: P = 760 mmHg.',
      solve(v, u) {
        const { miss } = need(v, ['P1', 'T1', 'P2', 'T2', 'H']);
        const d = 1 / v.T2 - 1 / v.T1;
        let r;
        if (miss === 'P2') r = v.P1 * Math.exp(-v.H * 1000 / R * d);
        else if (miss === 'P1') r = v.P2 / Math.exp(-v.H * 1000 / R * d);
        else if (miss === 'H') r = -R * lnr(v.P2 / v.P1) / d / 1000;
        else if (miss === 'T2') r = 1 / (1 / v.T1 - R * lnr(v.P2 / v.P1) / (v.H * 1000));
        else r = 1 / (1 / v.T2 + R * lnr(v.P2 / v.P1) / (v.H * 1000));
        const steps = convSteps(v, u, this.fields);
        steps.push('ln(P2/P1) = −(ΔHvap/R)(1/T2 − 1/T1)', miss + ' = ' + (miss === 'H' ? fmt(r) + ' kJ/mol' : show(dimOf(this, miss), r, u[miss])));
        return { res: { [miss]: r }, steps };
      },
    },
  }),
  rates: tab('Rates', {
    initial: {
      name: 'Rate law from initial rates', fill: 'custom',
      fields: [['a1', 'exp 1: [A]', 'c', 'M'], ['b1', '[B]', 'c', 'M'], ['r1', 'rate', 'M/s'], ['a2', 'exp 2: [A]', 'c', 'M'], ['b2', '[B]', 'c', 'M'], ['r2', 'rate', 'M/s'],
        ['a3', 'exp 3: [A]', 'c', 'M'], ['b3', '[B]', 'c', 'M'], ['r3', 'rate', 'M/s'], ['a4', 'exp 4: [A]', 'c', 'M'], ['b4', '[B]', 'c', 'M'], ['r4', 'rate', 'M/s']],
      hint: 'Leave [B] empty for one reactant. With two reactants, change one at a time in at least three experiments.',
      solve(v) { const rows = [1, 2, 3, 4].map(i => ({ a: v['a' + i], b: v['b' + i], r: v['r' + i] })); const r = initialRates(rows); return { res: {}, steps: r.steps, big: r.big }; },
    },
    integrated: {
      name: 'Integrated rate law', fill: 'custom',
      fields: [['ord', 'order', 'select', '1', ['0', '1', '2'], { 0: 'zero order', 1: 'first order', 2: 'second order' }], ['A0', '[A]₀', 'c', 'M'], ['k', 'k', 'per s (1st)'], ['t', 'time', 't', 's'], ['A', '[A] at t', 'c', 'M']],
      hint: 'Fill three of [A]₀, k, t, [A]. k in M/s (zero), 1/s (first) or 1/(M·s) (second), with the same time unit as seconds.',
      solve(v, u, t) {
        const o = +(t.ord || 1), { miss } = need(v, ['A0', 'k', 't', 'A']);
        let r, eq;
        if (o === 0) { eq = '[A] = [A]₀ − kt'; r = { A: v.A0 - v.k * v.t, A0: v.A + v.k * v.t, k: (v.A0 - v.A) / v.t, t: (v.A0 - v.A) / v.k }[miss]; }
        else if (o === 1) { eq = 'ln[A] = ln[A]₀ − kt'; r = { A: v.A0 * Math.exp(-v.k * v.t), A0: v.A * Math.exp(v.k * v.t), k: lnr(v.A0 / v.A) / v.t, t: lnr(v.A0 / v.A) / v.k }[miss]; }
        else { eq = '1/[A] = 1/[A]₀ + kt'; r = { A: 1 / (1 / v.A0 + v.k * v.t), A0: 1 / (1 / v.A - v.k * v.t), k: (1 / v.A - 1 / v.A0) / v.t, t: (1 / v.A - 1 / v.A0) / v.k }[miss]; }
        if (!Number.isFinite(r) || r < 0) throw err('No answer with these numbers (e.g. [A] would be negative)');
        const vv = { ...v, [miss]: r };
        const half = o === 0 ? vv.A0 / (2 * vv.k) : o === 1 ? Math.LN2 / vv.k : 1 / (vv.k * vv.A0);
        const steps = [eq, miss + ' = ' + (miss === 't' ? show('t', r, u.t) : miss === 'k' ? fmt(r) : show('c', r, u[miss])),
          'Half-life t½ = ' + (o === 0 ? '[A]₀ / 2k' : o === 1 ? 'ln 2 / k' : '1 / (k[A]₀)') + ' = ' + show('t', half, u.t || 's'),
          'Straight-line plot: ' + (o === 0 ? '[A] against t' : o === 1 ? 'ln[A] against t' : '1/[A] against t') + ' (slope ' + (o === 2 ? '+' : '−') + 'k)'];
        return { res: { [miss]: r }, steps };
      },
    },
    decay: {
      name: 'Half-life and radioactive decay',
      fields: [['N0', 'amount at start', 'any unit'], ['N', 'amount left', 'same unit'], ['t', 'time', 't', 'yr'], ['h', 'half-life', 't', 'yr']],
      hint: 'C-14: half-life 5730 years. Amounts can be grams, %, counts per minute…',
      solve(v, u) {
        const { miss } = need(v, ['N0', 'N', 't', 'h']);
        const r = { N: v.N0 * 0.5 ** (v.t / v.h), N0: v.N / 0.5 ** (v.t / v.h), t: v.h * Math.log2(v.N0 / v.N), h: v.t / Math.log2(v.N0 / v.N) }[miss];
        const vv = { ...v, [miss]: r };
        return { res: { [miss]: r }, steps: ['N = N₀ (½)^(t / t½)', 'Number of half-lives: t / t½ = ' + fmt(vv.t / vv.h), miss + ' = ' + (miss === 't' || miss === 'h' ? show('t', r, u[miss]) : fmt(r)), 'Decay constant λ = ln 2 / t½ = ' + fmt(Math.LN2 / vv.h) + ' per s'] };
      },
    },
    arrhenius: {
      name: 'Activation energy (Arrhenius, two temperatures)',
      fields: [['k1', 'k1', ''], ['T1', 'T1', 'T', 'K'], ['k2', 'k2', ''], ['T2', 'T2', 'T', 'K'], ['Ea', 'Ea', 'kJ/mol']],
      solve(v, u) {
        const { miss } = need(v, ['k1', 'T1', 'k2', 'T2', 'Ea']);
        const d = 1 / v.T1 - 1 / v.T2;
        let r;
        if (miss === 'Ea') r = R * lnr(v.k2 / v.k1) / d / 1000;
        else if (miss === 'k2') r = v.k1 * Math.exp(v.Ea * 1000 / R * d);
        else if (miss === 'k1') r = v.k2 / Math.exp(v.Ea * 1000 / R * d);
        else if (miss === 'T2') r = 1 / (1 / v.T1 - R * lnr(v.k2 / v.k1) / (v.Ea * 1000));
        else r = 1 / (1 / v.T2 + R * lnr(v.k2 / v.k1) / (v.Ea * 1000));
        const steps = convSteps(v, u, this.fields);
        steps.push('ln(k2/k1) = (Ea/R)(1/T1 − 1/T2)', miss + ' = ' + (miss === 'Ea' ? fmt(r) + ' kJ/mol' : miss[0] === 'T' ? show('T', r, u[miss]) : fmt(r)));
        return { res: { [miss]: r }, steps };
      },
    },
    arrA: {
      name: 'Arrhenius equation  k = A e^(−Ea/RT)',
      fields: [['k', 'k', ''], ['A', 'A (pre-exponential factor)', ''], ['Ea', 'Ea', 'kJ/mol'], ['T', 'temperature', 'T', 'K']],
      solve(v, u) {
        const { miss } = need(v, ['k', 'A', 'Ea', 'T']);
        const r = { k: v.A * Math.exp(-v.Ea * 1000 / (R * v.T)), A: v.k / Math.exp(-v.Ea * 1000 / (R * v.T)), Ea: -R * v.T * lnr(v.k / v.A) / 1000, T: -v.Ea * 1000 / (R * lnr(v.k / v.A)) }[miss];
        const vv = { ...v, [miss]: r };
        return { res: { [miss]: r }, steps: ['k = A e^(−Ea/RT)', miss + ' = ' + (miss === 'T' ? show('T', r, u.T) : fmt(r) + (miss === 'Ea' ? ' kJ/mol' : '')), 'Fraction of collisions with enough energy: e^(−Ea/RT) = ' + fmt(Math.exp(-vv.Ea * 1000 / (R * vv.T)))] };
      },
    },
  }),
  electro: tab('Electro', {
    cell: {
      name: 'Galvanic cell from two half-cells', fill: 'custom',
      fields: [['h1', 'half-cell 1', 'select', '14', POTENTIALS.map((_, i) => String(i)), Object.fromEntries(POTENTIALS.map((p, i) => [i, p.eq + '  (' + p.E.toFixed(2) + ' V)']))],
        ['h2', 'half-cell 2', 'select', '24', POTENTIALS.map((_, i) => String(i)), Object.fromEntries(POTENTIALS.map((p, i) => [i, p.eq + '  (' + p.E.toFixed(2) + ' V)']))]],
      hint: 'The half-cell with the higher (more positive) E° is reduced: it is the cathode.',
      solve(v, u, t) { const r = cell(+t.h1, +t.h2); return { res: {}, steps: r.steps, big: 'E°cell = ' + r.E.toFixed(2) + ' V' }; },
    },
    nernst: {
      name: 'Nernst equation  E = E° − (RT/nF) ln Q',
      fields: [['E0', 'E°', 'V'], ['n', 'electrons n', ''], ['Q', 'reaction quotient Q', ''], ['T', 'temperature', 'T', 'K'], ['E', 'E', 'V']],
      hint: 'Leave T empty for 25 °C (E = E° − 0.0592/n log Q). For Zn | Zn²⁺ || Cu²⁺ | Cu: Q = [Zn²⁺]/[Cu²⁺].',
      solve(v, u) {
        if (v.T === undefined) v.T = T298;
        const { miss } = need(v, ['E0', 'n', 'Q', 'E']);
        const f = R * v.T / F;
        const r = { E: v.E0 - f / v.n * lnr(v.Q), E0: v.E + f / v.n * lnr(v.Q), Q: Math.exp((v.E0 - v.E) * v.n / f), n: f * lnr(v.Q) / (v.E0 - v.E) }[miss];
        return { res: { [miss]: r }, steps: ['RT/F = ' + fmt(f) + ' V at ' + fmt(v.T) + ' K (0.0592/n log Q at 25 °C)', miss + ' = ' + fmt(r) + (miss[0] === 'E' ? ' V' : ''),
          miss === 'E' ? (r > 0 ? 'E > 0: the cell still works (spontaneous)' : 'E < 0: not spontaneous in this direction') : ''] .filter(Boolean) };
      },
    },
    electrolysis: {
      name: 'Electrolysis (Faraday)', fill: 'custom',
      fields: [['f', 'substance made', 'text', 'Cu'], ['z', 'electrons per ion', ''], ['I', 'current', 'A'], ['t', 'time', 't', 'min'], ['m', 'mass made', 'm', 'g']],
      hint: 'Cu²⁺ + 2e⁻ → Cu: 2 electrons. Fill in the substance and two of current, time and mass (electrons are guessed for common metals).',
      solve(v, u, t) {
        const f = (t.f || '').trim();
        if (!f) throw err('Type what is made, e.g. Cu, Ag, Al, H2');
        const M = molar(f);
        const Z = { Cu: 2, Ag: 1, Al: 3, Zn: 2, Ni: 2, Na: 1, K: 1, Mg: 2, Ca: 2, Pb: 2, Sn: 2, Cr: 3, Au: 3, H2: 2, O2: 4, Cl2: 2, Br2: 2, I2: 2 };
        const z = v.z || Z[f];
        if (!z) throw err('Give the electrons per ion (e.g. 2 for Cu²⁺)');
        const miss = ['I', 't', 'm'].filter(k => v[k] === undefined);
        if (miss.length !== 1) throw err('Fill in two of current, time and mass');
        let r;
        if (miss[0] === 'm') r = v.I * v.t / F / z * M;
        else if (miss[0] === 'I') r = v.m / M * z * F / v.t;
        else r = v.m / M * z * F / v.I;
        const vv = { ...v, [miss[0]]: r };
        const Q = vv.I * vv.t;
        return { res: { [miss[0]]: r }, steps: ['Charge Q = It = ' + fmt(vv.I) + ' A × ' + fmt(vv.t) + ' s = ' + fmt(Q) + ' C', 'Moles of electrons = Q / F = ' + fmt(Q) + ' / 96485 = ' + fmt(Q / F) + ' mol',
          'Moles of ' + f + ' = ' + fmt(Q / F) + ' / ' + z + ' = ' + fmt(Q / F / z) + ' mol', 'Mass = n × M = ' + fmt(Q / F / z) + ' × ' + M.toFixed(2) + ' = ' + fmt(Q / F / z * M) + ' g',
          miss[0] === 't' ? 'Time = ' + show('t', r, u.t) : miss[0] === 'I' ? 'Current = ' + fmt(r) + ' A' : ''].filter(Boolean) };
      },
    },
    gibbsE: {
      name: 'ΔG = −nFE',
      fields: [['G', 'ΔG', 'kJ/mol'], ['n', 'electrons n', ''], ['E', 'E', 'V']],
      solve(v) {
        const { miss } = need(v, ['G', 'n', 'E']);
        const r = { G: -v.n * F * v.E / 1000, E: -v.G * 1000 / (v.n * F), n: -v.G * 1000 / (F * v.E) }[miss];
        return { res: { [miss]: r }, steps: ['F = 96485 C/mol', miss + ' = ' + fmt(r) + ({ G: ' kJ/mol', E: ' V', n: '' }[miss])] };
      },
    },
  }),
};
// helpers that need the field lists
function dimOf(c, id) { const f = c.fields.find(x => x[0] === id); return f && UNITS[f[2]] ? f[2] : null; }
function plainUnit(c, id) { const f = c.fields.find(x => x[0] === id); return f && !UNITS[f[2]] ? f[2] : ''; }
function convSteps(v, u, fields) {   // "P = 2.00 atm = 202.6 kPa" for inputs typed in other units
  const out = [];
  for (const [id, , dim] of fields) {
    if (!UNITS[dim] || v[id] === undefined || !u[id] || u[id] === BASE[dim] || dim === 'n') continue;
    out.push(id + ' = ' + fmt(fromBase(dim, v[id], u[id])) + ' ' + u[id] + ' = ' + fmt(v[id]) + ' ' + BASE[dim]);
  }
  return out;
}
function molar(f) { const info = Mol.speciesInfo(f.trim()); return Mol.molarMass(info.counts); }
function guessGas(M) {
  const list = ['H2', 'He', 'CH4', 'NH3', 'H2O', 'Ne', 'CO', 'N2', 'C2H4', 'NO', 'O2', 'H2S', 'HCl', 'Ar', 'CO2', 'N2O', 'C3H8', 'NO2', 'SO2', 'Cl2', 'C4H10', 'SO3'];
  let best = null, bd = Infinity;
  for (const g of list) { const d = Math.abs(molar(g) - M); if (d < bd) { bd = d; best = g; } }
  return bd < 1.2 ? best + ' (' + molar(best).toFixed(2) + ' g/mol)' : null;
}

/**
 * run one calculator. vals: typed text per field, units: chosen unit per field.
 * returns { big, steps, res (in the chosen units, for display) }
 */
function run(tabId, calcId, vals, units) {
  const c = TABS[tabId] && TABS[tabId].calcs[calcId];
  if (!c) throw err('Unknown calculation');
  const v = {}, u = {}, t = {};
  for (const [id, , dim, def] of c.fields) {
    const raw = vals[id];
    if (dim === 'text' || dim === 'eq' || dim === 'select') { t[id] = raw !== undefined && raw !== '' ? raw : (dim === 'select' ? def : ''); continue; }
    const dd = dim === 'dyn' ? (t.dim || vals.dim || 'P') : dim;
    u[id] = units[id] || (UNITS[dd] ? (dim === 'dyn' ? Object.keys(UNITS[dd])[0] : def) : '');
    const x = Calc.num(raw);
    if (Number.isFinite(x)) v[id] = UNITS[dd] ? toBase(dd, x, u[id]) : x;
  }
  const out = c.solve.call(c, v, u, t);
  const shown = {};
  for (const [id, r] of Object.entries(out.res || {})) {
    const dim = dimOf(c, id);
    shown[id] = dim ? fromBase(dim, r, u[id]) : r;
  }
  if (!out.big) {
    const ids = Object.keys(shown);
    if (ids.length === 1) { const id = ids[0], f = c.fields.find(x => x[0] === id); out.big = f[1] + ' = ' + fmt(shown[id]) + ' ' + (dimOf(c, id) ? u[id] : f[2] || ''); }
  }
  return { big: out.big, steps: out.steps, res: shown };
}

window.BoardChemPlus = { TABS, run, UNITS, DIM_NAMES, toBase, fromBase, THERMO, BOND, VDW, POTENTIALS, cell, thermo, bondEnthalpy, leChatelier, initialRates, species };
})();
