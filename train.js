/* Board — handwriting training page (train.js)
 *
 * Shows random things to write (100A, BC, H2SO4, Fe³⁺, NaCl(aq), 2H2 + O2 → 2H2O…). Each written answer is
 * read, split into characters and lined up with the prompt; then
 *  - characters read wrongly become extra templates for the reader (shared with the board: localStorage board_ink_v1)
 *  - every character is kept as a training sample for the neural network (board_inktrain_v1)
 *  - "Train on my writing" fine-tunes the network in the browser (saved as board_inknet_v1)
 * Prompts favour the characters the reader gets wrong most often.
 */
(() => {
'use strict';
const Ink = window.BoardInk, NN = window.BoardInkNet, Chem = window.BoardChem;
const INK_KEY = 'board_ink_v1', TRAIN_KEY = 'board_inktrain_v1', STATS_KEY = 'board_inkstats_v1', META_KEY = 'board_inknet_meta', MODE_KEY = 'board_inkmode';
const PER_CHAR = 30;          // training samples kept per character
const $ = s => document.querySelector(s);
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
let toastT = 0;
const toast = (msg, ms = 2600) => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };

Ink.setSamples(load(INK_KEY, {}));
let train = load(TRAIN_KEY, {});                              // char -> [strokes as flat 0–100 lists]
let stats = load(STATS_KEY, { done: 0, hist: [], chars: {} });  // chars: char -> [seen, right, {read as: times}]
if (!Array.isArray(stats.hist)) stats = { done: 0, hist: [], chars: {} };

// upper and lower case of these look the same, so they are one character to learn
const SAME_CASE = new Set('CKOPSUVWXZY'.split(''));
const keyOf = ch => (ch.length === 1 && SAME_CASE.has(ch.toUpperCase())) ? ch.toUpperCase() : ch;
const sameChar = (a, b) => a === b || (a.length === 1 && b.length === 1 && keyOf(a) === keyOf(b));
const LOOK_SAME = [['0', 'O'], ['1', 'l', 'I']];
const lookSame = (a, b) => a === b || LOOK_SAME.some(g => g.includes(a) && g.includes(b));

// ------------------------------------------------------------ prompts
const R = Math.random, pick = a => a[Math.floor(R() * a.length)];
const UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', LOW = 'abdeghiklmnqrt', DIG = '0123456789';
const CODES = ['DDDU', 'UU', 'UDU', 'DU', 'UUD', 'UL', 'DDU', 'UUU', 'ULD', 'DUU', 'UDD', 'LL', 'DDD', 'UUL'];
const FORMULAS = ['H2O', 'CO2', 'H2SO4', 'NaCl', 'HCl', 'NH3', 'CH4', 'C6H12O6', 'KMnO4', 'CuSO4', 'Fe2O3', 'CaCO3', 'NaOH', 'HNO3', 'Mg(OH)2',
  'Al2(SO4)3', 'AgNO3', 'BaCl2', 'ZnO', 'PbI2', 'K2Cr2O7', 'NaHCO3', 'CH3COOH', 'C2H5OH', 'SO2', 'NO2', 'O3', 'Cl2', 'Br2', 'I2', 'H2O2',
  'Ca(OH)2', 'MgO', 'Na2CO3', 'KI', 'LiBr', 'P4O10', 'SiO2', 'NH4Cl', 'FeCl3', 'CuO', 'H3PO4', 'C3H8', 'N2O', 'BF3', 'XeF4', 'UF6', 'WO3', 'Y2O3', 'ZnS', 'VCl4', 'Hg', 'Au', 'Kr', 'Mn', 'Ti'];
const IONS = ['Fe^3+', 'Fe^2+', 'Cu^2+', 'Na^+', 'Cl^-', 'OH^-', 'SO4^2-', 'NO3^-', 'CO3^2-', 'NH4^+', 'H^+', 'Al^3+', 'Mg^2+', 'Ca^2+', 'PO4^3-',
  'MnO4^-', 'Ag^+', 'Zn^2+', 'O^2-', 'HCO3^-', 'K^+', 'Br^-', 'I^-', 'Pb^2+', 'Cr2O7^2-', 'H3O^+', 'S^2-', 'Ba^2+'];
const STATES = ['NaCl(aq)', 'H2O(l)', 'CO2(g)', 'AgCl(s)', 'Cu(s)', 'HCl(aq)', 'O2(g)', 'Br2(l)', 'CaCO3(s)', 'NaOH(aq)', 'H2(g)', 'Hg(l)', 'PbI2(s)', 'NH3(g)'];
const EQUATIONS = ['2H2 + O2 -> 2H2O', 'N2 + 3H2 <=> 2NH3', 'CaCO3 -> CaO + CO2', 'Zn + 2HCl -> ZnCl2 + H2', 'Ag^+ + Cl^- -> AgCl',
  'CH4 + 2O2 -> CO2 + 2H2O', 'H^+ + OH^- -> H2O', 'Mg + 2HCl -> MgCl2 + H2', '2Na + Cl2 -> 2NaCl', 'C + O2 -> CO2', 'Fe + S -> FeS', 'Cu^2+ + 2e^- -> Cu'];
const HINTS = {
  random: 'Write each character the same size, side by side.',
  formula: 'Small numbers sit low after the letter, like a real formula.',
  ion: 'Write the charge small and raised, after the formula.',
  state: 'The state goes after the formula: (s) (l) (g) or (aq).',
  equation: 'Write it on one line, with an arrow.',
};
function randomCode(must) {
  let s = [...pick(CODES)].map(t => pick(t === 'D' ? DIG : t === 'U' ? UP : LOW)).join('');
  if (must) { const i = Math.floor(R() * s.length); s = s.slice(0, i) + must + s.slice(i + 1); }
  return s;
}
function weakest() {   // characters read wrong most often (and some never written yet)
  const all = Object.entries(stats.chars).filter(([, v]) => v[0] > v[1]).map(([ch, v]) => [ch, (v[0] - v[1] + 1) / (v[0] + 2)]).sort((a, b) => b[1] - a[1]);
  return all.map(a => a[0]);
}
const POOLS = { formula: FORMULAS, ion: IONS, state: STATES, equation: EQUATIONS };
function nextPrompt(mode) {
  if (mode === 'weak' || (mode === 'mixed' && R() < 0.35)) {
    const weak = weakest().slice(0, 6), unseen = [...UP, ...DIG].filter(c => !stats.chars[c]);
    const ch = weak.length && (R() < 0.75 || !unseen.length) ? pick(weak) : unseen.length ? pick(unseen) : null;
    if (ch) {
      const has = [].concat(FORMULAS, IONS, STATES).filter(p => Ink.tokens(p, true).some(t => sameChar(t, ch)));
      if (has.length && R() < 0.6) return { text: pick(has), kind: 'formula', focus: ch };
      return { text: randomCode(ch.length === 1 ? ch : null), kind: 'random', focus: ch };
    }
    if (mode === 'weak') return { text: randomCode(), kind: 'random' };
  }
  let kind = mode;
  if (mode === 'mixed' || mode === 'weak') { const r = R(); kind = r < 0.3 ? 'random' : r < 0.6 ? 'formula' : r < 0.8 ? 'ion' : r < 0.9 ? 'state' : 'equation'; }
  return { text: kind === 'random' ? randomCode() : pick(POOLS[kind]), kind };
}

// ------------------------------------------------------------ writing pad
const pad = $('#pad'), ctx = pad.getContext('2d');
let strokes = [], cur = null, W = 0, H = 0;
function sizePad() {
  const dpr = window.devicePixelRatio || 1, r = pad.getBoundingClientRect();
  W = r.width; H = r.height;
  pad.width = Math.round(W * dpr); pad.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawPad();
}
function drawPad() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = '#e9ecef'; ctx.lineWidth = 1; ctx.setLineDash([6, 6]);
  for (const f of [0.25, 0.72]) { ctx.beginPath(); ctx.moveTo(12, H * f); ctx.lineTo(W - 12, H * f); ctx.stroke(); }
  ctx.strokeStyle = '#f1f3f5';
  ctx.beginPath(); ctx.moveTo(12, H * 0.485); ctx.lineTo(W - 12, H * 0.485); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#212529'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const s of strokes.concat(cur ? [cur] : [])) {
    ctx.beginPath();
    if (s.length === 1) { ctx.arc(s[0][0], s[0][1], 1.6, 0, 7); ctx.fillStyle = '#212529'; ctx.fill(); continue; }
    s.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();
  }
  $('#ghost').hidden = strokes.length > 0 || !!cur;
}
const posOf = e => { const r = pad.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10]; };
pad.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  pad.setPointerCapture(e.pointerId);
  cur = [posOf(e)]; drawPad();
  e.preventDefault();
});
pad.addEventListener('pointermove', e => {
  if (!cur) return;
  for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) {
    const p = posOf(ev), q = cur[cur.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 1.5) cur.push(p);
  }
  drawPad();
});
const endStroke = () => { if (!cur) return; strokes.push(cur); cur = null; drawPad(); };
pad.addEventListener('pointerup', endStroke);
pad.addEventListener('pointercancel', endStroke);
window.addEventListener('resize', sizePad);

