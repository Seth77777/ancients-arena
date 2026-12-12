# Ancients Arena — notes pour Claude

MOBA sur plateau (5v5, 30×30, tour par tour) en JS vanilla + serveur Node/Express/Socket.io.
Chantier en cours : **IA compétitive (planificateur → MCTS PUCT → self-play AlphaZero)**, menée
phase par phase. À la fin de chaque phase : tests verts, commit, résumé avec métriques, puis
**attendre la validation de l'utilisateur**. Ne **jamais** modifier les règles du jeu sans demander.
Code commenté en français.

## Lancer

| Quoi | Commande |
|---|---|
| Jeu (local + online) | `npm start` → http://localhost:3000 |
| Tous les tests (~2 min) | `npm test` (node:test : `tests/*.test.js`, `tests/*.test.mjs`) |
| Lint (identifiants non déclarés) | `npm run lint` |
| Benchmark du moteur | `npm run bench` (ou `node tools/bench.js [secondes]`) |
| Parties aléatoires | `node tools/random-game.js [n] [graine]` |
| **Arène** (bot A contre bot B) | `node tools/arena.js greedy random --games 200 [--workers N] [--seed 1] [--time ms] [--out arena]` |
| Classement Elo actuel | `arena/ratings.json` (recalculé à chaque arène à partir de `arena/results.json`) |
| Diagnostics | `tools/cast-rejections.js` (taux de refus des sorts), `tools/check-aliasing.js`, `tools/debug-side-effects.js`, `tools/profile-trusted.js` + `tools/prof-summary.js <dossier .cpuprofile>` |

Le test d'interface (`tests/ui.test.mjs`) pilote Chrome/Edge en headless via `puppeteer-core`
(aucun navigateur téléchargé ; ignoré si aucun n'est installé).

## Architecture

```
engine/                 MOTEUR — modules ES, aucune dépendance au rendu (Node + navigateur)
  package.json          { "type": "module" } (le reste du projet reste en CommonJS)
  game-state.js         règles + état (ex js/game.js) : classe GameState, constantes, carte
  api.js                API de recherche ajoutée au prototype (clone, legalActions, apply...)
  actions.js            macro-actions : génération (legalActions) et application (applyAction)
  clone.js              clone profond rapide, restauration d'instantané, diagnostic d'aliasing
  hash.js               hash Zobrist 53 bits
  rng.js                RNG à graine (mulberry32, état = 1 entier)
  replay.js             newGame / toReplay / fromReplay (format JSON)
  index.js              point d'entrée (tout ré-exporté)
  browser.js            pont navigateur : expose le moteur en globals pour l'UI
  data/                 heroes.js (HERO_TYPES), equipment.js (EQUIPMENT), runes.js (RUNES)
js/                     INTERFACE (scripts classiques en `defer`, chargés après engine/browser.js)
  renderer.js, input.js, main.js, editor.js, online.js, stats.js (Stats + MatchHistory)
server.js               Express (fichiers statiques) + rooms Socket.io (l'hôte fait autorité)
ai/                     IA — modules ES (Node + navigateur), ne dépend que d'engine/
  bot.js                classe Bot (interface chooseAction), outils communs (draft aléatoire...)
  bots/random-bot.js    RandomBot
  bots/greedy-bot.js    GreedyBot (heuristique une-décision-à-la-fois, paramétrable)
  registry.js           nom → bot ; spécification "nom:cle=valeur,..." (ex. "greedy:killBonus=800")
  match.js              playMatch(bots, { seed, timeBudgetMs }) → vainqueur + replay
  elo.js                table des résultats, classement Elo (Bradley-Terry), intervalle de Wilson
arena/                  results.json + ratings.json (versionnés) ; replays/ (ignoré par git)
tools/                  scripts Node (ESM) : arène (+ worker), bench, parties aléatoires, diagnostics
tests/                  tests ; tests/fixtures/legacy/ = copie FIGÉE de l'ancien js/game.js + données
```

Une seule implémentation des règles : `engine/game-state.js`, utilisée par l'UI (via
`engine/browser.js`, qui expose les mêmes noms globaux qu'avant : `GameState`, `HERO_TYPES`,
`isWall`...) et par Node. L'UI se branche par deux crochets (voir `js/main.js`) :
- `game.ui` : `{ refresh, openShop, closeShop, updateTimer, appendLog, showGameOver, saveMatch, onTimeout? }`.
  Sans `ui` (simulation) : pas de timer de tour, pas de rendu.
- `game.stats` : collecteur de statistiques (`Stats`), `NULL_STATS` (no-op) par défaut.

### API du moteur (Node : `import { newGame, ... } from './engine/index.js'`)

```js
const g = newGame({ seed: 42, log: false, setup: null });   // setup = { teams:[[...],[...]], runes } pour sauter le draft
g.legalActions({ strict: false, excludeGeneric: false });  // actions jouables
g.apply(action, { trusted: false, undoable: false });       // → true si acceptée (sinon état inchangé)
g.undo(); g.clone(); g.hash();
g.isTerminal(); g.winner();          // 0 | 1 | null (nul ou en cours)
g.currentPlayer(); g.currentUnit();  // joueur 0/1 (draft compris) ; héros dont c'est le tour
toReplay(g, meta) / fromReplay(json, { upTo })
```

Actions (objets JSON) : `BAN {hero}`, `PICK {hero, rune}`, `BUY {item}`, `SELL {item}`,
`MOVE_TO {x,y}` (chemin calculé), `ATTACK {target}`, `CAST {spell, target? | x,y, dx?,dy?}`,
`WOLF_MOVE {wolf, x,y}`, `END_TURN`. `legalActions()` renvoie toujours `END_TURN` en premier en jeu.

Replay : `{ format: "ancients-arena-replay", version: 1, seed, setup, actions, result, meta }`.

## Décisions prises

- **Phase 0 (2026-11-14)** : ancienne IA entièrement supprimée (`js/bot.js`, `js/nn.js`, `sim/`,
  `simulations.html`, `data/`, routes `/api/simulations*` et `/api/nn*`, bouton « Jouer vs Bot »).
  `Stats` réduit aux tables affichées ; purge unique de `arena_stats_v1`. Historique git non réécrit.
  `D:\AncientsArena-Simulations` (313 Mo) conservé à la demande de l'utilisateur.
- **Tour 100 = match nul** (règle conservée).
- **Les 15 héros génériques** (sans kit perso : solo_9-10, roam_7-10, mage_8-10, dpt_8-10,
  support_8-10) restent draftables par les humains, **jamais par l'IA** :
  `legalActions({ excludeGeneric: true })`, `isGenericHero(id)`. 35 héros jouables par l'IA.
