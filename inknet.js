/* Board — a small neural network that reads one handwritten character (inknet.js)
 *
 *  features: the strokes are drawn into a 16×16 picture (ink), plus four 8×8 pictures of the
 *            stroke directions ( — / | \ ), the proportions and the number of strokes
 *  network:  features → 128 ReLU units → one score per character (softmax)
 *  training: tools/train-inknet.js trains it on random scribbles made from the stroke templates
 *            and real handwriting (slanted, stretched, wobbly, strokes joined or lifted…);
 *            the training page (train.html) fine-tunes it on the user's own writing in the browser
 * Exposes window.BoardInkNet = { features, synth, Net, rng, load, predict, ready, net, setNet, KEY }.
 * Also works under Node (module.exports) for the training tool.
 */
(() => {
'use strict';
const root = typeof window !== 'undefined' ? window : globalThis;
const G = 16, D = 8;                       // ink picture, direction pictures
const F = G * G + 4 * D * D + 6;           // input size
const KEY = 'board_inknet_v1';             // the user's fine-tuned network (localStorage)

// ------------------------------------------------------------ random numbers (seeded, for repeatable training)
function rng(seed) {
  let s = (seed >>> 0) || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  r.n = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  r.pick = a => a[Math.floor(r() * a.length)];
  return r;
}

// ------------------------------------------------------------ features
function features(strokes, out) {
  const x = out || new Float32Array(F);
  x.fill(0);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
  for (const s of strokes) for (const p of s) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); n++; }
  if (!n) return x;
  const w = x1 - x0, h = y1 - y0, size = Math.max(w, h) || 1;
  // ink picture keeps the proportions (a minus stays flat); direction pictures are stretched square
  // unless the mark is very thin
  const stretch = Math.min(w, h) > size * 0.25;
  const ax = (G - 1.001) / size, ox = (G - 1) / 2 - (x0 + w / 2) * ax;
  const sx = (D - 1.001) / (stretch ? w : size), sy = (D - 1.001) / (stretch ? h : size);
  const bx = (D - 1) / 2 - (x0 + w / 2) * sx, by = (D - 1) / 2 - (y0 + h / 2) * sy;
  const dir = G * G;
  const splat = (off, dim, fx, fy, v) => {   // bilinear: the value is shared between the 4 nearest cells
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const put = (a, b, k) => { if (a >= 0 && b >= 0 && a < dim && b < dim) x[off + b * dim + a] += k; };
    put(i, j, v * (1 - tx) * (1 - ty)); put(i + 1, j, v * tx * (1 - ty)); put(i, j + 1, v * (1 - tx) * ty); put(i + 1, j + 1, v * tx * ty);
  };
  const gx = px => (px - x0 - w / 2) * ax + (G - 1) / 2, gy = py => (py - y0 - h / 2) * ax + (G - 1) / 2;
  for (const s of strokes) {
    if (s.length === 1) { splat(0, G, gx(s[0][0]), gy(s[0][1]), 1); continue; }
    for (let k = 1; k < s.length; k++) {
      const p = s[k - 1], q = s[k], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
      if (!len) continue;
      // direction without sign: angle folded to 0..180°, shared between the 2 nearest of 4 bins
      let a = Math.atan2(dy, dx); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI;
      const fb = a / (Math.PI / 4), b0 = Math.floor(fb) % 4, b1 = (b0 + 1) % 4, tb = fb - Math.floor(fb);
      const steps = Math.max(1, Math.ceil(len * ax * 2));
      const vi = len * ax / steps, vd = Math.hypot(dx * sx, dy * sy) / steps;   // length in cells
      for (let t = 0; t < steps; t++) {
        const u = (t + 0.5) / steps, px = p[0] + dx * u, py = p[1] + dy * u;
        splat(0, G, gx(px), gy(py), vi);
        const fx = px * sx + bx, fy = py * sy + by;
        splat(dir + b0 * D * D, D, fx, fy, vd * (1 - tb));
        splat(dir + b1 * D * D, D, fx, fy, vd * tb);
      }
    }
  }
  for (let i = 0; i < G * G + 4 * D * D; i++) x[i] = Math.min(1, x[i]);
  const e = G * G + 4 * D * D, ns = strokes.filter(s => s.length).length;
  x[e] = Math.max(-1, Math.min(1, Math.log((w + size * 0.02) / (h + size * 0.02)) / 2.5));
  x[e + 1] = ns === 1 ? 1 : 0; x[e + 2] = ns === 2 ? 1 : 0; x[e + 3] = ns === 3 ? 1 : 0; x[e + 4] = ns >= 4 ? 1 : 0;
  x[e + 5] = stretch ? 1 : 0;
  return x;
}

