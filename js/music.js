// ============================================================
// MUSIQUE — un thème par écran (accueil / draft / partie)
// ============================================================
// Fichiers : assets/music/menu.mp3, draft.mp3, game.mp3 (remplaçables à tout moment).
// La piste suit l'écran actif (.screen.active), quel que soit le code qui change d'écran :
// un MutationObserver surveille les classes des écrans. Fondu enchaîné entre deux thèmes, boucle.
// Les navigateurs bloquent le son avant toute interaction : la musique démarre au 1er clic/touche.
// Volume et coupure mémorisés dans localStorage ('aa_music'). Fichier absent → silence, sans erreur.
(() => {
  const TRACKS = {
    menu:  'assets/music/menu.mp3',
    draft: 'assets/music/draft.mp3',
    game:  'assets/music/game.mp3',
  };
  // Écran → piste ; tout écran non listé joue le thème du menu. null = silence (fondu de sortie).
  const SCREEN_TRACK = {
    'draft-screen':    'draft',
    'game-screen':     'game',
    'gameover-screen': null,
  };
  const FADE_MS = 1000;
  const STORE = 'aa_music';

  let settings = { volume: 0.5, muted: false };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) { /* ignoré */ }
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* ignoré */ } };
  const level = () => (settings.muted ? 0 : settings.volume);

  const players = {};          // nom → HTMLAudioElement (créé à la demande)
  const fades = new Map();     // audio → handle d'intervalle
  let current = null;          // piste voulue
  let unlocked = false;        // interaction utilisateur reçue

  function player(name) {
    if (!players[name]) {
      const a = new Audio(TRACKS[name]);
      a.loop = true;
      a.preload = name === 'menu' ? 'auto' : 'metadata';
      a.volume = 0;
      a.addEventListener('error', () => { a.dataset.missing = '1'; });
      players[name] = a;
    }
    return players[name];
  }

  function fade(a, target, done, ms = FADE_MS) {
    clearInterval(fades.get(a));
    const start = a.volume, t0 = performance.now();
    const h = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = Math.max(0, Math.min(1, start + (target - start) * k));
      if (k >= 1) { clearInterval(h); fades.delete(a); if (done) done(); }
    }, 40);
    fades.set(a, h);
  }

  function wanted() {
    const s = document.querySelector('.screen.active');
    const id = s && s.id;
    return id && id in SCREEN_TRACK ? SCREEN_TRACK[id] : 'menu';
  }

  // Le thème du menu commence par ~1,5 s très douce : on démarre juste après (1re lecture seulement).
  const START_AT = { menu: 1.5 };
  let firstStart = true;

  function startCurrent() {
    if (!current || !unlocked) return;
    const a = player(current);
    if (a.dataset.missing) return;
    if (a.paused && a.currentTime === 0 && START_AT[current]) {
      const t = START_AT[current];
      if (a.readyState >= 1) a.currentTime = t;
      else a.addEventListener('loadedmetadata', () => { if (a.currentTime < t) a.currentTime = t; }, { once: true });
    }
    const p = a.play();
    if (p && p.catch) p.catch(() => { /* lecture refusée ou fichier illisible : silence */ });
    // 1er démarrage : quasi immédiat ; ensuite fondu enchaîné normal entre les thèmes
    fade(a, level(), null, firstStart ? 150 : FADE_MS);
    firstStart = false;
    return p;
  }

  function sync() {
    const name = wanted();
    if (name === current) return;
    const old = current && players[current];
    current = name;
    if (old) fade(old, 0, () => { if (players[current] !== old) old.pause(); });
    startCurrent();
  }

  // ── Bouton son (coin haut droit) ──────────────────────────
  function buildControl() {
    const box = document.createElement('div');
    box.id = 'music-control';
    box.setAttribute('data-i18n-skip', '');
    box.innerHTML = `
      <button id="music-toggle" type="button" aria-label="Musique"></button>
      <input id="music-volume" type="range" min="0" max="100" step="1" aria-label="Volume">`;
    document.body.appendChild(box);
    const btn = box.querySelector('#music-toggle');
    const slider = box.querySelector('#music-volume');
    const paint = () => {
      btn.textContent = settings.muted || settings.volume === 0 ? '🔇' : settings.volume < 0.4 ? '🔉' : '🔊';
      btn.title = settings.muted ? 'Activer la musique' : 'Couper la musique';
      slider.value = Math.round(settings.volume * 100);
    };
    const apply = () => {
      const a = current && players[current];
      if (a) { clearInterval(fades.get(a)); fades.delete(a); a.volume = level(); }
      paint(); save();
    };
    btn.addEventListener('click', () => { settings.muted = !settings.muted; apply(); });
    slider.addEventListener('input', () => {
      settings.volume = slider.value / 100;
      if (settings.volume > 0) settings.muted = false;
      apply();
    });
    paint();
  }

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    startCurrent();
  }

  window.addEventListener('DOMContentLoaded', () => {
    buildControl();
    // Charger le thème du menu tout de suite (avant le 1er clic), pour qu'il soit prêt à jouer
    player('menu');
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, unlock, { capture: true }));
    const obs = new MutationObserver(sync);
    document.querySelectorAll('.screen').forEach(s => obs.observe(s, { attributes: true, attributeFilter: ['class'] }));
    sync();
    // Essayer de jouer sans attendre de clic : certains navigateurs l'autorisent (site déjà visité
    // souvent, réglage « son autorisé ») ; sinon on attend la 1re interaction.
    if (current && !unlocked) {
      const a = player(current);
      unlocked = true;
      const p = startCurrent();
      if (p && p.catch) p.catch(() => {   // refusé : on attend le 1er clic
        unlocked = false;
        firstStart = true;
        clearInterval(fades.get(a)); fades.delete(a);
        a.volume = 0;
      });
    }
  });

  // État lisible (débogage / tests) : piste voulue et lecteurs créés
  const state = () => ({
    current,
    unlocked,
    players: Object.fromEntries(Object.entries(players).map(([n, a]) => [n, {
      playing: !a.paused, volume: +a.volume.toFixed(2), missing: !!a.dataset.missing,
    }])),
  });
  window.Music = { sync, settings, state };
})();
