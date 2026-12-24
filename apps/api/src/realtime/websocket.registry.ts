import crypto from 'node:crypto';
import type { UserRole } from '@krikbuzz/shared';
import type { WebSocket } from 'ws';
import { wsMetrics } from './websocket.metrics.js';
import type { WsConnectionRecord } from './websocket.types.js';

export class WebSocketRegistry {
  private readonly connections = new Map<string, WsConnectionRecord>();
  private readonly matchRooms = new Map<string, Set<string>>();
  private readonly ipCounts = new Map<string, number>();
  private readonly userCounts = new Map<string, number>();

  public canAccept(params: {
    ip: string;
    userId: string | null;
    maxPerIp: number;
    maxPerUser: number;
  }): { allowed: boolean; reason?: string } {
    const ipCount = this.ipCounts.get(params.ip) ?? 0;
    if (ipCount >= params.maxPerIp) {
      return { allowed: false, reason: 'Too many concurrent connections from this IP' };
    }
    if (params.userId) {
      const userCount = this.userCounts.get(params.userId) ?? 0;
      if (userCount >= params.maxPerUser) {
        return { allowed: false, reason: 'Too many concurrent connections for this account' };
      }
    }
    return { allowed: true };
  }

  public register(params: {
    socket: WebSocket;
    matchId: string;
    userId: string | null;
    role: UserRole | null;
    ip: string;
    initialSince: number | undefined;
  }): WsConnectionRecord {
    const now = Date.now();
    const record: WsConnectionRecord = {
      id: crypto.randomUUID(),
      socket: params.socket,
      matchId: params.matchId,
      userId: params.userId,
      role: params.role,
      ip: params.ip,
      connectedAt: now,
      lastHeartbeatAt: now,
      lastSentSeq: params.initialSince ?? 0,
      mode: 'replaying',
      consecutiveSlowDrops: 0,
      replayBuffer: new Map(),
    };

    this.connections.set(record.id, record);

    let room = this.matchRooms.get(record.matchId);
    if (!room) {
      room = new Set();
      this.matchRooms.set(record.matchId, room);
    }
    room.add(record.id);

    this.ipCounts.set(record.ip, (this.ipCounts.get(record.ip) ?? 0) + 1);
    if (record.userId) {
      this.userCounts.set(record.userId, (this.userCounts.get(record.userId) ?? 0) + 1);
    }

    wsMetrics.activeConnections = this.connections.size;
    wsMetrics.connectionsAccepted += 1;

    return record;
  }

  public unregister(connectionId: string): WsConnectionRecord | null {
    const record = this.connections.get(connectionId);
    if (!record) {
      return null;
    }

    record.mode = 'closing';
    record.replayBuffer.clear();
    this.connections.delete(connectionId);

    const room = this.matchRooms.get(record.matchId);
    if (room) {
      room.delete(connectionId);
      if (room.size === 0) {
        this.matchRooms.delete(record.matchId);
      }
    }

    const nextIpCount = (this.ipCounts.get(record.ip) ?? 1) - 1;
    if (nextIpCount <= 0) {
      this.ipCounts.delete(record.ip);
    } else {
      this.ipCounts.set(record.ip, nextIpCount);
    }

    if (record.userId) {
      const nextUserCount = (this.userCounts.get(record.userId) ?? 1) - 1;
      if (nextUserCount <= 0) {
        this.userCounts.delete(record.userId);
      } else {
        this.userCounts.set(record.userId, nextUserCount);
      }
    }

    wsMetrics.activeConnections = this.connections.size;
    wsMetrics.disconnections += 1;

    return record;
  }

  public getRoomConnections(matchId: string): WsConnectionRecord[] {
    const room = this.matchRooms.get(matchId);
    if (!room) {
      return [];
    }
    const list: WsConnectionRecord[] = [];
    for (const id of room) {
      const conn = this.connections.get(id);
      if (conn) {
        list.push(conn);
      }
    }
    return list;
  }

  public getAllConnections(): WsConnectionRecord[] {
    return [...this.connections.values()];
  }

  public getMatchConnectionCount(matchId: string): number {
    return this.matchRooms.get(matchId)?.size ?? 0;
  }

  public getTotalConnections(): number {
    return this.connections.size;
  }

  public getRoomCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const [matchId, ids] of this.matchRooms.entries()) {
      counts[matchId] = ids.size;
    }
    return counts;
  }

  public clear(): void {
    this.connections.clear();
    this.matchRooms.clear();
    this.ipCounts.clear();
    this.userCounts.clear();
    wsMetrics.activeConnections = 0;
  }
}
