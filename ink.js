/* Board — handwriting to text for chemistry (ink.js)
 *
 * Turns pen strokes into formula text such as "C3H8 + 5O2 -> 3CO2 + 4H2O" or "NaCl(aq)".
 *  1. strokes are split into lines, then into characters (strokes that overlap side by side)
 *  2. each character is matched against stroke templates with the $P point-cloud recognizer
 *     (Vatavu, Anthony & Wobbrock 2012), so stroke order, direction and count do not matter
 *  3. a chemistry grammar picks the best reading: element symbols must exist (Cl not CI, Al not AI),
 *     digits after an element are counts, small raised + / − / digits are charges, (s) (l) (g) (aq) are states
 *  4. it learns: when a reading is corrected, the user's own strokes become extra templates
 *  5. a small neural network (inknet.js), trained on thousands of random scribbles, weighs in on each character
 * Exposes window.BoardInk = { recognize, split, learn, tokens, samples, setSamples, classify, useNet }.
 */
(() => {
'use strict';
const Mol = window.BoardMol;

// ------------------------------------------------------------ stroke templates
// boxes are drawn with y going down; only the shape and its proportions matter
const P = (...n) => { const o = []; for (let i = 0; i < n.length; i += 2) o.push([n[i], n[i + 1]]); return o; };
const A = (cx, cy, rx, ry, a0, a1, k) => {   // arc, degrees, 0 = right, 90 = down
  const n = k || Math.max(6, Math.round(Math.abs(a1 - a0) / 15)), o = [];
  for (let i = 0; i <= n; i++) { const t = (a0 + (a1 - a0) * i / n) * Math.PI / 180; o.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
  return o;
};
const S = (...parts) => [].concat(...parts);   // one stroke made of several pieces
const RING = (cx, cy, rx, ry) => A(cx, cy, rx, ry, -90, 270, 24);

// each entry: character -> list of variants, each variant a list of strokes
const GLYPHS = {
  A: [[P(0, 100, 30, 0, 60, 100), P(12, 62, 48, 62)]],
  B: [[P(0, 0, 0, 100), S(P(0, 0, 28, 0), A(28, 25, 22, 25, -90, 90), P(28, 50, 0, 50)), S(P(0, 50, 32, 50), A(32, 75, 25, 25, -90, 90), P(32, 100, 0, 100))],
      [S(P(0, 100, 0, 0, 28, 0), A(28, 25, 22, 25, -90, 90), A(32, 75, 25, 25, -90, 90), P(32, 100, 0, 100))]],
  C: [[A(50, 50, 45, 50, -40, -320)], [P(45, 4, 14, 0, 2, 25, 2, 75, 14, 100, 45, 96)], [A(40, 50, 35, 50, -60, -300)]],
  D: [[P(0, 0, 0, 100), S(P(0, 0, 25, 0), A(25, 50, 35, 50, -90, 90), P(25, 100, 0, 100))]],
  E: [[P(50, 0, 0, 0, 0, 100, 50, 100), P(0, 50, 40, 50)]],
  F: [[P(50, 0, 0, 0, 0, 100), P(0, 50, 40, 50)]],
  G: [[S(A(50, 50, 45, 50, -40, -360), P(95, 50, 60, 50))], [S(A(50, 50, 45, 50, -40, -340), P(92, 70, 92, 50, 62, 50))]],
  H: [[P(0, 0, 0, 100), P(60, 0, 60, 100), P(0, 50, 60, 50)]],
  I: [[P(0, 0, 0, 100), P(-18, 0, 18, 0), P(-18, 100, 18, 100)]],
  J: [[S(P(50, 0, 50, 70), A(25, 70, 25, 30, 0, 180))], [S(P(20, 0, 70, 0), P(50, 0, 50, 70), A(25, 70, 25, 30, 0, 180))]],
  K: [[P(0, 0, 0, 100), P(50, 0, 0, 55, 55, 100)], [P(0, 0, 0, 100), P(50, 0, 2, 52), P(18, 40, 55, 100)]],
  L: [[P(0, 0, 0, 100, 50, 100)]],
  M: [[P(0, 100, 0, 0, 35, 60, 70, 0, 70, 100)], [P(0, 100, 8, 0, 35, 70, 62, 0, 70, 100)]],
  N: [[P(0, 100, 0, 0, 60, 100, 60, 0)]],
  O: [[RING(50, 50, 45, 50)]],
  P: [[P(0, 100, 0, 0), S(P(0, 0, 30, 0), A(30, 25, 25, 25, -90, 90), P(30, 50, 0, 50))],
      [S(P(0, 100, 0, 0, 30, 0), A(30, 25, 25, 25, -90, 90), P(30, 50, 0, 50))]],
  Q: [[RING(50, 50, 45, 50), P(60, 75, 95, 105)]],
  R: [[P(0, 100, 0, 0), S(P(0, 0, 30, 0), A(30, 25, 25, 25, -90, 90), P(30, 50, 0, 50)), P(20, 50, 55, 100)],
      [S(P(0, 100, 0, 0, 30, 0), A(30, 25, 25, 25, -90, 90), P(30, 50, 0, 50, 55, 100))]],
  S: [[S(A(45, 25, 40, 25, -20, -270), A(45, 75, 40, 25, -90, 160))]],
  T: [[P(0, 0, 60, 0), P(30, 0, 30, 100)]],
  U: [[S(P(0, 0, 0, 65), A(30, 65, 30, 35, 180, 0), P(60, 65, 60, 0))]],
  V: [[P(0, 0, 30, 100, 60, 0)]],
  W: [[P(0, 0, 20, 100, 40, 30, 60, 100, 80, 0)]],
  X: [[P(0, 0, 60, 100), P(60, 0, 0, 100)]],
  Y: [[P(0, 0, 30, 50, 60, 0), P(30, 50, 30, 100)], [P(0, 0, 30, 50), P(60, 0, 10, 100)]],
  Z: [[P(0, 0, 60, 0, 0, 100, 60, 100)]],
  a: [[RING(25, 30, 25, 30), P(50, 0, 50, 60)], [S(A(25, 32, 25, 28, -30, 330), P(50, 15, 50, 55, 58, 62))], [S(A(25, 30, 25, 30, -20, 340), P(50, 5, 50, 60))], [S(A(25, 32, 25, 28, -40, 320), P(50, 30, 52, 60))]],
  b: [[P(0, 0, 0, 100), RING(25, 72, 25, 28)], [S(P(0, 0, 0, 100), A(25, 72, 25, 28, 180, -180))]],
  d: [[RING(25, 72, 25, 28), P(50, 0, 50, 100)]],
  e: [[S(P(2, 30, 56, 30), A(28, 30, 28, 30, 0, -320))], [S(P(4, 36, 50, 28), A(28, 32, 26, 32, -20, -330))]],
  f: [[S(A(45, 15, 15, 15, -30, -180), P(30, 15, 30, 100)), P(15, 42, 50, 42)]],
  g: [[RING(25, 30, 25, 30), S(P(50, 0, 50, 80), A(25, 80, 25, 20, 0, 160))], [S(A(25, 28, 25, 28, -10, 350), P(50, 20, 48, 85), A(25, 85, 23, 15, 0, 170))], [RING(25, 28, 25, 28), P(50, 10, 44, 100)]],
  h: [[P(0, 0, 0, 100), S(A(25, 65, 25, 25, 180, 360), P(50, 65, 50, 100))]],
  i: [[P(0, 35, 0, 100), P(0, 5, 0, 9)]],
  k: [[P(0, 0, 0, 100), P(40, 45, 2, 75, 40, 100)]],
  l: [[S(P(0, 0, 0, 88), A(10, 88, 10, 12, 180, 60))]],
  m: [[P(0, 100, 0, 40), S(A(20, 52, 20, 15, 180, 360), P(40, 52, 40, 100)), S(A(60, 52, 20, 15, 180, 360), P(80, 52, 80, 100))]],
  n: [[P(0, 100, 0, 40), S(A(25, 58, 25, 20, 180, 360), P(50, 58, 50, 100))]],
  q: [[RING(25, 30, 25, 30), P(50, 0, 50, 100)], [S(A(25, 30, 25, 30, -10, 350), P(50, 10, 50, 100, 62, 88))]],
  r: [[P(0, 100, 0, 40), A(30, 58, 30, 18, 180, 300)]],
  t: [[P(20, 0, 20, 88, 30, 100, 42, 95), P(0, 30, 42, 30)]],
  0: [[RING(25, 50, 25, 50)]],
  1: [[P(0, 0, 0, 100)], [P(-16, 16, 0, 0, 0, 100)], [P(-16, 16, 0, 0, 0, 100), P(-16, 100, 16, 100)]],
  2: [[S(A(30, 28, 30, 28, -160, 20), P(0, 100, 60, 100))], [S(A(30, 28, 30, 28, -160, 30), P(4, 96, 0, 100, 60, 100))],
      [P(0, 18, 14, 0, 52, 0, 62, 16, 0, 100, 64, 100)], [P(0, 10, 10, 0, 60, 0, 60, 18, 0, 100, 70, 100)],
      [P(0, 8, 20, 0, 60, 0, 66, 18, 30, 60, 22, 88, 30, 100, 95, 100)]],
  3: [[S(A(28, 25, 28, 25, -150, 90), A(28, 75, 30, 25, -90, 150))], [S(P(0, 0, 55, 0, 25, 42), A(28, 72, 30, 28, -90, 150))]],
  4: [[P(40, 100, 40, 0, 0, 70, 60, 70)], [P(10, 0, 0, 60, 55, 60), P(40, 30, 40, 100)], [S(P(0, 0, 0, 50), A(25, 50, 25, 15, 180, 0), P(50, 50)), P(50, 0, 50, 100)]],
  5: [[S(P(55, 0, 5, 0, 2, 45), A(28, 68, 30, 32, -130, 150))], [P(55, 0, 5, 0), S(P(5, 0, 2, 45), A(28, 68, 30, 32, -130, 150))]],
  6: [[S(A(38, 50, 36, 50, -60, -180), A(30, 72, 30, 28, 180, 540))]],
  7: [[P(0, 0, 60, 0, 20, 100)], [P(0, 0, 60, 0, 20, 100), P(15, 50, 50, 50)]],
  8: [[RING(30, 25, 25, 25), RING(30, 75, 30, 25)], [S(A(30, 25, 25, 25, 90, 450), A(30, 75, 30, 25, -90, 270))]],
  9: [[RING(30, 28, 30, 28), P(60, 28, 55, 100)], [S(A(30, 28, 30, 28, 0, 360), P(60, 28, 55, 100))]],
  '+': [[P(0, 30, 60, 30), P(30, 0, 30, 60)]],
  '-': [[P(0, 0, 60, 0)]],
  '=': [[P(0, 0, 70, 0), P(0, 26, 70, 26)]],
  '→': [[P(0, 20, 130, 20), P(108, 0, 130, 20, 108, 40)], [P(0, 20, 130, 20, 108, 0), P(130, 20, 108, 40)]],
  '⇌': [[P(0, 0, 130, 0, 108, -16), P(130, 28, 0, 28, 22, 44)], [P(0, 0, 130, 0, 108, -18), P(0, 28, 130, 28), P(0, 28, 22, 46)]],
  '↑': [[P(20, 100, 20, 0), P(0, 22, 20, 0, 40, 22)]],
  '↓': [[P(20, 0, 20, 100), P(0, 78, 20, 100, 40, 78)]],
  '(': [[A(42, 50, 34, 55, -115, -245)]],
  ')': [[A(0, 50, 34, 55, -65, 65)]],
  // math
  '?': [[S(A(30, 24, 28, 24, -160, 90), P(30, 48, 30, 70)), P(30, 90, 31, 100)], [S(A(30, 24, 28, 24, -160, 90), P(30, 48, 30, 70, 30, 100))]],
  '/': [[P(48, 0, 0, 100)]],
  '√': [[P(0, 58, 14, 50, 32, 100, 58, 0, 150, 0)], [P(0, 58, 14, 50, 32, 100, 58, 0), P(58, 0, 150, 0)]],
  '[': [[P(32, 0, 0, 0, 0, 100, 32, 100)]],
  ']': [[P(0, 0, 32, 0, 32, 100, 0, 100)]],
  'π': [[P(0, 18, 90, 10), P(28, 14, 22, 100), P(66, 12, 72, 96)], [P(0, 18, 90, 10), S(P(28, 14, 22, 100)), S(P(66, 12, 68, 90, 80, 96))]],
  '<': [[P(60, 0, 0, 40, 60, 80)]],
  '>': [[P(0, 0, 60, 40, 0, 80)]],
  '!': [[P(10, 0, 10, 72), P(10, 92, 10, 100)]],
  '×': [[P(0, 0, 100, 100), P(100, 0, 0, 100)], [P(100, 0, 0, 100), P(0, 0, 100, 100)]],
};
// state symbols written in one go (letters touching or joined up) are matched as one shape
const beside = (...parts) => {   // [[glyph strokes, x offset, y offset, scale]] -> strokes
  const out = [];
  for (const [strokes, dx, dy, k] of parts) for (const st of strokes) out.push(st.map(([x, y]) => [x * k + dx, y * k + dy]));
  return out;
};
const G0 = c => GLYPHS[c][0];
GLYPHS['(aq)'] = [beside([G0('('), 0, 0, 1], [G0('a'), 40, 30, 1.1], [G0('q'), 105, 30, 1.1], [G0(')'), 170, 0, 1])];
GLYPHS['(l)'] = [beside([G0('('), 0, 0, 1], [G0('l'), 42, 0, 1], [G0(')'), 72, 0, 1])];
GLYPHS['(s)'] = [beside([G0('('), 0, 0, 1], [G0('S'), 40, 40, 0.6], [G0(')'), 85, 0, 1])];
GLYPHS['(g)'] = [beside([G0('('), 0, 0, 1], [G0('g'), 40, 30, 1.1], [G0(')'), 105, 0, 1])];
GLYPHS['(aq'] = [beside([G0('('), 0, 0, 1], [G0('a'), 40, 30, 1.1], [G0('q'), 105, 30, 1.1])];
const STATE_WORDS = new Set(['(aq)', '(l)', '(s)', '(g)']);
// a state symbol written in pieces: "(aq" then ")" — or the whole thing
const STATE_PIECE = /^(\()?(aq|l|s|g)(\))?$/;
const isStatePiece = ch => ch.length > 1 && STATE_PIECE.test(ch) && ch !== 'l' && ch !== 's' && ch !== 'g';

// letters whose upper and lower case look alike: the size picks the case
const CASE_PAIRS = new Set('CKOPSUVWXZY'.split(''));
const SHAPE_ALIASES = { 1: ['l', 'I'], l: ['1', 'I'], I: ['l', '1'], 0: ['O', 'o'], O: ['0'], 2: ['Z', 'z'], Z: ['2'], 5: ['S', 's'], S: ['5'], 9: ['g', 'a'], g: ['9'], a: ['9'] };

// ------------------------------------------------------------ $P point-cloud recognizer
const N = 32;
function cloudOf(strokes, stretch) {   // strokes: [[ [x,y], ... ], ...] -> normalized N-point cloud
  let pts = [];
  strokes.forEach((s, id) => s.forEach(p => pts.push({ x: p[0], y: p[1], id })));
  if (!pts.length) return null;
  pts = resample(pts, N);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const w = maxX - minX, h = maxY - minY, size = Math.max(w, h) || 1;
  // stretched: both sides scaled to 1, so a wide 2 still matches a narrow one (not for flat marks such as - or |)
  const sx = stretch && Math.min(w, h) > size * 0.25 ? w : size, sy = stretch && Math.min(w, h) > size * 0.25 ? h : size;
  let cx = 0, cy = 0;
  for (const p of pts) { p.x = (p.x - minX) / sx; p.y = (p.y - minY) / sy; cx += p.x; cy += p.y; }
  cx /= pts.length; cy /= pts.length;
  for (const p of pts) { p.x -= cx; p.y -= cy; }
  pts.aspect = Math.log(Math.max(w, 1e-6) / Math.max(h, 1e-6));
  return pts;
}
const half = c => c.filter((_, i) => i % 2 === 0);
const shapeOf = strokes => {
  const u = cloudOf(strokes, false);
  if (!u) return null;
  const st = cloudOf(strokes, true);
  return { u, s: st, aspect: u.aspect, u2: half(u), s2: half(st) };   // u2/s2: 16 points, for a quick first pass
};
// distance between two shapes: plain $P, or $P after stretching plus a charge for the different proportions
function shapeDistance(a, b, quick) {
  const da = Math.abs(Math.max(-2, Math.min(2, a.aspect)) - Math.max(-2, Math.min(2, b.aspect)));
  if (quick) return Math.min(match(a.u2, b.u2), match(a.s2, b.s2) + 0.25 * da) * 2;
  return Math.min(match(a.u, b.u), match(a.s, b.s) + 0.25 * da);
}
function resample(pts, n) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].id === pts[i - 1].id) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  if (len === 0) return Array.from({ length: n }, (_, i) => ({ ...pts[i % pts.length] }));
  const I = len / (n - 1), out = [{ ...pts[0] }];
  let D = 0;
  const q = pts.map(p => ({ ...p }));
  for (let i = 1; i < q.length; i++) {
    if (q[i].id !== q[i - 1].id) continue;
    const d = Math.hypot(q[i].x - q[i - 1].x, q[i].y - q[i - 1].y);
    if (D + d >= I && d > 0) {
      const t = (I - D) / d, np = { x: q[i - 1].x + t * (q[i].x - q[i - 1].x), y: q[i - 1].y + t * (q[i].y - q[i - 1].y), id: q[i].id };
      out.push(np); q.splice(i, 0, np); D = 0;
    } else D += d;
  }
  while (out.length < n) out.push({ ...q[q.length - 1] });
  return out.slice(0, n);
}
function cloudDistance(a, b, start) {
  const N = a.length, matched = new Uint8Array(N);
  let sum = 0, i = start;
  do {
    let min = Infinity, idx = -1;
    for (let j = 0; j < N; j++) if (!matched[j]) {
      const dx = a[i].x - b[j].x, dy = a[i].y - b[j].y, d = dx * dx + dy * dy;
      if (d < min) { min = d; idx = j; }
    }
    matched[idx] = 1;
    sum += (1 - ((i - start + N) % N) / N) * Math.sqrt(min);
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
}
function match(a, b) {
  const N = a.length, step = Math.floor(Math.pow(N, 0.5));
  let min = Infinity;
  for (let i = 0; i < N; i += step) min = Math.min(min, cloudDistance(a, b, i), cloudDistance(b, a, i));
  return min;
}

// real handwriting (finger on a touch screen, white on black), one entry per written character:
// strokes as flat x,y lists in a 0–100 box. These sit next to the drawn templates above.
const SEED = {"2":[[[0,10,14,5,29,2,43,0,57,5,50,19,38,29,31,36,26,50,38,55,52,52,67,52,81,52,95,52,100,50]],[[0,0,13,0,25,0,38,0,44,9,41,22,31,34,28,44,31,53,44,56,56,56,69,56,81,56,94,56,100,56]],[[0,9,17,0,35,0,52,4,57,22,57,39,52,57,43,74,35,83,35,100,52,100,70,100,87,100]],[[0,5,16,3,22,16,24,32,22,49,16,65,11,81,14,97,30,100,46,95,62,89,73,89]],[[0,3,11,3,21,3,32,3,42,3,53,3,63,3,74,3,84,3,95,3,100,5]],[[0,12,16,0,32,0,44,4,48,20,48,36,44,52,36,68,28,80,28,96,44,100,60,100,76,100]],[[0,6,19,3,35,0,55,6,52,26,42,39,35,58,48,65,68,68,87,65,100,61]],[[0,4,17,0,33,0,46,4,50,21,46,38,42,50,38,63,42,79,58,83,75,83,92,75,100,71]],[[9,100,0,91,0,79,6,70,9,61,15,48,21,39,30,27,30,15,30,3,24,0]]],"3":[[[0,13,11,5,21,0,32,0,42,0,50,3,50,13,47,21,39,26,29,34,26,45,18,47],[29,50,39,50,47,55,50,66,45,74,39,79,32,84,24,89,13,95,3,100]],[[0,98,13,100,27,96,40,89,47,78,47,64,38,56,24,56,20,47,27,33,33,22,36,9,24,0,11,0,2,2]],[[0,8,14,3,31,0,42,6,36,19,25,36,31,50,44,58,50,75,42,86,33,94,19,100]],[[0,0,9,0,19,0,23,7,26,16,26,26,21,35,16,40,12,40],[23,40,33,44,40,51,40,60,35,67,28,77,21,84,16,88,12,93,7,98,2,100]],[[0,7,10,2,19,0,29,0,38,2,40,12,38,21,36,31,29,38],[36,38,45,38,55,40,60,50,57,60,52,64,50,71,43,79,33,88,26,93,21,100]],[[0,3,13,0,26,3,32,16,32,29,32,42,29,55,16,61],[32,55,39,58,45,58,48,65,48,71,48,77,48,84,45,87,42,94,39,100]]],"4":[[[0,43,9,43,18,43,27,43,36,43,45,43,55,43,64,41,73,41],[41,45,39,50,39,55,39,59,39,64,39,68,39,73,39,77,41,82,41,86,41,91,41,95,41,100],[39,41,36,36,36,32,36,27,36,23,34,18,34,14,34,9,32,5,32,0]],[[0,0,0,12,0,24,0,35,6,44,18,44,29,41,41,41,53,38,53,26,53,15,53,9],[56,41,59,47,59,53,59,59,59,65,59,71,59,76,59,82,59,88,59,94,59,100]],[[31,100,33,83,36,64,40,48,48,33,52,17,45,0,29,7,14,17,5,26,0,45,19,48,33,48],[50,45,55,45,60,43,64,43,69,43]],[[0,41,10,39,20,37,24,27,29,20,39,12,46,5,56,0],[49,41,44,41,39,41,34,41,29,41,24,41],[49,44,54,44,59,46,63,46,68,46,73,51,71,54,68,59,68,63,68,68,66,73,66,78],[76,51,80,51,85,51,90,51,95,51,100,54]]],"8":[[[41,20,29,0,7,5,5,24,24,41,27,61,22,83,32,100,51,88,46,63,44,44,59,34,66,27]]],"C":[[[64,27,68,9,52,0,36,5,23,14,9,27,2,45,0,64,5,82,16,93,34,98,52,100,70,98,75,98]],[[35,5,21,0,12,12,9,26,7,40,5,53,2,67,2,81,12,93,26,98,40,100,53,100]],[[50,22,47,6,36,0,19,14,11,25,6,39,0,56,0,72,14,83,28,89,44,94,58,100,75,100]],[[46,100,31,97,18,90,10,79,3,67,0,51,0,36,5,21,10,8,23,0,38,0,46,5]],[[0,0,3,11,11,19,14,30,16,41,19,51,16,62,16,73,16,84,16,95,16,100]],[[24,3,8,3,0,19,0,35,0,51,0,68,3,81,14,92,27,97,43,100,54,100]]],"H":[[[0,52,4,52,9,52,9,48,9,43,9,39,9,35,9,30,9,26,9,22,9,17,9,13,7,9,7,4],[52,4,57,13,59,26,59,39,59,52,46,52,33,52,20,52,9,57,9,70,9,83,9,96,9,100],[65,100,65,96,65,91,65,87,65,83,65,78,65,74,65,70,65,65,65,61,65,57,65,52],[52,2,52,0]],[[0,4,2,13,6,24,9,33,11,44,20,46,31,46,43,46,54,44,65,43,70,37,70,26,70,15,70,4,70,0],[70,44,70,48,72,52,72,56,72,59,72,63,72,67,74,70,74,74,74,78,74,81,74,85,74,89,74,93],[13,100,11,93,11,85,11,78,11,70,11,63,11,56,11,48]],[[0,6,2,18,6,29,10,41,22,43,35,43,47,43,59,43,71,43,71,33,69,20,69,8,69,0],[76,45,76,49,76,53,76,57,76,61,76,65,76,69,76,73,76,78,76,82,76,86,76,90,76,94],[14,100,10,94,10,86,10,78,10,69,10,61,10,53,10,45]],[[0,6,2,17,4,29,4,40,13,44,25,44,37,44,48,44,60,42,71,42,83,42,83,31,81,19,79,8,79,0],[85,44,85,52,85,60,85,67,85,75,85,83,85,90,87,98],[8,88,8,85,8,81,8,77,8,73,8,69,8,65,8,62,8,58,8,54,8,50,8,46],[6,90,6,92,6,94,4,96,4,98,4,100]],[[0,2,0,12,0,22,2,32,5,41,5,51,7,59,15,61,24,61,34,61,44,61,54,61,61,59,68,56,73,59],[61,54,61,49,59,44,59,39,56,34,56,29,54,24,54,20,54,15,51,10,51,5,51,0],[61,63,61,68,61,73,63,78,66,83,66,88,66,93,68,98],[12,100,12,95,10,90,10,85,7,80,7,76,7,71,7,66]],[[0,2,0,10,2,18,4,25,4,33,8,39,16,39,24,39,31,39,39,39,47,39,53,41],[6,41,6,45,6,49,6,53,6,57,6,61,6,65,6,69,6,73,6,76,8,80],[59,0,61,6,63,14,65,22,67,29,67,37,69,45,69,53,69,61,71,69,73,76,73,84,73,92,73,100]],[[0,100,0,92,0,84,0,75,0,67,0,59,1,51,2,43,2,34,2,26,3,18,4,10,5,2,6,0],[6,49,7,49,9,50,11,50,12,50,14,51,16,51,17,51,19,51,20,51,22,51,24,51,25,52],[5,49,4,49,3,49,2,49],[35,96,35,88,36,80,36,71,37,63,37,55,38,47,39,39,40,30,42,22,43,14,45,6,47,1]],[[0,100,1,90,2,81,4,71,5,61,6,52,6,42,7,33,8,23,10,14,12,5,13,0],[61,14,60,22,59,29,58,35,57,41,55,47,54,53,53,60,46,60,39,60,31,59,24,58,17,55,10,54,7,54],[53,61,53,66,52,71,51,76,51,81,49,86,49,90,48,95]],[[0,100,2,89,4,78,4,67,6,56,13,50,24,48,35,48,41,41,43,30,44,19,46,11],[11,9,11,7,11,6,11,4,11,2,11,0],[11,11,11,15,9,19,9,22,9,26,9,30,7,33,7,37,7,41,7,44,7,48],[43,48,43,52,43,56,43,59,41,63,41,67,41,70,41,74,41,78,41,81,39,85,39,89,39,93]]],"+":[[[0,50,11,47,21,47,32,47,42,47,45,58,45,68,45,79,45,89,45,100],[45,45,45,39,45,34,45,29,45,24,42,18,42,13,39,11,39,5,39,0],[47,45,53,45,58,45,63,45,68,45,74,45,79,45,84,47]],[[0,56,9,51,19,51,28,49,37,49,47,47,53,42,63,42,72,40,81,40,86,40],[49,49,49,53,49,58,49,63,49,67,49,72,49,77,49,81,51,86,51,91,51,95,51,100],[47,42,47,37,47,33,44,28,44,23,42,19,40,14,40,9,37,5,37,0]],[[0,38,10,35,20,35,30,35,40,35,50,35,50,25,45,15,43,5,43,0],[53,35,53,40,53,45,53,50,53,55,53,60,53,65,53,70,53,75,53,80,53,85,53,90,53,95],[55,35,60,35,65,35,70,35,75,35,80,38,85,38,90,38,95,38,100,40]],[[0,48,10,45,19,45,29,45,38,48,43,43,43,33,43,24,43,14,38,5,38,0],[43,50,48,50,52,50,57,50,62,50,67,50,71,50,76,50,81,50,86,50,90,50,95,50,100,50],[43,52,43,57,43,62,43,67,43,71,43,76,43,81,43,86,45,90,45,95,45,100]],[[0,100,0,92,2,84,2,76,4,68,4,60,4,52,4,44,4,36,4,28,8,22],[10,28,16,34,20,38,24,44,28,52,36,56,44,52,48,46,52,38,56,34,56,28,56,20,58,12,60,4,60,0],[60,36,64,38,64,42,64,46,66,50,66,54,66,58,66,62,68,64,68,68,70,72,70,76,72,80]],[[0,50,11,50,21,50,32,50,42,50,42,39,42,29,39,18,39,8,37,0],[45,50,50,50,55,50,61,50,66,50,71,50,76,50,82,50,87,50,92,50,97,50],[42,53,42,58,42,63,42,68,42,74,42,79,42,84,42,89,39,95,39,100]],[[0,41,8,39,16,39,24,39,33,39,35,33,35,24,33,18,31,10,27,4,27,0],[35,41,43,45,51,45,59,45,67,45,76,45,84,45,92,45,100,45],[39,57,39,61,39,65,39,69,39,73,39,78,39,82,39,86,39,90],[37,55,37,53,37,51,37,49,37,47,37,45]],[[0,41,8,41,16,41,24,43,33,43,41,41,49,41,57,43,65,43,73,41,82,41,90,41,96,43,100,45],[47,47,47,43,45,37,45,33,45,29,45,24,43,20,41,16,41,12,41,8,39,4,39,0],[47,49,47,53,47,57,47,61,45,65,45,69,47,73,47,78,47,82,45,86,45,90]],[[0,25,7,27,13,27,13,33,13,40,13,47,13,53,12,60,12,67,12,73,13,80,13,87,15,93,17,100],[17,27,17,23,17,20,17,17,17,13,17,10,18,7,18,3,18,0],[20,27,23,27,27,27,30,27,33,27,37,27,40,27,43,28,47,28,50,28],[18,27,15,27]]],"O":[[[0,54,2,73,10,90,27,100,46,100,59,88,59,68,56,49,51,29,51,10,37,0,20,12,7,24,2,44,2,49]],[[18,0,36,9,61,21,73,39,85,61,85,85,64,100,39,94,18,79,6,64,0,39,0,15,9,6]],[[29,21,35,0,65,0,88,12,94,38,94,68,82,91,53,100,29,91,12,76,0,50,3,21,18,6,24,3]],[[2,0,2,13,2,27,7,40,13,49,24,53,38,53,44,49,44,36,44,22,44,9,47,0],[49,56,49,60,51,64,51,69,51,73,51,78,51,82,53,87,53,91,53,96,53,100]],[[3,0,3,16,0,35,0,55,0,74,10,94,29,100,48,97,52,77,52,58,45,42,39,26,29,16,10,6]],[[27,23,7,18,0,41,0,64,11,84,27,98,50,98,57,82,59,59,57,36,50,20,36,2,18,5,11,14]],[[0,53,2,76,13,93,31,100,53,98,67,84,76,64,76,42,73,20,60,7,38,0,22,9,11,24,2,44,2,49]],[[20,0,6,10,0,35,0,59,2,84,18,98,43,100,65,94,82,78,86,53,82,29,73,6,51,2,29,12,31,24]],[[0,74,2,92,17,99,33,91,45,79,52,63,55,46,55,28,52,10,40,0,25,12,15,29,8,44,2,62,1,72]],[[29,9,49,0,67,12,73,31,73,52,67,71,55,85,36,97,15,99,1,89,0,68,8,49,19,33,35,28]]],"→":[[[0,12,6,12,12,11,17,11,23,11,29,10,35,10,41,10,47,10,52,10,58,11,64,11,70,11,76,11,80,11],[71,0,77,2,83,4,88,6,94,7,99,9,100,15,96,17,90,19,85,21,83,24,79,27,75,33]],[[0,9,5,10,10,12,16,12,23,13,29,13,35,13,41,13,47,13,54,13,60,13,66,13,72,13,74,13],[58,0,64,1,70,3,76,3,81,5,88,6,94,7,99,9,98,15,93,19,87,23,81,25,77,29,72,34,70,38]],[[0,100,8,86,19,81,28,72,39,67,50,58,61,53,75,47,83,39,75,28,64,22,50,17,39,11,28,6,17,0]],[[0,20,6,19,13,19,19,19,26,19,32,19,38,19,45,19,51,19,57,18,64,18,70,18,72,18],[61,0,64,3,68,5,72,6,76,7,78,10,81,11,85,12,89,13,94,15,98,17,100,17],[96,18,94,21,89,23,85,26,82,27,80,29,76,33,71,37,68,40]]],"A":[[[0,93,9,78,18,60,25,45,33,29,40,13,53,9,60,25,67,38,76,55,64,58,45,56,27,56],[78,60,80,64,82,65,84,69,85,71,87,75,89,78,91,80,93,84,93,87,95,89,96,93,98,96,98,100],[47,2,49,0]],[[0,81,7,66,16,55,28,45,36,34,47,21,57,14,67,22,74,34,81,48,90,62,97,78,100,95],[81,55,74,55,67,55,60,55,53,55,47,55,40,55,33,53,28,52],[52,9,52,7,52,5,52,3,52,2,50,0]]],"l":[[[0,0,0,8,2,14,4,20,6,29,8,37,10,45,10,53,10,61,10,69,10,78,12,86,14,92,16,100]],[[0,0,2,9,5,19,7,28,7,37,7,47,7,56,7,65,7,74,7,84,9,91,12,100]],[[0,0,2,8,4,17,6,25,8,33,8,42,8,50,8,58,8,67,10,75,13,83,15,92,15,100]],[[0,0,3,11,3,22,6,33,6,44,8,56,11,67,11,78,11,89,11,100]],[[0,7,21,0,41,7,38,28,28,45,21,59,14,76,21,90,41,93,62,93,79,86,100,83]],[[0,0,0,9,0,17,2,26,2,35,4,43,7,52,7,61,9,70,11,78,11,87,11,96,11,100]],[[2,0,0,7,0,15,1,22,1,30,2,37,3,44,4,52,4,59,5,67,5,74,5,81,5,89,5,96,6,100]]],"N":[[[2,32,9,38,17,43,25,53,30,62,38,72,45,79,53,75,57,85,58,94,60,100],[53,87,47,83,51,77,51,68,49,60,49,53,49,45,49,38,49,30,49,23,49,15,49,8,47,0],[0,38,0,45,0,53,0,60,0,68,0,75,0,83,0,91,2,94]],[[0,100,0,81,0,62,0,42,12,35,25,50,35,63,46,79,62,81,60,62,52,46,48,27,48,8,48,0]],[[0,19,2,28,2,37,2,47,2,56,5,65,2,74,2,84,2,93,5,100],[33,56,30,53,28,49,26,47,23,44,21,42,16,40,12,37,7,35],[35,56,40,60,44,63,49,67,51,70,53,72,58,72,60,77,63,79,65,81,70,81,74,84,77,86,77,91],[79,81,79,72,81,63,81,53,81,44,81,35,81,26,81,16,79,7,72,0,67,0]],[[14,100,5,75,0,48,0,20,14,5,32,23,43,41,57,61,70,86,86,84,89,57,84,30,80,5,77,0]]],"a":[[[100,90,77,77,61,58,52,39,42,13,19,3,6,26,0,48,0,74,19,84,39,61,45,55]],[[100,77,83,67,73,53,60,37,57,17,43,7,23,3,10,17,0,33,0,53,13,63,33,53,50,37,57,37]],[[20,14,31,10,41,6,51,0,63,2,70,10,72,22,73,34,75,46,78,58,82,66,93,69,100,65],[55,53,55,48,57,43,57,39,57,34,57,29,55,24,54,19,49,14,46,13,41,10],[29,31,19,35,12,39,6,42,2,49,0,59,0,69,6,77,14,80,23,78,33,77,40,72,48,65,53,58,54,54]]],"P":[[[2,90,2,73,2,56,0,40,0,23,8,13,19,2,35,2,48,15,44,27,29,38,17,44,4,44],[52,44,52,40,52,35,52,31,50,27],[50,13,58,6,69,4,79,10,90,23,96,33,100,46,100,58,100,71,96,79,83,77,73,71,67,65,58,54,54,46]],[[0,29,3,47,21,50,38,50,56,44,68,26,59,9,44,0,26,6,24,24,24,41,21,47],[12,53,12,59,12,65,12,71,12,76,12,82,12,88,15,94,12,100]],[[0,100,0,87,1,74,2,62,2,49,3,36,5,23,7,13,16,7,29,6,38,13,39,26,33,38,23,42,20,42],[10,6,10,5,10,3,10,2,11,0]],[[1,100,1,84,2,68,5,52,7,36,11,21,18,8,34,0,45,9,48,23,46,39,37,53,24,61,8,60,6,60]]],"M":[[[2,90,15,100,34,93,49,85,59,66,59,46,54,29,41,12,27,24,22,10,34,0,44,7]],[[0,94,4,79,6,63,6,46,6,29,10,13,23,19,29,33,38,48,52,48,60,35,63,21,65,4],[65,27,71,33,73,42,73,50,73,58,73,67,73,75,73,83,73,92,73,100],[17,8,17,6,17,4,17,2,19,0]]],"g":[[[41,10,29,0,17,5,7,20,2,34,0,49,0,63,0,78,10,93,20,98,34,100,39,100]],[[0,98,21,100,42,96,48,77,48,56,46,35,33,21,19,35,2,31,4,13,19,0,31,13,35,19]]],"(":[[[13,100,8,91,2,81,0,70,0,58,2,47,4,36,4,25,8,13,11,4,13,0]],[[41,97,29,99,17,98,9,93,5,84,1,74,0,62,1,50,4,40,8,29,14,19,19,13,30,6,41,2,47,0]],[[30,0,21,6,13,15,9,25,4,37,1,49,0,61,0,73,1,85,9,94,19,100,31,100,43,97,49,93]]],")":[[[0,0,10,3,19,9,26,14,34,19,43,26,50,33,55,40,60,48,60,59,57,67,50,76,40,86,29,97,22,100]],[[0,0,9,4,19,9,25,14,30,23,35,32,37,40,37,51,35,61,33,72,30,81,26,89,19,100]],[[0,100,2,91,7,87,11,78,15,70,20,63,22,54,24,46,26,37,24,28,22,22,20,15,13,7,7,2,2,0]],[[0,100,8,90,15,80,23,70,25,63,25,53,28,45,28,35,25,25,25,15,20,5,18,0]]],"(aq)":[[[31,8,18,12,10,21,4,33,0,47,4,59,18,60,30,54,41,46,49,34,52,21,42,21,34,31,31,44,35,48],[40,48,47,47,49,53,54,56,61,54,66,50,71,47,75,43,79,37,84,30,86,25,87,18,82,14,77,14,78,14],[78,15,75,18,71,23,69,27,66,31,63,35,60,38,56,42,51,45,49,42,52,37,55,34,59,31,64,29,66,31],[67,31,67,31,67,30,67,30,67,30],[67,31,67,32,67,32,67,33,67,33,67,33,66,33,66,33],[67,34,67,35,67,36,66,38,66,39,66,40,66,42,65,44,65,45,65,47,65,48,65,50,65,50],[65,53,64,65,64,78,65,89,73,79,78,70,83,61,87,52,91,42,96,30,99,18,99,6,92,1,82,7,77,13],[48,45,48,46,48,46,47,46,47,47]],[[33,6,19,12,8,19,0,31,9,40,24,40,36,31,49,26,64,24,76,23,87,17,97,10,96,0],[99,14,99,19,100,24,100,29,99,35,97,38,95,42,90,44,85,44,85,38,85,33,86,28,86,23],[83,44,82,45,82,47,82,50,81,53,81,55,79,58,78,60,77,63]]],"(l)":[[[37,51,17,59,5,76,1,96,23,98,41,89,52,75,63,58,71,39,80,17,76,1,63,17,54,37,51,58,51,74],[52,80,54,84,59,89,65,91,71,89,77,88,82,84,86,81,89,77,93,71,95,66,94,60,91,55,87,51]],[[26,54,9,58,0,71,14,78,32,72,52,65,57,45,61,25,70,7,84,0,86,19,78,36,64,46,58,49],[54,67,54,75,57,84,65,87,74,84,81,78,86,74,90,70,94,64,99,55,96,46,87,46,78,45]]],"q":[[[31,100,34,87,34,73,34,58,32,44,31,29,24,24,12,31,0,25,3,12,11,2,24,2,31,12,30,20]]],"(aq":[[[20,0,13,1,6,6,2,13,0,20,3,27,10,28,17,27,23,24,28,22,35,20,42,17,44,10,49,7],[43,19,52,21,63,16,74,13,81,5,87,8,95,3,100,12,98,23,93,33,88,44,85,56,83,67,81,72]],[[13,0,7,4,4,11,0,19,0,26,0,33,6,39,13,39,20,39,28,37,31,33,35,28,35,24],[35,35,39,39,43,39,46,39,50,39,54,39,57,39,61,39,65,37,69,37,70,33],[70,39,74,43,81,44,89,44,91,50,89,57,87,63,85,70,83,76,80,83,78,89,74,96,74,100],[93,44,94,43,98,39,100,35]]],"H2O":[[[0,43,1,39,2,35,2,32,2,28,2,25,3,21,4,17,5,14,5,10,7,6,8,3,10,0],[37,12,36,15,35,19,34,21,30,23,27,26,25,29,24,31,21,33,17,35,14,36,10,37,7,38,4,39,2,39],[35,39,45,49,49,61,42,75,56,79,72,73,83,64,85,55,95,41,99,25,84,18,72,26,64,42,73,54,84,54],[35,38,35,36,35,35,36,33,36,31,36,29,36,27,37,25,37,24,36,22]]],"⇌":[[[0,31,10,33,20,33,30,33,40,33,50,33,60,33,70,33,80,33,80,24,73,16,65,11,58,5,50,0],[0,60,4,61,8,64,9,69,10,74,14,78,16,80,19,84,21,88,24,90,26,93,30,95,34,98,36,100],[38,64,35,64,33,64,30,64,28,64,25,64,23,63,20,63,18,63,15,63,13,63,10,63],[39,64,41,64,44,64,46,64,49,64,51,64,54,64,56,64,59,64,61,64,64,63,66,63,69,63,71,61]]],"-":[[[0,0,13,6,25,13,38,19,50,25,63,25,75,31,88,31,100,38]]]};

// built-in templates, normalized once; the user's taught samples are added on top
const BUILT = [];
for (const [ch, variants] of Object.entries(GLYPHS)) for (const v of variants) BUILT.push({ ch, shape: shapeOf(v), user: false });
const unflat = f => { const o = []; for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
for (const [ch, list] of Object.entries(SEED)) for (const strokes of list) BUILT.push({ ch, shape: shapeOf(strokes.map(unflat)), user: false, seed: true });
let USER = [], userRaw = {};
function setSamples(raw) {
  userRaw = raw && typeof raw === 'object' ? raw : {};
  USER = [];
  for (const [ch, list] of Object.entries(userRaw)) for (const strokes of list || []) {
    const c = Array.isArray(strokes) && strokes.length ? shapeOf(strokes) : null;
    if (!c) continue;
    USER.push({ ch, shape: c, user: true });
    // and copies leaning a little either way, a little wider and narrower: one fix covers more of how it gets written
    for (const [k, sx] of [[0.18, 1], [-0.18, 1], [0, 0.82], [0, 1.2]]) {
      const pts = [].concat(...strokes), ys = pts.map(p => p[1]), cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const v = shapeOf(strokes.map(st => st.map(([x, y]) => [x * sx + k * (cy - y), y])));
      if (v) USER.push({ ch, shape: v, user: true, aug: true });
    }
  }
}
/** what this writer's characters get read as by mistake (training page and board fixes): char -> [seen, right, {readAs: n}] */
let BIAS = {};
function setBias(chars) {
  BIAS = {};
  for (const [ch, v] of Object.entries(chars || {})) for (const [as, n] of Object.entries((v && v[2]) || {})) {
    if (!(n >= 1) || as === ch) continue;
    (BIAS[as] = BIAS[as] || {})[ch] = n / Math.max(1, v[0]);   // how often a written ch came out as `as`
  }
}
const samples = () => userRaw;

const NET = window.BoardInkNet;
let netOn = true, NET_W = 0.3, NET_CAP = 1.5, NET_OTHER = 0.1;
// shapes that are the same when written: the network need not tell them apart (size and grammar do)
const NET_SAME = { 0: ['O'], O: ['0'], 1: ['l', 'I'], l: ['1', 'I'], I: ['1', 'l'], X: ['×'], x: ['×', 'X'], '×': ['X'], '(': ['['], ')': [']'], '[': ['('], ']': [')'] };
/** turn the network on or off (and, for tuning, set its weight and largest push) */
function useNet(on, w, cap, other) { netOn = !!on; if (w != null) NET_W = w; if (cap != null) NET_CAP = cap; if (other != null) NET_OTHER = other; return netOn; }
/** candidates for one character: [{ch, cost}] best first (cost 0 = best) */
function classify(strokes) {
  const c = shapeOf(strokes);
  if (!c) return [];
  const best = {};
  // quick pass on 16 points, then the full match only for the closest templates
  const wOf = t => (t.aug ? 0.9 : t.user ? 0.85 : t.seed ? 0.95 : 1);
  const all = BUILT.concat(USER).map(t => ({ t, q: shapeDistance(c, t.shape, true) * wOf(t) })).sort((a, b) => a.q - b.q);
  const keep = all.slice(0, 36), seenCh = new Set(keep.map(k => k.t.ch));
  for (const k of all.slice(36)) if (!seenCh.has(k.t.ch) && k.q < all[0].q + 3) { keep.push(k); seenCh.add(k.t.ch); }   // one try for every other character
  for (const { t } of keep) {
    const d = shapeDistance(c, t.shape) * wOf(t);
    if (!(t.ch in best) || d < best[t.ch]) best[t.ch] = d;
  }
  // the neural network (inknet.js) has its say: characters it finds unlikely are pushed back,
  // at most by NET_CAP, so the chemistry grammar can still overrule it
  const probs = netOn && NET && NET.ready() ? NET.predict(strokes) : null;
  if (probs) {
    const pOf = ch => Math.max(probs.get(ch) || 0, ...(NET_SAME[ch] || []).map(c => probs.get(c) || 0));
    let top = 0; for (const v of probs.values()) top = Math.max(top, v);
    // shapes the network does not know (state symbols and other joined-up groups) count as fairly likely
    for (const ch of Object.keys(best)) best[ch] += Math.min(NET_CAP, NET_W * Math.log((top + 1e-3) / ((probs.has(ch) ? pOf(ch) : NET_OTHER) + 1e-3)));
  }
  const out = [];
  const add = (ch, d) => { if (!out.some(o => o.ch === ch && o.d <= d)) out.push({ ch, d }); };
  for (const [ch, d] of Object.entries(best)) {
    add(ch, d);
    if (ch.length === 1 && CASE_PAIRS.has(ch)) add(ch.toLowerCase(), d);
    if (ch === 'O') add('o', d);
    for (const al of SHAPE_ALIASES[ch] || []) add(al, d + 0.5);
  }
  // this writer's look-alikes: when it looks most like `as` and they often mean ch by it, ch moves up
  if (out.length) {
    out.sort((a, b) => a.d - b.d);
    const mixed = BIAS[out[0].ch] || BIAS[out[0].ch.toUpperCase()];
    if (mixed) for (const o of out) { const f = mixed[o.ch] || mixed[o.ch.toUpperCase()]; if (f) o.d -= Math.min(0.5, 0.15 + f * 0.6) * Math.min(1, (out[0].d + 0.5) / (o.d + 0.5) * 1.5); }
  }
  out.sort((a, b) => a.d - b.d);
  const d0 = out.length ? out[0].d : 0;
  // $P distances: about 0.5–1.5 for a good match. The cost is absolute (minus a typical good distance)
  // so that one character drawn with four strokes can be weighed against two characters
  return out.filter(o => o.d <= d0 + 4).slice(0, 18).map(o => ({ ch: o.ch, cost: (o.d - 1.1) / 1.6, d: o.d }));
}

// ------------------------------------------------------------ splitting ink into lines and characters
const boxOfPts = s => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of s) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};
const union = (a, b) => { const x0 = Math.min(a.x0, b.x0), y0 = Math.min(a.y0, b.y0), x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1); return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }; };
const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };

