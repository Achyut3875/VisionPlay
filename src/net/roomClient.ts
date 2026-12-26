import type {
  GameGenre,
  LevelData,
  NetworkStateSnapshot,
  OnlineRoomInfo,
  OnlineRosterMember,
  PlayerSlot,
  RemotePlayerInput,
} from '../engine/types';

export interface RoomClientCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onRoomJoined: (
    room: OnlineRoomInfo,
    config: { level: LevelData | null; genre: GameGenre; playMode: '1v1' | '2v2' }
  ) => void;
  onRosterUpdate: (roster: OnlineRosterMember[], isHost: boolean) => void;
  onConfigUpdated: (config: {
    level: LevelData | null;
    genre: GameGenre;
    playMode: '1v1' | '2v2';
  }) => void;
  onStateSnapshot: (snapshot: NetworkStateSnapshot) => void;
  onRemoteInput: (slot: PlayerSlot, input: RemotePlayerInput) => void;
  onRematch: () => void;
  onError: (message: string) => void;
}

export function getDefaultWsUrl(): string {
  const configured = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (configured) return configured;
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export class OnlineRoomClient {
  private ws: WebSocket | null = null;
  private clientId: string | null = null;
  private callbacks: RoomClientCallbacks;
  private currentWsUrl: string;

  constructor(callbacks: RoomClientCallbacks, wsUrl?: string) {
    this.callbacks = callbacks;
    this.currentWsUrl = wsUrl || getDefaultWsUrl();
  }

  public getWsUrl(): string {
    return this.currentWsUrl;
  }

  public connect(wsUrl?: string): Promise<void> {
    if (wsUrl) this.currentWsUrl = wsUrl.trim();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    this.disconnect();
    this.callbacks.onStatusChange('connecting');

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.currentWsUrl);
      this.ws = ws;

      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          this.callbacks.onStatusChange('disconnected');
          reject(
            new Error(
              `Could not connect to multiplayer server (${this.currentWsUrl}). Run the VisionPlay backend server or set VITE_WS_URL.`
            )
          );
        }
      }, 6500);

      ws.onopen = () => {
        window.clearTimeout(timeout);
        if (!settled) {
          settled = true;
          this.callbacks.onStatusChange('connected');
          resolve();
        }
      };

      ws.onerror = () => {
        window.clearTimeout(timeout);
        if (!settled) {
          settled = true;
          this.callbacks.onStatusChange('disconnected');
          reject(
            new Error(
              `WebSocket server unreachable at ${this.currentWsUrl}. Start the backend (Docker / Render / npm start) or enter its wss:// URL.`
            )
          );
        }
      };

      ws.onclose = () => {
        this.callbacks.onStatusChange('disconnected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          this.handleMessage(msg);
        } catch {
          // Ignore malformed packet
        }
      };
    });
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave_room' }));
        }
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.callbacks.onStatusChange('disconnected');
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(params: {
    name: string;
    playMode: '1v1' | '2v2';
    genre: GameGenre;
    level: LevelData;
  }): void {
    // Strip large preview dataUrl to keep room payloads tiny & instant
    const leanLevel = { ...params.level, previewDataUrl: undefined };
    this.send({
      type: 'create_room',
      name: params.name,
      playMode: params.playMode,
      genre: params.genre,
      level: leanLevel,
    });
  }

  public joinRoom(code: string, name: string): void {
    this.send({
      type: 'join_room',
      code: code.trim().toUpperCase(),
      name,
    });
  }

  public sendGuestInput(input: RemotePlayerInput): void {
    this.send({ type: 'client_input', input });
  }

  public sendHostState(state: NetworkStateSnapshot): void {
    this.send({ type: 'host_state', state });
  }

  public syncHostConfig(params: {
    level: LevelData;
    genre: GameGenre;
    playMode: '1v1' | '2v2';
  }): void {
    const leanLevel = { ...params.level, previewDataUrl: undefined };
    this.send({
      type: 'sync_config',
      level: leanLevel,
      genre: params.genre,
      playMode: params.playMode,
    });
  }

  public sendRematch(): void {
    this.send({ type: 'rematch' });
  }

  private handleMessage(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'welcome':
        this.clientId = String(msg.clientId || '');
        break;
      case 'room_joined':
        this.callbacks.onRoomJoined(
          {
            code: String(msg.code),
            slot: msg.slot as PlayerSlot,
            team: msg.team as 'blue' | 'red',
            isHost: Boolean(msg.isHost),
            playMode: (msg.playMode === '2v2' ? '2v2' : '1v1') as '1v1' | '2v2',
            roster: (msg.roster as OnlineRosterMember[]) || [],
          },
          {
            level: (msg.level as LevelData | null) || null,
            genre: (msg.genre as GameGenre) || 'arcade',
            playMode: (msg.playMode === '2v2' ? '2v2' : '1v1') as '1v1' | '2v2',
          }
        );
        break;
      case 'roster_update':
        this.callbacks.onRosterUpdate(
          (msg.roster as OnlineRosterMember[]) || [],
          Boolean(this.clientId && msg.hostId === this.clientId)
        );
        break;
      case 'config_updated':
        this.callbacks.onConfigUpdated({
          level: (msg.level as LevelData | null) || null,
          genre: (msg.genre as GameGenre) || 'arcade',
          playMode: (msg.playMode === '2v2' ? '2v2' : '1v1') as '1v1' | '2v2',
        });
        break;
      case 'state_snapshot':
        this.callbacks.onStateSnapshot(msg.state as NetworkStateSnapshot);
        break;
      case 'remote_input':
        this.callbacks.onRemoteInput(
          msg.slot as PlayerSlot,
          msg.input as RemotePlayerInput
        );
        break;
      case 'rematch':
        this.callbacks.onRematch();
        break;
      case 'error':
        this.callbacks.onError(String(msg.message || 'Multiplayer error'));
        break;
    }
  }
}
