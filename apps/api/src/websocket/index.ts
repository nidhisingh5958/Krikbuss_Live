/**
 * WebSocket gateway placeholder.
 * Real-time `ws` server, Redis Pub/Sub fanout, heartbeat handling, and
 * sequence-based replay will be implemented in later phases.
 */
export interface WebSocketGatewayHandle {
  close: () => Promise<void>;
}