// ------------------------------------------------------------ checking what was written
let mode = load(MODE_KEY, { m: 'mixed' }).m, prompt = null;
const fmt = (text, kind) => kind === 'random' ? text : Chem.formatChem(text);
function newPrompt() {
  prompt = nextPrompt(mode);
  $('#prompt').textContent = fmt(prompt.text, prompt.kind);
  $('#hint').textContent = (prompt.focus ? 'Practising ' + prompt.focus + ' · ' : '') + (HINTS[prompt.kind] || '');
  strokes = []; cur = null; drawPad();
}
const flat = s => s.flatMap(p => [p[0], p[1]]);
const unflat = f => { const o = []; for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
function normalize(group) {   // one character's strokes -> 0–100 box (proportions kept), whole numbers
  const pts = group.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), k = 100 / (Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1);
  return group.map(s => flat(s.map(([x, y]) => [Math.round((x - x0) * k), Math.round((y - y0) * k)])));
}
const sameText = (a, b) => {
  for (const whole of [true, false]) {
    const x = Ink.tokens(a, whole), y = Ink.tokens(b, whole);
    if (x.length === y.length && x.every((c, i) => sameChar(c, y[i]))) return true;
  }
  return false;
};
/**
 * line the written strokes up with the known answer: split them into characters (Ink.split), then join
 * neighbours (up to 3) so that each piece looks most like the character it should be. null if it fits badly.
 */
