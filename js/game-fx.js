// ============================================================
// EFFETS SONORES EN JEU — changement de héros / nouveau tour
// ============================================================
// Enveloppe Renderer.prototype.updateUI (appelé en local, par l'hôte et par l'invité en ligne).
// Après chaque mise à jour, compare le héros courant et le numéro de tour au précédent :
//   - nouveau tour (globalTurn augmente) → SFX 'round'
//   - même tour, autre héros             → SFX 'hero'
// Le tout premier état d'une partie ne joue rien (le son de sélection vient d'être joué).
(() => {
  if (typeof Renderer === 'undefined' || !Renderer.prototype.updateUI) return;

  const sfx = n => { try { window.SFX && window.SFX.play(n); } catch (e) { /* ignoré */ } };
  let prev = null;   // { turn, heroKey }

  const orig = Renderer.prototype.updateUI;
  Renderer.prototype.updateUI = function (...args) {
    const r = orig.apply(this, args);
    try {
      const g = this.game;
      const screen = document.getElementById('game-screen');
      if (!g || g.phase !== 'playing' || !screen || !screen.classList.contains('active')) { prev = null; return r; }
      const h = g.currentHero;
      const cur = { turn: g.globalTurn, heroKey: h ? (h.instanceId ?? `${h.playerIdx}:${h.id}`) : null };
      if (prev) {
        if (cur.turn > prev.turn) sfx('round');
        else if (cur.turn === prev.turn && cur.heroKey !== prev.heroKey && cur.heroKey !== null) sfx('hero');
        // tour qui recule = nouvelle partie : pas de son
      }
      prev = cur;
    } catch (e) { /* les effets ne doivent jamais casser le jeu */ }
    return r;
  };
})();