function splitLines(items) {   // items: [{box}] -> [[item]]
  const H = median(items.map(i => i.box.h).filter(h => h > 0)) || 1;
  const lines = [];
  // tall marks first, so a small raised charge joins the line instead of starting its own
  for (const it of [...items].sort((a, b) => b.box.h - a.box.h)) {
    let best = null, bestOv = 0;
    for (const L of lines) {
      const ov = Math.min(L.box.y1, it.box.y1) - Math.max(L.box.y0, it.box.y0);
      const small = Math.max(Math.min(L.core, it.box.h), H * 0.25);
      const r = ov / small;
      if (r > bestOv) { bestOv = r; best = L; }
    }
    // thin flat marks (minus, arrow shafts): join the line their middle sits in
    if (!(best && bestOv >= 0.35) && it.box.h < H * 0.6) {
      const L = lines.find(L => it.box.cy >= L.box.y0 - H * 0.3 && it.box.cy <= L.box.y1 + H * 0.45);
      if (L) { best = L; bestOv = 1; }
    }
    if (best && bestOv >= 0.35) { best.items.push(it); best.box = union(best.box, it.box); best.core = Math.max(best.core, Math.min(it.box.h, H * 1.6)); }
    else lines.push({ items: [it], box: it.box, core: Math.min(Math.max(it.box.h, H * 0.4), H * 1.6) });
  }
  return lines.sort((a, b) => a.box.y0 - b.box.y0).map(L => L.items);
}
// an arrow head drawn as its own stroke, sitting on the right end of a long flat shaft
const flatBox = (b, lineH) => b.w > lineH * 0.7 && b.h < b.w * 0.4;
function arrowHead(a, b, lineH) {
  const [shaft, head] = flatBox(a, lineH) && !flatBox(b, lineH) ? [a, b] : flatBox(b, lineH) && !flatBox(a, lineH) ? [b, a] : [null, null];
  if (!shaft) return false;
  const ov = Math.min(shaft.x1, head.x1) - Math.max(shaft.x0, head.x0);
  return ov >= head.w * 0.15 && head.x0 > shaft.x0 + shaft.w * 0.4 && head.w < shaft.w * 0.6 && Math.abs(head.cy - shaft.cy) < lineH * 0.35;
}
function splitChars(items, lineH) {   // strokes of one line -> character groups (strokes that sit above each other)
  const floor = lineH * 0.2, pad = lineH * 0.08;
  const span = b => { let x0 = b.x0 - pad, x1 = b.x1 + pad; if (x1 - x0 < floor) { const c = (x0 + x1) / 2; x0 = c - floor / 2; x1 = c + floor / 2; } return [x0, x1]; };
  const groups = [];
  for (const it of [...items].sort((a, b) => a.box.x0 - b.box.x0)) {
    const [a0, a1] = span(it.box);
    let hit = null;
    for (let k = groups.length - 1; k >= Math.max(0, groups.length - 3); k--) {
      const [b0, b1] = span(groups[k].box);
      const ov = Math.min(a1, b1) - Math.max(a0, b0);
      const ratio = ov / Math.min(a1 - a0, b1 - b0), gb = groups[k].box;
      // parts of one character overlap up and down too, unless stacked squarely (=, i): a subscript tucked under a letter stays apart
      const vov = Math.min(gb.y1, it.box.y1) - Math.max(gb.y0, it.box.y0);
      if ((ratio >= 0.5 && (vov > -lineH * 0.05 || (ratio >= 0.85 && vov > -lineH * 0.4))) || arrowHead(gb, it.box, lineH)) { hit = groups[k]; break; }
    }
    if (hit) { hit.items.push(it); hit.box = union(hit.box, it.box); }
    else groups.push({ items: [it], box: it.box });
  }
  return groups;
}

