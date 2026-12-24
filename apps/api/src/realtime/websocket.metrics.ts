export interface RealtimeMetricsSnapshot {
  activeConnections: number;
  connectionAttempts: number;
  connectionsAccepted: number;
  disconnections: number;
  replaysCompleted: number;
  lastReplayDurationMs: number;
  lastReplayBacklogSize: number;
  eventsPublished: number;
  eventsDelivered: number;
  duplicatesSuppressed: number;
  sequenceGapsDetected: number;
  slowClientDisconnects: number;
  invalidRedisPayloads: number;
  redisPublishFailures: number;
  redisSubscriberFailures: number;
  deliveryLatencyMs: {
    count: number;
    avg: number;
    max: number;
  };
}

class WebSocketMetrics {
  public activeConnections = 0;
  public connectionAttempts = 0;
  public connectionsAccepted = 0;
  public disconnections = 0;
  public replaysCompleted = 0;
  public lastReplayDurationMs = 0;
  public lastReplayBacklogSize = 0;
  public eventsPublished = 0;
  public eventsDelivered = 0;
  public duplicatesSuppressed = 0;
  public sequenceGapsDetected = 0;
  public slowClientDisconnects = 0;
  public invalidRedisPayloads = 0;
  public redisPublishFailures = 0;
  public redisSubscriberFailures = 0;

  private latencyCount = 0;
  private latencySumMs = 0;
  private latencyMaxMs = 0;

  public recordDeliveryLatency(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      return;
    }
    this.latencyCount += 1;
    this.latencySumMs += ms;
    if (ms > this.latencyMaxMs) {
      this.latencyMaxMs = ms;
    }
  }

  public snapshot(): RealtimeMetricsSnapshot {
    return {
      activeConnections: this.activeConnections,
      connectionAttempts: this.connectionAttempts,
      connectionsAccepted: this.connectionsAccepted,
      disconnections: this.disconnections,
      replaysCompleted: this.replaysCompleted,
      lastReplayDurationMs: this.lastReplayDurationMs,
      lastReplayBacklogSize: this.lastReplayBacklogSize,
      eventsPublished: this.eventsPublished,
      eventsDelivered: this.eventsDelivered,
      duplicatesSuppressed: this.duplicatesSuppressed,
      sequenceGapsDetected: this.sequenceGapsDetected,
      slowClientDisconnects: this.slowClientDisconnects,
      invalidRedisPayloads: this.invalidRedisPayloads,
      redisPublishFailures: this.redisPublishFailures,
      redisSubscriberFailures: this.redisSubscriberFailures,
      deliveryLatencyMs: {
        count: this.latencyCount,
        avg:
          this.latencyCount > 0
            ? Math.round((this.latencySumMs / this.latencyCount) * 100) / 100
            : 0,
        max: Math.round(this.latencyMaxMs * 100) / 100,
      },
    };
  }

  public reset(): void {
    this.activeConnections = 0;
    this.connectionAttempts = 0;
    this.connectionsAccepted = 0;
    this.disconnections = 0;
    this.replaysCompleted = 0;
    this.lastReplayDurationMs = 0;
    this.lastReplayBacklogSize = 0;
    this.eventsPublished = 0;
    this.eventsDelivered = 0;
    this.duplicatesSuppressed = 0;
    this.sequenceGapsDetected = 0;
    this.slowClientDisconnects = 0;
    this.invalidRedisPayloads = 0;
    this.redisPublishFailures = 0;
    this.redisSubscriberFailures = 0;
    this.latencyCount = 0;
    this.latencySumMs = 0;
    this.latencyMaxMs = 0;
  }
}

export const wsMetrics = new WebSocketMetrics();
