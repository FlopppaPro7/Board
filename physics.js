'use strict';
/* Board physics: a small 2D rigid-body engine (boxes, balls, convex shapes, thick line segments).
   Impulse solver with warm starting (Box2D-lite style), friction, bounce, and joints:
   rod, rope, spring, hinge (pin), weld and motor. World units are board pixels; 1 m = 50 px.
   Exposes window.BoardPhys = { World, PX, hull, MATERIALS }. */
(() => {
const PX = 50;                 // pixels per metre
const SLOP = 0.5, BIAS = 0.2, MARGIN = 2, REST_V = 60;   // px, -, px, px/s (no bounce below 1.2 m/s)
const FIX_V = 120;   // px/s: the fastest that drift gets pulled back, so a big error can't fling things (adds no energy)
const fixV = v => Math.max(-FIX_V, Math.min(FIX_V, v));
/** soft constraint (as in Box2D v3): pulls drift back like a stiff damped spring, the same at any time step */
function soft(hz, zeta, h) {
  const w = 2 * Math.PI * hz, a1 = 2 * zeta + h * w, a2 = h * w * a1, a3 = 1 / (1 + a2);
  return { rate: w / a1, ms: a2 * a3, is: a3 };
}

const cross = (ax, ay, bx, by) => ax * by - ay * bx;
const rot = (a, x, y) => { const c = Math.cos(a), s = Math.sin(a); return [c * x - s * y, s * x + c * y]; };

// materials: density (kg/m²), friction, bounce (restitution), gravity scale
const MATERIALS = {
  plastic: { name: 'Plastic', d: 1.2, f: 0.4, e: 0.25 },
  wood: { name: 'Wood', d: 0.8, f: 0.55, e: 0.15 },
  metal: { name: 'Metal', d: 6, f: 0.3, e: 0.05 },
  rubber: { name: 'Rubber', d: 1.4, f: 0.95, e: 0.8 },
  ice: { name: 'Ice', d: 1.0, f: 0.02, e: 0.05 },
  bouncy: { name: 'Super ball', d: 1.2, f: 0.6, e: 0.97 },
  balloon: { name: 'Balloon', d: 0.15, f: 0.3, e: 0.4, gs: -0.3 },
};

/** convex hull (monotone chain), points [[x,y]] -> hull in winding with positive signed area */
function hull(pts) {
  const p = pts.map(q => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && c(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && c(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/** area, centroid and polar moment (per unit density) of a polygon */
function polyMass(v) {
  let A = 0, cx = 0, cy = 0, I = 0;
  for (let i = 0; i < v.length; i++) {
    const [x1, y1] = v[i], [x2, y2] = v[(i + 1) % v.length], c = x1 * y2 - x2 * y1;
    A += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c;
    I += c * (x1 * x1 + x1 * x2 + x2 * x2 + y1 * y1 + y1 * y2 + y2 * y2);
  }
  A /= 2; cx /= 6 * A; cy /= 6 * A; I /= 12;
  return { A, cx, cy, I: I - A * (cx * cx + cy * cy) };
}
/** keep only a few points of a long line (Douglas–Peucker) */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  let best = 0, at = 0;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs(cross(bx - ax, by - ay, pts[i][0] - ax, pts[i][1] - ay)) / L; if (d > best) { best = d; at = i; } }
  if (best <= tol) return [pts[0], pts[pts.length - 1]];
  return simplify(pts.slice(0, at + 1), tol).slice(0, -1).concat(simplify(pts.slice(at), tol));
}

let nextId = 1;
class Body {
  constructor(shape, x, y, a, o) {
    this.id = nextId++;
    this.shape = shape;            // {t:'c', r} | {t:'p', v:[[x,y]] local, n:[[x,y]], r}
    this.x = x; this.y = y; this.a = a || 0;
    this.vx = 0; this.vy = 0; this.w = 0;
    this.fx = 0; this.fy = 0; this.tq = 0;
    const m = MATERIALS[o.mat] || MATERIALS.plastic;
    this.f = o.f !== undefined ? o.f : m.f;
    this.e = o.e !== undefined ? o.e : m.e;
    this.gs = o.gs !== undefined ? o.gs : (m.gs !== undefined ? m.gs : 1);
    this.static = !!o.static;
    this.user = o.user || null;
    this.ghost = !!o.ghost;          // the ground for world anchors: no shape
    const d = (o.d !== undefined ? o.d : m.d) / (PX * PX);   // kg per px²
    if (this.static || this.ghost) { this.m = 0; this.I = 0; this.invM = 0; this.invI = 0; }
    else {
      let A, I;
      if (shape.t === 'c') { A = Math.PI * shape.r * shape.r; I = A * shape.r * shape.r / 2; }
      else { const pm = polyMass(shape.v); A = pm.A; I = pm.I; }
      this.m = Math.max(1e-6, A * d); this.I = Math.max(1e-9, I * d);
      this.invM = 1 / this.m; this.invI = 1 / this.I;
      this.rad = Math.sqrt(Math.max(A, 1) / Math.PI) / PX;   // size in m, for air resistance
    }
    this.wv = []; this.wn = [];
    this.aabb = [0, 0, 0, 0];
  }
  /** world vertices / normals and bounding box for this step */
  update() {
    const s = this.shape;
    if (s.t === 'c') { this.aabb = [this.x - s.r, this.y - s.r, this.x + s.r, this.y + s.r]; return; }
    const c = Math.cos(this.a), sn = Math.sin(this.a);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.v.length; i++) {
      const [lx, ly] = s.v[i], [nx, ny] = s.n[i];
      const wx = this.x + c * lx - sn * ly, wy = this.y + sn * lx + c * ly;
      this.wv[i] = [wx, wy]; this.wn[i] = [c * nx - sn * ny, sn * nx + c * ny];
      x0 = Math.min(x0, wx); y0 = Math.min(y0, wy); x1 = Math.max(x1, wx); y1 = Math.max(y1, wy);
    }
    const r = s.r;
    this.aabb = [x0 - r, y0 - r, x1 + r, y1 + r];
  }
  /** a mass chosen by hand (kg): the shape stays, so it turns as easily for its mass */
  setMass(m) { if (!this.invM || !(m > 0)) return; const k = m / this.m; this.m = m; this.I *= k; this.invM = 1 / m; this.invI = 1 / this.I; }
  toWorld(lx, ly) { const [x, y] = rot(this.a, lx, ly); return [this.x + x, this.y + y]; }
  toLocal(wx, wy) { return rot(-this.a, wx - this.x, wy - this.y); }
  /** velocity of a point on the body */
  vel(rx, ry) { return [this.vx - this.w * ry, this.vy + this.w * rx]; }
  impulse(px, py, rx, ry) { this.vx += px * this.invM; this.vy += py * this.invM; this.w += this.invI * cross(rx, ry, px, py); }
  force(fx, fy, rx, ry) { this.fx += fx; this.fy += fy; this.tq += cross(rx, ry, fx, fy); }
  contains(x, y) {
    const s = this.shape;
    if (s.t === 'c') return Math.hypot(x - this.x, y - this.y) <= s.r;
    this.update();
    if (s.v.length < 3) return false;
    return this.wv.every((v, i) => (x - v[0]) * this.wn[i][0] + (y - v[1]) * this.wn[i][1] <= s.r);
  }
}
/** a polygon shape from local points (any winding); n = outward normals */
function polyShape(v, r) {
  let pts = v.map(p => [p[0], p[1]]);
  if (pts.length >= 3 && polyMass(pts).A < 0) pts.reverse();
  const n = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
    return [dy / L, -dx / L];
  });
  return { t: 'p', v: pts, n, r: r || 0 };
}

// ------------------------------------------------------------ collision: manifold {nx, ny (A to B), pts:[{x,y,sep,id}]}
function circleCircle(A, B) {
  const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy), R = A.shape.r + B.shape.r;
  if (d > R + MARGIN) return null;
  const nx = d > 1e-9 ? dx / d : 0, ny = d > 1e-9 ? dy / d : 1, sep = d - R;
  return { nx, ny, pts: [{ x: A.x + nx * (A.shape.r + sep / 2), y: A.y + ny * (A.shape.r + sep / 2), sep, id: 'cc' }] };
}
function polyCircle(A, B) {   // A polygon (with radius), B circle
  const rA = A.shape.r, rB = B.shape.r, R = rA + rB, cx = B.x, cy = B.y, V = A.wv, N = A.wn;
  let best = -Infinity, e = 0;
  for (let i = 0; i < V.length; i++) { const s = N[i][0] * (cx - V[i][0]) + N[i][1] * (cy - V[i][1]); if (s > best) { best = s; e = i; } }
  if (best > R + MARGIN) return null;
  let qx, qy, nx, ny, d;
  const v1 = V[e], v2 = V[(e + 1) % V.length];
  if (best <= 0 && V.length > 2) { nx = N[e][0]; ny = N[e][1]; d = best; qx = cx - nx * best; qy = cy - ny * best; }
  else {
    const ex = v2[0] - v1[0], ey = v2[1] - v1[1], L2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((cx - v1[0]) * ex + (cy - v1[1]) * ey) / L2));
    qx = v1[0] + ex * t; qy = v1[1] + ey * t;
    const dx = cx - qx, dy = cy - qy;
    d = Math.hypot(dx, dy);
    if (d > R + MARGIN) return null;
    if (d > 1e-9) { nx = dx / d; ny = dy / d; } else { nx = N[e][0]; ny = N[e][1]; }
  }
  const sep = d - R;
  return { nx, ny, pts: [{ x: (qx + nx * rA + cx - nx * rB) / 2, y: (qy + ny * rA + cy - ny * rB) / 2, sep, id: 'pc' + e }] };
}
function maxSep(P, Q) {   // the edge of P that best separates it from Q
  let best = -Infinity, e = 0;
  const V = P.wv, N = P.wn;
  for (let i = 0; i < V.length; i++) {
    let m = Infinity;
    for (const w of Q.wv) m = Math.min(m, N[i][0] * (w[0] - V[i][0]) + N[i][1] * (w[1] - V[i][1]));
    if (m > best) { best = m; e = i; }
  }
  return { sep: best, e };
}
function polyPoly(A, B) {
  const R = A.shape.r + B.shape.r;
  const sa = maxSep(A, B);
  if (sa.sep > R + MARGIN) return null;
  const sb = maxSep(B, A);
  if (sb.sep > R + MARGIN) return null;
  let P = A, Q = B, e = sa.e, flip = false;
  if (sb.sep > sa.sep + 0.1 * SLOP) { P = B; Q = A; e = sb.e; flip = true; }
  const v1 = P.wv[e], v2 = P.wv[(e + 1) % P.wv.length], nx = P.wn[e][0], ny = P.wn[e][1];
  // incident edge: the one of Q facing most against n
  let k = 0, low = Infinity;
  for (let i = 0; i < Q.wn.length; i++) { const d = Q.wn[i][0] * nx + Q.wn[i][1] * ny; if (d < low) { low = d; k = i; } }
  let pts = [[...Q.wv[k], 0], [...Q.wv[(k + 1) % Q.wv.length], 1]];
  const tx = v2[0] - v1[0], ty = v2[1] - v1[1], tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
  const clip = (ps, sx, sy, off) => {   // keep where s·p <= off
    const out = [], d0 = sx * ps[0][0] + sy * ps[0][1] - off, d1 = sx * ps[1][0] + sy * ps[1][1] - off;
    if (d0 <= 0) out.push(ps[0]);
    if (d1 <= 0) out.push(ps[1]);
    if (d0 * d1 < 0) { const t = d0 / (d0 - d1); out.push([ps[0][0] + t * (ps[1][0] - ps[0][0]), ps[0][1] + t * (ps[1][1] - ps[0][1]), d0 > 0 ? ps[0][2] : ps[1][2]]); }
    return out;
  };
  pts = clip(pts, -ux, -uy, -(ux * v1[0] + uy * v1[1]));
  if (pts.length < 2) { if (!pts.length) return null; }
  else pts = clip(pts, ux, uy, ux * v2[0] + uy * v2[1]);
  if (!pts.length) return null;
  const rP = P.shape.r, rQ = Q.shape.r, out = [];
  for (const p of pts) {
    const raw = nx * (p[0] - v1[0]) + ny * (p[1] - v1[1]), sep = raw - R;
    if (sep > MARGIN) continue;
    const back = (raw - rP + rQ) / 2;
    out.push({ x: p[0] - nx * back, y: p[1] - ny * back, sep, id: (flip ? 'f' : 'n') + e + '.' + k + '.' + p[2] });
  }
  if (!out.length) return null;
  return { nx: flip ? -nx : nx, ny: flip ? -ny : ny, pts: out };
}
function collide(A, B) {
  const a = A.shape.t, b = B.shape.t;
  if (a === 'c' && b === 'c') return circleCircle(A, B);
  if (a === 'p' && b === 'c') return polyCircle(A, B);
  if (a === 'c' && b === 'p') { const m = polyCircle(B, A); if (m) { m.nx = -m.nx; m.ny = -m.ny; } return m; }
  return polyPoly(A, B);
}