// ------------------------------------------------------------ chemistry grammar
const COMMON = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Cr Mn Fe Co Ni Cu Zn Br Ag Sn I Ba Pt Au Hg Pb').split(' '));
const isUpper = c => c.length === 1 && c >= 'A' && c <= 'Z', isLower = c => c.length === 1 && c >= 'a' && c <= 'z', isDigit = c => c.length === 1 && c >= '0' && c <= '9';
const STATES = ['s', 'l', 'g', 'aq'];
/*
 * state: { m: mode, pend: uppercase letter waiting for a lowercase one, depth, st: state letters so far, digits: digits in the
 * current number, any: species has atoms, out: text, arrows: count }
 * modes: begin (start of a species), coef, grp (just after a group's "("), body (after an element / count / ")"), qd (charge digits), q (charge done),
 * st (inside "(aq)"), done (state or ↑/↓ written: only + or an arrow may follow)
 */
const START = { m: 'begin', pend: '', depth: 0, st: null, digits: 0, any: false, out: '', arrows: 0, el: false, sp: 0 };
// substances that turn up in school equations: a reading that spells one of them is more likely
const KNOWN = new Set(('H2O H2O2 CO2 CO O2 O3 H2 N2 Cl2 Br2 I2 F2 NH3 CH4 C2H6 C3H8 C4H10 C2H4 C2H2 C6H6 C6H12O6 C12H22O11 C8H18 CH3OH C2H5OH CH3COOH ' +
  'HCl HBr HI HF HNO3 H2SO4 H3PO4 H2CO3 H2S NaOH KOH Ca(OH)2 Mg(OH)2 Al(OH)3 Fe(OH)3 Fe(OH)2 Cu(OH)2 Ba(OH)2 NH4OH ' +
  'NaCl KCl CaCl2 MgCl2 AlCl3 FeCl3 FeCl2 CuCl2 ZnCl2 BaCl2 AgCl NH4Cl KI NaI PbI2 KBr NaBr AgBr AgI ' +
  'Na2SO4 K2SO4 CuSO4 ZnSO4 FeSO4 MgSO4 BaSO4 CaSO4 Al2(SO4)3 (NH4)2SO4 NaNO3 KNO3 AgNO3 Pb(NO3)2 Cu(NO3)2 Ca(NO3)2 NH4NO3 ' +
  'Na2CO3 NaHCO3 CaCO3 K2CO3 MgCO3 CuCO3 Na3PO4 Ca3(PO4)2 Mg3(PO4)2 K3PO4 KMnO4 K2Cr2O7 KClO3 NaClO ' +
  'Na2O K2O CaO MgO Al2O3 Fe2O3 Fe3O4 FeO CuO Cu2O ZnO SO2 SO3 NO NO2 N2O N2O5 P4O10 SiO2 MnO2 PbO ' +
  'Na K Li Ca Mg Al Fe Cu Zn Ag Au Pb Sn Hg C S P Si N2 NaH CaC2 FeS ZnS CuS Ag2O H3O OH').split(' '));
