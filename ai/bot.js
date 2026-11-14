// ============================================================
// INTERFACE COMMUNE DES BOTS
//
//   const action = bot.chooseAction(state, { timeBudgetMs });
//
// - `state` : GameState du moteur (engine/). Le bot NE DOIT PAS le modifier : il travaille sur
//   des clones (state.clone()).
// - Renvoie une action du format engine/actions.js, qui doit être acceptée par state.apply().
// - Le bot joue aussi le draft (BAN / PICK) : il est appelé dès que c'est au camp qu'il contrôle.
// - `newGame(seed)` est appelé au début de chaque partie (graine propre au bot → parties
//   reproductibles).
// - Utilisable dans Node (arène, self-play) comme dans le navigateur (Labo IA).
// ============================================================

import { Rng, isGenericHero, RUNE_LIST } from '../engine/index.js';

export class Bot {
  /** @param {object} [opts] { seed, name } */
  constructor(opts = {}) {
    this.opts = opts;
    this.name = opts.name || this.constructor.name;
    this.rng = new Rng(opts.seed ?? 1);
  }

  /** Début de partie : réinitialise l'aléatoire interne du bot. */
  newGame(seed) {
    this.rng = new Rng((seed ^ hashName(this.name)) >>> 0);
  }

  /** @returns {object} action */
  chooseAction(state, { timeBudgetMs } = {}) {
    throw new Error(`${this.name}.chooseAction() non implémenté`);
  }
}

function hashName(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// ── Outils partagés ──────────────────────────────────────────────────────────────────────

/** Vrai si les règles acceptent l'action (essai sur un clone jetable). */
export function isAccepted(state, action) {
  return state.clone().apply(action, { trusted: true });
}

/**
 * Draft aléatoire « raisonnable » commun aux bots de référence : bans et picks tirés au hasard
 * parmi les héros à kit personnalisé (jamais les génériques), rune au hasard.
 * Commun aux bots de référence pour que les comparaisons portent sur le jeu, pas sur le draft.
 */
export function randomDraftAction(state, rng) {
  const ids = state.legalActions({ excludeGeneric: true })
    .map(a => a.hero).filter((id, i, arr) => arr.indexOf(id) === i && !isGenericHero(id));
  const hero = ids[rng.int(ids.length)];
  if (state.draft.phase === 'ban') return { type: 'BAN', hero };
  return { type: 'PICK', hero, rune: RUNE_LIST[rng.int(RUNE_LIST.length)].id };
}

export const END_TURN = Object.freeze({ type: 'END_TURN' });
