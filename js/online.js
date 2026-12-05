// ============================================================
// ONLINE MODE — gestionnaire de socket côté client
// ============================================================

window.OnlineMode = {
  socket:    null,
  playerIdx: null,
  roomCode:  null,
  isHost:    false,
  active:    false,
  ranked:    false,   // partie classée (file d'attente)
  players:   null,    // [{ pseudo, country, elo } | null, …] — profils des deux joueurs

  connect(cb) {
    // déjà connecté (retour sur l'écran en ligne) : on garde le même socket
    if (this.socket) { if (this.socket.connected) cb(); return; }
    this.socket = io();
    this.socket.on('connect', () => {
      // Reconnexion automatique si on était déjà dans une room
      if (this.active && this.roomCode !== null && this.playerIdx !== null) {
        this._doReconnect();
      } else {
        cb();
      }
    });
    this._listen();
  },

  createRoom(cb) {
    this.socket.emit('create-room', { key: window.League?.profile?.key }, res => {
      if (res.code) {
        this.roomCode  = res.code;
        this.playerIdx = 0;
        this.isHost    = true;
        this.active    = true;
      }
      cb(res);
    });
  },

  joinRoom(code, cb) {
    this.socket.emit('join-room', code, { key: window.League?.profile?.key }, res => {
      if (res.ok) {
        this.players   = res.players || null;
        this.roomCode  = code.toUpperCase();
        this.playerIdx = 1;
        this.isHost    = false;
        this.active    = true;
      }
      cb(res);
    });
  },

  sendState(state) {
    // Fin de partie : l'hôte joint son tableau des scores (dégâts / soins suivis chez lui seul)
    // (game.serialize() renvoie une chaîne JSON : on l'enrichit seulement à la fin de partie)
    if (window.game?.phase === 'gameover' && window.game._matchResult) {
      const obj = typeof state === 'string' ? JSON.parse(state) : state;
      obj.matchResult = window.game._matchResult;
      state = typeof state === 'string' ? JSON.stringify(obj) : obj;
    }
    if (this.socket && this.active) this.socket.emit('game-state', state);
  },

  sendGuestAction(action) {
    if (this.socket && this.active) this.socket.emit('guest-action', action);
  },

  _doReconnect() {
    this.socket.emit('reconnect-room', this.roomCode, this.playerIdx, res => {
      if (res.ok) {
        if (res.players) this.players = res.players;
        document.dispatchEvent(new CustomEvent('online:reconnected'));
        if (res.lastState) {
          document.dispatchEvent(new CustomEvent('online:state', { detail: res.lastState }));
        }
      } else {
        // Room expirée, la partie est perdue
        document.dispatchEvent(new CustomEvent('online:disconnected'));
      }
    });
  },

  _listen() {
    this.socket.on('disconnect', () => {
      if (this.active) {
        document.dispatchEvent(new CustomEvent('online:reconnecting'));
      } else {
        window.League?.leaveQueue();   // le serveur nous a retirés de la file d'attente
      }
    });

    this.socket.on('guest-joined', info => {
      this.players = info?.players || null;
      document.dispatchEvent(new CustomEvent('online:guest-joined'));
    });

    // Partie classée : adversaire trouvé par le serveur (camps tirés au hasard ; joueur 0 = hôte)
    this.socket.on('ranked-matched', d => {
      this.roomCode  = d.code;
      this.playerIdx = d.playerIdx;
      this.isHost    = d.playerIdx === 0;
      this.active    = true;
      this.ranked    = true;
      this.players   = d.players;
      document.dispatchEvent(new CustomEvent('online:ranked-matched', { detail: d }));
    });

    // Résultat enregistré par le serveur (ELO gagné / perdu)
    this.socket.on('match-recorded', d =>
      document.dispatchEvent(new CustomEvent('online:match-recorded', { detail: d })));

    this.socket.on('game-state', state =>
      document.dispatchEvent(new CustomEvent('online:state', { detail: state })));

    this.socket.on('guest-action', action =>
      document.dispatchEvent(new CustomEvent('online:guest-action', { detail: action })));

    this.socket.on('opponent-reconnecting', () =>
      document.dispatchEvent(new CustomEvent('online:opponent-reconnecting')));

    this.socket.on('opponent-reconnected', () =>
      document.dispatchEvent(new CustomEvent('online:opponent-reconnected')));

    this.socket.on('opponent-disconnected', () =>
      document.dispatchEvent(new CustomEvent('online:disconnected')));
  }
};
