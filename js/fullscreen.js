// ============================================================
// PLEIN ÉCRAN — par défaut + bouton (coin haut droit, à côté du son)
// ============================================================
// Les navigateurs n'autorisent le plein écran qu'après une action du joueur : on le demande au
// 1er clic / à la 1re touche (si le réglage « plein écran par défaut » est actif). Le bouton ⛶
// bascule à tout moment ; quitter avec ce bouton désactive le plein écran automatique (mémorisé
// dans localStorage 'aa_fullscreen'). Échap quitte aussi, sans changer le réglage.
(() => {
  const STORE = 'aa_fullscreen';
  let auto = true;
  try { auto = localStorage.getItem(STORE) !== 'off'; } catch (e) { /* ignoré */ }
  const saveAuto = v => { auto = v; try { localStorage.setItem(STORE, v ? 'on' : 'off'); } catch (e) { /* ignoré */ } };

  const root = document.documentElement;
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const canFull = () => !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const enter = () => {
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req || isFull()) return;
    try {
      const p = req.call(root, { navigationUI: 'hide' });
      if (p && p.catch) p.catch(() => { /* refusé : on reste en fenêtre */ });
    } catch (e) { /* ignoré */ }
  };
  const exit = () => {
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (ex && isFull()) { try { const p = ex.call(document); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignoré */ } }
  };

  let btn = null;
  const paint = () => {
    if (!btn) return;
    btn.textContent = isFull() ? '🗗' : '⛶';
    btn.title = isFull() ? 'Quitter le plein écran' : 'Plein écran';
  };

  // 1re interaction : plein écran automatique (une fois par chargement de page)
  let triedAuto = false;
  const firstInteraction = e => {
    if (triedAuto) return;
    triedAuto = true;
    if (e.target && e.target.closest && e.target.closest('#fullscreen-toggle')) return;  // le bouton gère lui-même
    if (auto) enter();
  };

  window.addEventListener('DOMContentLoaded', () => {
    if (!canFull()) return;
    btn = document.createElement('button');
    btn.id = 'fullscreen-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Plein écran');
    btn.addEventListener('click', () => {
      if (isFull()) { saveAuto(false); exit(); }
      else { saveAuto(true); enter(); }
    });
    // dans la même pastille que le bouton son (créée par music.js), sinon seule
    const host = document.getElementById('music-control');
    if (host) host.insertBefore(btn, host.firstChild);
    else { btn.classList.add('fullscreen-alone'); document.body.appendChild(btn); }
    paint();
    ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, firstInteraction, { capture: true }));
    document.addEventListener('fullscreenchange', paint);
    document.addEventListener('webkitfullscreenchange', paint);
  });
})();
