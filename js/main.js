// ============================================================
// ENTRY POINT
// ============================================================

const PASSIVE_LABELS = {
  rock_solid:    'Roche Solide — Les dégâts physiques subis sont réduits de 25%.',
  skjer_passive:   'Instinct de prédateur — En tuant un ennemi, Skjer récupère tout son mana et tous ses points de mouvement, et tous ses cooldowns sont remis à zéro.',
  electro_passive:  'Surcharge — Chaque ennemi touché par un sort d\'Electro lui confère +5 AP (permanent).',
  masello_passive:  'Cohésion — Au début de son tour, Masello gagne +1 PM par allié à moins de 7 cases (distance Manhattan).',
  decigeno_passive: 'Predator Mode — Lorsque Decigeno utilise une action (attaque ou sort), il consomme tous ses PM restants et gagne +15% dégâts par PM consommé jusqu\'à la fin du tour.',
  voodoo_passive:   'Hémorragie — Chaque sort de Voodoo qui touche un ennemi lui inflige Hémorragie : réduit les soins reçus de 50% (vol de vie inclus) pendant 1 tour.',
  vadro_passive:    'Soif de Sang — Vadro possède 50% de vol de vie (cumule avec les items).',
  shallah_passive:  'Architecte des Glyphes — Lorsque Shallah marche dans une glyphe qu\'il a posée, il gagne +1 PM pour ce tour (une fois par glyphe et par tour).',
  layia_passive:    'Chasseresse — Les attaques de base touchent tous les ennemis à portée (commence à 1 PO ; héros à distance dès 2 PO). Gagne +1 PO toutes les 2 zones marron collectées.',
  chronos_passive:  'Maître du Temps — Chaque sort lancé rapporte 120 PO à Chronos.',
  shana_passive:    'Félin pour l\'autre — Quand Shana soigne un allié, elle se soigne aussi du même montant.',
  anastasia_passive: 'Soins Intéressés — Chaque fois qu\'Anastasia soigne un héros (allié ou elle-même), elle gagne 50 PO. Elle peut soigner des cibles à pleine vie.',
  fenino_passive:    'Impulsion — Lorsque Fenino effectue un dash (Sort 1 ou Sort 2), il gagne +1 PM jusqu\'à la fin de son tour.',
  dans_la_chair:      'Dans la chair — Chaque sort de Frigiel inflige 7% des HP max de la cible en dégâts bruts supplémentaires.',
  gros_calibre:       'Gros Calibre — Les attaques de base de Stank infligent 50% des dégâts physiques de l\'attaque (critique compris, sans les effets à l\'impact) à tous les ennemis dans un rayon de 4 cases autour de la cible.',
  sharagoth_passive:  'Plus forts ensemble — Au début de son tour, Sharagoth gagne un bouclier de 7% de ses HP max par allié présent à moins de 10 cases (Manhattan), pendant 2 tours.',
  vaillance:          'Vaillance — Le premier débuff appliqué à Ondine chaque tour est automatiquement annulé.',
  abyss_passive:      'Abysses mixtes — Abyss ne peut effectuer qu\'une attaque de base par tour. Elle inflige 0,9×AD dégâts physiques + 0,9×AP dégâts magiques + 0,1×AD + 0,1×AP dégâts bruts.',
  faena_passive:      'Coups critiques mortels — Chaque tranche de 10 AD donne +10% de dégâts critiques (base 300%). S\'applique aux attaques de base et aux Flèches de douleur.',
  pibot_passive:      'Batterie — Au début de chaque tour de Pibot, une case ⚡ apparaît à 5 cases ou moins. Passer dessus récupère 50% de la mana manquante.',
  gabriel_passive:    'Pas Léger — Au début du tour de chaque allié à moins de 7 cases de Gabriel, cet allié gagne +1 PM.',
  grolith_passive:    'Pierre qui roule — Grolith gagne 70 points de bouclier au début de chaque tour. Ce bouclier n\'expire jamais.',
  noyala_passive:     'Chasse — Noyala gagne +1 PM au début de son tour si elle est adjacente à un mur. Ses loups récupèrent leurs PM à chaque début de son tour.',
  salena_passive:     'Lame Magique — Chaque attaque de base de Salena inflige 20 + 0,3×AP dégâts magiques supplémentaires à la cible.',
  cupidon_passive:    'Amour fou — Si un adversaire contre qui vous avez envoyé une attaque de base au dernier tour vous attaque (sorts + AA), vous bloquez 35% des dégâts : vous n\'en recevez que 65% (applique débuffs).',
  quackshot_passive:  'Marque du Chasseur — Chaque attaque de base ajoute une charge à l\'ennemi (cumulable). Changer de cible retire les charges de l\'ennemi précédent, et les charges disparaissent dès que l\'ennemi est à 12 cases ou plus de Quackshot.',
  hornet_passive:     'Suture — Si Hornet n\'utilise aucun PM pendant son tour, elle se soigne de 80 + 1×AD HP, retire son hémorragie et gagne +3 PM au prochain tour.',
  egnamita_passive:   'Antimagie — 35% des dégâts magiques qu\'Egnamita inflige sont convertis en bouclier antimagie permanent (absorbe uniquement les dégâts magiques).',
  velna_passive:      'Lumière filante — Lorsque Velna effectue un dash, son prochain sort inflige 10% de dégâts magiques supplémentaires.',
  sinys_passive:      'Points de rage — Les sorts de Sinys ne coûtent pas de mana. 55% des dégâts encaissés sont stockés comme Rage (barre de mana). La Rage est dépensée et utilisée comme bonus par ses sorts. Sinys perd 10% de sa rage actuelle à chaque début de tour.',
  maahes_passive:     'Lion divin — Si Maahes a un bouclier, ses sorts infligent 25% de dégâts supplémentaires.',
  sylvia_passive:     'Appel de la forêt — Au début de son tour, Sylvia plante 1 (ou plus) arbre(s) dans un rayon de 20 cases. Marcher sur un arbre le consomme : soigne 8% des HP max (50% si hémorragie) et confère un bonus de +0,4 AP dégâts magiques à sa prochaine attaque de base.',
  zaler_passive:      'Surcharge — Chaque fois que Laser Beam touche une cible, la recharge restante de Magnetic Zone baisse de 1 (une fois par lancer).',
  aegis_passive:      'Bouclier primordial — Aegis porte un bouclier tourné vers une direction : il est immunisé aux dégâts de tout ennemi placé dans le cône devant lui (1-3-5-7-9… cases de large, portée illimitée). C\'est la position de l\'ennemi qui compte, pas la case touchée par le sort. Pivot Fracassant change la direction.',
  nova_passive:       'Portails — Deux portails apparaissent au hasard à 10 cases ou moins de Nova en début de partie ; tous les 2 tours, ils échangent leurs couleurs. Au début du tour de chaque héros : portail rouge (losange de 3 cases) → 80 + 0,6×AP dégâts magiques aux ennemis, soin du même montant aux alliés ; portail bleu → −2 PM aux ennemis à 3 cases ou moins, +2 PM aux alliés à 5 cases ou moins. Un héros (allié ou ennemi) qui arrive sur le portail bleu est transporté sur le rouge (pas dans l\'autre sens).',
  taarav_passive:     'Maître du vent — L\'AD des objets de Taarav s\'ajoute aussi à 100% à son AP. Sa boule de vent (sur lui jusqu\'au premier Q, puis là où le Q l\'envoie) inflige 0,2×AD + 0,4×AP dégâts magiques aux ennemis à 3 cases ou moins au début de leur tour.',
  nejir_passive:      'Commandant — Chaque zone de butin prise donne +1% d\'Armure et +1% de RM (maximum 20%).',
  penelope_passive:   'Jardin — À la fin de chacun de ses tours, une plante pousse sur la case de Penelope. Un allié blessé qui passe dessus récupère 130 + 0,3×AD + 0,3×AP HP (la plante disparaît). Un ennemi qui passe dessus la détruit mais perd 2 PM.',
  onys_passive:       'Rage — Onys n\'a pas de mana : sa barre de Rage (0 à 100) gagne 10 points par attaque de base et par sort. Il perd 10 de Rage au début de son tour s\'il n\'a ni attaqué ni été attaqué depuis son tour précédent.',
  atrenus_passive:    'Pas énergique — Chaque PM dépensé en se déplaçant rend 10 points de mana à Atrenus.'
};