function forceAlign(items, want) {
  const raw = Ink.split(items), n = raw.length, m = want.length;
  if (n < m || n > m * 3) return null;
  const memo = new Map();
  const fit = (i, j, ch) => {   // groups i..j-1 written as ch: cost (lower is better) and the best reading
    const k = i + ':' + j;
    if (!memo.has(k)) memo.set(k, Ink.classify(raw.slice(i, j).flat().map(r => strokes[r])));
    const c = memo.get(k), hit = c.find(x => sameChar(x.ch, ch) || lookSame(x.ch, ch));
    return { cost: (hit ? hit.cost : 6) + (j - i - 1) * 0.6, read: c.length ? c[0].ch : '?' };
  };
  const best = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity)), from = best.map(r => r.map(() => 0));
  best[0][0] = 0;
  for (let i = 1; i <= n; i++) for (let k = 1; k <= m; k++) for (let len = 1; len <= 3 && len <= i; len++) {
    if (best[i - len][k - 1] === Infinity) continue;
    const c = best[i - len][k - 1] + fit(i - len, i, want[k - 1]).cost;
    if (c < best[i][k]) { best[i][k] = c; from[i][k] = len; }
  }
  if (!(best[n][m] / m < 2.5)) return null;
  const groups = [], chars = [];
  for (let i = n, k = m; k > 0; k--) { const len = from[i][k]; groups.unshift(raw.slice(i - len, i).flat()); chars.unshift(fit(i - len, i, want[k - 1]).read); i -= len; }
  return { groups, chars };
}
function check() {
  if (cur) endStroke();
  if (!strokes.length) { toast('Write it on the pad first'); return; }
  const items = strokes.map((pts, i) => ({ pts, ref: i }));
  let lines = [];
  try { lines = Ink.recognize(items); } catch (e) { console.error(e); }
  const read = lines.map(l => l.text).join(' ');
  // chemistry must also have its sizes right (Ba²⁺ is not Ba₂⁺); random letters only the characters
  const okChars = sameText(read, prompt.text);
  const flatFmt = t => Chem.formatChem(t).replace(/\s/g, '');
  const ok = okChars && (prompt.kind === 'random' || flatFmt(read) === flatFmt(prompt.text));
  // line the written characters up with the prompt
  const wants = [Ink.tokens(prompt.text, true), Ink.tokens(prompt.text)];
  let chars = lines.flatMap(l => l.chars), groups = lines.flatMap(l => l.groups);
  let want = wants.find(t => t.length === chars.length);
  let seen = chars.length;
  if (!want) {
    // the reading has a different number of characters: we know the answer, so find the grouping of the
    // strokes that fits it best (a serif written apart, a joined-up pair…)
    for (const w of wants) {
      const fit = forceAlign(items, w);
      if (fit) { want = w; groups = fit.groups; chars = fit.chars; break; }
      seen = Ink.split(items).length;
    }
  }
  stats.done++;
  stats.hist.push(ok ? 1 : 0); if (stats.hist.length > 60) stats.hist.shift();
  const chips = [];
  let learned = 0, kept = 0;
  if (want) {
    const gs = groups.map(g => g.map(i => strokes[i]));
    want.forEach((w, i) => {
      const k = keyOf(w), right = sameChar(chars[i], w) || (ok && lookSame(chars[i], w));
      const st = stats.chars[k] || (stats.chars[k] = [0, 0, {}]);
      st[0]++; if (right) st[1]++; else st[2][chars[i]] = (st[2][chars[i]] || 0) + 1;
      chips.push({ w, got: chars[i], right });
      // every character is a sample for the network
      const list = train[k] || (train[k] = []);
      list.push(normalize(gs[i])); if (list.length > PER_CHAR) list.shift();
      kept++;
    });
    // the ones read wrongly also become templates for the reader
    learned = Ink.learn(gs, chips.map(c => c.right ? c.w : c.got), want, 12);
    if (learned) store(INK_KEY, Ink.samples());
    if (!store(TRAIN_KEY, train)) toast('This device is out of room for more samples');
  }
  store(STATS_KEY, stats);
  showResult(read, ok, chips, want ? 0 : seen, learned, kept, okChars);
  updateStats();
  newPrompt();
}
function showResult(read, ok, chips, unlined, learned, kept, okChars) {
  const box = $('#result');
  box.className = ok ? 'ok' : 'bad';
  const was = fmt(prompt.text, prompt.kind);
  let note;
  if (ok) note = 'Read it right. ' + kept + ' character sample' + (kept === 1 ? '' : 's') + ' kept for training.';
  else if (unlined) {
    const m = Ink.tokens(prompt.text).length;
    note = 'Could not match your strokes to the characters one by one' + (unlined < m ? ': leave a little more space between them.' : ': keep the strokes of each character close together.') + ' Nothing learned from this one.';
  }
  else if (okChars) note = 'Every character was right, but a size or height was off: counts are small and low, charges small and raised.';
  else if (!learned) note = 'Each character looks right on its own; the strokes were grouped wrongly. A little more space between characters helps.';
  else note = 'Learned ' + learned + ' of your characters, so it reads them better next time.';
  box.innerHTML = '';
  const line = document.createElement('div'); line.className = 'read';
  line.textContent = (ok ? '✓ ' : '✗ ') + (read ? (prompt.kind === 'random' ? read : Chem.formatChem(read)) : '(nothing)');
  const sub = document.createElement('div'); sub.className = 'note';
  sub.textContent = (ok ? '' : 'You wrote ' + was + '. ') + note;
  box.append(line, sub);
  if (chips.length && !ok && !okChars) {
    const row = document.createElement('div'); row.className = 'chips';
    for (const c of chips) {
      const el = document.createElement('span'); el.className = 'chip ' + (c.right ? 'ok' : 'bad');
      el.textContent = c.w;
      if (!c.right) { const sm = document.createElement('small'); sm.textContent = 'read ' + c.got; el.append(sm); }
      row.append(el);
    }
    box.append(row);
  }
}