function closePend(s) {   // finish a waiting capital: it must be an element on its own
  if (!s.pend) return 0;
  if (!Mol.EL[s.pend]) return null;
  const c = 0.1 + (COMMON.has(s.pend) ? 0 : 0.35);
  s.pend = '';
  return c;
}
function speciesDone(s) { return (s.m === 'body' || s.m === 'q' || s.m === 'done') && s.depth === 0 && s.any; }
function speciesBonus(s) {   // the species just finished: known substance -> bonus
  const t = s.out.slice(s.sp).replace(/^\d+/, '').replace(/\((s|l|g|aq)\)|[↑↓]/g, '').replace(/\^.*$/, '');
  return KNOWN.has(t) ? -0.45 : 0;
}
/** every way to continue after writing ch (with size flags): [[state, extra cost], ...] */
function step(s0, ch, g) {
  const res = [];
  const take = (s, cost) => { res.push([s, cost]); };
  const copy = () => ({ ...s0 });
  if (isStatePiece(ch)) {   // "(aq)" written in one go, or "(aq" + ")"
    const [, open, w, close] = ch.match(STATE_PIECE);
    let s = null, c = 0;
    if (open && (s0.m === 'body' || s0.m === 'q') && s0.depth === 0 && s0.any && !s0.el) { s = copy(); c = closePend(s); if (c === null) s = null; }
    else if (!open && s0.st === '') { s = copy(); }
    if (s) {
      if (close) { s.out += '(' + w + ')'; s.st = null; s.m = 'done'; take(s, c - 0.3); }
      else { s.st = w; take(s, c - 0.1); }
    }
    return res;
  }
  if (s0.st !== null) {   // inside a state symbol "(aq)"
    const s = copy();
    if (ch === ')') { if (STATES.includes(s.st)) { s.out += '(' + s.st + ')'; s.st = null; s.m = 'done'; take(s, -0.3); } return res; }
    if (isLower(ch) && STATES.some(w => w.startsWith(s.st + ch))) { s.st += ch; take(s, 0); }
    return res;
  }
  if (isUpper(ch)) {
    const s = copy();
    if (!['begin', 'coef', 'body', 'grp'].includes(s.m) || s.el) return res;
    const c = closePend(s); if (c === null) return res;
    s.pend = ch; s.m = 'body'; s.any = true; s.digits = 0; s.out += ch;
    take(s, c + (g.small ? 0.5 : 0) + (g.raised ? 0.6 : 0));
    return res;
  }
  if (isLower(ch)) {
    const s = copy();
    if (ch === 'e' && s.m === 'begin') { s.out += 'e'; s.m = 'body'; s.any = true; s.el = true; take(s, 0.4); return res; }   // electron
    if (!s.pend || !Mol.EL[s.pend + ch]) return res;
    const sym = s.pend + ch;
    s.pend = ''; s.out += ch;
    take(s, (COMMON.has(sym) ? 0.1 : 0.45));
    return res;
  }
  if (isDigit(ch)) {
    if ((s0.m === 'body' || s0.m === 'qd') && s0.any && s0.depth === 0 && (g.raised || s0.m === 'qd') && ch !== '0' && ch !== '1' && s0.m !== 'qd') {
      const s = copy(), c = closePend(s);   // charge such as Fe³⁺
      if (c !== null) { s.m = 'qd'; s.out += '^' + ch; take(s, c + (g.raised ? 0 : 0.8)); }
    }
    if (s0.m === 'begin' || s0.m === 'coef') {   // coefficient
      const s = copy();
      if ((s.m === 'begin' && ch === '0') || s.digits >= 2) return res;
      s.m = 'coef'; s.digits++; s.out += ch;
      take(s, (g.small ? 0.5 : 0) + (g.raised ? 0.5 : 0) + (s.digits === 1 && ch === '1' ? 0.4 : 0) + (s.digits > 1 ? 0.5 : 0));
      return res;
    }
    if (s0.m === 'body' && !s0.el) {   // count after an element or ")"
      const s = copy(), c = closePend(s);
      if (c === null) return res;
      const first = !isDigit(s.out[s.out.length - 1]);
      if ((first && ch === '0') || (!first && s.digits >= 2)) return res;
      s.digits = first ? 1 : s.digits + 1; s.out += ch;
      take(s, c + (g.raised ? 0.8 : 0) + (g.big && !g.lowered ? 0.25 : 0) + (s.digits > 1 ? 0.35 : 0) + (first && ch === '1' ? 0.6 : 0));
    }
    return res;
  }
  if (ch.length > 1 && !'→⇌↑↓'.includes(ch)) {   // a learned joined-up word such as "H2O": its letters one by one
    let states = [[s0, 0]];
    for (const t of tokens(ch)) {
      const next = [];
      for (const [st, cst] of states) for (const [n, add] of step(st, t, {})) next.push([n, cst + add]);
      if (!next.length) return res;
      states = next.sort((a, b) => a[1] - b[1]).slice(0, 4);
    }
    return states;
  }
  switch (ch) {
    case '(': {
      if ((s0.m === 'body' || s0.m === 'q') && s0.depth === 0 && s0.any && !s0.el) {   // state symbol after a finished species, if lowercase follows
        const s = copy(), c = closePend(s);
        if (c !== null) { s.st = ''; take(s, c); }
      }
      if (['begin', 'coef', 'body', 'grp'].includes(s0.m) && !s0.el) {   // a group such as (PO4)
        const s = copy(), c = closePend(s);
        if (c !== null) { s.depth++; s.out += '('; s.m = 'grp'; take(s, c + 0.1); }
      }
      return res;
    }
    case ')': {
      if (s0.depth <= 0 || s0.m !== 'body') return res;
      const s = copy(), c = closePend(s);
      if (c === null) return res;
      s.depth--; s.out += ')'; s.digits = 0;
      take(s, c);
      return res;
    }
    case '+': case '-': {
      // a raised charge written above the state symbol that follows it: H2PO4⁻(aq)
      if (s0.m === 'done' && g.raised && /\((aq|l|s|g)\)$/.test(s0.out) && !/\^[^(]*\((aq|l|s|g)\)$/.test(s0.out)) {
        const s = copy(), st = s.out.match(/\((aq|l|s|g)\)$/)[0];
        s.out = s.out.slice(0, -st.length) + '^' + ch + st;
        take(s, 0.1);
      }
      if ((s0.m === 'body' || s0.m === 'qd') && s0.any && s0.depth === 0) {   // charge
        const s = copy(), c = closePend(s);
        if (c !== null) { s.out += s.m === 'qd' ? ch : '^' + ch; s.m = 'q'; take(s, c + (g.raised ? 0 : g.small ? 0.4 : 0.9)); }
      }
      if (ch === '+') {   // between species
        const s = copy(), c = closePend(s);
        if (c !== null && speciesDone(s)) { const o = s.out + ' + '; take({ ...START, out: o, sp: o.length, arrows: s.arrows }, c + speciesBonus(s) + (g.raised ? 0.9 : g.small ? 0.3 : 0)); }
      }
      return res;
    }
    case '→': case '⇌': case '=': {
      const s = copy(), c = closePend(s);
      if (c !== null && speciesDone(s)) { const o = s.out + (ch === '⇌' ? ' <=> ' : ' -> '); take({ ...START, out: o, sp: o.length, arrows: s.arrows + 1 }, c + speciesBonus(s) + (s.arrows ? 0.6 : 0)); }
      return res;
    }
    case '↑': case '↓': {
      const s = copy(), c = closePend(s);
      if (c !== null && speciesDone(s)) { s.out += ch; s.m = 'done'; take(s, c + 0.2); }
      return res;
    }
  }
  return res;
}
function finish(s) {
  if (s.st !== null) return null;
  const t = { ...s };
  const c = closePend(t);
  if (c === null || !speciesDone(t)) return null;
  return [t, c + speciesBonus(t)];
}

/**
 * best chemistry reading over a lattice: each slot is one written group, or two neighbours read as one
 * character (an H whose crossbar misses its right side). slots: (i, n) -> encoded group or null
 */
function decode(count, slot) {
  const beams = Array.from({ length: count + 1 }, () => []);
  beams[0] = [{ s: START, cost: 0, chars: [], spans: [] }];
  const prune = list => {
    list.sort((a, b) => a.cost - b.cost);
    const seen = new Set(), out = [];
    for (const n of list) {
      const k = n.s.out + '|' + n.s.m + n.s.pend + n.s.st + n.s.depth;
      if (seen.has(k)) continue;
      seen.add(k); out.push(n);
      if (out.length >= 100) break;
    }
    return out;
  };
  for (let i = 0; i < count; i++) {
    beams[i] = prune(beams[i]);
    for (const n of [1, 2]) {
      if (i + n > count) continue;
      const e = slot(i, n);
      if (!e) continue;
      for (const b of beams[i]) for (const c of e.cands) for (const [s, extra] of step(b.s, c.ch, e.flags))
        beams[i + n].push({ s, cost: b.cost + c.cost + extra + sizeCost(c.ch, e.flags) + (n > 1 ? e.mergeCost : 0), chars: b.chars.concat(c.ch), spans: b.spans.concat(n) });
    }
  }
  const done = [];
  for (const b of prune(beams[count])) { const r = finish(b.s); if (r) done.push({ text: r[0].out, chars: b.chars, spans: b.spans, cost: b.cost + r[1] }); }
  if (!done.length) return null;
  done.sort((a, b) => a.cost - b.cost);
  const best = done[0], seen = new Set();
  best.alts = done.filter(d => !seen.has(d.text) && seen.add(d.text)).slice(0, 6);   // other readings, best first
  return best;
}
function sizeCost(ch, f) {
  if (isStatePiece(ch) && ch.length >= 3 && f.narrow) return 1.2;   // "(aq)" in one go is wide
  if (isLower(ch) && f.big && 'aceomnoprsuvwxyz'.includes(ch)) return 0.35;
  if ('ckopsuvwxz'.includes(ch)) return 0.2;   // looks like its capital
  if (isUpper(ch) && f.small) return 0.3;
  return 0;
}

// ------------------------------------------------------------ main entry
/**
 * strokes: [{ pts: [[x,y], ...], ref }] (any units, y down)
 * returns one entry per written line: { text, chem, box, size, groups: [[ref...]], chars: [...] }
 */
function recognize(strokes, opts) {
  // a stroke is one polyline (pts); a pen-up gap inside it can be given as several (segs)
  const items = strokes.map(s => ({ s, segs: s.segs || (s.pts ? [s.pts] : []) })).filter(i => i.segs.some(g => g.length))
    .map(i => ({ ...i, box: boxOfPts([].concat(...i.segs)) }));
  if (!items.length) return [];
  const out = [];
  for (const lineItems of splitLines(items)) {
    const hs = lineItems.map(i => i.box.h);
    const lineH0 = Math.max(...hs);
    let groups = splitChars(lineItems, lineH0);
    // the height of a capital: the tall characters, ignoring wide flat ones (arrows, minus)
    const tall = groups.filter(g => g.box.h > g.box.w * 0.6).map(g => g.box.h).sort((a, b) => b - a);
    const ref0 = tall.length ? tall[Math.min(tall.length - 1, Math.floor(tall.length * 0.25))] : lineH0;
    // read the line with a given capital height
    const attempt = ref => {
      const groups = splitChars(lineItems, ref);
      const caps = groups.filter(g => g.box.h >= ref * 0.75 && g.box.h > g.box.w * 0.6);
      const mid = caps.length ? median(caps.map(g => g.box.cy)) : median(groups.map(g => g.box.cy));
      const top = caps.length ? median(caps.map(g => g.box.y0)) : mid - ref / 2;
      const encode = g => {
        const rel = g.box.h / ref, wide = g.box.w > ref * 0.9 && g.box.h < g.box.w * 0.6;
        const flags = {
          small: rel < 0.62 && !wide,
          big: rel >= 0.72,
          raised: rel < 0.75 && g.box.cy < mid - ref * 0.18 && g.box.y0 < top + ref * 0.2,
          lowered: rel < 0.75 && g.box.cy > mid + ref * 0.1,
          narrow: g.box.w < ref * 0.5,
        };
        let cands = classify([].concat(...g.items.map(i => i.segs)));
        // long flat marks: only an arrow / equals / minus
        if (wide && g.box.w > ref * 1.3) cands = cands.filter(c => '→⇌=-'.includes(c.ch) || isStatePiece(c.ch)).concat(cands.length ? [] : [{ ch: '→', cost: 1 }]);
        return { g, flags, cands };
      };
      const cache = new Map();
      const slot = (i, n) => {
        const k = i + ':' + n;
        if (cache.has(k)) return cache.get(k);
        let e = null;
        if (n === 1) e = encode(groups[i]);
        else {
          const a = groups[i], b = groups[i + 1];
          const gap = b.box.x0 - a.box.x1, w = Math.max(a.box.x1, b.box.x1) - a.box.x0;
          if (gap < ref * 0.22 && w < ref * 1.25 && Math.min(a.box.h, b.box.h) > ref * 0.4) {
            e = encode({ items: a.items.concat(b.items), box: union(a.box, b.box) });
            e.cands = e.cands.filter(c => /[A-Za-z]/.test(c.ch));   // only letters come apart (an H whose bar misses)
            e.mergeCost = Math.max(0, gap) / ref * 1.5 - 0.15;   // the closer the two parts, the likelier one character
          }
        }
        cache.set(k, e);
        return e;
      };
      let res = null;
      try { res = decode(groups.length, slot); } catch { res = null; }
      return { ref, groups, slot, res, top };
    };
    // the capital height is the second tallest when there are a few tall characters (one may be written big);
    // with a single capital (Fe³⁺, Mg²⁺) that would be a small letter, so the tallest is tried too and the
    // reading that fits better wins
    let A = attempt(ref0);
    if (tall.length > 1 && tall.length <= 5 && tall[0] > ref0 * 1.3) {
      const B = attempt(tall[0]);
      if (B.res && (!A.res || B.res.cost < A.res.cost)) A = B;
    }
    const { ref, slot, res, top } = A;
    groups = A.groups;
    const box = groups.reduce((b, g) => union(b, g.box), groups[0].box);
    if (opts && opts.debug) out.debug = (out.debug || []).concat([groups.map((g, i) => slot(i, 1))]);
    if (res) {
      let i = 0;
      const gs = res.spans.map(n => { const ids = groups.slice(i, i + n).flatMap(g => g.items.map(it => it.s.ref)); i += n; return ids; });
      out.push({ text: res.text, chem: true, chars: res.chars, groups: gs, box, capH: ref, top, alts: res.alts.map(a => ({ text: a.text, cost: a.cost })) });
    } else {
      // not chemistry: best shape per character, with spaces where the gaps are wide
      const enc = groups.map((g, i) => slot(i, 1));
      let t = '';
      enc.forEach((e, i) => { if (i && e.g.box.x0 - enc[i - 1].g.box.x1 > ref * 0.45) t += ' '; t += e.cands.length ? e.cands[0].ch : '?'; });
      out.push({ text: t, chem: false, chars: enc.map(e => e.cands.length ? e.cands[0].ch : '?'), groups: enc.map(e => e.g.items.map(i => i.s.ref)), box, capH: ref, top });
    }
  }
  return out;
}

/** the strokes split into characters, left to right, line after line: [[ref...] per character] */
function split(strokes) {
  const items = strokes.map(s => ({ s, segs: s.segs || (s.pts ? [s.pts] : []) })).filter(i => i.segs.some(g => g.length))
    .map(i => ({ ...i, box: boxOfPts([].concat(...i.segs)) }));
  if (!items.length) return [];
  const out = [];
  for (const lineItems of splitLines(items)) {
    const lineH0 = Math.max(...lineItems.map(i => i.box.h));
    const tall = splitChars(lineItems, lineH0).filter(g => g.box.h > g.box.w * 0.6).map(g => g.box.h).sort((a, b) => b - a);
    const ref = tall.length ? tall[Math.min(tall.length - 1, Math.floor(tall.length * 0.25))] : lineH0;
    for (const g of splitChars(lineItems, ref)) out.push(g.items.map(i => i.s.ref));
  }
  return out;
}
/** "2H2O(l) -> ..." as one token per written character: ['2','H','2','O','(','l',')','→', ...] */
function tokens(text, wholeStates) {
  if (wholeStates) {   // ['N','a','Cl'...] with '(aq)' as one token
    const out = [];
    for (const part of String(text).split(/(\((?:aq|l|s|g)\))/)) { if (STATE_WORDS.has(part)) out.push(part); else if (part) out.push(...tokens(part)); }
    return out;
  }
  const t = String(text).replace(/<=>|⇌/g, '⇌').replace(/->|⟶/g, '→').replace(/[\s^]/g, '')
    .replace(/[₀-₉]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x2080 + 48))
    .replace(/[⁰¹²³⁴-⁹]/g, c => '0123456789'['⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)]).replace(/⁺/g, '+').replace(/[⁻−]/g, '-');
  return [...t];
}
/**
 * learn from a correction: groups = strokes of each written character ([[ [x,y]... ]...] per group),
 * oldChars / newChars one per group. Returns how many samples were added.
 */
function learn(groups, oldChars, newChars, max = 12, all = false) {
  if (!groups || groups.length !== newChars.length) return 0;
  let n = 0;
  groups.forEach((strokes, i) => {
    const ch = newChars[i];
    if (!ch || (!all && ch === oldChars[i])) return;
    const key = CASE_PAIRS.has(ch.toUpperCase()) || ch === 'o' ? ch.toUpperCase() : ch;
    const list = userRaw[key] || (userRaw[key] = []);
    list.push(strokes.map(s => s.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])));
    if (list.length > max) list.shift();
    n++;
  });
  if (n) setSamples(userRaw);
  return n;
}