// ------------------------------------------------------------ contacts
class Arbiter {
  constructor(A, B) { this.A = A; this.B = B; this.c = []; this.f = Math.min(A.f, B.f); /* the more slippery surface wins */ this.e = Math.max(A.e, B.e); }
  update(m) {
    const old = this.c;
    this.nx = m.nx; this.ny = m.ny;
    this.c = m.pts.map(p => { const o = old.find(q => q.id === p.id); return { ...p, Pn: o ? o.Pn : 0, Pt: o ? o.Pt : 0 }; });
  }
  /** the speed things meet at, before anything is solved this step (for bouncing) */
  measure() {
    const { A, B, nx, ny } = this;
    for (const c of this.c) {
      c.rax = c.x - A.x; c.ray = c.y - A.y; c.rbx = c.x - B.x; c.rby = c.y - B.y;
      const [vax, vay] = A.vel(c.rax, c.ray), [vbx, vby] = B.vel(c.rbx, c.rby);
      c.vn0 = (vbx - vax) * nx + (vby - vay) * ny;
      c.Pb = 0;
    }
  }
  pre(dt) {
    const { A, B, nx, ny } = this, tx = ny, ty = -nx;
    this.dt = dt;
    for (const c of this.c) {
      const rna = cross(c.rax, c.ray, nx, ny), rnb = cross(c.rbx, c.rby, nx, ny);
      const rta = cross(c.rax, c.ray, tx, ty), rtb = cross(c.rbx, c.rby, tx, ty);
      const k = A.invM + B.invM;
      c.mN = 1 / (k + A.invI * rna * rna + B.invI * rnb * rnb || 1);
      c.mT = 1 / (k + A.invI * rta * rta + B.invI * rtb * rtb || 1);
      c.bias = c.sep > 0 ? -c.sep / dt : fixV(BIAS / dt * Math.max(0, -c.sep - SLOP));
      c.rna = rna; c.rnb = rnb;
      const px = c.Pn * nx + c.Pt * tx, py = c.Pn * ny + c.Pt * ty;   // warm start
      A.impulse(-px, -py, c.rax, c.ray); B.impulse(px, py, c.rbx, c.rby);
    }
    // two touching points (a box lying flat): solve them together, so a flat landing doesn't spin the box
    this.K = null;
    if (this.c.length === 2) {
      const [c1, c2] = this.c, im = A.invM + B.invM;
      const k11 = im + A.invI * c1.rna * c1.rna + B.invI * c1.rnb * c1.rnb;
      const k22 = im + A.invI * c2.rna * c2.rna + B.invI * c2.rnb * c2.rnb;
      const k12 = im + A.invI * c1.rna * c2.rna + B.invI * c1.rnb * c2.rnb;
      const det = k11 * k22 - k12 * k12;
      if (k11 * k11 < 1000 * det) this.K = [k11, k12, k22, k22 / det, -k12 / det, k11 / det];
    }
  }
  /** relax = second pass after moving: no push-apart speed is kept (only real gaps still count) */
  solve(relax) {
    const { A, B, nx, ny } = this, tx = ny, ty = -nx;
    for (const c of this.c) c.b = relax ? (c.sepNow > 0 ? -c.sepNow / this.dt : 0) : c.bias;
    // friction first (limited by the normal push of the last pass)
    for (const c of this.c) {
      const [vax, vay] = A.vel(c.rax, c.ray), [vbx, vby] = B.vel(c.rbx, c.rby);
      const vt = (vbx - vax) * tx + (vby - vay) * ty, lim = this.f * c.Pn;
      let d = c.mT * -vt;
      const t0 = c.Pt; c.Pt = Math.max(-lim, Math.min(lim, t0 + d)); d = c.Pt - t0;
      A.impulse(-d * tx, -d * ty, c.rax, c.ray); B.impulse(d * tx, d * ty, c.rbx, c.rby);
    }
    const vn = c => { const [vax, vay] = A.vel(c.rax, c.ray), [vbx, vby] = B.vel(c.rbx, c.rby); return (vbx - vax) * nx + (vby - vay) * ny; };
    const push = (c, d) => { A.impulse(-d * nx, -d * ny, c.rax, c.ray); B.impulse(d * nx, d * ny, c.rbx, c.rby); };
    if (this.K) {
      const [c1, c2] = this.c, [k11, k12, k22, i11, i12, i22] = this.K;
      const a1 = c1.Pn, a2 = c2.Pn;
      const b1 = vn(c1) - c1.b - (k11 * a1 + k12 * a2), b2 = vn(c2) - c2.b - (k12 * a1 + k22 * a2);
      let x1, x2;
      // the 4 cases of the 2-contact LCP: both push, only 1, only 2, none
      x1 = -(i11 * b1 + i12 * b2); x2 = -(i12 * b1 + i22 * b2);
      if (!(x1 >= 0 && x2 >= 0)) {
        x1 = -b1 / k11; x2 = 0;
        if (!(x1 >= 0 && k12 * x1 + b2 >= 0)) {
          x1 = 0; x2 = -b2 / k22;
          if (!(x2 >= 0 && k12 * x2 + b1 >= 0)) { x1 = 0; x2 = 0; if (!(b1 >= 0 && b2 >= 0)) { x1 = Math.max(0, a1); x2 = Math.max(0, a2); } }
        }
      }
      push(c1, x1 - a1); push(c2, x2 - a2);
      c1.Pn = x1; c2.Pn = x2;
      return;
    }
    for (const c of this.c) {
      let d = c.mN * (-vn(c) + c.b);
      const p0 = c.Pn; c.Pn = Math.max(p0 + d, 0); d = c.Pn - p0;
      push(c, d);
    }
  }
  /** how far apart the touching points will be after this step's move */
  ahead(dt) {
    const { A, B, nx, ny } = this;
    for (const c of this.c) {
      const [vax, vay] = A.vel(c.rax, c.ray), [vbx, vby] = B.vel(c.rbx, c.rby);
      c.sepNow = c.sep + ((vbx - vax) * nx + (vby - vay) * ny) * dt;
    }
  }
  /** after solving: things that hit hard enough bounce back with e × their speed */
  bounce() {
    if (!this.e) return;
    const { A, B, nx, ny } = this;
    for (const c of this.c) {
      if (c.vn0 > -REST_V || c.Pn <= 0) continue;
      const [vax, vay] = A.vel(c.rax, c.ray), [vbx, vby] = B.vel(c.rbx, c.rby);
      const vn = (vbx - vax) * nx + (vby - vay) * ny;
      let d = -c.mN * (vn + this.e * c.vn0);
      // kept apart from Pn, so next step's warm start doesn't push a second time
      const p0 = c.Pb; c.Pb = Math.max(p0 + d, -c.Pn); d = c.Pb - p0;
      A.impulse(-d * nx, -d * ny, c.rax, c.ray); B.impulse(d * nx, d * ny, c.rbx, c.rby);
    }
  }
}

