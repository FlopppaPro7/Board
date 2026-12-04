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
Ink.setBias(stats.chars);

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
const MATH = ['3+4=', '12-5=', '6×7=', '8÷2=', 'x^(2)', '2x+3=11', '(1)/(2)', '(3)/(4)+1=', 'n=?', 'P=2atm', 'V=5L', 'T=300K', '5cm', 'PV=nRT',
  '(5kg)/(2L)=', 'm=18g', 'y=2x+1', '√(16)=', '2^(10)=', '9.8m/s', 'x=?', '0.5mol', '(m)/(M)', '100cm=1m', '(2+3)×4=', '25°C', 'a^(2)+b^(2)', '7×8=', '45÷9=', 'c=?'];
const HINTS = {
  math: 'Fractions one above the other, powers small and raised — like on paper.',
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
const POOLS = { formula: FORMULAS, ion: IONS, state: STATES, equation: EQUATIONS, math: MATH };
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
  if (mode === 'mixed' || mode === 'weak') { const r = R(); kind = r < 0.28 ? 'random' : r < 0.52 ? 'formula' : r < 0.68 ? 'ion' : r < 0.76 ? 'state' : r < 0.86 ? 'equation' : 'math'; }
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
const fmt = (text, kind) => kind === 'random' ? text : kind === 'math' ? window.BoardMath.plain(text) : Chem.formatChem(text);
function showPrompt() {   // math is drawn as it is written: stacked fractions, raised powers
  const el = $('#prompt');
  if (prompt.kind !== 'math' || !window.BoardMath) { el.textContent = fmt(prompt.text, prompt.kind); return; }
  el.textContent = '';
  const cv = document.createElement('canvas'), c = cv.getContext('2d'), size = parseFloat(getComputedStyle(el).fontSize) || 28, dpr = window.devicePixelRatio || 1;
  const font = getComputedStyle(el).fontFamily, L = window.BoardMath.layout(c, prompt.text, size, font);
  cv.width = Math.ceil(L.w * dpr) + 4; cv.height = Math.ceil(L.h * dpr) + 4;
  cv.style.width = (cv.width / dpr) + 'px'; cv.style.height = (cv.height / dpr) + 'px'; cv.style.verticalAlign = 'middle';
  c.setTransform(dpr, 0, 0, dpr, 2, 2); c.fillStyle = getComputedStyle(el).color; L.draw(c, 0, 0);
  el.append(cv);
  el.title = fmt(prompt.text, 'math');
}
function newPrompt() {
  prompt = nextPrompt(mode);
  showPrompt();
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
function checkMath(items) {
  let lines = [];
  try { lines = Ink.recognizeMath(items); } catch (e) { console.error(e); }
  const read = lines.map(l => l.text).join(' ');
  const norm = t => t.replace(/\s/g, '').replace(/\*/g, '×');
  const bare = t => norm(t).replace(/[\^_()]/g, '');
  const ok = norm(read) === norm(prompt.text), okChars = bare(read) === bare(prompt.text);
  // each character read, lined up with the one it should have been
  let off = 0;
  const leaves = [];
  for (const L of lines) { for (const l of L.leaves) leaves.push({ ...l, pos: l.pos + off }); off += L.text.length + 1; }
  const map = alignText(read, prompt.text);
  stats.done++;
  stats.hist.push(ok ? 1 : 0); if (stats.hist.length > 60) stats.hist.shift();
  const chips = [], gs = [], olds = [], wants = [];
  let kept = 0;
  for (const l of leaves) {
    const j = map[l.pos], w = j >= 0 ? prompt.text[j] : null;
    if (!w || !w.trim() || !l.refs.length) continue;
    const k = keyOf(w), right = sameChar(l.ch, w) || lookSame(l.ch, w);
    const st = stats.chars[k] || (stats.chars[k] = [0, 0, {}]);
    st[0]++; if (right) st[1]++; else st[2][l.ch] = (st[2][l.ch] || 0) + 1;
    chips.push({ w, got: l.ch, right });
    const g = l.refs.map(i => strokes[i]);
    const list = train[k] || (train[k] = []);
    list.push(normalize(g)); if (list.length > PER_CHAR) list.shift();
    kept++;
    gs.push(g); olds.push(right ? w : l.ch); wants.push(w);
  }
  const learned = gs.length ? Ink.learn(gs, olds, wants, 12) : 0;
  if (learned) store(INK_KEY, Ink.samples());
  if (kept && !store(TRAIN_KEY, train)) toast('This device is out of room for more samples');
  store(STATS_KEY, stats);
  Ink.setBias(stats.chars);
  showResult(read, ok, chips, kept ? 0 : 1, learned, kept, okChars);
  updateStats();
  newPrompt();
}
function check() {
  if (cur) endStroke();
  if (!strokes.length) { toast('Write it on the pad first'); return; }
  const items = strokes.map((pts, i) => ({ pts, ref: i }));
  if (prompt.kind === 'math') { checkMath(items); return; }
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
  Ink.setBias(stats.chars);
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
    const m = prompt.kind === 'math' ? prompt.text.length : Ink.tokens(prompt.text).length;
    note = 'Could not match your strokes to the characters one by one' + (unlined < m ? ': leave a little more space between them.' : ': keep the strokes of each character close together.') + ' Nothing learned from this one.';
  }
  else if (okChars) note = 'Every character was right, but a size or height was off: counts are small and low, charges small and raised.';
  else if (!learned) note = 'Each character looks right on its own; the strokes were grouped wrongly. A little more space between characters helps.';
  else note = 'Learned ' + learned + ' of your characters, so it reads them better next time.';
  box.innerHTML = '';
  const line = document.createElement('div'); line.className = 'read';
  line.textContent = (ok ? '✓ ' : '✗ ') + (read ? fmt(read, prompt.kind) : '(nothing)');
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
  if (!NN.net() || training) return;
  const total = Object.values(train).reduce((n, l) => n + l.length, 0);
  if (total < 8) { toast('Write a few more first: ' + (8 - total) + ' more characters'); return; }
  training = true; $('#train').disabled = true;
  const log = $('#trainLog'), bar = $('#trainBar'), t0 = performance.now();
  const res = await NN.fineTune(train, { glyphs: Ink.GLYPHS, seeds: Ink.SEED, stats, rounds: 10,
    onProgress: (f, text) => { bar.style.width = (f * 100).toFixed(1) + '%'; if (text) log.textContent = text; } });
  bar.style.width = '100%';
  if (!res) log.textContent = 'Write a few more characters first.';
  else if (NN.keep(res)) {
    log.textContent = `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s\nyour samples read right: ${res.before}% → ${res.after}%\nrandom scribbles of every character: ${res.restOld}% → ${res.restNew}%`;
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
window.addEventListener('storage', e => {
  if (e.key === INK_KEY) Ink.setSamples(load(INK_KEY, {}));
  else if (e.key === TRAIN_KEY) train = load(TRAIN_KEY, train);
  else if (e.key === STATS_KEY) { stats = load(STATS_KEY, stats); Ink.setBias(stats.chars); updateStats(); }
  else if (e.key === NN.KEY) { NN.load(); netInfo(); }
});

sizePad();
newPrompt();
updateStats();
window.BoardTrain = { check, trainNet, nextPrompt, state: () => ({ prompt, strokes, stats, train }) };
})();
