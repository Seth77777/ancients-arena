// ============================================================
// EFFETS DU DRAFT — bannière de tour, impact de ban, lueur du joueur actif,
// aperçu au survol, transition ban → sélection, sons
// ============================================================
// On compare l'état du draft à chaque renderDraft() (local, hôte ou invité en ligne : tous
// passent par là) avec l'état précédent pour savoir ce qui vient de se passer.
(() => {
  if (typeof Renderer === 'undefined') return;

  const COLORS = ['#00d2ff', '#ff6b35'];
  let prev = null;          // { phase, banned:[...], picks:[[],[]], cur }
  let pending = [];         // minuteries de bannières à annuler si l'état change vite

  const snap = g => ({
    phase:  g.draft.phase,
    banned: [...g.draft.banned],
    picks:  [g.draft.picks[0].slice(), g.draft.picks[1].slice()],
    cur:    g.draftCurrentPlayer(),
  });
  const isFresh = s => s.phase === 'ban' && s.banned.length === 0 && !s.picks[0].length && !s.picks[1].length;
  const sfx = n => window.SFX && window.SFX.play(n);
  const later = (fn, ms) => { pending.push(setTimeout(fn, ms)); };

  // ── 1. Bannière de tour ───────────────────────────────────
  function banner(playerIdx, phase) {
    const screen = document.getElementById('draft-screen');
    if (!screen || !screen.classList.contains('active')) return;
    screen.querySelectorAll('.dfx-banner').forEach(b => b.remove());
    const b = document.createElement('div');
    b.className = `dfx-banner dfx-${phase} dfx-p${playerIdx + 1}`;
    b.style.setProperty('--pc', COLORS[playerIdx]);
    b.innerHTML = `
      <div class="dfx-banner-player">Joueur ${playerIdx + 1}</div>
      <div class="dfx-banner-action">${phase === 'ban' ? 'Bannissement' : 'Sélection'}</div>`;
    screen.appendChild(b);
    sfx('whoosh');
    setTimeout(() => b.remove(), 1700);
  }

  // ── 6. Transition ban → sélection ─────────────────────────
  function phaseTransition() {
    const screen = document.getElementById('draft-screen');
    if (!screen) return;
    screen.querySelectorAll('.dfx-phase').forEach(b => b.remove());
    const o = document.createElement('div');
    o.className = 'dfx-phase';
    o.innerHTML = `
      <div class="dfx-phase-sub">Les bans sont terminés</div>
      <div class="dfx-phase-title">Phase de sélection</div>`;
    screen.appendChild(o);
    sfx('phase');
    setTimeout(() => o.remove(), 2300);
  }

  // ── 2. Impact du ban sur la carte du héros ────────────────
  function banImpact(typeId) {
    const card = document.querySelector(`#hero-pool .pool-hero-card[data-type-id="${typeId}"]`);
    if (card) {
      card.classList.remove('dfx-ban-hit');
      void card.offsetWidth;            // relancer l'animation
      card.classList.add('dfx-ban-hit');
    }
    // l'emplacement de ban qui vient de se remplir
    document.querySelectorAll('.ban-slot').forEach(s => {
      if (s.dataset.typeId === typeId) s.classList.add('dfx-slot-in');
    });
    sfx('ban');
  }
  function pickImpact(typeId) {
    const card = document.querySelector(`#hero-pool .pool-hero-card[data-type-id="${typeId}"]`);
    if (card) card.classList.add('dfx-pick-hit');
    document.querySelectorAll('.pick-slot').forEach(s => {
      if (s.dataset.typeId === typeId) s.classList.add('dfx-slot-in');
    });
    sfx('pick');
  }

  // ── 3 + 5. Classes d'état : joueur actif (lueur), mon tour (aperçu au survol) ──
  function stateClasses(g, s) {
    const screen = document.getElementById('draft-screen');
    if (!screen) return;
    screen.classList.toggle('dfx-phase-ban', s.phase === 'ban');
    screen.classList.toggle('dfx-phase-pick', s.phase === 'pick');
    screen.classList.toggle('dfx-turn-p1', s.cur === 0);
    screen.classList.toggle('dfx-turn-p2', s.cur === 1);
    const online = window.OnlineMode && window.OnlineMode.active;
    const mine = !online || s.cur === window.OnlineMode.playerIdx;
    screen.classList.toggle('dfx-my-turn', !!mine);
  }

  // ── Détection des évènements après chaque rendu ───────────
  const orig = Renderer.prototype.renderDraft;
  Renderer.prototype.renderDraft = function (...args) {
    const r = orig.apply(this, args);
    try {
      const g = this.game;
      if (g.phase !== 'draft') return r;
      const s = snap(g);
      // marquer les emplacements de ban / pick avec l'id du héros (pour les animer)
      ['p1', 'p2'].forEach((p, pi) => {
        const bans = s.banned.filter((id, i) => BAN_ORDER[i] === pi);
        document.querySelectorAll(`#${p}-bans .ban-slot`).forEach((el, i) => { if (bans[i]) el.dataset.typeId = bans[i]; });
        document.querySelectorAll(`#${p}-picks .pick-slot`).forEach((el, i) => { if (s.picks[pi][i]) el.dataset.typeId = s.picks[pi][i]; });
      });
      stateClasses(g, s);

      if (!prev || isFresh(s) && !isFresh(prev) || s.banned.length < prev.banned.length) {
        // nouveau draft : bannière d'ouverture
        pending.forEach(clearTimeout); pending = [];
        prev = s;
        later(() => banner(s.cur, s.phase), 350);
        return r;
      }

      const newBans  = s.banned.filter(id => !prev.banned.includes(id));
      const newPicks = [0, 1].flatMap(p => s.picks[p].filter(id => !prev.picks[p].includes(id)));
      newBans.forEach(banImpact);
      newPicks.forEach(pickImpact);

      const phaseChanged = s.phase !== prev.phase;
      const turnChanged  = phaseChanged || s.cur !== prev.cur;
      if (turnChanged) {
        pending.forEach(clearTimeout); pending = [];
        if (phaseChanged && s.phase === 'pick') {
          later(phaseTransition, newBans.length ? 650 : 0);
          later(() => banner(s.cur, s.phase), 2900);
        } else {
          later(() => banner(s.cur, s.phase), newBans.length || newPicks.length ? 650 : 0);
        }
      }
      prev = s;
    } catch (e) { /* les effets ne doivent jamais bloquer le draft */ }
    return r;
  };

  // Dernier pick : le jeu passe directement à la partie sans re-rendre le draft → son du pick
  window.addEventListener('DOMContentLoaded', () => {
    const gs = document.getElementById('game-screen');
    if (gs) new MutationObserver(() => {
      if (gs.classList.contains('active') && prev && prev.phase === 'pick') { sfx('pick'); prev = null; }
    }).observe(gs, { attributes: true, attributeFilter: ['class'] });

    // Survol d'un héros disponible : petit tic
    const pool = document.getElementById('hero-pool');
    if (pool) pool.addEventListener('mouseover', e => {
      const card = e.target.closest('.pool-hero-card');
      if (!card || card.contains(e.relatedTarget)) return;
      if (card.classList.contains('pool-banned') || card.classList.contains('pool-role-blocked')
          || card.className.includes('pool-picked')) return;
      if (!document.getElementById('draft-screen').classList.contains('dfx-my-turn')) return;
      sfx('tick');
    });
  });
})();