// ------------------------------------------------------------ joints
// kind: rod | rope | spring | pin | weld | motor ; A, B bodies (B may be the world's ghost ground)
class Joint {
  constructor(kind, A, B, la, lb, o = {}) {
    this.kind = kind; this.A = A; this.B = B; this.la = la; this.lb = lb;
    const [ax, ay] = A.toWorld(...la), [bx, by] = B.toWorld(...lb);
    this.L = o.L !== undefined ? o.L : Math.hypot(bx - ax, by - ay);
    this.hz = o.hz || 2; this.zeta = o.zeta !== undefined ? o.zeta : 0.1;
    this.speed = o.speed || 0; this.maxT = o.maxT || 1e9;
    this.ref = B.a - A.a;
    this.P = [0, 0]; this.Pa = 0; this.Pm = 0; this.lam = 0;
    this.user = o.user || null;
    this.force = 0;   // N, for showing
    this.fb = [0, 0]; // force on B (N); A feels the opposite
    this.pe = 0;      // spring energy (J)
  }
  ends() { return [this.A.toWorld(...this.la), this.B.toWorld(...this.lb)]; }
  applyForces() {
    if (this.kind !== 'spring') return;
    const { A, B } = this, [r1x, r1y] = rot(A.a, ...this.la), [r2x, r2y] = rot(B.a, ...this.lb);
    const dx = B.x + r2x - A.x - r1x, dy = B.y + r2y - A.y - r1y, L = Math.hypot(dx, dy) || 1e-9, ux = dx / L, uy = dy / L;
    const im = A.invM + B.invM;
    if (!im) return;
    const m = 1 / im, w = 2 * Math.PI * this.hz, k = m * w * w, c = 2 * m * this.zeta * w;
    const [vax, vay] = A.vel(r1x, r1y), [vbx, vby] = B.vel(r2x, r2y);
    const rel = (vbx - vax) * ux + (vby - vay) * uy, F = -k * (L - this.L) - c * rel;
    A.force(-F * ux, -F * uy, r1x, r1y); B.force(F * ux, F * uy, r2x, r2y);
    this.force = -F / PX;   // + = stretched (pulling)
    this.fb = [F * ux / PX, F * uy / PX];
    this.pe = 0.5 * k * (L - this.L) ** 2 / (PX * PX);
  }
  pre(dt) {
    const { A, B } = this;
    if (this.kind === 'spring') return;
    [this.r1x, this.r1y] = rot(A.a, ...this.la); [this.r2x, this.r2y] = rot(B.a, ...this.lb);
    const { r1x, r1y, r2x, r2y } = this;
    const dx = B.x + r2x - A.x - r1x, dy = B.y + r2y - A.y - r1y;
    this.mA = A.invI + B.invI ? 1 / (A.invI + B.invI) : 0;
    if (this.kind === 'rod' || this.kind === 'rope') {
      const L = Math.hypot(dx, dy) || 1e-9;
      this.ux = dx / L; this.uy = dy / L;
      const rn1 = cross(r1x, r1y, this.ux, this.uy), rn2 = cross(r2x, r2y, this.ux, this.uy);
      const k = A.invM + B.invM + A.invI * rn1 * rn1 + B.invI * rn2 * rn2;
      this.m = k ? 1 / k : 0;
      const C = L - this.L;
      this.slack = this.kind === 'rope' && C < 0;
      this.sf = soft(Math.min(60, 0.5 / dt), 2, dt);
      this.bias = this.slack ? -C / dt : fixV(-this.sf.rate * C);
      if (this.slack) this.lam = 0;
      const px = this.lam * this.ux, py = this.lam * this.uy;
      A.impulse(-px, -py, r1x, r1y); B.impulse(px, py, r2x, r2y);
      return;
    }
    // point joint: 2x2 effective mass
    const im = A.invM + B.invM;
    const k11 = im + A.invI * r1y * r1y + B.invI * r2y * r2y, k12 = -A.invI * r1x * r1y - B.invI * r2x * r2y;
    const k22 = im + A.invI * r1x * r1x + B.invI * r2x * r2x, det = k11 * k22 - k12 * k12 || 1e-12;
    this.M = [k22 / det, -k12 / det, k11 / det];
    this.sf = soft(Math.min(60, 0.5 / dt), 2, dt);
    const e = Math.hypot(dx, dy), k = e > 1e-9 ? Math.min(this.sf.rate, FIX_V / e) : 0;
    this.bx = -k * dx; this.by = -k * dy;
    this.abias = this.kind === 'weld' ? Math.max(-3, Math.min(3, -this.sf.rate * (B.a - A.a - this.ref))) : 0;
    A.impulse(-this.P[0], -this.P[1], r1x, r1y); B.impulse(this.P[0], this.P[1], r2x, r2y);
    const pa = this.Pa + this.Pm;
    A.w -= A.invI * pa; B.w += B.invI * pa;
  }
  solve(dt, relax) {
    const { A, B } = this;
    if (this.kind === 'spring') return;
    const { r1x, r1y, r2x, r2y } = this;
    if (this.kind === 'rod' || this.kind === 'rope') {
      if (relax && this.slack) return;
      const [vax, vay] = A.vel(r1x, r1y), [vbx, vby] = B.vel(r2x, r2y);
      const cd = (vbx - vax) * this.ux + (vby - vay) * this.uy;
      let d = relax ? -this.m * cd : this.slack ? this.m * (this.bias - cd) : this.sf.ms * this.m * (this.bias - cd) - this.sf.is * this.lam;
      if (this.kind === 'rope') { const l0 = this.lam; this.lam = Math.min(0, l0 + d); d = this.lam - l0; } else this.lam += d;
      A.impulse(-d * this.ux, -d * this.uy, r1x, r1y); B.impulse(d * this.ux, d * this.uy, r2x, r2y);
      this.force = -this.lam / dt / PX;
      this.fb = [this.lam * this.ux / dt / PX, this.lam * this.uy / dt / PX];
      return;
    }
    if (this.mA && this.kind === 'motor') {
      let d = -this.mA * (B.w - A.w - this.speed);
      const p0 = this.Pm, lim = this.maxT * dt; this.Pm = Math.max(-lim, Math.min(lim, p0 + d)); d = this.Pm - p0;
      A.w -= A.invI * d; B.w += B.invI * d;
    }
    if (this.mA && this.kind === 'weld') {
      const d = relax ? -this.mA * (B.w - A.w) : this.sf.ms * this.mA * (this.abias - (B.w - A.w)) - this.sf.is * this.Pa;
      this.Pa += d; A.w -= A.invI * d; B.w += B.invI * d;
    }
    const [vax, vay] = A.vel(r1x, r1y), [vbx, vby] = B.vel(r2x, r2y);
    const cx = (relax ? 0 : this.bx) - (vbx - vax), cy = (relax ? 0 : this.by) - (vby - vay);
    let ix = this.M[0] * cx + this.M[1] * cy, iy = this.M[1] * cx + this.M[2] * cy;
    if (!relax) { ix = this.sf.ms * ix - this.sf.is * this.P[0]; iy = this.sf.ms * iy - this.sf.is * this.P[1]; }
    this.P[0] += ix; this.P[1] += iy;
    A.impulse(-ix, -iy, r1x, r1y); B.impulse(ix, iy, r2x, r2y);
    this.force = Math.hypot(this.P[0], this.P[1]) / dt / PX;
    this.fb = [this.P[0] / dt / PX, this.P[1] / dt / PX];
  }
}