const TARGET_LABELS = {
  enemy_hero:   'Héros ennemi',
  ally_hero:    'Héros allié',
  self:         'Soi-même',
  solo_recall:  'Case à côté d\'un allié (portée illimitée)',
  maahes_q:     'Dash d\'1 case en avant',
  maahes_r:     'Dash en ligne droite (jusqu\'à 4 fois, 3 cases)',
  sylvia_q:     'Dash sur un arbre (portée 5, sans ligne de vue)',
  zaler_r:      'Zone 6×6 (portée 6, sans ligne de vue)',
  aegis_q:      'Case adjacente (direction du bouclier)',
  aegis_r:      'Case à 1 ou 2 cases en ligne droite',
  nova_q:       'Case libre (portée 8, sans ligne de vue)',
  nova_wall:    'Mur de 3 cases perpendiculaire (ligne droite, portée 3)',
  nova_r:       'Zone à gold ou zone de soin (portée infinie)',
  sylvia_w:     'Héros ennemi en ligne droite (poussée de 4 cases)',
  fenino_q:     'Dash à côté d\'un allié (portée 4)',
  fenino_w:     'Dash à côté d\'un ennemi (portée 4)',
  cell:         'Case libre',
  zone:         'Zone',
  diamond_zone: 'Zone en losange',
  no_target:    'Sans cible (portée automatique)',
  dash_to_enemy:  'Dash vers un héros ennemi',
  stealth_dash:   'Dash en ligne droite (traverse les murs)',
  pm_sacrifice:   'Instantané (sacrifice de PM)',
  dash_to_ally:   'Dash vers un héros allié',
  trap:           'Pose un piège sur une case',
  line_zone:      'Zone en ligne droite',
  place_glyph:    'Pose une glyphe (en ligne droite)',
  wind_glyph:     'Zone de poussée (en ligne droite)',
  swap_enemy:     'Échange de position avec un héros ennemi',
  push_enemy:     'Choisir une destination : pousse un ennemi vers cette case',
  hate_wall:      'Pose un mur de 5 cases bloquant la ligne de vue (direction orthogonale)',
  swap_ally:          'Échange de position avec un héros allié',
  dash_behind_enemy:  'Dash derrière un héros ennemi (ligne droite, portée 3)',
  lame_eau:           'Zone 3×3 lancée à 2 cases en ligne droite (se déplace chaque tour)',
  abyss_w:            'Dash en ligne droite (max 3 cases)',
  abyss_r:            'Dash sur un ennemi lointain (8–10 cases, sans ligne de vue)',
  cone_zone:          'Zone en cône devant le héros',
  bomb_zone:          'Zone en losange (bombardement sur 3 tours)',
  faena_w:            'Case adjacente (déplacement sans PM)',
  faena_r:            'Zone 1-3-1 — tir critique garanti (portée 5)',
  pibot_w:            'Téléportation sur la batterie active (portée 5, sans ligne de vue)',
  pibot_r:            'Zone 1-3-1 en ligne droite orthogonale (portée 5)',
  noyala_q:           'Invoque un loup sur une case adjacente libre',
  noyala_r:           'Échange de position avec un loup',
  egnamita_w:         'Zone en losange (1-3-5-3-1, portée 5)',
  velna_q:            'Dash 1–2 cases en ligne droite + ligne 1–3 cases + zone 1-3-5-3-1 sur les cases 4 à 8',
  velna_w:            'Zone perpendiculaire au lancer (3 cases, portée 6 en ligne droite)',
  velna_r:            'Rayon en ligne droite sur toute la carte (ignore les obstacles)'
};

const DMG_LABELS = {
  physical: 'Physique',
  magical:  'Magique'
};

function _spellEffectsText(effects) {
  if (!effects || !effects.length) return '';
  return effects.map(e => {
    if (e.type === 'slow')       return `Ralentit la cible (−${e.pmReduction} PM pendant ${e.turns} tour${e.turns > 1 ? 's' : ''})`;
    if (e.type === 'stun')       return `Étourdit les cibles (${e.turns} tour${e.turns > 1 ? 's' : ''})`;
    if (e.type === 'shield')     return `Bouclier de ${e.amount}`;
    if (e.type === 'hemorrhage') return `Hémorragie (soins −50% pendant ${e.turns} tour${e.turns > 1 ? 's' : ''})`;
    if (e.type === 'malediction')return `Malédiction (portée sorts −3 pendant ${e.turns} tour${e.turns > 1 ? 's' : ''})`;
    return null;                 // effet interne (ex. mr_shred) : déjà expliqué par la description du sort
  }).filter(Boolean).join(' · ');
}

function _spellDmgText(spell) {
  if (!spell.damageType) {
    if (spell.healBase) return `Soigne ${spell.healBase}${spell.healApRatio ? ` + ${spell.healApRatio} AP` : ''}`;
    if (spell.shieldAmount) return `Bouclier ${spell.shieldAmount}${spell.adShieldRatio ? ` + ${spell.adShieldRatio} AD` : ''}`;
    return '';
  }
  const parts = [];
  if (spell.baseDamage) parts.push(spell.baseDamage);
  if (spell.adRatio)    parts.push(`${spell.adRatio} AD${spell.bonusAdOnly ? ' bonus' : ''}`);
  if (spell.apRatio)    parts.push(`${spell.apRatio} AP`);
  return `${parts.join(' + ')} dégâts ${DMG_LABELS[spell.damageType] || spell.damageType}`;
}

// ============================================================
// SCOREBOARD  (fin de partie + historique)
// ============================================================

function renderScoreboard(matchResult) {
  const teams = matchResult.players.map((player, pi) => {
    const rows = player.heroes.map(h => {
      const portrait = h.portrait
        ? `<img src="${h.portrait}" class="sb-portrait" alt="${h.name}">`
        : `<div class="sb-portrait-fallback" style="background:${h.colorFill}">${h.name[0]}</div>`;
      const items = h.items.map(id => {
        const it = EQUIPMENT[id];
        return it ? `<img src="${it.icon}" class="sb-item-icon" title="${it.name}" onerror="this.style.display='none'">` : '';
      }).join('');
      const dmgStr  = h.damageDealt ? `⚔ ${h.damageDealt.toLocaleString('fr-FR')}` : '';
      const healStr = h.healingDone ? `💚 ${h.healingDone.toLocaleString('fr-FR')}` : '';
      const rune      = h.runeId && typeof RUNES !== 'undefined' ? RUNES[h.runeId] : null;
      const runeStats = h.runeId && typeof Stats !== 'undefined' ? Stats.getRuneStats(h.runeId) : null;
      const runeStr = rune
        ? `<span class="sb-rune" title="${rune.desc}">${rune.img ? `<img src="${rune.img}" class="sb-rune-icon" onerror="this.outerHTML='${rune.icon}'">` : rune.icon} ${rune.name}${runeStats ? ` <span class="sb-rune-wr">${runeStats.pct}% WR (${runeStats.picks})</span>` : ''}</span>`
        : '';
      return `
        <div class="scoreboard-hero-row">
          ${portrait}
          <div class="sb-hero-info">
            <div style="display:flex;align-items:center;gap:8px">
              <span class="sb-name">${h.name}</span>
              <span class="sb-kda"><span>${h.kills}</span> / <span style="color:#e74c3c">${h.deaths}</span> / <span>${h.assists}</span></span>
              <span class="sb-gold">💰 ${h.totalGold}g</span>
              ${dmgStr  ? `<span class="sb-dmg">${dmgStr}</span>`   : ''}
              ${healStr ? `<span class="sb-heal">${healStr}</span>` : ''}
            </div>
            ${runeStr ? `<div class="sb-rune-row">${runeStr}</div>` : ''}
            <div class="sb-items">${items}</div>
          </div>
        </div>`;
    }).join('');
    const teamGold = player.heroes.reduce((sum, h) => sum + (h.totalGold || 0), 0);
    const winnerBadge = player.won ? ' 🏆' : '';
    return `
      <div class="scoreboard-team${player.won ? ' winner' : ''}">
        <div class="scoreboard-team-header">${player.label}${winnerBadge}<span class="sb-team-gold">💰 ${teamGold}g</span></div>
        ${rows}
      </div>`;
  }).join('');
  const turnsLine = matchResult.turns != null
    ? `<div class="scoreboard-turns">Durée : ${matchResult.turns} tour${matchResult.turns > 1 ? 's' : ''}</div>`
    : '';
  return `<div class="scoreboard">${turnsLine}${teams}</div>`;
}

// ============================================================
// ÉCRAN DE FIN DE PARTIE  (bannière + 2 équipes en cartes)
// ============================================================

