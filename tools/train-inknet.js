#!/usr/bin/env node
/* Trains the handwriting network shipped with Board (inknet-weights.js).
 *
 *   node tools/train-inknet.js [--epochs 30] [--per 400] [--hold] [--seed 1] [--out inknet-weights.js]
 *
 * Every epoch makes fresh random scribbles of every character from the stroke templates in ink.js
 * and from the real handwriting samples there (slanted, stretched, wobbly, strokes joined or lifted),
 * so the network never sees the same picture twice. --hold keeps every third real sample out of
 * training and reports how well the network reads them.
 */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const EPOCHS = +arg('epochs', 30), PER = +arg('per', 400), HOLD = !!arg('hold', false), SEED = +arg('seed', 1);
const OUT = path.resolve(ROOT, arg('out', 'inknet-weights.js'));

global.window = {};
require(path.join(ROOT, 'molecule.js'));
require(path.join(ROOT, 'ink.js'));
const NN = require(path.join(ROOT, 'inknet.js'));
const { GLYPHS, SEED: REAL } = window.BoardInk;

const classes = Object.keys(GLYPHS).filter(c => [...c].length === 1);
const unflat = f => { const o = []; for (let i = 0; i + 1 < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
const real = {}, heldOut = [];
for (const [ch, list] of Object.entries(REAL)) {
  if (!classes.includes(ch)) continue;
  list.forEach((strokes, i) => {
    const s = strokes.map(unflat);
    if (HOLD && i % 3 === 0) heldOut.push({ ch, s }); else (real[ch] = real[ch] || []).push(s);
  });
}
const r = NN.rng(SEED);
function sample(ch, level) {
  const useReal = real[ch] && r() < 0.4;
  const src = useReal ? r.pick(real[ch]) : r.pick(GLYPHS[ch]);
  return NN.synth(src, r, level);
}
function makeSet(n, lo, hi) {
  const set = [];
  classes.forEach((ch, y) => { for (let k = 0; k < n; k++) set.push({ x: NN.features(sample(ch, lo + r() * (hi - lo))), y }); });
  for (let i = set.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [set[i], set[j]] = [set[j], set[i]]; }
  return set;
}
const net = new NN.Net(classes, 128, SEED);
const accuracy = set => { let ok = 0; for (const { x, y } of set) { const p = net.forward(x); let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k; if (b === y) ok++; } return ok / set.length; };
const test = makeSet(40, 0.8, 1.5);
console.log(`${classes.length} characters, ${NN.F} features, ${net.H} hidden units; ${EPOCHS} epochs × ${PER * classes.length} scribbles`);
for (let ep = 0; ep < EPOCHS; ep++) {
  const t0 = Date.now(), set = makeSet(PER, 0.3, 1.5);
  const lr = 0.002 * (ep < EPOCHS * 0.6 ? 1 : ep < EPOCHS * 0.85 ? 0.35 : 0.1);
  let loss = 0, nb = 0;
  for (let i = 0; i < set.length; i += 32) { loss += net.train(set.slice(i, i + 32), lr); nb++; }
  let line = `epoch ${String(ep + 1).padStart(2)}  loss ${(loss / nb).toFixed(3)}  test ${(accuracy(test) * 100).toFixed(1)}%`;
  if (heldOut.length) {
    const ok = heldOut.filter(h => { const p = net.forward(NN.features(h.s)); let b = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[b]) b = k; return classes[b] === h.ch; }).length;
    line += `  real ${ok}/${heldOut.length}`;
  }
  console.log(line + `  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
const saved = net.save();
// check the 8-bit copy reads as well as the original
const back = NN.Net.from(saved);
let same = 0; for (const { x } of test.slice(0, 500)) { const a = net.forward(x), b = back.forward(x); if (a.indexOf(Math.max(...a)) === b.indexOf(Math.max(...b))) same++; }
console.log(`8-bit copy agrees on ${same}/500`);
fs.writeFileSync(OUT, `/* Board — weights of the handwriting network (inknet.js), made by tools/train-inknet.js.
 * ${classes.length} characters, trained on random scribbles of the stroke templates and real handwriting. */
window.BoardInkNetWeights = ${JSON.stringify(saved)};
`);
console.log('wrote', path.relative(ROOT, OUT), (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');