// ------------------------------------------------------------ world
class World {
  constructor() {
    this.bodies = []; this.joints = []; this.arb = new Map();
    this.g = 9.8 * PX; this.gx = 0; this.gy = null; this.drag = 0; this.iters = 10; this.time = 0;   // gravity straight down (g), or any way (gx, gy)
    this.ground = new Body({ t: 'c', r: 0 }, 0, 0, 0, { ghost: true });
    this.grab = null;   // { body, lx, ly, tx, ty }
  }
  add(b) { this.bodies.push(b); return b; }
  circle(x, y, r, o = {}) { return this.add(new Body({ t: 'c', r }, x, y, o.a || 0, o)); }
  /** polygon from world points; the body sits at the centroid */
  poly(pts, o = {}) {
    const pm = polyMass(pts.length >= 3 && polyMass(pts).A < 0 ? pts.slice().reverse() : pts);
    const cx = pm.cx, cy = pm.cy;
    return this.add(new Body(polyShape(pts.map(p => [p[0] - cx, p[1] - cy]), o.r), cx, cy, 0, o));
  }
  /** a box w×h (rounded by o.r) */
  box(cx, cy, w, h, a, o = {}) {
    return this.add(new Body(polyShape([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], o.r), cx, cy, a || 0, o));
  }
  /** a thick line (capsule); always fixed in place */
  segment(x1, y1, x2, y2, r, o = {}) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    return this.add(new Body(polyShape([[x1 - cx, y1 - cy], [x2 - cx, y2 - cy]], r), cx, cy, 0, { e: 0, f: 1, ...o, static: true }));
  }
  joint(kind, A, B, wa, wb, o) {
    A = A || this.ground; B = B || this.ground;
    const j = new Joint(kind, A, B, A.toLocal(...wa), B.toLocal(...(wb || wa)), o);
    this.joints.push(j); return j;
  }
  bodyAt(x, y) { for (let i = this.bodies.length - 1; i >= 0; i--) { const b = this.bodies[i]; if (!b.static && b.contains(x, y)) return b; } return null; }
  step(dt) {
    const B = this.bodies.filter(b => !b.off);
    for (const b of B) b.update();
    // contacts (all pairs; boards are small)
    const seen = new Set();
    const linked = new Set(this.joints.filter(j => j.kind !== 'spring' && j.kind !== 'rope').map(j => j.A.id + ':' + j.B.id));
    for (let i = 0; i < B.length; i++) for (let k = i + 1; k < B.length; k++) {
      const a = B[i], b = B[k];
      if (a.static && b.static) continue;
      if (a.aabb[0] > b.aabb[2] + MARGIN || b.aabb[0] > a.aabb[2] + MARGIN || a.aabb[1] > b.aabb[3] + MARGIN || b.aabb[1] > a.aabb[3] + MARGIN) continue;
      if (linked.has(a.id + ':' + b.id) || linked.has(b.id + ':' + a.id)) continue;   // joined things don't collide
      const m = collide(a, b);
      const key = a.id + ':' + b.id;
      if (!m) continue;
      seen.add(key);
      let ar = this.arb.get(key);
      if (!ar) { ar = new Arbiter(a, b); this.arb.set(key, ar); }
      ar.update(m);
    }
    for (const k of [...this.arb.keys()]) if (!seen.has(k)) this.arb.delete(k);
    // forces -> velocities
    for (const j of this.joints) j.applyForces();
    if (this.grab) {
      const g = this.grab, b = g.body, [rx, ry] = rot(b.a, g.lx, g.ly), [vx, vy] = b.vel(rx, ry);
      const w = 2 * Math.PI * 4, k = b.m * w * w, c = 2 * b.m * 0.9 * w;
      let fx = k * (g.tx - b.x - rx) - c * vx, fy = k * (g.ty - b.y - ry) - c * vy;
      const cap = b.m * 400 * PX, f = Math.hypot(fx, fy);
      if (f > cap) { fx *= cap / f; fy *= cap / f; }
      b.force(fx, fy, rx, ry);
      b.w *= 0.98;
    }
    // steady pushes (thrusters): at the middle, the same way all along or turning with the thing
    for (const b of B) {
      if (!b.push || !b.invM) continue;
      const P = b.push, [fx, fy] = P.turn ? rot(b.a - P.a0, P.fx, P.fy) : [P.fx, P.fy];
      b.force(fx, fy, 0, 0);
    }
    const gx = this.gy === null ? 0 : this.gx, gy = this.gy === null ? this.g : this.gy;
    for (const b of B) {
      if (!b.invM) continue;
      b.vy += dt * (gy * b.gs + b.fy * b.invM); b.vx += dt * (gx * b.gs + b.fx * b.invM); b.w += dt * b.tq * b.invI;
      // air resistance: a force growing with size and speed, so light big things feel it most
      const ld = 1 / (1 + dt * this.drag * b.rad / b.m), ad = 1 / (1 + dt * (0.05 + this.drag * b.rad / b.m));
      b.vx *= ld; b.vy *= ld; b.w *= ad;
      b.fx = b.fy = b.tq = 0;
    }
    const arbs = [...this.arb.values()];
    for (const a of arbs) a.measure();
    for (const a of arbs) a.pre(dt);
    for (const j of this.joints) j.pre(dt);
    for (let i = 0; i < this.iters; i++) { for (const j of this.joints) j.solve(dt); for (const a of arbs) a.solve(); }
    for (const a of arbs) a.ahead(dt);
    for (const b of B) {
      if (!b.invM) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
      if (Math.abs(b.y) > 1e6 || Math.abs(b.x) > 1e6) b.off = true;   // fell off the world
    }
    // relax: take back the extra speed that pushed things into place (so fixing drift adds no energy)
    for (let i = 0; i < Math.ceil(this.iters / 2); i++) { for (const j of this.joints) j.solve(dt, true); for (const a of arbs) a.solve(true); }
    for (const a of arbs) a.bounce();
    this.time += dt;
  }
  /** contact forces on a body (N), for free-body diagrams: [{x, y, nx, ny, N, fx, fy}] (n points into the body) */
  contactsOf(b, dt) {
    const out = [];
    for (const a of this.arb.values()) {
      if (a.A !== b && a.B !== b) continue;
      const s = a.A === b ? -1 : 1;   // normal points into b
      let pn = 0, pt = 0, x = 0, y = 0;
      for (const c of a.c) { pn += c.Pn; pt += c.Pt; x += c.x; y += c.y; }
      if (!a.c.length || pn <= 0) continue;
      const nx = s * a.nx, ny = s * a.ny, ft = pt / dt / PX;
      out.push({ x: x / a.c.length, y: y / a.c.length, nx, ny, N: pn / dt / PX, fx: ft * ny, fy: -ft * nx });
    }
    return out;
  }
}

window.BoardPhys = { World, Body, PX, hull, simplify, polyMass, MATERIALS };
})();
