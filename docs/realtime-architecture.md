# Krikbuzz Live — Real-Time Architecture

```mermaid
flowchart LR
  subgraph Producer["Scoring Write Path"]
    Engine["Cricket Engine / Simulator"]
    PG[("PostgreSQL 16<br/>(Authoritative Ball History)")]
    Bus["cricketEventBus<br/>(ball.created after commit)"]
  end

  subgraph Distribution["Event Distribution"]
    Pub["RedisPublisher<br/>krikbuzz:match:{id}:balls"]
    Redis[("Redis 7 Pub/Sub")]
    SubA["RedisSubscriber (Instance A)"]
    SubB["RedisSubscriber (Instance B)"]
  end

  subgraph Gateways["WebSocket Gateways (ws)"]
    WsA["WebSocketGateway A<br/>(pre-serialized broadcast)"]
    WsB["WebSocketGateway B<br/>(pre-serialized broadcast)"]
  end

  subgraph Viewers["Clients"]
    FansA["Browser / Mobile Fans"]
    FansB["Browser / Mobile Fans"]
  end

  Engine -->|Atomic TX + FOR UPDATE| PG
  PG -->|Post-commit| Bus
  Bus --> Pub
  Pub --> Redis
  Redis --> SubA
  Redis --> SubB
  SubA --> WsA
  SubB --> WsB
  WsA --> FansA
  WsB --> FansB
  FansA -.->|Gap / Reconnect Replay| PG
```

## Core Principles

1. **PostgreSQL is authoritative.** Redis Pub/Sub is a fast, non-durable notification bus. Every missed ball is recovered directly from PostgreSQL `balls` via sequence-based replay.
2. **Single-path emission.** When Redis is connected, events flow `ball.created -> RedisPublisher -> Redis -> RedisSubscriber -> WebSocketGateway`. Only when Redis is temporarily down does the gateway fall back to direct local fanout.
3. **Zero duplicate/reordered frames.** Each connection tracks `lastSentSeq`; replay drains strictly before transitioning to `live` mode.
4. **Slow-consumer isolation.** Outbound frames check `socket.bufferedAmount > WS_MAX_BUFFERED_BYTES`; persistently stalled clients close with `4004` while healthy clients continue unaffected.
5. **Read-only sockets.** Fans cannot mutate scores or simulator state through WebSocket messages.

## Lifecycle & Graceful Shutdown

- On boot (`server.ts`): PostgreSQL -> Redis -> `webSocketGateway.attach(server)` -> HTTP listen -> demo simulator start.
- On `SIGINT` / `SIGTERM`: stop simulator & release DB lock -> close WebSocket gateway (close sockets, stop heartbeat, unsubscribe Redis, close pub/sub clients) -> close HTTP server -> disconnect Redis & Prisma.

## Scaling Toward 100,000 Concurrent Viewers

(Architectural target; verified load test covers 50 concurrent clients — see [realtime-load-testing.md](realtime-load-testing.md).)

- Run 6–10 stateless Node.js API/WS replicas behind an L4/L7 load balancer with WebSocket upgrade support (`ulimit -n` raised).
- Pre-serialize each `ball` message once per match per replica.
- Use Redis 7 sharded Pub/Sub (`SPUBLISH` / `SSUBSCRIBE`) if cross-cluster fanout grows past a single Redis instance.
- Place PgBouncer + read replicas in front of PostgreSQL so large reconnect bursts don't saturate primary writes.
- Enforce per-IP/per-user connection limits and backpressure thresholds at the gateway layer.