function renderGameOver(matchResult) {
  const fmt = n => (n || 0).toLocaleString('fr-FR');
  const all = matchResult.players.flatMap(p => p.heroes);
  const maxDmg  = Math.max(1, ...all.map(h => h.damageDealt || 0));
  const maxHeal = Math.max(1, ...all.map(h => h.healingDone || 0));
  const maxGold = Math.max(1, ...all.map(h => h.totalGold || 0));

  // MVP : meilleur score de l'équipe gagnante (des deux équipes en cas de nul)
  const score = h => (h.kills || 0) * 3 + (h.assists || 0) * 1.5 - (h.deaths || 0) * 1.5
    + (h.damageDealt || 0) / 400 + (h.healingDone || 0) / 400 + (h.totalGold || 0) / 1000;
  const pool = matchResult.players.some(p => p.won)
    ? matchResult.players.filter(p => p.won).flatMap(p => p.heroes) : all;
  const mvp = pool.reduce((b, h) => (!b || score(h) > score(b) ? h : b), null);

  const kills = matchResult.players.map(p => p.heroes.reduce((s, h) => s + (h.kills || 0), 0));

  const bar = (cls, icon, val, max, label) => `
    <div class="go-stat ${cls}" title="${label}">
      <span class="go-stat-ico">${icon}</span>
      <span class="go-bar"><i style="width:${Math.round((val || 0) / max * 100)}%"></i></span>
      <span class="go-stat-val">${fmt(val)}</span>
    </div>`;

  const teams = matchResult.players.map((player, pi) => {
    const rgb = pi === 0 ? '0,210,255' : '255,107,53';
    const heroes = player.heroes.map((h, hi) => {
      const art = h.portrait
        ? `<div class="go-art" style="background-image:url('${h.portrait}')"></div>`
        : `<div class="go-art go-art--fallback" style="background:${h.colorFill}">${h.name[0]}</div>`;
      const slots = Math.max(6, h.items.length);
      const items = Array.from({ length: slots }, (_, i) => {
        const it = EQUIPMENT[h.items[i]];
        return it
          ? `<span class="go-item" data-tier="${it.tier || 1}" title="${it.name}"><img src="${it.icon}" alt="" onerror="this.style.display='none'"></span>`
          : '<span class="go-item go-item--empty"></span>';
      }).join('');
      const rune = h.runeId && typeof RUNES !== 'undefined' ? RUNES[h.runeId] : null;
      const runeHtml = rune
        ? `<div class="go-rune" title="${rune.desc}">${rune.img ? `<img src="${rune.img}" alt="" onerror="this.outerHTML='${rune.icon}'">` : rune.icon}<span>${rune.name}</span></div>`
        : '';
      const isMvp = h === mvp;
      return `
        <div class="go-hero${isMvp ? ' is-mvp' : ''}" style="--d:${0.35 + pi * 0.08 + hi * 0.07}s">
          ${art}
          <div class="go-main">
            <div class="go-name-row"><span class="go-name">${h.name}</span>${isMvp ? '<span class="go-mvp">MVP</span>' : ''}</div>
            <div class="go-kda" title="K / D / A"><b>${h.kills}</b><i>/</i><b class="go-deaths">${h.deaths}</b><i>/</i><b>${h.assists}</b></div>
            ${runeHtml}
          </div>
          <div class="go-stats">
            ${bar('go-dmg', '⚔', h.damageDealt, maxDmg, 'Dégâts infligés')}
            ${bar('go-heal', '✚', h.healingDone, maxHeal, 'Soins prodigués')}
            ${bar('go-gold', '💰', h.totalGold, maxGold, 'Or gagné')}
          </div>
          <div class="go-items">${items}</div>
        </div>`;
    }).join('');
    const gold = player.heroes.reduce((s, h) => s + (h.totalGold || 0), 0);
    const tag = matchResult.winner === null ? 'Match nul' : (player.won ? 'Victoire' : 'Défaite');
    return `
      <div class="go-team${player.won ? ' is-winner' : ''}${matchResult.winner !== null && !player.won ? ' is-loser' : ''}" style="--pc:${rgb}">
        <div class="go-team-head">
          <span class="go-team-name">${player.label}</span>
          <span class="go-team-tag">${tag}</span>
          <span class="go-team-gold">💰 ${fmt(gold)}</span>
        </div>
        ${heroes}
      </div>`;
  }).join('');

  const turns = matchResult.turns != null
    ? `<span class="go-turns">Durée : ${matchResult.turns} tour${matchResult.turns > 1 ? 's' : ''}</span>` : '';
  return `
    <div class="go-score">
      <span class="go-score-n p1">${kills[0]}</span>
      <span class="go-score-sep">⚔</span>
      <span class="go-score-n p2">${kills[1]}</span>
    </div>
    ${turns}
    <div class="go-teams">${teams}</div>`;
}

// ============================================================
// HISTORY SCREEN
// ============================================================

// Onglets : « Tout le monde » / « Mes parties » (serveur) ou « Ce PC » (historique local)
let _historyTab = 'all';
function renderHistoryScreen(tab = _historyTab) {
  _historyTab = tab;
  document.querySelectorAll('.history-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const meBtn = document.querySelector('.history-tab[data-tab="me"]');
  if (meBtn) meBtn.disabled = !League.profile;
  document.getElementById('history-clear-btn').style.display = tab === 'local' ? '' : 'none';
  const body = document.getElementById('history-body');
  if (tab !== 'local') {
    body.innerHTML = '<div class="lg-loading">Chargement…</div>';
    const q = tab === 'me' && League.profile ? '?limit=40&player=' + encodeURIComponent(League.profile.player.pseudo) : '?limit=40';
    League.api('/matches' + q)
      .then(d => { if (_historyTab === tab) League.renderMatchList(body, d.matches, d.players); })
      .catch(() => { if (_historyTab === tab) body.innerHTML = '<div class="lg-empty">Serveur injoignable. L\'onglet « Ce PC » reste disponible.</div>'; });
    return;
  }
  const matches = MatchHistory.getAll();
  if (!matches.length) {
    body.innerHTML = '<div style="color:var(--muted);padding:20px">Aucune partie enregistrée.</div>';
    return;
  }
  body.innerHTML = matches.map((m, i) => {
    const winnerLabel = m.winner === null ? 'Match nul' : `${m.players[m.winner]?.label || `Joueur ${m.winner + 1}`} gagne`;
    return `
      <div class="history-entry">
        <div class="history-entry-header">
          <span>${m.date}</span>
          <span class="history-entry-winner">${winnerLabel}</span>
        </div>
        ${renderScoreboard(m)}
      </div>`;
  }).join('');
}

// ── Infos générales : grilles d'images + filtres ; un clic déroule la fiche sous la ligne ──

const INFO_ROLE_COLORS = { solo: '#e74c3c', roam: '#9b59b6', mage: '#2980b9', dpt: '#27ae60', support: '#f39c12' };
const INFO_ROLE_NAMES  = { solo: 'Solo', roam: 'Roam', mage: 'Mage', dpt: 'DPT', support: 'Support' };

// Profils de héros déduits de leurs sorts (filtres cumulables)
const _hasFx = (s, types) => (s.effects || []).some(e => types.includes(e.type));
const HERO_TAGS = [
  { id: 'phys',    label: 'Dégâts physiques', test: h => h.spells.some(s => s.damageType === 'physical') },
  { id: 'mag',     label: 'Dégâts magiques',  test: h => h.spells.some(s => s.damageType === 'magical') },
  { id: 'sustain', label: 'Soins / boucliers', test: h => h.spells.some(s => s.healBase || s.shieldAmount || _hasFx(s, ['shield'])) },
  { id: 'cc',      label: 'Contrôles',        test: h => h.spells.some(s => _hasFx(s, ['stun', 'slow', 'root', 'mute'])) },
  { id: 'move',    label: 'Mobilité',         test: h => h.spells.some(s => s.targetType !== 'solo_recall'
      && /^(Dash|Téléportation|Échange de position)/.test(TARGET_LABELS[s.targetType] || '')) },
  // (d'après TARGET_LABELS, constantes en français : les descriptions, elles, sont traduites en place)
];

const _infoState = { role: 'all', tags: new Set(), q: '', itemQ: '', openHero: null, openItem: null };
let _infoItemsCat = 'all';

const _norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function _heroPortrait(h, cls) {
  return h.portrait
    ? `<img src="${h.portrait}" class="${cls}" alt="" loading="lazy">`
    : `<div class="${cls} ${cls}--fallback" style="background:${h.colorFill}">${h.name[0]}</div>`;
}

function _heroesToolbar() {
  const roles = [{ id: 'all', label: 'Tous' }, ...ROLE_ORDER.map(id => ({ id, label: INFO_ROLE_NAMES[id] || id }))];
  return `
    <div class="ix-toolbar">
      <div class="ix-search"><span aria-hidden="true">🔍</span><input id="hx-search" type="search" placeholder="Rechercher un héros…" value="${_infoState.q}" autocomplete="off"></div>
      <div class="ix-chips">${roles.map(r => `<button class="ix-chip hx-chip${_infoState.role === r.id ? ' active' : ''}" data-role="${r.id}" style="--cc:${INFO_ROLE_COLORS[r.id] || '#58a6ff'}">${r.label}</button>`).join('')}</div>
      <div class="ix-chips ix-chips--tags">${HERO_TAGS.map(t => `<button class="ix-chip ix-tag${_infoState.tags.has(t.id) ? ' active' : ''}" data-tag="${t.id}">${t.label}</button>`).join('')}</div>
    </div>
    <div id="hx-results"></div>`;
}

function _filteredHeroes() {
  const q = _norm(_infoState.q.trim());
  const tags = HERO_TAGS.filter(t => _infoState.tags.has(t.id));
  return Object.values(HERO_TYPES)
    .filter(h => h.portrait)
    .filter(h => _infoState.role === 'all' || h.roleId === _infoState.role)
    .filter(h => !q || _norm(h.name).includes(q))
    .filter(h => tags.every(t => t.test(h)));
}

function _renderHeroResults() {
  const heroes = _filteredHeroes();
  const groups = ROLE_ORDER.map(roleId => {
    const list = heroes.filter(h => h.roleId === roleId).sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) return '';
    const color = INFO_ROLE_COLORS[roleId] || '#58a6ff';
    const tiles = list.map(h => `
      <button class="hx-tile" data-id="${h.id}" style="--rc:${color}" aria-expanded="false">
        ${_heroPortrait(h, 'hx-tile-img')}
        <span class="hx-tile-name">${h.name}</span>
      </button>`).join('');
    return `
      <section class="ix-group">
        <h3 class="ix-group-title" style="--rc:${color}"><span>${INFO_ROLE_NAMES[roleId] || roleId}</span><span class="ix-count">${list.length}</span></h3>
        <div class="ix-grid hx-grid">${tiles}</div>
      </section>`;
  }).join('');
  return `<div class="ix-total">${heroes.length} héros</div>` +
    (groups || '<p class="heroes-empty">Aucun héros ne correspond aux filtres.</p>');
}

