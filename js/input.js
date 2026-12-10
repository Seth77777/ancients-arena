// ============================================================
// INPUT HANDLER
// ============================================================

class InputHandler {
  constructor(game, renderer) {
    this.game     = game;
    this.renderer = renderer;
    this._bind();
  }

  _bind() {
    // Canvas
    this.renderer.canvas.addEventListener('click',       e => this._onCanvasClick(e));
    this.renderer.canvas.addEventListener('mousemove',   e => this._onCanvasHover(e));
    this.renderer.canvas.addEventListener('mouseleave',  () => this.renderer.hideMapHeroTooltip());
    this.renderer.canvas.addEventListener('contextmenu', e => { e.preventDefault(); this._cancelMode(); });

    // Action buttons
    document.getElementById('btn-move').addEventListener('click',     () => this._toggleMove());
    document.getElementById('btn-attack').addEventListener('click',   () => this._toggleAttack());
    document.getElementById('btn-end-turn').addEventListener('click', () => this._endTurn());

    // Abandon
    const overlay = document.getElementById('forfeit-overlay');
    document.getElementById('btn-forfeit').addEventListener('click', () => {
      if (!this.game.currentHero) return;
      overlay.style.display = 'flex';
    });
    document.getElementById('forfeit-cancel').addEventListener('click', () => {
      overlay.style.display = 'none';
    });
    document.getElementById('forfeit-confirm').addEventListener('click', () => {
      overlay.style.display = 'none';
      const forfeitingPlayer = window.OnlineMode?.active
        ? window.OnlineMode.playerIdx
        : (this.game.currentHero?.playerIdx ?? 0);
      const winner = forfeitingPlayer === 0 ? 1 : 0;
      // Invité : c'est l'hôte qui termine la partie (lui seul a les dégâts / soins de chaque héros) ;
      // l'écran de fin arrive avec son état. (Avant : fin locale avec des compteurs à 0, en double.)
      if (window.OnlineMode?.active && !window.OnlineMode.isHost) {
        window.OnlineMode.sendGuestAction({ type: 'forfeit' });
        return;
      }
      this.game.endGame(winner);
      if (window.OnlineMode?.active) window.OnlineMode.sendState(this.game.serialize());
    });

    // Spell buttons (delegated)
    document.getElementById('spell-buttons').addEventListener('click', e => {
      const btn = e.target.closest('.spell-btn');
      if (btn) this._toggleSpell(btn.dataset.spellId);
    });

    // Draft — hero pool click (delegated)
    document.getElementById('hero-pool').addEventListener('click', e => {
      const card = e.target.closest('.pool-hero-card');
      if (card) this._draftClick(card.dataset.typeId);
    });

    // Boutique — open
    document.getElementById('btn-shop').addEventListener('click', () => this._openShop());

    // Annuler le dernier achat (1.6.3) : bouton ou Ctrl+Z, tant qu'aucune action n'a suivi l'achat
    document.getElementById('btn-undo-buy').addEventListener('click', () => this._undoBuy());
    document.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      if (/^(input|textarea|select)$/i.test(e.target?.tagName || '')) return;
      if (this.game.phase !== 'playing' || !this.game.canUndoBuy()) return;
      e.preventDefault();
      this._undoBuy();
    });

    // Boutique — close
    document.getElementById('shop-close-btn').addEventListener('click', () => this._closeShop());

    // Boutique — tabs
    document.getElementById('shop-tabs').addEventListener('click', e => {
      const tab = e.target.closest('.shop-tab');
      if (!tab) return;
      document.querySelectorAll('.shop-tab').forEach(t => t.classList.toggle('active', t === tab));
      this.renderer._refreshShopGrid(tab.dataset.cat);
      this.renderer._clearShopDetail();
    });

    // Boutique — hover item card → detail
    document.getElementById('shop-grid').addEventListener('mouseover', e => {
      const card = e.target.closest('.shop-item-card');
      if (card) this.renderer._showShopDetail(card.dataset.itemId);
    });

    // Boutique — click item card → buy
    document.getElementById('shop-grid').addEventListener('click', e => {
      const card = e.target.closest('.shop-item-card');
      if (card) this._shopBuy(card.dataset.itemId);
    });

    // Boutique — buy button in detail panel
    document.getElementById('shop-detail').addEventListener('click', e => {
      const btn  = e.target.closest('.sd-buy-btn');
      if (btn) { this._shopBuy(btn.dataset.itemId); return; }
      const comp = e.target.closest('.sd-comp[data-item-id]');
      if (comp) this._shopBuy(comp.dataset.itemId);
    });
  }

  // ============================================================
  // HELPERS ONLINE
  // ============================================================

  _isMyTurn() {
    if (!window.OnlineMode?.active) return true;
    const g = this.game, myIdx = window.OnlineMode.playerIdx;
    if (g.phase === 'draft')   return g.draftCurrentPlayer() === myIdx;
    if (g.phase === 'playing') return (g.currentHero?.playerIdx ?? -1) === myIdx;
    return false;
  }

  _onlineSync() {
    if (window.OnlineMode?.active && window.OnlineMode.isHost) {
      window.OnlineMode.sendState(this.game.serialize());
    }
  }

  // ============================================================
  // DRAFT
  // ============================================================

  _draftClick(typeId) {
    const g = this.game, d = g.draft;
    const online  = window.OnlineMode?.active;
    const isGuest = online && !window.OnlineMode.isHost;

    if (online && !this._isMyTurn()) return;
    if (g._isUnavailable(typeId)) return;

    if (d.phase === 'ban') {
      if (isGuest) { window.OnlineMode.sendGuestAction({ type: 'ban', heroId: typeId }); return; }
      if (g.banHero(typeId)) { this._onlineSync(); this.renderer.renderDraft(); }
      return;
    }

    if (d.phase === 'pick') {
      if (isGuest) {
        this._showRuneModal(typeId, runeId => {
          window.OnlineMode.sendGuestAction({ type: 'pick', heroId: typeId, runeId });
        });
        return;
      }
      this._showRuneModal(typeId, runeId => {
        if (g.pickHeroWithRune(typeId, runeId)) {
          this._onlineSync();
          if (g.phase === 'playing') {
            document.getElementById('draft-screen').classList.remove('active');
            document.getElementById('game-screen').classList.add('active');
            this.renderer.render();
            this.renderer.updateUI();
          } else {
            this.renderer.renderDraft();
          }
        }
      });
    }
  }

  _showRuneModal(typeId, onConfirm) {
    const heroType = HERO_TYPES[typeId];
    document.getElementById('rune-modal-hero-name').textContent = heroType?.name || typeId;

    // Colonne héros : portrait plein cadre, nom, rôle (couleur du rôle)
    const modal = document.getElementById('rune-modal');
    modal.style.setProperty('--rc', heroType?.colorStroke || '#f7c948');
    const pIdx = this.game.draftCurrentPlayer?.();
    modal.style.setProperty('--pc', pIdx === 1 ? '255,107,53' : '0,210,255');
    const art = document.getElementById('rune-modal-hero-art');
    art.style.backgroundImage = heroType?.portrait ? `url('${heroType.portrait}')` : '';
    art.classList.toggle('no-art', !heroType?.portrait);
    document.getElementById('rune-modal-hero-title').textContent = heroType?.name || typeId;
    document.getElementById('rune-modal-hero-role').textContent  = heroType?.role || '';

    const runeIcon = (rune, cls) => rune.img
      ? `<img src="${rune.img}" class="${cls}-img" alt="${rune.name}" onerror="this.style.display='none';this.nextElementSibling.style.display=''"><span class="${cls}-icon" style="display:none">${rune.icon}</span>`
      : `<div class="${cls}-icon">${rune.icon}</div>`;

    // Aperçu de la rune choisie sous le portrait
    const chosen = document.getElementById('rune-modal-chosen');
    const showChosen = rune => {
      chosen.classList.toggle('filled', !!rune);
      chosen.innerHTML = rune
        ? `<div class="rmc-icon">${runeIcon(rune, 'rmc')}</div><div class="rmc-text"><div class="rmc-name">${rune.name}</div><div class="rmc-desc">${rune.desc}</div></div>`
        : `<div class="rmc-icon rmc-empty" aria-hidden="true">?</div>`;
    };
    showChosen(null);

    const grid = document.getElementById('rune-modal-grid');
    grid.innerHTML = '';
    let selectedRuneId = null;
    const sfx = n => { try { window.SFX?.play(n); } catch (e) { /* ignoré */ } };

    RUNE_LIST.forEach((rune, i) => {
      const card = document.createElement('div');
      card.className = 'rune-card';
      card.style.setProperty('--i', i);
      card.innerHTML = `
        <div class="rune-card-orb">${runeIcon(rune, 'rune-card')}</div>
        <div class="rune-card-name">${rune.name}</div>
        <div class="rune-card-desc">${rune.desc}</div>`;
      card.addEventListener('mouseenter', () => { if (!card.classList.contains('selected')) sfx('tick'); });
      card.addEventListener('click', () => {
        grid.querySelectorAll('.rune-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        selectedRuneId = rune.id;
        showChosen(rune);
        sfx('pick');
        document.getElementById('rune-modal-confirm').disabled = false;
      });
      grid.appendChild(card);
    });
    grid.scrollTop = 0;

    const confirmBtn = document.getElementById('rune-modal-confirm');
    confirmBtn.disabled = true;

    const overlay = document.getElementById('rune-modal-overlay');
    overlay.classList.add('active');

    // Fermeture : Confirmer (pick), ou Annuler / × / Échap / clic hors de la fenêtre (aucun pick,
    // on revient au draft pour choisir un autre héros)
    const cancelBtn = document.getElementById('rune-modal-cancel');
    const closeBtn  = document.getElementById('rune-modal-close');
    const close = () => {
      overlay.classList.remove('active');
      confirmBtn.removeEventListener('click', _onConfirmClick);
      cancelBtn.removeEventListener('click', close);
      closeBtn.removeEventListener('click', close);
      overlay.removeEventListener('mousedown', _onBackdrop);
      document.removeEventListener('keydown', _onKey, true);
    };
    const _onConfirmClick = () => {
      if (!selectedRuneId) return;
      close();
      onConfirm(selectedRuneId);
    };
    const _onBackdrop = e => { if (e.target === overlay) close(); };
    const _onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'Enter' && selectedRuneId) { e.preventDefault(); _onConfirmClick(); }
    };
    confirmBtn.addEventListener('click', _onConfirmClick);
    cancelBtn.addEventListener('click', close);
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('mousedown', _onBackdrop);
    document.addEventListener('keydown', _onKey, true);
    this._closeRuneModal = close;   // (fin du draft au chrono, etc.)
  }

  // ============================================================
  // CANVAS
  // ============================================================

  _cellFromEvent(e) {
    const rect  = this.renderer.canvas.getBoundingClientRect();
    const scaleX = this.renderer.canvas.width  / rect.width;
    const scaleY = this.renderer.canvas.height / rect.height;
    const x = Math.floor((e.clientX - rect.left) * scaleX / CELL_SIZE);
    const y = Math.floor((e.clientY - rect.top)  * scaleY / CELL_SIZE);
    if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE) return null;
    return { x, y };
  }

  _onCanvasClick(e) {
    const g = this.game, r = this.renderer;
    if (g.phase !== 'playing' || !g.currentHero) return;

    const online  = window.OnlineMode?.active;
    if (online && !this._isMyTurn()) return;
    const isGuest = online && !window.OnlineMode.isHost;

    const cell = this._cellFromEvent(e);
    if (!cell) return;
    const mode = g.actionMode;

    // ── Sélection d'un loup (aucun mode actif → clic sur tuile loup)
    if (!mode) {
      const wolf = (g.noyalaWolves || []).find(
        w => w.x === cell.x && w.y === cell.y && w.ownerInstanceId === g.currentHero.instanceId
      );
      if (wolf) {
        if (wolf.pmLeft <= 0 || g.actionsUsed >= MAX_ACTIONS) return;
        g.actionMode = 'wolf_move'; g.selectedWolf = wolf;
        r.clearHighlights();
        r.highlightWolfMove = g.getWolfReachableCells(wolf);
        r.render(); r.updateUI();
        return;
      }
    }

    // ── Loup (Noyala) ────────────────────────────────────────
    if (mode === 'wolf_move') {
      const wolf = g.selectedWolf;
      if (!wolf) { this._cancelMode(); return; }
      if (isGuest) {
        window.OnlineMode.sendGuestAction({ type: 'wolf_move', wolfId: wolf.id, x: cell.x, y: cell.y });
        r.clearHighlights(); g.actionMode = null; g.selectedWolf = null;
        r.render(); r.updateUI();
        return;
      }
      const moved = g._wolfMove(wolf, cell.x, cell.y);
      this._onlineSync();
      if (!g.noyalaWolves.includes(wolf) || wolf.pmLeft <= 0) {
        g.actionMode = null; g.selectedWolf = null; r.clearHighlights();
      } else if (moved) {
        r.highlightWolfMove = g.getWolfReachableCells(wolf);
      }
      r.render(); r.updateUI();
      return;
    }

    // ── Déplacement ──────────────────────────────────────────
    if (mode === 'move') {
      if (isGuest) {
        window.OnlineMode.sendGuestAction({ type: 'move', x: cell.x, y: cell.y });
        r.clearHighlights(); g.actionMode = null;
        return;
      }
      const ok = g.moveHero(cell.x, cell.y);
      r.clearHighlights();
      g.actionMode = null;
      if (ok && g.movementLeft > 0) r.setMoveHighlight();
      this._onlineSync();
      r.render(); r.updateUI();
      return;
    }

    // ── Attaque ───────────────────────────────────────────────
    if (mode === 'attack') {
      const target = g.getHeroAt(cell.x, cell.y);
      if (target && target.playerIdx !== g.currentHero.playerIdx) {
        if (isGuest) {
          window.OnlineMode.sendGuestAction({ type: 'attack', heroId: target.instanceId });
          r.clearHighlights(); g.actionMode = null;
          return;
        }
        g.autoAttack(target);
        this._onlineSync();
      }
      if (g.autoAttacksUsed < g.autoAttacksAllowed) {
        r.clearHighlights(); r.setAttackHighlight();
      } else {
        r.clearHighlights(); g.actionMode = null;
      }
      r.render(); r.updateUI();
      return;
    }

    // ── Sort ──────────────────────────────────────────────────
    if (mode === 'spell') {
      const spell = g.selectedSpell;
      if (!spell) { this._cancelMode(); return; }

      const heroTargetTypes = ['enemy_hero','swap_enemy','ally_hero','swap_ally',
        'dash_to_enemy','dash_to_ally','dash_behind_enemy','abyss_r','solo_recall',
        'fenino_q','fenino_w','maahes_r','sylvia_w'];
      const cellTargetTypes = ['cell','zone','diamond_zone','stealth_dash','trap',
        'line_zone','place_glyph','cone_zone','bomb_zone',
        'hate_wall','lame_eau','abyss_w','faena_w','faena_r','pibot_r',
        'noyala_q','noyala_r','egnamita_w','velna_q','velna_w','velna_r','maahes_q','sylvia_q','zaler_r',
        'nova_q','nova_wall','nova_r','aegis_q','aegis_r'];

      let done = false;

      if (spell.targetType === 'wind_glyph') {
        if (!g.windGlyphTarget) {
          const hero = g.currentHero;
          const relX = cell.x - hero.position.x, relY = cell.y - hero.position.y;
          const isCardinal = (relX === 0) !== (relY === 0);
          const dist = Math.abs(relX) + Math.abs(relY);
          if (isCardinal && dist >= 1 && dist <= spell.range && !isWall(cell.x, cell.y)) {
            g.windGlyphTarget = { x: cell.x, y: cell.y };
            r.setWindGlyphDirectionHighlight(cell.x, cell.y);
            r.render(); r.updateUI();
          }
        } else {
          const zc = g.windGlyphTarget;
          const relX = cell.x - zc.x, relY = cell.y - zc.y;
          if ((relX !== 0) !== (relY !== 0)) {
            const dx = Math.sign(relX), dy = Math.sign(relY);
            const dist = Math.abs(relX) + Math.abs(relY);
            if (dist >= 1 && dist <= 3) {
              if (isGuest) {
                window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id,
                  target: { x: zc.x, y: zc.y, dx, dy } });
              } else {
                g.castSpell(spell, { x: zc.x, y: zc.y, dx, dy });
                this._onlineSync();
              }
              g.windGlyphTarget = null;
              done = true;
            }
          }
        }
        if (done) { r.clearHighlights(); g.actionMode = null; g.selectedSpell = null; }
        r.render(); r.updateUI();
        return;
      }

      if (spell.targetType === 'push_enemy') {
        if (!g.pushTarget) {
          const t = g.getHeroAt(cell.x, cell.y);
          if (t && t.playerIdx !== g.currentHero.playerIdx &&
              g._manhattan(g.currentHero.position, t.position) <= spell.range) {
            g.pushTarget = t;
            r.setPushDirectionHighlight(t);
            r.render(); r.updateUI();
          }
        } else {
          const enemy = g.pushTarget;
          const relX = cell.x - enemy.position.x;
          const relY = cell.y - enemy.position.y;
          if ((relX !== 0) !== (relY !== 0)) {
            const dx = Math.sign(relX), dy = Math.sign(relY);
            const dist = Math.abs(relX) + Math.abs(relY);
            if (dist >= 1 && dist <= 3) {
              if (isGuest) {
                window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id,
                  target: { heroId: enemy.instanceId, dx, dy } });
              } else {
                g.castSpell(spell, { hero: enemy, dx, dy });
                this._onlineSync();
              }
              g.pushTarget = null;
              done = true;
            }
          }
        }
        if (done) { r.clearHighlights(); g.actionMode = null; g.selectedSpell = null; }
        r.render(); r.updateUI();
        return;
      }

      if (heroTargetTypes.includes(spell.targetType)) {
        const target = g.getHeroAt(cell.x, cell.y);
        if (target) {
          if (isGuest && target.instanceId) {
            window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id,
              target: { heroId: target.instanceId } });
          } else if (!isGuest) {
            g.castSpell(spell, { hero: target });
            this._onlineSync();
          }
          done = !isGuest || !!target.instanceId;
        }
      } else if (cellTargetTypes.includes(spell.targetType)) {
        if (isGuest) {
          window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id,
            target: { x: cell.x, y: cell.y } });
        } else {
          g.castSpell(spell, { x: cell.x, y: cell.y });
          this._onlineSync();
        }
        done = true;
      } else if (spell.targetType === 'no_target') {
        if (isGuest) {
          window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id, target: null });
        } else {
          g.castSpell(spell, null);
          this._onlineSync();
        }
        done = true;
      }

      if (done) { r.clearHighlights(); g.actionMode = null; g.selectedSpell = null; }
      r.render(); r.updateUI();
      return;
    }
  }

  _onCanvasHover(e) {
    const g = this.game, r = this.renderer;
    if (g.phase !== 'playing') return;

    // Hero tooltip on the map
    const cell = this._cellFromEvent(e);
    const heroAtCell = cell
      ? g.players.flatMap(p => p.heroes).find(h => h.isAlive && h.position && h.position.x === cell.x && h.position.y === cell.y)
      : null;
    if (heroAtCell) {
      r.showMapHeroTooltip(heroAtCell, e.clientX, e.clientY);
    } else {
      r.hideMapHeroTooltip();
    }

    // Splash preview — Stank Gros Calibre en mode attaque
    if (g.actionMode === 'attack' && g.currentHero?.passive === 'gros_calibre') {
      const target = cell ? g.getHeroAt(cell.x, cell.y) : null;
      if (target && target.playerIdx !== g.currentHero.playerIdx && target.isAlive && target.position) {
        const splash = [];
        for (let dx = -4; dx <= 4; dx++) {
          for (let dy = -4; dy <= 4; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) <= 4) {
              const cx = target.position.x + dx, cy = target.position.y + dy;
              if (cx >= 0 && cx < MAP_SIZE && cy >= 0 && cy < MAP_SIZE) {
                splash.push({ x: cx, y: cy });
              }
            }
          }
        }
        r.highlightSplashCells = splash;
      } else {
        r.highlightSplashCells = [];
      }
      r.render();
      return;
    }
    r.highlightSplashCells = [];

    if (g.actionMode !== 'spell') return;
    const spell = g.selectedSpell;
    if (!spell || spell.targetType === 'self' || spell.targetType === 'no_target' || spell.targetType === 'pm_sacrifice') return;
    if (spell.targetType === 'push_enemy' && g.pushTarget) return;
    if (spell.targetType === 'wind_glyph' && g.windGlyphTarget) return;

    // Zone preview — Velna Saut lumineux : affiche la zone 1-3-5-3-1 (cases 4 à 8) dans la direction du dash
    if (spell.targetType === 'velna_q' && cell) {
      const hero = g.currentHero;
      const dx = cell.x - hero.position.x, dy = cell.y - hero.position.y;
      const isCardinal = (dx === 0) !== (dy === 0);
      const dist = Math.abs(dx) + Math.abs(dy);
      const free = !isWall(cell.x, cell.y) && !g.getHeroAt(cell.x, cell.y);
      if (isCardinal && dist >= 1 && dist <= 2 && free) {
        const zcx = cell.x + Math.sign(dx) * 6, zcy = cell.y + Math.sign(dy) * 6;
        r.highlightSplashCells = g._diamondCells(zcx, zcy, 2)
          .filter(c => c.x >= 0 && c.x < MAP_SIZE && c.y >= 0 && c.y < MAP_SIZE);
      } else {
        r.highlightSplashCells = [];
      }
    }

    if (!cell) { r.zoneSpellTarget = null; r.render(); return; }
    r.zoneSpellTarget = cell;
    r.render();
  }

  // ============================================================
  // ACTION BUTTONS
  // ============================================================

  _toggleMove() {
    const g = this.game, r = this.renderer;
    if (window.OnlineMode?.active && !this._isMyTurn()) return;
    if (g.actionMode === 'move') { this._cancelMode(); return; }
    r.closeShop();
    g.actionMode = 'move'; g.selectedSpell = null;
    r.clearHighlights(); r.setMoveHighlight();
    r.render(); r.updateUI();
  }

  _toggleAttack() {
    const g = this.game, r = this.renderer;
    if (window.OnlineMode?.active && !this._isMyTurn()) return;
    if (g.actionMode === 'attack') { this._cancelMode(); return; }
    r.closeShop();

    // Layia — attaque instantanée sur tous les ennemis à portée
    if (g.currentHero?.passive === 'layia_passive') {
      const isGuest = window.OnlineMode?.active && !window.OnlineMode.isHost;
      const effPO = g.currentHero.po + (g.currentHero.layiaBonusPOTurn || 0);
      const firstTarget = g._getEnemies(g.currentHero.playerIdx)
        .find(e => e.position && g._manhattan(g.currentHero.position, e.position) <= effPO);
      if (firstTarget) {
        if (isGuest) {
          window.OnlineMode.sendGuestAction({ type: 'attack', heroId: firstTarget.instanceId });
        } else {
          g.autoAttack(firstTarget);
          this._onlineSync();
        }
        r.clearHighlights();
        if (g.autoAttacksUsed < g.autoAttacksAllowed) r.setAttackHighlight();
        else g.actionMode = null;
        r.render(); r.updateUI();
        return;
      }
    }

    g.actionMode = 'attack'; g.selectedSpell = null;
    r.clearHighlights(); r.setAttackHighlight();
    r.render(); r.updateUI();
  }

  _toggleSpell(spellId) {
    const g   = this.game, r = this.renderer;
    const spell = g.currentHero?.spells.find(s => s.id === spellId);
    if (!spell) return;

    const online  = window.OnlineMode?.active;
    if (online && !this._isMyTurn()) return;
    const isGuest = online && !window.OnlineMode.isHost;

    r.closeShop();

    // Sorts instantanés (pas de clic sur la carte)
    if (spell.targetType === 'self' || spell.targetType === 'no_target' || spell.targetType === 'pm_sacrifice' || spell.targetType === 'pibot_w'
        || (spell.targetType === 'solo_recall' && g.currentHero?.soloRecallActive)) {
      if (isGuest) {
        window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id, target: null });
      } else {
        g.castSpell(spell, null);
        this._onlineSync();
      }
      r.clearHighlights(); g.actionMode = null;
      r.render(); r.updateUI();
      return;
    }

    if (g.actionMode === 'spell' && g.selectedSpell?.id === spellId) {
      this._cancelMode(); return;
    }

    // Hornet Q — Lance Soyeuse : si une marque est active, appliquer directement sur la cible marquée
    if (spell.id === 'hornet_q') {
      const caster = g.currentHero;
      const harpooned = caster.hornetHarpoonedTargets || {};
      const enemies = g._getEnemies(caster.playerIdx);
      const markedEnemy = enemies.find(h => (harpooned[h.instanceId] || 0) > g.globalTurn);
      if (markedEnemy) {
        if (window.OnlineMode?.active && !window.OnlineMode.isHost) {
          window.OnlineMode.sendGuestAction({ type: 'spell', spellId: spell.id, target: { heroId: markedEnemy.instanceId } });
        } else {
          g.castSpell(spell, { hero: markedEnemy });
          this._onlineSync();
        }
        r.clearHighlights(); g.actionMode = null;
        r.render(); r.updateUI();
        return;
      }
    }

    g.actionMode = 'spell'; g.selectedSpell = spell;
    r.clearHighlights(); r.setSpellHighlight(spell);
    r.render(); r.updateUI();
  }

  _cancelMode() {
    const g = this.game, r = this.renderer;
    g.actionMode = null; g.selectedSpell = null; g.pushTarget = null; g.windGlyphTarget = null; g.selectedWolf = null;
    r.clearHighlights(); r.render(); r.updateUI();
  }

  _endTurn() {
    const g = this.game, r = this.renderer;
    if (g.phase !== 'playing' || !g.currentHero) return;

    const online  = window.OnlineMode?.active;
    if (online && !this._isMyTurn()) return;
    const isGuest = online && !window.OnlineMode.isHost;

    r.clearHighlights();
    if (isGuest) {
      window.OnlineMode.sendGuestAction({ type: 'endTurn' });
      r.render(); r.updateUI();
      return;
    }
    g.endHeroTurn();
    this._onlineSync();
    r.render(); r.updateUI();
  }

  // ============================================================
  // SHOP
  // ============================================================

  _openShop() {
    if (!this.game.canBuy || this.game.actionsUsed >= MAX_ACTIONS) return;
    this.renderer.openShop();
  }

  _closeShop() {
    this.renderer.closeShop();
  }

  _shopBuy(itemId) {
    const online  = window.OnlineMode?.active;
    if (online && !this._isMyTurn()) return;
    const isGuest = online && !window.OnlineMode.isHost;

    if (isGuest) {
      window.OnlineMode.sendGuestAction({ type: 'buy', itemId });
      this.renderer.closeShop();
      return;
    }
    if (!this.game.buyItem(itemId)) return;
    this._onlineSync();
    this.renderer._refreshShopHero();
    this.renderer._refreshShopGrid(this.renderer._shopCurrentTier);
    this.renderer._clearShopDetail();
  }

  _undoBuy() {
    const online = window.OnlineMode?.active;
    if (online && !this._isMyTurn()) return;
    if (online && !window.OnlineMode.isHost) {
      window.OnlineMode.sendGuestAction({ type: 'undoBuy' });
      return;
    }
    if (!this.game.undoBuy()) return;
    this._onlineSync();
    this.renderer.render();
    this.renderer.updateUI();
    if (document.getElementById('shop-overlay')?.style.display === 'flex') {
      this.renderer._refreshShopHero();
      this.renderer._refreshShopGrid(this.renderer._shopCurrentCategory);
    }
  }

  _shopSell(itemId) {
    const online  = window.OnlineMode?.active;
    if (online && !this._isMyTurn()) return;
    const isGuest = online && !window.OnlineMode.isHost;

    if (isGuest) {
      window.OnlineMode.sendGuestAction({ type: 'sell', itemId });
      return;
    }
    if (!this.game.sellItem(itemId)) return;
    this._onlineSync();
    this.renderer._refreshShopHero();
    this.renderer._refreshShopGrid(this.renderer._shopCurrentCategory);
  }
}
