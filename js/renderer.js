// ============================================================
// RENDERER
// ============================================================

class Renderer {
  constructor(game) {
    this.game   = game;
    this.canvas = document.getElementById('game-canvas');
    this.ctx    = this.canvas.getContext('2d');

    this.highlightMove        = [];
    this.highlightAttack      = [];
    this.highlightAttackRange = [];
    this.highlightSpell       = { heroes: [], cells: [] };
    this.zoneSpellTarget      = null;
    this.highlightPushDirs    = [];
    this.pushDirArrows        = [];
    this.highlightSplashCells = [];

    // Tooltip inventaire
    this._tooltip = document.createElement('div');
    this._tooltip.className = 'inv-tooltip';
    document.body.appendChild(this._tooltip);
    this._initInvTooltip();

    // Tooltip sorts
    this._spellTooltip = document.createElement('div');
    this._spellTooltip.className = 'spell-tooltip';
    document.body.appendChild(this._spellTooltip);
    this._initSpellTooltip();

    // Tooltip héros sur la map
    this._mapHeroTooltip = document.createElement('div');
    this._mapHeroTooltip.className = 'map-hero-tooltip';
    document.body.appendChild(this._mapHeroTooltip);

    // Preload hero portraits
    this._portraits = {};
    Object.values(HERO_TYPES).forEach(t => {
      if (!t.portrait) return;
      const img = new Image();
      img.onload = () => { if (this.game.phase === 'playing') this.render(); };
      img.src = t.portrait;
      this._portraits[t.id] = img;
    });

  }

  // ============================================================
  // DRAFT SCREEN
  // ============================================================

  renderDraft() {
    const g = this.game;
    const d = g.draft;

    // Phase label
    const phaseEl = document.getElementById('draft-phase-label');
    const actEl   = document.getElementById('draft-action-label');
    if (d.phase === 'ban') {
      phaseEl.textContent = '⚔ PHASE DE BAN';
      phaseEl.style.color = '#e74c3c';
    } else {
      phaseEl.textContent = '🏆 PHASE DE SÉLECTION';
      phaseEl.style.color = '#2ecc71';
    }
    actEl.textContent = g.draftStatus();
    const curP = g.draftCurrentPlayer();
    actEl.style.color = curP === 0 ? '#00d2ff' : '#ff6b35';

    // Ban slots
    this._renderBanSlots(0, document.getElementById('p1-bans'), d);
    this._renderBanSlots(1, document.getElementById('p2-bans'), d);

    // Pick slots
    this._renderPickSlots(0, document.getElementById('p1-picks'), d);
    this._renderPickSlots(1, document.getElementById('p2-picks'), d);

    // Hero pool
    this._renderHeroPool(d);
  }

  _renderBanSlots(playerIdx, el, d) {
    el.innerHTML = '';
    const myBans = [...d.banned]
      .map((id, i) => ({ id, bannerIdx: BAN_ORDER[i] }))
      .filter(b => b.bannerIdx === playerIdx)
      .map(b => b.id);

    // Prochain emplacement à remplir (mis en évidence)
    const nextBan = d.phase === 'ban' && BAN_ORDER[d.banned.size] === playerIdx ? myBans.length : -1;

    for (let i = 0; i < 3; i++) {
      const slot = document.createElement('div');
      slot.className = 'draft-slot ban-slot';
      if (myBans[i]) {
        const t = HERO_TYPES[myBans[i]];
        slot.classList.add('ds-filled');
        slot.innerHTML = `
          ${this._slotArt(t)}
          <div class="ds-shade"></div>
          <div class="ds-info"><div class="ds-name">${t.name}</div></div>
          <div class="ds-ban-badge" aria-hidden="true">✕</div>`;
      } else {
        slot.classList.add('ds-empty');
        if (i === nextBan) slot.classList.add('ds-next');
        slot.innerHTML = `<span class="ds-empty-icon" aria-hidden="true">⊘</span>`;
      }
      el.appendChild(slot);
    }
  }

  // Portrait plein cadre d'un emplacement (ou couleur du rôle sans portrait)
  _slotArt(t) {
    return t.portrait
      ? `<div class="ds-art" style="background-image:url('${t.portrait}')"></div>`
      : `<div class="ds-art" style="background:${t.colorFill}"></div>`;
  }

  _renderPickSlots(playerIdx, el, d) {
    el.innerHTML = '';
    const myPicks = d.picks[playerIdx];
    const seq = PICK_SEQUENCE[d.pickRound];
    const nextPick = d.phase === 'pick' && seq && seq.p === playerIdx ? myPicks.length : -1;
    for (let i = 0; i < 5; i++) {
      const slot = document.createElement('div');
      slot.className = 'draft-slot pick-slot';
      if (myPicks[i]) {
        const t = HERO_TYPES[myPicks[i]];
        const _runeId  = d.runeSelections?.[myPicks[i]];
        const _runeDef = _runeId && typeof RUNES !== 'undefined' ? RUNES[_runeId] : null;
        slot.classList.add('ds-filled');
        slot.style.setProperty('--rc', t.colorStroke);
        slot.innerHTML = `
          ${this._slotArt(t)}
          <div class="ds-shade"></div>
          <div class="ds-info"><div class="ds-name">${t.name}</div><div class="ds-role">${t.role}</div></div>
          ${_runeDef ? (_runeDef.img
            ? `<img src="${_runeDef.img}" class="pick-slot-rune" title="${_runeDef.name}" onerror="this.outerHTML='<span class=pick-slot-rune title=${_runeDef.name}>${_runeDef.icon}</span>'">`
            : `<span class="pick-slot-rune" title="${_runeDef.name}">${_runeDef.icon}</span>`) : ''}`;
      } else {
        slot.classList.add('ds-empty');
        if (i === nextPick) slot.classList.add('ds-next');
        slot.innerHTML = `<span class="ds-empty-num" aria-hidden="true">${i + 1}</span>`;
      }
      el.appendChild(slot);
    }
  }

  _renderHeroPool(d) {
    const pool = document.getElementById('hero-pool');
    pool.innerHTML = '';

    // Rôles déjà pris par le joueur qui doit picker actuellement
    const blockedRoles = new Set();
    if (d.phase === 'pick') {
      const seq = PICK_SEQUENCE[d.pickRound];
      if (seq) d.picks[seq.p].forEach(id => blockedRoles.add(HERO_TYPES[id].roleId));
    }

    ROLE_ORDER.forEach(roleId => {
      const base    = ROLE_BASES[roleId];
      const section = document.createElement('div');
      section.className = 'pool-role-section';

      const header = document.createElement('div');
      header.className = 'pool-role-header';
      header.innerHTML = `<span style="color:${base.colorStroke}">${base.roleName}</span>`;
      section.appendChild(header);

      const grid = document.createElement('div');
      grid.className = 'pool-role-grid';

      const roleHeroes = Object.values(HERO_TYPES)
        .filter(t => t.roleId === roleId)
        .sort((a, b) => a.name.localeCompare(b.name));

      roleHeroes.forEach(t => {
        const typeId = t.id;
        const banned   = d.banned.has(typeId);
        const pickedBy = d.picks[0].includes(typeId) ? 0 : d.picks[1].includes(typeId) ? 1 : -1;
        const roleBlocked = pickedBy === -1 && !banned && blockedRoles.has(roleId);

        const card = document.createElement('div');
        card.className   = 'pool-hero-card';
        card.dataset.typeId = typeId;
        card.style.setProperty('--rc', t.colorStroke);
        if (!t.portrait) card.classList.add('pool-no-art');
        const art = t.portrait
          ? `<div class="phc-portrait"><img src="${t.portrait}" alt="${t.name}" loading="lazy"></div>`
          : `<div class="phc-placeholder" aria-hidden="true">?</div>`;

        if (banned) {
          card.classList.add('pool-banned');
          card.innerHTML = `${art}
            <div class="phc-name">${t.name}</div><div class="phc-banned">BANNI</div>
            <div class="phc-ban-x" aria-hidden="true"></div>`;
        } else if (pickedBy !== -1) {
          card.classList.add(`pool-picked-p${pickedBy + 1}`);
          card.innerHTML = `${art}
            <div class="phc-name">${t.name}</div><div class="phc-picked">J${pickedBy + 1}</div>`;
        } else if (roleBlocked) {
          card.classList.add('pool-role-blocked');
          card.innerHTML = `${art}
            <div class="phc-name">${t.name}</div><div class="phc-role-blocked">Rôle pris</div>`;
        } else {
          card.innerHTML = `${art}
            <div class="phc-name">${t.name}</div>`;
        }
        grid.appendChild(card);
      });
      section.appendChild(grid);
      pool.appendChild(section);
    });
  }

  // ============================================================
  // GAME — CANVAS
  // ============================================================

  // ── Décor fixe de la carte, dessiné une seule fois puis recopié à chaque rendu ──
  // Sol en dalles de pierre (légères variations par case), murs en blocs avec relief et ombre
  // portée, zone à gold dorée (centre plus clair + emblème), zones de soin vertes bordées de la
  // couleur de leur équipe. Purement visuel : aucune règle ne dépend de ce dessin.
  _terrain() {
    // Les zones de soin perdent en efficacité à chaque tour global (healZonePct) : leur couleur
    // passe du vert à l'orange. À 0 % de soin elles restent visibles (elles rendent toujours du
    // mana). Le décor est redessiné seulement quand ce pourcentage change.
    const healPct = healZonePct(this.game?.globalTurn ?? 1);
    if (this._terrainCanvas && this._terrainHealPct === healPct) return this._terrainCanvas;
    this._terrainHealPct = healPct;
    const healE = healPct / HEAL_HEAL_PCT;                 // 1 → 0
    const healHue = Math.round(10 + 140 * healE);          // vert 150 → jaune → orange 10
    const healF = 0.35 + 0.65 * healE;                     // intensité
    const cs = CELL_SIZE, N = MAP_SIZE;
    const cv = document.createElement('canvas');
    cv.width = cv.height = cs * N;
    const c = cv.getContext('2d');
    const hash = (x, y, s = 0) => {        // pseudo-aléatoire stable par case
      let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
      h = (h ^ (h >>> 13)) * 1274126177 | 0;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const healOwner = new Map();
    const healZones = HEAL_ZONES;
    healZones.forEach(h => h.cells.forEach(p => healOwner.set(`${p.x},${p.y}`, h.playerIdx)));

    // 1. Dalles du sol
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
      if (isWall(x, y)) continue;
      const px = x * cs, py = y * cs, key = `${x},${y}`;
      const v = hash(x, y);
      let base;
      if (ZONE_CENTER_CELL_SET.has(key))   base = `hsl(44, 62%, ${30 + v * 5}%)`;
      else if (ZONE_CELL_SET.has(key))     base = `hsl(42, 48%, ${21 + v * 4}%)`;
      else if (healOwner.has(key))         base = `hsl(${healHue}, ${Math.round(24 * healF)}%, ${13 + v * 3}%)`;
      else                                 base = `hsl(222, 26%, ${12.5 + v * 3.5}%)`;
      c.fillStyle = base;
      c.fillRect(px, py, cs, cs);
      // Grain de la pierre : quelques taches claires / sombres
      for (let i = 0; i < 3; i++) {
        const sx = px + 3 + hash(x, y, i + 1) * (cs - 6), sy = py + 3 + hash(x, y, i + 7) * (cs - 6);
        c.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.12)';
        c.beginPath(); c.arc(sx, sy, 1 + hash(x, y, i + 13) * 2.2, 0, Math.PI * 2); c.fill();
      }
      // Zone de soin : mousse (petites touffes vertes) au lieu des fissures
      if (healOwner.has(key)) {
        for (let i = 0; i < 4; i++) {
          const mx = px + 4 + hash(x, y, 50 + i) * (cs - 8), my = py + 4 + hash(x, y, 60 + i) * (cs - 8);
          c.fillStyle = `hsla(${healHue}, ${55 + i * 5}%, ${55 + i * 4}%, ${((0.10 + hash(x, y, 70 + i) * 0.12) * healF).toFixed(3)})`;
          c.beginPath(); c.arc(mx, my, 1.5 + hash(x, y, 80 + i) * 2.5, 0, Math.PI * 2); c.fill();
        }
      } else if (v > 0.86) {               // fissure occasionnelle
        c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 1;
        const ax = px + 6 + hash(x, y, 21) * 10, ay = py + 6 + hash(x, y, 22) * 10;
        c.beginPath(); c.moveTo(ax, ay);
        c.lineTo(ax + 6 + hash(x, y, 23) * 6, ay + 4 + hash(x, y, 24) * 5);
        c.lineTo(ax + 9 + hash(x, y, 25) * 8, ay + 12 + hash(x, y, 26) * 6);
        c.stroke();
      }
      // Biseau : arête claire en haut/à gauche, joint sombre en bas/à droite
      c.fillStyle = 'rgba(255,255,255,0.05)';
      c.fillRect(px, py, cs, 1); c.fillRect(px, py, 1, cs);
      c.fillStyle = 'rgba(0,0,0,0.38)';
      c.fillRect(px, py + cs - 1, cs, 1); c.fillRect(px + cs - 1, py, 1, cs);
    }

