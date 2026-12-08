const express  = require('express');
const http     = require('http');
const { Server } = require('socket.io');
const path     = require('path');
const { createStore }  = require('./server/db');
const { createLeague } = require('./server/league');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server);

app.set('trust proxy', 1);          // Render : adresse IP réelle derrière le proxy
app.use(express.json({ limit: '200kb' }));

// Classement : profils, historique et statistiques partagés (voir server/league.js)
const league = createLeague(createStore());
app.use('/api', league.router);

// Appli de bureau : fichiers du jeu mis à jour fichier par fichier (desktop/content.js), avant les originaux
let contentMiddleware = null;
app.use((req, res, next) => contentMiddleware ? contentMiddleware(req, res, next) : next());

// Serve all static game files
app.use(express.static(path.join(__dirname)));

// rooms[code] = { sockets: [hostSocket|null, guestSocket|null], reconnectTimers: [null, null], lastState: null,
//                 playerIds: [id|null, id|null], players: [info|null, info|null], ranked, started,
//                 reports: [null, null], finalized }
const rooms = {};

function genCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function newRoom(sockets, { ranked = false } = {}) {
  return { sockets, reconnectTimers: [null, null], lastState: null, playerIds: [null, null], players: [null, null],
           ranked, started: false, reports: [null, null], finalized: false, reportTimer: null };
}

const RECONNECT_TIMEOUT_MS = 30000; // 30 secondes pour se reconnecter

// Profil (facultatif) envoyé par le client à la création / à l'entrée d'une salle
async function attachPlayer(socket, key) {
  try { socket.player = key ? await league.playerFromKey(key) : null; } catch (e) { socket.player = null; }
  return socket.player;
}

function setSeat(room, idx, socket) {
  room.playerIds[idx] = socket.player?.id ?? null;
  room.players[idx]   = league.publicInfo(socket.player);
}

// Résultat enregistré → les deux joueurs reçoivent l'ELO gagné / perdu
function announceResult(code, room) {
  return r => io.to(code).emit('match-recorded', { id: r.id, status: r.status, winner: r.winner, elo: r.elo, players: room.players });
}

// ── File d'attente des parties classées ──
let rankedQueue = [];   // sockets en attente (profil obligatoire)

function leaveQueue(socket) {
  rankedQueue = rankedQueue.filter(s => s !== socket);
}

function tryMatchmaking() {
  rankedQueue = rankedQueue.filter(s => s.connected);
  while (rankedQueue.length >= 2) {
    const a = rankedQueue.shift();
    const bIdx = rankedQueue.findIndex(s => s.player.id !== a.player.id);
    if (bIdx < 0) { rankedQueue.unshift(a); return; }
    const [b] = rankedQueue.splice(bIdx, 1);
    // Camps tirés au hasard (J1 a l'avantage) ; le joueur 0 est l'hôte
    const seats = Math.random() < 0.5 ? [a, b] : [b, a];
    let code; do { code = genCode(); } while (rooms[code]);
    const room = newRoom(seats, { ranked: true });
    room.started = true;
    rooms[code] = room;
    seats.forEach((s, idx) => {
      s.roomCode = code; s.playerIdx = idx; s.join(code);
      setSeat(room, idx, s);
    });
    seats.forEach((s, idx) => s.emit('ranked-matched', { code, playerIdx: idx, players: room.players }));
    console.log(`Partie classée ${code} : ${room.players[0].pseudo} contre ${room.players[1].pseudo}`);
  }
}

