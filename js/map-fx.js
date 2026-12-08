// ============================================================
// CARTE — calque d'animations (purement visuel)
// ============================================================
// Un 2e canvas transparent posé exactement sur #game-canvas (pointer-events: none : les clics
// passent au plateau). Boucle requestAnimationFrame à ~30 i/s, seulement quand l'écran de jeu
// est affiché :
//   - zone à gold : bande de lumière qui balaie la zone + petites étincelles ;
//   - zones de soin : lueur verte qui respire + particules « + » qui montent ;
//   - héros actif : halo pulsé à la couleur de son joueur ;
//   - survol : case visée éclairée, et en mode déplacement chemin prévu + coût en PM ;
//   - déplacement : le héros glisse case par case (position affichée seulement) ;
//   - chiffres flottants : dégâts en rouge, soins en vert, d'après les PV.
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
    // Lueur qui respire sur toute la zone + particules « + » qui montent. La couleur suit
    // l'efficacité de la zone (vert → orange, voir healZonePct) ; à 0 % la lueur reste au minimum
    // (la zone rend toujours du mana).
    const pct = healZonePct(window.game?.globalTurn ?? 1);
    const e = pct / HEAL_HEAL_PCT, hue = Math.round(10 + 140 * e), f = 0.35 + 0.65 * e;
    const a = (0.07 + 0.06 * Math.sin(t / 850)) * f;
    ctx.fillStyle = `hsla(${hue}, 75%, 61%, ${a.toFixed(3)})`;
    for (const c of healCells) ctx.fillRect(c.x * cs, c.y * cs, cs, cs);
    if (healCells.length && Math.random() < 0.14 * f) {
      const c = healCells[Math.floor(Math.random() * healCells.length)];
      motes.push({ x: c.x * cs + rnd(6, cs - 6), y: c.y * cs + rnd(cs * 0.5, cs - 4), born: t, life: rnd(900, 1500) });
    }
    ctx.lineWidth = 1.6;
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i], k = (t - m.born) / m.life;
      if (k >= 1) { motes.splice(i, 1); continue; }
      const y = m.y - k * 16, al = Math.sin(k * Math.PI) * 0.75, r = 2.4;
      ctx.strokeStyle = `hsla(${hue}, 100%, 77%, ${(al * f).toFixed(3)})`;
      ctx.beginPath(); ctx.moveTo(m.x - r, y); ctx.lineTo(m.x + r, y); ctx.moveTo(m.x, y - r); ctx.lineTo(m.x, y + r); ctx.stroke();
    }
  }

  // ── Survol : case visée éclairée ; en mode déplacement, chemin prévu + coût en PM ──
  let hover = null;                         // { x, y } case sous la souris, ou null
  function initHover() {
    base.addEventListener('mousemove', e => {
      const r = base.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left - base.clientLeft) / base.clientWidth * MAP_SIZE);
      const y = Math.floor((e.clientY - r.top - base.clientTop) / base.clientHeight * MAP_SIZE);
      hover = x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE ? { x, y } : null;
    });
    base.addEventListener('mouseleave', () => { hover = null; });
  }

  // Chemin le plus court (droit = 1 PM, diagonale = 2 PM), mêmes obstacles que le moteur :
  // murs et héros (sauf Danse des morts), pièges ennemis infranchissables sauf en destination.
  // Purement visuel : le moteur recalcule et valide le déplacement lui-même.
  function computePath(dest) {
    const g = window.game, h = g && g.currentHero;
    if (!h || !h.position) return null;
    const N = MAP_SIZE, ghost = !!(h.items && h.items.includes('danse_des_morts'));
    const block = new Uint8Array(N * N);
    for (const p of g.players) for (const o of p.heroes) {
      if (o && o.isAlive && o !== h && o.position) block[o.position.y * N + o.position.x] = 1;
    }
    const trap = new Uint8Array(N * N);   // tous les pièges ennemis (passage en diagonale fermé entre eux)
    for (const t of g.traps || []) {
      if (t.playerIdx === h.playerIdx) continue;
      trap[t.y * N + t.x] = 1;
      if (!(t.x === dest.x && t.y === dest.y)) block[t.y * N + t.x] = 2;
    }
    // Mur Astral de Nova ennemi : infranchissable (même règle que le moteur, _markNovaWalls)
    for (const p of g.players) for (const n of p.heroes) {
      if (!n || !n.isAlive || n.playerIdx === h.playerIdx || !n.novaWalls) continue;
      for (const w of n.novaWalls) for (const c of w.cells) block[c.y * N + c.x] = 2;
    }
    // même règle que le moteur (_cornerCut) : pas de diagonale entre deux cases bloquées dont un piège
    const cornerCut = (x, y, dx, dy) => {
      if (!dx || !dy) return false;
      const a = y * N + x + dx, b = (y + dy) * N + x;
      if (!trap[a] && !trap[b]) return false;
      return (trap[a] || (!ghost && isWall(x + dx, y))) && (trap[b] || (!ghost && isWall(x, y + dy)));
    };
    const start = h.position.y * N + h.position.x, goal = dest.y * N + dest.x;
    const dist = new Int16Array(N * N).fill(-1), prev = new Int32Array(N * N).fill(-1);
    const buckets = [[start]]; dist[start] = 0;
    const max = g.movementLeft || 0;
    const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 2], [1, -1, 2], [-1, 1, 2], [-1, -1, 2]];
    for (let c = 0; c <= max; c++) {
      const b = buckets[c]; if (!b) continue;
      for (const i of b) {
        if (dist[i] !== c) continue;
        if (i === goal) {
          const path = [];
          for (let k = i; k !== -1; k = prev[k]) path.push({ x: k % N, y: (k / N) | 0 });
          return { cost: c, path: path.reverse() };
        }
        const x = i % N, y = (i / N) | 0;
        for (const [dx, dy, w] of NB) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
          if (cornerCut(x, y, dx, dy)) continue;
          const j = ny * N + nx, nc = c + w;
          if (nc > max || block[j] === 2) continue;
          if (!ghost && (block[j] === 1 || isWall(nx, ny))) continue;
          if (dist[j] !== -1 && dist[j] <= nc) continue;
          dist[j] = nc; prev[j] = i;
          (buckets[nc] = buckets[nc] || []).push(j);
        }
      }
    }
    return null;
  }

  let pathCache = { key: '', res: null };
  function drawHover(t) {
    const g = window.game, r = window.renderer;
    if (!hover || !g || !r || isWall(hover.x, hover.y) || r.moveAnim) return;
    const mode = g.actionMode;
    const inMove = mode === 'move' && (r.highlightMove || []).some(c => c.x === hover.x && c.y === hover.y);
    const px = hover.x * cs, py = hover.y * cs;

    if (inMove) {
      const h = g.currentHero;
      const key = `${hover.x},${hover.y},${h && h.position && h.position.x},${h && h.position && h.position.y},${g.movementLeft}`;
      if (pathCache.key !== key) pathCache = { key, res: computePath(hover) };
      const res = pathCache.res;
      if (res && res.path.length > 1) {
        const pts = res.path.map(p => [p.x * cs + cs / 2, p.y * cs + cs / 2]);
        // trait pointillé qui avance vers la destination
        ctx.save();
        ctx.strokeStyle = 'rgba(190,230,255,0.85)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.setLineDash([2, 7]); ctx.lineDashOffset = -(t / 40) % 9;
        ctx.shadowColor = 'rgba(80,180,255,0.9)'; ctx.shadowBlur = 6;
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
        ctx.restore();
        // une pastille par case traversée
        ctx.fillStyle = 'rgba(200,235,255,0.9)';
        for (let i = 1; i < pts.length - 1; i++) { ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], 2.6, 0, Math.PI * 2); ctx.fill(); }
      }
      cellGlow(px, py, '130,205,255', t);
      if (res) {                            // coût du déplacement au-dessus de la case
        const label = `−${res.cost} PM`;
        ctx.font = 'bold 11px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const w = ctx.measureText(label).width + 10, lx = px + cs / 2, ly = py - 9;
        ctx.fillStyle = 'rgba(8,20,35,0.88)';
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(lx - w / 2, ly - 8, w, 16, 8); else ctx.rect(lx - w / 2, ly - 8, w, 16); ctx.fill();
        ctx.strokeStyle = 'rgba(130,205,255,0.8)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#d6efff'; ctx.fillText(label, lx, ly + 0.5);
      }
      return;
    }
    const rgb = mode === 'attack' ? '255,120,100' : mode === 'spell' ? '205,150,255' : '255,255,255';
    cellGlow(px, py, rgb, t, mode ? 1 : 0.6);
  }
  function cellGlow(px, py, rgb, t, strength = 1) {
    const k = reduce ? 0.5 : (Math.sin(t / 260) + 1) / 2;
    ctx.fillStyle = `rgba(${rgb},${(0.10 * strength).toFixed(3)})`;
    ctx.fillRect(px, py, cs, cs);
    ctx.save();
    ctx.strokeStyle = `rgba(${rgb},${((0.6 + 0.35 * k) * strength).toFixed(3)})`;
    ctx.lineWidth = 2; ctx.shadowColor = `rgba(${rgb},0.9)`; ctx.shadowBlur = 8 * strength;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(px + 2, py + 2, cs - 4, cs - 4, 5); else ctx.rect(px + 2, py + 2, cs - 4, cs - 4);
    ctx.stroke(); ctx.restore();
  }

  // ── Déplacement animé : le héros glisse case par case le long de son chemin ──
  // On enveloppe moveHero (aucune règle ne change) : chemin calculé juste avant, puis animation
  // de la position affichée (renderer.moveAnim), la position réelle étant déjà la destination.
  const STEP_MS = 85;
  if (typeof GameState !== 'undefined' && !reduce) {
    const orig = GameState.prototype.moveHero;
    GameState.prototype.moveHero = function (tx, ty) {
      const h = this.currentHero;
      const res = this === window.game && h && h.position ? computePath({ x: tx, y: ty }) : null;
      const ok = orig.call(this, tx, ty);
      if (ok && res && res.path.length > 1 && h.position && h.position.x === tx && h.position.y === ty && window.renderer) {
        window.renderer.moveAnim = { hero: h, path: res.path, t0: performance.now(), pos: res.path[0] };
      }
      return ok;
    };
  }
  function stepAnim(t) {
    const r = window.renderer, a = r && r.moveAnim;
    if (!a) return false;
    const k = (t - a.t0) / STEP_MS, last = a.path.length - 1;
    if (k >= last || !a.hero.isAlive || !a.hero.position) { r.moveAnim = null; r.render(); return false; }
    const i = Math.floor(Math.max(0, k)), f = Math.max(0, k) - i;
    const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;   // easeInOut par case
    const p0 = a.path[i], p1 = a.path[i + 1];
    a.pos = { x: p0.x + (p1.x - p0.x) * e, y: p0.y + (p1.y - p0.y) * e - Math.sin(f * Math.PI) * 0.08 };
    r.render();
    return true;
  }

  // ── Chiffres flottants : dégâts en rouge, soins en vert (d'après les PV d'une image à l'autre) ──
  const floats = [], lastHp = new Map();
  const tr = s => (window.I18N && I18N.t ? I18N.t(s) : s);
  function sampleHp(t) {
    const g = window.game;
    for (const p of g.players) for (const h of p.heroes) {
      if (!h) continue;
      const id = h.instanceId || h.id, hp = Math.round(h.currentHP || 0), max = h.maxHP || 0;
      const pos = h.position ? { x: h.position.x, y: h.position.y } : null;
      const prev = lastHp.get(id);
      // Aegis : un coup bloqué par le bouclier → marqueur « Bloqué » (compteur aegisBlocks du moteur)
      const blocks = h.aegisBlocks || 0;
      if (prev && pos && blocks > (prev.blocks || 0)) addFloat(pos, '🛡 ' + tr('Bloqué'), '#9fd8ff', t, id);
      if (prev) {
        const at = pos || prev.pos;
        const dmg  = prev.hp - hp - Math.max(0, prev.max - max);
        const heal = hp - prev.hp - Math.max(0, max - prev.max);  // achat d'un objet de PV : pas un soin
        if (at && dmg >= 1)  addFloat(at, `−${dmg}`, '#ff5a5a', t, id);
        else if (at && heal >= 1) addFloat(at, `+${heal}`, '#5dfa9a', t, id);
      }
      lastHp.set(id, { hp, max, pos: pos || (prev && prev.pos), blocks });
    }
  }
  function addFloat(pos, text, color, t, id) {
    const stack = floats.filter(f => f.id === id && t - f.born < 450).length;
    floats.push({ x: pos.x * cs + cs / 2, y: pos.y * cs + 4 - stack * 16, text, color, born: t, id });
  }
  function drawFloats(t) {
    const LIFE = 1300;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i], k = (t - f.born) / LIFE;
      if (k >= 1) { floats.splice(i, 1); continue; }
      const pop = k < 0.12 ? 0.7 + (k / 0.12) * 0.5 : k < 0.2 ? 1.2 - ((k - 0.12) / 0.08) * 0.2 : 1;
      const a = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(f.x, f.y - k * 24);
      ctx.scale(pop, pop);
      ctx.font = '900 15px "Segoe UI", sans-serif';
      ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  function drawActive(t) {
    const h = window.game && window.game.currentHero;
    if (!h || !h.isAlive || !h.position) return;
    const hp = window.renderer ? window.renderer.heroDrawPos(h) : h.position;
    const cx = hp.x * cs + cs / 2, cy = hp.y * cs + cs / 2 - 1;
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
      if (!cleared) { ctx.clearRect(0, 0, SIZE, SIZE); cleared = true; sparks.length = motes.length = floats.length = 0; }
      if (window.game && window.game.phase !== 'playing') lastHp.clear();
      return;
    }
    // glissement d'un déplacement : à chaque image (fluide) ; le reste à ~30 images/s
    const animating = stepAnim(t);
    if (!animating && t - last < 33) return;
    last = t;
    cleared = false;
    align();
    sampleHp(t);
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (reduce) { drawHover(t); drawActive(0); drawFloats(t); return; }
    drawHeal(t);
    drawGold(t);
    drawHover(t);
    drawActive(t);
    drawFloats(t);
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
    if (init()) { initHover(); requestAnimationFrame(frame); }
  });
})();