// ------------------------------------------------------------ random scribbles from a template
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const lenOf = s => { let l = 0; for (let i = 1; i < s.length; i++) l += dist(s[i - 1], s[i]); return l; };
function densify(s, step) {   // points every `step` units along the stroke
  if (s.length < 2) return s.map(p => p.slice());
  const out = [s[0].slice()];
  for (let i = 1; i < s.length; i++) {
    const d = dist(s[i - 1], s[i]), n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) out.push([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * k / n, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * k / n]);
  }
  return out;
}
function trim(s, a, b) {   // cut the fraction a off the start and b off the end (negative: extend straight on)
  if (s.length < 2) return s;
  let out = s;
  const L = lenOf(s);
  const cut = (pts, f) => {
    if (f > 0) { let left = f * L, i = 0; while (i < pts.length - 2 && left > dist(pts[i], pts[i + 1])) { left -= dist(pts[i], pts[i + 1]); i++; } return pts.slice(i); }
    if (f < 0) { const p = pts[0], q = pts[Math.min(3, pts.length - 1)], d = dist(p, q) || 1, e = -f * L; return [[p[0] + (p[0] - q[0]) / d * e, p[1] + (p[1] - q[1]) / d * e]].concat(pts); }
    return pts;
  };
  out = cut(out, a);
  out = cut(out.slice().reverse(), b).reverse();
  return out;
}
/**
 * one random handwritten version of a character: strokes ([[x,y]...]) in, strokes out.
 * level 0 = tidy, 1 = normal, 1.5 = messy
 */
function synth(strokes, r, level = 1) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const p of s) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const size = Math.max(x1 - x0, y1 - y0) || 1, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let S = strokes.filter(s => s.length).map(s => densify(s.map(p => [(p[0] - cx) / size * 100, (p[1] - cy) / size * 100]), 3));
  const L = level;
  // pen habits: two strokes written in one go, or one stroke lifted halfway
  if (S.length > 1 && r() < 0.18 * L) {
    const i = Math.floor(r() * (S.length - 1)), a = S[i], b = S[i + 1];
    const opts = [[a, b], [a, b.slice().reverse()], [a.slice().reverse(), b], [a.slice().reverse(), b.slice().reverse()]];
    let best = opts[0], bd = Infinity;
    for (const o of opts) { const d = dist(o[0][o[0].length - 1], o[1][0]); if (d < bd) { bd = d; best = o; } }
    const [p, q] = best, link = densify([p[p.length - 1], q[0]], 3).slice(1, -1);
    S.splice(i, 2, p.concat(link, q));
  }
  if (r() < 0.1 * L) {
    const i = Math.floor(r() * S.length), s = S[i];
    if (s.length > 12) { const k = 4 + Math.floor(r() * (s.length - 8)); S.splice(i, 1, s.slice(0, k), s.slice(k + 1)); }
  }
  // stroke ends too short or overshooting; each stroke a little off its place
  S = S.map(s => {
    s = trim(s, (r() - 0.45) * 0.16 * L, (r() - 0.45) * 0.16 * L);
    const dx = r.n() * 2.5 * L, dy = r.n() * 2.5 * L;
    return s.map(p => [p[0] + dx, p[1] + dy]);
  });
  // slant, rotation, stretch
  const rot = r.n() * 0.09 * L, shear = r.n() * 0.18 * L, kx = Math.exp(r.n() * 0.14 * L), ky = Math.exp(r.n() * 0.08 * L);
  const c = Math.cos(rot), sn = Math.sin(rot);
  // a smooth wobble field
  const waves = [0, 1].map(() => ({ ax: r.n() * 3 * L, ay: r.n() * 3 * L, fx: (0.5 + r()) * 0.06, fy: (0.5 + r()) * 0.06, px: r() * 6.3, py: r() * 6.3 }));
  S = S.map(s => s.map(([x, y]) => {
    for (const w of waves) { x += w.ax * Math.sin(y * w.fy + w.py); y += w.ay * Math.sin(x * w.fx + w.px); }
    x = (x - shear * y) * kx; y *= ky;
    return [x * c - y * sn + r.n() * 0.6 * L, x * sn + y * c + r.n() * 0.6 * L];
  }));
  // light smoothing, as a real pen gives
  S = S.map(s => s.map((p, i) => {
    if (i === 0 || i === s.length - 1) return p;
    return [(s[i - 1][0] + 2 * p[0] + s[i + 1][0]) / 4, (s[i - 1][1] + 2 * p[1] + s[i + 1][1]) / 4];
  }));
  return S.filter(s => s.length);
}

