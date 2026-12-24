import { WebSocket } from 'ws';
import { logger } from '../config/logger.js';
import type { WebSocketRegistry } from './websocket.registry.js';

export class WebSocketHeartbeat {
  private timer: NodeJS.Timeout | null = null;

  public start(params: {
    registry: WebSocketRegistry;
    intervalMs: number;
    timeoutMs: number;
  }): void {
    this.stop();

    const { registry, intervalMs, timeoutMs } = params;

    this.timer = setInterval(() => {
      const now = Date.now();
      for (const conn of registry.getAllConnections()) {
        if (conn.socket.readyState !== WebSocket.OPEN) {
          continue;
        }

        const idleMs = now - conn.lastHeartbeatAt;
        if (idleMs > timeoutMs) {
          logger.info(
            { connectionId: conn.id, matchId: conn.matchId, idleMs },
            'Terminating stale WebSocket connection (heartbeat timeout)',
          );
          conn.socket.terminate();
          continue;
        }

        try {
          conn.socket.ping();
        } catch {
          conn.socket.terminate();
        }
      }
    }, intervalMs);

    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