// ------------------------------------------------------------ scores
function updateStats() {
  const last = stats.hist.slice(-20);
  $('#sAcc').textContent = last.length ? Math.round(last.reduce((a, b) => a + b, 0) / last.length * 100) + '%' : '–';
  $('#sDone').textContent = stats.done;
  $('#sSamples').textContent = Object.values(train).reduce((a, l) => a + l.length, 0);
  $('#sChars').textContent = Object.keys(train).length;
  const weak = $('#weak'); weak.innerHTML = '';
  const list = weakest().slice(0, 10);
  if (!list.length) weak.innerHTML = '<span class="muted">nothing yet</span>';
  for (const ch of list) {
    const [seen, right, as] = stats.chars[ch], top = Object.entries(as).sort((a, b) => b[1] - a[1])[0];
    const el = document.createElement('span'); el.className = 'chip bad'; el.textContent = ch;
    const sm = document.createElement('small'); sm.textContent = (top ? 'as ' + top[0] + ' · ' : '') + right + '/' + seen;
    el.append(sm); el.title = 'Read right ' + right + ' of ' + seen + ' times';
    weak.append(el);
  }
  const sp = $('#spark'), c = sp.getContext('2d'), dpr = window.devicePixelRatio || 1, r = sp.getBoundingClientRect();
  sp.width = Math.round(r.width * dpr); sp.height = Math.round(r.height * dpr);
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height);
  const n = 40, bw = r.width / n, h = stats.hist.slice(-n);
  h.forEach((v, i) => { c.fillStyle = v ? '#40c057' : '#fa5252'; const bh = r.height * 0.42; c.fillRect(i * bw + 1, v ? r.height / 2 - bh : r.height / 2 + 1, bw - 2, bh); });
  netInfo();
}
function netInfo() {
  const net = NN.net(), meta = load(META_KEY, null), mine = !!localStorage.getItem(NN.KEY);
  const el = $('#netInfo');
  if (!net) { el.textContent = 'The network could not be loaded; the reader works without it.'; $('#train').disabled = true; return; }
  el.textContent = mine && meta
    ? `Yours: the built-in network trained further on ${meta.samples} of your character samples (${new Date(meta.at).toLocaleDateString()}). It read ${meta.before}% of them before and ${meta.after}% after.`
    : `Built-in: reads ${net.classes.length} characters. It learned from over a million random computer-made scribbles and real handwriting.`;
  $('#netReset').disabled = !mine;
}