io.on('connection', socket => {
  console.log('Connexion:', socket.id);

  // Host creates a room — create-room(opts?, cb) ; opts = { key } pour lier son profil
  socket.on('create-room', async (opts, cb) => {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    if (typeof cb !== 'function') return;
    leaveQueue(socket);
    await attachPlayer(socket, opts?.key);
    const code = genCode();
    rooms[code] = newRoom([socket, null]);
    setSeat(rooms[code], 0, socket);
    socket.roomCode  = code;
    socket.playerIdx = 0;
    socket.join(code);
    cb({ code });
    console.log(`Room créée: ${code}`);
  });

  // Guest joins a room — join-room(code, opts?, cb)
  socket.on('join-room', async (code, opts, cb) => {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    if (typeof cb !== 'function') return;
    const key  = typeof code === 'string' ? code.toUpperCase() : '';
    const room = rooms[key];
    if (!room || room.ranked)       { cb({ error: 'Room introuvable' }); return; }
    if (room.sockets[0] === socket) { cb({ error: 'Tu ne peux pas rejoindre ta propre partie.' }); return; }
    if (room.sockets[1] && room.sockets[1] !== null) { cb({ error: 'Room pleine' }); return; }
    leaveQueue(socket);
    await attachPlayer(socket, opts?.key);
    room.sockets[1]  = socket;
    room.started     = true;
    setSeat(room, 1, socket);
    socket.roomCode  = key;
    socket.playerIdx = 1;
    socket.join(key);
    room.sockets[0]?.emit('guest-joined', { players: room.players });
    cb({ ok: true, players: room.players });
    console.log(`Joueur 2 rejoint: ${key}`);
  });

  // ── Parties classées ──
  socket.on('ranked-join', async (opts, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    const player = await attachPlayer(socket, opts?.key);
    if (!player) { cb({ error: 'KEY' }); return; }
    if (socket.roomCode && rooms[socket.roomCode]) { cb({ error: 'IN_ROOM' }); return; }
    // une seule entrée par profil (deuxième onglet : remplace la précédente)
    rankedQueue = rankedQueue.filter(s => s !== socket && s.player?.id !== player.id);
    rankedQueue.push(socket);
    cb({ ok: true, waiting: rankedQueue.length });
    tryMatchmaking();
  });

  socket.on('ranked-leave', cb => {
    leaveQueue(socket);
    if (typeof cb === 'function') cb({ ok: true });
  });

  // Rapport de fin de partie (les deux joueurs ; l'hôte joint le détail)
  socket.on('match-report', payload => {
    const code = socket.roomCode, room = code && rooms[code];
    if (!room) return;
    league.receiveReport(room, socket.playerIdx, payload, announceResult(code, room));
  });

  // Reconnexion à une room existante
  socket.on('reconnect-room', (code, playerIdx, cb) => {
    const key  = code?.toUpperCase();
    const room = rooms[key];
    if (!room) { cb({ error: 'Room introuvable ou expirée' }); return; }
    if (playerIdx !== 0 && playerIdx !== 1) { cb({ error: 'Room introuvable ou expirée' }); return; }

    // Annuler le timer de déconnexion pour ce joueur
    if (room.reconnectTimers[playerIdx]) {
      clearTimeout(room.reconnectTimers[playerIdx]);
      room.reconnectTimers[playerIdx] = null;
    }

    // Remettre le socket dans la room
    room.sockets[playerIdx] = socket;
    socket.roomCode  = key;
    socket.playerIdx = playerIdx;
    socket.join(key);

    // Notifier l'adversaire
    const otherSocket = room.sockets[playerIdx === 0 ? 1 : 0];
    if (otherSocket) otherSocket.emit('opponent-reconnected');

    cb({ ok: true, lastState: room.lastState, players: room.players });
    console.log(`Joueur ${playerIdx} reconnecté à ${key}`);
  });

  // Host broadcasts full state → relay to guest + cache
  socket.on('game-state', state => {
    const code = socket.roomCode;
    if (!code || !rooms[code] || socket.playerIdx !== 0) return;
    rooms[code].lastState = state;
    socket.to(code).emit('game-state', state);
  });

  // Guest sends action → relay to host
  socket.on('guest-action', action => {
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;
    const host = rooms[code].sockets[0];
    if (host) host.emit('guest-action', action);
  });

  socket.on('disconnect', () => {
    leaveQueue(socket);
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;
    const idx = socket.playerIdx;
    if (rooms[code].sockets[idx] !== socket) return;   // déjà remplacé par une reconnexion
    rooms[code].sockets[idx] = null;

    console.log(`Joueur ${idx} déconnecté de ${code} — attente ${RECONNECT_TIMEOUT_MS / 1000}s`);

    // Notifier l'adversaire qu'on est en train de se reconnecter
    socket.to(code).emit('opponent-reconnecting');

    // Laisser 30s pour se reconnecter avant de fermer la room
    rooms[code].reconnectTimers[idx] = setTimeout(async () => {
      const room = rooms[code];
      if (!room) return;
      console.log(`Room ${code} fermée (joueur ${idx} non reconnecté)`);
      // Partie non terminée : en classée, quitter = défaite ; sinon les rapports déjà reçus comptent
      if (!room.finalized && room.started) {
        try {
          const hasReport = room.reports.some(Boolean);
          const r = await league.finalizeRoom(room, hasReport ? {} : room.ranked ? { abandonIdx: idx } : {});
          if (r) announceResult(code, room)(r);
        } catch (e) { console.error('[league] abandon', e); }
      }
      socket.to(code).emit('opponent-disconnected');
      delete rooms[code];
    }, RECONNECT_TIMEOUT_MS);
  });
});