function _heroDetail(h) {
  const color = INFO_ROLE_COLORS[h.roleId] || '#58a6ff';
  const stats = [
    ['❤ HP', h.maxHP], ['🔵 Mana', h.maxMana], ['⚔ AD', h.ad], ['✨ AP', h.ap],
    ['🛡 Armure', h.armor + '%'], ['🔮 RM', h.mr + '%'], ['👟 PM', h.pm], ['🎯 PO', h.po],
    ['♻ Rég. HP', `${h.hpRegen}/tour`], ['💧 Rég. Mana', `${h.manaRegen}/tour`], ['🩸 Vol de vie', h.lifeSteal + '%'],
  ].map(([l, v]) => `<div class="ix-stat"><span class="ix-stat-lbl">${l}</span><span class="ix-stat-val">${v}</span></div>`).join('');

  const spells = h.spells.map(s => {
    const dmg = _spellDmgText(s), fx = _spellEffectsText(s.effects);
    const cd = s.cooldown === 0 ? 'CD 0 (utilisable plusieurs fois)' : `CD ${s.cooldown} tour${s.cooldown > 1 ? 's' : ''}`;
    return `
      <div class="hx-spell">
        <div class="hx-spell-name">${s.name}</div>
        <div class="hx-spell-meta">
          <span>Portée ${s.range}</span><span>Coût ${s.manaCost} mana</span><span>${cd}</span>
        </div>
        ${TARGET_LABELS[s.targetType] ? `<div class="hx-spell-target">${TARGET_LABELS[s.targetType]}</div>` : ''}
        ${dmg ? `<div class="hx-spell-dmg hc-spell-dmg--${s.damageType || 'raw'}">${dmg}</div>` : ''}
        ${fx  ? `<div class="hx-spell-fx">${fx}</div>` : ''}
        ${s.description ? `<div class="hx-spell-desc">${s.description}</div>` : ''}
      </div>`;
  }).join('');

  return `
    <div class="ix-detail hx-detail" style="--rc:${color}">
      <button class="ix-close" title="Fermer" aria-label="Fermer">✕</button>
      <div class="hx-d-top">
        ${_heroPortrait(h, 'hx-d-portrait')}
        <div class="hx-d-id">
          <div class="hx-d-name">${h.name}</div>
          <div class="hx-d-role">${h.role}</div>
          ${h.passive ? `<div class="hx-d-passive"><span class="ix-label">Passif</span><span>${PASSIVE_LABELS[h.passive] || h.passive}</span></div>` : ''}
        </div>
        <div class="ix-stats">${stats}</div>
      </div>
      <div class="ix-subtitle">Sorts</div>
      <div class="hx-spells">${spells}</div>
    </div>`;
}

// ── Items ──
const ITEM_STAT_LABELS = {
  ad: '⚔ AD', ap: '✨ AP', maxHP: '❤ HP max', maxMana: '🔵 Mana max',
  armor: '🛡 Armure', mr: '🔮 RM', lifeSteal: '🩸 Vol de vie',
  hpRegen: '♻ Rég. HP', hpRegenPct: '♻ Rég. HP %', manaRegen: '💧 Rég. Mana', manaRegenPct: '💧 Rég. Mana %', pm: '👟 PM',
  cdReduction: '⏬ Réd. CD', bonusSpellRange: '🎯 Portée sorts',
  goldPerTurn: '💰 Or/tour', healEfficiency: '💚 Efficacité soins',
  goldSharePct: '🤝 Partage or', manaOnSpell: '💧 Mana/sort',
  critChance: '🎯 Crit %', extraAutoAttacks: '⚡ +1 Att./tour'
};
const ITEM_PCT_STATS = ['armor', 'mr', 'lifeSteal', 'healEfficiency', 'goldSharePct', 'manaRegenPct', 'hpRegenPct', 'critChance'];

const ITEM_CATS = [
  { cat: 'all',          label: 'Tout',         test: () => true },
  { cat: 'starter',      label: 'Starter',      test: it => !!it.isStarter },
  { cat: 'boots',        label: 'Bottes',       test: it => !!it.isBoots },
  { cat: 'ad',           label: 'AD',           test: it => (it.stats.ad || 0) > 0 },
  { cat: 'ap',           label: 'AP',           test: it => (it.stats.ap || 0) > 0 },
  { cat: 'hp',           label: 'HP',           test: it => (it.stats.maxHP || 0) > 0 },
  { cat: 'res',          label: 'Armure / RM',  test: it => (it.stats.armor || 0) > 0 || (it.stats.mr || 0) > 0 },
  { cat: 'mana',         label: 'Mana',         test: it => (it.stats.maxMana || 0) > 0 || (it.stats.manaRegen || 0) > 0 || (it.stats.manaRegenPct || 0) > 0 },
  { cat: 'util',         label: 'Utilitaire',   test: it => ['lifeSteal', 'cdReduction', 'hpRegen', 'goldPerTurn', 'healEfficiency', 'manaOnSpell',
                                                              'goldSharePct', 'bonusSpellRange', 'pm'].some(k => (it.stats[k] || 0) > 0) },
  { cat: 'crit',         label: 'Crit %',       test: it => (it.stats.critChance || 0) > 0 },
  { cat: 'extra_attack', label: '+1 Att./tour', test: it => (it.stats.extraAutoAttacks || 0) > 0 },
];

function _itemsToolbar() {
  return `
    <div class="ix-toolbar">
      <div class="ix-search"><span aria-hidden="true">🔍</span><input id="ix-search" type="search" placeholder="Rechercher un objet…" value="${_infoState.itemQ}" autocomplete="off"></div>
      <div class="ix-chips">${ITEM_CATS.map(c => `<button class="ix-chip ix-cat${c.cat === _infoItemsCat ? ' active' : ''}" data-cat="${c.cat}">${c.label}</button>`).join('')}</div>
    </div>
    <div id="ix-results"></div>`;
}

function _renderItemResults() {
  const test = (ITEM_CATS.find(c => c.cat === _infoItemsCat) || ITEM_CATS[0]).test;
  const q = _norm(_infoState.itemQ.trim());
  const items = Object.values(EQUIPMENT).filter(test).filter(it => !q || _norm(it.name).includes(q));
  const tierLabels = { 1: 'Tier 1 — Starters', 2: 'Tier 2', 3: 'Tier 3' };
  const tiers = [...new Set(items.map(it => it.tier))].sort();
  const groups = tiers.map(tier => {
    const list = items.filter(it => it.tier === tier).sort((a, b) => a.totalCost - b.totalCost || a.name.localeCompare(b.name));
    const tiles = list.map(it => `
      <button class="ix-tile" data-id="${it.id}" data-tier="${it.tier}" aria-expanded="false">
        <img src="${it.icon}" class="ix-tile-icon" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <span class="ix-tile-name">${it.name}</span>
        <span class="ix-tile-cost">${it.totalCost}g</span>
      </button>`).join('');
    return `
      <section class="ix-group">
        <h3 class="ix-group-title" data-tier="${tier}"><span>${tierLabels[tier] || 'Tier ' + tier}</span><span class="ix-count">${list.length}</span></h3>
        <div class="ix-grid ix-items-grid">${tiles}</div>
      </section>`;
  }).join('');
  return `<div class="ix-total">${items.length} objets</div>` +
    (groups || '<p class="heroes-empty">Aucun item dans cette catégorie.</p>');
}