// ------------------------------------------------------------ training the network in the browser
const wait = () => new Promise(r => setTimeout(r, 0));
let training = false;
async function trainNet() {
  const base = NN.net();
  if (!base || training) return;
  const net = NN.Net.from(base.save());
  const idx = new Map(net.classes.map((c, i) => [c, i]));
  const mine = [];
  for (const [ch, list] of Object.entries(train)) if (idx.has(ch)) for (const f of list) mine.push({ y: idx.get(ch), s: f.map(unflat) });
  if (mine.length < 8) { toast('Write a few more first: ' + (8 - mine.length) + ' more characters'); return; }
  training = true; $('#train').disabled = true;
  const log = $('#trainLog'), bar = $('#trainBar');
  const right = (n, set) => set.filter(m => { const p = n.forward(NN.features(m.s)); let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k; return lookSame(n.classes[b], n.classes[m.y]); }).length;
  const before = Math.round(right(net, mine) / mine.length * 100);
  // replay: random scribbles of every character, so it does not forget the ones you did not write
  const r = NN.rng((Date.now() % 100000) + 7), single = net.classes.filter(c => Ink.GLYPHS[c]);
  const replay = () => { const ch = r.pick(single), seeds = Ink.SEED[ch]; const src = seeds && r() < 0.4 ? r.pick(seeds).map(unflat) : r.pick(Ink.GLYPHS[ch]); return { x: NN.features(NN.synth(src, r, 0.3 + r() * 1.1)), y: idx.get(ch) }; };
  const ROUNDS = 10, t0 = performance.now();
  let loss = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const set = [];
    for (const m of mine) { set.push({ x: NN.features(m.s), y: m.y }); for (let k = 0; k < 3; k++) set.push({ x: NN.features(NN.synth(m.s, r, 0.25 + r() * 0.5)), y: m.y }); }
    const nr = Math.max(300, mine.length * 2);
    for (let k = 0; k < nr; k++) set.push(replay());
    for (let i = set.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [set[i], set[j]] = [set[j], set[i]]; }
    let l = 0, nb = 0;
    for (let i = 0; i < set.length; i += 16) {
      l += net.train(set.slice(i, i + 16), round < ROUNDS * 0.7 ? 0.0006 : 0.0002); nb++;
      if (nb % 12 === 0) { bar.style.width = ((round + i / set.length) / ROUNDS * 100).toFixed(1) + '%'; await wait(); }
    }
    loss = l / nb;
    log.textContent = `round ${round + 1}/${ROUNDS} · ${set.length} examples · loss ${loss.toFixed(3)}`;
    await wait();
  }
  const after = Math.round(right(net, mine) / mine.length * 100);
  // and it still reads everything else: fresh scribbles, old network against the new one
  const others = Array.from({ length: 400 }, replay);
  const top = (n, x) => { const p = n.forward(x); let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k; return b; };
  const restOld = Math.round(others.filter(o => lookSame(base.classes[top(base, o.x)], net.classes[o.y])).length / others.length * 100);
  const restNew = Math.round(others.filter(o => lookSame(net.classes[top(net, o.x)], net.classes[o.y])).length / others.length * 100);
  bar.style.width = '100%';
  const saved = store(NN.KEY, net.save());
  if (saved) {
    store(META_KEY, { samples: mine.length, before, after, at: Date.now() });
    NN.setNet(net);
    log.textContent = `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s\nyour samples read right: ${before}% → ${after}%\nrandom scribbles of every character: ${restOld}% → ${restNew}%`;
    toast('The network learned your handwriting');
  } else log.textContent = 'Trained, but this device has no room to keep it.';
  training = false; $('#train').disabled = false;
  netInfo();
}

