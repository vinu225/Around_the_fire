/**
 * Unified game transport client:
 *   1. If VITE_WS_URL is set -> connects to AWS API Gateway WebSocket (aws-ws)
 *   2. Else tries local Node WebSocket server (ws://localhost:8787) for true multi-tab/LAN sync (local-ws)
 *   3. Else falls back seamlessly to BroadcastChannel tab-sync (instant 2-tab co-op demo!) or solo AI!
 */
import { applyAction, advanceState, createRoomState, generateRoomCode } from '@shared/gameEngine';
import type { ClientAction, RoomState, TransportMode } from '@shared/types';
import { computeBotActions } from './botController';

type StateListener = (state: RoomState, mode: TransportMode) => void;
type ErrorListener = (message: string) => void;

const WS_ENV_URL = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WS_URL;

export class GameClient {
  private mode: TransportMode = 'solo';
  private state: RoomState | null = null;
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private isAuthority = false;
  private tickTimer: number | null = null;
  private lastTickAt = Date.now();
  private onState: StateListener;
  private onError: ErrorListener;

  constructor(onState: StateListener, onError: ErrorListener) {
    this.onState = onState;
    this.onError = onError;
  }

  public getMode(): TransportMode {
    return this.mode;
  }

  public getState(): RoomState | null {
    return this.state;
  }

  private emit() {
    if (this.state) this.onState(this.state, this.mode);
  }

  private stopLoops() {
    if (this.tickTimer) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.bc?.close();
    this.bc = null;
  }

  private startAuthorityLoop() {
    if (this.tickTimer) window.clearInterval(this.tickTimer);
    this.lastTickAt = Date.now();
    this.tickTimer = window.setInterval(() => {
      if (!this.state || !this.isAuthority) return;
      const now = Date.now();
      const dtSec = Math.min(0.25, (now - this.lastTickAt) / 1000);
      this.lastTickAt = now;

      let next = advanceState(this.state, now);
      if (next.phase === 'playing') {
        const botActions = computeBotActions(next, dtSec);
        for (const a of botActions) {
          next = applyAction(next, a, now).state;
        }
      }
      this.state = next;
      this.emit();
      this.bc?.postMessage({ type: 'state', state: this.state });
    }, 80);
  }

  private tryConnectWs(url: string, timeoutMs = 1100): Promise<WebSocket | null> {
    return new Promise((resolve) => {
      let settled = false;
      try {
        const ws = new WebSocket(url);
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            ws.close();
            resolve(null);
          }
        }, timeoutMs);

        ws.onopen = () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve(ws);
          }
        };
        ws.onerror = () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve(null);
          }
        };
      } catch {
        resolve(null);
      }
    });
  }

  private wireWs(ws: WebSocket, mode: TransportMode) {
    this.ws = ws;
    this.mode = mode;
    this.isAuthority = false;

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data as string);
        if (data.type === 'state' && data.state) {
          this.state = data.state as RoomState;
          this.emit();
        } else if (data.type === 'error' && data.message) {
          this.onError(data.message as string);
        }
      } catch {
        // ignore malformed packet
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
      }
    };
  }

  private setupBroadcastChannel(roomCode: string, asHost: boolean) {
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`keep-the-fire-lit-${roomCode}`);
    this.bc.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (asHost && msg.type === 'action' && this.state) {
        const res = applyAction(this.state, msg.action as ClientAction, Date.now());
        this.state = res.state;
        this.emit();
        this.bc?.postMessage({ type: 'state', state: this.state });
      } else if (!asHost && msg.type === 'state' && msg.state) {
        this.state = msg.state as RoomState;
        this.emit();
      }
    };
  }

  public async createRoom(playerId: string, name: string, colorIdx: number, soloBots: boolean) {
    this.stopLoops();

    // Try AWS API Gateway WebSocket if configured, else local relay only for multiplayer rooms
    if (!soloBots && WS_ENV_URL) {
      const ws = await this.tryConnectWs(WS_ENV_URL, 2500);
      if (ws) {
        this.wireWs(ws, 'aws-ws');
        ws.send(JSON.stringify({ type: 'createRoom', playerId, name, colorIdx, soloBots }));
        return;
      }
    }

    if (!soloBots) {
      const ws = await this.tryConnectWs('ws://localhost:8787', 650);
      if (ws) {
        this.wireWs(ws, 'local-ws');
        ws.send(JSON.stringify({ type: 'createRoom', playerId, name, colorIdx, soloBots }));
        return;
      }
    }

    // Instant zero-latency local / BroadcastChannel co-op room
    const code = generateRoomCode(Date.now());
    this.mode = soloBots ? 'solo' : 'tab-sync';
    this.isAuthority = true;
    this.state = createRoomState(code, playerId, name, colorIdx, Date.now(), soloBots);
    if (!soloBots) {
      this.setupBroadcastChannel(code, true);
    }
    this.emit();
    this.startAuthorityLoop();
  }

  public async joinRoom(rawCode: string, playerId: string, name: string, colorIdx: number) {
    const code = rawCode.trim().toUpperCase();
    if (code.length < 4) {
      this.onError('Enter a valid 6-character room code.');
      return;
    }
    this.stopLoops();

    if (WS_ENV_URL) {
      const ws = await this.tryConnectWs(WS_ENV_URL, 2500);
      if (ws) {
        this.wireWs(ws, 'aws-ws');
        ws.send(JSON.stringify({ type: 'joinRoom', code, playerId, name, colorIdx }));
        return;
      }
    }

    const ws = await this.tryConnectWs('ws://localhost:8787', 650);
    if (ws) {
      this.wireWs(ws, 'local-ws');
      ws.send(JSON.stringify({ type: 'joinRoom', code, playerId, name, colorIdx }));
      return;
    }

    // Fallback: join another browser tab's room via BroadcastChannel
    this.mode = 'tab-sync';
    this.isAuthority = false;
    this.setupBroadcastChannel(code, false);
    this.bc?.postMessage({
      type: 'action',
      action: { type: 'joinRoom', code, playerId, name, colorIdx } satisfies ClientAction,
    });

    // If no host tab answers quickly, show friendly tip
    window.setTimeout(() => {
      if (!this.state) {
        this.onError(`No active tab or server found for room ${code}. Host in another tab on this browser or start the WS server.`);
      }
    }, 1200);
  }

  public send(action: ClientAction) {
    if (!this.state) return;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ ...action, roomCode: this.state.code }));
      return;
    }

    if (this.isAuthority) {
      const res = applyAction(this.state, action, Date.now());
      this.state = res.state;
      this.emit();
      this.bc?.postMessage({ type: 'state', state: this.state });
    } else if (this.bc) {
      this.bc.postMessage({ type: 'action', action });
    }
  }

  public leave() {
    this.stopLoops();
    this.state = null;
  }
}
