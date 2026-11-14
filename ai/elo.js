// ============================================================
// CLASSEMENT ELO DE TOUS LES BOTS
//
// Les résultats bruts de toutes les confrontations sont conservés (victoires / nuls / défaites
// par paire de bots). Le classement est recalculé à partir de TOUTES les parties par maximum de
// vraisemblance (modèle de Bradley-Terry, comme BayesElo/Ordo) : contrairement à l'Elo
// incrémental, il ne dépend pas de l'ordre des matchs.
//   - un nul compte une demi-victoire pour chacun ;
//   - un léger a priori (1 nul virtuel par paire) évite les classements infinis à 100 % ;
//   - échelle Elo (400 points = rapport de force de 10), ancre : `random` = 1000 s'il existe,
//     sinon moyenne = 1000.
// ============================================================

/** Clé canonique d'une paire (ordre alphabétique). */
export function pairKey(a, b) { return a < b ? `${a}|${b}` : `${b}|${a}`; }

/** Ajoute un résultat à la table { "A|B": { a, b, winsA, winsB, draws } }. */
export function addResult(table, botA, botB, winnerName) {
  const k = pairKey(botA, botB);
  const [a, b] = botA < botB ? [botA, botB] : [botB, botA];
  const e = (table[k] ??= { a, b, winsA: 0, winsB: 0, draws: 0 });
  if (winnerName === null) e.draws++;
  else if (winnerName === a) e.winsA++;
  else e.winsB++;
  return table;
}

/**
 * Classement Elo à partir de la table des résultats.
 * @returns {Array<{ bot, elo, games, score }>} trié du meilleur au moins bon
 */
export function computeRatings(table, { prior = 1, anchor = 'random', iterations = 2000 } = {}) {
  const bots = new Set();
  for (const e of Object.values(table)) { bots.add(e.a); bots.add(e.b); }
  const names = [...bots];
  if (!names.length) return [];
  const idx = new Map(names.map((n, i) => [n, i]));
  const n = names.length;
  // W[i][j] = points marqués par i contre j ; N[i][j] = parties entre i et j (a priori compris)
  const W = names.map(() => new Float64Array(n)), N = names.map(() => new Float64Array(n));
  const games = new Float64Array(n), score = new Float64Array(n);
  for (const e of Object.values(table)) {
    const i = idx.get(e.a), j = idx.get(e.b);
    const tot = e.winsA + e.winsB + e.draws;
    W[i][j] += e.winsA + e.draws / 2 + prior / 2;
    W[j][i] += e.winsB + e.draws / 2 + prior / 2;
    N[i][j] += tot + prior; N[j][i] += tot + prior;
    games[i] += tot; games[j] += tot;
    score[i] += e.winsA + e.draws / 2; score[j] += e.winsB + e.draws / 2;
  }
  // Algorithme MM (Hunter 2004) : gamma_i = W_i / Σ_j N_ij / (gamma_i + gamma_j)
  let g = new Float64Array(n).fill(1);
  for (let it = 0; it < iterations; it++) {
    const ng = new Float64Array(n);
    let maxDelta = 0;
    for (let i = 0; i < n; i++) {
      let w = 0, d = 0;
      for (let j = 0; j < n; j++) {
        if (i === j || N[i][j] === 0) continue;
        w += W[i][j];
        d += N[i][j] / (g[i] + g[j]);
      }
      ng[i] = d > 0 ? w / d : g[i];
    }
    // normalisation (moyenne géométrique = 1)
    const lg = ng.reduce((s, v) => s + Math.log(v), 0) / n;
    for (let i = 0; i < n; i++) { ng[i] /= Math.exp(lg); maxDelta = Math.max(maxDelta, Math.abs(ng[i] - g[i])); }
    g = ng;
    if (maxDelta < 1e-10) break;
  }
  const elo = Array.from(g, v => 400 * Math.log10(v));
  const ref = idx.has(anchor) ? elo[idx.get(anchor)] : elo.reduce((s, v) => s + v, 0) / n;
  return names
    .map((bot, i) => ({ bot, elo: Math.round(1000 + elo[i] - ref), games: games[i], score: games[i] ? score[i] / games[i] : 0 }))
    .sort((x, y) => y.elo - x.elo);
}

/** Intervalle de Wilson à 95 % pour une proportion (nuls comptés à moitié). */
export function wilson(points, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = points / n, d = 1 + z * z / n;
  const c = p + z * z / (2 * n), r = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - r) / d, (c + r) / d];
}