// ------------------------------------------------------------ buttons
$('#done').onclick = check;
$('#skip').onclick = newPrompt;
$('#clear').onclick = () => { strokes = []; cur = null; drawPad(); };
$('#undo').onclick = () => { strokes.pop(); drawPad(); };
$('#train').onclick = trainNet;
$('#netReset').onclick = () => {
  localStorage.removeItem(NN.KEY); localStorage.removeItem(META_KEY); NN.load();
  $('#trainLog').textContent = ''; $('#trainBar').style.width = '0';
  toast('Using the built-in network again'); netInfo();
};
$('#forget').onclick = () => {
  if (!confirm('Forget your handwriting samples, the trained network and your scores on this device?')) return;
  for (const k of [INK_KEY, TRAIN_KEY, STATS_KEY, META_KEY, NN.KEY]) localStorage.removeItem(k);
  train = {}; stats = { done: 0, hist: [], chars: {} };
  Ink.setSamples({}); NN.load();
  $('#trainLog').textContent = ''; $('#trainBar').style.width = '0';
  updateStats(); toast('Forgotten');
};
$('#modes').addEventListener('click', e => {
  const b = e.target.closest('[data-mode]'); if (!b) return;
  mode = b.dataset.mode; store(MODE_KEY, { m: mode });
  document.querySelectorAll('#modes .btn').forEach(x => x.classList.toggle('on', x === b));
  newPrompt();
});
document.querySelectorAll('#modes .btn').forEach(x => x.classList.toggle('on', x.dataset.mode === mode));
document.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); check(); }
  else if (e.key === 'Escape') $('#clear').click();
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $('#undo').click(); }
});
// samples taught on the board in another tab
window.addEventListener('storage', e => { if (e.key === INK_KEY) Ink.setSamples(load(INK_KEY, {})); });

sizePad();
newPrompt();
updateStats();
window.BoardTrain = { check, trainNet, nextPrompt, state: () => ({ prompt, strokes, stats, train }) };
})();
