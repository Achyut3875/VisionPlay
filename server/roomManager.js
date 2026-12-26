import { WebSocketServer } from 'ws';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 500;
const HEARTBEAT_MS = 25000;
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000;

function generateRoomCode(existing) {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `R${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function safeSend(ws, payload) {
  if (ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore transient write errors on closing sockets
    }
  }
}

export class RoomManager {
  constructor() {
    /** @type {Map<string, any>} */
    this.rooms = new Map();
    this.totalConnections = 0;
  }

  getStats() {
    let players = 0;
    for (const room of this.rooms.values()) {
      players += room.players.size;
    }
    return {
      activeRooms: this.rooms.size,
      onlinePlayers: players,
      maxRooms: MAX_ROOMS,
    };
  }

  attachToServer(httpServer, path = '/ws') {
    const wss = new WebSocketServer({
      noServer: true,
      maxPayload: 512 * 1024, // 512 KB max message (supports scanned sketch sync)
    });

    httpServer.on('upgrade', (req, socket, head) => {
      const reqUrl = req.url || '';
      if (!reqUrl.startsWith(path)) return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    });

    wss.on('connection', (ws) => {
      this.totalConnections++;
      ws.isAlive = true;
      ws.clientId = `c_${Math.random().toString(36).slice(2, 10)}`;
      ws.roomCode = null;
      ws.lastMsgTs = 0;
      ws.msgBucket = 0;

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        // Lightweight rate-limit guard (max ~120 msgs/sec per socket)
        const now = Date.now();
        if (now - ws.lastMsgTs > 1000) {
          ws.lastMsgTs = now;
          ws.msgBucket = 0;
        }
        ws.msgBucket++;
        if (ws.msgBucket > 140) return;

        let msg;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }
        this.handleMessage(ws, msg);
      });

      ws.on('close', () => {
        this.leaveRoom(ws);
      });

      ws.on('error', () => {
        this.leaveRoom(ws);
      });

      safeSend(ws, {
        type: 'welcome',
        clientId: ws.clientId,
        stats: this.getStats(),
      });
    });

    const interval = setInterval(() => {
      const now = Date.now();
      for (const client of wss.clients) {
        if (client.isAlive === false) {
          client.terminate();
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
      for (const [code, room] of this.rooms.entries()) {
        if (room.players.size === 0 || now - room.lastActivity > ROOM_IDLE_TTL_MS) {
          this.rooms.delete(code);
        }
      }
    }, HEARTBEAT_MS);

    wss.on('close', () => clearInterval(interval));
    return wss;
  }

  pickOpenSlot(room) {
    const used = new Set();
    for (const p of room.players.values()) used.add(p.slot);
    const maxSlots = room.playMode === '2v2' ? ['p1', 'p2', 'p3', 'p4'] : ['p1', 'p2'];
    for (const slot of maxSlots) {
      if (!used.has(slot)) return slot;
    }
    return null;
  }

  slotTeam(slot) {
    return slot === 'p1' || slot === 'p3' ? 'blue' : 'red';
  }

  serializeRoster(room) {
    return Array.from(room.players.values()).map((p) => ({
      clientId: p.clientId,
      name: p.name,
      slot: p.slot,
      team: p.team,
      isHost: p.clientId === room.hostId,
    }));
  }

  broadcastRoom(room, payload, excludeClientId = null) {
    for (const p of room.players.values()) {
      if (excludeClientId && p.clientId === excludeClientId) continue;
      safeSend(p.ws, payload);
    }
  }

  handleMessage(ws, msg) {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'create_room') {
      if (this.rooms.size >= MAX_ROOMS) {
        safeSend(ws, { type: 'error', message: 'Server room capacity reached. Try again shortly.' });
        return;
      }
      this.leaveRoom(ws);

      const code = generateRoomCode(this.rooms);
      const playMode = msg.playMode === '2v2' ? '2v2' : '1v1';
      const genre =
        msg.genre === 'shooter' || msg.genre === 'arena360' ? msg.genre : 'arcade';
      const playerName = String(msg.name || 'Player 1').trim().slice(0, 18) || 'Player 1';

      const room = {
        code,
        hostId: ws.clientId,
        playMode,
        genre,
        level: msg.level || null,
        players: new Map(),
        lastActivity: Date.now(),
      };

      room.players.set(ws.clientId, {
        clientId: ws.clientId,
        name: playerName,
        slot: 'p1',
        team: 'blue',
        ws,
      });

      this.rooms.set(code, room);
      ws.roomCode = code;

      safeSend(ws, {
        type: 'room_joined',
        code,
        slot: 'p1',
        team: 'blue',
        isHost: true,
        playMode: room.playMode,
        genre: room.genre,
        level: room.level,
        roster: this.serializeRoster(room),
      });
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase().slice(0, 6);
      const room = this.rooms.get(code);
      if (!room) {
        safeSend(ws, { type: 'error', message: `Room "${code}" not found. Check the 4-letter code.` });
        return;
      }

      this.leaveRoom(ws);
      const slot = this.pickOpenSlot(room);
      if (!slot) {
        safeSend(ws, {
          type: 'error',
          message: `Room "${code}" is full (${room.playMode === '2v2' ? '4/4' : '2/2'} players).`,
        });
        return;
      }

      const team = this.slotTeam(slot);
      const defaultName = `Player ${slot.slice(1)}`;
      const playerName = String(msg.name || defaultName).trim().slice(0, 18) || defaultName;

      room.players.set(ws.clientId, {
        clientId: ws.clientId,
        name: playerName,
        slot,
        team,
        ws,
      });
      room.lastActivity = Date.now();
      ws.roomCode = code;

      const roster = this.serializeRoster(room);

      safeSend(ws, {
        type: 'room_joined',
        code,
        slot,
        team,
        isHost: false,
        playMode: room.playMode,
        genre: room.genre,
        level: room.level,
        roster,
      });

      this.broadcastRoom(
        room,
        {
          type: 'roster_update',
          code,
          hostId: room.hostId,
          roster,
        },
        ws.clientId
      );
      return;
    }

    if (msg.type === 'leave_room') {
      this.leaveRoom(ws);
      return;
    }

    // Room-scoped real-time messages
    const room = ws.roomCode ? this.rooms.get(ws.roomCode) : null;
    if (!room) return;
    room.lastActivity = Date.now();
    const sender = room.players.get(ws.clientId);
    if (!sender) return;

    if (msg.type === 'client_input') {
      // Guest -> Host real-time control packet
      const host = room.players.get(room.hostId);
      if (host && host.clientId !== ws.clientId) {
        safeSend(host.ws, {
          type: 'remote_input',
          slot: sender.slot,
          input: msg.input,
        });
      }
      return;
    }

    if (msg.type === 'host_state') {
      // Host -> All Guests authoritative snapshot (~25-30Hz)
      if (ws.clientId !== room.hostId) return;
      this.broadcastRoom(
        room,
        {
          type: 'state_snapshot',
          state: msg.state,
        },
        ws.clientId
      );
      return;
    }

    if (msg.type === 'sync_config') {
      // Host changed level / sketch / genre / playMode -> sync everyone immediately
      if (ws.clientId !== room.hostId) return;
      if (msg.level) room.level = msg.level;
      if (msg.genre === 'arcade' || msg.genre === 'shooter' || msg.genre === 'arena360') {
        room.genre = msg.genre;
      }
      if (msg.playMode === '1v1' || msg.playMode === '2v2') {
        room.playMode = msg.playMode;
      }
      this.broadcastRoom(
        room,
        {
          type: 'config_updated',
          level: room.level,
          genre: room.genre,
          playMode: room.playMode,
        },
        ws.clientId
      );
      return;
    }

    if (msg.type === 'rematch') {
      if (ws.clientId !== room.hostId) return;
      this.broadcastRoom(room, { type: 'rematch' }, ws.clientId);
    }
  }

  leaveRoom(ws) {
    const code = ws.roomCode;
    if (!code) return;
    ws.roomCode = null;
    const room = this.rooms.get(code);
    if (!room) return;

    room.players.delete(ws.clientId);
    if (room.players.size === 0) {
      this.rooms.delete(code);
      return;
    }

    // Automatic host migration if the host leaves
    if (room.hostId === ws.clientId) {
      const nextHost = room.players.values().next().value;
      if (nextHost) {
        room.hostId = nextHost.clientId;
      }
    }

    this.broadcastRoom(room, {
      type: 'roster_update',
      code,
      hostId: room.hostId,
      roster: this.serializeRoster(room),
    });
  }
}
