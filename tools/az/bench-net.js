// Benchmark réseau + MCTS AlphaZero : encodage, inférence ONNX, décision à N simulations.
// Usage : node tools/az/bench-net.js <modele.onnx> [--sims 8,24,48] [--threads 1]
import { createRequire } from 'node:module';
import { newGame, Rng } from '../../engine/index.js';
import { randomSetup } from '../../ai/match.js';
import { AZNet } from '../../ai/nn/net.js';
import { AZMCTS } from '../../ai/mcts/az-mcts.js';
import { encodeState } from '../../ai/nn/encode.js';
import { randomPlayout } from '../../tests/helpers.mjs';
import { parseArgs } from '../arena.js';

const require = createRequire(import.meta.url);
const ort = require('onnxruntime-node');
const { pos, o } = parseArgs(process.argv.slice(2));
const net = await AZNet.load(ort, pos[0], { threads: +(o.threads ?? 1) });
const states = [];
for (let s = 1; states.length < 20; s++) {
  const g = newGame({ seed: s, setup: randomSetup(s, ['solo', 'dpt']) });
  randomPlayout(g, s, { maxActions: 150 + 13 * s });
  if (!g.isTerminal()) states.push(g);
}
let t = performance.now();
for (let k = 0; k < 200; k++) encodeState(states[k % states.length]);
console.log(`encodage : ${((performance.now() - t) / 200).toFixed(2)} ms/état`);
for (let k = 0; k < 10; k++) await net.predict(states[k % states.length]);
net.ms = 0; net.calls = 0;
t = performance.now();
for (let k = 0; k < 100; k++) await net.predict(states[k % states.length]);
console.log(`predict (encodage + inférence + priors) : ${((performance.now() - t) / 100).toFixed(2)} ms ; inférence seule ${(net.ms / net.calls).toFixed(2)} ms`);
for (const b of [1, 8]) {
  const enc = states.slice(0, b).map(encodeState);
  t = performance.now();
  for (let k = 0; k < 20; k++) await net.run(enc);
  console.log(`lot de ${b} : ${((performance.now() - t) / 20).toFixed(2)} ms (${((performance.now() - t) / 20 / b).toFixed(2)} ms/état)`);
}
for (const sims of String(o.sims ?? '8,24,48').split(',').map(Number)) {
  const m = new AZMCTS({ net, rng: new Rng(1), sims });
  t = performance.now();
  for (let k = 0; k < 5; k++) await m.decide(states[k]);
  console.log(`décision MCTS à ${sims} simulations : ${((performance.now() - t) / 5).toFixed(0)} ms`);
}