    // Zones de soin : un seul contour lumineux autour de chaque zone (couleur de l'équipe),
    // un voile vert plus dense vers le centre, et un emblème de soin au milieu
    healZones.forEach(hz => {
      const inZ = new Set(hz.cells.map(p => `${p.x},${p.y}`));
      const xs = hz.cells.map(p => p.x), ys = hz.cells.map(p => p.y);
      const x0 = Math.min(...xs) * cs, y0 = Math.min(...ys) * cs;
      const x1 = (Math.max(...xs) + 1) * cs, y1 = (Math.max(...ys) + 1) * cs;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const rgb = hz.playerIdx === 0 ? '0,210,255' : '255,107,53';
      // voile vert radial, limité aux cases de la zone
      c.save();
      c.beginPath(); hz.cells.forEach(p => c.rect(p.x * cs, p.y * cs, cs, cs)); c.clip();
      const rg = c.createRadialGradient(mx, my, 0, mx, my, Math.max(x1 - x0, y1 - y0) * 0.7);
      rg.addColorStop(0, `hsla(${healHue}, 70%, 57%, ${(0.20 * healF).toFixed(3)})`);
      rg.addColorStop(1, `hsla(${healHue}, 70%, 57%, ${(0.02 * healF).toFixed(3)})`);
      c.fillStyle = rg; c.fillRect(x0, y0, x1 - x0, y1 - y0);
      // lueur intérieure le long du bord, à la couleur de l'équipe
      const edge = (ax, ay, bx, by, dx, dy) => {
        const g = c.createLinearGradient(ax, ay, ax + dx * 9, ay + dy * 9);
        g.addColorStop(0, `rgba(${rgb},${(0.22 * healF).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`);
        c.fillStyle = g;
        c.fillRect(Math.min(ax, bx, ax + dx * 9), Math.min(ay, by, ay + dy * 9),
                   Math.abs(bx - ax) || 9, Math.abs(by - ay) || 9);
      };
      hz.cells.forEach(p => {
        const px = p.x * cs, py = p.y * cs;
        if (!inZ.has(`${p.x},${p.y - 1}`)) edge(px, py, px + cs, py, 0, 1);
        if (!inZ.has(`${p.x},${p.y + 1}`)) edge(px, py + cs, px + cs, py + cs, 0, -1);
        if (!inZ.has(`${p.x - 1},${p.y}`)) edge(px, py, px, py + cs, 1, 0);
        if (!inZ.has(`${p.x + 1},${p.y}`)) edge(px + cs, py, px + cs, py + cs, -1, 0);
      });
      c.restore();
      // contour : seulement les bords qui donnent hors de la zone
      c.save();
      c.strokeStyle = `rgba(${rgb},${(0.85 * healF).toFixed(3)})`;
      c.shadowColor = `rgba(${rgb},${(0.9 * healF).toFixed(3)})`; c.shadowBlur = 6;
      c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath();
      hz.cells.forEach(p => {
        const px = p.x * cs + 1, py = p.y * cs + 1, e = cs - 2;
        if (!inZ.has(`${p.x},${p.y - 1}`)) { c.moveTo(px - 1, py); c.lineTo(px + e + 1, py); }
        if (!inZ.has(`${p.x},${p.y + 1}`)) { c.moveTo(px - 1, py + e); c.lineTo(px + e + 1, py + e); }
        if (!inZ.has(`${p.x - 1},${p.y}`)) { c.moveTo(px, py - 1); c.lineTo(px, py + e + 1); }
        if (!inZ.has(`${p.x + 1},${p.y}`)) { c.moveTo(px + e, py - 1); c.lineTo(px + e, py + e + 1); }
      });
      c.stroke();
      c.restore();
      // emblème : croix arrondie dans un cercle
      const R = Math.min(x1 - x0, y1 - y0) * 0.22;
      c.save();
      c.translate(mx, my);
      c.strokeStyle = `hsla(${healHue}, 100%, 80%, ${(0.30 * healF).toFixed(3)})`;
      c.fillStyle = `hsla(${healHue}, 100%, 80%, ${(0.14 * healF).toFixed(3)})`; c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.stroke();
      // pourcentage de soin actuel sous l'emblème
      c.save();
      c.font = `bold ${Math.round(cs * 0.5)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'top';
      c.fillStyle = `hsla(${healHue}, 100%, 78%, ${(0.55 * healF).toFixed(3)})`;
      // (dessin sur canvas : non traduit par js/i18n.js, d'où le test de langue ici)
      const manaLabel = (typeof localStorage !== 'undefined' && localStorage.getItem('aa_lang') === 'ko') ? '마나' : 'mana';
      c.fillText(healPct > 0 ? `${Math.round(healPct * 100)}%` : manaLabel, 0, R + 3);
      c.restore();
      const a = R * 0.62, b = R * 0.2;
      c.beginPath();
      if (c.roundRect) { c.roundRect(-b, -a, 2 * b, 2 * a, b); c.roundRect(-a, -b, 2 * a, 2 * b, b); }
      else { c.rect(-b, -a, 2 * b, 2 * a); c.rect(-a, -b, 2 * a, 2 * b); }
      c.fill();
      c.restore();
    });

    // 2. Ombres portées des murs sur le sol (en bas et à droite)
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
      if (!isWall(x, y)) continue;
      const px = x * cs, py = y * cs;
      if (y + 1 < N && !isWall(x, y + 1)) {
        const g = c.createLinearGradient(0, py + cs, 0, py + cs + 11);
        g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(px, py + cs, cs, 11);
      }
      if (x + 1 < N && !isWall(x + 1, y)) {
        const g = c.createLinearGradient(px + cs, 0, px + cs + 7, 0);
        g.addColorStop(0, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(px + cs, py, 7, cs);
      }
    }

    // 3. Murs : dessus éclairé + face avant sombre (relief), contour seulement vers le sol
    const FRONT = 8;
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
      if (!isWall(x, y)) continue;
      const px = x * cs, py = y * cs, v = hash(x, y, 40);
      const openBelow = !isWall(x, y + 1) && y + 1 < N;
      const topH = openBelow ? cs - FRONT : cs;
      const g = c.createLinearGradient(0, py, 0, py + topH);
      g.addColorStop(0, `hsl(218, 10%, ${50 + v * 6}%)`);
      g.addColorStop(1, `hsl(218, 10%, ${40 + v * 5}%)`);
      c.fillStyle = g; c.fillRect(px, py, cs, topH);
      // Blocs de pierre sur le dessus (joint horizontal + vertical décalé)
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.fillRect(px, py + Math.floor(topH / 2), cs, 1);
      c.fillRect(px + (y % 2 ? cs * 0.3 : cs * 0.65), py, 1, Math.floor(topH / 2));
      c.fillRect(px + (y % 2 ? cs * 0.75 : cs * 0.2), py + Math.floor(topH / 2), 1, topH - Math.floor(topH / 2));
      if (openBelow) {                       // face avant
        const f = c.createLinearGradient(0, py + topH, 0, py + cs);
        f.addColorStop(0, 'hsl(220, 14%, 27%)'); f.addColorStop(1, 'hsl(220, 16%, 18%)');
        c.fillStyle = f; c.fillRect(px, py + topH, cs, FRONT);
        c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(px, py + topH, cs, 1);
      }
      // Arêtes : claire en haut si le dessus est à découvert, sombre sur les côtés ouverts
      if (!isWall(x, y - 1)) { c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(px, py, cs, 1.5); }
      c.fillStyle = 'rgba(0,0,0,0.45)';
      if (!isWall(x - 1, y)) c.fillRect(px, py, 1, cs);
      if (!isWall(x + 1, y)) c.fillRect(px + cs - 1, py, 1, cs);
    }

    // 4. Emblème au centre de chaque zone à gold (soleil discret)
    ZONES.forEach(z => {
      const centers = z.cells.filter(p => ZONE_CENTER_CELL_SET.has(`${p.x},${p.y}`));
      const pts = centers.length ? centers : z.cells;
      if (!pts.length) return;
      const cx = (Math.min(...pts.map(p => p.x)) + Math.max(...pts.map(p => p.x)) + 1) / 2 * cs;
      const cy = (Math.min(...pts.map(p => p.y)) + Math.max(...pts.map(p => p.y)) + 1) / 2 * cs;
      const R = cs * 1.15;
      c.save();
      c.translate(cx, cy);
      c.strokeStyle = 'rgba(255,226,130,0.28)';
      c.fillStyle   = 'rgba(255,226,130,0.16)';
      c.lineWidth = 2;
      c.beginPath(); c.arc(0, 0, R * 0.42, 0, Math.PI * 2); c.fill(); c.stroke();
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6, r1 = R * 0.55, r2 = i % 2 ? R * 0.78 : R;
        c.beginPath(); c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); c.stroke();
      }
      c.restore();
    });

    this._terrainCanvas = cv;
    return cv;
  }

  render() {
    const ctx = this.ctx;
    const cs  = CELL_SIZE;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this._terrain(), 0, 0);

    // Brown spots
    const _brownSet    = new Set(this.game.brownSpots.map(s => `${s.x},${s.y}`));
    const _batterySet  = new Set((this.game.pibotBatteries || []).map(b => `${b.x},${b.y}`));
    const _wolfMap     = new Map((this.game.noyalaWolves || []).map(w => [`${w.x},${w.y}`, w]));
    const _treeSet     = new Set((this.game.sylviaTrees   || []).map(t => `${t.x},${t.y}`));
    // 1.7.0 : plantes de Penelope, boule de vent de Taarav, lance de Nejir
    const _plantMap    = new Map((this.game.penelopePlants || []).map(p => [`${p.x},${p.y}`, p]));
    const _markerMap   = new Map();
    this.game.players.forEach(p => p.heroes.forEach(h => {
      if (!h.isAlive) return;
      if (h.taaravBall) _markerMap.set(`${h.taaravBall.x},${h.taaravBall.y}`, { icon: '🌀', color: '#7fd3ff' });
      if (h.nejirLance) _markerMap.set(`${h.nejirLance.x},${h.nejirLance.y}`, { icon: '🔱', color: '#e0b84a' });
    }));
    for (let x = 0; x < MAP_SIZE; x++) for (let y = 0; y < MAP_SIZE; y++) {
      const px = x * cs, py = y * cs;
      const key = `${x},${y}`;

      // Murs, sol, zone à gold et zones de soin : déjà dans le décor (_terrain)
      if (isWall(x, y)) continue;

      // Glyphes de Shallah
      for (const g of this.game.glyphs) {
        if (g.cells.some(c => c.x === x && c.y === y)) {
          ctx.fillStyle = g.type === 'ultimate' ? 'rgba(255,215,0,0.22)' : 'rgba(180,50,200,0.25)';
          ctx.fillRect(px, py, cs, cs);
          // Bordure colorée sur les bords du glyphe pour le distinguer
          ctx.strokeStyle = g.type === 'ultimate' ? 'rgba(255,215,0,0.6)' : 'rgba(200,80,255,0.5)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, cs - 1, cs - 1);
          break;
        }
      }

      // Brown spots
      if (_brownSet.has(key)) {
        // Terre retournée : tache brune arrondie avec mottes
        ctx.fillStyle = 'rgba(120,64,18,0.85)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px + 2, py + 2, cs - 4, cs - 4, 7); else ctx.rect(px + 2, py + 2, cs - 4, cs - 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(70,35,8,0.7)';
        [[0.3, 0.35, 3], [0.68, 0.3, 2.5], [0.5, 0.68, 3.2], [0.25, 0.72, 2]].forEach(([fx, fy, r]) => {
          ctx.beginPath(); ctx.arc(px + cs * fx, py + cs * fy, r, 0, Math.PI * 2); ctx.fill();
        });
        ctx.fillStyle = 'rgba(200,140,70,0.25)';
        ctx.fillRect(px + 4, py + 3, cs - 10, 1.5);
      }

      // Sylvia trees
      if (_treeSet.has(key)) {
        ctx.fillStyle = 'rgba(34,120,40,0.55)';
        ctx.fillRect(px, py, cs, cs);
        ctx.fillStyle = '#5dba60';
        ctx.font = `${cs * 0.5}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🌳', px + cs / 2, py + cs / 2);
      }

      // Plantes de Penelope (teinte de l'équipe propriétaire)
      const _plant = _plantMap.get(key);
      if (_plant) {
        ctx.fillStyle = _plant.playerIdx === 0 ? 'rgba(60,140,255,0.22)' : 'rgba(255,80,80,0.22)';
        ctx.fillRect(px, py, cs, cs);
        ctx.font = `${cs * 0.45}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🌿', px + cs / 2, py + cs / 2);
      }
      const _marker = _markerMap.get(key);
      if (_marker) {
        ctx.strokeStyle = _marker.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        ctx.font = `${cs * 0.5}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(_marker.icon, px + cs / 2, py + cs / 2);
      }

      // Pibot batteries
      if (_batterySet.has(key)) {
        ctx.fillStyle = 'rgba(0,180,255,0.25)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#00d4ff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        // Icône ⚡ centrée
        ctx.fillStyle = '#00d4ff';
        ctx.font = `${cs * 0.45}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡', px + cs / 2, py + cs / 2);
      }

      // Noyala wolves
      const _wolf = _wolfMap.get(key);
      if (_wolf) {
        ctx.fillStyle = 'rgba(100,180,50,0.3)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#7dc832';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        ctx.fillStyle = '#7dc832';
        ctx.font = `${cs * 0.45}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🐺', px + cs / 2, py + cs / 2);
        // HP bar at bottom
        const wbx = px + 2, wby = py + cs - 6, wbw = cs - 4;
        ctx.fillStyle = '#111'; ctx.fillRect(wbx, wby, wbw, 4);
        ctx.fillStyle = '#7dc832'; ctx.fillRect(wbx, wby, Math.floor(wbw * (_wolf.hp / _wolf.maxHp)), 4);
      }

      // Murs de haine (Sharagoth)
      if (this.game.hateWalls?.some(w => w.cells.some(c => c.x === x && c.y === y))) {
        ctx.fillStyle = 'rgba(180,0,50,0.45)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#c0003a';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
      }

      // Lame d'eau (Ondine)
      const _lz = this.game.lameEauZones?.find(z => Math.abs(x - z.cx) <= 1 && Math.abs(y - z.cy) <= 1);
      if (_lz) {
        ctx.fillStyle = 'rgba(0,120,220,0.35)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#0088ff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        if (x === _lz.cx && y === _lz.cy) {
          ctx.fillStyle = '#0088ff';
          ctx.font = `bold ${Math.floor(cs * 0.35)}px sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(_lz.turnsLeft, px + cs / 2, py + cs / 2);
          ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        }
      }

      // Zones de bombardement (Stank - Appel)
      const _bz = this.game.bombZones?.find(bz => Math.abs(x - bz.cx) + Math.abs(y - bz.cy) <= bz.radius);
      if (_bz) {
        ctx.fillStyle = 'rgba(255,80,0,0.30)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#ff5000';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        // Numéro de tours restants au centre
        ctx.fillStyle = '#ff5000';
        ctx.font = `bold ${Math.floor(cs * 0.35)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(_bz.turnsLeft, px + cs / 2, py + cs / 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }

      // Zones d'amour fou (Cupidon - L'amour fou)
      const _af = this.game.amourFouZones?.find(z => Math.abs(x - z.cx) + Math.abs(y - z.cy) <= z.size);
      if (_af) {
        ctx.fillStyle = 'rgba(255,105,180,0.30)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#ff69b4';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        if (x === _af.cx && y === _af.cy) {
          ctx.fillStyle = '#ff69b4';
          ctx.font = `bold ${Math.floor(cs * 0.35)}px sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(_af.turnsLeft, px + cs / 2, py + cs / 2);
          ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        }
      }

      // Zones magnétiques (Zaler - Magnetic Zone) : 6×6 à partir du coin (x0, y0)
      let _zz = null;
      for (const p of this.game.players || []) for (const h of p.heroes || []) {
        const z = h.zalerZone;
        if (z && h.isAlive && this.game._inZalerZone(z, { x, y })) _zz = z;
      }
      if (_zz) {
        ctx.fillStyle = 'rgba(0,229,255,0.22)';
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        if (x === _zz.x0 + ZALER_ZONE_SIZE / 2 - 1 && y === _zz.y0 + ZALER_ZONE_SIZE / 2 - 1) {
          ctx.fillStyle = '#00e5ff';
          ctx.font = `bold ${Math.floor(cs * 0.35)}px sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(_zz.turnsLeft, px + cs / 2, py + cs / 2);
          ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        }
      }

      // Aegis — cône du bouclier (1-3-5-7…, portée illimitée) : teinte légère à la couleur du joueur
      for (const p of this.game.players || []) for (const h of p.heroes || []) {
        if (!h.isAlive || !h.position || h.passive !== 'aegis_passive' || !h.aegisDir) continue;
        if (this.game._aegisCovers(h, { x, y })) {
          ctx.fillStyle = h.playerIdx === 0 ? 'rgba(0,210,255,0.13)' : 'rgba(255,107,53,0.13)';
          ctx.fillRect(px, py, cs, cs);
        }
      }

      // Nova — Éclipse (lane désactivée), Mur Astral, portails
      for (const p of this.game.players || []) for (const h of p.heroes || []) {
        if (!h.isAlive || h.passive !== 'nova_passive') continue;
        if (h.novaUlt && this.game._novaLaneAt({ x, y }) === h.novaUlt.zoneId) {
          ctx.fillStyle = 'rgba(60,20,110,0.40)';
          ctx.fillRect(px, py, cs, cs);
        }
        if (h.novaWalls?.some(w => w.cells.some(c => c.x === x && c.y === y))) {
          ctx.fillStyle = 'rgba(150,110,255,0.55)';
          ctx.fillRect(px, py, cs, cs);
          ctx.strokeStyle = '#b39dff';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
        }
        const P = h.novaPortals;
        const _col = P && (P.red.x === x && P.red.y === y ? '#ff3b3b' : P.blue.x === x && P.blue.y === y ? '#3b8bff' : null);
        if (_col) {
          ctx.save();
          ctx.strokeStyle = _col;
          ctx.fillStyle = _col === '#ff3b3b' ? 'rgba(255,59,59,0.25)' : 'rgba(59,139,255,0.25)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(px + cs / 2, py + cs / 2, cs * 0.36, cs * 0.44, 0, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
      }

      // Traps
      const _trap = this.game.traps.find(t => t.x === x && t.y === y);
      if (_trap) {
        const trapColor = _trap.playerIdx === 0 ? 'rgba(0,210,255,0.55)' : 'rgba(255,107,53,0.55)';
        ctx.fillStyle = trapColor;
        ctx.fillRect(px, py, cs, cs);
        ctx.strokeStyle = _trap.playerIdx === 0 ? '#00d2ff' : '#ff6b35';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px + 6, py + 6); ctx.lineTo(px + cs - 6, py + cs - 6);
        ctx.moveTo(px + cs - 6, py + 6); ctx.lineTo(px + 6, py + cs - 6);
        ctx.stroke();
      }


      // (déplacement, portée d'attaque et de sort : dessinés en zones avec contour, après la boucle)

      // Cells blocked by enemy traps
      if (this.highlightMoveTrapBlocked?.some(c => c.x === x && c.y === y)) {
        ctx.fillStyle = 'rgba(200,100,0,0.18)';
        ctx.fillRect(px, py, cs, cs);
      }

      // Splash preview (Stank — Gros Calibre)
      if (this.highlightSplashCells?.some(c => c.x === x && c.y === y)) {
        ctx.fillStyle = 'rgba(231,126,34,0.28)';
        ctx.fillRect(px, py, cs, cs);
      }

      // Push direction cells (Terrain conquis — step 2)
      if (this.highlightPushDirs?.some(c => c.x === x && c.y === y)) {
        ctx.fillStyle = 'rgba(46,204,113,0.28)';
        ctx.fillRect(px, py, cs, cs);
      }
      const _arrow = this.pushDirArrows?.find(a => a.x === x && a.y === y);
      if (_arrow) {
        ctx.fillStyle = 'rgba(46,204,113,0.85)';
        ctx.beginPath();
        const acx = px + cs / 2, acy = py + cs / 2, sz = cs * 0.30;
        if      (_arrow.dx ===  1) { ctx.moveTo(acx+sz, acy); ctx.lineTo(acx-sz, acy-sz); ctx.lineTo(acx-sz, acy+sz); }
        else if (_arrow.dx === -1) { ctx.moveTo(acx-sz, acy); ctx.lineTo(acx+sz, acy-sz); ctx.lineTo(acx+sz, acy+sz); }
        else if (_arrow.dy ===  1) { ctx.moveTo(acx, acy+sz); ctx.lineTo(acx-sz, acy-sz); ctx.lineTo(acx+sz, acy-sz); }
        else if (_arrow.dy === -1) { ctx.moveTo(acx, acy-sz); ctx.lineTo(acx-sz, acy+sz); ctx.lineTo(acx+sz, acy+sz); }
        ctx.closePath(); ctx.fill();
      }
    }

    // Zones d'action : remplissage léger + contour net sur le bord extérieur
    // (rouge sombre / rouge = hors ligne de vue, sans contour)
    this._drawRegion(this.highlightAttackRangeBlocked, 'rgba(100,20,20,0.20)', null);
    this._drawRegion(this.highlightSpell.cellsBlocked, 'rgba(180,30,30,0.18)', null);
    this._drawRegion(this.highlightAttackRange, 'rgba(231,76,60,0.15)', 'rgba(255,120,100,0.9)');
    this._drawRegion(this.highlightSpell.cells, 'rgba(155,89,182,0.20)', 'rgba(205,150,255,0.95)');
    this._drawRegion(this.highlightWolfMove, 'rgba(100,200,50,0.20)', 'rgba(160,230,90,0.95)');
    this._drawRegion(this.highlightMove, 'rgba(60,160,255,0.17)', 'rgba(130,205,255,0.95)');

    if (this.zoneSpellTarget) for (let x = 0; x < MAP_SIZE; x++) for (let y = 0; y < MAP_SIZE; y++) {
      if (isWall(x, y)) continue;
      const px = x * cs, py = y * cs;
      // Spell hover preview
      {
        const sp  = this.game.selectedSpell;
        const tx  = this.zoneSpellTarget.x, ty = this.zoneSpellTarget.y;
        const hero = this.game.currentHero;
        if (sp && hero) {
          const { inZone, valid } = this._spellHoverCell(sp, hero, tx, ty, x, y);
          if (inZone) {
            ctx.fillStyle = valid ? 'rgba(155,89,182,0.45)' : 'rgba(231,76,60,0.35)';
            ctx.fillRect(px, py, cs, cs);
            if (!valid && x === tx && y === ty) {
              ctx.strokeStyle = 'rgba(231,76,60,0.85)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(px + 5, py + 5); ctx.lineTo(px + cs - 5, py + cs - 5);
              ctx.moveTo(px + cs - 5, py + 5); ctx.lineTo(px + 5, py + cs - 5);
              ctx.stroke();
            }
          }
        }
      }

    }

    // Heroes
    this.game.players.forEach(p => p.heroes.forEach(h => {
      if (h.isAlive && h.position) this._drawHero(h);
    }));

    // Current hero glow
    const cur = this.game.currentHero;
    if (cur?.isAlive && cur.position) this._drawGlow(cur);

    // Attack rings
    this.highlightAttack.forEach(h => {
      if (!h.isAlive || !h.position) return;
      this._drawRing(h.position, '#e74c3c', 2.5);
    });

    // Spell hero rings — in range (purple) / out of range (red dashed)
    this.highlightSpell.heroes.forEach(h => {
      if (!h.isAlive || !h.position) return;
      this._drawRing(h.position, '#9b59b6', 2.5);
    });
    (this.highlightSpell.heroesOutOfRange || []).forEach(h => {
      if (!h.isAlive || !h.position) return;
      this._drawRing(h.position, '#e74c3c', 1.5, true);
    });

  }

  _inAnyZone(x, y) {
    return ZONE_CELL_SET.has(`${x},${y}`);
  }

  // Zone de cases : remplissage, carrelage discret, et trait lumineux sur le bord extérieur
  // uniquement (là où la case voisine n'est pas dans la zone).
  _drawRegion(cells, fill, edge) {
    if (!cells || !cells.length) return;
    const ctx = this.ctx, cs = CELL_SIZE, N = MAP_SIZE;
    const set = new Set(cells.map(c => c.y * N + c.x));
    const has = (x, y) => x >= 0 && y >= 0 && x < N && y < N && set.has(y * N + x);
    ctx.fillStyle = fill;
    for (const c of cells) ctx.fillRect(c.x * cs, c.y * cs, cs, cs);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (const c of cells) ctx.rect(c.x * cs + 2.5, c.y * cs + 2.5, cs - 5, cs - 5);
    ctx.stroke();
    if (!edge) return;
    ctx.save();
    ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.lineCap = 'square';
    ctx.shadowColor = edge; ctx.shadowBlur = 6;
    ctx.beginPath();
    for (const c of cells) {
      const x0 = c.x * cs, y0 = c.y * cs, x1 = x0 + cs, y1 = y0 + cs;
      if (!has(c.x, c.y - 1)) { ctx.moveTo(x0, y0 + 1); ctx.lineTo(x1, y0 + 1); }
      if (!has(c.x, c.y + 1)) { ctx.moveTo(x0, y1 - 1); ctx.lineTo(x1, y1 - 1); }
      if (!has(c.x - 1, c.y)) { ctx.moveTo(x0 + 1, y0); ctx.lineTo(x0 + 1, y1); }
      if (!has(c.x + 1, c.y)) { ctx.moveTo(x1 - 1, y0); ctx.lineTo(x1 - 1, y1); }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Position affichée d'un héros (en cases, éventuellement fractionnaire pendant le glissement
  // d'un déplacement animé par js/map-fx.js). La position réelle (hero.position) ne change pas.
  heroDrawPos(hero) {
    const a = this.moveAnim;
    return a && a.hero === hero && a.pos ? a.pos : hero.position;
  }

  _drawHero(hero) {
    const ctx = this.ctx, cs = CELL_SIZE;
    const pos = this.heroDrawPos(hero);
    const cx  = pos.x * cs + cs / 2;
    const cy  = pos.y * cs + cs / 2;
    const r   = cs / 2 - 4;
    const pc  = hero.playerIdx === 0 ? '#00d2ff' : '#ff6b35';

    // Ombre au sol (ellipse sous le jeton)
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.78, r * 0.95, r * 0.38, 0, 0, Math.PI * 2); ctx.fill();

    // Anneau à la couleur du joueur, cerclé de noir, avec léger éclat
    ctx.save();
    ctx.shadowColor = pc; ctx.shadowBlur = 6;
    ctx.fillStyle = pc;
    ctx.beginPath(); ctx.arc(cx, cy - 1, r + 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy - 1, r + 3, 0, Math.PI * 2); ctx.stroke();

    const portrait = this._portraits[hero.id];
    const hasPortrait = portrait && portrait.complete && portrait.naturalWidth > 0;

    if (hasPortrait) {
      // Portrait clipped to circle (cadré sur le haut du visage)
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy - 1, r, 0, Math.PI * 2); ctx.clip();
      const iw = portrait.naturalWidth, ih = portrait.naturalHeight, side = Math.min(iw, ih);
      ctx.drawImage(portrait, (iw - side) / 2, Math.max(0, ih * 0.04), side, side, cx - r, cy - 1 - r, r * 2, r * 2);
      // reflet léger en haut
      const gl = ctx.createLinearGradient(0, cy - 1 - r, 0, cy - 1);
      gl.addColorStop(0, 'rgba(255,255,255,0.18)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; ctx.fillRect(cx - r, cy - 1 - r, r * 2, r);
      ctx.restore();
    } else {
      // Fallback: colored circle + initial
      ctx.fillStyle = hero.colorFill;
      ctx.beginPath(); ctx.arc(cx, cy - 1, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle    = '#fff';
      ctx.font         = `bold ${Math.floor(cs * 0.38)}px monospace`;
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hero.name[0], cx, cy - 1);
    }

    // Mini barre de PV (+ bouclier) : fond sombre, contour, couleur selon les PV restants
    const bw = cs - 8, bh = 5;
    const bx = pos.x * cs + 4, by = pos.y * cs + cs - bh - 1;
    const hpPct = Math.max(0, Math.min(1, hero.currentHP / hero.maxHP));
    const shPct = (hero.shield || 0) > 0 ? Math.min(1 - hpPct, hero.shield / hero.maxHP) : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx - 1, by - 1, bw + 2, bh + 2, 3); else ctx.rect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fill();
    ctx.fillStyle = hpPct > 0.5 ? '#3ddc84' : hpPct > 0.25 ? '#f5a623' : '#ef5350';
    ctx.fillRect(bx, by, Math.round(bw * hpPct), bh);
    if (shPct > 0) { ctx.fillStyle = 'rgba(200,235,255,0.95)'; ctx.fillRect(bx + Math.round(bw * hpPct), by, Math.round(bw * shPct), bh); }
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(bx, by, Math.round(bw * hpPct), 1);

    // Aegis — flèche du bouclier sur le bord du jeton, dans la direction protégée
    if (hero.passive === 'aegis_passive' && hero.aegisDir) {
      const { dx, dy } = hero.aegisDir;
      const tipX = cx + dx * (r + 13), tipY = cy - 1 + dy * (r + 13);
      const baseX = cx + dx * (r + 3), baseY = cy - 1 + dy * (r + 3);
      ctx.save();
      ctx.fillStyle = '#ffd54f'; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + dy * 8, baseY + dx * 8);
      ctx.lineTo(baseX - dy * 8, baseY - dx * 8);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // Charges de Quackshot — afficher sur les ennemis
    const allHeroes = this.game?.players?.flatMap(p => p.heroes) || [];
    const quackshotCaster = allHeroes.find(h => h.passive === 'quackshot_passive');
    if (quackshotCaster && hero.playerIdx !== quackshotCaster.playerIdx) {
      const charges = quackshotCaster.quackshotCharges[hero.instanceId] || 0;
      if (charges > 0) {
        // Badge de charges en haut à droite du héros
        const badgeX = pos.x * cs + cs - 8;
        const badgeY = pos.y * cs + 6;
        ctx.fillStyle = '#ffd700';
        ctx.beginPath();
        ctx.arc(badgeX, badgeY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.font = 'bold 8px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(charges, badgeX, badgeY);
      }
    }
  }

  _drawGlow(hero) {
    const ctx = this.ctx, cs = CELL_SIZE;
    const pos = this.heroDrawPos(hero);
    const cx  = pos.x * cs + cs / 2;
    const cy  = pos.y * cs + cs / 2 - 1;
    // Anneau blanc fixe (le halo pulsé est dessiné par js/map-fx.js sur le calque animé)
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth   = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, cs / 2 - 1, 0, Math.PI * 2); ctx.stroke();
  }

  _drawRing(pos, color, width, dashed = false) {
    const ctx = this.ctx, cs = CELL_SIZE;
    ctx.strokeStyle = color;
    ctx.lineWidth   = width;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(pos.x * cs + cs / 2, pos.y * cs + cs / 2, cs / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();
    if (dashed) ctx.setLineDash([]);
  }

  // ============================================================
  // GAME — DOM UI
  // ============================================================

  updateUI() {
    const g = this.game;

    // Turn label
    const cur = g.currentHero;
    const pi  = g._currentPlayerIdx();
    document.getElementById('turn-label').textContent =
      cur ? `Tour ${g.globalTurn} — Joueur ${pi + 1} — ${cur.name}` : `Tour ${g.globalTurn}`;

    // Team gold totals (total earned since game start)
    const _teamGold = g.teamGoldEarned || [0, 0];
    document.getElementById('team-gold-p1').textContent = `J1 : ${_teamGold[0]}g`;
    document.getElementById('team-gold-p2').textContent = `J2 : ${_teamGold[1]}g`;

    // Hero lists
    this._renderHeroList(0);
    this._renderHeroList(1);

    // Action panel
    this._renderActionPanel();

    // Action counter (skipped when opponent's turn — _renderActionPanel already set the message)
    const _isOpponentTurn = window.OnlineMode?.active && g.phase === 'playing' &&
      g.currentHero && g.currentHero.playerIdx !== window.OnlineMode.playerIdx;
    if (!_isOpponentTurn) {
      document.getElementById('action-counter-text').innerHTML =
        `Actions: ${g.actionsUsed}/${MAX_ACTIONS} &nbsp;|&nbsp; <span class="pm-counter">👟 PM : ${(g.currentHero?.rootTurns || 0) > 0 ? 0 : g.movementLeft}</span>`;
    }
  }

  _renderHeroList(playerIdx) {
    const el     = document.getElementById(`p${playerIdx + 1}-heroes-list`);
    const _ROLE_PRI = { solo: 1, roam: 2, mage: 3, dpt: 4, support: 5 };
    const heroes = [...this.game.players[playerIdx].heroes].sort((a, b) => (_ROLE_PRI[a.roleId] || 9) - (_ROLE_PRI[b.roleId] || 9));
    el.innerHTML = '';
    heroes.forEach(hero => {
      const isCurrent = hero === this.game.currentHero;
      const div = document.createElement('div');
      div.className = 'hero-list-item' + (isCurrent ? ' active' : '') + (!hero.isAlive ? ' dead' : '');
      const _rawHpPct     = hero.maxHP > 0 ? Math.max(0, hero.currentHP / hero.maxHP * 100) : 0;
      const shieldPct     = hero.shield      > 0 && hero.maxHP > 0 ? Math.min(hero.shield      / hero.maxHP * 100, 100) : 0;
      const magicShieldPct= (hero.magicShield||0) > 0 && hero.maxHP > 0 ? Math.min(hero.magicShield / hero.maxHP * 100, 100 - shieldPct) : 0;
      const hpPct         = isNaN(_rawHpPct) ? 0 : Math.min(_rawHpPct, 100 - shieldPct - magicShieldPct).toFixed(1);
      const manaPct       = hero.maxMana > 0 ? Math.max(0, hero.currentMana / hero.maxMana * 100).toFixed(0) : 0;
      const shieldTitle   = hero.shield > 0 ? ` title="Bouclier : ${hero.shield} HP"` : '';
      // Grille d'équipement (6 slots, 3 par ligne)
      const SLOTS = 6;
      let slots = '';
      for (let s = 0; s < SLOTS; s++) {
        const itemId = hero.items[s];
        if (itemId && EQUIPMENT[itemId]) {
          const item = EQUIPMENT[itemId];
          slots += `<div class="hli-inv-slot hli-inv-slot--filled" data-item-id="${itemId}">
            <img src="${item.icon}" alt="${item.name}" class="hli-inv-img">
          </div>`;
        } else {
          slots += `<div class="hli-inv-slot"></div>`;
        }
      }
      const inventoryHtml = `<div class="hli-inventory">${slots}</div>`;

      const t = HERO_TYPES[hero.id];
      div.style.setProperty('--pc', playerIdx === 0 ? '0,210,255' : '255,107,53');
      div.style.setProperty('--rc', hero.colorStroke);
      if (_rawHpPct < 30 && hero.isAlive) div.classList.add('low-hp');
      // Portrait en fond, fondu vers les infos
      const portraitHtml = t?.portrait
        ? `<div class="hli-art" style="background-image:url('${t.portrait}')"></div>`
        : `<div class="hli-art hli-art--fallback" style="background:${hero.colorFill}"><span>${hero.name[0]}</span></div>`;
      const isRage = (hero.passive === 'sinys_passive' || hero.passive === 'onys_passive');

      div.innerHTML = `
        ${portraitHtml}
        <div class="hli-top">
          <div class="hli-info">
            <div class="hli-header">
              <span class="hli-name-group">
                <span class="hli-name">${hero.name}</span>
                ${(() => { const _rd = hero.runeId && typeof RUNES !== 'undefined' ? RUNES[hero.runeId] : null; return _rd ? (_rd.img ? `<img src="${_rd.img}" class="hli-rune-icon" title="${_rd.name}" onerror="this.outerHTML='<span class=hli-rune-icon-emoji title=${_rd.name}>${_rd.icon}</span>'">` : `<span class="hli-rune-icon-emoji" title="${_rd.name}">${_rd.icon}</span>`) : ''; })()}
              </span>
            </div>
            <div class="hli-sub"><span class="hli-role">${hero.role}</span><span class="hli-gold">💰${hero.gold}g</span></div>
            <div class="hli-bar hli-bar--hp" title="${[`${hero.currentHP}/${hero.maxHP} HP`, hero.shield > 0 ? `Bouclier : ${hero.shield}` : '', (hero.magicShield||0) > 0 ? `Bouclier magique : ${hero.magicShield}` : ''].filter(Boolean).join(' · ')}">${shieldPct > 0 ? `<div class="shield-fill" style="width:${shieldPct}%"></div>` : ''}${magicShieldPct > 0 ? `<div class="magic-shield-fill" style="width:${magicShieldPct}%;right:${shieldPct}%"></div>` : ''}<div class="hli-fill hp-fill" style="width:${hpPct}%"></div><span class="hli-bar-text">${Math.max(0, hero.currentHP)}${hero.shield > 0 ? ` +${hero.shield}` : ''} / ${hero.maxHP}</span></div>
            <div class="hli-bar hli-bar--mana" title="${isRage ? 'Rage' : 'MP'} : ${hero.currentMana}/${hero.maxMana}"><div class="hli-fill ${isRage ? 'rage-fill' : 'mana-fill'}" style="width:${manaPct}%"></div><span class="hli-bar-text">${hero.currentMana} / ${hero.maxMana}</span></div>
            ${!hero.isAlive ? '<div class="hli-dead">ÉLIMINÉ</div>' : this._buildStatusBadges(hero)}
          </div>
        </div>
        ${inventoryHtml}
      `;
      el.appendChild(div);
    });
  }

  _buildStatusBadges(hero) {
    const badges = [];
    // Pastille : icône + tours restants « (2t) » ou valeur du bouclier, tirés du libellé
    const b = (cls, icon, label) => {
      const turns  = label.match(/\((\d+)t\)/);
      const amount = /^Bouclier/.test(label) ? label.match(/(\d+) HP/) : null;
      const stacks = label.match(/×(\d+)/);   // charges (Quackshot)
      const n = turns ? turns[1] : amount ? amount[1] : stacks ? stacks[1] : '';
      const cc = /^(Étourdi|Immobilisé|Muet)/.test(label) ? ' is-cc' : '';
      return `<span class="hli-badge hli-badge--${cls}${n ? ' has-n' : ''}${cc}" title="${label}"><span class="hli-badge-ico">${icon}</span>${n ? `<span class="hli-badge-n">${n}</span>` : ''}</span>`;
    };

    // Vérifier si ce héros est harponné par Hornet
    if (window.game) {
      for (const player of window.game.players) {
        for (const h of player.heroes) {
          if (h && h.hornetHarpoonedTargets && h.hornetHarpoonedTargets[hero.instanceId] && h.hornetHarpoonedTargets[hero.instanceId] > window.game.globalTurn) {
            badges.push(b('debuff', '🪝', `Harponné par ${h.name}`));
          }
        }
      }
    }

    // Debuffs
    for (const e of (hero.statusEffects || [])) {
      if (e.type === 'stun')       badges.push(b('debuff', '⚡', `Étourdi (${e.turns}t)`));
      if (e.type === 'slow')       badges.push(b('debuff', '🐌', `Ralenti −${e.pmReduction} PM (${e.turns}t)`));
      if (e.type === 'hemorrhage') badges.push(b('debuff', '🩸', `Hémorragie soins −50% (${e.turns}t)`));
      if (e.type === 'malediction')badges.push(b('debuff', '🔮', `Malédiction portée −3 (${e.turns}t)`));
      if (e.type === 'mute')       badges.push(b('debuff', '🔇', `Muet — sorts bloqués (${e.turns}t)`));
    }
    // DOTs — une icône par source distincte
    if (hero.dots && hero.dots.length > 0) {
      const _dotIcons = { 'Nuisance noire': '🌑', 'Torche Sombre': '🔥', 'Masque de Larme': '💧' };
      const _dotGroups = {};
      hero.dots.forEach(d => {
        const key = d.label || 'Nuisance noire';
        if (!_dotGroups[key]) _dotGroups[key] = { dmg: 0, turns: 0 };
        _dotGroups[key].dmg   += d.dmgPerTurn;
        _dotGroups[key].turns  = Math.max(_dotGroups[key].turns, d.turns);
      });
      Object.entries(_dotGroups).forEach(([label, { dmg, turns }]) => {
        const icon = _dotIcons[label] || '☠️';
        badges.push(b('debuff', icon, `${label} −${dmg}/tour (${turns}t)`));
      });
    }
    // Charges de Quackshot (1.6.3 : pastille en plus du rond jaune sur la carte) ; dès 8 charges son
    // sort 1 ralentit, dès 16 il immobilise → pastille plus marquée
    const _quack = (this.game?.players || []).flatMap(p => p.heroes)
      .find(h => h.passive === 'quackshot_passive' && h.playerIdx !== hero.playerIdx);
    const _qc = _quack?.quackshotCharges?.[hero.instanceId] || 0;
    if (_qc > 0) {
      badges.push(b(_qc >= 16 ? 'quack quack-16' : _qc >= 8 ? 'quack quack-8' : 'quack', '🦆',
        `Charges de Quackshot ×${_qc} — Chasse à l'épuisement : −2 PM dès 8, immobilisé dès 16`));
    }
    const _seTypes = new Set((hero.statusEffects || []).map(e => e.type));
    if ((hero.hemorrhageTurns || 0) > 0 && !_seTypes.has('hemorrhage')) badges.push(b('debuff', '🩸', `Hémorragie soins −50% (${hero.hemorrhageTurns}t)`));
    if ((hero.maledictionTurns|| 0) > 0 && !_seTypes.has('malediction')) badges.push(b('debuff', '🔮', `Malédiction portée −3 (${hero.maledictionTurns}t)`));
    if ((hero.rootTurns       || 0) > 0) badges.push(b('debuff', '🌿', `Immobilisé (${hero.rootTurns}t)`));

    // Boucliers
    if ((hero.shield || 0) > 0) {
      const label = hero.shieldTurnsLeft > 0 ? `Bouclier ${hero.shield} HP (${hero.shieldTurnsLeft}t)` : `Bouclier ${hero.shield} HP`;
      badges.push(b('shield', '🛡', label));
    }
    if ((hero.magicShield || 0) > 0) badges.push(b('magic-shield', '💜', `Bouclier magique ${hero.magicShield} HP`));
    if ((hero.daggerShield|| 0) > 0) badges.push(b('shield', '🗡', `Bouclier Dague ${hero.daggerShield} HP`));
    if ((hero.bloodShield || 0) > 0) badges.push(b('shield', '🩸', `Bouclier Ensanglanté ${hero.bloodShield} HP`));
    if ((hero.antimageShield || 0) > 0) badges.push(b('magic-shield', '💜', `Bouclier Anti-Mage ${hero.antimageShield} HP`));
    // Énergie d'objet (1.7.0)
    if (hero.items?.includes('lame_electrique')) badges.push(b('buff', '⚡', `Lame Électrique : énergie ${hero.elecEnergy || 0}%`));
    if (hero.items?.includes('canon_de_feu'))
      badges.push(b('buff', '🔥', hero.canonCharged ? 'Canon de Feu : attaque chargée (+2 PO)' : `Canon de Feu : énergie ${hero.canonEnergy || 0}%`));

    // Buffs défensifs
    if ((hero.invincibleTurnsLeft || 0) > 0)     badges.push(b('buff', '✨', `Invincible (${hero.invincibleTurnsLeft}t)`));

    // Buffs offensifs
    if (hero.empoweredAttack)                    badges.push(b('buff', '⚡', 'Attaque renforcée'));
    if ((hero.bonusPMNextTurn || 0) > 0)         badges.push(b('buff', '👟', `+${hero.bonusPMNextTurn} PM prochain tour`));
    if ((hero.layiaBonusNextAttack || 0) > 0)    badges.push(b('buff', '🏹', `Prochain AA +${hero.layiaBonusNextAttack}`));

    // Cooldown Protection Divine
    if ((hero.protectionDivineCooldown || 0) > 0) badges.push(b('cd', '🕊', `Protection Divine CD ${hero.protectionDivineCooldown}t`));

    return `<div class="hli-status-row">${badges.join('')}</div>`;
  }

  _renderActionPanel() {
    const g    = this.game;
    const hero = g.currentHero;
    const nameEl   = document.getElementById('hero-name-display');
    const statsEl  = document.getElementById('hero-stats-display');
    const spellsEl = document.getElementById('spell-buttons');
    const btnMove   = document.getElementById('btn-move');
    const btnAttack = document.getElementById('btn-attack');
    const btnShop   = document.getElementById('btn-shop');
    const btnEndTurn = document.getElementById('btn-end-turn');
    const actionCounter = document.getElementById('action-counter-text');

    // Online mode — opponent's turn: hide action controls, show waiting message
    const isOpponentTurn = window.OnlineMode?.active && g.phase === 'playing' &&
      hero && hero.playerIdx !== window.OnlineMode.playerIdx;

    const _artReset = document.getElementById('current-hero-portrait');
    if (_artReset && (isOpponentTurn || !hero)) { _artReset.style.backgroundImage = ''; _artReset.style.backgroundColor = ''; }
    // Annuler l'achat : masqué par défaut (tour adverse / pas de héros), réaffiché plus bas si possible
    document.getElementById('btn-undo-buy')?.classList.add('hidden');

    if (isOpponentTurn) {
      nameEl.textContent = '—';
      statsEl.innerHTML = '';
      spellsEl.innerHTML = '';
      btnMove.style.display   = 'none';
      btnAttack.style.display = 'none';
      if (btnShop)    btnShop.style.display    = 'none';
      if (btnEndTurn) btnEndTurn.style.display  = 'none';
      if (actionCounter) actionCounter.innerHTML = '<span style="opacity:.7">⏳ Adversaire en train de jouer…</span>';
      return;
    }

    // Restore display if previously hidden
    btnMove.style.display   = '';
    btnAttack.style.display = '';
    if (btnShop)    btnShop.style.display    = '';
    if (btnEndTurn) btnEndTurn.style.display  = '';

    if (!hero) {
      nameEl.textContent = '—';
      statsEl.innerHTML = spellsEl.innerHTML = '';
      if (btnShop) btnShop.disabled = true;
      return;
    }

    const _pRgb = hero.playerIdx === 0 ? '0,210,255' : '255,107,53';
    const _panel = document.getElementById('action-panel');
    _panel.style.setProperty('--pc', _pRgb);
    _panel.style.setProperty('--rc', hero.colorStroke);
    const _portrait = HERO_TYPES[hero.id]?.portrait;
    const _artEl = document.getElementById('current-hero-portrait');
    if (_artEl) {
      _artEl.style.backgroundImage = _portrait ? `url('${_portrait}')` : '';
      _artEl.style.backgroundColor = _portrait ? '' : hero.colorFill;
    }
    nameEl.innerHTML = `${hero.name} <span class="hero-player-tag">J${hero.playerIdx + 1}</span> <span class="hero-gold-badge">💰 ${hero.gold}g</span>`;

    const _rawHpPct2 = Math.max(0, hero.currentHP / hero.maxHP * 100);
    const _shPct     = hero.shield > 0 ? Math.min(hero.shield / hero.maxHP * 100, 100) : 0;
    const hpPct      = Math.min(_rawHpPct2, 100 - _shPct).toFixed(1);
    const manaPct    = (hero.currentMana / hero.maxMana * 100).toFixed(1);
    const _shTitle   = hero.shield > 0 ? ` title="Bouclier : ${hero.shield} HP"` : '';
    const _myWolves = hero.passive === 'noyala_passive'
      ? (g.noyalaWolves || []).filter(w => w.ownerInstanceId === hero.instanceId) : [];
    const _wolfInfo = _myWolves.length > 0
      ? _myWolves.map(w => {
          const sel = g.actionMode === 'wolf_move' && g.selectedWolf === w;
          return `<span title="Loup — ${w.hp}/${w.maxHp} PV · ${w.pmLeft}/${w.pm} PM" style="cursor:default;${sel ? 'color:#7dc832;font-weight:bold;' : 'opacity:0.85;'}">🐺${w.pmLeft}PM</span>`;
        }).join(' ') : '';
    statsEl.innerHTML = `
      <div class="stat-bars">
        <div class="stat-bar-bg stat-bar-bg--hp"${_shTitle}><div class="stat-bar-hp" style="width:${hpPct}%"></div>${_shPct > 0 ? `<div class="shield-fill" style="width:${_shPct}%"></div>` : ''}<span class="stat-bar-text">❤ ${hero.currentHP} / ${hero.maxHP}</span></div>
        <div class="stat-bar-bg stat-bar-bg--mana"><div class="stat-bar-mana${(hero.passive === 'sinys_passive' || hero.passive === 'onys_passive') ? ' stat-bar-rage' : ''}" style="width:${manaPct}%"></div><span class="stat-bar-text">${hero.currentMana} / ${hero.maxMana}</span></div>
      </div>
      <div class="stat-row">
        <span>⚔ ${hero.ad}</span><span>✨ ${hero.ap}</span>
        <span>🛡 ${hero.armor}</span><span>🧿 ${hero.mr}</span>
        ${(hero.cdReduction || 0) > 0 ? `<span title="Réduction de cooldown">⏬ −${hero.cdReduction} CD</span>` : ''}
        ${hero.shield > 0 ? `<span class="stat-shield">🔰 ${hero.shield}</span>` : ''}
        ${_wolfInfo}
      </div>
      ${(() => { const _pd = HERO_TYPES[hero.id]?.passiveDescription; return _pd ? `<div class="stat-passive">⚡ ${_pd}</div>` : ''; })()}`;

    btnMove.classList.toggle('active-mode', g.actionMode === 'move');
    btnMove.disabled = g.movementLeft === 0 || (hero.rootTurns || 0) > 0 || g.actionsUsed >= MAX_ACTIONS;

    btnAttack.classList.toggle('active-mode', g.actionMode === 'attack');
    btnAttack.disabled = g.autoAttacksUsed >= g.autoAttacksAllowed || g.actionsUsed >= MAX_ACTIONS;
    btnAttack.innerHTML = `Attaque <span style="font-size:0.78em;opacity:0.8">(${g.autoAttacksUsed}/${g.autoAttacksAllowed})</span>`;

    // Spells
    spellsEl.innerHTML = '';
    // Muet : aucun sort lançable (même règle que le moteur) → logo 🔇 et boutons désactivés
    const muted = !!hero.mutedThisTurn || (hero.statusEffects || []).some(e => e.type === 'mute');
    hero.spells.forEach(spell => {
      const btn      = document.createElement('button');
      const cd       = hero.cooldowns[spell.id];
      const usedCount = typeof g.spellsUsed[spell.id] === 'number' ? g.spellsUsed[spell.id] : (g.spellsUsed[spell.id] ? 999 : 0);
      const used     = usedCount >= g.spellMaxUses(hero, spell);
      const noMana   = hero.currentMana < spell.manaCost;
      const isActive = g.actionMode === 'spell' && g.selectedSpell?.id === spell.id;

      btn.className = 'action-btn spell-btn';
      const _recallReactivation = spell.targetType === 'solo_recall' && hero.soloRecallActive;
      btn.disabled  = muted || !!spell.autoCast || used || (cd > 0 && !_recallReactivation) || (noMana && !_recallReactivation) || g.actionsUsed >= MAX_ACTIONS;
      if (spell.autoCast) btn.title = 'Se déclenche automatiquement';
      if (muted) { btn.title = 'Muet — sorts bloqués'; btn.classList.add('spell-muted'); }
      btn.classList.toggle('active-mode', isActive);
      if (_recallReactivation) btn.classList.add('recall-ready');
      btn.dataset.spellId = spell.id;

      const keyMatch = spell.id.match(/_([qwer])$/i);
      const key = keyMatch ? keyMatch[1].toUpperCase() : spell.name[0].toUpperCase();
      const maxUses = g.spellMaxUses(hero, spell);
      const overlay = used ? '✓' : _recallReactivation ? '↩' : cd > 0 ? cd : maxUses > 1 && usedCount > 0 ? `${usedCount}/${maxUses}` : '';
      if (spell.icon) {
        btn.classList.add('has-icon');
        btn.style.backgroundImage = `url('${spell.icon}')`;
        btn.style.backgroundSize = 'cover';
        btn.style.backgroundPosition = 'center';
      }
      btn.innerHTML = `<span class="spell-key">${key}</span>${overlay !== '' ? `<span class="spell-cd-overlay ${used ? 'spell-used' : _recallReactivation ? 'recall-active' : ''}">${overlay}</span>` : ''}`
        + (muted ? '<span class="spell-mute-icon">🔇</span>' : '');

      spellsEl.appendChild(btn);
    });

    // Boutique button
    if (btnShop) {
      btnShop.disabled = !g.canBuy || g.actionsUsed >= MAX_ACTIONS;
      btnShop.title    = g.canBuy ? '' : 'Boutique verrouillée (action déjà effectuée)';
    }
    // Annuler l'achat (1.6.3) : visible seulement si le dernier achat peut encore être annulé
    const btnUndoBuy = document.getElementById('btn-undo-buy');
    if (btnUndoBuy) btnUndoBuy.classList.toggle('hidden', !g.canUndoBuy?.());
  }

  // ============================================================
  // MAP HERO TOOLTIP
  // ============================================================

  showMapHeroTooltip(hero, clientX, clientY) {
    const tip = this._mapHeroTooltip, g = this.game;
    const pc = hero.playerIdx === 0 ? '0,210,255' : '255,107,53';
    const hpPct   = Math.max(0, Math.min(100, Math.round(hero.currentHP / hero.maxHP * 100)));
    const manaPct = hero.maxMana ? Math.max(0, Math.min(100, Math.round(hero.currentMana / hero.maxMana * 100))) : 0;
    const shPct   = (hero.shield || 0) > 0 ? Math.min(100 - hpPct, Math.round(hero.shield / hero.maxHP * 100)) : 0;
    const portrait = hero.portrait
      ? `<div class="mht-portrait" style="background-image:url('${hero.portrait}')"></div>`
      : `<div class="mht-portrait mht-portrait--fallback" style="background:${hero.colorFill}">${hero.name[0]}</div>`;

    // Sorts : touche, icône, recharge restante (alliés comme ennemis)
    const isCurrent = g.currentHero === hero;
    const spells = hero.spells.map(spell => {
      const cd = hero.cooldowns?.[spell.id] || 0;
      const usedCount = isCurrent ? (typeof g.spellsUsed[spell.id] === 'number' ? g.spellsUsed[spell.id] : (g.spellsUsed[spell.id] ? 999 : 0)) : 0;
      const used = isCurrent && usedCount >= g.spellMaxUses(hero, spell);
      const recall = spell.targetType === 'solo_recall' && hero.soloRecallActive;
      const keyMatch = spell.id.match(/_([qwer])$/i);
      const key = keyMatch ? keyMatch[1].toUpperCase() : spell.name[0].toUpperCase();
      let state, badge;
      if (spell.autoCast)      { state = 'auto'; badge = 'auto'; }
      else if (recall)         { state = 'ready'; badge = '↩'; }
      else if (cd > 0)         { state = 'cd';   badge = cd; }
      else if (used)           { state = 'used'; badge = '✓'; }
      else if (hero.currentMana < spell.manaCost) { state = 'mana'; badge = '💧'; }
      else                     { state = 'ready'; badge = ''; }
      return `
        <div class="mht-spell mht-spell--${state}" title="${spell.name}">
          <div class="mht-spell-ico"${spell.icon ? ` style="background-image:url('${spell.icon}')"` : ''}>
            ${spell.icon ? '' : `<span class="mht-spell-letter">${key}</span>`}
            <span class="mht-spell-key">${key}</span>
            ${badge !== '' ? `<span class="mht-spell-badge">${badge}</span>` : ''}
          </div>
        </div>`;
    }).join('');

    const items = Array.from({ length: 6 }, (_, i) => {
      const it = EQUIPMENT[hero.items[i]];
      return it
        ? `<span class="mht-item" data-tier="${it.tier || 1}" title="${it.name}"><img src="${it.icon}" alt=""></span>`
        : '<span class="mht-item mht-item--empty"></span>';
    }).join('') + hero.items.slice(6).map(id => {
      const it = EQUIPMENT[id];
      return it ? `<span class="mht-item" data-tier="${it.tier || 1}" title="${it.name}"><img src="${it.icon}" alt=""></span>` : '';
    }).join('');

    const pm = (hero.rootTurns || 0) > 0 ? 0 : hero.pm;
    const statusRow = this._buildStatusBadges(hero);
    const passive = HERO_TYPES[hero.id]?.passiveDescription
      || (typeof PASSIVE_LABELS !== 'undefined' && hero.passive ? PASSIVE_LABELS[hero.passive] : '');

    tip.style.setProperty('--pc', pc);
    tip.innerHTML = `
      <div class="mht-head">
        ${portrait}
        <div class="mht-id">
          <div class="mht-name">${hero.name}</div>
          <div class="mht-sub"><span class="mht-role">${hero.role}</span><span class="mht-player">J${hero.playerIdx + 1}</span></div>
        </div>
      </div>
      <div class="mht-bars">
        <div class="mht-bar mht-bar--hp"><i style="width:${hpPct}%"></i>${shPct > 0 ? `<b style="left:${hpPct}%;width:${shPct}%"></b>` : ''}<span>❤ ${hero.currentHP} / ${hero.maxHP}${hero.shield > 0 ? ` (+${hero.shield})` : ''}</span></div>
        <div class="mht-bar mht-bar--mana${(hero.passive === 'sinys_passive' || hero.passive === 'onys_passive') ? ' mht-bar--rage' : ''}"><i style="width:${manaPct}%"></i><span>${hero.currentMana} / ${hero.maxMana}</span></div>
      </div>
      <div class="mht-stats">
        <span title="AD">⚔ ${hero.ad}</span><span title="AP">✨ ${hero.ap}</span><span title="PM">👟 ${pm}</span>
        <span title="Armure">🛡 ${hero.armor}</span><span title="RM">🧿 ${hero.mr}</span><span title="PO">🎯 ${hero.po}</span>
      </div>
      ${statusRow.includes('hli-badge') ? `<div class="mht-status">${statusRow}</div>` : ''}
      <div class="mht-section">Sorts</div>
      <div class="mht-spells">${spells}</div>
      <div class="mht-items">${items}</div>
      ${passive ? `<div class="mht-passive"><span class="mht-passive-lbl">Passif</span> ${passive}</div>` : ''}`;

    tip.style.display = 'block';
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = clientX + 14, top = clientY - th / 2;
    if (left + tw > window.innerWidth)  left = clientX - tw - 14;
    if (top < 4)                        top  = 4;
    if (top + th > window.innerHeight)  top  = window.innerHeight - th - 4;
    tip.style.left = left + 'px';
    tip.style.top  = top  + 'px';
  }

  hideMapHeroTooltip() {
    this._mapHeroTooltip.style.display = 'none';
  }

  // ============================================================
  // SHOP OVERLAY
  // ============================================================

  _initInvTooltip() {
    const STAT_LABELS = { ad:'AD', ap:'AP', armor:'Armure', mr:'Résist. Mag',
      maxHP:'HP max', maxMana:'Mana max', pm:'PM', po:'PO',
      lifeSteal:'Vol de vie %', hpRegen:'Regen HP', manaRegen:'Regen Mana', manaRegenPct:'Regen Mana %',
      critChance:'Chance Critique %', extraAutoAttacks:'Attaques/tour',
      cdReduction:'Réduction CD',
      goldPerTurn:'Gold/tour', healEfficiency:'Efficacité soins %',
      goldSharePct:'Partage gold %', manaOnSpell:'Mana max/sort' };

    const show = (itemId, el) => {
      const item = EQUIPMENT[itemId];
      if (!item) return;
      const statsHtml = Object.entries(STAT_LABELS)
        .filter(([k]) => item.stats[k])
        .map(([k, lbl]) => `<div class="inv-tt-stat"><span>${lbl}</span><span>+${item.stats[k]}</span></div>`)
        .join('');
      const passiveHtml = item.passive
        ? `<div class="inv-tt-passive"><b>Passif :</b> ${item.passive}</div>` : '';
      this._tooltip.innerHTML = `
        <div class="inv-tt-name">${item.name} <span class="inv-tt-tier">T${item.tier}</span></div>
        <div class="inv-tt-stats">${statsHtml}</div>
        ${passiveHtml}`;
      const rect = el.getBoundingClientRect();
      this._tooltip.style.display = 'block';
      // Position : à droite du slot si assez de place, sinon à gauche
      const tw = this._tooltip.offsetWidth;
      const left = rect.right + 8 + tw > window.innerWidth ? rect.left - tw - 8 : rect.right + 8;
      this._tooltip.style.left = left + 'px';
      this._tooltip.style.top  = Math.min(rect.top, window.innerHeight - this._tooltip.offsetHeight - 8) + 'px';
    };

    const hide = () => { this._tooltip.style.display = 'none'; };

    [1, 2].forEach(pi => {
      const el = document.getElementById(`p${pi}-heroes-list`);
      el.addEventListener('mouseover', e => {
        const slot = e.target.closest('.hli-inv-slot--filled');
        if (slot) show(slot.dataset.itemId, slot);
      });
      el.addEventListener('mouseleave', hide);
      el.addEventListener('mouseout', e => {
        if (!e.target.closest('.hli-inv-slot--filled')) hide();
      });
    });
  }

  _itemIcon(item, cls = '') {
    return `<img src="${item.icon}" alt="${item.name}" class="item-icon ${cls}">`;
  }

  openShop() {
    const hero = this.game.currentHero;
    // Onglet « Recommandé » par défaut s'il existe des parties enregistrées avec ce héros
    window.League?.loadRecommendations();
    const defaultCat = hero && window.League?.recoFor(hero.id) ? 'reco'
      : this.game.globalTurn === 1 ? 'starter' : 'ad';
    this._shopCurrentCategory = defaultCat;
    document.getElementById('shop-overlay').style.display = 'flex';
    document.querySelectorAll('.shop-tab').forEach(t => t.classList.toggle('active', t.dataset.cat === defaultCat));
    this._refreshShopHero();
    this._refreshShopGrid(defaultCat);
    this._clearShopDetail();
  }

  closeShop() {
    document.getElementById('shop-overlay').style.display = 'none';
    this.render();
    this.updateUI();
  }

  _refreshShopHero() {
    const hero = this.game.currentHero;
    if (!hero) return;
    document.getElementById('shop-hero-name').textContent = `${hero.name} — J${hero.playerIdx + 1}`;
    document.getElementById('shop-hero-gold').textContent = `💰 ${hero.gold}g`;
    // Bannière : portrait + couleurs du joueur / du rôle
    const _ov = document.getElementById('shop-overlay');
    _ov.style.setProperty('--pc', hero.playerIdx === 0 ? '0,210,255' : '255,107,53');
    _ov.style.setProperty('--rc', hero.colorStroke);
    const _sArt = document.getElementById('shop-hero-art');
    const _sPortrait = HERO_TYPES[hero.id]?.portrait;
    if (_sArt) _sArt.style.backgroundImage = _sPortrait ? `url('${_sPortrait}')` : '';

    // Sync gold badge in the left hero list panel
    this._renderHeroList(hero.playerIdx);

    const hpPct   = (hero.currentHP   / hero.maxHP   * 100).toFixed(1);
    const manaPct = (hero.currentMana / hero.maxMana * 100).toFixed(1);
    document.getElementById('shop-bar-hp').style.width   = hpPct   + '%';
    const _manaBar = document.getElementById('shop-bar-mana');
    _manaBar.style.width = manaPct + '%';
    _manaBar.className = 'shop-bar-fill ' + ((hero.passive === 'sinys_passive' || hero.passive === 'onys_passive') ? 'shop-rage-fill' : 'shop-mana-fill');
    document.getElementById('shop-bar-hp-num').textContent   = `${hero.currentHP}/${hero.maxHP}`;
    document.getElementById('shop-bar-mana-num').textContent = `${hero.currentMana}/${hero.maxMana}`;

    const STAT_LABELS = { ad:'⚔ AD', ap:'✨ AP', armor:'🛡 Armure', mr:'🧿 RésistMag',
                          pm:'🏃 PM', po:'🎯 PO', lifeSteal:'🩸 VolVie', hpRegen:'💚 RegenHP', manaRegen:'💙 RegenMana',
                          critChance:'🎲 Crit', extraAutoAttacks:'💥 AA/tour', cdReduction:'⏬ −CD' };
    const _STAT_PCT = new Set(['lifeSteal', 'critChance']);
    const statsEl = document.getElementById('shop-hero-stats');
    statsEl.innerHTML = Object.entries(STAT_LABELS)
      .filter(([k]) => (k !== 'extraAutoAttacks' && k !== 'critChance') || (hero[k] ?? 0) > 0)
      .map(([k, lbl]) => {
        const val = hero[k] ?? 0;
        const display = _STAT_PCT.has(k) ? `${val}%` : k === 'extraAutoAttacks' ? `+${val}` : val;
        return `<span>${lbl}: <b>${display}</b></span>`;
      })
      .join('');

    const invEl = document.getElementById('shop-inventory');
    invEl.innerHTML = '';
    if (!hero.items.length) {
      invEl.innerHTML = '<div style="font-size:0.68rem;color:var(--muted)">Aucun item</div>';
    } else {
      const counts = {};
      hero.items.forEach(id => counts[id] = (counts[id] || 0) + 1);
      Object.entries(counts).forEach(([id, n]) => {
        const item = EQUIPMENT[id];
        const refund = Math.floor(item.totalCost * 0.8);
        const div = document.createElement('div');
        div.className = 'inv-item';
        div.innerHTML = `${this._itemIcon(item, 'inv-item-icon')}
          <span class="inv-item-name">${item.name}${n > 1 ? ` ×${n}` : ''}</span>
          <span class="inv-item-tier">${item.isStarter ? 'Starter' : 'T' + item.tier}</span>`;
        const sellBtn = document.createElement('button');
        sellBtn.className = 'inv-sell-btn';
        sellBtn.textContent = `Vendre ${refund}g`;
        sellBtn.addEventListener('click', () => {
          window.input._shopSell(id);
        });
        div.appendChild(sellBtn);
        invEl.appendChild(div);
      });
    }
  }

  _refreshShopGrid(cat) {
    this._shopCurrentCategory = cat;
    const hero = this.game.currentHero;
    const grid = document.getElementById('shop-grid');
    grid.innerHTML = '';

    // Helper : ajoute un séparateur de tier dans la grid
    const _tierHeader = tier => {
      const h = document.createElement('div');
      h.className = 'shop-tier-header';
      h.textContent = `Tier ${tier}`;
      grid.appendChild(h);
    };

    // Helper : construit une carte item et l'ajoute à la grid
    const _addCard = (item, { owned = false, bootsBlocked = false } = {}) => {
      const cost      = this.game.getBuyCost(hero, item.id);
      const craftable = item.recipe.length > 0 && this.game._hasComponents(hero, item.recipe);
      const hasPartial = item.recipe.some(cId => hero.items.includes(cId));
      const affordable = !owned && !bootsBlocked && hero.gold >= cost;
      const priceClass = affordable ? 'sic-ok' : hasPartial ? 'sic-partial' : 'sic-bad';
      const card = document.createElement('div');
      card.className = 'shop-item-card' +
        (craftable ? ' shop-craftable' : '') +
        (affordable || owned ? '' : ' shop-unaffordable') +
        (owned ? ' shop-owned' : '');
      card.dataset.itemId = item.id;
      card.dataset.tier = item.tier;
      card.innerHTML = `
        ${this._itemIcon(item, 'sic-icon')}
        <span class="sic-name">${item.name}</span>
        <span class="sic-tier-badge">T${item.tier}</span>
        ${owned
          ? '<span class="sic-owned">✓ Équipé</span>'
          : `<span class="sic-cost ${priceClass}">${cost}g</span>`}
        ${craftable && !owned ? '<span class="sic-forge">⚒ Forger</span>' : ''}`;
      card.addEventListener('mouseenter', () => {
        document.querySelectorAll('.shop-item-card').forEach(c => {
          const ci = EQUIPMENT[c.dataset.itemId];
          if (!ci) return;
          if (ci.recipe.includes(item.id)) c.classList.add('shop-highlight-upgrade');
          if (item.recipe.includes(ci.id)) c.classList.add('shop-highlight-component');
        });
      });
      card.addEventListener('mouseleave', () => {
        document.querySelectorAll('.shop-highlight-upgrade,.shop-highlight-component').forEach(c => {
          c.classList.remove('shop-highlight-upgrade', 'shop-highlight-component');
        });
      });
      grid.appendChild(card);
    };

    // Onglet Recommandé : objets les plus présents en fin de partie avec ce héros, pondérés par
    // leur taux de victoire (200 dernières parties en ligne, les récentes comptent plus — server/league.js)
    if (cat === 'reco') {
      const reco = window.League?.recoFor(hero.id);
      if (!reco) {
        grid.innerHTML = '<div class="shop-reco-empty">Pas encore de partie enregistrée avec ce héros : les recommandations apparaîtront après quelques parties.</div>';
        return;
      }
      const intro = document.createElement('div');
      intro.className = 'shop-reco-intro';
      intro.innerHTML = `<span>⭐ Les objets les plus joués et les plus gagnants avec ce héros</span>
        <span class="shop-reco-n"><b>${reco.games}</b> <span>parties récentes</span></span>
        <span class="shop-reco-legend"><span>🎯 = taux de pick</span><span>🏆 = taux de victoire</span></span>`;
      grid.appendChild(intro);
      const hasStarter = hero.items.some(id => EQUIPMENT[id]?.isStarter);
      const bootsInInv = hero.items.filter(id => EQUIPMENT[id]?.isBoots).length;
      const groups = [
        { title: 'Starter', max: 2, test: it => it.isStarter },
        { title: 'Bottes',  max: 2, test: it => it.isBoots },
        { title: 'Objets',  max: 8, test: it => !it.isStarter && !it.isBoots },
      ];
      groups.forEach(g => {
        const list = reco.items.filter(r => g.test(EQUIPMENT[r.id])).slice(0, g.max);
        if (!list.length) return;
        const h = document.createElement('div');
        h.className = 'shop-tier-header';
        h.textContent = g.title;
        grid.appendChild(h);
        list.forEach(r => {
          const item  = EQUIPMENT[r.id];
          const owned = hero.items.includes(item.id);
          const craftable  = item.recipe.length > 0 && this.game._hasComponents(hero, item.recipe);
          const bootsFreed = craftable ? item.recipe.filter(cId => EQUIPMENT[cId]?.isBoots).length : 0;
          const blocked = !owned && ((item.isStarter && hasStarter) || (item.isBoots && bootsInInv - bootsFreed >= 1));
          _addCard(item, { owned, bootsBlocked: blocked });
          const card = grid.lastElementChild;
          if (item.isStarter) { card.dataset.tier = 's'; card.querySelector('.sic-tier-badge').textContent = 'Starter'; }
          card.insertAdjacentHTML('beforeend',
            `<span class="sic-reco"><span title="Taux de pick">🎯 ${r.pr}%</span><span title="Taux de victoire">🏆 ${r.wr}%</span></span>`);
        });
      });
      return;
    }

    // Onglet Bottes : items avec isBoots, groupés par tier
    if (cat === 'boots') {
      const items      = Object.values(EQUIPMENT).filter(i => i.isBoots).sort((a, b) => a.tier - b.tier);
      const bootsInInv = hero.items.filter(id => EQUIPMENT[id]?.isBoots).length;
      let lastTier = null;
      items.forEach(item => {
        if (item.tier !== lastTier) { _tierHeader(item.tier); lastTier = item.tier; }
        const owned      = hero.items.includes(item.id);
        const craftable  = item.recipe.length > 0 && this.game._hasComponents(hero, item.recipe);
        const bootsFreed = craftable ? item.recipe.filter(cId => EQUIPMENT[cId]?.isBoots).length : 0;
        _addCard(item, { owned, bootsBlocked: !owned && bootsInInv - bootsFreed >= 1 });
      });
      return;
    }

    // Onglet Starter : items starters uniquement (1 max par héros)
    if (cat === 'starter') {
      const hasStarter = hero.items.some(id => EQUIPMENT[id]?.isStarter);
      const starters   = Object.values(EQUIPMENT).filter(i => i.isStarter && !i.notBuyable);
      const h = document.createElement('div');
      h.className = 'shop-tier-header';
      h.textContent = 'Starters — 1 maximum par héros';
      grid.appendChild(h);
      starters.forEach(item => {
        const owned         = hero.items.includes(item.id);
        const starterLocked = !owned && hasStarter;
        const cost          = this.game.getBuyCost(hero, item.id);
        const affordable    = !owned && !starterLocked && hero.gold >= cost;
        const card = document.createElement('div');
        card.className = 'shop-item-card' + (affordable || owned ? '' : ' shop-unaffordable') + (owned ? ' shop-owned' : '');
        card.dataset.itemId = item.id;
        card.dataset.tier = 's';
        card.innerHTML = `
          ${this._itemIcon(item, 'sic-icon')}
          <span class="sic-name">${item.name}</span>
          <span class="sic-tier-badge">Starter</span>
          ${owned
            ? '<span class="sic-owned">✓ Équipé</span>'
            : starterLocked
              ? '<span class="sic-bad" style="font-size:0.65rem">Déjà 1 starter</span>'
              : `<span class="sic-cost ${affordable ? 'sic-ok' : 'sic-bad'}">${cost}g</span>`}`;
        grid.appendChild(card);
      });
      return;
    }

    // Onglets stats : filtrer par stat principale
    const STAT_FILTERS = {
      ad:   i => (i.stats.ad    || 0) > 0,
      ap:   i => (i.stats.ap    || 0) > 0,
      hp:   i => (i.stats.maxHP || 0) > 0,
      res:  i => (i.stats.armor || 0) > 0 || (i.stats.mr || 0) > 0,
      mana: i => (i.stats.maxMana || 0) > 0 || (i.stats.manaRegen || 0) > 0 || (i.stats.manaRegenPct || 0) > 0,
      util: i => !i.notInUtil && ((i.stats.lifeSteal       || 0) > 0 || (i.stats.cdReduction    || 0) > 0 ||
                 (i.stats.bonusSpellRange|| 0) > 0 || (i.stats.hpRegen         || 0) > 0 ||
                 (i.stats.goldPerTurn    || 0) > 0 || (i.stats.healEfficiency   || 0) > 0 ||
                 (i.stats.manaOnSpell    || 0) > 0 || (i.stats.goldSharePct     || 0) > 0),
      crit: i => (i.stats.critChance       || 0) > 0,
      aa:   i => (i.stats.extraAutoAttacks || 0) > 0
    };
    const statFilter = STAT_FILTERS[cat];
    if (statFilter) {
      const items = Object.values(EQUIPMENT)
        .filter(i => !i.isBoots && !i.isStarter && !i.notBuyable && statFilter(i))
        .sort((a, b) => a.tier - b.tier);
      if (!items.length) {
        grid.innerHTML = '<div style="padding:20px;color:var(--muted);font-size:0.8rem">Aucun item dans cette catégorie.</div>';
        return;
      }
      let lastTier = null;
      items.forEach(item => {
        if (item.tier !== lastTier) { _tierHeader(item.tier); lastTier = item.tier; }
        _addCard(item, { owned: hero.items.includes(item.id) });
      });
    }
  }

  _showShopDetail(itemId) {
    const item = EQUIPMENT[itemId];
    const hero = this.game.currentHero;
    const crafting   = item.recipe.length > 0 && this.game._hasComponents(hero, item.recipe);
    const cost       = this.game.getBuyCost(hero, item.id);
    const canAfford  = hero.gold >= cost;

    // Net stat changes (accounting for consumed components when crafting)
    const STAT_LABELS = { ad:'AD', ap:'AP', armor:'Armure %', mr:'Résist. Mag',
                          maxHP:'HP max', maxMana:'Mana max', pm:'PM', po:'PO',
                          lifeSteal:'Vol de vie %', hpRegen:'Regen HP', manaRegen:'Regen Mana', manaRegenPct:'Regen Mana %',
                          critChance:'Chance Critique %', extraAutoAttacks:'Attaques/tour',
                          cdReduction:'Réduction CD',
                          goldPerTurn:'Gold/tour', healEfficiency:'Efficacité soins %',
                          goldSharePct:'Partage gold %', manaOnSpell:'Mana max/sort' };
    const netStats = { ...item.stats };
    if (crafting) {
      const toRemove = [...item.recipe];
      toRemove.forEach(cId => {
        const comp = EQUIPMENT[cId];
        Object.entries(comp.stats).forEach(([s, v]) => { netStats[s] = (netStats[s] || 0) - v; });
      });
    }

    // Ne pas afficher manaOnSpellMax (cap interne), ni les stats à 0
    delete netStats.manaOnSpellMax;

    let statHtml = '';
    Object.entries(STAT_LABELS).forEach(([stat, lbl]) => {
      const delta = netStats[stat];
      if (!delta) return;
      const cur   = hero[stat] ?? 0;
      const color = delta > 0 ? '#2ecc71' : '#e74c3c';
      const sign  = delta > 0 ? '+' : '';
      statHtml += `<div class="sd-stat">
        <span class="sd-sname">${lbl}:</span>
        <span class="sd-sval">${cur} → <b style="color:${color}">${cur + delta}</b>
          <span style="color:${color};font-size:0.65rem">(${sign}${delta})</span></span>
      </div>`;
    });
    if (!statHtml && item.instant?.currentHP) {
      statHtml = `<div class="sd-stat"><span class="sd-sname">HP:</span>
        <span class="sd-sval"><b style="color:#2ecc71">+${item.instant.currentHP}</b> instantané</span></div>`;
    }

    // Recipe display
    let recipeHtml = '';
    if (item.recipe.length) {
      const counts = {};
      item.recipe.forEach(cId => counts[cId] = (counts[cId] || 0) + 1);
      recipeHtml = '<div class="sd-recipe">Recette : ';
      Object.entries(counts).forEach(([cId, needed]) => {
        const comp = EQUIPMENT[cId];
        const tmp = [...hero.items];
        let have = 0;
        for (let i = 0; i < needed; i++) { const ix = tmp.indexOf(cId); if (ix !== -1) { have++; tmp.splice(ix, 1); } }
        const ok    = have >= needed;
        const color = ok ? '#2ecc71' : '#e74c3c';
        const label = needed > 1 ? `${comp.name} ×${needed}` : comp.name;
        recipeHtml += `<span class="sd-comp" data-item-id="${cId}" style="color:${color};cursor:pointer" title="Acheter ${comp.name}">${this._itemIcon(comp, 'sd-comp-icon')} ${label} <span class="sd-check">[${have}/${needed}]</span></span>`;
      });
      recipeHtml += '</div>';
    }

    const tierLabel  = `Tier ${item.tier}`;
    const btnClass   = crafting ? 'sd-buy-btn sd-forge-btn' : 'sd-buy-btn';
    const btnLabel   = crafting ? `⚒ Forger — ${cost}g` : `Acheter — ${cost}g`;
    const passiveHtml = item.passive
      ? `<div class="sd-passive"><span class="sd-passive-label">Passif :</span> ${item.passive}${item.roleRestrictionNote ? `<div class="sd-role-restriction">${item.roleRestrictionNote}</div>` : ''}</div>` : '';

    const detail = document.getElementById('shop-detail');
    detail.dataset.tier = item.isStarter ? 's' : item.tier;
    detail.innerHTML = `
      <div class="sd-icon-frame">${this._itemIcon(item, 'sd-icon')}</div>
      <div class="sd-main">
        <div class="sd-header">${item.name} <span class="sd-tier">${tierLabel}</span></div>
        ${recipeHtml}
        <div class="sd-stats">${statHtml}</div>
        ${passiveHtml}
      </div>
      <div class="sd-buy-row">
        <span class="sd-cost-label">${crafting ? '(composants en inventaire ✓)' : `Coût total : ${cost}g`}</span>
        <button class="${btnClass}" data-item-id="${itemId}" ${canAfford ? '' : 'disabled'}>${btnLabel}</button>
      </div>`;
  }

  _clearShopDetail() {
    const detail = document.getElementById('shop-detail');
    delete detail.dataset.tier;
    detail.innerHTML = '<div class="sd-placeholder">Survolez un item pour voir ses détails</div>';
  }

  // ============================================================
  // SHARED HELPERS
  // ============================================================

  appendLog(msg) {
    const el = document.getElementById('combat-log');
    if (!el) return;
    const div = document.createElement('div');
    div.className = 'log-entry';
    const low = msg.toLowerCase();
    if (/──/.test(msg))                                      div.classList.add('log-turn');
    else if (/kill|mort|éliminé/.test(low))                 div.classList.add('log-kill');
    else if (/soigne|régénère|hp\s*\+|se soigne/.test(low)) div.classList.add('log-heal');
    else if (/dégât|dégâts|−\d/.test(low))                  div.classList.add('log-dmg');
    else if (/^\s*💰/.test(msg))                             div.classList.add('log-gold');
    // Camp de la ligne (liseré bleu / orange) : « Joueur N » ou, à défaut, le 1er héros cité.
    // Le texte reste un seul nœud (la traduction coréenne traduit la ligne entière).
    const _jm = msg.match(/Joueur ([12])/);
    let _side = _jm ? +_jm[1] - 1 : -1;
    if (_side < 0 && this.game?.players) {
      let best = Infinity;
      this.game.players.forEach((p, pi) => p.heroes.forEach(h => {
        const i = h?.name ? msg.indexOf(h.name) : -1;
        if (i >= 0 && i < best) { best = i; _side = pi; }
      }));
    }
    if (_side >= 0) div.dataset.side = _side + 1;
    div.textContent = msg;
    el.appendChild(div);
    while (el.children.length > 120) el.removeChild(el.firstChild);
    el.scrollTop = el.scrollHeight;
  }

  updateTimer(seconds, paused = false) {
    const el = document.getElementById('timer-display');
    if (!el) return;
    el.textContent = paused ? `⏸ ${seconds}s` : `⏱ ${seconds}s`;
    el.style.color = paused ? '#f0c040' : (seconds <= 15 ? '#e74c3c' : '#ecf0f1');
  }

  showGameOver(winnerIdx, matchResult) {
    document.getElementById('game-screen').classList.remove('active');
    const screen = document.getElementById('gameover-screen');
    const draw = winnerIdx === null || winnerIdx === undefined;
    screen.classList.toggle('go-draw', draw);
    screen.classList.toggle('go-win-p1', winnerIdx === 0);
    screen.classList.toggle('go-win-p2', winnerIdx === 1);
    // relance les animations d'entrée à chaque affichage
    screen.classList.remove('go-anim'); void screen.offsetWidth; screen.classList.add('go-anim');
    screen.classList.add('active');
    document.getElementById('gameover-kicker').textContent = draw ? 'Match nul' : 'Victoire';
    document.getElementById('gameover-crown').textContent = draw ? '⚖️' : '🏆';
    document.getElementById('gameover-title').textContent =
      draw ? 'Match nul !'
        : matchResult?.winnerName ? `${matchResult.winnerName} remporte la partie !`   // pseudo (en ligne)
        : `Joueur ${winnerIdx + 1} remporte la partie !`;
    document.getElementById('gameover-scoreboard').innerHTML = matchResult ? renderGameOver(matchResult) : '';
    if (window.SFX) window.SFX.play(draw ? 'phase' : 'victory');
  }

  // Highlights
  clearHighlights() {
    this.highlightMove               = [];
    this.highlightAttack             = [];
    this.highlightAttackRange        = [];
    this.highlightAttackRangeBlocked = [];
    this.highlightSplashCells        = [];
    this.highlightSpell       = { heroes: [], cells: [], cellsBlocked: [], heroesOutOfRange: [] };
    this.zoneSpellTarget   = null;
    this.highlightPushDirs = [];
    this.pushDirArrows     = [];
    this.highlightWolfMove       = [];
    this.highlightMoveTrapBlocked = [];
  }

  setMoveHighlight() {
    this.highlightMove            = this.game.getReachableCells(true);
    this.highlightMoveTrapBlocked = this.game.getTrapBlockedCells();
  }
  setWolfMoveHighlight(wolf) { this.highlightWolfMove = this.game.getWolfReachableCells(wolf); }
  setAttackHighlight() {
    const hero = this.game.currentHero;
    const isLayia = hero?.passive === 'layia_passive';
    this.highlightAttack         = this.game.getAttackTargets();
    const allCells               = this.game.getAttackRangeCells();
    if (isLayia || !hero?.position) {
      this.highlightAttackRange        = allCells;
      this.highlightAttackRangeBlocked = [];
    } else {
      this.highlightAttackRange        = allCells.filter(c => this.game._hasLineOfSight(hero.position, c, true));
      this.highlightAttackRangeBlocked = allCells.filter(c => !this.game._hasLineOfSight(hero.position, c, true));
    }
  }
  setSpellHighlight(spell) {
    const targets = this.game.getSpellTargets(spell);
    const hero = this.game.currentHero;
    // Séparer les cases selon la ligne de vue
    if (hero?.position && !spell.targetAll && !spell.ignoresLoS &&
        spell.targetType !== 'self' && spell.targetType !== 'no_target' && spell.targetType !== 'bomb_zone') {
      const clear = [], blocked = [];
      (targets.cells || []).forEach(c => {
        (this.game._hasLineOfSight(hero.position, c, true) ? clear : blocked).push(c);
      });
      targets.cells        = clear;
      targets.cellsBlocked = blocked;
    }
    this.highlightSpell = targets;
  }

  setWindGlyphDirectionHighlight(cx, cy) {
    this.highlightPushDirs = [];
    this.pushDirArrows     = [];
    const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
    dirs.forEach(({dx, dy}) => {
      const cells = [];
      for (let step = 1; step <= 3; step++) {
        const nx = cx + dx * step, ny = cy + dy * step;
        if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) break;
        if (isWall(nx, ny)) break;
        cells.push({ x: nx, y: ny });
      }
      if (cells.length) {
        cells.forEach(c => this.highlightPushDirs.push(c));
        const end = cells[cells.length - 1];
        this.pushDirArrows.push({ x: end.x, y: end.y, dx, dy });
      }
    });
  }

  setPushDirectionHighlight(enemy) {
    this.highlightPushDirs = [];
    this.pushDirArrows     = [];
    const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];
    dirs.forEach(({dx, dy}) => {
      const cells = [];
      for (let step = 1; step <= 3; step++) {
        const nx = enemy.position.x + dx * step, ny = enemy.position.y + dy * step;
        if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) break;
        if (isWall(nx, ny) || this.game.getHeroAt(nx, ny)) break;
        cells.push({ x: nx, y: ny });
      }
      if (cells.length) {
        cells.forEach(c => this.highlightPushDirs.push(c));
        const end = cells[cells.length - 1];
        this.pushDirArrows.push({ x: end.x, y: end.y, dx, dy });
      }
    });
  }

  // Returns { inZone, valid } for the cell (x,y) given the spell hovered at (tx,ty)
  _spellHoverCell(sp, hero, tx, ty, x, y) {
    const g    = this.game;
    const dist = g._manhattan(hero.position, { x: tx, y: ty });
    const inRange = dist <= sp.range;

    switch (sp.targetType) {
      case 'enemy_hero':
      case 'dash_to_enemy': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        const lineOk = !sp.requiresLine || tx === hero.position.x || ty === hero.position.y;
        return { inZone: true, valid: inRange && lineOk && !!t && t.playerIdx !== hero.playerIdx };
      }
      case 'ally_hero':
      case 'dash_to_ally': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        return { inZone: true, valid: inRange && !!t && t.playerIdx === hero.playerIdx && t !== hero };
      }
      case 'cell':
      case 'stealth_dash': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        return { inZone: true, valid: inRange && !isWall(tx, ty) && !g.getHeroAt(tx, ty) };
      }
      case 'zone': {
        const sz = sp.zone?.size ?? 1;
        if (Math.abs(x - tx) > sz || Math.abs(y - ty) > sz) return { inZone: false, valid: false };
        // Penelope Q (1.7.0) : valide si un allié est dans le carré
        if (sp.allyShieldSquare) return { inZone: true, valid: inRange && g._getAllies(hero.playerIdx).some(a =>
          a.position && Math.abs(a.position.x - tx) <= sz && Math.abs(a.position.y - ty) <= sz) };
        const hit = g._getEnemies(hero.playerIdx).some(e =>
          Math.abs(e.position.x - tx) <= sz && Math.abs(e.position.y - ty) <= sz
        );
        return { inZone: true, valid: inRange && hit };
      }
      case 'velna_q': {
        // Case de dash valide : en ligne, 1-2 cases, libre
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const vqdx = tx - hero.position.x, vqdy = ty - hero.position.y;
        const isCardinal = (vqdx === 0) !== (vqdy === 0);
        const vqDist = Math.abs(vqdx) + Math.abs(vqdy);
        const free = !isWall(tx, ty) && !g.getHeroAt(tx, ty);
        return { inZone: true, valid: isCardinal && vqDist >= 1 && vqDist <= 2 && free };
      }
      case 'velna_w': {
        // Même logique que hate_wall
        const hwdx = tx - hero.position.x, hwdy = ty - hero.position.y;
        if ((hwdx !== 0 && hwdy !== 0) || (hwdx === 0 && hwdy === 0)) return { inZone: false, valid: false };
        if (Math.abs(hwdx) + Math.abs(hwdy) !== sp.range) return { inZone: false, valid: false };
        const perpDx = hwdy !== 0 ? 1 : 0, perpDy = hwdx !== 0 ? 1 : 0;
        for (let off = -1; off <= 1; off++) {
          const wx = tx + perpDx * off, wy = ty + perpDy * off;
          if (x === wx && y === wy) {
            const hasEnemy = g._getEnemies(hero.playerIdx).some(e => e.position && e.position.x === wx && e.position.y === wy);
            return { inZone: true, valid: !isWall(tx, ty) && hasEnemy };
          }
        }
        return { inZone: false, valid: false };
      }
      case 'velna_r': {
        // Toutes les cases sur la ligne orthogonale
        const rdx = tx - hero.position.x, rdy = ty - hero.position.y;
        if ((rdx !== 0 && rdy !== 0) || (rdx === 0 && rdy === 0)) return { inZone: false, valid: false };
        const rudx = Math.sign(rdx), rudy = Math.sign(rdy);
        // La case survolée doit être sur la même ligne que tx,ty depuis hero
        if (rudx !== 0 && y !== hero.position.y) return { inZone: false, valid: false };
        if (rudy !== 0 && x !== hero.position.x) return { inZone: false, valid: false };
        const hasEnemy = g._getEnemies(hero.playerIdx).some(e =>
          e.position && (rudx !== 0 ? e.position.y === hero.position.y : e.position.x === hero.position.x)
        );
        return { inZone: true, valid: hasEnemy };
      }
      case 'diamond_zone':
      case 'egnamita_w': {
        const sz = sp.zone?.size ?? 2;
        if (Math.abs(x - tx) + Math.abs(y - ty) > sz) return { inZone: false, valid: false };
        // Nejir Q (1.7.0) : en ligne droite uniquement
        if (sp.lineOnly && tx !== hero.position.x && ty !== hero.position.y) return { inZone: true, valid: false };
        // Taarav Q / Nejir Q (1.7.0) : la boule / la lance se posent même sans ennemi touché
        if (sp.taaravBall || sp.nejirQ) return { inZone: true, valid: inRange };
        const hit = g._getEnemies(hero.playerIdx).some(e =>
          Math.abs(e.position.x - tx) + Math.abs(e.position.y - ty) <= sz
        );
        return { inZone: true, valid: inRange && hit };
      }
      case 'trap': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const blocked = isWall(tx, ty) || !!g.getHeroAt(tx, ty) || g.traps.some(t => t.x === tx && t.y === ty);
        return { inZone: true, valid: inRange && !blocked };
      }
      case 'line_zone': {
        const sp2 = sp;
        const ldx = tx - hero.position.x, ldy = ty - hero.position.y;
        if (ldx !== 0 && ldy !== 0) return { inZone: false, valid: false };
        const minR = sp2.minRange ?? 1, maxR = sp2.maxRange ?? sp2.range;
        const dist2 = Math.abs(ldx) + Math.abs(ldy);
        if (dist2 < minR || dist2 > maxR) return { inZone: false, valid: false };
        const dirX = ldx === 0 ? 0 : (ldx > 0 ? 1 : -1);
        const dirY = ldy === 0 ? 0 : (ldy > 0 ? 1 : -1);
        // Highlight all cells in the line from minRange to maxRange in that direction
        // (Zaler Q : le rayon s'arrête sur le premier ennemi)
        let lastStep = maxR;
        if (sp2.zalerQ) {
          for (let step = minR; step <= maxR; step++) {
            const e = g.getHeroAt(hero.position.x + dirX * step, hero.position.y + dirY * step);
            if (e && e.playerIdx !== hero.playerIdx) { lastStep = step; break; }
          }
        }
        let inLine = false;
        for (let step = minR; step <= lastStep; step++) {
          if (x === hero.position.x + dirX * step && y === hero.position.y + dirY * step) { inLine = true; break; }
        }
        if (!inLine) return { inZone: false, valid: false };
        const valid = g._getEnemies(hero.playerIdx).some(e => {
          const ex = e.position.x - hero.position.x, ey = e.position.y - hero.position.y;
          if (dirX !== 0 && ey === 0 && Math.sign(ex) === dirX) {
            const s = Math.abs(ex); return s >= minR && s <= maxR;
          }
          if (dirY !== 0 && ex === 0 && Math.sign(ey) === dirY) {
            const s = Math.abs(ey); return s >= minR && s <= maxR;
          }
          return false;
        });
        return { inZone: true, valid };
      }
      case 'bomb_zone': {
        // Losange Manhattan ≤ 2 centré sur la case survolée
        if (Math.abs(x - tx) + Math.abs(y - ty) > 2) return { inZone: false, valid: false };
        return { inZone: true, valid: !isWall(tx, ty) };
      }
      case 'push_enemy': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        return { inZone: true, valid: !!t && t.playerIdx !== hero.playerIdx && g._manhattan(hero.position, t.position) <= sp.range };
      }
      case 'hate_wall': {
        const hwdx = tx - hero.position.x, hwdy = ty - hero.position.y;
        if ((hwdx !== 0 && hwdy !== 0) || (hwdx === 0 && hwdy === 0)) return { inZone: false, valid: false };
        if (Math.abs(hwdx) + Math.abs(hwdy) !== sp.range) return { inZone: false, valid: false };
        const perpDx = hwdy !== 0 ? 1 : 0, perpDy = hwdx !== 0 ? 1 : 0;
        const hwHalf = Math.floor((sp.wallWidth || 3) / 2);
        for (let off = -hwHalf; off <= hwHalf; off++) {
          const wx = tx + perpDx * off, wy = ty + perpDy * off;
          if (x === wx && y === wy) return { inZone: true, valid: !isWall(tx, ty) };
        }
        return { inZone: false, valid: false };
      }
      case 'swap_ally': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        return { inZone: true, valid: !!t && t.playerIdx === hero.playerIdx && t !== hero };
      }
      case 'fenino_q': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        if (!t || t.playerIdx !== hero.playerIdx || t === hero) return { inZone: true, valid: false };
        return { inZone: true, valid: g._manhattan(hero.position, t.position) <= sp.range };
      }
      case 'fenino_w': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        if (!t || t.playerIdx === hero.playerIdx) return { inZone: true, valid: false };
        return { inZone: true, valid: g._manhattan(hero.position, t.position) <= sp.range };
      }
      case 'dash_behind_enemy': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        if (!t || t.playerIdx === hero.playerIdx) return { inZone: true, valid: false };
        const rdx = tx - hero.position.x, rdy = ty - hero.position.y;
        if (rdx !== 0 && rdy !== 0) return { inZone: true, valid: false };
        return { inZone: true, valid: Math.abs(rdx) + Math.abs(rdy) <= sp.range };
      }
      case 'lame_eau': {
        const rdx = tx - hero.position.x, rdy = ty - hero.position.y;
        if (rdx !== 0 && rdy !== 0) return { inZone: false, valid: false };
        if (Math.abs(rdx) + Math.abs(rdy) !== 2) return { inZone: false, valid: false };
        if (Math.abs(x - tx) > 1 || Math.abs(y - ty) > 1) return { inZone: false, valid: false };
        return { inZone: true, valid: !isWall(tx, ty) };
      }
      case 'cone_zone': {
        // Cône orthogonal dans la direction (hero→target)
        const cdx = tx - hero.position.x, cdy = ty - hero.position.y;
        if (cdx !== 0 && cdy !== 0) return { inZone: false, valid: false };
        if (cdx === 0 && cdy === 0)  return { inZone: false, valid: false };
        const fdx = Math.sign(cdx), fdy = Math.sign(cdy);
        const fwd = fdx !== 0 ? (x - hero.position.x) * fdx : (y - hero.position.y) * fdy;
        const lat = fdx !== 0 ? Math.abs(y - hero.position.y) : Math.abs(x - hero.position.x);
        if (fwd < 1 || fwd > sp.range || lat > fwd) return { inZone: false, valid: false };
        const hit = g._getEnemies(hero.playerIdx).some(e => {
          const ef = fdx !== 0 ? (e.position.x - hero.position.x) * fdx : (e.position.y - hero.position.y) * fdy;
          const el = fdx !== 0 ? Math.abs(e.position.y - hero.position.y) : Math.abs(e.position.x - hero.position.x);
          return ef >= 1 && ef <= sp.range && el <= ef;
        });
        return { inZone: true, valid: hit };
      }
      case 'pibot_r': {
        if (Math.abs(x - tx) + Math.abs(y - ty) > 1) return { inZone: false, valid: false };
        const prdx = tx - hero.position.x, prdy = ty - hero.position.y;
        if (prdx !== 0 && prdy !== 0) return { inZone: true, valid: false };
        const prDist = Math.abs(prdx) + Math.abs(prdy);
        if (prDist === 0 || prDist > sp.range) return { inZone: true, valid: false };
        const prHit = g._getEnemies(hero.playerIdx).some(e =>
          Math.abs(e.position.x - tx) + Math.abs(e.position.y - ty) <= 1
        );
        return { inZone: true, valid: prHit };
      }
      case 'faena_w': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const dist1 = Math.abs(tx - hero.position.x) + Math.abs(ty - hero.position.y);
        const free = !isWall(tx, ty) && !g.getHeroAt(tx, ty);
        return { inZone: true, valid: dist1 === 1 && free };
      }
      case 'faena_r': {
        if (Math.abs(x - tx) + Math.abs(y - ty) > 1) return { inZone: false, valid: false };
        const inRange = g._manhattan(hero.position, { x: tx, y: ty }) <= sp.range;
        const hit = g._getEnemies(hero.playerIdx).some(e =>
          Math.abs(e.position.x - tx) + Math.abs(e.position.y - ty) <= 1
        );
        return { inZone: true, valid: inRange && hit };
      }
      case 'zaler_r': {
        // Zone 6×6 (ZALER_ZONE_SIZE) : la case visée est le coin haut-gauche du carré central 2×2
        // (même calcul que le moteur)
        const half = ZALER_ZONE_SIZE / 2 - 1;
        if (!g._inZalerZone({ x0: tx - half, y0: ty - half }, { x, y })) return { inZone: false, valid: false };
        return { inZone: true, valid: inRange };
      }
      case 'aegis_q': {
        // Aperçu : la case visée + le cône que couvrira le bouclier dans cette direction
        const aqOk = (g.getSpellTargets(sp).cells || []).some(c => c.x === tx && c.y === ty);
        if (x === tx && y === ty) return { inZone: true, valid: aqOk };
        if (!aqOk) return { inZone: false, valid: false };
        const inCone = g._aegisCovers({ position: hero.position, aegisDir: { dx: tx - hero.position.x, dy: ty - hero.position.y } }, { x, y });
        return { inZone: inCone, valid: true };
      }
      case 'aegis_r': {
        const arOk = (g.getSpellTargets(sp).cells || []).some(c => c.x === tx && c.y === ty);
        if (!arOk) return { inZone: x === tx && y === ty, valid: false };
        const { center, side } = g._aegisImpactCells(hero, tx, ty, sp.lineBehind ?? 5);
        const inZ = (center.x === x && center.y === y) || side.some(c => c.x === x && c.y === y);
        return { inZone: inZ, valid: true };
      }
      case 'nova_q': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const nqOk = (g.getSpellTargets(sp).cells || []).some(c => c.x === tx && c.y === ty);
        return { inZone: true, valid: nqOk };
      }
      case 'nova_wall': {
        const nwdx = tx - hero.position.x, nwdy = ty - hero.position.y;
        if ((nwdx !== 0 && nwdy !== 0) || (nwdx === 0 && nwdy === 0)) return { inZone: false, valid: false };
        if (!g._novaWallCells(hero, tx, ty, sp.wallWidth || 3).some(c => c.x === x && c.y === y)) return { inZone: false, valid: false };
        return { inZone: true, valid: inRange && !isWall(tx, ty) };
      }
      case 'nova_r': {
        const lane = g._novaLaneAt({ x: tx, y: ty });
        if (!lane || g._novaLaneAt({ x, y }) !== lane) return { inZone: false, valid: false };
        return { inZone: true, valid: true };
      }
      case 'sylvia_q': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const sqDist = g._manhattan(hero.position, { x: tx, y: ty });
        const sqIsTree = (g.sylviaTrees || []).some(t => t.x === tx && t.y === ty);
        const sqFree = !g.getHeroAt(tx, ty);
        return { inZone: true, valid: sqIsTree && sqFree && sqDist <= sp.range };
      }
      case 'sylvia_w': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        if (!t || t.playerIdx === hero.playerIdx) return { inZone: true, valid: false };
        const swIsLine = tx === hero.position.x || ty === hero.position.y;
        const swDist = Math.abs(tx - hero.position.x) + Math.abs(ty - hero.position.y);
        return { inZone: true, valid: swIsLine && swDist > 0 && swDist <= sp.range };
      }
      case 'maahes_q': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const mqdx = tx - hero.position.x, mqdy = ty - hero.position.y;
        const mqCardinal = (mqdx === 0 || mqdy === 0) && (mqdx !== 0 || mqdy !== 0);
        const mqFree = !isWall(tx, ty) && !g.getHeroAt(tx, ty);
        return { inZone: true, valid: mqCardinal && Math.abs(mqdx) + Math.abs(mqdy) === 1 && mqFree };
      }
      case 'maahes_r': {
        if (x !== tx || y !== ty) return { inZone: false, valid: false };
        const t = g.getHeroAt(tx, ty);
        if (!t || t.playerIdx === hero.playerIdx) return { inZone: true, valid: false };
        const mrdx = tx - hero.position.x, mrdy = ty - hero.position.y;
        const mrInLine = mrdx === 0 || mrdy === 0;
        const mrDist = Math.abs(mrdx) + Math.abs(mrdy);
        const notHit = !hero.maahesRTargetsHit[t.instanceId];
        return { inZone: true, valid: mrInLine && mrDist > 0 && mrDist <= sp.range && notHit };
      }
      default:
        return { inZone: false, valid: false };
    }
  }

  _initSpellTooltip() {
    const tip = this._spellTooltip;
    const container = document.getElementById('spell-buttons');

    container.addEventListener('mouseover', e => {
      const btn = e.target.closest('.spell-btn');
      if (!btn) return;
      const hero = this.game.currentHero;
      if (!hero) return;
      const spell = hero.spells.find(s => s.id === btn.dataset.spellId);
      if (!spell) return;

      const cd     = hero.cooldowns[spell.id];
      const used   = !!this.game.spellsUsed[spell.id];
      const noMana = hero.currentMana < spell.manaCost;

      let statusHtml = '';
      if (used)        statusHtml = `<div class="st-status st-used">Déjà utilisé ce tour</div>`;
      else if (cd > 0) statusHtml = `<div class="st-status st-cd">En recharge : ${cd} tour${cd > 1 ? 's' : ''}</div>`;
      else if (noMana) statusHtml = `<div class="st-status st-nomana">Mana insuffisant</div>`;

      const dmgType = spell.damageType === 'magical' ? 'magiques' : spell.damageType === 'physical' ? 'physiques' : '';
      let dmgHtml = '';
      if (spell.baseDamage || spell.adRatio || spell.apRatio) {
        const parts = [];
        if (spell.baseDamage) parts.push(spell.baseDamage);
        if (spell.adRatio)    parts.push(`${spell.adRatio} AD${spell.bonusAdOnly ? ' bonus' : ''}`);
        if (spell.apRatio)    parts.push(`${spell.apRatio} AP`);
        const adForRatio = spell.bonusAdOnly ? Math.max(0, (hero.ad || 0) - (HERO_TYPES[hero.id]?.ad ?? hero.ad)) : (hero.ad || 0);
        const calculatedDmg = Math.floor((spell.baseDamage || 0) + adForRatio * (spell.adRatio || 0) + (hero.ap || 0) * (spell.apRatio || 0));
        dmgHtml = `<div class="st-dmg st-dmg--${spell.damageType || 'raw'}">${parts.join(' + ')} dégâts ${dmgType}<br><small>Avant résistance : ${calculatedDmg} dégâts</small></div>`;
      } else if (spell.healBase) {
        const calculatedHeal = Math.floor((spell.healBase || 0) + (hero.ap || 0) * (spell.healApRatio || 0));
        dmgHtml = `<div class="st-dmg st-dmg--raw">Soigne ${spell.healBase}${spell.healApRatio ? ` + ${spell.healApRatio} AP` : ''}<br><small>Total : ${calculatedHeal} PV</small></div>`;
      } else if (spell.shieldAmount) {
        const calculatedShield = Math.floor((spell.shieldAmount || 0) + (hero.ad || 0) * (spell.adShieldRatio || 0));
        dmgHtml = `<div class="st-dmg st-dmg--raw">Bouclier ${spell.shieldAmount}${spell.adShieldRatio ? ` + ${spell.adShieldRatio} AD` : ''}<br><small>Total : ${calculatedShield} bouclier</small></div>`;
      }

      tip.innerHTML = `
        <div class="st-name">${spell.name}</div>
        <div class="st-meta">${spell.manaCost} mana · Portée ${spell.range} · CD ${(() => { const eff = Math.max(spell.cdMin || 1, spell.cooldown - (hero.cdReduction || 0)); return eff === spell.cooldown ? spell.cooldown : `<span style="text-decoration:line-through;opacity:.5">${spell.cooldown}</span> ${eff}`; })()} tour${spell.cooldown > 1 ? 's' : ''}</div>
        ${dmgHtml}
        ${spell.description ? `<div class="st-desc">${spell.description}</div>` : ''}
        ${statusHtml}`;
      tip.style.display = 'block';
    });

    container.addEventListener('mousemove', e => {
      tip.style.left = (e.clientX + 12) + 'px';
      tip.style.top  = (e.clientY - tip.offsetHeight - 8) + 'px';
    });

    container.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  }
}
