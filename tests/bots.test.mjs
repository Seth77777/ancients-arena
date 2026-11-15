// ============================================================
// Tests Phase 2 : interface de bot, bots de référence, parties, arène, Elo
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newGame, fromReplay, isGenericHero } from '../engine/index.js';
import { createBot, BOTS } from '../ai/registry.js';
import { playMatch } from '../ai/match.js';
import { computeRatings, addResult, wilson } from '../ai/elo.js';
import { runArena } from '../tools/arena.js';
import { randomPlayout } from './helpers.mjs';

test('chaque bot renvoie une action acceptée par les règles, sans modifier l\'état', () => {
  for (const name of Object.keys(BOTS)) {
    const bot = createBot(name);
    if (bot.async) continue; // AZBot (asynchrone, réseau ONNX) : testé dans tests/az.test.mjs
    for (const seed of [1, 2]) {
      bot.newGame(seed);
      const g = newGame({ seed });
      let checked = 0;
      randomPlayout(g, seed, {
        maxActions: 1500,
        onApplied: () => {
          if (g.isTerminal() || checked++ % 7) return;
          const h = g.hash();
          const a = bot.chooseAction(g, { timeBudgetMs: 50 });
          assert.equal(g.hash(), h, `${name} a modifié l'état`);
          assert.ok(g.clone().apply(a), `${name} : action refusée ${JSON.stringify(a)}`);
          if (a.type === 'BAN' || a.type === 'PICK') assert.ok(!isGenericHero(a.hero), 'héros générique drafté par l\'IA');
        },
      });
      assert.ok(checked > 50);
    }
  }
});

test('une partie entre bots est reproductible et son replay rejoue le même état', () => {
  const run = () => playMatch([createBot('greedy'), createBot('random')], { seed: 7 });
  const a = run(), b = run();
  assert.equal(a.winner, b.winner);
  assert.deepEqual(a.replay.actions, b.replay.actions);
  const g = fromReplay(a.replay);
  assert.ok(g.isTerminal());
  assert.equal(g.winner(), a.winner);
  assert.deepEqual(a.illegal, [0, 0], 'aucune action refusée');
});

test('Elo (Bradley-Terry) : cohérent avec les scores, ancré sur random = 1000', () => {
  const t = {};
  for (let i = 0; i < 75; i++) addResult(t, 'greedy', 'random', 'greedy');
  for (let i = 0; i < 25; i++) addResult(t, 'greedy', 'random', 'random');
  const r = computeRatings(t, { prior: 0 });
  const by = Object.fromEntries(r.map(x => [x.bot, x]));
  assert.equal(by.random.elo, 1000);
  // 75 % de score ↔ +191 Elo
  assert.ok(Math.abs(by.greedy.elo - 1191) <= 2, `greedy = ${by.greedy.elo}`);
  // transitivité sur 3 bots + a priori qui évite l'infini à 100 %
  for (let i = 0; i < 30; i++) addResult(t, 'planner', 'greedy', 'planner');
  const r2 = computeRatings(t);
  assert.deepEqual(r2.map(x => x.bot), ['planner', 'greedy', 'random']);
  assert.ok(Number.isFinite(r2[0].elo));
  const [lo, hi] = wilson(80, 100);
  assert.ok(lo < 0.8 && hi > 0.8 && lo > 0.7);
});

test('arène : parallèle, camps alternés, replays + résultats + classement sauvegardés', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-test-'));
  try {
    const s = await runArena({ botA: 'greedy', botB: 'random', games: 4, workers: 2, seed: 3, out, quiet: true });
    assert.equal(s.games, 4);
    assert.equal(s.crashes, 0);
    assert.equal(s.asP1.w + s.asP1.d + s.asP1.l, 2, 'A joue 2 parties en J1');
    assert.equal(s.asP2.w + s.asP2.d + s.asP2.l, 2, 'A joue 2 parties en J2');
    const idx = JSON.parse(fs.readFileSync(path.join(s.replayDir, 'index.json'), 'utf8'));
    assert.equal(idx.games.length, 4);
    for (const gm of idx.games) {
      const replay = JSON.parse(fs.readFileSync(path.join(s.replayDir, gm.file), 'utf8'));
      const g = fromReplay(replay);
      assert.equal(g.winner() === null ? null : [gm.p1, gm.p2][g.winner()], gm.winner, 'le replay redonne le même vainqueur');
    }
    const table = JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'));
    const e = Object.values(table)[0];
    assert.equal(e.winsA + e.winsB + e.draws, 4);
    const ratings = JSON.parse(fs.readFileSync(path.join(out, 'ratings.json'), 'utf8')).ratings;
    assert.deepEqual(ratings.map(x => x.bot).sort(), ['greedy', 'random']);
    // Les résultats se cumulent d'une arène à l'autre
    await runArena({ botA: 'random', botB: 'greedy', games: 2, workers: 1, seed: 9, out, quiet: true });
    const t2 = JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8'));
    const e2 = Object.values(t2)[0];
    assert.equal(e2.winsA + e2.winsB + e2.draws, 6);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
