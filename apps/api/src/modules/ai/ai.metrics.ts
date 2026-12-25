export interface AiMetricsSnapshot {
  commentaryGenerated: number;
  commentaryFailed: number;
  commentaryRetries: number;
  commentaryAvgLatencyMs: number;
  askRequests: number;
  askErrors: number;
  askAvgLatencyMs: number;
  workerRunning: boolean;
}

class AiMetrics {
  public commentaryGenerated = 0;
  public commentaryFailed = 0;
  public commentaryRetries = 0;
  private commentaryLatencySumMs = 0;
  public askRequests = 0;
  public askErrors = 0;
  private askLatencySumMs = 0;
  public workerRunning = false;

  public recordCommentaryLatency(ms: number): void {
    this.commentaryLatencySumMs += Math.max(0, ms);
  }

  public recordAskLatency(ms: number): void {
    this.askLatencySumMs += Math.max(0, ms);
  }

  public snapshot(): AiMetricsSnapshot {
    return {
      commentaryGenerated: this.commentaryGenerated,
      commentaryFailed: this.commentaryFailed,
      commentaryRetries: this.commentaryRetries,
      commentaryAvgLatencyMs:
        this.commentaryGenerated > 0
          ? Math.round(this.commentaryLatencySumMs / this.commentaryGenerated)
          : 0,
      askRequests: this.askRequests,
      askErrors: this.askErrors,
      askAvgLatencyMs:
        this.askRequests > 0 ? Math.round(this.askLatencySumMs / this.askRequests) : 0,
      workerRunning: this.workerRunning,
    };
  }

  public reset(): void {
    this.commentaryGenerated = 0;
    this.commentaryFailed = 0;
    this.commentaryRetries = 0;
    this.commentaryLatencySumMs = 0;
    this.askRequests = 0;
    this.askErrors = 0;
    this.askLatencySumMs = 0;
  }
}

export const aiMetrics = new AiMetrics();
