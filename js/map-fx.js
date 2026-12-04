// ============================================================
// CARTE — calque d'animations (purement visuel)
// ============================================================
// Un 2e canvas transparent posé exactement sur #game-canvas (pointer-events: none : les clics
// passent au plateau). Boucle requestAnimationFrame à ~30 i/s, seulement quand l'écran de jeu
// est affiché :
//   - zone à gold : bande de lumière qui balaie la zone + petites étincelles ;
//   - zones de soin : lueur verte qui respire + particules « + » qui montent ;
//   - héros actif : halo pulsé à la couleur de son joueur.
// Avec « réduire les animations » (système), on dessine un état fixe, sans mouvement.
(() => {
  if (typeof CELL_SIZE === 'undefined' || typeof MAP_SIZE === 'undefined') return;
  const cs = CELL_SIZE, SIZE = cs * MAP_SIZE;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let fx, ctx, base;
  const zoneCells = [], centerKeys = new Set(), healCells = [];
  let zoneMin = 0, zoneSpan = 1;

  function init() {
    base = document.getElementById('game-canvas');
    const wrap = document.getElementById('canvas-wrapper');
    if (!base || !wrap) return false;
    fx = document.createElement('canvas');
    fx.id = 'fx-canvas';
    fx.width = fx.height = SIZE;
    fx.setAttribute('aria-hidden', 'true');
    wrap.appendChild(fx);
    ctx = fx.getContext('2d');

    ZONES.forEach(z => z.cells.forEach(p => zoneCells.push(p)));
    ZONE_CENTER_CELL_SET.forEach(k => centerKeys.add(k));
    HEAL_ZONES.forEach(h => h.cells.forEach(p => healCells.push({ ...p, pi: h.playerIdx })));
    const diag = zoneCells.map(p => p.x + p.y);
    zoneMin = Math.min(...diag); zoneSpan = Math.max(1, Math.max(...diag) - zoneMin);
    return true;
  }

  // Calque aligné au pixel près sur le plateau (sa taille CSS change avec la fenêtre)
  let lastRect = '';
  function align() {
    // zone de dessin du plateau = sa boîte moins la bordure (clientLeft/Top = épaisseur de bordure)
    const l = base.offsetLeft + base.clientLeft, tp = base.offsetTop + base.clientTop;
    const r = `${l},${tp},${base.clientWidth},${base.clientHeight}`;
    if (r === lastRect) return;
    lastRect = r;
    Object.assign(fx.style, {
      left: l + 'px', top: tp + 'px',
      width: base.clientWidth + 'px', height: base.clientHeight + 'px',
    });
  }

  const sparks = [], motes = [];
  const rnd = (a, b) => a + Math.random() * (b - a);

  function drawGold(t) {
    // Bande de lumière en diagonale : un passage lent (3 s) toutes les 12 s, puis repos
    const PERIOD = 12000, SWEEP = 3000;
    const tt = t % PERIOD;
    if (tt < SWEEP) {
      const p = (tt / SWEEP) * 1.6 - 0.3;
      for (const c of zoneCells) {
        const d = (c.x + c.y - zoneMin) / zoneSpan - p;
        const a = Math.max(0, 1 - Math.abs(d) / 0.12) * (centerKeys.has(`${c.x},${c.y}`) ? 0.18 : 0.12);
        if (a > 0.01) { ctx.fillStyle = `rgba(255,236,160,${a.toFixed(3)})`; ctx.fillRect(c.x * cs, c.y * cs, cs, cs); }
      }
    }
    // Étincelles (rares)
    if (zoneCells.length && Math.random() < 0.025) {
      const c = zoneCells[Math.floor(Math.random() * zoneCells.length)];
      sparks.push({ x: c.x * cs + rnd(5, cs - 5), y: c.y * cs + rnd(5, cs - 5), born: t, life: rnd(600, 1100), s: rnd(2.5, 4.5) });
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i], k = (t - s.born) / s.life;
      if (k >= 1) { sparks.splice(i, 1); continue; }
      const a = Math.sin(k * Math.PI), r = s.s * (0.6 + 0.4 * a);
      ctx.fillStyle = `rgba(255,244,200,${(a * 0.9).toFixed(3)})`;
      ctx.beginPath();                      // étoile à 4 branches
      ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + r * 0.25, s.y - r * 0.25); ctx.lineTo(s.x + r, s.y);
      ctx.lineTo(s.x + r * 0.25, s.y + r * 0.25); ctx.lineTo(s.x, s.y + r); ctx.lineTo(s.x - r * 0.25, s.y + r * 0.25);
      ctx.lineTo(s.x - r, s.y); ctx.lineTo(s.x - r * 0.25, s.y - r * 0.25); ctx.closePath(); ctx.fill();
    }
  }

  function drawHeal(t) {
    // Lueur verte qui respire sur toute la zone + particules « + » qui montent
    const a = 0.07 + 0.06 * Math.sin(t / 850);
    ctx.fillStyle = `rgba(80,230,140,${a.toFixed(3)})`;
    for (const c of healCells) ctx.fillRect(c.x * cs, c.y * cs, cs, cs);
    if (healCells.length && Math.random() < 0.14) {
      const c = healCells[Math.floor(Math.random() * healCells.length)];
      motes.push({ x: c.x * cs + rnd(6, cs - 6), y: c.y * cs + rnd(cs * 0.5, cs - 4), born: t, life: rnd(900, 1500) });
    }
    ctx.lineWidth = 1.6;
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i], k = (t - m.born) / m.life;
      if (k >= 1) { motes.splice(i, 1); continue; }
      const y = m.y - k * 16, al = Math.sin(k * Math.PI) * 0.75, r = 2.4;
      ctx.strokeStyle = `rgba(140,255,180,${al.toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(m.x - r, y); ctx.lineTo(m.x + r, y); ctx.moveTo(m.x, y - r); ctx.lineTo(m.x, y + r); ctx.stroke();
    }
  }

  function drawActive(t) {
    const h = window.game && window.game.currentHero;
    if (!h || !h.isAlive || !h.position) return;
    const cx = h.position.x * cs + cs / 2, cy = h.position.y * cs + cs / 2 - 1;
    const rgb = h.playerIdx === 0 ? '0,210,255' : '255,107,53';
    const k = reduce ? 0.5 : (Math.sin(t / 420) + 1) / 2;
    ctx.save();
    ctx.shadowColor = `rgba(${rgb},0.9)`;
    ctx.shadowBlur = 8 + 8 * k;
    ctx.strokeStyle = `rgba(${rgb},${(0.55 + 0.4 * k).toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, cs / 2 + 1 + 2.5 * k, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // onde qui s'élargit et s'efface
    if (!reduce) {
      const w = (t % 1400) / 1400;
      ctx.strokeStyle = `rgba(${rgb},${((1 - w) * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, cs / 2 + 2 + w * 10, 0, Math.PI * 2); ctx.stroke();
    }
  }

  let last = 0, cleared = true;
  function frame(t) {
    requestAnimationFrame(frame);
    const screen = document.getElementById('game-screen');
    if (!screen || !screen.classList.contains('active') || !window.game || window.game.phase !== 'playing') {
      if (!cleared) { ctx.clearRect(0, 0, SIZE, SIZE); cleared = true; sparks.length = motes.length = 0; }
      return;
    }
    if (t - last < 33) return;              // ~30 images/s
    last = t;
    cleared = false;
    align();
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (reduce) { drawActive(0); return; }
    drawHeal(t);
    drawGold(t);
    drawActive(t);
  }

  // Journal de combat repliable (flèche dans son en-tête ; état mémorisé dans localStorage)
  function initLogToggle() {
    const body = document.getElementById('map-body'), btn = document.getElementById('log-toggle');
    const panel = document.getElementById('log-panel');
    if (!body || !btn || !panel) return;
    const KEY = 'aa_log_hidden';
    const set = hidden => {
      body.classList.toggle('log-collapsed', hidden);
      const lbl = hidden ? 'Afficher le journal' : 'Masquer le journal';
      btn.title = lbl; btn.setAttribute('aria-label', lbl);
      btn.setAttribute('aria-expanded', String(!hidden));
      try { localStorage.setItem(KEY, hidden ? '1' : '0'); } catch (e) { /* ignoré */ }
      if (!hidden) { const log = document.getElementById('combat-log'); if (log) log.scrollTop = log.scrollHeight; }
    };
    let hidden = false;
    try { hidden = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignoré */ }
    set(hidden);
    btn.addEventListener('click', e => { e.stopPropagation(); set(!body.classList.contains('log-collapsed')); });
    // replié : toute la languette rouvre le journal
    panel.addEventListener('click', () => { if (body.classList.contains('log-collapsed')) set(false); });
  }

  window.addEventListener('DOMContentLoaded', () => {
    initLogToggle();
    if (init()) requestAnimationFrame(frame);
  });
})();