// Adresses IPv4 du PC (réseau local, Hamachi, ZeroTier, Radmin VPN…) à donner aux amis
function lanAddresses() {
  return Object.entries(require('os').networkInterfaces())
    .flatMap(([name, list]) => (list || []).filter(a => a.family === 'IPv4' && !a.internal)
      .map(a => ({ name, ip: a.address, hamachi: a.address.startsWith('25.') })));
}

// Démarre le serveur. Utilisé par `node server.js` (ci-dessous) et par l'appli de bureau (desktop/main.js).
//   port       : port voulu ; fallback = true → port libre au hasard s'il est déjà pris (appli de bureau)
//   host       : '127.0.0.1' pour jouer seul (aucune alerte du pare-feu), undefined = toutes les interfaces
//   tunnel     : { exe, onUrl, onLog } → lien Internet Cloudflare (server/tunnel.js)
//   middleware : sert les fichiers du jeu mis à jour (appli de bureau, desktop/content.js)
// Renvoie { port, addresses, stop() }.
let _leagueReady = null;
function startServer({ port = 3000, host, fallback = false, tunnel = null, middleware = null } = {}) {
  contentMiddleware = middleware;
  _leagueReady ??= league.init().catch(e => console.error('[league] initialisation impossible :', e.message));
  return _leagueReady.then(() => new Promise((resolve, reject) => {
    const onError = e => {
      if (e.code === 'EADDRINUSE' && fallback && port !== 0) { server.listen(0, host); return; }
      server.off('listening', onListening);
      reject(e);
    };
    const onListening = () => {
      server.off('error', onError);
      const actual = server.address().port;
      const tun = tunnel ? require('./server/tunnel').startTunnel(actual, tunnel) : null;
      resolve({
        port: actual,
        addresses: host === '127.0.0.1' ? [] : lanAddresses(),
        stop: () => new Promise(done => {
          tun?.stop();
          io.disconnectSockets(true);
          server.close(() => done());
        }),
      });
    };
    server.on('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  }));
}

module.exports = { startServer, lanAddresses };

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const tunnel = process.env.AA_TUNNEL === '1' ? { exe: process.env.AA_CLOUDFLARED } : null;  // lancer-serveur.bat
  startServer({ port: PORT, tunnel }).then(({ port, addresses }) => {
    console.log(`Ancients Arena en ligne : http://localhost:${port}`);
    // Partie entre amis sans hébergeur (Hamachi, ZeroTier, Radmin VPN, même box…) : adresses à leur donner
    if (addresses.length) {
      console.log('Adresses à donner à tes amis (même réseau ou même réseau Hamachi) :');
      addresses.forEach(a => console.log(`  http://${a.ip}:${port}   (${a.name}${a.hamachi ? ' — Hamachi' : ''})`));
    }
  }).catch(e => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.error(`\nLe port ${PORT} est déjà utilisé : un serveur Ancients Arena tourne sans doute déjà`
      + ' (autre fenêtre ouverte ?). Ferme-le puis relance.\n');
    process.exit(1);
  });
}