// ------------------------------------------------------------ the network
class Net {
  constructor(classes, H = 128, seed = 1) {
    this.classes = classes; this.C = classes.length; this.H = H; this.F = F;
    const r = rng(seed);
    this.W1 = new Float32Array(H * F).map(() => r.n() * Math.sqrt(2 / F));
    this.b1 = new Float32Array(H);
    this.W2 = new Float32Array(this.C * H).map(() => r.n() * Math.sqrt(1 / H));
    this.b2 = new Float32Array(this.C);
    this.h = new Float32Array(H); this.z = new Float32Array(this.C);
  }
  /** probabilities for features x (Float32Array F) */
  forward(x, out) {
    const { H, C, W1, b1, W2, b2, h, z } = this, Fn = this.F;
    for (let j = 0; j < H; j++) {
      let s = b1[j]; const o = j * Fn;
      for (let i = 0; i < Fn; i++) { const v = x[i]; if (v) s += W1[o + i] * v; }
      h[j] = s > 0 ? s : 0;
    }
    let m = -Infinity;
    for (let k = 0; k < C; k++) { let s = b2[k]; const o = k * H; for (let j = 0; j < H; j++) s += W2[o + j] * h[j]; z[k] = s; if (s > m) m = s; }
    const p = out || new Float32Array(C);
    let t = 0;
    for (let k = 0; k < C; k++) { p[k] = Math.exp(z[k] - m); t += p[k]; }
    for (let k = 0; k < C; k++) p[k] /= t;
    return p;
  }
  /** one Adam step on a batch [{x, y}] (y: class index); returns the mean loss */
  train(batch, lr = 0.002, l2 = 1e-5) {
    const { H, C, F: Fn } = this;
    if (!this.g) {
      this.g = { W1: new Float32Array(H * Fn), b1: new Float32Array(H), W2: new Float32Array(C * H), b2: new Float32Array(C) };
      this.m = { W1: new Float32Array(H * Fn), b1: new Float32Array(H), W2: new Float32Array(C * H), b2: new Float32Array(C) };
      this.v = { W1: new Float32Array(H * Fn), b1: new Float32Array(H), W2: new Float32Array(C * H), b2: new Float32Array(C) };
      this.t = 0;
    }
    const g = this.g;
    for (const k in g) g[k].fill(0);
    const p = new Float32Array(C), dh = new Float32Array(H);
    let loss = 0;
    for (const { x, y } of batch) {
      this.forward(x, p);
      loss -= Math.log(Math.max(1e-9, p[y]));
      p[y] -= 1;   // dL/dz
      dh.fill(0);
      for (let k = 0; k < C; k++) {
        const d = p[k]; if (!d) continue;
        g.b2[k] += d; const o = k * H;
        for (let j = 0; j < H; j++) { g.W2[o + j] += d * this.h[j]; dh[j] += d * this.W2[o + j]; }
      }
      for (let j = 0; j < H; j++) {
        if (this.h[j] <= 0) continue;
        const d = dh[j]; g.b1[j] += d; const o = j * Fn;
        for (let i = 0; i < Fn; i++) { const v = x[i]; if (v) g.W1[o + i] += d * v; }
      }
    }
    const n = batch.length, b1 = 0.9, b2 = 0.999;
    this.t++;
    const c1 = 1 - Math.pow(b1, this.t), c2 = 1 - Math.pow(b2, this.t);
    for (const k of ['W1', 'b1', 'W2', 'b2']) {
      const W = this[k], G = g[k], M = this.m[k], V = this.v[k], wd = k[0] === 'W' ? l2 : 0;
      for (let i = 0; i < W.length; i++) {
        const gi = G[i] / n + wd * W[i];
        M[i] = b1 * M[i] + (1 - b1) * gi; V[i] = b2 * V[i] + (1 - b2) * gi * gi;
        W[i] -= lr * (M[i] / c1) / (Math.sqrt(V[i] / c2) + 1e-8);
      }
    }
    return loss / n;
  }
  /** compact form: weights as 8-bit numbers with one scale per row, in base64 */
  save() {
    const q = (W, rows, cols) => {
      const bytes = new Int8Array(rows * cols), sc = [];
      for (let r = 0; r < rows; r++) {
        let m = 0; for (let c = 0; c < cols; c++) m = Math.max(m, Math.abs(W[r * cols + c]));
        const s = m / 127 || 1; sc.push(+s.toPrecision(5));
        for (let c = 0; c < cols; c++) bytes[r * cols + c] = Math.round(W[r * cols + c] / s);
      }
      return { b: b64(new Uint8Array(bytes.buffer)), s: sc };
    };
    const r5 = a => Array.from(a, v => +v.toPrecision(5));
    return { v: 1, F: this.F, H: this.H, classes: this.classes, W1: q(this.W1, this.H, this.F), b1: r5(this.b1), W2: q(this.W2, this.C, this.H), b2: r5(this.b2) };
  }
  static from(o) {
    if (!o || o.v !== 1 || o.F !== F) return null;
    const n = new Net(o.classes, o.H, 1);
    const dq = (q, W, rows, cols) => {
      const bytes = new Int8Array(unb64(q.b).buffer);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) W[r * cols + c] = bytes[r * cols + c] * q.s[r];
    };
    dq(o.W1, n.W1, n.H, F); dq(o.W2, n.W2, n.C, n.H);
    n.b1.set(o.b1); n.b2.set(o.b2);
    return n;
  }
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 3) {
    const a = u8[i], b = u8[i + 1], c = u8[i + 2], n = (a << 16) | ((b || 0) << 8) | (c || 0);
    s += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (i + 1 < u8.length ? B64[n >> 6 & 63] : '=') + (i + 2 < u8.length ? B64[n & 63] : '=');
  }
  return s;
}
function unb64(s) {
  const clean = s.replace(/=+$/, ''), out = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    if (o < out.length) out[o++] = n >> 16 & 255;
    if (o < out.length) out[o++] = n >> 8 & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

// ------------------------------------------------------------ the network Board uses
let net = null, builtIn = null, index = null;
function setNet(n) { net = n; index = n ? new Map(n.classes.map((c, i) => [c, i])) : null; }
/** the built-in network, or the user's own fine-tuned one when there is one */
function load() {
  builtIn = null;
  try { if (root.BoardInkNetWeights) builtIn = Net.from(root.BoardInkNetWeights); } catch (e) { builtIn = null; }
  let mine = null;
  try { const s = root.localStorage && root.localStorage.getItem(KEY); if (s) mine = Net.from(JSON.parse(s)); } catch (e) { mine = null; }
  setNet(mine || builtIn);
  return { builtIn: !!builtIn, mine: !!mine };
}
const xbuf = new Float32Array(F);
/** strokes of one character -> Map(char -> probability), or null when there is no network */
function predict(strokes) {
  if (!net || !strokes || !strokes.length) return null;
  const p = net.forward(features(strokes, xbuf));
  const m = new Map();
  net.classes.forEach((c, i) => m.set(c, p[i]));
  return m;
}

// ------------------------------------------------------------ learning the user's handwriting (training page and board fixes)
const META_KEY = 'board_inknet_meta';
const unflatP = f => { const o = []; for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
const SAME = [['0', 'O'], ['1', 'l', 'I'], ['×', 'X']];
const lookSame = (a, b) => a === b || SAME.some(g => g.includes(a) && g.includes(b));
const argmax = p => { let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k; return b; };
/**
 * train the current network further on the user's samples. samples: char -> [strokes as flat 0–100 lists];
 * opts: { glyphs, seeds (stroke templates, so it does not forget the rest), stats ({chars: char -> [seen, right, {readAs: n}]}),
 *         rounds, onProgress(fraction, text), yieldEvery }
 * A few samples go a long way: each is copied slanted, stretched and wobbly; characters often read wrong
 * (and the ones they are mistaken for) get more practice. Resolves to { net, before, after, restOld, restNew, samples } or null.
 */
async function fineTune(samples, opts = {}) {
  const base = net;
  if (!base) return null;
  const n2 = Net.from(base.save());
  const idx = new Map(n2.classes.map((c, i) => [c, i]));
  const chars = (opts.stats && opts.stats.chars) || {};
  const miss = ch => { const v = chars[ch]; return v ? (v[0] - v[1] + 1) / (v[0] + 2) : 0; };
  const mine = [];
  for (const [ch, list] of Object.entries(samples || {})) if (idx.has(ch)) for (const f of list) mine.push({ y: idx.get(ch), ch, s: f.map(unflatP) });
  if (mine.length < (opts.min || 8)) return null;
  const count = {}; for (const m of mine) count[m.ch] = (count[m.ch] || 0) + 1;
  const r = rng((Date.now() % 100000) + 7);
  const glyphs = opts.glyphs || {}, seeds = opts.seeds || {};
  const single = n2.classes.filter(c => glyphs[c]);
  const scribble = ch => { const sd = seeds[ch]; const src = sd && r() < 0.4 ? r.pick(sd).map(unflatP) : r.pick(glyphs[ch]); return { x: features(synth(src, r, 0.3 + r() * 1.1)), y: idx.get(ch) }; };
  const replay = () => scribble(r.pick(single));
  // the characters they get mixed up with: practise telling them apart
  const rivals = [];
  for (const [ch, v] of Object.entries(chars)) for (const [as, k] of Object.entries(v[2] || {})) if (glyphs[as] && idx.has(as) && k >= 1) for (let j = 0; j < Math.min(k, 4); j++) rivals.push(as);
  const right = (nn, set) => set.filter(m => lookSame(nn.classes[argmax(nn.forward(features(m.s)))], nn.classes[m.y])).length;
  const before = Math.round(right(n2, mine) / mine.length * 100);
  const ROUNDS = opts.rounds || 10, yieldEvery = opts.yieldEvery || 12, wait = () => new Promise(res => setTimeout(res, 0));
  for (let round = 0; round < ROUNDS; round++) {
    const set = [];
    for (const m of mine) {
      // few samples of a character, or one often read wrong: more copies
      const copies = Math.min(8, Math.max(3, Math.ceil(12 / count[m.ch]))) + Math.round(miss(m.ch) * 4);
      set.push({ x: features(m.s), y: m.y });
      for (let k = 0; k < copies; k++) set.push({ x: features(synth(m.s, r, 0.25 + r() * 0.6)), y: m.y });
    }
    for (const as of rivals) set.push(scribble(as));
    const nr = Math.max(300, mine.length * 2);
    for (let k = 0; k < nr; k++) set.push(replay());
    for (let i = set.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [set[i], set[j]] = [set[j], set[i]]; }
    let l = 0, nb = 0;
    for (let i = 0; i < set.length; i += 16) {
      l += n2.train(set.slice(i, i + 16), round < ROUNDS * 0.7 ? 0.0006 : 0.0002); nb++;
      if (nb % yieldEvery === 0) { if (opts.onProgress) opts.onProgress((round + i / set.length) / ROUNDS); await wait(); }
    }
    if (opts.onProgress) opts.onProgress((round + 1) / ROUNDS, `round ${round + 1}/${ROUNDS} · ${set.length} examples · loss ${(l / nb).toFixed(3)}`);
    await wait();
  }
  const after = Math.round(right(n2, mine) / mine.length * 100);
  const others = single.length ? Array.from({ length: 400 }, replay) : [];
  const rest = nn => others.length ? Math.round(others.filter(o => lookSame(nn.classes[argmax(nn.forward(o.x))], nn.classes[o.y])).length / others.length * 100) : 100;
  return { net: n2, before, after, restOld: rest(base), restNew: rest(n2), samples: mine.length };
}
/** keep a trained network: it is used from now on (and by Board in other tabs) */
function keep(res) {
  try { root.localStorage.setItem(KEY, JSON.stringify(res.net.save())); root.localStorage.setItem(META_KEY, JSON.stringify({ samples: res.samples, before: res.before, after: res.after, at: Date.now() })); }
  catch (e) { return false; }
  setNet(res.net);
  return true;
}

const api = { features, synth, Net, rng, load, predict, ready: () => !!net, net: () => net, builtIn: () => builtIn, setNet, fineTune, keep, lookSame, KEY, META_KEY, F, b64, unb64 };
root.BoardInkNet = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
load();
})();