// ------------------------------------------------------------ math (recognizeMath): fractions, powers, roots, units
const MATH_ONE = new Set('0123456789+-=()[]?/√π<>!'.split(''));
const UNIT_WORDS = new Set(('m cm mm km nm um in ft yd mi g kg mg lb oz s ms min h hr day yr K mol mmol A mA L mL ml dL M mM Pa kPa MPa bar atm mmHg torr psi ' +
  '°C °F J kJ cal kcal eV N kN W kW C V mV Hz rad sin cos tan log ln exp sqrt abs pi in to pH pOH Ka Kb Kw Kc Kp Ksp Ea mph').split(' '));
const isLetter = c => c.length === 1 && /[A-Za-zπ°]/.test(c);
function closedLoop(pts, b) {   // a small ring: ends meet
  if (!pts || pts.length < 5) return false;
  const [x0, y0] = pts[0], [x1, y1] = pts[pts.length - 1];
  return Math.hypot(x1 - x0, y1 - y0) < Math.max(b.w, b.h) * 0.45;
}
/**
 * strokes: [{ pts | segs, ref }] -> [{ text, box, capH, top, groups: [[ref...]], chars }] one per written line,
 * with text such as "5cm×(1m)/(100cm)=" or "x^(2)+2x" (BoardMath reads it)
 */
