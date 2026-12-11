// ============================================================
// PACK CORÉEN — interface (index.html, js/*.js, messages du serveur)
// exact    : texte français complet (espaces normalisés) → traduction
// patterns : gabarits, voir js/i18n.js ({0} quelconque, {0:n} nombre, {0:s} « s » facultatif ;
//            côté coréen {0|이} accorde la particule)
// html     : blocs remplacés en entier (id → HTML)
// ============================================================

window.I18N_PACKS = window.I18N_PACKS || {};
(function () {
  const ko = window.I18N_PACKS.ko = window.I18N_PACKS.ko || { exact: {}, patterns: [], html: {} };
  ko.title = 'Ancients Arena';

  Object.assign(ko.exact, {
    // ── Menu principal ──
    'ver. Alpha 1.7.0 · Patch du 11 Décembre 2026': 'ver. Alpha 1.7.0 · 2026년 12월 11일 패치',
    '⚔ Draft (Local)': '⚔ 드래프트 (로컬)',
    '🌐 Jouer en ligne': '🌐 온라인 플레이',
    '📋 Infos Générales': '📋 게임 정보',
    '📊 Statistiques': '📊 통계',
    '📜 Historique': '📜 전적',
    '📖 Règles du jeu': '📖 게임 규칙',
    '🗒 Patch Notes': '🗒 패치 노트 (프랑스어)',
    // Effets du draft (bannière de tour, transition de phase)
    'Bannissement': '밴',
    'Sélection': '선택',
    'Les bans sont terminés': '밴 종료',
    'Phase de sélection': '선택 단계',
    // Menu en cartes (icône et libellé séparés)
    'Draft (Local)': '드래프트 (로컬)',
    'Jouer en ligne': '온라인 플레이',
    'Infos Générales': '게임 정보',
    'Statistiques': '통계',
    'Historique': '전적',
    'Règles du jeu': '게임 규칙',
    'Patch Notes': '패치 노트',
    '← Menu': '← 메뉴',
    '← Retour': '← 뒤로',

    // ── Éditeur (écran non accessible depuis le menu) ──
    'Éditeur de héros': '영웅 편집기',
    '💾 Sauvegarder': '💾 저장',
    '↺ Réinitialiser': '↺ 초기화',

    // ── Draft ──
    '⚔ PHASE DE BAN': '⚔ 밴 단계',
    '🏆 PHASE DE SÉLECTION': '🏆 선택 단계',
    'Bans': '밴',
    'Picks': '픽',
    'BANNI': '밴됨',
    'Rôle pris': '역할 중복',
    'Choisissez une rune pour': '룬 선택 —',
    'Masquer le journal': '로그 숨기기',
    'Afficher le journal': '로그 보기',
    'Confirmer': '확인',
    'Annuler': '취소',

    // ── Rôles ──
    'Solo': '솔로', 'SOLO': '솔로', 'solo': '솔로',
    'Roam': '로머', 'ROAM': '로머', 'roam': '로머',
    'Mage': '메이지', 'MAGE': '메이지', 'mage': '메이지',
    'DPT': '딜러', 'dpt': '딜러',
    'Support': '서포터', 'SUPPORT': '서포터', 'support': '서포터',

    // ── Zones de la carte ──
    'Zone Nord': '북쪽 구역',
    'Zone Centre': '중앙 구역',
    'Zone Sud': '남쪽 구역',

    // ── Écran de jeu ──
    '⚔ COMBAT': '⚔ 전투',
    'Inventaire': '인벤토리',
    'Starter': '시작 아이템',
    'Bottes': '신발',
    'Armure / RM': '방어력 / 마법 저항력',
    'Mana': '마나',
    'Utilitaire': '유틸리티',
    'Critique': '치명타',
    'Multi-AA': '다중 공격',
    'Survolez un item pour voir ses détails': '아이템에 마우스를 올리면 상세 정보가 표시됩니다',
    '✕ Fermer': '✕ 닫기',
    'Déplacer': '이동',
    'Attaque': '공격',
    '🛒 Boutique': '🛒 상점',
    '▶ Reprendre': '▶ 재개',
    'Fin de tour ▶': '턴 종료 ▶',
    '🏳 Abandonner': '🏳 항복',
    'Abandonner la partie ?': '항복하시겠습니까?',
    "L'adversaire remportera la victoire.": '상대가 승리하게 됩니다.',
    'ÉLIMINÉ': '처치됨',
    '⏳ Adversaire en train de jouer…': '⏳ 상대가 플레이 중…',
    'Boutique verrouillée (action déjà effectuée)': '상점 잠김 (이미 행동함)',
    "↶ Annuler l'achat": '↶ 구매 취소',
    'Annuler le dernier achat (Ctrl+Z)': '마지막 구매 취소 (Ctrl+Z)',
    'Réduction de cooldown': '쿨다운 감소',
    'Bouclier': '보호막',
    'Aucun item': '아이템 없음',
    '❤ HP': '❤ HP',
    '🔵 Mana': '🔵 마나',
    'Armure': '방어력',
    'Résist. Mag': '마법 저항력',
    'HP max': '최대 HP',
    'Mana max': '최대 마나',
    'PM': '이동력',
    'PO': '사거리',
    'PM / PO': '이동력 / 사거리',
    'Vol de vie %': '생명력 흡수 %',
    'Regen HP': 'HP 재생',
    'Regen Mana': '마나 재생',
    'Regen Mana %': '마나 재생 %',
    'Chance Critique %': '치명타 확률 %',
    'Attaques/tour': '턴당 공격',
    'Réduction CD': '쿨다운 감소',
    'Gold/tour': '턴당 골드',
    'Efficacité soins %': '회복 효율 %',
    'Partage gold %': '골드 공유 %',
    'Mana max/sort': '스킬당 최대 마나',
    'Armure %': '방어력 %',
    'Passif': '패시브',
    'Passif :': '패시브 :',
    'Rage': '분노',
    'Attaque renforcée': '강화 공격',
    '🛡 Armure': '🛡 방어력',
    '🧿 RésistMag': '🧿 마법 저항력',
    '🏃 PM': '🏃 이동력',
    '🎯 PO': '🎯 사거리',
    '🩸 VolVie': '🩸 생명력 흡수',
    '💚 RegenHP': '💚 HP 재생',
    '💙 RegenMana': '💙 마나 재생',
    '🎲 Crit': '🎲 치명타',
    '💥 AA/tour': '💥 턴당 공격',
    '⏬ −CD': '⏬ 쿨다운 감소',
    '✓ Équipé': '✓ 장착됨',
    '⚒ Forger': '⚒ 제작',
    'Starters — 1 maximum par héros': '시작 아이템 — 영웅당 최대 1개',
    'Déjà 1 starter': '시작 아이템 보유 중',
    'Aucun item dans cette catégorie.': '이 분류에 아이템이 없습니다.',
    'instantané': '즉시',
    'Recette :': '조합법 :',
    '(composants en inventaire ✓)': '(재료 보유 ✓)',
    'Déjà utilisé ce tour': '이번 턴에 이미 사용함',
    'Mana insuffisant': '마나 부족',
    'Match nul !': '무승부 !',
    'Fin de partie': '게임 종료',
    'Rejouer': '다시 하기',
    'Victoire': '승리',
    'Défaite': '패배',
    'Dégâts infligés': '가한 피해',
    'Soins prodigués': '회복량',
    'Or gagné': '획득 골드',

    // Effets d'état (types internes et libellés de DOT)
    'slow': '둔화', 'stun': '기절', 'root': '속박', 'mute': '침묵', 'hemorrhage': '출혈',
    'malediction': '저주', 'shield': '보호막',
    'Nuisance noire': '검은 해악',
    'Torche Sombre': '어둠의 횃불',
    'Masque de Larme': '눈물의 가면',
    'Toucher Sombre': '어둠의 손길',
    'Instinct Brûlant': '타오르는 본능',

    // ── Infos générales ──
    '🧙 Héros': '🧙 영웅',
    '🛡 Items': '🛡 아이템',
    '✨ Runes': '✨ 룬',
    'Sorts': '스킬',
    '♻ Rég. HP': '♻ HP 재생',
    '💧 Rég. Mana': '💧 마나 재생',
    '💧 Rég. Mana %': '💧 마나 재생 %',
    '🔮 RM': '🔮 마법 저항력',
    '🩸 Vol de vie': '🩸 생명력 흡수',
    '👟 PM': '👟 이동력',
    '❤ HP max': '❤ 최대 HP',
    '🔵 Mana max': '🔵 최대 마나',
    '⏬ Réd. CD': '⏬ 쿨다운 감소',
    '🎯 Portée sorts': '🎯 스킬 사거리',
    '💰 Or/tour': '💰 턴당 골드',
    '💚 Efficacité soins': '💚 회복 효율',
    '🤝 Partage or': '🤝 골드 공유',
    '💧 Mana/sort': '💧 스킬당 마나',
    '🎯 Crit %': '🎯 치명타 %',
    '⚡ +1 Att./tour': '⚡ 턴당 공격 +1',
    'Tout': '전체',
    'Crit %': '치명타 %',
    '+1 Att./tour': '턴당 공격 +1',
    'Tier 1 — Starters': '1티어 — 시작 아이템',
    'Aucun héros personnalisé défini.': '정의된 영웅이 없습니다.',
    '0 (utilisable plusieurs fois)': '0 (여러 번 사용 가능)',
    'CD 0 (utilisable plusieurs fois)': '쿨다운 0 (여러 번 사용 가능)',
    'Physique': '물리',
    'Magique': '마법',
    'Tous': '전체',
    'Dégâts physiques': '물리 피해',
    'Dégâts magiques': '마법 피해',
    'Soins / boucliers': '회복 / 보호막',
    'Contrôles': '군중 제어',
    'Mobilité': '기동성',
    'Rechercher un héros…': '영웅 검색…',
    'Rechercher un objet…': '아이템 검색…',
    'Aucun héros ne correspond aux filtres.': '조건에 맞는 영웅이 없습니다.',
    'Fermer': '닫기',
    'Composants': '재료',
    'Permet de forger': '제작 가능 아이템',
    '♻ Rég. HP %': '♻ HP 재생 %',
    "Case à côté d'un allié (portée illimitée)": '아군 옆 칸 (사거리 무제한)',
    "Dash d'1 case en avant": '앞으로 1칸 돌진',
    "Dash en ligne droite (jusqu'à 4 fois, 3 cases)": '직선 돌진 (최대 4회, 3칸)',
    'Dash sur un arbre (portée 5, sans ligne de vue)': '나무로 돌진 (사거리 5, 시야 무시)',
    'Héros ennemi en ligne droite (poussée de 4 cases)': '직선상의 적 영웅 (4칸 밀쳐냄)',
    "Dash à côté d'un allié (portée 4)": '아군 옆으로 돌진 (사거리 4)',
    "Dash à côté d'un ennemi (portée 4)": '적 옆으로 돌진 (사거리 4)',

    // Cibles des sorts (TARGET_LABELS)
    'Héros ennemi': '적 영웅',
    'Héros allié': '아군 영웅',
    'Soi-même': '자신',
    'Case libre': '빈 칸',
    'Zone': '범위',
    'Zone en losange': '마름모 범위',
    'Sans cible (portée automatique)': '대상 없음 (자동 범위)',
    'Dash vers un héros ennemi': '적 영웅에게 돌진',
    'Dash en ligne droite (traverse les murs)': '직선 돌진 (벽 통과)',
    'Instantané (sacrifice de PM)': '즉시 발동 (이동력 희생)',
    'Dash vers un héros allié': '아군 영웅에게 돌진',
    'Pose un piège sur une case': '칸에 함정 설치',
    'Zone en ligne droite': '직선 범위',
    'Pose une glyphe (en ligne droite)': '문양 설치 (직선)',
    'Zone de poussée (en ligne droite)': '밀어내기 범위 (직선)',
    'Échange de position avec un héros ennemi': '적 영웅과 위치 교환',
    'Choisir une destination : pousse un ennemi vers cette case': '목적지 선택 : 적을 그 칸으로 밀어냄',
    'Pose un mur de 5 cases bloquant la ligne de vue (direction orthogonale)': '시야를 막는 5칸 벽 설치 (상하좌우 방향)',
    'Échange de position avec un héros allié': '아군 영웅과 위치 교환',
    'Dash derrière un héros ennemi (ligne droite, portée 3)': '적 영웅 뒤로 돌진 (직선, 사거리 3)',
    'Zone 3×3 lancée à 2 cases en ligne droite (se déplace chaque tour)': '직선 2칸 앞에 던지는 3×3 범위 (매 턴 이동)',
    'Dash en ligne droite (max 3 cases)': '직선 돌진 (최대 3칸)',
    'Dash sur un ennemi lointain (8–10 cases, sans ligne de vue)': '먼 적에게 돌진 (8~10칸, 시야 불필요)',
    'Zone en cône devant le héros': '영웅 앞 원뿔 범위',
    'Zone en losange (bombardement sur 3 tours)': '마름모 범위 (3턴 동안 폭격)',
    'Case adjacente (déplacement sans PM)': '인접 칸 (이동력 소모 없는 이동)',
    'Zone 1-3-1 — tir critique garanti (portée 5)': '1-3-1 범위 — 치명타 확정 사격 (사거리 5)',
    'Téléportation sur la batterie active (portée 5, sans ligne de vue)': '활성 배터리로 순간이동 (사거리 5, 시야 불필요)',
    'Zone 1-3-1 en ligne droite orthogonale (portée 5)': '상하좌우 직선 1-3-1 범위 (사거리 5)',
    'Invoque un loup sur une case adjacente libre': '비어 있는 인접 칸에 늑대 소환',
    'Échange de position avec un loup': '늑대와 위치 교환',
    'Zone en losange (1-3-5-3-1, portée 5)': '마름모 범위 (1-3-5-3-1, 사거리 5)',
    'Dash 1–2 cases en ligne droite + ligne 1–3 cases + zone 1-3-5-3-1 sur les cases 4 à 8': '직선 1~2칸 돌진 + 1~3칸 직선 + 4~8칸 1-3-5-3-1 범위',
    'Se déclenche automatiquement': '자동으로 발동합니다',
    'Zone perpendiculaire au lancer (3 cases, portée 6 en ligne droite)': '시전 방향에 수직인 범위 (3칸, 직선 사거리 6)',
    'Rayon en ligne droite sur toute la carte (ignore les obstacles)': '맵 전체를 가로지르는 직선 광선 (장애물 무시)',

    // Passifs des héros (PASSIVE_LABELS)
    'Roche Solide — Les dégâts physiques subis sont réduits de 25%.': '단단한 바위 — 받는 물리 피해가 25% 감소합니다.',
    'Instinct de prédateur — En tuant un ennemi, Skjer récupère tout son mana et tous ses points de mouvement, et tous ses cooldowns sont remis à zéro.': '포식자의 본능 — 적을 처치하면 스키에르가 마나와 이동력을 모두 회복하고 모든 쿨다운이 초기화됩니다.',
    "Surcharge — Chaque ennemi touché par un sort d'Electro lui confère +5 AP (permanent).": '과부하 — 일렉트로의 스킬에 맞은 적 하나당 AP +5 (영구).',
    'Cohésion — Au début de son tour, Masello gagne +1 PM par allié à moins de 7 cases (distance Manhattan).': '결속 — 턴 시작 시 7칸(맨해튼 거리) 이내의 아군 하나당 마셀로의 이동력 +1.',
    "Predator Mode — Lorsque Decigeno utilise une action (attaque ou sort), il consomme tous ses PM restants et gagne +15% dégâts par PM consommé jusqu'à la fin du tour.": '프레데터 모드 — 데시제노가 행동(공격 또는 스킬)하면 남은 이동력을 모두 소모하고, 턴이 끝날 때까지 소모한 이동력 1당 피해량 +15%.',
    'Hémorragie — Chaque sort de Voodoo qui touche un ennemi lui inflige Hémorragie : réduit les soins reçus de 50% (vol de vie inclus) pendant 1 tour.': '출혈 — 부두의 스킬에 맞은 적은 출혈에 걸립니다 : 1턴 동안 받는 회복량 50% 감소(생명력 흡수 포함).',
    'Soif de Sang — Vadro possède 50% de vol de vie (cumule avec les items).': '피의 갈증 — 바드로는 생명력 흡수 50%를 가집니다(아이템과 중첩).',
    "Architecte des Glyphes — Lorsque Shallah marche dans une glyphe qu'il a posée, il gagne +1 PM pour ce tour (une fois par glyphe et par tour).": '문양 설계자 — 샬라가 자신이 설치한 문양 안으로 걸어 들어가면 이번 턴 이동력 +1 (문양마다 턴당 한 번).',
    'Chasseresse — Les attaques de base touchent tous les ennemis à portée (commence à 1 PO ; héros à distance dès 2 PO). Gagne +1 PO toutes les 2 zones marron collectées.': '사냥꾼 — 기본 공격이 사거리 내 모든 적을 맞힙니다(사거리 1에서 시작, 사거리 2부터 원거리 영웅). 전리품 칸 2개를 모을 때마다 사거리 +1.',
    'Maître du Temps — Chaque sort lancé rapporte 120 PO à Chronos.': '시간의 지배자 — 스킬을 사용할 때마다 크로노스가 120골드를 얻습니다.',
    "Félin pour l'autre — Quand Shana soigne un allié, elle se soigne aussi du même montant.": '고양이 같은 마음 — 샤나가 아군을 회복시키면 자신도 같은 양만큼 회복합니다.',
    "Soins Intéressés — Chaque fois qu'Anastasia soigne un héros (allié ou elle-même), elle gagne 50 PO. Elle peut soigner des cibles à pleine vie.": '이해타산 치유 — 아나스타샤가 영웅(아군 또는 자신)을 회복시킬 때마다 50골드를 얻습니다. HP가 가득 찬 대상도 회복시킬 수 있습니다.',
    "Impulsion — Lorsque Fenino effectue un dash (Sort 1 ou Sort 2), il gagne +1 PM jusqu'à la fin de son tour.": '추진력 — 페니노가 돌진(스킬 1 또는 스킬 2)하면 턴이 끝날 때까지 이동력 +1.',
    'Dans la chair — Chaque sort de Frigiel inflige 7% des HP max de la cible en dégâts bruts supplémentaires.': '살 속으로 — 프리지엘의 스킬이 대상 최대 HP의 7%만큼 추가 고정 피해를 입힙니다.',
    "Gros Calibre — Les attaques de base de Stank infligent 50% des dégâts physiques de l'attaque (critique compris, sans les effets à l'impact) à tous les ennemis dans un rayon de 4 cases autour de la cible.": '대구경 — 스탱크의 기본 공격이 대상 주변 4칸 이내의 모든 적에게 기본 공격 물리 피해(치명타 포함, 적중 시 효과 제외)의 50%를 입힙니다.',
    'Plus forts ensemble — Au début de son tour, Sharagoth gagne un bouclier de 7% de ses HP max par allié présent à moins de 10 cases (Manhattan), pendant 2 tours.': '함께라면 더 강하게 — 턴 시작 시 10칸(맨해튼) 이내의 아군 하나당 샤라고스가 2턴 동안 최대 HP 7%의 보호막을 얻습니다.',
    'Vaillance — Le premier débuff appliqué à Ondine chaque tour est automatiquement annulé.': '용맹 — 매 턴 옹딘에게 걸리는 첫 약화 효과가 자동으로 취소됩니다.',
    "Abysses mixtes — Abyss ne peut effectuer qu'une attaque de base par tour. Elle inflige 0,9×AD dégâts physiques + 0,9×AP dégâts magiques + 0,1×AD + 0,1×AP dégâts bruts.": '혼합 심연 — 어비스는 턴당 기본 공격을 한 번만 할 수 있습니다. 기본 공격은 0.9×AD 물리 피해 + 0.9×AP 마법 피해 + 0.1×AD + 0.1×AP 고정 피해를 입힙니다.',
    "Coups critiques mortels — Chaque tranche de 10 AD donne +10% de dégâts critiques (base 300%). S'applique aux attaques de base et aux Flèches de douleur.": '치명적인 일격 — AD 10당 치명타 피해 +10%(기본 300%). 기본 공격과 고통의 화살에 적용됩니다.',
    'Batterie — Au début de chaque tour de Pibot, une case ⚡ apparaît à 5 cases ou moins. Passer dessus récupère 50% de la mana manquante.': '배터리 — 피봇의 턴이 시작될 때마다 5칸 이내에 ⚡ 칸이 나타납니다. 그 위를 지나가면 잃은 마나의 50%를 회복합니다.',
    'Pas Léger — Au début du tour de chaque allié à moins de 7 cases de Gabriel, cet allié gagne +1 PM.': '가벼운 발걸음 — 가브리엘로부터 7칸 이내의 아군은 자기 턴 시작 시 이동력 +1.',
    "Pierre qui roule — Grolith gagne 70 points de bouclier au début de chaque tour. Ce bouclier n'expire jamais.": '구르는 돌 — 그롤리스는 매 턴 시작 시 보호막 70을 얻습니다. 이 보호막은 사라지지 않습니다.',
    'Chasse — Noyala gagne +1 PM au début de son tour si elle est adjacente à un mur. Ses loups récupèrent leurs PM à chaque début de son tour.': '사냥 — 턴 시작 시 벽에 인접해 있으면 노얄라의 이동력 +1. 노얄라의 턴이 시작될 때마다 늑대들의 이동력이 회복됩니다.',
    'Lame Magique — Chaque attaque de base de Salena inflige 20 + 0,3×AP dégâts magiques supplémentaires à la cible.': '마법 칼날 — 살레나의 기본 공격이 대상에게 20 + 0.3×AP 추가 마법 피해를 입힙니다.',
    'Amour fou — Si un adversaire contre qui vous avez envoyé une attaque de base au dernier tour vous attaque (sorts + AA), vous bloquez 35% des dégâts : vous n\'en recevez que 65% (applique débuffs).': '미친 사랑 — 지난 턴에 내가 기본 공격한 적이 나를 공격하면(스킬 + 기본 공격) 피해의 35%를 막아 65%만 받습니다(약화 효과는 적용됨).',
    "Marque du Chasseur — Chaque attaque de base ajoute une charge à l'ennemi (cumulable). Changer de cible retire les charges de l'ennemi précédent, et les charges disparaissent dès que l'ennemi est à 12 cases ou plus de Quackshot.": '사냥꾼의 표식 — 기본 공격마다 적에게 스택을 하나 쌓습니다(중첩 가능). 대상을 바꾸면 이전 적의 스택이 사라지며, 적이 꽥샷에게서 12칸 이상 떨어지면 스택이 사라집니다.',
    "Suture — Si Hornet n'utilise aucun PM pendant son tour, elle se soigne de 80 + 1×AD HP, retire son hémorragie et gagne +3 PM au prochain tour.": '봉합 — 호넷이 턴 동안 이동력을 전혀 쓰지 않으면 80 + 1×AD HP를 회복하고, 출혈을 제거하며, 다음 턴 이동력 +3.',
    "Antimagie — 35% des dégâts magiques qu'Egnamita inflige sont convertis en bouclier antimagie permanent (absorbe uniquement les dégâts magiques).": '반마법 — 에그나미타가 입힌 마법 피해의 35%가 영구 반마법 보호막으로 전환됩니다(마법 피해만 흡수).',
    'Lumière filante — Lorsque Velna effectue un dash, son prochain sort inflige 10% de dégâts magiques supplémentaires.': '유성의 빛 — 벨나가 돌진하면 다음 스킬이 마법 피해를 10% 더 입힙니다.',
    'Points de rage — Les sorts de Sinys ne coûtent pas de mana. 55% des dégâts encaissés sont stockés comme Rage (barre de mana). La Rage est dépensée et utilisée comme bonus par ses sorts. Sinys perd 10% de sa rage actuelle à chaque début de tour.': '분노 — 시니스의 스킬은 마나를 소모하지 않습니다. 받은 피해의 55%가 분노(마나 바)로 쌓입니다. 분노는 스킬의 추가 효과로 소모됩니다. 시니스는 매 턴 시작 시 현재 분노의 10%를 잃습니다.',
    'Lion divin — Si Maahes a un bouclier, ses sorts infligent 25% de dégâts supplémentaires.': '신성한 사자 — 마헤스에게 보호막이 있으면 스킬 피해량이 25% 증가합니다.',
    'Appel de la forêt — Au début de son tour, Sylvia plante 1 (ou plus) arbre(s) dans un rayon de 20 cases. Marcher sur un arbre le consomme : soigne 8% des HP max (50% si hémorragie) et confère un bonus de +0,4 AP dégâts magiques à sa prochaine attaque de base.': '숲의 부름 — 턴 시작 시 실비아가 반경 20칸 안에 나무를 1그루(이상) 심습니다. 나무 위를 걸으면 나무를 소모하여 최대 HP의 8%를 회복하고(출혈 시 50%), 다음 기본 공격에 +0.4 AP 마법 피해를 부여합니다.',
    'Surcharge — Chaque fois que Laser Beam touche une cible, la recharge restante de Magnetic Zone baisse de 1 (une fois par lancer).': '과부하 — 레이저 빔이 대상을 맞힐 때마다 자기장의 남은 재사용 대기시간이 1 감소합니다(시전당 1회).',
    'Zone 6×6 (portée 6, sans ligne de vue)': '6×6 구역 (사거리 6, 시야 불필요)',
    "Portails — Deux portails apparaissent au hasard à 10 cases ou moins de Nova en début de partie ; tous les 2 tours, ils échangent leurs couleurs. Au début du tour de chaque héros : portail rouge (losange de 3 cases) → 80 + 0,6×AP dégâts magiques aux ennemis, soin du même montant aux alliés ; portail bleu → −2 PM aux ennemis à 3 cases ou moins, +2 PM aux alliés à 5 cases ou moins. Un héros (allié ou ennemi) qui arrive sur le portail bleu est transporté sur le rouge (pas dans l'autre sens).": '포탈 — 게임 시작 시 노바로부터 10칸 이내에 포탈 2개가 무작위로 나타나며, 2턴마다 서로 색이 바뀝니다. 각 영웅의 턴 시작 시 : 빨간 포탈(마름모 3칸) → 적에게 80 + 0.6×AP 마법 피해, 아군은 같은 양만큼 회복 ; 파란 포탈 → 3칸 이내의 적 이동력 −2, 5칸 이내의 아군 이동력 +2. 파란 포탈에 도착한 영웅(아군·적 모두)은 빨간 포탈로 이동합니다(반대 방향은 불가).',
    "Bouclier primordial — Aegis porte un bouclier tourné vers une direction : il est immunisé aux dégâts de tout ennemi placé dans le cône devant lui (1-3-5-7-9… cases de large, portée illimitée). C'est la position de l'ennemi qui compte, pas la case touchée par le sort. Pivot Fracassant change la direction.": '원초의 방패 — 이지스는 한 방향을 향한 방패를 들고 있습니다 : 앞쪽 원뿔(폭 1-3-5-7-9… 칸, 사거리 무제한) 안에 있는 적의 피해를 모두 막습니다. 스킬이 맞는 칸이 아니라 적의 위치가 기준입니다. 회전 강타로 방향을 바꿉니다.',
    // Patch 1.7.0 — passifs des nouveaux héros
    "Maître du vent — L'AD des objets de Taarav s'ajoute aussi à 100% à son AP. Sa boule de vent (sur lui jusqu'au premier Q, puis là où le Q l'envoie) inflige 0,2×AD + 0,4×AP dégâts magiques aux ennemis à 3 cases ou moins au début de leur tour.": '바람의 주인 — 타아라브의 아이템 AD가 AP에도 100% 더해집니다. 바람 구슬(첫 Q 전까지는 타아라브 위, 이후 Q로 보낸 칸)은 3칸 이내의 적에게 그 적의 턴 시작 시 0.2×AD + 0.4×AP 마법 피해를 입힙니다.',
    "Commandant — Chaque zone de butin prise donne +1% d'Armure et +1% de RM (maximum 20%).": '지휘관 — 전리품 구역을 하나 가져갈 때마다 방어력 +1%, 마법 저항력 +1%(최대 20%).',
    'Jardin — À la fin de chacun de ses tours, une plante pousse sur la case de Penelope. Un allié blessé qui passe dessus récupère 130 + 0,3×AD + 0,3×AP HP (la plante disparaît). Un ennemi qui passe dessus la détruit mais perd 2 PM.': '정원 — 페넬로페의 턴이 끝날 때마다 그 칸에 식물이 자랍니다. 다친 아군이 지나가면 130 + 0.3×AD + 0.3×AP HP를 회복합니다(식물은 사라짐). 적이 지나가면 식물을 부수지만 이동력 2를 잃습니다.',
    "Rage — Onys n'a pas de mana : sa barre de Rage (0 à 100) gagne 10 points par attaque de base et par sort. Il perd 10 de Rage au début de son tour s'il n'a ni attaqué ni été attaqué depuis son tour précédent.": '분노 — 오니스는 마나가 없습니다 : 분노 바(0~100)가 기본 공격과 스킬마다 10씩 찹니다. 이전 턴 이후 공격하지도 공격받지도 않았다면 턴 시작 시 분노 10을 잃습니다.',
    'Pas énergique — Chaque PM dépensé en se déplaçant rend 10 points de mana à Atrenus.': '마나의 발걸음 — 이동에 쓴 이동력 1마다 아트레누스가 마나 10을 회복합니다.',
    'Case adjacente (direction du bouclier)': '인접한 칸 (방패 방향)',
    'Case à 1 ou 2 cases en ligne droite': '직선 1~2칸 거리의 칸',
    'Bloqué': '막음',
    'Case libre (portée 8, sans ligne de vue)': '빈 칸 (사거리 8, 시야 불필요)',
    'Mur de 3 cases perpendiculaire (ligne droite, portée 3)': '수직 3칸 벽 (직선, 사거리 3)',
    'Zone à gold ou zone de soin (portée infinie)': '골드 구역 또는 회복 구역 (사거리 무제한)',

    // ── Statistiques / historique ──
    'Héros': '영웅',
    'Parties': '게임 수',
    'WR %': '승률 %',
    'Pick %': '픽률 %',
    'Ban %': '밴률 %',
    'Dmg total moy.': '평균 총 피해',
    'Dmg phys. moy.': '평균 물리 피해',
    'Dmg mag. moy.': '평균 마법 피해',
    'Soins moy.': '평균 회복',
    'Boucliers moy.': '평균 보호막',
    'K / D / A moy.': '평균 K / D / A',
    'KDA ratio': 'KDA',
    'Rune': '룬',
    'Item': '아이템',
    'Achats': '구매 수',
    'Sélection %': '선택률 %',
    'Cliquer pour trier': '클릭하여 정렬',
    '🗑 Réinitialiser': '🗑 초기화',
    '📜 Historique des parties': '📜 게임 전적',
    '🗑 Effacer': '🗑 삭제',
    'Aucune partie enregistrée.': '기록된 게임이 없습니다.',
    'Match nul': '무승부',
    'Réinitialiser toutes les statistiques ? Cette action est irréversible.': '모든 통계를 초기화하시겠습니까? 되돌릴 수 없습니다.',
    "Effacer tout l'historique ? Cette action est irréversible.": '모든 전적을 삭제하시겠습니까? 되돌릴 수 없습니다.',
    'Réinitialiser toutes les stats aux valeurs par défaut ?': '모든 능력치를 기본값으로 초기화하시겠습니까?',

    // ── En ligne ──
    'Connexion au serveur…': '서버에 연결 중…',
    'Créer une partie': '게임 만들기',
    'Code de la partie': '게임 코드',
    'Communique ce code à ton adversaire': '이 코드를 상대에게 알려 주세요',
    'Code (ex: AB12CD)': '코드 (예: AB12CD)',
    'Rejoindre': '참가',
    'Connecté au serveur — choisissez une option.': '서버에 연결됨 — 옵션을 선택하세요.',
    "En attente de l'adversaire…": '상대를 기다리는 중…',
    'Tu ne peux pas rejoindre ta propre partie.': '자신이 만든 게임에는 참가할 수 없습니다.',
    'Connecté ! Démarrage du draft…': '연결됨 ! 드래프트를 시작합니다…',
    'Adversaire connecté ! Démarrage…': '상대 연결됨 ! 시작합니다…',
    '🔄 Connexion perdue — reconnexion en cours…': '🔄 연결 끊김 — 다시 연결하는 중…',
    '✅ Reconnecté !': '✅ 다시 연결됨 !',
    '⏳ Adversaire en cours de reconnexion… (30 s)': '⏳ 상대가 다시 연결하는 중… (30초)',
    '✅ Adversaire reconnecté !': '✅ 상대가 다시 연결됨 !',
    "Votre adversaire s'est déconnecté. La partie est terminée.": '상대의 연결이 끊어졌습니다. 게임이 종료되었습니다.',
    'Room introuvable': '방을 찾을 수 없습니다',
    'Room pleine': '방이 가득 찼습니다',
    'Room introuvable ou expirée': '방을 찾을 수 없거나 만료되었습니다',

    // ── Classement en ligne (js/league.js) ──
    'Classement': '순위표',
    '🏆 Classement': '🏆 순위표',
    '👤 Mon profil': '👤 내 프로필',
    'Créer mon profil': '프로필 만들기',
    '✨ Créer mon profil': '✨ 프로필 만들기',
    '👤 Créer mon profil': '👤 프로필 만들기',
    "Pas de compte ni d'e-mail : tu reçois une clé secrète qui te connecte.": '계정도 이메일도 필요 없습니다 : 로그인용 비밀 키를 받습니다.',
    'Pseudo': '닉네임',
    'Pays': '국가',
    'Créer': '만들기',
    "🔑 J'ai déjà une clé": '🔑 이미 키가 있어요',
    'Colle ta clé pour retrouver ton profil sur ce PC.': '키를 붙여 넣어 이 PC에서 프로필을 불러오세요.',
    'Clé': '키',
    'Se connecter': '로그인',
    'Pseudo invalide : 3 à 16 caractères (lettres, chiffres, espace, _ - .)': '닉네임이 올바르지 않습니다 : 3~16자 (문자, 숫자, 공백, _ - .)',
    'Choisis un pays.': '국가를 선택하세요.',
    'Ce pseudo est déjà pris.': '이미 사용 중인 닉네임입니다.',
    'Trop de profils créés depuis cette connexion. Réessaie plus tard.': '이 연결에서 프로필을 너무 많이 만들었습니다. 나중에 다시 시도하세요.',
    'Clé inconnue. Vérifie-la (format AA-XXXX-XXXX-XXXX-XXXX).': '알 수 없는 키입니다. 확인해 주세요 (형식 AA-XXXX-XXXX-XXXX-XXXX).',
    'Serveur injoignable. Réessaie dans un instant.': '서버에 연결할 수 없습니다. 잠시 후 다시 시도하세요.',
    'Serveur injoignable.': '서버에 연결할 수 없습니다.',
    "Serveur injoignable. L'onglet « Ce PC » reste disponible.": '서버에 연결할 수 없습니다. « 이 PC » 탭은 계속 사용할 수 있습니다.',
    'Chargement…': '불러오는 중…',
    'Parties classées': '랭크 게임',
    'Victoires': '승리',
    'Défaites': '패배',
    'Taux de victoire': '승률',
    '🔑 Voir ma clé': '🔑 내 키 보기',
    '↩ Se déconnecter': '↩ 로그아웃',
    '📜 Mes dernières parties': '📜 최근 게임',
    'Se déconnecter ? Garde bien ta clé : sans elle, impossible de retrouver ton profil.': '로그아웃하시겠습니까? 키를 꼭 보관하세요 : 키가 없으면 프로필을 되찾을 수 없습니다.',
    '🎉 Profil créé ! Voici ta clé :': '🎉 프로필 생성 완료 ! 당신의 키 :',
    '📋 Copier': '📋 복사',
    '✅ Copiée': '✅ 복사됨',
    "⚠ Garde-la précieusement (capture d'écran, note…) : c'est ton seul moyen de retrouver ton profil sur un autre PC. Ne la donne à personne.": '⚠ 잘 보관하세요 (스크린샷, 메모…) : 다른 PC에서 프로필을 되찾는 유일한 방법입니다. 아무에게도 알려 주지 마세요.',
    "C'est noté": '확인했어요',
    'Diamant': '다이아몬드',
    'Platine': '플래티넘',
    'Or': '골드',
    'Argent': '실버',
    'Bronze': '브론즈',
    '🌍 Tous les pays': '🌍 모든 국가',
    'joueurs classés': '명 랭크 등록',
    'Joueur': '플레이어',
    'Palier': '티어',
    'V / D': '승 / 패',
    "Personne n'est encore classé : lance une partie classée depuis « Jouer en ligne » !": '아직 랭크된 플레이어가 없습니다 : « 온라인 플레이 »에서 랭크 게임을 시작하세요 !',
    '🏆 Partie classée': '🏆 랭크 게임',
    'Crée ton profil pour jouer en classé et apparaître dans le classement.': '프로필을 만들면 랭크 게임을 하고 순위표에 오를 수 있습니다.',
    "Recherche d'un adversaire…": '상대를 찾는 중…',
    '⚔ Chercher un adversaire': '⚔ 상대 찾기',
    'Profil introuvable : reconnecte-toi avec ta clé.': '프로필을 찾을 수 없습니다 : 키로 다시 로그인하세요.',
    'Impossible de rejoindre la file.': '대기열에 참가할 수 없습니다.',
    'Adversaire trouvé :': '상대 발견 :',
    'Adversaire trouvé ! Démarrage du draft…': '상대 발견 ! 드래프트를 시작합니다…',
    'Partie privée (non classée)': '비공개 게임 (일반)',
    "⏳ Calcul de l'ELO…": '⏳ ELO 계산 중…',
    '⏳ Enregistrement…': '⏳ 저장 중…',
    '💡 Crée un profil pour enregistrer tes parties en ligne': '💡 프로필을 만들면 게임이 온라인에 저장됩니다',
    '✅ Partie enregistrée en ligne': '✅ 게임이 온라인에 저장되었습니다',
    '⚠ Serveur injoignable : partie gardée sur ce PC': '⚠ 서버에 연결할 수 없음 : 이 PC에만 저장됨',
    '⚠ Résultats différents : partie non classée': '⚠ 결과 불일치 : 랭크에 반영되지 않음',
    '🏆 Classée': '🏆 랭크',
    '🌐 En ligne': '🌐 온라인',
    '💻 Local': '💻 로컬',
    '🏳 Abandon': '🏳 기권',
    '⚠ Contestée': '⚠ 결과 불일치',
    'Invité': '게스트',
    'gagne': '승리',
    '🌍 Tout le monde': '🌍 전체',
    '👤 Mes parties': '👤 내 게임',
    '💻 Ce PC': '💻 이 PC',
    'parties enregistrées en ligne': '판 (온라인 기록)',
    'parties sur ce PC': '판 (이 PC)',
    // Boutique : objets recommandés
    '⭐ Recommandé': '⭐ 추천',
    'Pas encore de partie enregistrée avec ce héros : les recommandations apparaîtront après quelques parties.': '이 영웅으로 기록된 게임이 아직 없습니다 : 몇 판 후에 추천이 표시됩니다.',
    '⭐ Les objets les plus joués et les plus gagnants avec ce héros': '⭐ 이 영웅으로 가장 많이 쓰이고 가장 많이 이긴 아이템',
    'parties récentes': '최근 게임',
    '🎯 = taux de pick': '🎯 = 선택률',
    '🏆 = taux de victoire': '🏆 = 승률',
    'Taux de pick': '선택률',
    'Objets': '아이템',
    // ── Appli de bureau (js/desktop.js, desktop/main.js) ──
    'Jouer avec un ami': '친구와 플레이',
    "Un joueur héberge la partie, l'autre le rejoint avec le lien. Ensuite, l'hôte crée une partie privée et donne le code.":
      '한 명이 게임을 호스팅하고, 다른 한 명은 링크로 참가합니다. 그다음 호스트가 비공개 게임을 만들고 코드를 알려줍니다.',
    'Héberger une partie': '게임 호스팅',
    'Rejoindre un ami': '친구에게 참가',
    'Lien de ton ami (ex : xxx.trycloudflare.com)': '친구의 링크 (예: xxx.trycloudflare.com)',
    "Tu héberges. Envoie ce lien à ton ami (dans l'appli : « Rejoindre un ami »), puis crée une partie privée ci-dessous et donne-lui le code. Garde l'appli ouverte.":
      '호스팅 중입니다. 이 링크를 친구에게 보내고 (앱에서 « 친구에게 참가 »), 아래에서 비공개 게임을 만든 뒤 코드를 알려주세요. 앱을 닫지 마세요.',
    "Arrêter l'hébergement": '호스팅 중지',
    'Connecté au serveur de ton ami. Entre le code de sa partie ci-dessous.': '친구의 서버에 연결되었습니다. 아래에 친구의 게임 코드를 입력하세요.',
    'Quitter ce serveur': '이 서버 나가기',
    'Copier': '복사',
    'Copié !': '복사됨 !',
    'lien Internet': '인터넷 링크',
    'réseau local': '로컬 네트워크',
    'Création du lien Internet… (quelques secondes)': '인터넷 링크 생성 중… (몇 초)',
    'Nouvelle version disponible :': '새 버전 사용 가능 :',
    'Téléchargement de la mise à jour…': '업데이트 다운로드 중…',
    'Mise à jour prête :': '업데이트 준비 완료 :',
    'Télécharger': '다운로드',
    'Redémarrer et installer': '재시작 후 설치',
    'Plus tard': '나중에',
    'Appliquer': '적용',
    'Muet — sorts bloqués': '침묵 — 스킬 봉쇄',
    'Adresse invalide.': '잘못된 주소입니다.',
    "C'est ton propre serveur.": '내 서버입니다.',
  });

  ko.patterns.push(
    // ── Appli de bureau (desktop/main.js) ──
    ["Impossible de joindre {0}. Vérifie l'adresse et que ton ami héberge toujours.", '{0}에 연결할 수 없습니다. 주소와 친구가 아직 호스팅 중인지 확인하세요.'],
    ['Connexion impossible au serveur {0} ({1}).', '서버 {0}에 연결할 수 없습니다 ({1}).'],
    // ── Pastilles (1.6.3) ──
    ["Charges de Quackshot ×{0:n} — Chasse à l'épuisement : −2 PM dès 8, immobilisé dès 16",
      '꽥샷 스택 ×{0} — 소모 사냥 : 8 이상 이동력 −2, 16 이상 속박'],
    // ── Draft ──
    ['Joueur {0:n} — Bannissement {1:n}/{2:n}', '플레이어 {0} — 밴 {1}/{2}'],
    ['Joueur {0:n} — Sélection {1:n}/5', '플레이어 {0} — 선택 {1}/5'],
    ['Joueur {0:n}', '플레이어 {0}'],
    ['Joueur {0:n} 🏆', '플레이어 {0} 🏆'],
    ['J{0:n}', '{0}P'],
    ['J{0:n} : {1}g', '{0}P : {1}g'],
    ['{0} — J{1:n}', '{0} — {1}P'],

    // ── Barre de jeu ──
    ['Tour {0:n} — Joueur {1:n} — {2}', '{0}턴 — 플레이어 {1} — {2}'],
    ['Tour {0:n}', '{0}턴'],
    ['Actions: {0:n}/{1:n} |', '행동: {0}/{1} |'],
    ['Actions: {0:n}/{1:n} | PM: {2:n}', '행동: {0}/{1} | 이동력: {2}'],
    ['👟 PM : {0:n}', '👟 이동력 : {0}'],
    ['Bouclier : {0}', '보호막 : {0}'],
    ['Bouclier : {0:n} HP', '보호막 : {0} HP'],
    ['Bouclier magique : {0}', '마법 보호막 : {0}'],
    ['Rage : {0}', '분노 : {0}'],
    ['Harponné par {0}', '{0}의 비단 창 표식'],
    ['Étourdi ({0:n}t)', '기절 ({0}턴)'],
    ['Ralenti −{0:n} PM ({1:n}t)', '둔화 이동력 −{0} ({1}턴)'],
    ['Hémorragie soins −50% ({0:n}t)', '출혈 회복 −50% ({0}턴)'],
    ['Malédiction portée −3 ({0:n}t)', '저주 사거리 −3 ({0}턴)'],
    ['Muet — sorts bloqués ({0:n}t)', '침묵 — 스킬 봉쇄 ({0}턴)'],
    ['{0} −{1:n}/tour ({2:n}t)', '{0} −{1}/턴 ({2}턴)'],
    ['Immobilisé ({0:n}t)', '속박 ({0}턴)'],
    ['Bouclier {0:n} HP ({1:n}t)', '보호막 {0} HP ({1}턴)'],
    ['Bouclier {0:n} HP', '보호막 {0} HP'],
    ['Bouclier magique {0:n} HP', '마법 보호막 {0} HP'],
    ['Bouclier Dague {0:n} HP', '단검 보호막 {0} HP'],
    ['Bouclier Ensanglanté {0:n} HP', '피의 보호막 {0} HP'],
    ['Bouclier Anti-Mage {0:n} HP', '반마법 보호막 {0} HP'],
    ['Lame Électrique : énergie {0:n}%', '전격의 칼날 : 에너지 {0}%'],
    ['Canon de Feu : énergie {0:n}%', '불의 대포 : 에너지 {0}%'],
    ['Canon de Feu : attaque chargée (+2 PO)', '불의 대포 : 충전된 공격 (사거리 +2)'],
    ['Invincible ({0:n}t)', '무적 ({0}턴)'],
    ['+{0:n} PM prochain tour', '다음 턴 이동력 +{0}'],
    ['Prochain AA +{0}', '다음 기본 공격 +{0}'],
    ['Protection Divine CD {0:n}t', '신성한 보호 쿨다운 {0}턴'],
    ['{0} ({1:n}t)', '{0} ({1}턴)'],
    ['Loup — {0:n}/{1:n} PV · {2:n}/{3:n} PM', '늑대 — HP {0}/{1} · 이동력 {2}/{3}'],
    ['🐺{0:n}PM', '🐺 이동력 {0}'],
    ['⏬ −{0:n} CD', '⏬ 쿨다운 −{0}'],

    // ── Boutique ──
    ['Vendre {0:n}g', '판매 {0}g'],
    ['Tier {0:n}', '{0}티어'],
    ['Acheter {0}', '{0} 구매'],
    ['⚒ Forger — {0:n}g', '⚒ 제작 — {0}g'],
    ['Acheter — {0:n}g', '구매 — {0}g'],
    ['Coût total : {0:n}g', '총 비용 : {0}g'],

    // ── Infobulle des sorts ──
    ['En recharge : {0:n} tour{1:s}', '재사용 대기 : {0}턴'],
    ['{0} dégâts physiques', '{0} 물리 피해'],
    ['{0} dégâts magiques', '{0} 마법 피해'],
    ['{0} dégâts bruts', '{0} 고정 피해'],
    ['{0} dégâts', '{0} 피해'],
    ['Avant résistance : {0:n} dégâts', '저항 적용 전 : {0} 피해'],
    ['Soigne {0}', '회복 {0}'],
    ['Total : {0:n} PV', '합계 : {0} HP'],
    ['Bouclier {0}', '보호막 {0}'],
    ['Total : {0:n} bouclier', '합계 : 보호막 {0}'],
    ['{0:n} mana · Portée {1:n} · CD {2:n} tour{3:s}', '마나 {0} · 사거리 {1} · 쿨다운 {2}턴'],
    ['{0:n} mana · Portée {1:n} · CD', '마나 {0} · 사거리 {1} · 쿨다운'],
    ['{0:n} tour{1:s}', '{0}턴'],

    // ── Fin de partie / historique ──
    ['Joueur {0:n} remporte la partie !', '플레이어 {0} 승리 !'],
    ['{0} remporte la partie !', '{0} 승리 !'],
    ['{0} gagne', '{0} 승리'],
    ['Durée : {0:n} tour{1:s}', '진행 시간 : {0}턴'],

    // ── Infos générales ──
    ['{0:n}/tour', '{0}/턴'],
    ['Portée {0:n}', '사거리 {0}'],
    ['{0:n} héros', '영웅 {0}명'],
    ['{0:n} objets', '아이템 {0}개'],
    ['Coût {0:n} mana', '마나 {0}'],
    ['CD {0:n} tour{1:s}', '쿨다운 {0}턴'],
    ['Ralentit la cible (−{0:n} PM pendant {1:n} tour{2:s})', '대상 둔화 ({1}턴 동안 이동력 −{0})'],
    ['Étourdit les cibles ({0:n} tour{1:s})', '대상 기절 ({0}턴)'],
    ['Bouclier de {0:n}', '보호막 {0}'],
    ['Hémorragie (soins −50% pendant {0:n} tour{1:s})', '출혈 ({0}턴 동안 회복 −50%)'],
    ['Malédiction (portée sorts −3 pendant {0:n} tour{1:s})', '저주 ({0}턴 동안 스킬 사거리 −3)'],
    ['{0} dégâts Physique', '{0} 물리 피해'],
    ['{0} dégâts Magique', '{0} 마법 피해'],
    ['Composants : {0}', '재료 : {0}'],
    ['{0:n}g (forge : +{1:n}g)', '{0}g (제작 : +{1}g)'],
  );

  // ── Règles du jeu (traduction fidèle du texte français) ──
  ko.html['rules-body'] = `
        <div class="rules-intro">
          <p class="rules-lead">몇 분 만에 게임 방법을 알아보세요.</p>
          <div class="rules-keys">
            <div class="rules-key"><span class="rk-ico">🎯</span><b>5대5</b><span>적 영웅 5명을 모두 처치</span></div>
            <div class="rules-key"><span class="rk-ico">⏱</span><b>120초</b><span>영웅 턴당</span></div>
            <div class="rules-key"><span class="rk-ico">👟</span><b>이동력 1 · 2</b><span>직선 · 대각선</span></div>
            <div class="rules-key"><span class="rk-ico">💰</span><b>200g</b><span>턴마다, 처치마다</span></div>
            <div class="rules-key"><span class="rk-ico">🛒</span><b>먼저 구매</b><span>첫 행동 후 상점 잠김</span></div>
            <div class="rules-key"><span class="rk-ico">🏁</span><b>100턴</b><span>이후 무승부</span></div>
          </div>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">🎯 목표</h2>
          <p>적 영웅을 모두 처치하면 승리합니다. <strong>100턴</strong>이 지나도록 어느 팀도 성공하지 못하면 <strong>무승부</strong>로 끝납니다.</p>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">⚔ 드래프트 단계</h2>
          <ul>
            <li><strong>밴 :</strong> 두 플레이어가 번갈아 가며 영웅을 3명씩 밴합니다(1P부터). 밴된 영웅은 선택할 수 없습니다.</li>
            <li><strong>픽 :</strong> 플레이어는 1-2-2-2-2-1 순서로 영웅을 고릅니다(각자 5명).</li>
            <li>게임 내 행동 순서는 역할을 따릅니다 : <strong>솔로 → 로머 → 메이지 → 딜러 → 서포터</strong>.</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">🔄 턴 진행</h2>
          <ul>
            <li>각 영웅은 역할 순서에 따라 자기 차례에 행동합니다.</li>
            <li>영웅의 턴은 <strong>120초</strong>입니다. 시간이 다 되면 자동으로 턴이 넘어갑니다.</li>
            <li>턴이 시작되면 영웅의 상점이 자동으로 열립니다.</li>
            <li>영웅은 자기 턴에 <strong>이동</strong>, <strong>공격</strong>, <strong>스킬 사용</strong>, <strong>아이템 구매</strong>를 할 수 있습니다.</li>
            <li>이동이나 전투 행동을 한 뒤에는 아이템을 살 수 없습니다.</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">🏃 이동 (이동력)</h2>
          <ul>
            <li>각 영웅은 턴마다 일정한 <strong>이동력</strong>을 가집니다.</li>
            <li><strong>상하좌우</strong> 이동 : <strong>이동력 1</strong> 소모.</li>
            <li><strong>대각선</strong> 이동 : <strong>이동력 2</strong> 소모.</li>
            <li>벽과 다른 영웅이 있는 칸은 지나갈 수 없습니다.</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">⚔ 전투</h2>
          <ul>
            <li><strong>기본 공격 :</strong> 사거리는 영웅의 <strong>사거리(PO)</strong>와 같습니다(대부분 1칸, 대각선 포함). <strong>AD의 25%</strong>만큼 물리 피해를 입히며, 대상의 방어력만큼 감소합니다. 치명타는 이 피해를 몇 배로 늘립니다.</li>
            <li><strong>스킬 :</strong> 영웅마다 고유한 스킬이 있습니다. 피해(AP 또는 AD)를 주는 스킬도 있고, 회복·이동·효과 부여 스킬도 있습니다.</li>
            <li><strong>생명력 흡수 :</strong> 입힌 물리 피해의 일정 비율만큼 HP를 회복합니다.</li>
            <li>적을 처치하면 마지막 일격을 가한 영웅이 <strong>200g</strong>을 얻습니다.</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">💰 경제</h2>
          <ul>
            <li><strong>기본 골드 :</strong> 전체 턴이 끝날 때마다 모든 영웅이 <strong>200g</strong>을 받습니다.</li>
            <li><strong>점령 구역 (북 / 중앙 / 남) :</strong> 턴이 끝날 때 각 구역은 <strong>500g</strong>을 주며, 그 구역이나 그 라인의 회복 구역에서 턴을 마친 영웅들이 나누어 받습니다. 가중치 분배 : <strong>구역 중앙 ×1.4</strong>(더 밝은 칸), 양옆 ×1.2, 회복 구역 ×1. <strong>로머는 자기 몫의 1/3만</strong> 받습니다. <strong>서포터는 분배에 포함되지 않으며</strong> 구역에서 골드를 얻지 못합니다.</li>
            <li><strong>회복 구역 :</strong> 각 라인 끝, 양쪽에 4×4 구역이 있습니다. <strong>자기 팀</strong> 회복 구역에서 턴을 마친 영웅은 재사용 대기시간 없이 잃은 HP의 일정 비율을 회복합니다 : 1턴에 <strong>30%</strong>, 이후 <strong>매 턴 1%씩 감소</strong>하여 0%(31턴)가 됩니다. 또한 매 턴 <strong>잃은 마나의 20%</strong>를 회복하며, 이 수치는 줄어들지 않습니다. 구역의 색은 회복 효율에 따라 바뀌고(초록 → 주황, 중앙에 비율 표시) 회복이 0%가 되어도 마나 때문에 계속 표시됩니다. 적은 들어갈 수 있지만 회복되지 않습니다.</li>
            <li><strong>전리품 칸 (로머 전용) :</strong> 특별한 칸 8개가 맵의 <strong>양쪽에 4개씩</strong> 있습니다(게임 시작 시 좌우 대칭으로 배치). 로머가 그 위를 밟으면 <strong>250g</strong>을 얻고, 칸은 즉시 <strong>같은 쪽</strong>에서 로머로부터 5칸 이상 떨어진 곳에 다시 나타납니다.</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">🛒 상점과 아이템</h2>
          <ul>
            <li>상점은 분류별로 정리되어 있습니다 : <strong>시작 아이템, 신발, AD, AP, HP, 방어력 / 마법 저항력, 마나, 유틸리티, 치명타, 다중 공격</strong>.</li>
            <li><strong>1티어 (시작 아이템)</strong>은 바로 구매할 수 있습니다. 영웅은 <strong>시작 아이템을 하나만</strong> 가질 수 있습니다.</li>
            <li><strong>2·3티어</strong> 아이템은 재료를 가지고 있으면 <strong>제작</strong>할 수 있고, 없으면 전체 비용으로 바로 구매합니다.</li>
            <li>아이템 능력치는 구매하는 <strong>즉시</strong> 적용됩니다.</li>
            <li>일부 아이템은 특정 역할 전용입니다 (예 : <em>유령의 낫</em> → 서포터 전용).</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">🧩 역할</h2>
          <ul>
            <li><strong>솔로 :</strong> 홀로 라인을 맡는 튼튼한 영웅, 1대1 전투에 강합니다.</li>
            <li><strong>로머 :</strong> 맵을 돌아다니며 자원을 모으는 기동형 영웅. 점령 구역 수입이 줄어듭니다.</li>
            <li><strong>메이지 :</strong> 강력한 주문력(AP)을 가진 마법사.</li>
            <li><strong>딜러 :</strong> 높은 물리 피해(AD), 약하지만 매우 공격적입니다.</li>
            <li><strong>서포터 :</strong> 치유와 보호를 맡습니다. 서포터 전용 아이템을 착용할 수 있습니다. 점령 구역에서 골드를 얻지 못합니다.</li>
          </ul>
        </div>

        <div class="rules-section">
          <h2 class="rules-section-title">📊 능력치</h2>
          <ul>
            <li><strong>HP :</strong> 체력. 0이 되면 영웅이 처치됩니다.</li>
            <li><strong>마나 :</strong> 스킬 사용에 필요한 자원.</li>
            <li><strong>AD :</strong> 물리 공격력.</li>
            <li><strong>AP :</strong> 주문력, 스킬을 강화합니다.</li>
            <li><strong>방어력 :</strong> 받는 물리 피해를 줄입니다(% 값). 최대 80%. 방어력이 (관통으로) 음수가 되면 받는 피해가 증가합니다 : 배율 = 1 + (−방어력)^1.3 / 100 (예 : −10% → ×1.1995, −20% → ×1.338).</li>
            <li><strong>마법 저항력 :</strong> 받는 마법 피해를 줄입니다(% 값). 최대 80%. 음수가 되면 같은 초과 관통 규칙이 적용됩니다.</li>
            <li><strong>생명력 흡수 :</strong> 입힌 물리 피해 중 HP로 회복하는 비율(%).</li>
            <li><strong>마나 재생 :</strong> 턴마다 회복하는 마나.</li>
          </ul>
        </div>
`;
})();
