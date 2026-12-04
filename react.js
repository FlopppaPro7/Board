'use strict';
/* Board reactions: what happens when substances are mixed in a beaker / flask / test tube.
   Contents are a list of species { key, label, state } where label is chemistry text ("CH3COO^-")
   and key is the same for any way of writing it (C2H3O2^-). Works qualitatively (no amounts).
   Exposes window.BoardReact = { mix, colorOf, describe, species, ... }. */
(() => {
const M = window.BoardMol;
const keyOf = label => M.speciesInfo(label).key;
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const co = n => (n > 1 ? n : '');

// ------------------------------------------------------------ reaction table (checked in this order)
const TABLE = [
  // acids and bases in water
  ['HCl + H2O -> H3O^+ + Cl^-', 'HCl is a strong acid: every molecule gives its H⁺ to water'],
  ['HBr + H2O -> H3O^+ + Br^-', 'strong acid'],
  ['HI + H2O -> H3O^+ + I^-', 'strong acid'],
  ['HNO3 + H2O -> H3O^+ + NO3^-', 'HNO₃ is a strong acid'],
  ['HClO4 + H2O -> H3O^+ + ClO4^-', 'strong acid'],
  ['H2SO4 + 2H2O -> 2H3O^+ + SO4^2-', 'H₂SO₄ is a strong acid (gives 2 H⁺)'],
  ['CH3COOH + H2O <=> CH3COO^- + H3O^+', 'Weak acid: only a few CH₃COOH molecules give away H⁺, most stay whole'],
  ['HCOOH + H2O <=> HCOO^- + H3O^+', 'weak acid: only partly ionised'],
  ['HF + H2O <=> F^- + H3O^+', 'weak acid: only partly ionised'],
  ['HCN + H2O <=> CN^- + H3O^+', 'weak acid: only partly ionised'],
  ['H3PO4 + H2O <=> H2PO4^- + H3O^+', 'weak acid: only partly ionised'],
  ['H2CO3 + H2O <=> HCO3^- + H3O^+', 'carbonic acid is a weak acid'],
  ['NH3 + H2O <=> NH4^+ + OH^-', 'Weak base: a few NH₃ molecules take H⁺ from water'],
  ['Ca^2+ + 2OH^- + CO2 -> CaCO3(s) + H2O', 'Limewater turns milky: test for CO₂'],
  ['CO2 + H2O <=> H2CO3', 'some CO₂ dissolves and makes carbonic acid'],
  ['Cl2 + H2O <=> HCl + HClO', 'chlorine water'],
  // ions meeting in water
  ['H3O^+ + OH^- -> 2H2O', 'Neutralisation: H⁺ + OH⁻ make water'],
  ['CH3COOH + OH^- -> CH3COO^- + H2O', 'neutralisation of a weak acid'],
  ['H3O^+ + HCO3^- -> CO2(g) + 2H2O', 'Fizz! carbon dioxide gas'],
  ['2H3O^+ + CO3^2- -> CO2(g) + 3H2O', 'Fizz! carbon dioxide gas'],
  ['CH3COOH + HCO3^- -> CH3COO^- + CO2(g) + H2O', 'Vinegar + baking soda: fizz of CO₂'],
  ['2CH3COOH + CO3^2- -> 2CH3COO^- + CO2(g) + H2O', 'Fizz! carbon dioxide gas'],
  ['NH4^+ + OH^- -> NH3(g) + H2O', 'ammonia gas is given off (smells!)'],
  // without water (or as whole compounds)
  ['HCl + NaOH -> NaCl + H2O', 'acid + base → salt + water', 'dry'],
  ['HCl + KOH -> KCl + H2O', 'acid + base → salt + water', 'dry'],
  ['HNO3 + NaOH -> NaNO3 + H2O', 'acid + base → salt + water', 'dry'],
  ['HNO3 + KOH -> KNO3 + H2O', 'acid + base → salt + water', 'dry'],
  ['H2SO4 + 2NaOH -> Na2SO4 + 2H2O', 'acid + base → salt + water', 'dry'],
  ['CH3COOH + NaOH -> CH3COONa + H2O', 'acid + base → salt + water', 'dry'],
  ['CH3COOH + NaHCO3 -> CH3COONa + H2O + CO2(g)', 'Vinegar + baking soda: fizz of CO₂', 'dry'],
  ['HCl + NaHCO3 -> NaCl + H2O + CO2(g)', 'acid + carbonate → salt + water + CO₂', 'dry'],
  ['2HCl + CaCO3 -> CaCl2 + H2O + CO2(g)', 'acid + carbonate → salt + water + CO₂', 'dry'],
  ['2HCl + Na2CO3 -> 2NaCl + H2O + CO2(g)', 'acid + carbonate → salt + water + CO₂', 'dry'],
  ['H2SO4 + CaCO3 -> CaSO4(s) + H2O + CO2(g)', 'acid + carbonate → salt + water + CO₂', 'dry'],
  ['NH3 + HCl -> NH4Cl(s)', 'white smoke of ammonium chloride', 'dry'],
  ['2H2 + O2 -> 2H2O', 'hydrogen burns: squeaky pop'],
  ['N2 + 3H2 <=> 2NH3', 'Haber process (needs heat, pressure, iron catalyst)'],
  ['H2 + Cl2 -> 2HCl', ''],
  ['C + O2 -> CO2', 'carbon burns'],
  ['S + O2 -> SO2', 'sulfur burns with a blue flame'],
  ['2Mg + O2 -> 2MgO(s)', 'bright white flame'],
  ['4Fe + 3O2 -> 2Fe2O3(s)', 'iron oxide (rust)'],
  ['2Cu + O2 -> 2CuO(s)', 'black copper oxide'],
  ['4Na + O2 -> 2Na2O(s)', ''],
  ['2Na + Cl2 -> 2NaCl(s)', ''],
  ['Fe + S -> FeS(s)', ''],
  ['2H2O2 + MnO2 -> 2H2O + O2(g) + MnO2', 'MnO₂ is a catalyst: oxygen gas relights a glowing splint'],
];
const ACTIVITY = ['K', 'Na', 'Li', 'Ba', 'Sr', 'Ca', 'Mg', 'Al', 'Zn', 'Cr', 'Fe', 'Ni', 'Sn', 'Pb', 'H', 'Cu', 'Hg', 'Ag', 'Pt', 'Au'];
const ION_CHARGE = { K: 1, Na: 1, Li: 1, Ba: 2, Sr: 2, Ca: 2, Mg: 2, Al: 3, Zn: 2, Cr: 3, Fe: 2, Ni: 2, Sn: 2, Pb: 2, Cu: 2, Hg: 2, Ag: 1, Pt: 2, Au: 3 };
const WATER_METALS = new Set(['K', 'Na', 'Li', 'Ba', 'Sr', 'Ca']);
const GROUP1 = new Set(['Li', 'Na', 'K', 'Rb', 'Cs']);
const ACIDS = { HCl: 'Cl', HBr: 'Br', HI: 'I', H2SO4: 'SO4', CH3COOH: 'CH3COO' };   // for metal + acid without water
const SOLID_COLOR = {
  AgCl: '#f8f9fa', AgBr: '#f3e9c6', AgI: '#f5e17a', PbI2: '#fcc419', PbCl2: '#f8f9fa', PbSO4: '#f8f9fa', BaSO4: '#f8f9fa', CaSO4: '#f8f9fa',
  CaCO3: '#f8f9fa', BaCO3: '#f8f9fa', 'Cu(OH)2': '#4dabf7', 'Fe(OH)2': '#8ce99a', 'Fe(OH)3': '#b5651d', 'Mg(OH)2': '#f8f9fa',
  'Al(OH)3': '#f8f9fa', 'Zn(OH)2': '#f8f9fa', 'Ni(OH)2': '#69db7c', CuCO3: '#38d9a9', Cu: '#c26b2e', Ag: '#adb5bd', Fe: '#5c5f66',
  Zn: '#adb5bd', Mg: '#ced4da', Pb: '#5c5f66', MgO: '#f8f9fa', CuO: '#212529', Fe2O3: '#a0522d', FeS: '#343a40', S: '#ffe066',
  C: '#212529', NH4Cl: '#f8f9fa', MnO2: '#343a40', CaO: '#f8f9fa', Na2O: '#f8f9fa', NaCl: '#f8f9fa',
  // dry crystals and what heating leaves behind
  'CuSO4.5H2O': '#4dabf7', CuSO4: '#f1f3f5', KMnO4: '#862e9c', K2MnO4: '#2b8a3e', I2: '#495057', PbO: '#f59f00', ZnO: '#f8f9fa',
  C12H22O11: '#f8f9fa', 'Cu(NO3)2': '#339af0', 'Pb(NO3)2': '#f8f9fa', FeSO4: '#c0eb75', 'Fe(NO3)3': '#e8a33d', NiSO4: '#69db7c',
  CoCl2: '#4dabf7', 'CoCl2.6H2O': '#e64980', K2Cr2O7: '#fd7e14', K2CrO4: '#fcc419', PbCO3: '#f8f9fa', ZnCO3: '#f8f9fa', MgCO3: '#f8f9fa',
};
const TINT = { 'Cu^2+': '#4dabf7', 'Fe^2+': '#a9e34b', 'Fe^3+': '#e8a33d', 'Ni^2+': '#69db7c', 'Co^2+': '#f783ac', 'Cr^3+': '#5c940d',
  'MnO4^-': '#9c36b5', 'Cr2O7^2-': '#fd7e14', 'CrO4^2-': '#fcc419', I2: '#a0522d', Br2: '#e8590c' };
const STRONG_CB = new Set(['Cl^-', 'Br^-', 'I^-', 'NO3^-', 'SO4^2-', 'ClO4^-'].map(keyOf));
const K = { H2O: keyOf('H2O'), H3O: keyOf('H3O^+'), OH: keyOf('OH^-'), O2: keyOf('O2'), NH4: keyOf('NH4^+'), NH3: keyOf('NH3') };
const TINT_KEYS = Object.fromEntries(Object.entries(TINT).map(([l, c]) => [keyOf(l), c]));
const SOLID_KEYS = Object.fromEntries(Object.entries(SOLID_COLOR).map(([l, c]) => [keyOf(l), c]));

function parseSide(side) {
  return side.split(/\s+\+\s+/).map(t => {
    const m = t.trim().match(/^(\d*)\s*(.+?)(?:\((s|l|g|aq)\))?$/);
    return { n: +m[1] || 1, label: m[2], state: m[3] || '', key: keyOf(m[2]) };
  });
}
const RX = TABLE.map(([eq, note, flag], id) => {
  const [l, r] = eq.split(/\s*(?:<=>|->)\s*/), eqm = eq.includes('<=>');
  return { id: 't' + id, text: eq, note, eq: eqm, dry: flag === 'dry', r: parseSide(l), p: parseSide(r) };
});

// ------------------------------------------------------------ heating (a Bunsen burner under the glass)
// [equation, note, lowest temperature °C, 'any' = also happens in water (otherwise only dry / solid)]
const HEAT = [
  ['2H2O2 -> 2H2O + O2(g)', 'Heat speeds up hydrogen peroxide breaking down into water + oxygen', 60, 'any'],
  ['Cu(OH)2 -> CuO + H2O', 'Blue copper hydroxide turns into black copper oxide', 90, 'any'],
  ['2NaHCO3 -> Na2CO3 + H2O + CO2(g)', 'Baking soda breaks down when heated: the CO₂ is what makes cakes rise', 110],
  ['CuSO4.5H2O -> CuSO4 + 5H2O', 'Blue hydrated copper sulfate turns white as its water is driven off', 110],
  ['I2 -> I2(g)', 'Iodine sublimes: the solid turns straight into purple vapour', 110],
  ['2Fe(OH)3 -> Fe2O3 + 3H2O', 'Iron(III) hydroxide turns into red-brown iron oxide', 150],
  ['2Cu(NO3)2 -> 2CuO + 4NO2(g) + O2(g)', 'Blue crystals turn black (CuO) and brown NO₂ gas comes off', 170],
  ['C12H22O11 -> 12C + 11H2O', 'Sugar chars: water is driven off and black carbon is left', 190],
  ['CuCO3 -> CuO + CO2(g)', 'Green copper carbonate turns black (CuO) and gives off CO₂', 200],
  ['2KMnO4 -> K2MnO4 + MnO2 + O2(g)', 'Purple crystals crackle and give off oxygen (relights a glowing splint)', 220],
  ['ZnCO3 -> ZnO + CO2(g)', 'Zinc carbonate breaks down into zinc oxide + CO₂', 250],
  ['PbCO3 -> PbO + CO2(g)', 'Lead carbonate breaks down into yellow lead oxide + CO₂', 250],
  ['2KClO3 -> 2KCl + 3O2(g)', 'Potassium chlorate melts and gives off oxygen', 300],
  ['2Pb(NO3)2 -> 2PbO + 4NO2(g) + O2(g)', 'Lead nitrate crackles: brown NO₂ gas, yellow PbO left', 300],
  ['NH4Cl -> NH3(g) + HCl(g)', 'Ammonium chloride splits into NH₃ + HCl gases (they turn back into white smoke where it is cooler)', 300],
  ['Mg(OH)2 -> MgO + H2O', 'Magnesium hydroxide breaks down into magnesium oxide + water', 300],
  ['2KNO3 -> 2KNO2 + O2(g)', 'Potassium nitrate melts and gives off oxygen', 350],
  ['2NaNO3 -> 2NaNO2 + O2(g)', 'Sodium nitrate melts and gives off oxygen', 350],
  ['MgCO3 -> MgO + CO2(g)', 'Magnesium carbonate breaks down into magnesium oxide + CO₂', 350],
  ['CaCO3 -> CaO + CO2(g)', 'Limestone needs strong heat: it breaks down into quicklime + CO₂', 400],
];
const HX = HEAT.map(([eq, note, min, where], i) => {
  const [l, r] = eq.split(/\s*->\s*/);
  return { id: 'h' + i, text: l + ' —Δ→ ' + r, note, min, any: where === 'any', r: parseSide(l), p: parseSide(r) };
});
const p2 = (t, wet) => (t.key === K.H2O && !wet ? 'g' : t.state);
/** what heating does: the first reaction that this temperature reaches, or null */
function heat(contents, T, wet) {
  const cur = contents.map(s => ({ ...s }));
  const has = k => cur.some(s => s.key === k);
  const r = HX.find(x => T >= x.min && (x.any || !wet) && x.r.every(t => has(t.key)));
  if (!r) return null;
  for (const t of r.r) { const i = cur.findIndex(s => s.key === t.key); if (i >= 0 && t.key !== K.H2O) cur.splice(i, 1); }
  let gas = false;
  for (const p of r.p) {
    if (p.state === 'g' || (p.key === K.H2O && !wet)) { gas = true; continue; }   // gases and steam leave the tube
    if (has(p.key)) continue;
    let st = 's';
    if (wet) { try { st = species(p.label).state; } catch { st = ''; } }
    cur.push({ key: p.key, label: p.label, state: st });
  }
  const ev = { id: r.id, text: r.text, note: r.note, r: r.r.map(t => ({ label: t.label, state: t.state })), p: r.p.map(t => ({ label: t.label, state: p2(t, wet) })) };
  return { contents: cur, steps: [r.text], notes: [r.note], events: [ev], gas, ...look(cur) };
}
const VOLATILE = new Set(['HCl', 'HBr', 'HI', 'HNO3', 'HF', 'HCN', 'CH3COOH', 'HCOOH', 'NH3', 'CO2', 'Cl2', 'Br2', 'SO2', 'H2S', 'H2CO3', 'HClO',
  'C2H5OH', 'CH3OH', 'H2O2', 'O2', 'H2', 'N2'].map(l => M.speciesInfo(l).key));
const HYDRATE = { CuSO4: 'CuSO4.5H2O', CoCl2: 'CoCl2.6H2O' };
/** boiled dry: water and anything volatile goes, ions left behind pair up into salt crystals */
function dryUp(contents) {
  const left = [], gone = [], made = [], ionsHere = [];
  for (const s of contents) {
    if (s.key === K.H2O) continue;
    if (VOLATILE.has(s.key)) { gone.push(s.label); continue; }
    const io = ionOf(s);
    if (io) { ionsHere.push(io); continue; }
    if (!left.some(x => x.key === s.key)) left.push({ ...s, state: 's' });
  }
  const cats = ionsHere.filter(x => x.charge > 0 && x.key !== K.H3O);
  const ans = ionsHere.filter(x => x.charge < 0).sort((a, b) => (a.key === K.OH) - (b.key === K.OH));   // OH⁻ last
  cats.forEach((c, i) => {
    if (!ans.length) return;
    const f0 = saltOf(c, ans[i % ans.length]).formula, f = HYDRATE[f0] || f0;   // copper sulfate crystallises blue, with its water
    if (made.includes(f)) return;
    made.push(f);
    let sp; try { sp = species(f); } catch { sp = { key: keyOf(f), label: f }; }
    if (!left.some(x => x.key === sp.key)) left.push({ key: sp.key, label: sp.label, state: 's' });
  });
  if (ionsHere.some(x => x.key === K.H3O) && !cats.length) gone.push('the acid');
  return { contents: left, made, gone };
}

// ------------------------------------------------------------ helpers
/** what kind of thing is this label: its key, ions if ionic, metal atom etc. */
function species(label, state) {
  const info = M.speciesInfo(label);   // "baking soda" -> NaHCO3, "2H2O" -> H2O
  const sp = { key: info.key, label: String(info.src || label).replace(/^\s*\d+\s*/, '').trim(), state: state || '' };
  const els = Object.keys(info.counts);
  if (!sp.state && els.length === 1 && M.isMetal(els[0]) && !info.charge) sp.state = 's';
  if (!sp.state && !info.charge) { const io = safeIons(sp.label); if (io && !soluble(io)) sp.state = 's'; }
  return sp;
}
function safeIons(label) { try { return M.ions(label); } catch { return null; } }
const bodyOf = label => label.replace(/\^.*$/, '');
function solublePair(cat, an) {
  const c = cat.metal || 'NH4', a = an.body;
  if (GROUP1.has(c) || c === 'NH4') return true;
  if (['NO3', 'CH3COO', 'ClO4', 'ClO3', 'HCO3'].includes(a)) return true;
  if (['Cl', 'Br', 'I'].includes(a)) return !['Ag', 'Pb', 'Hg'].includes(c);
  if (a === 'SO4') return !['Ba', 'Pb', 'Sr', 'Ca'].includes(c);
  if (a === 'OH') return ['Ba', 'Sr', 'Ca'].includes(c);
  if (['CO3', 'PO4', 'S', 'SO3', 'O', 'SiO3'].includes(a)) return false;
  if (a === 'F') return !['Ca', 'Mg', 'Ba', 'Pb'].includes(c);
  return true;
}
function soluble(ions) {
  const cats = ions.filter(x => x.charge > 0), ans = ions.filter(x => x.charge < 0);
  return cats.every(c => ans.every(a => solublePair(c, a)));
}
/** formula of a solid from a cation and an anion: Cu^2+ + OH^- -> Cu(OH)2 */
function saltOf(cat, an) {
  const qc = cat.charge, qa = -an.charge, g = gcd(qc, qa), nc = qa / g, na = qc / g;
  const cb = cat.body, ab = an.body;
  const poly = s => /[A-Z].*[A-Z]|\d/.test(s);
  const part = (b, n) => (n > 1 ? (poly(b) ? '(' + b + ')' + n : b + n) : b);
  return { formula: part(cb, nc) + part(ab, na), nc, na };
}
function ionOf(sp) {   // a species that is a single ion -> {body, charge, metal}
  const info = M.speciesInfo(sp.label);
  if (!info.charge) return null;
  const els = Object.keys(info.counts);
  return { body: bodyOf(sp.label), charge: info.charge, metal: els.length === 1 && M.isMetal(els[0]) ? els[0] : null, label: sp.label, key: sp.key };
}
const metalAtom = sp => { const info = M.speciesInfo(sp.label), els = Object.keys(info.counts); return !info.charge && els.length === 1 && M.isMetal(els[0]) && info.counts[els[0]] === 1 ? els[0] : null; };
const ionLabel = (body, q) => body + M.chargeText(q);
const rxn = (id, r, p, note, eq) => ({ id, r, p, note: note || '', eq: !!eq,
  text: r.map(x => co(x.n) + x.label + (x.state === 's' ? '(s)' : '')).join(' + ') + (eq ? ' <=> ' : ' -> ') + p.map(x => co(x.n) + x.label + (x.state ? '(' + x.state + ')' : '')).join(' + ') });
const term = (n, label, state) => ({ n, label, state: state || '', key: keyOf(label) });

// ------------------------------------------------------------ generic reactions
function genericReactions(cur, fresh, has) {
  const out = [];
  const water = has(K.H2O);
  for (const sp of cur) {
    const isFresh = fresh.has(sp.key);
    // 1. an ionic compound in water: dissolves into ions, or stays as a solid
    if (water && !M.speciesInfo(sp.label).charge && (isFresh || fresh.has(K.H2O))) {
      const io = safeIons(sp.label);
      if (io && io.length >= 2) {
        const oxide = io.find(x => x.body === 'O' && x.charge === -2), cat = io.find(x => x.charge > 0);
        if (oxide && cat && cat.metal && (WATER_METALS.has(cat.metal))) {   // CaO + H2O -> Ca(OH)2
          const nc = io.filter(x => x.charge > 0).reduce((s, x) => s + x.n, 0), no = oxide.n;
          const hyd = saltOf({ body: cat.body, charge: cat.charge }, { body: 'OH', charge: -1 }).formula;
          out.push(rxn('ox:' + sp.key, [term(1, sp.label), term(no, 'H2O')], [term(nc, hyd)], 'metal oxide + water → hydroxide (an alkali)'));
        } else if (soluble(io)) {
          out.push(rxn('dis:' + sp.key, [term(1, sp.label)], io.map(x => term(x.n, x.label, 'aq')), sp.label + ' dissolves and splits into ions'));
        }
      }
    }
    // 2. metals: with acid, with water, or pushing a less reactive metal out of its salt
    const m = metalAtom(sp);
    if (m && ACTIVITY.includes(m)) {
      const n = ION_CHARGE[m], rank = ACTIVITY.indexOf(m);
      if (water && has(K.H3O) && rank < ACTIVITY.indexOf('H') && (isFresh || fresh.has(K.H3O))) {
        const a = n % 2 ? 2 : 1;
        out.push(rxn('acid:' + m, [term(a, m), term(a * n, 'H3O^+')], [term(a, ionLabel(m, n), 'aq'), term(a * n / 2, 'H2', 'g'), term(a * n, 'H2O')], 'metal + acid → salt + hydrogen (squeaky pop)'));
      }
      if (water && WATER_METALS.has(m) && isFresh) {
        const a = n % 2 ? 2 : 1;
        out.push(rxn('water:' + m, [term(a, m), term(a * n, 'H2O')], [term(a, ionLabel(m, n), 'aq'), term(a * n, 'OH^-', 'aq'), term(a * n / 2, 'H2', 'g')], 'reactive metal + water → alkali + hydrogen'));
      }
      if (!water && rank < ACTIVITY.indexOf('H')) {
        for (const ac of cur) {
          const anion = ACIDS[Object.keys(ACIDS).find(k => keyOf(k) === ac.key)];
          if (!anion || !(isFresh || fresh.has(ac.key))) continue;
          const h = M.speciesInfo(ac.label).counts.H - (anion === 'CH3COO' ? 3 : 0);
          const salt = saltOf({ body: m, charge: n }, { body: anion, charge: -h });
          let a = salt.nc, b = salt.na, d = salt.na * h / 2, c = 1;
          if (!Number.isInteger(d)) { a *= 2; b *= 2; d *= 2; c = 2; }
          out.push(rxn('dacid:' + m + ac.key, [term(a, m), term(b, ac.label)], [term(c, salt.formula), term(d, 'H2', 'g')], 'metal + acid → salt + hydrogen'));
        }
      }
      if (water) for (const other of cur) {
        const ion = ionOf(other);
        if (!ion || !ion.metal || !ACTIVITY.includes(ion.metal) || ACTIVITY.indexOf(ion.metal) <= rank) continue;
        if (!(isFresh || fresh.has(other.key))) continue;
        const k = ion.charge, g = gcd(n, k), a = k / g, b = n / g;
        out.push(rxn('disp:' + m + other.key, [term(a, m), term(b, other.label)], [term(a, ionLabel(m, n), 'aq'), term(b, ion.metal, 's')],
          m + ' is more reactive than ' + ion.metal + ', so it pushes it out (displacement)'));
      }
    }
    // 3. burning: CxHyOz + O2 -> CO2 + H2O
    if (has(K.O2) && (isFresh || fresh.has(K.O2))) {
      const { counts: c, charge } = M.speciesInfo(sp.label);
      const els = Object.keys(c);
      if (!charge && c.C && c.H && els.every(e => 'CHO'.includes(e)) && sp.key !== K.O2) {
        const x = c.C, y = c.H, z = c.O || 0;
        const a = 4, b = 4 * x + y - 2 * z, cc = 4 * x, d = 2 * y;   // 4 fuel molecules keeps every number whole
        const g = [a, b, cc, d].reduce(gcd);
        out.push(rxn('burn:' + sp.key, [term(a / g, sp.label), term(b / g, 'O2')], [term(cc / g, 'CO2', 'g'), term(d / g, 'H2O')], 'Combustion: fuel + oxygen → carbon dioxide + water'));
      }
    }
  }
  // 4. acid eats a solid carbonate / oxide / hydroxide: CaCO3 + 2H3O+ -> Ca2+ + CO2 + 3H2O
  if (water && has(K.H3O)) for (const sp of cur) {
    if (sp.state !== 's' || !(fresh.has(sp.key) || fresh.has(K.H3O))) continue;
    const io = safeIons(sp.label);
    if (!io) continue;
    const an = io.find(x => x.charge < 0), cats = io.filter(x => x.charge > 0);
    if (!an || io.filter(x => x.charge < 0).length !== 1) continue;
    const b = an.n, per = { CO3: [2, 3, true], HCO3: [1, 2, true], O: [2, 3, false], OH: [1, 2, false] }[an.body];
    if (!per) continue;
    const [hNeed, wOut, co2] = per;
    const p = cats.map(c => term(c.n, c.label, 'aq'));
    if (co2) p.push(term(b, 'CO2', 'g'));
    p.push(term(b * wOut, 'H2O'));
    out.push(rxn('eat:' + sp.key, [term(1, sp.label, 's'), term(b * hNeed, 'H3O^+')], p, 'The acid dissolves the solid' + (co2 ? ' and it fizzes (CO₂)' : '')));
  }
  // 5. two ions that make something that won't dissolve: a precipitate
  if (water) {
    const ionsHere = cur.map(ionOf).filter(Boolean);
    for (const c of ionsHere.filter(x => x.charge > 0 && x.metal)) for (const a of ionsHere.filter(x => x.charge < 0)) {
      if (!(fresh.has(c.key) || fresh.has(a.key))) continue;
      if (solublePair(c, a)) continue;
      const s = saltOf(c, a);
      out.push(rxn('ppt:' + c.key + a.key, [term(s.nc, c.label), term(s.na, a.label)], [term(1, s.formula, 's')], 'A precipitate forms: ' + s.formula + ' does not dissolve'));
    }
  }
  return out;
}

// ------------------------------------------------------------ mixing
/** contents: [{key,label,state}], added: same. Returns { contents, steps:[text], notes:[text], gas, solid, tint } */
function mix(contents, added) {
  const cur = contents.map(s => ({ ...s }));
  const fresh = new Set(), producedBy = new Map(), used = new Set(), steps = [], notes = [], events = [];
  let gas = false;
  const has = k => cur.some(s => s.key === k);
  const wasWet = has(K.H2O);
  for (const sp of added) {
    if (sp.key === K.H2O && wasWet) continue;   // more water in water changes nothing
    if (!has(sp.key)) cur.push({ ...sp });
    fresh.add(sp.key); producedBy.delete(sp.key);
  }
  const ok = r => {
    if (used.has(r.id)) return false;
    if (!r.r.every(t => has(t.key))) return false;
    if (!r.r.some(t => fresh.has(t.key))) return false;
    const src = r.r.filter(t => t.key !== K.H2O).map(t => producedBy.get(t.key));
    if (src.length > 1 && src[0] && src.every(x => x === src[0])) return false;   // would just undo the last step
    return true;
  };
  for (let guard = 0; guard < 12; guard++) {
    const wet = has(K.H2O);
    let r = RX.find(x => !(x.dry && wet) && ok(x));
    if (!r) r = genericReactions(cur, fresh, has).find(ok);
    if (!r) break;
    used.add(r.id);
    if (!r.eq) for (const t of r.r) {
      if (t.key === K.H2O) continue;   // water is the solvent: there is always more
      const i = cur.findIndex(s => s.key === t.key);
      if (i >= 0 && !r.p.some(p => p.key === t.key)) { cur.splice(i, 1); fresh.delete(t.key); }
    }
    for (const p of r.p) {
      if (p.state === 'g') { gas = true; continue; }   // bubbles away
      const wet = has(K.H2O);
      if (!has(p.key)) cur.push({ key: p.key, label: p.label, state: p.state === 'aq' ? '' : p.state });
      if (p.key === K.H2O && wet) continue;   // water made in water is nothing new
      fresh.add(p.key); producedBy.set(p.key, r.id);
    }
    steps.push(r.text);
    events.push({ id: r.id, text: r.text, note: r.note, r: r.r.map(t => ({ label: t.label, state: t.state })), p: r.p.map(t => ({ label: t.label, state: t.state })) });
    if (r.note && !notes.includes(r.note)) notes.push(r.note);
  }
  return { contents: cur, steps, notes, events, gas, ...look(cur) };
}
/** colour of the liquid and of anything solid at the bottom */
function look(cur) {
  const water = cur.some(s => s.key === K.H2O);
  let tint = null, solid = null;
  for (const s of cur) {
    if (TINT_KEYS[s.key] && !tint) tint = TINT_KEYS[s.key];
    if (solid) continue;
    if (water ? s.state === 's' : dryish(s)) solid = solidColor(s);
  }
  return { tint, solid, water };
}
/** without water: is it a solid lying in the glass (crystals, metal, powder)? */
function dryish(s) {
  if (s.state === 's' || SOLID_KEYS[s.key]) return true;
  return !M.speciesInfo(s.label).charge && !!safeIons(s.label);
}
function solidColor(s) {
  if (SOLID_KEYS[s.key]) return SOLID_KEYS[s.key];
  const io = safeIons(s.label);
  return (io && io.map(x => TINT_KEYS[keyOf(x.label)]).find(Boolean)) || '#e9ecef';
}
/** colours we know for a substance: as a solid, and the colour it gives water */
function colorOf(label) { let k; try { k = keyOf(label); } catch { return {}; } return { solid: SOLID_KEYS[k] || null, tint: TINT_KEYS[k] || null }; }
/** universal indicator colour for these contents */
function indicator(cur) {
  const k = new Set(cur.map(s => s.key));
  const acid = k.has(K.H3O), base = k.has(K.OH);
  if (acid && !base) return [...k].some(x => STRONG_CB.has(x)) ? ['#e03131', 'pH ≈ 1–2: strong acid'] : ['#fd7e14', 'pH ≈ 3–5: weak acid'];
  if (base && !acid) return k.has(K.NH4) || k.has(K.NH3) ? ['#1c7ed6', 'pH ≈ 9–11: weak alkali'] : ['#7048e8', 'pH ≈ 13–14: strong alkali'];
  return ['#40c057', 'pH 7: neutral'];
}
const describe = cur => cur.map(s => s.label + (s.state === 's' ? '(s)' : '')).join(', ');

// ------------------------------------------------------------ balancing
const igcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
// exact fractions [num, den] for the elimination
const fr = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = igcd(n, d); return [n / g, d / g]; };
const fsub = (a, b) => fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const fmul = (a, b) => fr(a[0] * b[0], a[1] * b[1]);
const fdiv = (a, b) => fr(a[0] * b[1], a[1] * b[0]);
/**
 * "C3H8 + O2 -> CO2 + H2O" -> { text: "C3H8 + 5O2 -> 3CO2 + 4H2O", changed: true, coefs }.
 * Keeps states, charges and the arrow as written; electrons "e^-" count as charge only.
 * Returns null when it cannot be balanced in exactly one way.
 */
function balance(text) {
  const parts = M.splitEquation(text);
  const ai = parts.findIndex(p => p.op && p.op !== '+');
  if (ai < 0 || parts.filter(p => p.op && p.op !== '+').length !== 1) return null;
  const sp = [];
  parts.forEach((p, i) => {
    if (!p.s) return;
    const body = p.s.replace(/^\d+\s*/, '');
    const bare = body.replace(/\((s|l|g|aq)\)\s*$/, '').replace(/[↑↓]$/, '');
    let counts, charge;
    if (/^e\^?[-−]?$/.test(bare)) { counts = {}; charge = -1; }
    else { const info = M.speciesInfo(bare); counts = info.counts; charge = info.charge; }
    sp.push({ body, counts, charge, side: i < ai ? 1 : -1, old: +(p.s.match(/^\d+/) || [1])[0] });
  });
  if (sp.length < 2 || !sp.some(x => x.side > 0) || !sp.some(x => x.side < 0)) return null;
  const els = [...new Set(sp.flatMap(x => Object.keys(x.counts)))];
  const rows = els.map(e => sp.map(x => fr((x.counts[e] || 0) * x.side)));
  if (sp.some(x => x.charge)) rows.push(sp.map(x => fr(x.charge * x.side)));
  // reduced row echelon form
  const n = sp.length, R = rows.map(r => r.slice()), piv = [];
  let r = 0;
  for (let c = 0; c < n && r < R.length; c++) {
    const k = R.findIndex((row, i) => i >= r && row[c][0] !== 0);
    if (k < 0) continue;
    [R[r], R[k]] = [R[k], R[r]];
    const p = R[r][c];
    R[r] = R[r].map(v => fdiv(v, p));
    for (let i = 0; i < R.length; i++) if (i !== r && R[i][c][0] !== 0) { const f = R[i][c]; R[i] = R[i].map((v, j) => fsub(v, fmul(f, R[r][j]))); }
    piv.push(c); r++;
  }
  const free = [...Array(n).keys()].filter(c => !piv.includes(c));
  if (free.length !== 1) return null;   // no answer, or more than one
  const x = Array(n).fill(null);
  x[free[0]] = fr(1);
  piv.forEach((c, i) => { x[c] = fr(-R[i][free[0]][0], R[i][free[0]][1]); });
  const den = x.reduce((l, v) => l * v[1] / igcd(l, v[1]), 1);
  let ints = x.map(v => v[0] * den / v[1]);
  if (ints.every(v => v <= 0)) ints = ints.map(v => -v);
  if (ints.some(v => v <= 0)) return null;
  const g = ints.reduce(igcd);
  ints = ints.map(v => v / g);
  const side = s => sp.map((q, i) => [q, ints[i]]).filter(([q]) => q.side === s).map(([q, k]) => (k > 1 ? k : '') + q.body).join(' + ');
  const arrow = { '→': '->', '⇌': '<=>', '↔': '<->' }[parts[ai].op] || '->';
  return { text: side(1) + ' ' + arrow + ' ' + side(-1), changed: sp.some((q, i) => q.old !== ints[i]), coefs: ints };
}

// ------------------------------------------------------------ state symbols
const GAS_SP = new Set('H2 O2 O3 N2 Cl2 F2 CO2 CO CH4 C2H6 C3H8 C4H10 C2H4 C2H2 SO2 NO NO2 N2O H2S He Ne Ar'.split(' '));
const LIQ_SP = new Set('H2O Br2 Hg C2H5OH CH3OH C6H6 C8H18 C6H14 C7H16'.split(' '));
const AQ_SP = new Set('HCl HBr HI HF HNO3 H2SO4 H3PO4 H2CO3 CH3COOH HCOOH H2O2 H2SO3 HClO'.split(' '));
/** (s) (l) (g) (aq) for one species, or '' when unsure. water: the equation happens in water */
function stateOf(label, water) {
  const body = label.replace(/^\d+\s*/, '').replace(/[↑↓]$/, '');
  if (/^e\^?[-−]$/.test(body)) return '';
  let info;
  try { info = M.speciesInfo(body); } catch { return ''; }
  const f = bodyOf(body), els = Object.keys(info.counts);
  if (info.charge) return 'aq';
  if (LIQ_SP.has(f)) return 'l';
  if (GAS_SP.has(f)) return 'g';
  if (AQ_SP.has(f)) return 'aq';
  if (f === 'NH3') return water ? 'aq' : 'g';
  if (els.length === 1) return ['C', 'S', 'P', 'Si', 'I'].includes(els[0]) || M.isMetal(els[0]) ? 's' : '';
  if (f === 'C6H12O6' || f === 'C12H22O11') return water ? 'aq' : 's';
  const io = safeIons(body);
  if (io) return soluble(io) ? (water ? 'aq' : 's') : 's';
  return '';
}
/** "Zn + HCl -> ZnCl2 + H2" -> "Zn(s) + HCl(aq) -> ZnCl2(aq) + H2(g)"; keeps states already written */
function addStates(text) {
  const parts = M.splitEquation(text);
  const sp = parts.filter(p => p.s).map(p => p.s);
  const has = s => /\((s|l|g|aq)\)\s*[↑↓]?$/.test(s);
  const arrow = parts.findIndex(p => p.op && p.op !== '+');
  const lhs = parts.slice(0, arrow < 0 ? parts.length : arrow).filter(p => p.s).map(p => p.s.replace(/^\d+\s*/, ''));
  const dissolves = b => { if (AQ_SP.has(bodyOf(b))) return true; const io = safeIons(b); return !!(io && soluble(io)); };
  // in water: a state already says so, water or an ion is in it, or two things react and one of them dissolves
  const water = sp.some(s => /\(aq\)/.test(s) || /\^/.test(s)) || lhs.some(b => /^H2O\b/.test(b)) || (lhs.length > 1 && lhs.some(dissolves));
  let added = 0;
  const out = parts.map(p => {
    if (p.op) return p.op === '+' ? ' + ' : ' ' + ({ '→': '->', '⇌': '<=>', '↔': '<->' }[p.op] || '->') + ' ';
    if (has(p.s)) return p.s;
    const st = stateOf(p.s, water);
    if (!st) return p.s;
    added++;
    const m = p.s.match(/^(.*?)([↑↓]?)$/);
    return m[1] + '(' + st + ')' + m[2];
  }).join('');
  return { text: out, added };
}

// ------------------------------------------------------------ net ionic equation
const STRONG_ACID_IONS = { HCl: [['H^+', 1], ['Cl^-', 1]], HBr: [['H^+', 1], ['Br^-', 1]], HI: [['H^+', 1], ['I^-', 1]],
  HNO3: [['H^+', 1], ['NO3^-', 1]], HClO4: [['H^+', 1], ['ClO4^-', 1]], H2SO4: [['H^+', 2], ['SO4^2-', 1]] };
/** "AgNO3 + NaCl -> AgCl + NaNO3" -> { full, net, spectators } (balances and adds states first if needed) */
function netIonic(text) {
  let t = text;
  try { const b = balance(t); if (b && b.changed) t = b.text; } catch { /* as written */ }
  t = addStates(t).text;
  const parts = M.splitEquation(t);
  const arrow = parts.find(p => p.op && p.op !== '+');
  if (!arrow) throw new Error('Write a whole equation with an arrow');
  const sides = [[], []];
  let side = 0;
  for (const p of parts) {
    if (p.op) { if (p.op !== '+') side = 1; continue; }
    const m = p.s.match(/^(\d*)\s*(.+?)(?:\((s|l|g|aq)\))?\s*$/);
    const n = +m[1] || 1, label = m[2].trim(), state = m[3] || '';
    const info = M.speciesInfo(label);
    let split = null;
    if (state === 'aq' && !info.charge) {
      const strong = Object.keys(STRONG_ACID_IONS).find(k => keyOf(k) === info.key);
      if (strong) split = STRONG_ACID_IONS[strong];
      else { const io = safeIons(label); if (io && io.length >= 2 && soluble(io)) split = io.map(x => [x.label, x.n]); }
    }
    if (split) for (const [l, k] of split) sides[side].push({ n: n * k, label: l, state: 'aq' });
    else sides[side].push({ n, label, state });
  }
  // merge the same ion on one side, then cancel what is on both sides
  const merge = list => { const out = []; for (const x of list) { const y = out.find(z => keyOf(z.label) === keyOf(x.label) && z.state === x.state); if (y) y.n += x.n; else out.push({ ...x }); } return out; };
  const L = merge(sides[0]), Rr = merge(sides[1]);
  const show = (a, b) => a.map(x => co(x.n) + x.label + (x.state ? '(' + x.state + ')' : '')).join(' + ') + ' ' + ({ '⇌': '<=>', '↔': '<->' }[arrow.op] || '->') + ' ' + b.map(x => co(x.n) + x.label + (x.state ? '(' + x.state + ')' : '')).join(' + ');
  const full = show(L, Rr);
  const spect = [];
  for (const x of L) {
    const y = Rr.find(z => keyOf(z.label) === keyOf(x.label) && z.state === x.state);
    if (!y) continue;
    const k = Math.min(x.n, y.n);
    x.n -= k; y.n -= k;
    if (!spect.includes(x.label)) spect.push(x.label);
  }
  const l2 = L.filter(x => x.n > 0), r2 = Rr.filter(x => x.n > 0);
  if (!l2.length || !r2.length) return { full, net: null, spectators: spect, text: t };
  const g = [...l2, ...r2].reduce((a, x) => gcd(a, x.n), 0);
  for (const x of [...l2, ...r2]) x.n /= g;
  return { full, net: show(l2, r2), spectators: spect, text: t };
}

window.BoardReact = { mix, heat, dryUp, HEAT, colorOf, species, indicator, describe, look, keyOf, TABLE, balance, addStates, stateOf, netIonic };
})();
