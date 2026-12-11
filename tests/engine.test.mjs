// ============================================================
// Tests du moteur headless (engine/)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, toReplay, fromReplay, GameState, applyAction, hashGameState, isGenericHero,
  HERO_TYPES, EQUIPMENT as ITEMS, RUNES,
} from '../engine/index.js';
import { randomPlayout, loadLegacy } from './helpers.mjs';

test('une partie se rejoue à l\'identique depuis (graine, actions) — y compris via JSON', () => {
  for (const seed of [1, 2, 3]) {
    const g = newGame({ seed });
    randomPlayout(g, 1000 + seed);
    const replay = JSON.parse(JSON.stringify(toReplay(g)));
    const g2 = fromReplay(replay);
    assert.equal(g2.hash(), g.hash(), `seed ${seed} : état final différent au rejeu`);
    assert.equal(g2.winner(), g.winner());
    assert.equal(g2.globalTurn, g.globalTurn);
  }
});

test('même graine + mêmes actions = même RNG ; graine différente = parties différentes', () => {
  const a = newGame({ seed: 42 }); randomPlayout(a, 7, { maxActions: 600 });
  const b = newGame({ seed: 42 }); randomPlayout(b, 7, { maxActions: 600 });
  assert.equal(a.hash(), b.hash());
  assert.equal(a.rng.state, b.rng.state);
  const c = newGame({ seed: 43 }); randomPlayout(c, 7, { maxActions: 600 });
  assert.notEqual(a.hash(), c.hash());
});

// Retiré au patch 1.3 : ce test a validé la réécriture du moteur (Phase 1) en comparant chaque état
// à la copie figée de l'ancien js/game.js. Le patch 1.3 change une quarantaine de règles (héros,
// objets, runes) : les deux moteurs ne peuvent plus donner les mêmes états. La copie figée reste
// utilisée pour la recherche de chemin (test suivant), dont les règles n'ont pas changé.
test.skip('cohérence avec le jeu actuel : ancien game.js et nouveau moteur donnent les mêmes états', () => {
  // Les deux moteurs reçoivent exactement les mêmes actions et la même suite aléatoire ;
  // l'état complet (hash) est comparé après CHAQUE action.
  for (const seed of [11, 12, 13, 14]) {
    const g = new GameState({ seed, log: false });
    const legacy = loadLegacy(seed).state;
    let step = 0;
    randomPlayout(g, 500 + seed, {
      maxActions: 2500,
      // n'envoyer à l'ancien moteur que des actions que le nouveau accepte (essai sur clone)
      accept: a => g.clone().apply(a),
      onApplied: a => {
        step++;
        assert.ok(applyAction(legacy, a, { atomic: false }), `seed ${seed} étape ${step} : l'ancien moteur refuse ${JSON.stringify(a)}`);
        const lv = Object.assign(Object.create(null), legacy, { winnerIdx: legacy.winner, winner: undefined });
        assert.equal(hashGameState(lv), g.hash(), `seed ${seed} étape ${step} : divergence après ${JSON.stringify(a)}`);
      },
    });
    assert.ok(step > 500, 'partie trop courte pour être probante');
  }
});

// (patch 1.4.0) carte entièrement redessinée : l'ancien moteur figé n'a plus les mêmes murs
test('recherche de chemin optimisée = version d\'origine (cases atteignables, coûts)', { skip: 'carte 1.4.0 différente de l\'ancien moteur figé' }, () => {
  const L = Object.getPrototypeOf(loadLegacy(1).state); // méthodes de l'ancien moteur
  const key = c => `${c.x},${c.y}`;
  let states = 0, paths = 0, step = 0;
  for (const seed of [61, 62, 63]) {
    const g = newGame({ seed });
    randomPlayout(g, seed, {
      maxActions: 3000,
      onApplied: () => {
        if (g.phase !== 'playing' || !g.currentHero?.position || (++step % 3)) return; // 1 état sur 3
        // (patch 1.3) héros enfermé dans une Glyphe Ultime : règle nouvelle, absente de l'ancien code
        if (g._trappingUltimateGlyph(g.currentHero)) return;
        states++;
        for (const bt of [true, false]) {
          const a = new Set(L.getReachableCells.call(g, bt).map(key));
          const b = g.getReachableCells(bt).map(key);
          assert.equal(new Set(b).size, b.length, 'pas de doublons');
          assert.deepEqual(new Set(b), a, `getReachableCells(${bt}) diffère`);
        }
        const from = g.currentHero.position;
        const traps = new Set(g.traps.map(key));
        for (let k = 0; k < 6; k++) {
          const to = { x: ((states * 7 + k * 13) % 32) - 1, y: ((states * 11 + k * 5) % 32) - 1 };
          const extra = k % 2 ? traps : null;
          // (objets issus d'un autre contexte vm : on compare les coûts, pas les objets)
          assert.equal(g._dijkstraPath(from, to, extra)?.cost, L._dijkstraPath.call(g, from, to, extra)?.cost, `_dijkstraPath vers ${key(to)}`);
          paths++;
        }
      },
    });
  }
  assert.ok(states > 500 && paths > 3000, `${states} états / ${paths} chemins`);
});