- **Phase 1 — moteur headless** :
  - Modules ES ; dans le navigateur, `engine/browser.js` en `<script type="module">` puis les
    scripts UI en `defer` (exécutés dans l'ordre du document, après le module).
  - `Math.random` → `this.rng` (13 appels, remplacés 1 pour 1 : même nombre de tirages, ce qui
    permet la comparaison exacte avec l'ancien code). Le champ `winner` devient `winnerIdx`
    (`winner()` est une méthode ; la clé `winner` reste dans `serialize()` pour l'online).
  - Changements de code **sans effet sur les règles** (tous vérifiés contre l'ancien code par les
    tests) : `isWall`/`inZone` sur grilles précalculées ; `_dijkstraPath` et
    `getReachableCells` réécrits (algorithme de Dial, sans chaînes ni tri ; `getReachableCells`
    ne renvoie plus de doublons) ; `_rangeCells` limité au carré englobant ;
    `delete hero._skjerPassiveFired` → `= undefined` (garde les objets héros en mode rapide V8) ;
    sorts des héros et `ZONES` gelés (`Object.freeze`) pour être partagés entre clones.
  - **Coups pseudo-légaux** (comme aux échecs) : `castSpell` a >100 conditions d'échec internes.
    `legalActions()` génère les cibles que l'UI propose, avec pré-filtres exacts (« aucune cible
    dans la zone ») et fusion des coups équivalents (cône/ligne : une action par direction) ;
    ~1,6 % des actions générées sont encore refusées. `strict: true` filtre par essai sur clone.
  - **`apply()` est atomique** : un sort refusé ne laisse aucune trace (instantané + restauration).
    Nécessaire car l'ancien code a au moins un sort refusé avec effet (voir « Particularités »).
    `apply(a, { trusted: true })` saute l'instantané : à utiliser sur des clones jetables (la
    recherche applique chaque coup sur le clone qui devient l'état enfant).
  - Légalité du shop = ce que l'UI permet : achat/vente seulement tant qu'aucune action n'a été
    faite dans le tour (`canBuy`) ; formes transformées (`notBuyable`) exclues ; PICK exige une rune.
  - Clone : seuls les héros sont des objets partagés dans l'état (vérifié par test d'aliasing) ;
    le clone ne garde une table de correspondance que pour eux.
  - Hash Zobrist : clés pseudo-aléatoires dérivées de (champ, valeur) par mélange murmur3,
    combinaison commutative (indépendante de l'ordre des clés), calcul à la demande. Ignore
    journal, RNG, timer, sélections d'interface.
  - Les surcharges de l'éditeur (localStorage du navigateur) ne s'appliquent PAS au moteur Node :
    l'IA s'entraîne sur les données de `engine/data/`.

### Bots et arène (Phase 2)

- Interface : `bot.chooseAction(state, { timeBudgetMs })` → action acceptée par `state.apply()`.
  Le bot ne modifie jamais `state` (il clone). `bot.newGame(seed)` en début de partie. Le bot
  joue aussi le draft ; les bots n'y prennent jamais de héros génériques.
- Bots de référence : draft **aléatoire commun** (pour comparer le jeu, pas le draft).
  - `random` : action jouable au hasard, END_TURN avec proba 0,15.
  - `greedy` : (1) achète l'objet le plus cher abordable ; (2) meilleure attaque/sort évalué
    sur clone (dégâts pondérés vers la cible la plus faible, kill +500, soins/boucliers alliés) ;
    (3) se rapproche pour mettre la cible la plus faible à portée ; (4) chasse l'ennemi le plus
    faible s'il est à ≤ 12 cases (ou dès le tour 25), sinon finit dans la zone de gold la plus
    rentable ; PV < 30 % → zone de soin.
- Arène : parties 2k et 2k+1 = même graine, camps inversés. Un nul = ½ point. Toute partie est
  sauvegardée en replay (`arena/replays/<run>/game-XXXXX.json` + `index.json`) ; une partie qui
  plante est isolée (`crash-XXXXX.json` avec la pile d'appels et le replay jusqu'à l'erreur).
- Elo : maximum de vraisemblance (Bradley-Terry) sur TOUTES les parties enregistrées, a priori
  d'un nul virtuel par paire, ancre `random` = 1000. Un bot contre lui-même n'est pas compté.
- **Avantage du premier joueur** : en miroir greedy-greedy, J1 gagne 42 parties décisives sur 60
  (≈ 70 %). Toujours alterner les camps (gating Phase 5 compris).

- Arène `--setup` (« miroir ») : compositions tirées de la graine, sans draft ; les deux bots
  jouent chacun les deux équipes d'une paire. À utiliser pour mesurer la qualité de JEU (la
  variance due au draft aléatoire est énorme : ±25 points de score d'une graine à l'autre).
- `node tools/compare.js <adversaire> <variante1> <variante2>... [--games 40] [--seed] [--time]`
  compare des variantes en miroir (spécifications du registre, ex. `planner:threatScale=1.5`).

### Planificateur de tour (Phase 3)

- `ai/eval/threat.js` — carte de menace : par ennemi, distance de marche (Dial, murs) +
  attaques dispo au prochain tour (recharge selon l'ordre de jeu, mana) avec les vrais dégâts
  du moteur (`_calcSpellDmg`, `_reduceDmg`) ; case menacée si distance ≤ PM + portée. LoS
  ignorée (prudent). Calibrée par `tools/check-threat.js` (menace prédite vs PV réellement perdus).
- `ai/eval/evaluate.js` + **`ai/config/eval-weights.json`** (tous les poids) — évaluation de
  fin de tour : PV (concave, exposant 0,6 → concentration du feu), héros vivants, or + objets,
  zones de gold, soin de zone anticipé (appliqué à END_TURN), perte attendue sous la menace
  (courbe calée : PV perdus ≈ 0,22·r, P(mort) ≈ 0,3·(r−1)), potentiel offensif symétrique,
  potentiels d'approche des zones et de chasse (corrigent l'horizon d'un seul tour), poids
  qui évoluent avec le tour (or de moins en moins utile, chasse croissante).
- `ai/planner/turn-planner.js` — beam search sur le tour du héros courant : élagage des
  destinations (cases d'attaque / zones / moins menacées / près des alliés / vers la cible la
  plus faible / soin), sorts sur case seulement près d'une cible pertinente, 2 meilleurs achats ;
  fusion des états identiques (`turnSignature`, la 1re occurrence = plan le plus court) ;
  évaluation « si je termine ici » à chaque nœud ; RNG du clone re-tiré (aucune lecture des
  critiques futurs) ; budget de temps.
- `ai/bots/planner-bot.js` — joue le plan action par action, replanifie si l'état réel s'écarte
  de la prévision (critique, effet aléatoire). Options à plat : `beamWidth`, `maxDepth`,
  `timeBudgetMs`, `moves*`, et tout poids de `eval-weights.json` (ex. `planner:huntWeight=0.8`).
- `ai/eval/items.js` — **conseiller d'achat** (idée de l'utilisateur : les nuls venaient de
  builds inadaptés). Chaque achat possible est appliqué sur un clone, puis on compare le profil
  du héros : dégâts/tour contre l'équipe adverse réelle (vrais ratios, recharges, mana,
  critique, pénétrations) et PV effectifs face au mélange physique/magique adverse ; poids
  défensif selon le rôle. Le planificateur explore les 2 meilleurs achats selon ce conseiller
  (`buyRule=cost` = ancienne règle « le plus cher », gardée par le GreedyBot). Effet mesuré
  (miroir, 40 parties, 60 ms) : 61 % → 86 % de score contre greedy, nuls 15 → 5.
  Limite : les passifs spéciaux des objets (codés au cas par cas) ne sont pas modélisés.
- `node tools/rune-stats.js [arena]` — score par (rôle, rune) à partir des replays (runes
  tirées au hasard par les bots de référence). ~50 parties par couple : encore trop bruité
  pour une table de runes fiable (à produire en Phase 4/5).
- Réglage (Phase 3) par arènes miroir de 40 parties à 60 ms : agressivité dès le début, chasse
  0,6, or/zones moins valorisés, prudence ×1,5. La cohésion (pénalité d'isolement) n'a pas aidé
  (laissée à 0).

### Self-play AlphaZero (Phase 5)

Données lourdes sur **D:\AncientsArena-AI\** (C: n'a que ~7 Go libres) : `venv/` (Python 3.14,
PyTorch 2.15 CPU, ONNX), `buffer/` (échantillons `.jsonl.gz`), `models/gen-XXXX.{pt,onnx,json}`,
`state.json` (génération, meilleur modèle, historique Elo/pertes/parties par heure), `log.jsonl`.
Pas de GPU (Intel UHD 620), 8 Go de RAM : petit réseau, entraînement CPU.

| Quoi | Commande |
|---|---|
| Démarrer / reprendre l'entraînement | `node tools/az/run.js --generations 3` (reprise exacte via state.json) |
| Test du pipeline en quelques minutes | `node tools/az/run.js --quick` (dossier séparé `D:\AncientsArena-AI-quick`) |
| Benchmark réseau + MCTS | `node tools/az/bench-net.js <modele.onnx>` |
| Inspecter le buffer | `node tools/az/inspect-buffer.js D:/AncientsArena-AI/buffer` |
| Arène contre un modèle | `node tools/arena.js "az:model=D:/AncientsArena-AI/models/gen-0003.onnx" planner --setup` (AZBot asynchrone, géré par l'arène) |

- `ai/config/alphazero.json` — format (rôles par équipe, 2v2 solo+DPT au départ), volumes de
  self-play/entraînement/gating, Dirichlet, température, simulations.
- `ai/nn/encode.js` — état → 25 plans 30×30 + vecteur global (8 + 10 emplacements de héros),
  **point de vue canonique** (axe x retourné pour le camp 1 : la carte est symétrique) ;
  actions → politique factorisée (END, MOVE×case, ATTACK×case, CAST×sort×case, WOLF×case,
  BUY/SELL×objet) + masque des actions légales.
- `python/az/model.py` (ResNet 32 canaux × 4 blocs, vecteur global injecté, têtes policy/value),
  `python/az/train.py` (masque des actions légales, échantillons compactés en NumPy, export ONNX).
- `ai/nn/net.js` (inférence ONNX, `ort` injecté : onnxruntime-node / -web), `ai/mcts/az-mcts.js`
  (MCTS asynchrone : prior + valeur du réseau, Dirichlet à la racine, température, CRN),
  `ai/bots/az-bot.js` (AZBot), `tools/az/{run,worker,pool,common}.js`.
- Génération 1 = **amorçage par imitation du PlannerBot** (parties planner contre planner,
  10 % de coups aléatoires) : partir d'un réseau aléatoire coûterait des jours sur ce CPU.
- Gating : nouveau contre meilleur, camps alternés, même composition par paire, remplacement si
  score > 55 % ; Elo par génération = Elo du meilleur + 400·log10(score/(1−score)).
- Format : la carte reste 30×30 (une petite carte demanderait de modifier les murs/zones des
  règles — à valider par l'utilisateur). 1v1 solo contre solo : toujours nul (inutilisable) ;
  2v2 solo+DPT : parties décisives d'environ 25 tours. Agrandir = changer `format.roles`.
- Vitesse mesurée : inférence 2,1 ms, décision MCTS 8/24/48 simulations = 28/82/133 ms.

## Classement en ligne (1.5.0, 2026-12-05)

- `server/db.js` : `PgStore` si `DATABASE_URL` (Neon, à définir sur Render), sinon `FileStore`
  (`.data/league.json`, ignoré par git, jamais servi : dossier qui commence par un point).
  Tables `players` (pseudo unique insensible à la casse, pays ISO, hash SHA-256 de la clé, ELO)
  et `matches` (mode `ranked`/`online`/`local`, statut `ok`/`contested`/`abandon`, `result` et
  `stats` en JSONB, identifiants seulement : noms et portraits viennent des données du client).
- `server/league.js` : routes `/api/profile|login|leaderboard|players/:pseudo|matches|stats`,
  `/api/admin/reset-key` (variable `ADMIN_TOKEN`, page `admin.html`) pour une clé perdue.
  Identifiants de héros / objets / runes validés contre `engine/data`.
- Choix validés par l'utilisateur : profil = clé secrète (pas de compte) liée à pseudo + pays ;
  parties locales → historique + stats, **jamais l'ELO** (profil requis pour l'envoi) ;
  anti-triche **simple** : les deux joueurs envoient le vainqueur (`match-report`), l'hôte joint
  le détail ; désaccord → « contestée », sans ELO. Quitter une classée (30 s) = défaite.
  ELO K = 32, départ 1000 ; camps tirés au hasard en classée (J1 avantagé).
- Objets recommandés (boutique, onglet `reco`, demandé par l'utilisateur) : `/api/recommendations`,
  `recommend()` dans `server/league.js` — 200 dernières parties `ok` avec tableau des scores,
  inventaire FINAL, poids 0,5^(rang/100), victoire lissée vers 50 % (a priori 2 parties),
  score = pick × victoire/50 %. Onglet ouvert par défaut seulement si le héros a des données.
- Client : `js/league.js` (`League`), `Stats.snapshot()` avant `recordGameEnd`. Test :
  `tests/league.test.js` (pg-mem + fichier). `dev.html` n'envoie jamais de partie.

## Langues (FR / 한국어)

- Sélecteur au menu principal ; choix mémorisé dans `localStorage.aa_lang`, appliqué au rechargement.
- Traduction **à l'affichage uniquement** (`js/i18n.js`) : le moteur, l'IA, les tests et les
  replays restent en français. Les noms/descriptions des données (héros, sorts, objets, runes) sont
  remplacés en place dans HERO_TYPES/EQUIPMENT/RUNES au chargement du navigateur ; tout le reste
  (HTML, innerHTML, journal de combat, title/placeholder, alert/confirm) passe par un
  MutationObserver : dictionnaire exact puis gabarits `{0}` (particules coréennes `{0|이}`...).
- Packs : `js/i18n/ko-data.js` (données), `ko-ui.js` (interface + règles), `ko-log.js`
  (messages `addLog` du moteur). Patch notes : seule la 1.3.0 existe aussi en coréen, écrite à la
  main dans `patchnotes.html` (`<div class="patch-body" data-lang="fr|ko">`, choisi au chargement
  d'après `localStorage.aa_lang`) ; les plus anciennes restent en français. Toute modification de
  la 1.3.0 doit être faite dans les deux versions.
- **Après tout ajout/modification de message `addLog` ou de héros/objet/rune** :
  `node tools/i18n-check.mjs` (liste ce qui n'est pas traduit ; `--show` affiche tout).

## Correctifs de règles validés par l'utilisateur

- (après Phase 1) `quackshot_w` « Changement de proie » : ses conditions (cible marquée, autre
  cible, charges > 0) sont vérifiées AVANT les dégâts — un lancer refusé n'applique plus aucun
  effet (avant : DoT de Torche Sombre posé quand même).
- (après Phase 1) Casque du Nécromentien : un sort refusé ne réarme plus « Toucher Magique ».
- Écran de fin : « Match nul ! » (le texte disait « 200 tours » alors que la limite est 100).
- (patch 1.3, demandé par l'utilisateur) Hydre de Poséidon : « Pouvoir des Titans » (3 % PV max → AD)
  supprimé ; « Soif de vie » = 3 % PV max en dégâts **physiques** (réduits par l'armure, sans
  pénétration, comme Cœur de Titane) au lieu de 4 % bruts. Copie figée `tests/fixtures/legacy` alignée.
- (patch 1.3) En ligne : une fin de tour au chrono chez l'hôte est maintenant envoyée à l'invité
  (`game.ui.onTimeout` dans `js/main.js`) ; test `tests/online.test.mjs` (deux navigateurs).
- **Patch 1.3 (2026-12-03, liste fournie par l'utilisateur)** — détail dans `patchnotes.html`
  (onglet Alpha 1.3.0), tests dans `tests/patch13.test.mjs`. Choix d'interprétation à retenir :
  - Shallah Q : dégâts × PM dépensés sur des pas qui ARRIVENT dans la glyphe (chemin reconstruit
    par `_lastPathSteps`, qui préfère éviter la glyphe à coût égal) ; poussée/dash = 1 PM ; la
    glyphe n'est plus retirée au déclenchement.
  - Shallah R : `shallahTurnsLeft: 2`, décrémenté au début du tour de Shallah (chaque ennemi a
    exactement 2 tours enfermé) ; bloque seulement la marche (`_markUltimateGlyphCage` dans
    `getReachableCells`/`_dijkstraPath`), pas les dash/téléportations ; dégâts au début du tour de
    l'ennemi. L'immunité aux débuffs des alliés est supprimée.
  - Voodoo W (`autoCast`) : « l'ennemi le plus proche » interprété comme l'ALLIÉ le plus proche
    (portée 4) ; vérifié après chaque sort/AA réussi (`_voodooAutoStatue`) ; coûte mana + CD.
  - Velna Q : ligne 1–3 (au lieu de 1–5) pour éviter un double coup avec la zone (cases 4–8).
  - Faëna R + Lame d'Infini : ×3,75 (proportionnel à 450 → 700 %).
  - Attaque Rapide : fenêtre = AA des 3 derniers tours globaux ; CD 3 après la fin du bonus.
  - Assistant Magique : la version zone donne maintenant aussi 80 + 0,5 AP (incohérence corrigée).
  - Le test de cohérence contre `tests/fixtures/legacy` est désactivé (`test.skip`) : trop de
    règles changées ; le test de pathfinding ignore les états où le héros est enfermé.
- **Patch 1.5.0 (2026-12-05, publiée)** : tout ce qui n'était pas dans la 1.4.0 publiée — classement
  en ligne, objets recommandés, annulation des maîtrises, passif Decigeno, pièges en diagonale, abandon
  en ligne, infobulle carte, page des règles (décrits plus bas sous 1.4.0 mais livrés en 1.5.0) +
  équilibrage + zones de soin. Notes : section `patch-150` de patchnotes.html (FR + KO), valeurs
  1.4.0 → 1.5.0 seulement ; la section 1.4.0 = version publiée, ne plus y toucher. Version du menu : index.html `#menu-version` + clé dans ko-ui.js.
  Tests `tests/patch150.test.mjs`.
  - Vol de vie (`_applyDamage`) : `stats.addHeal(attacker.id, PV réellement rendus)` → compté dans
    les soins de l'écran de fin. (Les autres soins de soi restent non comptés, sauf Shana / sorts de soin.)
  - Serveur local entre amis (Hamachi, ZeroTier, Radmin VPN…) : `lancer-serveur.bat` (vérifie Node,
    `npm install --omit=dev` au 1er lancement, `node server.js`) ; au démarrage, server.js affiche les
    adresses IPv4 du PC (25.x = Hamachi). Sans DATABASE_URL, la ligue est dans `.data/` chez l'hôte.
    Option « lien Internet » : le .bat demande O/N, cherche `cloudflared` (PATH, Program Files, WinGet\Links)
    → `AA_CLOUDFLARED` + `AA_TUNNEL=1` ; server.js appelle alors `server/tunnel.js` (quick tunnel
    `cloudflared tunnel --url http://localhost:PORT`, lien `*.trycloudflare.com` lu sur sa sortie et affiché,
    processus arrêté avec le serveur). Rien ne change sur Render (AA_TUNNEL absent).
  - Zones de soin : `healZonePct(globalTurn)` = 20 % des HP manquants au tour 1, −1 point par tour
    global, 0 % dès le tour 21 (`HEAL_HEAL_PCT` 0,20, `HEAL_DECAY_PCT` 0,01), sans recharge, son
    équipe seulement. Rendu : `renderer._terrain()` redessine le décor quand ce % change (teinte
    vert 150 → orange 10, intensité, % affiché sous l'emblème ; zones absentes du décor à 0 %) ;
    `map-fx.js drawHeal` suit le même %. (Test dans tests/patch140.test.mjs, « zones de soin ».)
  - Équilibrage — stats : voir `engine/data/heroes.js`. Mécaniques :
    - Hornet W : sort `self` qui pose `empoweredAttack {…, hornetW: true}` → la prochaine AA (cible
      unique) inflige +30+0,6 AD et déclenche Lame Bleue ; si la cible est marquée par Lance Soyeuse,
      +15+0,8 AD (non réduits, comme avant) et vol de 1 PM après le coup.
    - Cupidon W (`cupidonW`) : dash de 2 cases en ligne, peut traverser un mur mais n'y est plus obligé
      (`throughWallOnly` retiré ; le moteur refuse aussi tout `stealth_dash` qui atterrit dans un mur) ; il pose une `empoweredAttack` vide
      (Lame Bleue et autres effets « attaque renforcée ») et `cupidonWBoostTurn` → +0,25 AD par AA ce
      tour, ajouté après le jet de critique (ne critique pas). Recharge 4. Passif : dégâts ×0,75 (25 % bloqués).
    - Maahes Q : `bonusAdOnly` → le ratio AD ne compte que `ad − HERO_TYPES[id].ad` (`_calcSpellDmg`,
      infobulle du sort).
    - Sylvia Q : `bonusAA: 2`. Sharagoth : passif 7 % ; W `range: 3`, `wallWidth: 5` (moteur + aperçu
      `renderer`) ; Q 230 + 0,3 AP.
- **Patch 1.6.0 (2026-12-07, commit 610bac9, poussée ; l'utilisateur a écrit « 1.16.0 » puis choisi 1.6.0)** — section
  `patch-160` de patchnotes.html (FR + KO), menu `ver. Alpha 1.6.0`. Contient Nova et le correctif des loups
  (sortis de la section 1.5.1). Tests `tests/patch160.test.mjs`.
  - Tous les héros nommés : `armor: 10, mr: 10` (les génériques gardent `ROLE_BASES`).
  - Zones de soin : 25 % au tour 1, −1 %/tour, plancher `HEAL_MIN_PCT` 15 % (mana 20 % inchangé).
  - Pénétrations : tables `ARMOR_PEN_FLAT` / `MR_PEN_FLAT` + `_armorPenFlat` / `_mrPenFlat` (tous les calculs,
    Faëna R comprise, qui avait encore d'anciennes valeurs). Dague 3,5 ; Révolver/Anneau divin/Ninja/Tueuse/
    Nargoth 6 ; Bottes Assassines 4,5 ; Bottes du Sorcier 4,5 RM ; Furie Magique 10 RM.
  - Famille Lame Bleue (`BLUE_BLADE_FAMILY` : Lame Bleue, Faux Bleue, Marteau Divin, Trinité, Gantelet) :
    passifs d'attaque renforcée **1 fois par tour** au total (`_bladeProc`, `_bladeProcTurn` = `_turnId()`).
    Épée Magique n'en fait pas partie. Lame Bleue 1,5×AD de base ; Trinité / Faux 3×AD de base (Faux +300 mana) ;
    Gantelet 3×Armure + 2×AD de base ; Marteau 3×AD de base physiques (au lieu de % HP max bruts, soin inchangé).
  - Lame du Diable : plafonds 6 % mêlée / 4 % distance.
  - Épées en Cercle : 3 premières AA de chaque tour, 2 % HP max de la cible en physique si elle a ≥ 500 HP max
    de plus (`_epeesEnCercle`, compteur `_r7TurnId`/`_r7Count`), sans recharge. Poing de Destinée : le chemin
    mono-cible donnait encore 2 % / +50 → 1,5 % / +35.
  - Salena passif 20 + 0,3 AP ; Chronos passif 120 PO ; Shallah R CD 13, 35 + 0,4 AP ; Zaler HP 1800 et Q
    2 lancers/tour si la recharge réduite par les objets passe sous 1 (`spellMaxUses`, utilisé partout à la
    place de `maxUsesPerTurn`) ; Anastasia 1900 HP / 280 mana / 30 regen ; Sharagoth Q portée 1, R CD 11 ;
    Shana 1800 HP / 340 mana / 30 regen, W 100 + 1,2 AP, R 120 + 0,7 AP.
  - Nova garde les stats d'Anastasia d'AVANT la 1.6.0 (2100 HP / 220 mana / 25 regen).
- **Patch 1.5.1 (2026-12-06, commit 52f75db)** — section `patch-151` de patchnotes.html (FR + KO), menu
  `ver. Alpha 1.5.1`. Contenu : Zaler (ci-dessous) ; Stank AD 60, mana 320, R 140 + 0,9 AD, splash de
  Gros Calibre SANS effets d'objets à l'impact (critique gardé) ; Gantelet Refroidissant +100 g
  (combineCost 0 → 100) et Gelure 3×Armure + 1×**AD de base** ; Trinité Sacrée 2×AD de base ; Faux Bleue
  du Mal 2×AD de base (« AD de base » = `_baseAD(hero)` = `HERO_TYPES[id].ad`, objets exclus) ;
  zones de soin 30 % au tour 1 (−1 %/tour, 0 % au tour 31) + `HEAL_MANA_PCT` 20 % du mana manquant
  constant (après l'Anneau Magique ; **pas pour Sinys**, validé par l'utilisateur), zones toujours dessinées
  (libellé « mana » à 0 %). Skjer W déclenchait déjà Lame Bleue (vérifié, rien changé).
  Puis : Frigiel passif 7 % HP max ; Vadro Q 0,65 AP ; critiques d'AA ×3 / ×6 (Lame d'Infini) au lieu
  de ×3,5 / ×7 (`_aaCritMult`, + bonus Faëna `_faenaCritBonus` = +10 % par 10 AD au lieu de 8 %) ;
  Faëna R garde ses propres multiplicateurs ×2 / ×3,75 (+ bonus du passif) — non demandé.
  Zaler : Q 110 + 1,2 AD, W 180 + 0,5 AD, zone 6×6 (`ZALER_ZONE_SIZE`).
- **Zaler (`dpt_7`, 2026-12-06, kit fourni par l'utilisateur, patch 1.5.1)** —
  tests `tests/zaler.test.mjs`. Portrait `assets/heroes/zaler.png` (recadré en carré, original
  `zaler-original.png`). Nom du passif « Surcharge » (validé par l'utilisateur).
  - Q Laser Beam : `targetType: 'line_zone'` + `zalerQ` (même ciblage/aperçu/actions que les lignes) ;
    `castSpell` prend le PREMIER ennemi sur 1–7 cases, murs ignorés, alliés traversés. `_zalerBeam` →
    `_autoAttackCore(cible, beam)` : attaque de base renforcée (Lame Bleue + tous les effets « on hit »
    / « renforcée » / runes), dégâts de base 110 + 1,2 AD au lieu de 0,25 AD, **jamais critique**, sans
    portée/LdV de l'AA, sans consommer l'AA, l'action ni une `empoweredAttack` en attente.
  - R Magnetic Zone : `hero.zalerZone = { x0, y0, turnsLeft: 2 }` (sur le héros → clone/hash/online
    automatiques), 6×6 de (cible −2) à (cible +3) (`ZALER_ZONE_SIZE`), recharge dès le lancer, une seule par Zaler, −1 au début du tour de Zaler
    (dure le tour du lancer + le suivant). Q qui touche n'importe où → chaque AUTRE ennemi de la zone
    reçoit un coup complet. Passif : recharge RESTANTE du R −1 **par Q** (pas par cible).
  - W : bouclier `shieldTurns: 1` + `shieldTimerMax` (ne raccourcit pas un bouclier plus long).
- **Loups de Noyala (correctif 1.6.0, 2026-12-07, demandé par l'utilisateur)** — `_wolfBite(wolf)` : explosion
  sur tous les ennemis à ≤ 1 case (orthogonal ou même case), loup retiré avant les dégâts. Appelé par
  `_wolfMove`, après l'échange de `noyala_r` et par `_checkTrap` → `_checkWolvesNear` (un ennemi qui arrive à côté
  d'un loup ou sur sa case, quel que soit le déplacement). Une invocation (Q) à côté d'un ennemi ne déclenche
  rien (non demandé). Tests `tests/noyala-wolf.test.mjs`.
- **Aegis (`solo_8`, 2026-12-08, kit fourni par l'utilisateur, patch 1.6.0)** — tests `tests/aegis.test.mjs`.
  Stats de Sinys + 400 mana / 30 regen (choix de l'utilisateur). Portrait `assets/heroes/aegis.png` (fourni).
  - Passif : `hero.aegisDir {dx, dy}` (vers le camp adverse au départ, posé dans `startGame`). `_aegisCovers` :
    cône devant Aegis, à d cases → |décalage| ≤ d − 1 (1-3-5-7…), portée illimitée. `_applyDamage` annule tout
    dégât d'un ennemi dont la POSITION est dans le cône (`_dmgSourcePos` = position du loup pour `_wolfBite`),
    `aegisBlocks++` → `js/map-fx.js` affiche « 🛡 Bloqué ». Les effets (étourdissement…) passent quand même.
    Pendant un sort (`_castSpellCore`), les coups sur un Aegis vont dans `_aegisDeferred` et sont jugés à la fin du
    sort, sur les positions d'arrivée (dash, échange, poussée : demande de l'utilisateur ; ex. Distortion de Chronos).
    Rendu : cône teinté à la couleur du joueur + flèche jaune sur le jeton.
  - Q `aegis_q` : une des 4 cases adjacentes (même vide ou mur) → `aegisDir` ; ennemi dessus →
    `_autoAttackCore(foe, beam)` comme Laser Beam (renforcée, Lame Bleue, sans critique ni AA consommée).
  - W (`no_target` + `aegisW`) : 8 cases (Chebyshev 1), dégâts puis recul d'1 case (diagonale comprise, bloqué
    par mur/héros), bouclier (50 + 5 % HP max) × ennemis touchés, `shieldTurnsLeft` ≥ 3.
  - R `aegis_r` : ligne droite 1–2 cases, seul un mur bloque (pas les héros : `_aegisImpactBlocked`).
    `_aegisImpactCells` : centre (150 + 0,8 AD + étourdi) ; 3×3 autour + 5 cases en ligne derrière (arrêtées
    par un mur) : 60 + 0,6 AD + ralenti 2. Quand on vise à 2, la case devant Aegis est dans le 3×3 (validé).
- **Nova (`support_7`, 2026-12-07, kit fourni par l'utilisateur, patch 1.6.0)** — tests
  `tests/nova.test.mjs`. Stats d'Anastasia. Portrait `assets/heroes/nova.png` (fourni par l'utilisateur, carré ;
  sans portrait, un héros n'apparaît pas dans la page d'infos : `js/main.js`, filtre `h.portrait`).
  État sur le héros : `novaPortals {red, blue}`, `novaWalls [{cells, turnsLeft}]`, `novaUlt {zoneId, turnsLeft}` ;
  tout disparaît/s'arrête si Nova meurt (seuls les Nova vivants comptent). Constantes `NOVA_*` (game-state.js).
  - Passif : portails tirés au hasard à ≤ 10 cases du spawn (APRÈS les cases de butin : tirages inchangés sans
    Nova). Échange des couleurs au début des tours globaux impairs (3, 5…). Effets au **début du tour de chaque
    héros** (`_novaPortalTurnStart`) : rouge ≤ 5 → 80 + 0,6 AP magiques aux ennemis (base 80 ajoutée à la demande de l'utilisateur) / soin égal aux alliés ; bleu →
    −2 PM ennemis à ≤ **3** (taille choisie par Claude, l'utilisateur a laissé le choix) / +2 PM alliés à ≤ 5.
    Arriver sur un portail (fin de déplacement, dash, poussée : `_checkTrap` → `_novaCheckPortal`) → sortie par
    l'autre s'il est libre ; pas d'enchaînement ; traverser un portail en cours de chemin ne fait rien.
  - Q `nova_q` : bleu les tours globaux impairs, rouge les pairs (`novaQColor()`) ; case libre, pas sur l'autre portail.
  - W `nova_wall` : direction orthogonale à 1–3 cases, 3 cases perpendiculaires ; bloque la marche
    (`_markNovaWalls`, aussi dans `js/map-fx.js`) et la LdV (`_hasLineOfSight`) des ennemis seulement.
    Limite : les dashs/poussées des ennemis ne le respectent pas (seuls les vrais murs `isWall`).
  - R `nova_r` : case d'une zone à gold ou zone de soin → lane (`_novaLaneAt`) ; pendant 3 tours de Nova : or de la
    zone (`zoneAtEndOfTurn` annulé), soin + mana + Anneau Magique des zones de soin de la lane (deux camps)
    désactivés ; ennemis de Nova sur ces cases : +30 % de dégâts magiques reçus, toute source (`_applyDamage`).
    `legalActions` : une action par lane.
  - Mur et ultime : décompte au début du tour de Nova (3 → chaque héros joue 3 tours sous l'effet).
- **Patch 1.4.0 (2026-12-04, publiée ; demandé par l'utilisateur ; d'abord appelé 1.3.1)** — un
  premier projet de 1.4 (lanes, creeps, tours) a été annulé (conservé sur la branche `patch-1.4`) ;
  ce 1.4.0-ci part de la 1.3. Tests `tests/patch140.test.mjs`.
  - Noyala Q : 80 → 160 mana, recharge 4 → 6, 3 loups maximum par Noyala (`maxWolves`, refus +
    aucune case proposée quand le maximum est atteint).
  - Gabriel R sur lui-même : `invincibleTurnsLeft = 2` (le tour du lancer ne compte pas) ; sur un
    allié, inchangé (jusqu'à la fin du prochain tour de l'allié, même si un ennemi frappe après).
  - Egnamita : HP 2000 → 1800 ; Q 100+0,6 AP → 60+0,4 AP ; W au lancer 50+0,6 AP → 20+0,3 AP (DOT
    inchangé), puis 45+0,3 AP en 1.5.0.
  - Hornet Q : `maxUsesPerTurn: 2` supprimé → la réactivation n'est possible qu'au prochain tour de
    Hornet (la marque dure jusqu'au tour global + 2).
  - Ondine : HP 2450 → 2100, régén 45 → 35 ; Q 100+1 AD → 40+1,2 AD ; W (partie physique) 40+0,4 AD →
    20+0,5 AD, partie brute inchangée ; R 160+0,6 AD → 100+0,8 AD.
  - Sharagoth (changement, pas un nerf) : HP 2400 → 2100 ; R (Changement de corps) recharge 12 → 9 ;
    W (Mur de haine) ne bloque plus la LdV de son équipe (`_hasLineOfSight` : regardeur = héros en `from`).
  - Cases de butin (`brownSpots`) : 4 par côté (x ≤ 14 / x ≥ 15) ; au départ, droite = miroir de
    gauche ; une case prise réapparaît du même côté à ≥ 5 cases (Manhattan) du héros/loup
    (`_respawnBrownSpot`, sinon la plus éloignée de ce côté) ; jamais sur une zone de soin.
  - Sinys (buff) : HP 2000 → 2400, AD de base 50 → 58.
  - Decigeno (passif Predator Mode) : sur un sort, PM consommés et bonus (+15 %/PM) appliqués AVANT
    les dégâts du sort (avant : après, il ne servait qu'aux actions suivantes) ; rendus si le sort
    est refusé. L'attaque de base faisait déjà ainsi. Le message du journal reste après les dégâts.
  - Pièges ennemis et diagonales : pas de pas en diagonale entre deux cases orthogonales qui sont
    toutes deux « piège ennemi ou mur » (au moins un piège). Grille `_trapCorner` remplie par
    `_markTrapCorners(hero)`, test `_cornerCut` dans `_dial` et `_lastPathSteps` ;
    `_dijkstraPath(..., trapHero)` et `getReachableCells` (si `blockTraps`) l'activent. Même règle
    dans `js/map-fx.js` (`computePath`, grille `trap`). L'IA (ai/, abandonnée) ne la connaît pas.
  - Fin de partie en ligne : dégâts / soins ne sont comptés que chez l'hôte (`Stats`). `sendState`
    joint `game._matchResult` à l'état final (chaîne JSON parsée puis ré-sérialisée) et l'invité
    recopie dégâts / soins par id de héros. L'abandon de l'invité envoie seulement `{type:'forfeit'}` :
    l'hôte appelle `endGame` puis renvoie l'état ; garde `_guestGameOverShown` contre le double
    enregistrement.
  - **Carte** : données dans `engine/data/map.js` (`MAP_DATA`, export de l'éditeur
    `tools/map-editor.html`, miroir gauche ↔ droite ; pour changer la carte, coller un nouvel export).
    Zones N/C/S, centres (`ZONE_CENTER_CELL_SET`), zones de soin 4×4 par lane et par camp
    (`HEAL_ZONES`, équipe = côté), positions de départ. Or des zones : 500 g partout (Sud 700 → 500),
    partage pondéré centre 1,4 / côtés 1,2 / zone de soin de la lane 1 (elle compte pour la
    zone de sa lane), Roam ⅓ de sa part, Supports exclus. Soin en 1.4.0 : 10 % des HP manquants,
    jusqu'au tour 15 — remplacé en 1.5.0 (voir Patch 1.5.0). Test de chemin contre l'ancien moteur
    figé désactivé (carte différente).
  - **Objets revus par l'utilisateur (1.4.0, fait — plus besoin de le lui rappeler)** :
    - Nos Noms Sont Liés supprimé, remplacé par le starter Support **Faucille Spectrale**
      (`faucille_spectrale`, 500g : 1×/tour, toucher un ennemi pendant SON tour → +75g, compteur
      `hero.faucilleGold` ; à 600g → `_transformItem` en **Faucille Noire** `faucille_noire`, notBuyable,
      +25g/tour hors zone à gold).
    - Anneau Magique : fin de tour dans une zone de soin de SON équipe → 10 % du mana manquant (sans limite de tour).
    - Faux Noire : goldPerTurn 35 retiré ; +25g en fin de tour sur une case de `ZONE_CENTER_CELL_SET`.
    - Anneau du Mage Mineur : +5 AP par dégât magique (`_applyDamage`) sur un ennemi dans N'IMPORTE quelle
      zone de soin, max 10 (`hero.mageRingStacks`) ; −1 cumul tous les 3 tours globaux (`mageRingDecay`) ;
      cumuls retirés à la vente.
    - Dague du Soldat : bouclier 40 → 25.
    - Compagnon Fidèle, Couronne/Diadème : 80g hors zone → 40g si le porteur est Support.
    - Le Voyageur : goldPerTurn 50 → 30 ; alliés ≤ 6 cases +30g/tour, sans condition de zone.
    - Les Supports ne gagnent plus d'or en zone.
  - Interface : bouton Pause retiré ; héros root → 0 PM affiché, bouton Déplacement désactivé.
- **Patch 1.6.3 (2026-12-10, liste de l'utilisateur ; tests `tests/patch163.test.mjs`)** :
  - Murs Astraux de Nova : `_wallFor(x, y, who)` = hors carte / vrai mur / Mur Astral adverse de `who`
    (tout objet avec playerIdx, loups compris). Utilisé pour les cases d'atterrissage (dashs,
    `_getAdjacentFreeCells(pos, exclude, who)`, téléportations, loups), les héros déplacés de force
    (poussées / attractions) et les sorts qui avancent en ligne (abyss_w vérifie chaque case). Les
    cases de zone d'effet (AoE) restent sur `isWall` seul, exprès.
  - Shallah : +1 PM une fois par glyphe et par tour (`glyph.shallahPmTurn`).
  - Annuler un achat (bouton `#btn-undo-buy` / Ctrl+Z, action `UNDO_BUY`, hors `legalActions`) :
    `buyItem` empile `_buyUndo` (valeurs simples du héros + items + PM/AA/actions) ; annulable tant que
    `actionsUsed` n'a pas bougé, même héros, phase playing ; pile vidée par vente, déplacement de loup
    et début de tour. En ligne : `serialize().canUndoBuy` → `_remoteCanUndoBuy` chez l'invité, action
    invité `undoBuy`.
  - UI : charges de Quackshot en pastille (🦆 ×N, `.hli-badge--quack`) ; sorts d'un héros muet
    désactivés avec 🔇.
  - Nova R « ne marche pas sur les sorts alliés » : vérifié, les 21 sorts magiques alliés sont bien
    amplifiés ×1,3 ; seule limite : l'Éclipse cesse si Nova meurt (`_novaHeroes()` = Novas vivantes).
    Rien changé, en attente du scénario de l'utilisateur.
  - Équilibrage 1.6.3 (demandé par l'utilisateur) : Sinys rage 35 → 55 % des dégâts subis ; Layia
    1600 PV ; Egnamita Q 60 + 0,55 AP, R 100 + 0,75 AP CD 11 ; Shallah Q 40 + 0,7 AP ; Cupidon
    Amour fou 25 → 35 % bloqués, W = prochaine AA renforcée `empoweredAttack.adRatio 0,75` (bonus
    hors critique, Lame Bleue ; plus de +0,25 AD sur les AA du tour, `cupidonWBoostTurn` inutilisé) ;
    Nova 1900 PV / 280 mana, Éclipse ne coupe plus l'or (seulement le soin + amplification),
    portails à sens unique bleu → rouge, portail rouge `NOVA_RED_RANGE` = 3 (le +2 PM allié du bleu
    reste à 5). L'utilisateur a écrit « Passif ne désactive plus l'or » : c'est l'Éclipse (R).
- **Patch 1.7.0 (2026-12-11, liste de l'utilisateur ; tests `tests/patch170.test.mjs`)** :
  - 16 objets (fin de `equipment.js`, bloc « PATCH 1.7.0 ») ; passifs dans `game-state.js` (recherche
    du nom ou « 1.7.0 »). Stats dynamiques recalculées par `_recalcDynamicStats(hero)` (champs
    `_poingAD`, `_dieuGuerreAD`, `_ninjaArmor/_ninjaMR`, `_taaravAP`, appliqués par différence).
    Épée des Morts : dette `morteDebt` [3 tours], tick en `_startHeroTurn` (`_morteTick` évite de la
    re-différer). Procs 1re attaque : `_firstAttackProcs` ; Nuit du Fléau : `_fleauProc` +
    `_castPhysTargets` (cibles touchées par des dégâts physiques du sort en cours).
  - Plafond d'AA des objets : `MAX_ITEM_AA` = 3 (`_cappedItemAA`, `_aaAllowedAtTurnStart`), aura
    Enchanteur comprise ; le +2 AA de Fléau du Chevalier Bleu (burst d'ultime) n'est pas plafonné.
  - Quackshot : marques perdues à ≥ 12 cases (`_quackRangeCheck`, appelé par `_checkTrap`) ; W 75 % ;
    R 15 + 0,15 AD par charge, refusé sans charge.
  - Héros (remplacent des génériques) : Taarav mage_8 (`taaravBall`, null = sur lui), Nejir roam_7
    (`nejirLance`, `nejirStacks`), Penelope roam_8 (`g.penelopePlants`, sérialisé ;
    `_checkPenelopePlants` via `_checkTrap`), Onys solo_9 (barre de Rage comme Sinys :
    `isRageHero(h)`, `onysRBonus/onysRTurns`), Atrenus support_8 (+10 mana/PM dans `moveHero`).
    Pas encore de portraits (couleur du rôle) ni d'icônes pour les 16 objets (`img/items/<id>.png`).
  - Équilibrage des objets 1.7.0 (liste de l'utilisateur) : coûts de fabrication, recettes (Cœur de
    Vie ajouté au Livre des Morts-Vivants, au Casque du Nécromentien et à la Ceinture Propulsée) ;
    Œil Démoniaque `_oeilAP` (2 % HP max) et Torche Sombre `_torcheAP` (+4 % AP par ennemi sous sa
    brûlure) dans `_recalcDynamicStats` ; castSpell remet `DYN_STAT_KEYS` en l'état si le sort est
    refusé (un refus ne doit rien changer, test « correctifs validés »).
  - 2e lot d'objets : Tueur de Dieux supprimé ; nouvel objet T2 Teneur d'Arcs (recette de l'Arc
    Perforant) ; Boule de Piques sans passif ; Stal'noth renvoie 20 + 2×Armure en magique (réduit
    par la RM de l'attaquant) ; Blason Glorieux = −1 CD aux sorts root/stun (`ROOT_SPELL_IDS` en
    plus des sorts à stun) et +7 % de dégâts subis 2 tours après un débuff du porteur
    (`debuffContributors`, dans `_applyDamage`) ; Épée de Mana/Ange `_manaAD` (2 % mana max) ;
    Épée de l'Ange : +4 % (3 % à distance) du mana max par cible des sorts physiques, AA +1,2 %,
    plus aucune réduction de coût de mana (8e lot : celle du Sceptre de l'Ange aussi) ; Lame Tueuse : boucliers
    reçus −50 % pendant 3 tours (`shieldCutUntil`/`_shieldSeen`, vérifiés par `_shieldCutCheck`
    après chaque action et au début des tours).
  - 3e lot d'objets : Épée Cinglante supprimée ; énergie d'objet `_energyTick` (+25 % par attaque
    de base, hors rayon de Zaler) pour Lame Électrique (`elecEnergy`, plus de CD) et Canon de Feu
    (`canonEnergy` → `canonCharged` : +2 PO via `_aaPO`, +40 magiques via `_canonHit`) ; le +1 PO
    de l'ancien Canon n'était implémenté nulle part. Combattant Anti-Mage : bouclier magique
    `antimageShield` + 15 % de vol de vie sous 30 % des HP, 2 tours (`antimageUntil`, fin au début
    du tour du porteur), sans recharge. Épée Ensanglantée : `bloodShield` (vol de vie en trop, max
    345, sans durée). Lame d'Infini ×3,9 (sorts : ×2,6), Lame Bleue 1,2×AD de base, Couperet :
    réduction d'armure sur les dégâts physiques seulement.
  - Passif UNIQUE « Lame Enchantée » (famille Lame Bleue) : `_bladeProc` renvoie l'identifiant du
    seul objet qui s'applique (premier de `BLUE_BLADE_PRIORITY`), les bonus ne se cumulent plus.
  - 4e lot : Diamant de Glace (−1 attaque de base au début du tour à ≤ 7 cases, minimum 1) ; Arc
    Multiple dans `autoAttack()` : `_autoAttackCore(e, { raw, name, splash: true })` sur les
    ennemis à ≤ 5 cases, dégâts de l'attaquant ×0,6 via `this._splashScale` dans `_applyDamage`
    (les effets « par attaque » sont ignorés : `_splash`) ; pas d'éclaboussure pour Layia ni
    l'attaque mixte des Abysses. Bottes Renforcées : `this._aaSource` (−10 % pendant une attaque
    de base). Armure de la Vie `_vieHP` (12 % des HP max des objets ; `maxHP`/`currentHP`/`_vieHP`
    ajoutés à `DYN_STAT_KEYS`). Bottes Anti-Sort : −1 PM sur les ralentissements (cumulable).
  - 5e lot : Marteau Divin supprimé. Soins/boucliers donnés aux alliés détectés de façon générique
    dans `castSpell()` (`_allySupportSnap` avant, `_allySupportProcs` après un sort réussi, hors
    lanceur) : Sanctuaire de Lune (30 % soin / 35 % bouclier à l'allié le plus blessé à ≤ 8 cases
    de la cible, sinon à la cible) et Enchanteur Rouge (`enchanteurUntil` : +1 attaque via
    `_cappedItemAA`, +20 magiques par attaque via `_enchanteurHit` ; l'aura est supprimée).
    Protection Divine : +250 HP (`_itemHeal`) quand elle annule un étourdissement.
  - 6e lot : Grande Pioche devient T1 (875g) ; Hydre à chaque attaque (`_hydreSplash(attacker,
    target, center)`) ; Lame de Nargoth — Embuscade (`_lastHitEnemyTurn` posé dans `_applyDamage`,
    `_nargothAmbush` : 50 + 3×`_armorPenFlat`), plus de PM ; Flamme du Soleil : 20 + 2 % des HP
    max à ≤ 3 cases (Manhattan).
  - 7e lot : objets T4 = 1000 de mana avec le passif (stat 300 + 700 gagnés ; `_transformItem`
    plafonne le mana actuel) ; Compagnon Fidèle supprimé, plus d'or hors zone ; Sceptres `_sceptreAP`
    (1 % / 2 % du mana au-delà de `HERO_TYPES[id].maxMana`) ; Couronne du Gladiateur : un seul
    allié protégé (`_gladiatorWard`, le plus proche à ≤ 6 cases), 14 %, soin de 12 % de ses dégâts ;
    Couronne/Diadème : +0,5 % du mana max dans `_allySupportProcs`, Diadème marque l'allié
    (`_diadMarks`) et le soigne de 0,8 % quand il est touché (`_diadCd`, 3 tours).
  - 8e lot : Danse des Morts +1 PM ; réduction de 15 % du coût en mana supprimée (castSpell et
    actions.js prennent `spell.manaCost` tel quel) ; coûts de fabrication des nouveaux T3 (Casque
    de l'Empereur Ninja, Ceinture Runique, Masque du Dieu de la Guerre, Bouclier Anticritique,
    Poing de Rage, Fouet Tranchant, Lance de l'Ange, Lame Hachoir).
- Patch 1.7.1 (2026-12-13, liste de l'utilisateur ; 1.7.0 = version publiée, ne plus y toucher) :
  attaques de base `AA_AD_RATIO` = 0,5×AD (game-state.js, aussi utilisé par ai/eval) ; Le Voyageur
  supprimé ; Célérité 1100g au total, Sinad 20 AD, Lame Noire 15 AD / 250 HP, Petite Épée 350g,
  Sceptre de Vie +550g ; Stal'noth 5 + 33 % de l'Armure ; Lame du Diable `_diablePct(melee,
  attacker, target)` : 7 % / 5 % si la cible a ≥ 700 / 500 HP max de plus, sinon 2,5 % / 1,5 % ;
  Maahes 600 mana (regen 45) ; Grolith Q 130 / W 110 mana ; zones de butin `_brownMana` (+25 % du
  mana manquant au ROAM, loups de Noyala compris) ; boutique : `_bootsFreed(hero, recipe)` partagé
  par buyItem, canBuyItem et renderer.js (les bottes à 2 composants n'étaient plus achetables sans
  tous les composants). Tests : tests/patch171.test.mjs.

## Correctifs de plantages (Phase 2, trouvés par l'arène — à confirmer par l'utilisateur)

Un ennemi tué EN PLEIN sort n'a plus de position (`null`) ; trois sorts lisaient quand même
cette position et faisaient planter la partie (dans l'UI aussi). Comportement choisi : rien ne
se passe pour le mort.
- `gabriel_w` « Parole Divine » : un ennemi tué par les dégâts ne reçoit pas root/ralentissement.
- `hornet_q` « Lance Soyeuse » (réactivation) : si les dégâts bonus tuent la cible, Hornet
  n'est pas téléportée.
- `chronos_q` (échange) sur un Roam tué : `_checkBrownCollection` ignore un héros sans position.
- (Phase 3) Lame d'eau (Ondine) qui tue un héros à l'entrée : `_checkTrap` s'arrête.
- (Phase 3) `abyss_w` (Nuisance noire) et Rollback (Chronos) : un lanceur tué par un piège à
  l'arrivée de son déplacement n'applique pas les dégâts de zone autour de lui.
- (Phase 3) Vent (`shallah_w`) et Glyphe Ultime (`shallah_r`) de Shallah : un ennemi mort
  pendant la poussée/l'attraction d'un autre n'est plus déplacé.
- L'ancien moteur figé (`tests/fixtures/legacy/`) garde l'ancien comportement ; le test de
  cohérence n'y envoie que des actions acceptées, non concernées par ces correctifs.
- L'utilisateur n'utilise pas l'éditeur de héros : l'IA s'appuie sur `engine/data/` uniquement.

## Règles (lues dans le code — référence pour le moteur)

- **Draft** : 6 bans alternés, 3 par joueur (J1 d'abord, 1 par rôle max ; 2 par joueur avant le 2026-12-02), picks 1-2-2-2-2-1, 1 héros par rôle
  (Solo, Roam, Mage, DPT, Support), rune choisie au pick.
- **Ordre** : tour global = 10 tours de héros alternés par rôle (J1 Solo, J2 Solo, J1 Roam…).
  Héros mort ou étourdi → sauté.
- **Ressources par tour** : PM (3-5), max 30 actions, 1 attaque de base (+bonus), chaque sort
  1×/tour (sauf `maxUsesPerTurn`), coût en mana, cooldown en tours globaux. Pas de PA.
- **Déplacement** : 8 directions, orthogonal 1 PM, diagonal 2 PM ; héros et pièges ennemis
  bloquants ; **pas de tacle** ; plusieurs déplacements possibles dans le tour.
- **Portée** : Manhattan ; ligne de vue bloquée par les murs ; certains sorts en ligne seulement.
- **Dégâts** : base + ratios AD/AP, réduction `1 − rés/100` (rés ≤ 80, négative = amplification),
  pénétrations fixes/% ; dégâts bruts, boucliers, vol de vie, DoT, hémorragie, exécution 5 %.
- **Aléatoire** : critiques (AA ×3, ×6 avec Lame d'Infini depuis la 1.5.1 ; Flèches de douleur), placements (brown spots,
  batteries, arbres), déplacements forcés (amour fou, poussées), ids des loups.
- **Économie** : 500 g départ ; +200 g/tour global ; +200 g/kill ; zones de gold N / C / S 500 g
  chacune (patch 1.4.0), partage pondéré entre les présents des deux équipes (voir Patch 1.4.0),
  Roam ⅓ de sa part, Supports exclus, selon la position en fin de tour du héros ; cases de butin
  Roam 250 g.
- **Shop** : achat seulement avant toute action du tour, partout ; 6 slots, 1 bottes, 1 starter ;
  recettes avec composants ; revente 80 %.
- **Mort définitive** (pas de respawn). **Victoire** : éliminer les 5 ennemis. Tour 100 : nul.
- **Information cachée** : aucune.

## Métriques (Phase 1, i7-8550U, 1 cœur, Node 24)

| Mesure | Avant optimisations | Fin Phase 1 |
|---|---|---|
| `clone()` | 293 µs | 112 µs (≈ 8 900/s) |
| `hash()` | 289 µs | 116 µs (≈ 8 600/s) |
| `legalActions()` | 233 µs | 95 µs (≈ 10 500/s) |
| `apply()` (atomique / trusted) | 658 µs | 280 / 247 µs (≈ 3 600 / 4 000/s) |
| Partie aléatoire complète (draft → fin, ~3 000 actions) | 1,07 /s | 2,13 /s |

Limite actuelle : un état = ~600 petits objets (≈ 0,14 µs chacun à copier). Aller plus loin
demanderait une représentation de l'état en tableaux typés, donc de réécrire les règles.

## Avancement

- [x] Phase 0 — audit + suppression de l'ancienne IA
- [x] Phase 1 — moteur headless `engine/`
- [x] Phase 2 — bots de référence + arène Elo
- [x] Phase 3 — planificateur de tour + évaluation : **planner contre greedy 96,2 %** (199
  parties miroir, IC95 92,6–98,1 %, 190V 3N 6D, 39 tours en moyenne, 35 ms/décision).
  Elo : planner 1593, greedy 1306, random 1000.
- [~] Phase 4 — MCTS PUCT — **critère non atteint, décision utilisateur (2026-11-15) : passer à
  la Phase 5** (le gain viendra du réseau). Code : `ai/mcts/mcts.js` (PUCT, élargissement
  progressif, TT sur transitions déterministes, déterminisation + nombres aléatoires communs,
  reroot, analysis()), `ai/mcts/generators.js` (A = macro-actions, B = plans de tour + rollout
  de 2 tours par le planificateur rapide), `ai/bots/mcts-bot.js` (`mcts` = mode plan par défaut,
  `mcts:mode=macro`). Granularité retenue : **B (plans de tour)** — macro 20-42 %.
  Résultat officiel : **mcts contre planner 52,8 %** (200 parties miroir à 1 s, IC95 45,8–59,6 %,
  Elo 1612 contre 1593) → léger avantage non significatif. Nombres aléatoires communs
  (`determinizations=2`) : 44,9 % → 53-59 % sur 40 parties. Les simulations moins chères font
  pire (37,5 %) : la qualité des plans/ripostes compte plus que leur nombre.
  **Courbe force/temps** (mcts contre planner, miroir) : 100 ms → 0 % (20 parties, Elo 948) ;
  1 s → 52,8 % (200 parties, Elo 1612) ; 5 s → 41,7 % (12 parties, IC95 19–68 %, Elo 1539).
  Plafond dès 1 s : le MCTS est limité par l'évaluation, pas par le temps. L'Elo distingue les
  budgets (`mcts@1000ms`…, voir `eloId` ; `node tools/rebuild-elo.js` reconstruit le classement
  depuis les index des arènes). Correctif : héros mort pendant son propre tour →
  `legalActions` = END_TURN seul.
- [ ] Phase 5 — self-play AlphaZero — pipeline en place (voir « Phase 5 »).
- [ ] Phase 6 — Labo IA

## Appli de bureau (Electron) — `desktop/`
- Patch Alpha 1.6.1 (2026-12-08) = sortie de l'appli (note de patch : seulement l'appli). Releases
  GitHub v1.6.0 (ancien lanceur séparé) puis v1.6.1 publiées ; aucun changement de règles.
- `npm run app` : lance l'appli en développement. `desktop/main.js` démarre le serveur DANS l'appli
  (`startServer()` exporté par server.js ; `node server.js` marche comme avant ; toutes les interfaces,
  port 3000 sinon port libre au hasard) puis ouvre directement le menu principal du jeu
  (http://localhost:PORT). Pas de lanceur séparé ni de bouton vers Render (retirés à la demande).
  `js/desktop.js` (chargé par index.html, inactif dans un navigateur : pas de `window.aaDesktop`)
  ajoute dans « Jouer en ligne » l'encart « Jouer avec un ami » : Héberger une partie (lien Cloudflare
  via `cloudflared.exe` fourni dans l'installeur, `server/tunnel.js` → `onUrl`, + adresses réseau
  local / Hamachi, boutons Copier) ou Rejoindre un ami (lien → la fenêtre charge
  `<serveur de l'ami>/?desktopOnline=1` ; là, encart « Quitter ce serveur »). Ctrl+M = menu principal
  de son serveur. Serveur d'un ami injoignable → retour avec `?desktopError=`. `preload.js` : API
  complète pour les pages de son serveur, seulement infos / quitter / mises à jour pour celles d'un ami
  (main.js revérifie l'origine). Textes FR traduits via `js/i18n/ko-ui.js`. Classement local :
  `%APPDATA%\Ancients Arena\league.json` (DATABASE_URL ignoré) : chaque hôte a son propre classement.
- Mises à jour, en deux niveaux (bandeau en haut du jeu : Télécharger → Appliquer / Redémarrer) :
  1. Fichier par fichier (`desktop/content.js`) : l'installeur embarque `desktop/game-manifest.json`
     (`tools/game-manifest.mjs` : SHA git de chaque fichier du CONTENU — *.html, style.css, js/, engine/,
     assets/, img/ — au commit HEAD, + empreinte « shell »). Au lancement, lecture de
     `game-manifest.json` de la dernière release : seuls les fichiers modifiés/ajoutés sont
     téléchargés depuis raw.githubusercontent.com/<dépôt>/<commit>/… (SHA vérifié) dans
     `%APPDATA%\Ancients Arena\game\objects\<sha>.<ext>` ; le middleware du serveur (hook
     `contentMiddleware` de server.js) sert la version active, 404 pour les fichiers supprimés.
     « Appliquer » recharge la page. Tests : `tests/desktop-content.test.mjs`.
  2. Complète (electron-updater, installeur NSIS) : seulement si l'empreinte « shell » change
     (server.js, server/, desktop/, dépendances / build de package.json) ou release sans manifeste.
  Essai en développement : `AA_CONTENT_TEST=1` (+ `AA_MANIFEST_URL`, `AA_RAW_BASE` vers un faux serveur).
- Publier une version : monter `version` dans package.json (= numéro du patch), `GH_TOKEN` (jeton
  GitHub, droit « repo ») dans l'environnement, puis `npm run release` (`tools/publish-release.mjs` crée la release et son tag ; télécharge cloudflared dans
  `desktop/bin/` si absent, construit `dist/Ancients-Arena-Setup-X.Y.Z.exe` et le publie avec
  `latest.yml` et `game-manifest.json`). `npm run release` EXIGE que tout soit commité ET poussé
  (l'appli télécharge les fichiers sur GitHub au commit du manifeste) → demander l'OK de commit à
  l'utilisateur avant. `npm run dist` = même chose sans publier (manifeste du dernier commit). Exe non signé → avertissement SmartScreen
  (« Informations complémentaires » → « Exécuter quand même »).
- Fichiers embarqués : liste `build.files` (server, engine, js, assets, img, *.html, style.css,
  desktop) ; onnxruntime exclu. Si le jeu charge un nouveau dossier, l'ajouter à cette liste ET à
  `isContent` de `tools/game-manifest.mjs`.
