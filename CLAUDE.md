# Ancients Arena — notes pour Claude

MOBA sur plateau (5v5, 30×30, tour par tour) en JS vanilla + serveur Node/Express/Socket.io.
Chantier en cours : **IA compétitive (planificateur → MCTS PUCT → self-play AlphaZero)**, menée
phase par phase. À la fin de chaque phase : tests verts, commit, résumé avec métriques, puis
**attendre la validation de l'utilisateur**. Ne **jamais** modifier les règles du jeu sans demander.

## Lancer

| Quoi | Commande |
|---|---|
| Jeu (local + online) | `npm start` → http://localhost:3000 |
| Tests | `npm test` (node:test, fichiers `tests/*.test.js`) |

## Architecture actuelle

| Rôle | Fichiers |
|---|---|
| Règles + état | `js/game.js` — classe unique `GameState` (draft, tours, déplacement, attaques, sorts, dégâts, shop, fin de partie, `serialize()`/`applySerializedState()`) |
| Données | `js/heroes.js` (`HERO_TYPES`, 50 héros), `js/equipment.js` (`EQUIPMENT`), `js/runes.js` (`RUNES`), `js/editor.js` (surcharges localStorage appliquées au démarrage) |
| Rendu / UI | `js/renderer.js` (canvas, draft, shop), `js/input.js`, `js/main.js` (menus, écrans), `index.html`, `style.css` |
| Online | `server.js` (rooms Socket.io, l'hôte fait autorité et diffuse `serialize()`), `js/online.js` |
| Stats joueur | `js/stats.js` — `Stats` (winrates héros/objets/runes, KDA) + `MatchHistory` |

Couplages à casser en Phase 1 (moteur headless) : `game.js` appelle `window.renderer`,
`Stats.*`, `MatchHistory`, un timer `setInterval`, `addLog` partout ; 13 appels `Math.random()`
non seedés ; Dijkstra avec tri du tableau à chaque pop et clés string.

## Règles (lues dans le code — référence pour le moteur)

- **Draft** : 4 bans alternés (J1 d'abord, 1 par rôle max), picks 1-2-2-2-2-1, 1 héros par rôle
  (Solo, Roam, Mage, DPT, Support), rune choisie au pick.
- **Ordre** : tour global = 10 tours de héros alternés par rôle (J1 Solo, J2 Solo, J1 Roam…).
  Héros mort ou étourdi → sauté.
- **Ressources par tour** : PM (3-5), max 30 actions, 1 attaque de base (+bonus), chaque sort
  1×/tour (sauf `maxUsesPerTurn`), coût en mana, cooldown en tours globaux. Pas de PA.
- **Déplacement** : Dijkstra 8 directions, orthogonal 1 PM, diagonal 2 PM ; héros et pièges
  ennemis bloquants ; **pas de tacle** ; plusieurs déplacements possibles dans le tour.
- **Portée** : Manhattan ; ligne de vue bloquée par les murs ; certains sorts en ligne seulement.
- **Dégâts** : base + ratios AD/AP, réduction `1 − rés/100` (rés ≤ 80, négative = amplification),
  pénétrations fixes/% ; dégâts bruts, boucliers, vol de vie, DoT, hémorragie, exécution 5 %.
- **Aléatoire** : critiques des AA (×3,5 / ×4,5), placements (brown spots, batteries, arbres),
  déplacements forcés (amour fou, poussées), ids des loups. Pas de fourchette de dégâts.
- **Économie** : 500 g départ ; +200 g/tour global ; +200 g/kill ; zones de gold N 500 / C 500 /
  **S 700**, partagées entre tous les présents (deux équipes), Roam ⅓ de sa part, selon la
  position en fin de tour du héros ; zones de soin près des spawns.
- **Shop** : achat **seulement avant toute action du tour**, partout ; 6 slots, 1 bottes,
  1 starter ; recettes avec composants ; revente.
- **Mort définitive** (pas de respawn). **Victoire** : éliminer les 5 ennemis.
- **Information cachée** : aucune.

## Décisions prises

- 2026-11-14 (Phase 0) : ancienne IA entièrement supprimée (`js/bot.js`, `js/nn.js`, `sim/`,
  `simulations.html`, `data/`, routes `/api/simulations*` et `/api/nn*`, bouton « Jouer vs Bot »).
  `Stats` réduit aux tables affichées ; purge unique de `arena_stats_v1` (flag
  `arena_stats_purged_old_ai_v1`). Historique git non réécrit (simple `git rm` du snapshot LFS).
- **Tour 100 = match nul** (règle conservée telle quelle, choix de simplification).
- **Les 18 héros génériques** (sans kit perso : solo_8-10, roam_7-10, mage_8-10, dpt_7-10,
  support_7-10 — noms « Solo 8 »…) restent draftables par les humains mais **ne doivent pas être
  draftés par l'IA**. 32 héros jouables par l'IA.

## Avancement

- [x] Phase 0 — audit + suppression de l'ancienne IA
- [ ] Phase 1 — moteur headless `engine/`
- [ ] Phase 2 — bots de référence + arène Elo
- [ ] Phase 3 — planificateur de tour + évaluation
- [ ] Phase 4 — MCTS PUCT
- [ ] Phase 5 — self-play AlphaZero
- [ ] Phase 6 — Labo IA
