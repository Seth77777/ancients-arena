// ============================================================
// RÉSEAU AlphaZero — inférence ONNX (onnxruntime-node dans Node, onnxruntime-web dans le
// navigateur : le module `ort` est injecté par l'appelant, ce fichier n'en dépend pas).
//
//   const net = await AZNet.load(ort, 'gen-0003.onnx');
//   const { priors, value } = await net.predict(state);   // priors : Map(action → probabilité)
// ============================================================

import { encodeState, actionIndex, C_PLANES, G_DIM, N } from './encode.js';

export class AZNet {
  constructor(ort, session, name) {
    this.ort = ort;
    this.session = session;
    this.name = name;
    this.calls = 0;
    this.ms = 0;
  }

  /** @param {object} ort  module onnxruntime ; @param {string|Uint8Array} model  chemin ou octets */
  static async load(ort, model, opts = {}) {
    const session = await ort.InferenceSession.create(model, {
      executionProviders: opts.executionProviders || ['cpu'],
      intraOpNumThreads: opts.threads ?? 1,
      graphOptimizationLevel: 'all',
    });
    return new AZNet(ort, session, typeof model === 'string' ? model : 'modèle');
  }

  /** Inférence brute sur un lot d'états encodés. */
  async run(encoded) {
    const b = encoded.length;
    const planes = new Float32Array(b * C_PLANES * N * N);
    const glob = new Float32Array(b * G_DIM);
    encoded.forEach((e, i) => { planes.set(e.planes, i * C_PLANES * N * N); glob.set(e.global, i * G_DIM); });
    const t0 = performance.now();
    const out = await this.session.run({
      planes: new this.ort.Tensor('float32', planes, [b, C_PLANES, N, N]),
      global: new this.ort.Tensor('float32', glob, [b, G_DIM]),
    });
    this.ms += performance.now() - t0;
    this.calls++;
    const P = out.policy.dims[1];
    return encoded.map((_, i) => ({ logits: out.policy.data.subarray(i * P, (i + 1) * P), value: out.value.data[i] }));
  }

  /**
   * Priors sur les actions légales (softmax des logits masqué) et valeur pour le camp qui joue.
   * Des actions partageant un même indice de politique se partagent sa probabilité.
   */
  async predict(state, actions = state.legalActions({ excludeGeneric: true })) {
    const enc = encodeState(state);
    const [{ logits, value }] = await this.run([enc]);
    return { ...priorsFromLogits(state, actions, logits, enc.me), value };
  }
}

export function priorsFromLogits(state, actions, logits, me) {
  const idx = actions.map(a => actionIndex(state, a, me));
  let max = -Infinity;
  for (const i of idx) if (i >= 0 && logits[i] > max) max = logits[i];
  const count = new Map();
  for (const i of idx) if (i >= 0) count.set(i, (count.get(i) || 0) + 1);
  let sum = 0;
  const raw = idx.map(i => { if (i < 0) return 0; const e = Math.exp(logits[i] - max) / count.get(i); sum += e; return e; });
  const priors = new Map();
  actions.forEach((a, k) => priors.set(a, sum > 0 ? raw[k] / sum : 1 / actions.length));
  return { priors, indices: idx };
}