test('aliasing : aucun objet (hors héros) partagé entre deux endroits de l\'état', async () => {
  const { findAliases } = await import('../engine/clone.js');
  for (const seed of [71, 72]) {
    const g = newGame({ seed });
    randomPlayout(g, seed, { maxActions: 3000, onApplied: () => assert.deepEqual(findAliases(g), []) });
  }
});

test('clone() est indépendant et a le même hash ; le hash ne dépend pas de l\'ordre des clés', () => {
  const g = newGame({ seed: 5 });
  randomPlayout(g, 9, { maxActions: 800 });
  const c = g.clone();
  assert.equal(c.hash(), g.hash());
  assert.equal(c.currentHero.instanceId, g.currentHero.instanceId);
  assert.ok(c.players[0].heroes.includes(c.currentHero) || c.players[1].heroes.includes(c.currentHero),
    'currentHero du clone doit pointer vers un héros du clone (références préservées)');
  const h0 = g.hash();
  randomPlayout(c, 10, { maxActions: 200 });
  assert.equal(g.hash(), h0, 'jouer sur le clone ne doit pas modifier l\'original');
  // Ordre des clés : reconstruire un objet avec les clés dans un autre ordre
  const hero = g.players[0].heroes[0];
  const entries = Object.entries(hero).reverse();
  for (const k of Object.keys(hero)) delete hero[k];
  for (const [k, v] of entries) hero[k] = v;
  assert.equal(g.hash(), h0);
});

test('les actions refusées n\'ont aucun effet (état et RNG inchangés)', () => {
  let rejected = 0, accepted = 0;
  for (const seed of [21, 22]) {
    const g = newGame({ seed });
    randomPlayout(g, seed, {
      maxActions: 1500,
      onApplied: () => {
        if (g.isTerminal()) return;
        const h = g.hash(), r = g.rng.state;
        for (const a of g.legalActions()) {
          if (a.type === 'END_TURN') continue;
          const c = g.clone();
          if (c.apply(a)) { accepted++; continue; }
          rejected++;
          assert.equal(c.hash(), h, `action refusée avec effet de bord : ${JSON.stringify(a)}`);
          assert.equal(c.rng.state, r, `action refusée qui consomme le RNG : ${JSON.stringify(a)}`);
        }
      },
    });
  }
  assert.ok(accepted > 0);
  console.log(`    actions pseudo-légales : ${accepted} acceptées, ${rejected} refusées (${(100 * rejected / (accepted + rejected)).toFixed(1)} %)`);
});

test('légalité : les actions hors CAST générées sont toutes acceptées ; le mode strict ne garde que des CAST acceptés', () => {
  const g = newGame({ seed: 31 });
  let checked = 0;
  randomPlayout(g, 31, {
    maxActions: 1200,
    onApplied: () => {
      if (g.isTerminal()) return;
      for (const a of g.legalActions({ strict: true })) {
        assert.ok(g.clone().apply(a), `action générée refusée : ${JSON.stringify(a)}`);
        checked++;
      }
    },
  });
  assert.ok(checked > 1000);
});

test('légalité : achats — exactement les objets que buyItem() accepte', () => {
  const g = newGame({ seed: 41 });
  randomPlayout(g, 41, { maxActions: 300 });
  let tested = 0;
  for (let i = 0; i < 40 && !g.isTerminal(); i++) {
    const legalBuys = new Set(g.legalActions().filter(a => a.type === 'BUY').map(a => a.item));
    // tout objet que buyItem() accepte (hors formes « notBuyable ») doit figurer dans la liste, et seulement eux
    for (const id of Object.keys(ITEMS)) {
      if (ITEMS[id].notBuyable) continue;
      const ok = g.clone().buyItem(id);
      assert.equal(legalBuys.has(id), ok, `incohérence achat ${id}`);
      tested++;
    }
    g.apply({ type: 'END_TURN' });
  }
  assert.ok(tested > 0);
});

test('sorts de zone : pré-filtres et fusion par direction ne perdent aucun coup valide', async () => {
  const { rawCastCandidates } = await import('../engine/actions.js');
  let raw = 0, recovered = 0, step = 0;
  for (const seed of [81, 82, 83]) {
    const g = newGame({ seed });
    randomPlayout(g, seed, {
      maxActions: 2500,
      onApplied: () => {
        if (g.phase !== 'playing' || !g.currentHero || (++step % 4)) return; // 1 état sur 4
        const generated = g.legalActions().filter(a => a.type === 'CAST');
        for (const spell of g.currentHero.spells) {
          const cands = rawCastCandidates(g, spell);
          if (!cands.length) continue;
          const outcomes = new Set();
          for (const a of generated) if (a.spell === spell.id) { const c = g.clone(); if (c.apply(a)) outcomes.add(c.hash()); }
          for (const a of cands) {
            raw++;
            const c = g.clone();
            if (!c.apply(a)) continue;
            recovered++;
            assert.ok(outcomes.has(c.hash()), `coup valide perdu : ${JSON.stringify(a)} (${spell.targetType})`);
          }
        }
      },
    });
  }
  assert.ok(raw > 1000 && recovered > 50, `trop peu de cas testés (${raw} / ${recovered})`);
});