function recognizeMath(strokes) {
  const items = strokes.map(s => ({ s, segs: s.segs || (s.pts ? [s.pts] : []) })).filter(i => i.segs.some(g => g.length))
    .map(i => ({ ...i, box: boxOfPts([].concat(...i.segs)) }));
  if (!items.length) return [];
  const H = charHeight(items);
  // tall ( ) around a fraction: one bracket each, kept out of fractions and away from what is beside them
  // (only one that spans a fraction beside it: otherwise it is an ordinary character)
  let top = null;
  const cand = items.filter(i => (i.brk = tallBracket(i, H)));
  if (cand.length) {
    const fr = structure(items.filter(i => !i.brk), H).filter(i => i.comp === 'frac');
    const keep = cand.filter(c => fr.some(f => Math.min(c.box.y1, f.box.y1) - Math.max(c.box.y0, f.box.y0) > f.box.h * 0.7 &&
      Math.max(f.box.x0 - c.box.x1, c.box.x0 - f.box.x1) < H * 1.5));
    for (const c of cand) if (!keep.includes(c)) c.brk = null;
    if (keep.length) top = structure(items.filter(i => !i.brk), H).concat(keep);
  }
  if (!top) top = structure(items, H);   // fractions and roots become one tall item each
  return mathLines(top, H).map(lineItems => readMathLine(lineItems, H)).filter(Boolean);
}
function tallBracket(it, H) {
  const b = it.box;
  if (it.segs.length !== 1 || b.h < H * 1.5 || b.w > b.h * 0.45 || b.w < b.h * 0.06) return null;
  const pts = it.segs[0], a = pts[0], z = pts[pts.length - 1];
  if (Math.abs(a[1] - z[1]) < b.h * 0.7) return null;   // ends at the top and the bottom
  const dir = Math.sign(z[1] - a[1]);   // and goes steadily from one to the other
  let back = 0; for (let k = 1; k < pts.length; k++) back += Math.max(0, -(pts[k][1] - pts[k - 1][1]) * dir);
  if (back > b.h * 0.1) return null;
  const midY = (b.y0 + b.y1) / 2;
  let m = pts[0]; for (const p of pts) if (Math.abs(p[1] - midY) < Math.abs(m[1] - midY)) m = p;
  const bulge = m[0] - (a[0] + z[0]) / 2;   // the middle bows out to the left: (
  return bulge < -b.w * 0.3 ? '(' : bulge > b.w * 0.3 ? ')' : null;
}
/** lines of math: rows of writing that overlap up and down (powers sit half above the line) */
function mathLines(items, H) {
  const core = i => (i.comp === 'frac' || i.brk ? [i.box.cy - H * 0.4, i.box.cy + H * 0.4] : [Math.min(i.box.y0, i.box.cy - H * 0.15), Math.max(i.box.y1, i.box.cy + H * 0.15)]);
  const rows = [];
  for (const it of [...items].sort((a, b) => core(a)[0] - core(b)[0])) {
    const [a0, a1] = core(it);
    const row = rows.find(r => Math.min(r.y1, a1) - Math.max(r.y0, a0) > Math.min(H * 0.12, (a1 - a0) * 0.3));
    if (row) { row.items.push(it); row.y0 = Math.min(row.y0, a0); row.y1 = Math.max(row.y1, a1); }
    else rows.push({ items: [it], y0: a0, y1: a1 });
  }
  // rows that came to overlap after growing join up
  for (let k = rows.length - 1; k > 0; k--) {
    const r = rows[k], p = rows.find((q, j) => j < k && Math.min(q.y1, r.y1) - Math.max(q.y0, r.y0) > H * 0.25);
    if (p) { p.items.push(...r.items); p.y0 = Math.min(p.y0, r.y0); p.y1 = Math.max(p.y1, r.y1); rows.splice(k, 1); }
  }
  return rows.sort((a, b) => a.y0 - b.y0).map(r => r.items);
}
function charHeight(items) {
  const hs = items.filter(i => i.box.h > i.box.w * 0.35).map(i => i.box.h);
  return median(hs.length ? hs : items.map(i => Math.max(i.box.h, i.box.w))) || 1;
}
const isFlat = (b, H) => b.h < Math.max(b.w * 0.22, H * 0.12) && b.w > H * 0.35;
const tiny = (b, H) => b.w < H * 0.22 && b.h < H * 0.22;
/** find fraction bars and root signs, read what is inside them, and put one item in their place */
function structure(items, H) {
  let list = items.slice();
  // fraction bars, widest first (the main bar of a fraction inside a fraction is the widest)
  const bars = list.filter(i => isFlat(i.box, H)).sort((a, b) => b.box.w - a.box.w);
  for (const bar of bars) {
    if (!list.includes(bar)) continue;
    const b = bar.box, inSpan = i => i.box.cx > b.x0 - H * 0.1 && i.box.cx < b.x1 + H * 0.1 && i.box.x0 > b.x0 - H * 0.45 && i.box.x1 < b.x1 + H * 0.45;
    // a stroke through the bar makes it a + (or t, ≠), not a fraction
    if (list.some(i => i !== bar && i.box.y0 < b.cy - H * 0.08 && i.box.y1 > b.cy + H * 0.08 && i.box.cx > b.x0 && i.box.cx < b.x1)) continue;
    const vgap = (p, q) => Math.max(0, p.y0 - q.y1, q.y0 - p.y1);
    const grab = above => {
      const got = [];
      for (let changed = true; changed;) {
        changed = false;
        for (const i of list) {
          if (i === bar || got.includes(i) || !inSpan(i)) continue;
          if (above ? i.box.y1 > b.cy + H * 0.1 : i.box.y0 < b.cy - H * 0.1) continue;
          const near = Math.min(vgap(i.box, b), ...got.map(g => vgap(i.box, g.box)));
          if (near < H * 0.7) { got.push(i); changed = true; }
        }
      }
      return got;
    };
    const up = grab(true), dn = grab(false);
    if (!up.length || !dn.length) continue;
    // ÷ is a dash with a dot above and below; = is two dashes
    const junk = g => g.every(i => tiny(i.box, H) || isFlat(i.box, H));
    if (junk(up) || junk(dn)) continue;
    if ((up.length === 1 && isFlat(up[0].box, H) && Math.abs(up[0].box.w - b.w) < b.w * 0.5) || (dn.length === 1 && isFlat(dn[0].box, H) && Math.abs(dn[0].box.w - b.w) < b.w * 0.5)) continue;
    const num = readMathSub(up, H), den = readMathSub(dn, H);
    if (!num || !den) continue;
    const parts = [bar, ...up, ...dn];
    const box = parts.reduce((x, i) => union(x, i.box), b);
    const comp = { comp: 'frac', text: '(' + num.text + ')/(' + den.text + ')', box: { ...box, cy: b.cy }, parts, kids: [num, den], segs: [], s: { ref: null },
      leaves: shiftLeaves(num.leaves, 1).concat(shiftLeaves(den.leaves, num.text.length + 4)) };
    list = list.filter(i => !parts.includes(i)).concat([comp]);
  }
  // root signs: one stroke, a tick at the lower left and a long flat roof ending at the top right
  for (const r of list.slice().sort((a, b) => b.box.w - a.box.w)) {
    if (r.comp || !list.includes(r) || r.box.w < H * 0.8 || r.box.h < H * 0.6 || r.segs.length !== 1) continue;
    const pts = r.segs[0], b = r.box, end = pts[pts.length - 1], start = pts[0];
    if (end[1] > b.y0 + b.h * 0.2 || end[0] < b.x1 - b.w * 0.1 || start[0] > b.x0 + b.w * 0.3 || start[1] < b.y0 + b.h * 0.3) continue;
    const roof = pts.filter(p => p[1] < b.y0 + b.h * 0.2);
    const roofX = Math.min(...roof.map(p => p[0]));
    const low = pts.reduce((m, p) => (p[1] > m[1] ? p : m), pts[0]);
    if (b.x1 - roofX < b.w * 0.45 || low[0] > roofX || low[1] < b.y1 - b.h * 0.15) continue;
    const inside = list.filter(i => i !== r && i.box.x0 > low[0] - H * 0.1 && i.box.x1 < b.x1 + H * 0.3 && i.box.y0 > b.y0 - H * 0.2 && i.box.y1 < b.y1 + H * 0.3);
    if (!inside.length) continue;
    const inner = readMathSub(inside, H);
    if (!inner) continue;
    const parts = [r, ...inside];
    const comp = { comp: 'sqrt', text: '√(' + inner.text + ')', box: parts.reduce((x, i) => union(x, i.box), b), parts, kids: [inner], segs: [], s: { ref: null },
      leaves: shiftLeaves(inner.leaves, 2).concat([{ pos: 0, ch: '√', refs: [r.s.ref] }]) };
    list = list.filter(i => !parts.includes(i)).concat([comp]);
  }
  return list;
}
const shiftLeaves = (l, d) => (l || []).map(x => ({ ...x, pos: x.pos + d }));
function readMathSub(items, H) {   // a numerator, denominator or what is under a root: one line
  return readMathLine(structure(items, H), H);
}
/** one line of math: characters, raised powers, small lowered subscripts, then the best reading */
function readMathLine(lineItems, H) {
  if (!lineItems.length) return null;
  const plain = lineItems.filter(i => !i.comp && !i.brk), comps = lineItems.filter(i => i.comp), brks = lineItems.filter(i => i.brk);
  const g0 = splitChars(plain, H);
  const tallG = g0.filter(g => g.box.h > g.box.w * 0.6).map(g => g.box.h).sort((a, b) => b - a);
  // the height of a capital or digit (lines of units are mostly small letters, so not the median);
  // the tallest may be written big, so the next try is a little lower, and the reading that fits better wins
  const tries = tallG.length ? [tallG[0]] : [H];
  const alt = tallG[Math.floor(tallG.length * 0.25)];
  if (alt && alt < tries[0] * 0.85) tries.push(alt);
  let best = null;
  for (const ref of tries) { const r = readMathAt(plain, comps, ref, brks); if (r && (!best || r.cost < best.cost)) best = r; }
  return best;
}
function readMathAt(plain, comps, ref, brks = []) {
  const groups = splitChars(plain, ref).concat(comps.map(c => ({ items: [c], box: c.box, comp: c })), brks.map(i => ({ items: [i], box: i.box, brk: i.brk })));
  groups.sort((a, b) => a.box.x0 - b.box.x0);
  // the base line: the bottom of the ordinary characters; the middle of a capital above it
  let ordinary = groups.filter(g => !g.comp && !g.brk && g.box.h >= ref * 0.7 && !isFlat(g.box, ref));
  if (!ordinary.length) ordinary = groups.filter(g => !g.comp && !g.brk && g.box.h >= ref * 0.45 && !isFlat(g.box, ref));
  const base = ordinary.length ? median(ordinary.map(g => g.box.y1)) : median(groups.map(g => g.box.cy)) + ref / 2;
  const mid = base - ref / 2;
  const encode = (g, k, k2) => {
    const b = g.box;
    if (g.comp) return { cands: [{ ch: g.comp.text, cost: 0 }], comp: true, leaves: g.comp.leaves || [], pos: 0, box: b };
    if (g.brk) return { cands: [{ ch: g.brk, cost: 0 }], pos: 0, posOp: 0, box: b };
    const strokes = [].concat(...g.items.map(i => i.segs));
    const rel = b.h / ref;
    let pos = 0;
    // = - + × sit in the middle of the line: only one high up is in a power
    // a short dash (a minus, maybe in a power): not a dot, however small
    const dash = b.w > Math.max(b.h * 2.5, ref * 0.1) && b.w < ref * 0.8 && b.h < ref * 0.2 && g.items.length === 1;
    const posOp = k > 0 && (dash ? b.cy < base - ref * 0.72 : !tiny(b, ref) && rel < 0.8 && b.cy < base - ref * 0.85) ? 1 : 0;
    if (k > 0 && !tiny(b, ref) && rel < 0.8 && b.y1 < base - ref * 0.4 && b.y0 < base - ref * 0.85) pos = 1;   // raised: a power
    else if (k > 0 && !tiny(b, ref) && rel < 0.7 && b.y1 > base + ref * 0.15 && b.y0 > base - ref * 0.6) pos = -1;   // dropped: a subscript
    let cands;
    const ring = g.items.length === 1 && rel < 0.4 && b.w < ref * 0.4 && b.cy < base - ref * 0.6 && closedLoop(g.items[0].segs[0], b);
    if (ring) cands = [{ ch: '°', cost: -0.2 }, { ch: 'o', cost: 0.4 }, { ch: '0', cost: 0.6 }];
    else if (dash && !isFlat(b, ref)) cands = [{ ch: '-', cost: 0 }, { ch: '.', cost: 1 }];
    else if (tiny(b, ref)) cands = b.cy < base - ref * 0.25 ? [{ ch: '·', cost: b.cy < mid - ref * 0.3 ? 1 : 0.2 }, { ch: '.', cost: 0.8 }] : [{ ch: '.', cost: 0 }];
    else {
      cands = classify(strokes).map(c => ({ ch: c.ch, cost: c.cost }));
      const n = g.items.length;
      // the shape alone: flat marks, slashes, ÷
      if (n === 1 && isFlat(b, ref)) cands = [{ ch: '-', cost: 0 }];
      else if (n === 2 && g.items.every(i => isFlat(i.box, ref * 0.6))) cands = [{ ch: '=', cost: 0 }];
      else if (n === 3 && g.items.filter(i => tiny(i.box, ref)).length === 2 && g.items.some(i => isFlat(i.box, ref * 0.6))) {
        const dash = g.items.find(i => isFlat(i.box, ref * 0.6)), dots = g.items.filter(i => i !== dash);
        if (dots.some(d => d.box.cy < dash.box.cy) && dots.some(d => d.box.cy > dash.box.cy)) cands = [{ ch: '÷', cost: 0 }];
        else cands = [{ ch: '=', cost: 0.3 }];
      }
      // a dot over a short upright stroke: i (or j)
      const dot = n === 2 && g.items.find(i => tiny(i.box, ref)), stem = dot && g.items.find(i => i !== dot);
      if (dot && stem.box.h > ref * 0.35 && stem.box.h < ref * 0.8 && stem.box.w < stem.box.h * 0.7 && dot.box.y1 < stem.box.y0 + ref * 0.05) cands.unshift({ ch: 'i', cost: -0.3 }, { ch: 'j', cost: 0.3 });
      else if (n === 1 && b.h > ref * 0.5 && b.w > b.h * 0.4 && b.w < b.h * 0.9 && straight(g.items[0].segs[0], b) && g.items[0].segs[0][0][0] > g.items[0].segs[0][g.items[0].segs[0].length - 1][0] === (g.items[0].segs[0][0][1] < g.items[0].segs[0][g.items[0].segs[0].length - 1][1])) cands.unshift({ ch: '/', cost: -0.2 });
      cands = cands.filter(c => c.ch.length === 1 && (MATH_ONE.has(c.ch) || isLetter(c.ch) || c.ch === '÷' || c.ch === '·'));
      // x: a letter, or × between two things
      const xs = cands.find(c => c.ch === 'x' || c.ch === 'X');
      if (xs) {
        const gl = k > 0 ? b.x0 - groups[k - 1].box.x1 : 0, gr = k2 < groups.length - 1 ? groups[k2 + 1].box.x0 - b.x1 : 0;
        const spaced = gl > ref * 0.2 && gr > ref * 0.2;
        cands.push({ ch: '×', cost: xs.cost + (spaced && rel < 0.85 ? -0.3 : spaced ? 0 : 0.6) });
      }
      // case by size
      cands = cands.map(c => isLetter(c.ch) && c.ch !== 'π' && c.ch !== '°' ? { ch: c.ch, cost: c.cost + (/[a-z]/.test(c.ch) ? (rel > 0.85 && 'acemnorsuvwxzij'.includes(c.ch) ? 0.5 : 0) : (rel < 0.7 && (CASE_PAIRS.has(c.ch) || c.ch === 'O') ? 0.4 : 0)) } : c);
      const seen = new Set(); cands = cands.sort((a, c) => a.cost - c.cost).filter(c => !seen.has(c.ch) && seen.add(c.ch)).slice(0, 8);
      if (!cands.length) cands = [{ ch: '?', cost: 3 }];
    }
    // letters and digits stand on the line (unless raised or dropped): one floating above it is likely a piece of something
    if (pos === 0) { const off = (base - b.y1) / ref - 0.3; if (off > 0) cands = cands.map(c => /[A-Za-z0-9]/.test(c.ch) ? { ch: c.ch, cost: c.cost + off * 3 } : c); }
    return { cands, pos, posOp, box: b };
  };
  const cache = new Map();
  const slot = (i, n) => {
    const key = i + ':' + n;
    if (cache.has(key)) return cache.get(key);
    let e = null;
    if (n === 1) e = encode(groups[i], i, i);
    if (e && i > 0) e.sp = groups[i].box.x0 - groups[i - 1].box.x1 > ref * 0.4;
    else {
      const gs = groups.slice(i, i + n);
      if (!gs.some(g => g.comp || g.brk)) {
        const box = gs.reduce((x, g) => union(x, g.box), gs[0].box);
        let gap = 0; for (let j = 1; j < n; j++) gap = Math.max(gap, gs[j].box.x0 - gs[j - 1].box.x1);
        if (gap < ref * 0.25 && box.w < ref * 1.3) {
          e = encode({ items: [].concat(...gs.map(g => g.items)), box }, i, i + n - 1);
          e.sp = i > 0 && groups[i].box.x0 - groups[i - 1].box.x1 > ref * 0.4;
          e.cands = e.cands.filter(c => !'.·-'.includes(c.ch));
          e.merge = Math.max(0, gap) / ref * 1.5 - 0.1 + (n - 2) * 0.2;
        }
      }
    }
    cache.set(key, e);
    return e;
  };
  const best = decodeMath(groups.length, slot);
  if (!best) return null;
  const box = groups.reduce((x, g) => union(x, g.box), groups[0].box);
  const refsOf = g => g.comp ? allRefs(g.comp) : g.items.map(i => i.s.ref);
  let j = 0;
  const gs = best.spans.map(n => { const ids = groups.slice(j, j + n).flatMap(refsOf); j += n; return ids; });
  // every character read, where it is in the text and which strokes made it (fixes teach the reader)
  const leaves = best.lv.map(l => (l.refs ? l : { pos: l.pos, ch: l.ch, refs: groups.slice(l.gi, l.gi + l.gn).flatMap(refsOf) }));
  return { text: best.text, math: true, chars: best.chars, groups: gs, leaves, box, capH: ref, top: box.y0, alts: best.alts, cost: best.cost };
}
function straight(pts, b) {   // a stroke that is nearly a straight line
  if (!pts || pts.length < 2) return false;
  const [x0, y0] = pts[0], [x1, y1] = pts[pts.length - 1], L = Math.hypot(x1 - x0, y1 - y0);
  if (L < Math.hypot(b.w, b.h) * 0.85) return false;
  return pts.every(([x, y]) => Math.abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / L < L * 0.1);
}
function allRefs(c) { return c.parts.flatMap(p => (p.comp ? allRefs(p) : [p.s.ref])); }
/** pick the reading: numbers, names (units first), operators in sensible places, brackets that close */
const LOOKALIKE = new Set('lIOoSsZzgqBbG'.split(''));
const M_OP = new Set(['+', '-', '×', '÷', '/', '·', '=', '<', '>']);
function wordCost(w) {
  if (!w) return 0;
  if (w.length === 1) return 'lIOoZz'.includes(w) ? 0.5 : 0;   // a lone l or O is far likelier 1 or 0
  if (UNIT_WORDS.has(w)) return -0.35;
  if (LOOKALIKE.has(w[0]) && UNIT_WORDS.has(w.slice(1))) return 0.5;   // lm: 1m
  if ([...w].every(c => LOOKALIKE.has(c))) return 0.4 * w.length;   // lo, Ol: digits
  // a known word inside (5kg, PV, nRT): letters side by side are fine, a known word likelier;
  // l, I, O and o mixed in with other letters (xlO, OOIx) are most likely 1s and 0s
  const look = [...w].filter(c => 'lIOo'.includes(c)).length;
  return 0.15 * (w.length - 1) + (look >= 2 ? 0.3 * look : 0);
}
function mathStep(b, sl, c) {
  let t = b.text, cost = b.cost + c.cost, last = b.last, word = b.word, depth = b.depth, pos = b.pos;
  if (sl.sp && word) { cost += wordCost(word); word = ''; t += ' '; }
  const isOp = !sl.comp && M_OP.has(c.ch);
  const want = isOp || c.ch === '°' ? sl.posOp || 0 : sl.pos === -1 && 'gjpqy'.includes(c.ch) ? 0 : sl.pos;   // a tail below the line is not a subscript
  if (want !== sl.pos && !isOp) cost -= 0.2;
  if (want !== pos) {
    if (pos === 1) { t += ')'; cost += wordCost(word); word = ''; if (last === 'open') cost += 2; }
    if (want === 1) { if (last === 'start' || M_OP.has(last) || last === 'open') cost += 1.2; t += '^('; cost += wordCost(word); word = ''; last = 'open'; }
    if (want === -1) { if (/[A-Za-z]$/.test(t)) t += '_'; else cost += 0.6; }
    pos = want;
  }
  const ch = c.ch;
  const kind = sl.comp ? 'val' : /\d/.test(ch) ? 'dig' : isLetter(ch) ? 'let' : ch === '.' ? 'dot' : ch === '(' || ch === '[' ? 'open' : ch === ')' || ch === ']' ? 'close' : ch === '√' ? 'root' : ch === '?' ? 'q' : ch === '!' ? 'bang' : 'op';
  if (kind !== 'let' && word) { cost += wordCost(word); word = ''; }
  if (kind === 'op') {
    if (ch === '=') { if (last === 'start' || last === 'open') cost += 2; }
    else if (ch === '-') { if (last === '-' ) cost += 1; }
    else if (last === 'start' || last === 'open' || M_OP.has(last)) cost += 1.5;
    if (M_OP.has(last) && ch !== '-' ) cost += 1;
    t += ch; last = ch;
  } else if (kind === 'dot') { if (last !== 'dig' && last !== 'start' && !M_OP.has(last)) cost += 1; t += '.'; last = 'dot'; }
  else if (kind === 'q') { if (last !== '=') cost += 2; t += '?'; last = 'q'; }
  else if (kind === 'open') { depth++; t += '('; last = 'open'; }
  else if (kind === 'close') { if (depth <= 0) cost += 2; else depth--; if (M_OP.has(last) || last === 'open') cost += 1; t += ')'; last = 'close'; }
  else if (kind === 'bang') { if (!['dig', 'close', 'let'].includes(last)) cost += 1.5; t += '!'; last = 'bang'; }
  else if (kind === 'root') { t += '√'; last = 'open'; }
  else if (kind === 'dig') { if (last === 'q') cost += 1; if (ch === '0' && pos === 0 && /[A-Z]$/.test(t)) cost += 0.3; if (last === 'let' && LOOKALIKE.has(b.text.slice(-1))) cost += 0.4; if (last === 'let' && /\d[xX]$/.test(b.text)) cost += 1; if (last === 'let' && /(^|[^A-Za-z])[lIOoSsZzgqBbG][xX]$/.test(b.text)) cost += 0.8; t += ch; last = 'dig'; }
  else if (kind === 'let') {
    if (last === 'q') cost += 1; if (last === 'dot') cost += 1;
    if (LOOKALIKE.has(ch) && (last === 'dig' || last === 'dot' || (last === '=' && !b.word))) cost += 0.4;
    if (LOOKALIKE.has(ch) && /\d[xX]$/.test(b.text)) cost += 0.8;   // 2xS: 2 × 5
    word += ch; t += ch; last = 'let';
  }
  else { if (last === 'dig' || last === 'let') cost += 0.2; t += ch; last = 'close'; }   // a fraction or root, read already
  return { text: t, cost, last, word, depth, pos };
}
function decodeMath(count, slot) {
  const beams = Array.from({ length: count + 1 }, () => []);
  beams[0] = [{ text: '', cost: 0, chars: [], spans: [], lv: [], last: 'start', word: '', depth: 0, pos: 0 }];
  const prune = list => {
    list.sort((a, b) => a.cost - b.cost);
    const seen = new Set(), out = [];
    for (const n of list) { const k = n.text + '|' + n.pos + n.word; if (seen.has(k)) continue; seen.add(k); out.push(n); if (out.length >= 80) break; }
    return out;
  };
  for (let i = 0; i < count; i++) {
    beams[i] = prune(beams[i]);
    for (const n of [1, 2, 3]) {
      if (i + n > count) continue;
      const sl = slot(i, n);
      if (!sl) continue;
      for (const b of beams[i]) for (const c of sl.cands) {
        const nb = mathStep(b, sl, c);
        nb.cost += sl.merge || 0;
        nb.chars = b.chars.concat(sl.comp ? ['▢'] : [c.ch]); nb.spans = b.spans.concat(n);
        nb.lv = b.lv.concat(sl.comp ? shiftLeaves(sl.leaves, nb.text.length - c.ch.length) : [{ pos: nb.text.length - 1, ch: c.ch, gi: i, gn: n }]);
        beams[i + n].push(nb);
      }
    }
  }
  const M = typeof window !== 'undefined' && window.BoardMath;
  const done = prune(beams[count]).slice(0, 40).map(b => {
    let t = b.text, cost = b.cost + wordCost(b.word);
    if (b.pos === 1) t += ')';
    if (b.depth > 0) { cost += 1.5 * b.depth; t += ')'.repeat(b.depth); }
    if (M_OP.has(b.last) && b.last !== '=') cost += 1.2;
    if (/\d[xX]\s?10\^/.test(t)) cost += 1.2;   // 3x10^5 is a number in scientific form, not the letter x
    // a reading BoardMath understands is far likelier
    if (M) { try { for (const part of t.split('=').filter(x => x.trim() && !/^\s*\?/.test(x))) M.parse(part.replace(/\?/g, '')); } catch (e) { cost += 1.5; } }
    return { text: t, cost, chars: b.chars, spans: b.spans, lv: b.lv };
  }).sort((a, b) => a.cost - b.cost);
  if (!done.length) return null;
  const seen = new Set();
  done[0].alts = done.filter(d => !seen.has(d.text) && seen.add(d.text)).slice(0, 6).map(d => ({ text: d.text, cost: d.cost }));
  return done[0];
}

window.BoardInk = { recognize, recognizeMath, split, learn, tokens, samples, setSamples, setBias, classify, useNet, GLYPHS, SEED, _test: { step, finish, START, sizeCost, decodeMath, structure } };
})();
