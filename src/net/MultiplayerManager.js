const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'apex3d-room-';

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

export class MultiplayerManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.maxPlayers = 6;
    this.minPlayers = 2;

    this.peer = null;
    this.isHost = false;
    this.roomCode = '';
    this.localId = '';
    this.totalLaps = 3;
    this.inRace = false;

    // Host state
    this.players = new Map(); // id -> { id, name, color, isHost, conn, state }
    this.broadcastTimer = null;

    // Guest state
    this.hostConn = null;
    this.lobbyPlayers = [];
  }

  _ensurePeerLib() {
    if (typeof window.Peer === 'undefined') {
      throw new Error('PeerJS 尚未載入，請確認網路連線後重新整理頁面。');
    }
  }

  getInviteUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.roomCode);
    return url.toString();
  }

  createRoom(nickname, color, totalLaps = 3) {
    this._ensurePeerLib();
    this.leaveRoom();

    this.isHost = true;
    this.roomCode = generateRoomCode();
    this.totalLaps = totalLaps;
    this.inRace = false;

    const peerId = `${PEER_PREFIX}${this.roomCode}`;

    return new Promise((resolve, reject) => {
      const peer = new window.Peer(peerId, { debug: 1 });
      this.peer = peer;
      let settled = false;

      peer.on('open', (id) => {
        if (settled) return;
        settled = true;
        this.localId = id;
        this.players.set(id, {
          id,
          name: nickname || '房主',
          color,
          isHost: true,
          conn: null,
          state: null,
        });
        this._emitLobbyUpdate();
        resolve({ roomCode: this.roomCode, inviteUrl: this.getInviteUrl() });
      });

      peer.on('connection', (conn) => this._handleIncomingConnection(conn));

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          reject(new Error(`建立房間失敗：${err.type || err.message}`));
        } else if (this.callbacks.onError) {
          this.callbacks.onError(`連線異常：${err.type || err.message}`);
        }
      });
    });
  }

  joinRoom(rawCode, nickname, color) {
    this._ensurePeerLib();
    this.leaveRoom();

    const code = String(rawCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      return Promise.reject(new Error('請輸入正確的 4 碼房間代碼。'));
    }

    this.isHost = false;
    this.roomCode = code;
    this.inRace = false;
    const hostPeerId = `${PEER_PREFIX}${code}`;

    return new Promise((resolve, reject) => {
      const peer = new window.Peer({ debug: 1 });
      this.peer = peer;
      let settled = false;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.leaveRoom();
          reject(new Error('連線逾時，請確認房號是否正確或房主仍在線上。'));
        }
      }, 10000);

      peer.on('open', (id) => {
        this.localId = id;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          conn.send({
            type: 'JOIN',
            name: nickname || '車手',
            color,
          });
        });

        conn.on('data', (msg) => {
          if (msg.type === 'JOIN_ACCEPTED') {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              this.lobbyPlayers = msg.lobby.players;
              this.totalLaps = msg.lobby.totalLaps;
              this._emitLobbyUpdate();
              resolve({ roomCode: this.roomCode, inviteUrl: this.getInviteUrl() });
            }
          } else if (msg.type === 'JOIN_REJECTED') {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              this.leaveRoom();
              reject(new Error(msg.reason || '無法加入房間'));
            }
          } else {
            this._handleGuestMessage(msg);
          }
        });

        conn.on('close', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(new Error('與房主的連線已中斷。'));
          } else if (this.callbacks.onDisconnected) {
            this.callbacks.onDisconnected('房主已關閉房間或連線中斷。');
          }
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(new Error('無法連線至房間，請確認房號正確。'));
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          const msg = err.type === 'peer-unavailable'
            ? '找不到此房間代碼，請確認房號是否輸入正確。'
            : `連線失敗：${err.type || err.message}`;
          reject(new Error(msg));
        }
      });
    });
  }

  _handleIncomingConnection(conn) {
    conn.on('data', (msg) => {
      if (!msg || !msg.type) return;

      if (msg.type === 'JOIN') {
        if (this.inRace) {
          conn.send({ type: 'JOIN_REJECTED', reason: '此房間比賽已經開始，請等待下一局！' });
          setTimeout(() => conn.close(), 200);
          return;
        }
        if (this.players.size >= this.maxPlayers) {
          conn.send({ type: 'JOIN_REJECTED', reason: `房間已滿（上限 ${this.maxPlayers} 人）。` });
          setTimeout(() => conn.close(), 200);
          return;
        }

        const safeName = String(msg.name || '車手').slice(0, 14);
        this.players.set(conn.peer, {
          id: conn.peer,
          name: safeName,
          color: msg.color || '#2563eb',
          isHost: false,
          conn,
          state: null,
        });

        conn.send({
          type: 'JOIN_ACCEPTED',
          playerId: conn.peer,
          roomCode: this.roomCode,
          lobby: this._getLobbyPayload(),
        });
        this._broadcastLobby();
        this._emitLobbyUpdate();
      } else if (msg.type === 'STATE') {
        const entry = this.players.get(conn.peer);
        if (entry) {
          entry.state = msg.state;
        }
      }
    });

    conn.on('close', () => {
      if (this.players.has(conn.peer)) {
        this.players.delete(conn.peer);
        if (this.inRace && this.callbacks.onPlayerLeft) {
          this.callbacks.onPlayerLeft(conn.peer);
        }
        this._broadcastLobby();
        this._emitLobbyUpdate();
      }
    });
  }

  _handleGuestMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'LOBBY_UPDATE') {
      this.lobbyPlayers = msg.lobby.players;
      this.totalLaps = msg.lobby.totalLaps;
      this.inRace = msg.lobby.inRace;
      this._emitLobbyUpdate();
    } else if (msg.type === 'RACE_START') {
      this.inRace = true;
      this.totalLaps = msg.totalLaps;
      if (this.callbacks.onRaceStart) {
        this.callbacks.onRaceStart(msg);
      }
    } else if (msg.type === 'STATE_SNAPSHOT') {
      if (this.callbacks.onStateSnapshot) {
        this.callbacks.onStateSnapshot(msg.states);
      }
    } else if (msg.type === 'RETURN_TO_LOBBY') {
      this.inRace = false;
      this.lobbyPlayers = msg.lobby.players;
      this.totalLaps = msg.lobby.totalLaps;
      this._emitLobbyUpdate();
      if (this.callbacks.onReturnToLobby) {
        this.callbacks.onReturnToLobby(msg.lobby);
      }
    }
  }

  _getLobbyPayload() {
    const list = this.isHost
      ? Array.from(this.players.values()).map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          isHost: p.isHost,
        }))
      : this.lobbyPlayers;

    return {
      roomCode: this.roomCode,
      totalLaps: this.totalLaps,
      inRace: this.inRace,
      players: list,
      maxPlayers: this.maxPlayers,
      minPlayers: this.minPlayers,
    };
  }

  _emitLobbyUpdate() {
    if (this.callbacks.onLobbyUpdate) {
      this.callbacks.onLobbyUpdate(this._getLobbyPayload());
    }
  }

  _broadcast(payload) {
    if (!this.isHost) return;
    for (const p of this.players.values()) {
      if (!p.isHost && p.conn && p.conn.open) {
        p.conn.send(payload);
      }
    }
  }

  _broadcastLobby() {
    this._broadcast({
      type: 'LOBBY_UPDATE',
      lobby: this._getLobbyPayload(),
    });
  }

  setTotalLaps(laps) {
    if (!this.isHost) return;
    this.totalLaps = laps;
    this._broadcastLobby();
    this._emitLobbyUpdate();
  }

  canStartMatch() {
    if (!this.isHost) return false;
    return this.players.size >= this.minPlayers;
  }

  startMatch() {
    if (!this.canStartMatch()) {
      return false;
    }
    this.inRace = true;
    const gridOrder = Array.from(this.players.values()).map((p, idx) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      slotIndex: idx,
    }));

    const payload = {
      type: 'RACE_START',
      totalLaps: this.totalLaps,
      gridOrder,
    };

    this._broadcast(payload);
    this._startHostStateBroadcast();

    if (this.callbacks.onRaceStart) {
      this.callbacks.onRaceStart(payload);
    }
    return true;
  }

  returnAllToLobby() {
    if (!this.isHost) return;
    this.inRace = false;
    this._stopHostStateBroadcast();
    for (const p of this.players.values()) {
      p.state = null;
    }
    const lobby = this._getLobbyPayload();
    this._broadcast({ type: 'RETURN_TO_LOBBY', lobby });
    this._emitLobbyUpdate();
    if (this.callbacks.onReturnToLobby) {
      this.callbacks.onReturnToLobby(lobby);
    }
  }

  sendLocalState(state) {
    if (!this.peer || !this.inRace) return;
    if (this.isHost) {
      const hostEntry = this.players.get(this.localId);
      if (hostEntry) hostEntry.state = state;
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send({ type: 'STATE', state });
    }
  }

  _startHostStateBroadcast() {
    this._stopHostStateBroadcast();
    this.broadcastTimer = setInterval(() => {
      if (!this.isHost || !this.inRace) return;
      const states = {};
      for (const p of this.players.values()) {
        if (p.state) {
          states[p.id] = p.state;
        }
      }
      this._broadcast({ type: 'STATE_SNAPSHOT', states });
      if (this.callbacks.onStateSnapshot) {
        this.callbacks.onStateSnapshot(states);
      }
    }, 50); // 20 Hz
  }

  _stopHostStateBroadcast() {
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
    }
  }

  leaveRoom() {
    this._stopHostStateBroadcast();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch (_) {}
      this.hostConn = null;
    }
    for (const p of this.players.values()) {
      if (p.conn) {
        try { p.conn.close(); } catch (_) {}
      }
    }
    this.players.clear();
    this.lobbyPlayers = [];
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
      this.peer = null;
    }
    this.isHost = false;
    this.roomCode = '';
    this.localId = '';
    this.inRace = false;
  }
}