test('correctifs validés : « Changement de proie » refusé et Casque du Nécromentien sans effet', () => {
  // Appel direct de castSpell (comme l'interface), sans l'atomicité de apply()
  const teams = [['solo_1', 'roam_1', 'mage_1', 'dpt_5', 'support_1'], ['solo_2', 'roam_2', 'mage_2', 'dpt_1', 'support_2']];
  let refused = 0;
  for (const seed of [91, 92, 93, 94]) {
    const g = newGame({ seed, setup: { teams, runes: {} } });
    randomPlayout(g, seed, {
      maxActions: 2500,
      onApplied: () => {
        const h = g.currentHero;
        if (g.phase !== 'playing' || h?.id !== 'dpt_5') return;
        const spell = h.spells.find(s => s.id === 'quackshot_w');
        for (const e of g._getEnemies(h.playerIdx)) {
          const c = g.clone();
          c._spellDmgContext = false; c._toucherMagiqueReady = false;
          // Casque : passif armé par le lancer ; Torche Sombre : DoT posé par les dégâts du sort
          c.currentHero.items.push('casque_necrometien', 'torche_sombre');
          const before = c.hash();
          const ce = c.players.flatMap(p => p.heroes).find(x => x.instanceId === e.instanceId);
          if (c.castSpell(spell, { hero: ce })) continue;
          refused++;
          assert.equal(c.hash(), before, 'un Changement de proie refusé ne doit avoir aucun effet');
        }
      },
    });
  }
  assert.ok(refused > 20, `trop peu de lancers refusés testés (${refused})`);
});

test('draft : l\'IA peut exclure les héros génériques ; PICK exige une rune', () => {
  const g = newGame({ seed: 1 });
  const bans = g.legalActions({ excludeGeneric: true });
  assert.ok(bans.length > 0 && bans.every(a => a.type === 'BAN' && !isGenericHero(a.hero)));
  const generic = Object.keys(HERO_TYPES).filter(isGenericHero);
  assert.equal(generic.length, 10);   // 15 avant 1.7.0 (Taarav, Nejir, Penelope, Onys, Atrenus), 18 avant Zaler (dpt_7), 17 avant Nova (support_7), 16 avant Aegis (solo_8)
  assert.ok(g.legalActions().some(a => isGenericHero(a.hero)), 'les humains peuvent toujours les drafter');
  while (g.draft.phase === 'ban') g.apply(g.legalActions()[0]);
  assert.equal(g.apply({ type: 'PICK', hero: g.legalActions()[0].hero }), false, 'PICK sans rune refusé');
});

test('undo() restaure exactement l\'état précédent', () => {
  const g = newGame({ seed: 77 });
  randomPlayout(g, 77, { maxActions: 400 });
  const hashes = [];
  for (let i = 0; i < 30 && !g.isTerminal(); i++) {
    const acts = g.legalActions({ strict: true });
    const a = acts[(i * 7) % acts.length];
    hashes.push(g.hash());
    assert.ok(g.apply(a, { undoable: true }));
  }
  while (hashes.length) {
    assert.ok(g.undo());
    assert.equal(g.hash(), hashes.pop());
  }
  assert.equal(g.undo(), false);
});

test('API : isTerminal / winner / currentPlayer / currentUnit', () => {
  const g = newGame({ seed: 3 });
  assert.equal(g.currentPlayer(), 0);
  assert.equal(g.currentUnit(), null);
  randomPlayout(g, 3, { maxActions: 100000 });
  assert.ok(g.isTerminal());
  assert.ok([0, 1, null].includes(g.winner()));
  assert.equal(g.currentPlayer(), -1);
});

test('setup direct (sans draft) pour les formats d\'entraînement', () => {
  const teams = [['solo_1', 'roam_1', 'mage_1', 'dpt_1', 'support_1'], ['solo_2', 'roam_2', 'mage_2', 'dpt_2', 'support_2']];
  const g = newGame({ seed: 9, setup: { teams, runes: { solo_1: Object.keys(RUNES)[0] } } });
  assert.equal(g.phase, 'playing');
  assert.equal(g.players[0].heroes[0].runeId, Object.keys(RUNES)[0]);
  randomPlayout(g, 9, { maxActions: 300 });
  assert.equal(fromReplay(toReplay(g)).hash(), g.hash());
});
