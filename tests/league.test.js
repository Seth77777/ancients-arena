// Classement en ligne : stockage PostgreSQL (pg-mem) et fichier JSON, ELO, rapports de fin de partie
const test   = require('node:test');
const assert = require('node:assert');
const fs     = require('fs');
const os     = require('os');
const path   = require('path');
const { newDb } = require('pg-mem');
const { PgStore, FileStore } = require('../server/db');
const { createLeague, eloUpdate, normalizeKey, generateKey, aggregate, recommend, cleanPseudo } = require('../server/league');

const hero = (id, extra = {}) => ({ id, k: 1, d: 0, a: 2, gold: 900, dmg: 1200, heal: 0, items: ['epee_longue'], rune: null, ...extra });

function makeStores() {
  const { Pool } = newDb().adapters.createPg();
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aa-league-')), 'league.json');
  return [['postgres', new PgStore(null, Pool)], ['fichier', new FileStore(file)]];
}

test('clés : format, normalisation', () => {
  const k = generateKey();
  assert.match(k, /^AA-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.strictEqual(normalizeKey(k.toLowerCase().replace(/-/g, ' ')), k);
  assert.strictEqual(normalizeKey('AA-1234'), null);
  assert.strictEqual(cleanPseudo('  Jo  Ry '), 'Jo Ry');
  assert.strictEqual(cleanPseudo('<b>x</b>'), null);
  assert.strictEqual(cleanPseudo('민수'), null);          // trop court (3 caractères minimum)
  assert.strictEqual(cleanPseudo('김민수'), '김민수');
});

test('ELO : symétrique, favori gagne peu', () => {
  assert.deepStrictEqual(eloUpdate(1000, 1000, 1), [1016, 984]);
  const [a, b] = eloUpdate(1400, 1000, 1);
  assert.ok(a - 1400 < 5 && a + b === 2400);
  assert.deepStrictEqual(eloUpdate(1000, 1000, 0.5), [1000, 1000]);
});

test('agrégation : mêmes règles que Stats côté client', () => {
  const st = { bans: ['grolith'], heroes: { electro: { p: 0, phys: 100, mag: 50, heal: 0, shield: 0, k: 2, d: 1, a: 0, items: ['x'] } }, runes: [{ id: 'r', p: 1 }] };
  const { data, totalGames } = aggregate([{ winner: 0, stats: st }, { winner: 1, stats: st }]);
  assert.strictEqual(totalGames, 2);
  assert.deepStrictEqual([data.heroes.electro.games, data.heroes.electro.wins, data.heroes.grolith.bans], [2, 1, 2]);
  assert.deepStrictEqual(data.items.x, { picks: 2, wins: 1 });
  assert.deepStrictEqual(data.runes.r, { picks: 2, wins: 1 });
});

test('objets recommandés : pick, victoire, poids du récent', () => {
  const m = (winner, aItems, bItems) => ({ winner, result: { players: [[{ id: 'a', items: aItems }], [{ id: 'b', items: bItems }]] } });
  // du plus récent au plus ancien : « x » gagne dans les parties récentes, « y » seulement dans les anciennes
  const rows = [m(0, ['x'], ['y']), m(0, ['x'], ['y']), ...Array.from({ length: 150 }, () => m(1, ['x'], ['y']))];
  const r = recommend(rows);
  assert.strictEqual(r.a.games, 152);
  const ax = r.a.items.find(i => i.id === 'x');
  assert.strictEqual(ax.pr, 100);                       // toujours en fin de partie
  assert.ok(ax.wr > 2 / 152 * 100);                     // les 2 victoires récentes pèsent plus que 2/152
  // objet joué une seule fois et gagnant : lissé, ne passe pas devant un objet très joué
  const r2 = recommend([m(0, ['rare', 'core'], []), ...Array.from({ length: 9 }, (_, i) => m(i % 2 ? 0 : 1, ['core'], []))]);
  assert.deepStrictEqual(r2.a.items.map(i => i.id), ['core', 'rare']);
  assert.strictEqual(recommend([]).a, undefined);
});

for (const [name, store] of makeStores()) {
  test(`stockage ${name} : profils, parties classées, abandon, partie locale`, async (t) => {
    const league = createLeague(store);
    await league.init();
    const { HERO_TYPES } = await import('../engine/data/heroes.js');
    const { EQUIPMENT } = await import('../engine/data/equipment.js');
    const ids = Object.keys(HERO_TYPES), item = Object.keys(EQUIPMENT)[0];

    // API servie par un vrai serveur Express sur un port libre
    const app = require('express')();
    app.use(require('express').json());
    app.use('/api', league.router);
    const srv = await new Promise(r => { const s = app.listen(0, () => r(s)); });
    t.after(() => { srv.closeAllConnections(); srv.close(); });
    const base = `http://127.0.0.1:${srv.address().port}/api`;
    const call = async (method, url, body, headers = {}) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: await res.json() };
    };
    const a = await call('POST', '/profile', { pseudo: 'Alice', country: 'fr' });
    const b = await call('POST', '/profile', { pseudo: 'Bob', country: 'KR' });
    assert.strictEqual(a.status, 200);
    assert.strictEqual(a.body.player.country, 'FR');
    assert.strictEqual((await call('POST', '/profile', { pseudo: 'alice', country: 'FR' })).status, 409);
    assert.strictEqual((await call('POST', '/profile', { pseudo: 'x', country: 'FR' })).status, 400);
    const login = await call('POST', '/login', { key: a.body.key.toLowerCase() });
    assert.strictEqual(login.body.player.pseudo, 'Alice');
    assert.strictEqual((await call('POST', '/login', { key: 'AA-AAAA-AAAA-AAAA-AAAA' })).status, 404);

    const pa = await league.playerFromKey(a.body.key), pb = await league.playerFromKey(b.body.key);

    // partie classée : rapports concordants → ELO
    const room = { playerIds: [pa.id, pb.id], players: [], ranked: true, started: true, reports: [null, null], finalized: false };
    let onFinal;
    const final = new Promise(r => { onFinal = r; });
    league.receiveReport(room, 0, {
      winner: 0, turns: 30,
      result: { players: [[hero(ids[0], { items: [item, 'faux_objet'] })], [hero(ids[1])]] },
      stats: { bans: [ids[2]], heroes: { [ids[0]]: { p: 0, phys: 10, mag: 0, heal: 0, shield: 0, k: 1, d: 0, a: 0, items: [item] }, [ids[1]]: { p: 1, phys: 5, mag: 0, heal: 0, shield: 0, k: 0, d: 1, a: 0, items: [] } }, runes: [] },
    }, onFinal);
    league.receiveReport(room, 1, { winner: 0 }, onFinal);   // le 2e rapport déclenche l'enregistrement
    const r1 = await final;
    assert.strictEqual(r1.status, 'ok');
    assert.deepStrictEqual(r1.elo, { before: [1000, 1000], after: [1016, 984] });

    // rapports contradictoires → contestée, pas d'ELO
    const room2 = { ...room, reports: [null, null], finalized: false };
    const f2 = new Promise(r => {
      league.receiveReport(room2, 0, { winner: 0, result: { players: [[hero(ids[0])], []] } }, r);
      league.receiveReport(room2, 1, { winner: 1 }, r);
    });
    assert.strictEqual((await f2).status, 'contested');
    assert.strictEqual((await f2).elo, null);

    // abandon en classée : défaite du joueur parti
    const room3 = { ...room, reports: [null, null], finalized: false };
    const r3 = await league.finalizeRoom(room3, { abandonIdx: 0 });
    assert.deepStrictEqual([r3.status, r3.winner], ['abandon', 1]);

    // partie locale : clé obligatoire, aucun effet sur l'ELO
    assert.strictEqual((await call('POST', '/matches', { winner: 1, result: { players: [[hero(ids[3])], [hero(ids[4])]] } })).status, 401);
    const loc = await call('POST', '/matches', { winner: 1, turns: 12, result: { players: [[hero(ids[3])], [hero(ids[4])]] },
      stats: { bans: [], heroes: { [ids[4]]: { p: 1, phys: 1, mag: 1, heal: 0, shield: 0, k: 0, d: 0, a: 0, items: [] } }, runes: [] } },
      { 'x-player-key': a.body.key });
    assert.strictEqual(loc.status, 200);

    // classement : Alice 1016 → 1016 - x (abandon) ; Bob ; ordre décroissant
    const lb = (await call('GET', '/leaderboard')).body.players;
    assert.strictEqual(lb.length, 2);
    assert.ok(lb[0].elo >= lb[1].elo);
    const alice = lb.find(p => p.pseudo === 'Alice');
    assert.deepStrictEqual([alice.rankedGames, alice.rankedWins, alice.rankedLosses], [2, 1, 1]);
    assert.strictEqual(alice.key_hash, undefined);

    // historique : 4 parties (classée, contestée, abandon, locale), objets inconnus filtrés
    const hist = (await call('GET', '/matches')).body;
    assert.deepStrictEqual(hist.matches.map(m => m.mode), ['local', 'ranked', 'ranked', 'ranked']);
    assert.deepStrictEqual(hist.matches[3].result.players[0][0].items, [item]);
    assert.strictEqual(hist.players[pa.id].pseudo, 'Alice');
    const prof = (await call('GET', '/players/bob')).body;
    assert.strictEqual(prof.matches.length, 3);              // la partie locale d'Alice n'est pas à Bob

    // statistiques : classée « ok » + locale (la contestée et l'abandon n'ont pas de détail)
    const stats = (await call('GET', '/stats')).body;
    assert.strictEqual(stats.totalGames, 2);
    assert.strictEqual(stats.data.heroes[ids[2]].bans, 1);
    assert.strictEqual(stats.data.heroes[ids[4]].wins, 1);

    // objets recommandés : la classée « ok » (objet valide seulement) et la locale
    const reco = (await call('GET', '/recommendations')).body;
    assert.strictEqual(reco.matches, 200);
    assert.deepStrictEqual(reco.heroes[ids[0]].items.map(i => i.id), [item]);
    assert.strictEqual(reco.heroes[ids[0]].items[0].wr, 100);

    // clé perdue : réinitialisation par l'administrateur
    process.env.ADMIN_TOKEN = 'secret-admin';
    assert.strictEqual((await call('POST', '/admin/reset-key', { pseudo: 'Bob' }, { 'x-admin-token': 'faux' })).status, 403);
    const reset = await call('POST', '/admin/reset-key', { pseudo: 'bob' }, { 'x-admin-token': 'secret-admin' });
    assert.strictEqual(reset.status, 200);
    assert.strictEqual((await call('POST', '/login', { key: b.body.key })).status, 404);      // ancienne clé refusée
    assert.strictEqual((await call('POST', '/login', { key: reset.body.key })).body.player.pseudo, 'Bob');
    delete process.env.ADMIN_TOKEN;
  });
}