function _itemMini(id) {
  const it = EQUIPMENT[id];
  if (!it) return '';
  return `<button class="ix-mini" data-goto="${it.id}" data-tier="${it.tier}" title="${it.name}"><img src="${it.icon}" alt="" onerror="this.style.visibility='hidden'"><span>${it.name}</span></button>`;
}

function _itemDetail(it) {
  const stats = Object.entries(it.stats || {}).filter(([k]) => k !== 'manaOnSpellMax').map(([k, v]) =>
    `<div class="ix-stat"><span class="ix-stat-lbl">${ITEM_STAT_LABELS[k] || k}</span><span class="ix-stat-val ix-stat-val--plus">+${v}${ITEM_PCT_STATS.includes(k) ? '%' : ''}</span></div>`).join('');
  const recipe = it.recipe && it.recipe.length ? it.recipe : [];
  const buildsInto = Object.values(EQUIPMENT).filter(o => (o.recipe || []).includes(it.id));
  return `
    <div class="ix-detail ix-item-detail" data-tier="${it.tier}">
      <button class="ix-close" title="Fermer" aria-label="Fermer">✕</button>
      <div class="ixd-top">
        <img src="${it.icon}" class="ixd-icon" alt="" onerror="this.style.visibility='hidden'">
        <div class="ixd-id">
          <div class="ixd-name">${it.name}</div>
          <div class="ixd-cost">${it.totalCost}g${recipe.length ? ` (forge : +${it.combineCost}g)` : ''}</div>
          ${it.roleRestrictionNote ? `<div class="ic-restrict">${it.roleRestrictionNote}</div>` : ''}
        </div>
        ${stats ? `<div class="ix-stats">${stats}</div>` : ''}
      </div>
      ${it.passive ? `<div class="ixd-passive"><span class="ix-label">Passif</span><span>${it.passive}</span></div>` : ''}
      ${recipe.length || buildsInto.length ? `<div class="ixd-tree">
        ${recipe.length ? `<div class="ixd-col"><div class="ix-subtitle">Composants</div><div class="ixd-minis">${recipe.map(_itemMini).join('')}</div></div>` : ''}
        ${buildsInto.length ? `<div class="ixd-col"><div class="ix-subtitle">Permet de forger</div><div class="ixd-minis">${buildsInto.map(o => _itemMini(o.id)).join('')}</div></div>` : ''}
      </div>` : ''}
    </div>`;
}

