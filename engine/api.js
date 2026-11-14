// ============================================================
// API DE RECHERCHE — ajoutée au prototype de GameState
//   clone(), legalActions(), apply(), undo(), isTerminal(), winner(),
//   currentPlayer(), currentUnit(), hash()
// ============================================================

import { GameState, NULL_STATS } from './game-state.js';
import { cloneGameState, restoreFrom } from './clone.js';
import { hashGameState } from './hash.js';
import { legalActions, applyAction } from './actions.js';

const P = GameState.prototype;

/** Copie indépendante de l'état (sans UI, sans stats, sans journal). */
P.clone = function clone() {
  return cloneGameState(this, NULL_STATS);
};

/** Actions jouables (voir engine/actions.js pour le format et les options). */
P.legalActions = function (opts) {
  return legalActions(this, opts);
};

/**
 * Applique une action ; renvoie true si elle a été acceptée (sinon l'état est inchangé).
 * Options :
 *   undoable: true  → un instantané est empilé, undo() permet de revenir en arrière ;
 *   trusted: true   → pas d'instantané de sécurité avant un sort : si le sort est refusé,
 *                     l'état peut avoir été modifié (à réserver aux clones jetables).
 */
P.apply = function apply(action, opts) {
  let snap = null;
  if (opts && opts.undoable) snap = cloneGameState(this, NULL_STATS);
  const ok = applyAction(this, action, opts);
  if (ok) {
    if (snap) (this._undoStack ??= []).push(snap);
    if (this.actionLog) this.actionLog.push(action);
  }
  return ok;
};

/**
 * Annule la dernière action appliquée avec { undoable: true }.
 * Restaure l'instantané (RNG compris) en conservant les crochets ui/stats et le journal.
 */
P.undo = function undo() {
  const snap = this._undoStack && this._undoStack.pop();
  if (!snap) return false;
  restoreFrom(this, snap);
  if (this.actionLog) this.actionLog.pop();
  return true;
};

P.isTerminal = function () { return this.phase === 'gameover'; };

/** 0 ou 1 = camp vainqueur, null = match nul ou partie en cours. */
P.winner = function () { return this.phase === 'gameover' ? this.winnerIdx : null; };

/** Joueur (0/1) qui doit jouer — draft compris. -1 si partie terminée. */
P.currentPlayer = function () {
  if (this.phase === 'draft') return this.draftCurrentPlayer();
  if (this.phase === 'playing') return this.currentHero ? this.currentHero.playerIdx : -1;
  return -1;
};

/** Héros dont c'est le tour (null pendant le draft). */
P.currentUnit = function () { return this.phase === 'playing' ? this.currentHero : null; };

/** Hash Zobrist 53 bits (voir engine/hash.js). */
P.hash = function () { return hashGameState(this); };

export { GameState };