// Ouvre la fiche juste après la dernière case de la ligne du tuile cliquée (pleine largeur),
// avec une flèche pointant sur la tuile. Un 2e clic sur la même tuile referme.
function _openInfoDetail(tile, html, scroll = true) {
  const body = document.getElementById('heroes-body');
  body.querySelectorAll('.ix-detail').forEach(d => d.remove());
  body.querySelectorAll('.is-open').forEach(t => { t.classList.remove('is-open'); t.setAttribute('aria-expanded', 'false'); });
  if (!tile) return;
  const grid = tile.parentElement;
  let last = tile;
  for (const t of grid.children) if (t.offsetTop === tile.offsetTop && !t.classList.contains('ix-detail')) last = t;
  last.insertAdjacentHTML('afterend', html);
  const d = last.nextElementSibling;
  d.style.setProperty('--ax', `${tile.offsetLeft + tile.offsetWidth / 2}px`);
  tile.classList.add('is-open'); tile.setAttribute('aria-expanded', 'true');
  if (scroll) requestAnimationFrame(() => d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}

function _reopenInfoDetail(scroll = false) {
  const body = document.getElementById('heroes-body');
  if (_infoState.openHero && HERO_TYPES[_infoState.openHero]) {
    const tile = body.querySelector(`.hx-tile[data-id="${_infoState.openHero}"]`);
    if (tile) return _openInfoDetail(tile, _heroDetail(HERO_TYPES[_infoState.openHero]), scroll);
  }
  if (_infoState.openItem && EQUIPMENT[_infoState.openItem]) {
    const tile = body.querySelector(`.ix-tile[data-id="${_infoState.openItem}"]`);
    if (tile) return _openInfoDetail(tile, _itemDetail(EQUIPMENT[_infoState.openItem]), scroll);
  }
}

let _infoTab = 'heroes';
function renderInfoScreen(tab) {
  _infoTab = tab;
  const body = document.getElementById('heroes-body');
  body.className = `info-${tab}`;
  if (tab === 'items') {
    body.innerHTML = _itemsToolbar();
    const res = body.querySelector('#ix-results');
    const refresh = () => { res.innerHTML = _renderItemResults(); _reopenInfoDetail(); };
    refresh();
    body.querySelector('#ix-search').addEventListener('input', e => { _infoState.itemQ = e.target.value; refresh(); });
    body.querySelector('.ix-chips').addEventListener('click', e => {
      const b = e.target.closest('.ix-cat'); if (!b) return;
      _infoItemsCat = b.dataset.cat;
      body.querySelectorAll('.ix-cat').forEach(x => x.classList.toggle('active', x === b));
      refresh();
    });
    res.addEventListener('click', e => {
      if (e.target.closest('.ix-close')) { _infoState.openItem = null; _openInfoDetail(null); return; }
      const mini = e.target.closest('.ix-mini');
      const id = mini ? mini.dataset.goto : e.target.closest('.ix-tile')?.dataset.id;
      if (!id) return;
      let tile = res.querySelector(`.ix-tile[data-id="${id}"]`);
      if (!tile && mini) {                 // composant masqué par les filtres : on les retire
        _infoItemsCat = 'all'; _infoState.itemQ = '';
        body.querySelector('#ix-search').value = '';
        body.querySelectorAll('.ix-cat').forEach(x => x.classList.toggle('active', x.dataset.cat === 'all'));
        res.innerHTML = _renderItemResults();
        tile = res.querySelector(`.ix-tile[data-id="${id}"]`);
      }
      if (!tile) return;
      if (!mini && _infoState.openItem === id) { _infoState.openItem = null; _openInfoDetail(null); return; }
      _infoState.openItem = id;
      _openInfoDetail(tile, _itemDetail(EQUIPMENT[id]));
      if (window.SFX) window.SFX.play('tick');
    });
  } else if (tab === 'runes') {
    body.innerHTML = _renderRunesInfoSection();
  } else {
    body.innerHTML = _heroesToolbar();
    const res = body.querySelector('#hx-results');
    const refresh = () => { res.innerHTML = _renderHeroResults(); _reopenInfoDetail(); };
    refresh();
    body.querySelector('#hx-search').addEventListener('input', e => { _infoState.q = e.target.value; refresh(); });
    body.querySelector('.ix-toolbar').addEventListener('click', e => {
      const r = e.target.closest('.hx-chip'), t = e.target.closest('.ix-tag');
      if (r) {
        _infoState.role = r.dataset.role;
        body.querySelectorAll('.hx-chip').forEach(x => x.classList.toggle('active', x === r));
      } else if (t) {
        const on = !_infoState.tags.has(t.dataset.tag);
        on ? _infoState.tags.add(t.dataset.tag) : _infoState.tags.delete(t.dataset.tag);
        t.classList.toggle('active', on);
      } else return;
      refresh();
    });
    res.addEventListener('click', e => {
      if (e.target.closest('.ix-close')) { _infoState.openHero = null; _openInfoDetail(null); return; }
      const tile = e.target.closest('.hx-tile');
      if (!tile) return;
      const id = tile.dataset.id;
      if (_infoState.openHero === id) { _infoState.openHero = null; _openInfoDetail(null); return; }
      _infoState.openHero = id;
      _openInfoDetail(tile, _heroDetail(HERO_TYPES[id]));
      if (window.SFX) window.SFX.play('tick');
    });
  }
  document.querySelectorAll('.info-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
}

// La fiche ouverte suit la mise en page quand la fenêtre change de taille
let _infoResizeT = 0;
window.addEventListener('resize', () => {
  clearTimeout(_infoResizeT);
  _infoResizeT = setTimeout(() => {
    if (document.getElementById('heroes-screen')?.classList.contains('active')) _reopenInfoDetail();
  }, 120);
});

// ============================================================
// STATS SCREEN
// ============================================================

// Source des statistiques : 'online' (toutes les parties enregistrées sur le serveur) ou 'local' (ce PC)
let _statsSource = 'online', _statsTab = 'heroes', _onlineStats = null, _onlineStatsAt = 0;
function renderStatsScreen(tab = _statsTab, source = _statsSource) {
  _statsTab = tab; _statsSource = source;
  const body = document.getElementById('stats-body');
  document.querySelectorAll('.stats-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
  document.querySelectorAll('.stats-source').forEach(btn => btn.classList.toggle('active', btn.dataset.source === source));
  document.getElementById('stats-reset-btn').style.display = source === 'local' ? '' : 'none';
  const draw = src => {
    const n = src.totalGames;
    const head = `<div class="stats-summary"><b>${n}</b> <span>${source === 'online' ? 'parties enregistrées en ligne' : 'parties sur ce PC'}</span></div>`;
    if (tab === 'items')      body.innerHTML = head + _renderItemStatsSection(src);
    else if (tab === 'runes') body.innerHTML = head + _renderRuneStatsSection(src);
    else                      body.innerHTML = head + _renderHeroStatsSection(src);
    _makeTableSortable(body.querySelector('.stats-table'));
  };
  if (source === 'local') { draw({ data: Stats.getData(), totalGames: Stats.getTotalGames() }); return; }
  if (_onlineStats && Date.now() - _onlineStatsAt < 30000) { draw(_onlineStats); return; }
  body.innerHTML = '<div class="lg-loading">Chargement…</div>';
  League.api('/stats')
    .then(d => { _onlineStats = d; _onlineStatsAt = Date.now(); if (_statsSource === 'online' && _statsTab === tab) draw(d); })
    .catch(() => { if (_statsSource === 'online') body.innerHTML = '<div class="lg-empty">Serveur injoignable. L\'onglet « Ce PC » reste disponible.</div>'; });
}

function _makeTableSortable(table) {
  if (!table) return;
  let sortCol = -1, sortDir = 1;

  table.querySelectorAll('th').forEach((th, colIdx) => {
    th.style.cursor = 'pointer';
    th.title = 'Cliquer pour trier';
    th.addEventListener('click', () => {
      sortDir = sortCol === colIdx ? -sortDir : -1;  // default: descending on first click
      sortCol = colIdx;

      // Update indicators
      table.querySelectorAll('th').forEach(h => h.classList.remove('st-sort-asc', 'st-sort-desc'));
      th.classList.add(sortDir === 1 ? 'st-sort-asc' : 'st-sort-desc');

      const tbody = table.querySelector('tbody');
      const rows  = Array.from(tbody.querySelectorAll('tr'));
      rows.sort((a, b) => {
        const aText = a.cells[colIdx]?.textContent.trim().replace('%', '') || '';
        const bText = b.cells[colIdx]?.textContent.trim().replace('%', '') || '';
        const aNum  = parseFloat(aText);
        const bNum  = parseFloat(bText);
        // '—' values always go to bottom regardless of sort direction
        const aEmpty = aText === '—' || aText === '';
        const bEmpty = bText === '—' || bText === '';
        if (aEmpty && bEmpty) return 0;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        if (!isNaN(aNum) && !isNaN(bNum)) return sortDir * (aNum - bNum);
        return sortDir * aText.localeCompare(bText);
      });
      rows.forEach(r => tbody.appendChild(r));
    });
  });
}

function _renderHeroStatsSection({ data, totalGames }) {
  const heroes     = Object.values(HERO_TYPES).sort((a, b) => a.name.localeCompare(b.name));

  const rows = heroes.map(h => {
    const s = data.heroes[h.id] || {};
    const games    = s.games   || 0;
    const wins     = s.wins    || 0;
    const picks    = s.picks   || 0;
    const bans     = s.bans    || 0;
    const dmgPhys  = s.dmgPhys || 0;
    const dmgMag   = s.dmgMag  || 0;
    const heals    = s.heals   || 0;
    const shields  = s.shields || 0;

    const kills    = s.kills   || 0;
    const deaths   = s.deaths  || 0;
    const assists  = s.assists || 0;
    const wr       = games  > 0 ? Math.round(wins  / games  * 100) : '—';
    const pickPct  = totalGames > 0 ? Math.round(picks / totalGames * 100) : '—';
    const banPct   = totalGames > 0 ? Math.round(bans  / totalGames * 100) : '—';
    const avgPhys  = games  > 0 ? Math.round(dmgPhys / games) : '—';
    const avgMag   = games  > 0 ? Math.round(dmgMag  / games) : '—';
    const avgTotal = games  > 0 ? Math.round((dmgPhys + dmgMag) / games) : '—';
    const avgHeal  = games  > 0 ? Math.round(heals   / games) : '—';
    const avgShield= games  > 0 ? Math.round(shields  / games) : '—';
    const avgK     = games  > 0 ? (kills   / games).toFixed(1) : '—';
    const avgD     = games  > 0 ? (deaths  / games).toFixed(1) : '—';
    const avgA     = games  > 0 ? (assists / games).toFixed(1) : '—';
    const kda      = deaths > 0 ? ((kills + assists) / deaths).toFixed(2) : kills + assists > 0 ? '∞' : '—';

    const portrait = h.portrait
      ? `<img src="${h.portrait}" class="st-portrait" alt="${h.name}">`
      : `<div class="st-portrait st-portrait-fallback" style="background:${h.colorFill}">${h.name[0]}</div>`;

    return `
      <tr>
        <td class="st-hero-cell">${portrait}<span>${h.name}</span></td>
        <td>${games}</td>
        <td class="st-wr">${typeof wr === 'number' ? wr + '%' : wr}</td>
        <td>${typeof pickPct === 'number' ? pickPct + '%' : pickPct}</td>
        <td>${typeof banPct  === 'number' ? banPct  + '%' : banPct}</td>
        <td>${avgTotal}</td>
        <td>${avgPhys}</td>
        <td>${avgMag}</td>
        <td>${avgHeal}</td>
        <td>${avgShield}</td>
        <td>${avgK} / ${avgD} / ${avgA}</td>
        <td>${kda}</td>
      </tr>`;
  }).join('');

  return `
    <table class="stats-table">
      <thead>
        <tr>
          <th>Héros</th>
          <th>Parties</th>
          <th>WR %</th>
          <th>Pick %</th>
          <th>Ban %</th>
          <th>Dmg total moy.</th>
          <th>Dmg phys. moy.</th>
          <th>Dmg mag. moy.</th>
          <th>Soins moy.</th>
          <th>Boucliers moy.</th>
          <th>K / D / A moy.</th>
          <th>KDA ratio</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function _renderRuneStatsSection({ data, totalGames }) {
  const runes      = typeof RUNE_LIST !== 'undefined' ? RUNE_LIST : [];

  const rows = runes.map(rune => {
    const s      = (data.runes || {})[rune.id] || {};
    const picks  = s.picks || 0;
    const wins   = s.wins  || 0;
    const wr     = picks > 0 ? Math.round(wins / picks * 100) : '—';
    const pickPct= totalGames > 0 ? Math.round(picks / totalGames * 100) : '—';

    const iconHtml = rune.img
      ? `<img src="${rune.img}" class="st-rune-icon" alt="${rune.name}" onerror="this.outerHTML='<span>${rune.icon}</span>'">`
      : `<span>${rune.icon}</span>`;

    return `
      <tr>
        <td class="st-rune-cell">${iconHtml}<span>${rune.name}</span></td>
        <td>${picks}</td>
        <td class="st-wr">${typeof wr === 'number' ? wr + '%' : wr}</td>
        <td>${typeof pickPct === 'number' ? pickPct + '%' : pickPct}</td>
      </tr>`;
  }).join('');

  return `
    <table class="stats-table">
      <thead>
        <tr>
          <th>Rune</th>
          <th>Picks</th>
          <th>WR %</th>
          <th>Pick %</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function _renderItemStatsSection({ data, totalGames }) {
  const items      = Object.values(EQUIPMENT).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));

  const rows = items.map(it => {
    const s     = data.items[it.id] || {};
    const picks = s.picks || 0;
    const wins  = s.wins  || 0;

    const pickPct = totalGames > 0 ? Math.round(picks / totalGames * 100) : '—';
    const wr      = picks     > 0 ? Math.round(wins  / picks  * 100) : '—';

    return `
      <tr>
        <td class="st-item-cell">
          <img src="${it.icon}" class="st-item-icon" alt="${it.name}" onerror="this.style.display='none'">
          <span>${it.name}</span>
          <span class="st-item-tier">T${it.tier}</span>
        </td>
        <td>${picks}</td>
        <td class="st-wr">${typeof wr === 'number' ? wr + '%' : wr}</td>
        <td>${typeof pickPct === 'number' ? pickPct + '%' : pickPct}</td>
      </tr>`;
  }).join('');

  return `
    <table class="stats-table">
      <thead>
        <tr>
          <th>Item</th>
          <th>Achats</th>
          <th>WR %</th>
          <th>Sélection %</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function _renderRunesInfoSection() {
  const cards = (typeof RUNE_LIST !== 'undefined' ? RUNE_LIST : []).map(rune => {
    const iconHtml = rune.img
      ? `<img src="${rune.img}" class="ri-icon" alt="${rune.name}" onerror="this.outerHTML='<span class=ri-icon-emoji>${rune.icon}</span>'">`
      : `<span class="ri-icon-emoji">${rune.icon}</span>`;
    return `
      <div class="rune-info-card">
        ${iconHtml}
        <div class="ri-name">${rune.name}</div>
        <div class="ri-desc">${rune.desc}</div>
      </div>`;
  }).join('');
  return `<div class="rune-info-grid">${cards}</div>`;
}


// ── Règles du jeu : sommaire généré depuis les titres de section (déjà traduits si besoin),
// couleur d'accent par section, section courante mise en évidence pendant le défilement ──
const RULES_ACCENTS = ['#f0c040', '#e74c3c', '#58a6ff', '#3ddc84', '#ff7b72', '#f0c040', '#d2a8ff', '#79c0ff', '#a5d6ff'];
function _initRulesPage() {
  const body = document.getElementById('rules-body'), toc = document.getElementById('rules-toc');
  if (!body || !toc) return;
  const sections = [...body.querySelectorAll('.rules-section')];
  sections.forEach((s, i) => {
    s.id = `rules-s${i}`;
    s.style.setProperty('--ra', RULES_ACCENTS[i % RULES_ACCENTS.length]);
    s.classList.toggle('rules-section--roles', i === 7);
    s.classList.toggle('rules-section--stats', i === 8);
  });
  toc.innerHTML = sections.map((s, i) => {
    const t = s.querySelector('.rules-section-title')?.textContent.trim() || '';
    const m = t.match(/^(\S+)\s+(.*)$/u);              // « 🎯 Objectif » → icône + libellé
    return `<button class="rules-toc-item" data-target="rules-s${i}" style="--ra:${RULES_ACCENTS[i % RULES_ACCENTS.length]}"><span class="rt-ico">${m ? m[1] : ''}</span><span class="rt-lbl">${m ? m[2] : t}</span></button>`;
  }).join('');
  body.scrollTop = 0;
  const setActive = () => {
    if (body._rulesLockUntil > performance.now()) return;   // juste après un clic dans le sommaire
    const top = body.getBoundingClientRect().top + 90;
    let cur = sections[0];
    for (const s of sections) if (s.getBoundingClientRect().top <= top) cur = s;
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) cur = sections[sections.length - 1];
    toc.querySelectorAll('.rules-toc-item').forEach(b => b.classList.toggle('active', b.dataset.target === cur?.id));
  };
  body._rulesSetActive = setActive;           // (le contenu peut être remplacé au changement de langue)
  setActive();
  if (!body._rulesBound) {
    body._rulesBound = true;
    body.addEventListener('scroll', () => requestAnimationFrame(() => body._rulesSetActive()), { passive: true });
    toc.addEventListener('click', e => {
      const b = e.target.closest('.rules-toc-item'); if (!b) return;
      const s = document.getElementById(b.dataset.target);
      if (!s) return;
      // la section cliquée reste active, même si la fin de page empêche de la remonter tout en haut
      toc.querySelectorAll('.rules-toc-item').forEach(x => x.classList.toggle('active', x === b));
      body._rulesLockUntil = performance.now() + 900;
      body.scrollTo({ top: s.offsetTop - 12, behavior: 'smooth' });   // #rules-body est le parent positionné
    });
  }
}

let game, renderer, input, editorUI;

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

window.addEventListener('DOMContentLoaded', () => {

  // Appliquer les overrides de l'éditeur avant l'init du jeu
  applyEditorSaves();

  window.game     = game     = new GameState();
  window.renderer = renderer = new Renderer(game);
  window.input    = input    = new InputHandler(game, renderer);
  editorUI = new EditorUI();

  // Branchement de l'interface sur le moteur (engine/) : le moteur n'a aucune dépendance au
  // rendu, il appelle ces crochets quand l'affichage doit suivre (et active alors le timer).
  game.stats = Stats;
  game.ui = {
    refresh()                { renderer.render(); renderer.updateUI(); },
    openShop() {
      // En ligne, l'hôte ne doit pas voir s'ouvrir la boutique du héros de l'invité
      const om = window.OnlineMode;
      if (om?.active && game.currentHero?.playerIdx !== om.playerIdx) return;
      renderer.openShop();
    },
    closeShop()              { renderer.closeShop(); },
    updateTimer(t, paused)   { renderer.updateTimer(t, paused); },
    // Temps écoulé (seul le timer de l'hôte, ou du jeu local, tourne) : finir le tour puis,
    // en ligne, envoyer le nouvel état à l'invité. Sans cet envoi, l'invité restait bloqué sur
    // l'ancien tour (le sien passait sans qu'il le voie) jusqu'à la prochaine action de l'hôte.
    onTimeout() {
      renderer.clearHighlights();
      renderer.closeShop();
      game.endHeroTurn();
      if (window.OnlineMode?.active && window.OnlineMode.isHost) window.OnlineMode.sendState(game.serialize());
      renderer.render(); renderer.updateUI();
    },
    appendLog(msg)           { renderer.appendLog(msg); },
    showGameOver(w, result)  { renderer.showGameOver(w, result); },
    // Fin de partie (hôte / local) : avant Stats.recordGameEnd, d'où le détail encore disponible
    saveMatch(result) {
      // copie envoyée à l'invité (OnlineMode.sendState), avec l'identifiant de chaque héros
      // (les noms peuvent être dans une autre langue chez l'invité)
      game._matchResult = JSON.parse(JSON.stringify(result));
      game._matchResult.players.forEach((p, pi) => {
        const hs = game.players[pi].heroes.filter(Boolean);
        p.heroes.forEach((h, hi) => { h.id = hs[hi]?.id; });
      });
      League.onGameEnd(game, result);
      MatchHistory.save(result);
    },
  };

  // ── Classement en ligne : puce de profil, classement ─────
  League.renderMenuChip();
  League.refreshProfile();
  document.getElementById('btn-menu-leaderboard').addEventListener('click', () => League.openLeaderboard());
  document.getElementById('leaderboard-back-btn').addEventListener('click', () => showScreen('menu-screen'));
  document.getElementById('profile-back-btn').addEventListener('click', () => { League.renderMenuChip(); showScreen('menu-screen'); });

  // ── Menu principal ───────────────────────────────────────
  document.getElementById('btn-menu-draft').addEventListener('click', () => {
    showScreen('draft-screen');
    renderer.renderDraft();
  });

  document.getElementById('btn-menu-heroes').addEventListener('click', () => {
    renderInfoScreen('heroes');
    showScreen('heroes-screen');
  });

  document.getElementById('heroes-back-btn').addEventListener('click', () => {
    showScreen('menu-screen');
  });

  document.querySelectorAll('.info-tab').forEach(btn => {
    btn.addEventListener('click', () => renderInfoScreen(btn.dataset.tab));
  });

  document.getElementById('btn-menu-stats').addEventListener('click', () => {
    renderStatsScreen('heroes', 'online');
    showScreen('stats-screen');
  });

  document.getElementById('stats-back-btn').addEventListener('click', () => {
    showScreen('menu-screen');
  });

  document.querySelectorAll('.stats-tab').forEach(btn => {
    btn.addEventListener('click', () => renderStatsScreen(btn.dataset.tab));
  });
  document.querySelectorAll('.stats-source').forEach(btn => {
    btn.addEventListener('click', () => renderStatsScreen(undefined, btn.dataset.source));
  });

  document.getElementById('stats-reset-btn').addEventListener('click', () => {
    if (confirm('Réinitialiser toutes les statistiques ? Cette action est irréversible.')) {
      Stats.reset();
      renderStatsScreen();
    }
  });

  document.getElementById('btn-menu-history').addEventListener('click', () => {
    renderHistoryScreen();
    showScreen('history-screen');
  });
  document.querySelectorAll('.history-tab').forEach(btn => {
    btn.addEventListener('click', () => renderHistoryScreen(btn.dataset.tab));
  });

  document.getElementById('history-back-btn').addEventListener('click', () => {
    showScreen('menu-screen');
  });

  document.getElementById('history-clear-btn').addEventListener('click', () => {
    if (confirm('Effacer tout l\'historique ? Cette action est irréversible.')) {
      MatchHistory.clear();
      renderHistoryScreen('local');
    }
  });

  document.getElementById('btn-menu-rules').addEventListener('click', () => {
    showScreen('rules-screen');
    _initRulesPage();
  });

  document.getElementById('rules-back-btn').addEventListener('click', () => {
    showScreen('menu-screen');
  });

  // ── Game over → menu ─────────────────────────────────────
  document.querySelector('#gameover-screen button').addEventListener('click', () => {
    location.reload();
  });

  // ── Online ────────────────────────────────────────────────
  document.getElementById('btn-menu-online').addEventListener('click', () => {
    showScreen('online-screen');
    League.renderRankedBox();
    window.OnlineMode.connect(() => {
      document.getElementById('online-status').textContent = 'Connecté au serveur — choisissez une option.';
    });
  });

  // Partie classée : adversaire trouvé → draft (comme une partie privée)
  document.addEventListener('online:ranked-matched', e => {
    League.onRankedMatched(e.detail);
    document.getElementById('online-status').textContent = 'Adversaire trouvé ! Démarrage du draft…';
    setTimeout(() => { showScreen('draft-screen'); renderer.renderDraft(); }, 1500);
  });

  document.addEventListener('online:match-recorded', e => League.onMatchRecorded(e.detail));

  document.getElementById('btn-create-room').addEventListener('click', () => {
    window.OnlineMode.createRoom(res => {
      if (res.code) {
        document.getElementById('room-code-text').textContent = res.code;
        document.getElementById('online-create-info').classList.remove('hidden');
        document.getElementById('online-status').textContent = 'En attente de l\'adversaire…';
      }
    });
  });

  document.getElementById('btn-join-room').addEventListener('click', () => {
    const code = document.getElementById('join-code-input').value.trim();
    if (!code) return;
    const errEl = document.getElementById('online-error');
    errEl.classList.remove('hidden');
    if (window.OnlineMode.roomCode && code.toUpperCase() === window.OnlineMode.roomCode) {
      errEl.textContent = 'Tu ne peux pas rejoindre ta propre partie.';
      return;
    }
    errEl.classList.add('hidden');
    window.OnlineMode.joinRoom(code, res => {
      if (res.error) {
        errEl.textContent = res.error;
        errEl.classList.remove('hidden');
      } else {
        document.getElementById('online-status').textContent = 'Connecté ! Démarrage du draft…';
        setTimeout(() => { showScreen('draft-screen'); renderer.renderDraft(); }, 800);
      }
    });
  });

  document.getElementById('btn-online-back').addEventListener('click', () => {
    League.leaveQueue();
    showScreen('menu-screen');
  });

  // Hôte : l'adversaire a rejoint → démarrer le draft
  document.addEventListener('online:guest-joined', () => {
    document.getElementById('online-status').textContent = 'Adversaire connecté ! Démarrage…';
    setTimeout(() => { showScreen('draft-screen'); renderer.renderDraft(); }, 800);
  });

  // Les deux : réception de l'état mis à jour par l'hôte
  document.addEventListener('online:state', e => {
    const prevPhase = game.phase;
    const prevHeroId = game.currentHero?.instanceId;
    game.applySerializedState(e.detail);

    if (game.phase === 'gameover') {
      const matchResult = {
        date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        turns: game.globalTurn,
        winner: game.winnerIdx,
        players: game.players.map((p, pi) => ({
          label: `Joueur ${pi + 1}`,
          won: game.winnerIdx === pi,
          heroes: p.heroes.map(h => ({
            name: h.name, portrait: h.portrait, colorFill: h.colorFill,
            kills: h.kills || 0, deaths: h.deaths || 0, assists: h.assists || 0,
            totalGold: h.totalGoldEarned || h.gold,
            damageDealt: 0,
            healingDone: 0,
            items: [...(h.items || [])],
            runeId: h.runeId || null,
          }))
        }))
      };
      // Dégâts / soins : suivis chez l'hôte seulement, repris de son tableau des scores
      let hostResult = null;
      try { hostResult = (typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail).matchResult; } catch (err) { /* ancien hôte */ }
      if (hostResult?.players) matchResult.players.forEach((p, pi) => p.heroes.forEach((h, hi) => {
        const id  = game.players[pi].heroes[hi]?.id;
        const src = hostResult.players[pi]?.heroes?.find(x => x.id === id);
        if (src) { h.damageDealt = src.damageDealt || 0; h.healingDone = src.healingDone || 0; }
      }));
      if (game._guestGameOverShown) return;   // état de fin reçu une 2e fois (reconnexion…)
      game._guestGameOverShown = true;
      League.onGameEnd(game, matchResult);   // invité : rapport du vainqueur + pseudos
      MatchHistory.save(matchResult);
      showScreen('gameover-screen');
      renderer.showGameOver(game.winnerIdx, matchResult);
      return;
    }

    // Transition draft → jeu
    if (prevPhase === 'draft' && game.phase === 'playing') {
      showScreen('game-screen');
      renderer.render();
      renderer.updateUI();
      // Ouvrir la boutique pour le joueur actuel
      if (window.OnlineMode?.active) {
        const myPlayerIdx = window.OnlineMode.isHost ? 0 : 1;
        if (game.currentHero?.playerIdx === myPlayerIdx) {
          renderer.openShop();
        }
      }
      return;
    }

    if (game.phase === 'playing') {
      renderer.render();
      renderer.updateUI();
      // If it's now a player's turn, open the shop (hôte = playerIdx 0, guest = playerIdx 1)
      if (window.OnlineMode?.active && game.currentHero?.instanceId !== prevHeroId) {
        const myPlayerIdx = window.OnlineMode.isHost ? 0 : 1;
        if (game.currentHero?.playerIdx === myPlayerIdx) {
          renderer.openShop();
        } else {
          renderer.closeShop();   // mon tour a pu se finir au chrono, boutique encore ouverte
        }
      }
    } else if (game.phase === 'draft') {
      renderer.renderDraft();
    }
  });

  // Hôte : exécuter l'action reçue du guest puis renvoyer l'état
  document.addEventListener('online:guest-action', e => {
    const action = e.detail;
    const g = game;
    const all   = [...g.players[0].heroes, ...g.players[1].heroes];
    const byId  = id => all.find(h => h.instanceId === id) ?? null;

    switch (action.type) {
      case 'move':
        g.moveHero(action.x, action.y);
        break;
      case 'attack': {
        const t = byId(action.heroId);
        if (t) g.autoAttack(t);
        break;
      }
      case 'spell': {
        const hero  = g.currentHero;
        if (!hero) break;
        const spell = hero.spells.find(s => s.id === action.spellId);
        if (!spell) break;
        let tgt = action.target;
        if (tgt?.heroId) tgt = { hero: byId(tgt.heroId), dx: tgt.dx, dy: tgt.dy };
        g.castSpell(spell, tgt);
        break;
      }
      case 'endTurn':
        if (g.currentHero?.playerIdx === 1) g.endHeroTurn();
        break;
      case 'buy':
        g.buyItem(action.itemId);
        break;
      case 'sell':
        g.sellItem(action.itemId);
        break;
      case 'undoBuy':
        if (g.currentHero?.playerIdx === 1) g.undoBuy();
        break;
      case 'wolf_move': {
        const wolf = (g.noyalaWolves || []).find(w => w.id === action.wolfId);
        if (wolf) g._wolfMove(wolf, action.x, action.y);
        break;
      }
      case 'ban':
        g.banHero(action.heroId);
        break;
      case 'pick':
        g.pickHeroWithRune(action.heroId, action.runeId || null);
        break;
      case 'forfeit':
        g.endGame(0); // guest (joueur 1) abandonne, host (joueur 0) gagne
        break;
    }

    window.OnlineMode.sendState(g.serialize());

    if (g.phase === 'gameover') return;
    // Transition draft → jeu côté hôte
    if (g.phase === 'playing' && document.getElementById('draft-screen').classList.contains('active')) {
      showScreen('game-screen');
    }
    if (g.phase === 'playing') {
      renderer.render(); renderer.updateUI();
    } else if (g.phase === 'draft') {
      renderer.renderDraft();
    }
  });

  // Soi-même en cours de reconnexion
  document.addEventListener('online:reconnecting', () => {
    _showOnlineBanner('🔄 Connexion perdue — reconnexion en cours…', 'warn');
  });

  // Soi-même reconnecté
  document.addEventListener('online:reconnected', () => {
    _showOnlineBanner('✅ Reconnecté !', 'ok', 3000);
  });

  // Adversaire en cours de reconnexion
  document.addEventListener('online:opponent-reconnecting', () => {
    _showOnlineBanner('⏳ Adversaire en cours de reconnexion… (30 s)', 'warn');
  });

  // Adversaire reconnecté
  document.addEventListener('online:opponent-reconnected', () => {
    _showOnlineBanner('✅ Adversaire reconnecté !', 'ok', 3000);
  });

  // Adversaire définitivement déconnecté (timeout expiré)
  document.addEventListener('online:disconnected', () => {
    alert('Votre adversaire s\'est déconnecté. La partie est terminée.');
    location.reload();
  });
});

function _showOnlineBanner(msg, type, autoDismissMs = 0) {
  let banner = document.getElementById('online-reconnect-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'online-reconnect-banner';
    banner.style.cssText = 'position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:9999;padding:8px 20px;border-radius:0 0 8px 8px;font-weight:bold;font-size:0.9rem;pointer-events:none;transition:opacity 0.4s';
    document.body.appendChild(banner);
  }
  banner.textContent = msg;
  banner.style.opacity = '1';
  banner.style.background = type === 'ok' ? '#2ecc71' : '#e67e22';
  banner.style.color = '#fff';
  if (banner._dismissTimer) clearTimeout(banner._dismissTimer);
  if (autoDismissMs > 0) {
    banner._dismissTimer = setTimeout(() => { banner.style.opacity = '0'; }, autoDismissMs);
  }
}
