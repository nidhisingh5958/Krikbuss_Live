export interface HealthResponse {
  status: 'ok' | 'degraded';
}

export interface DependencyHealth {
  status: 'up' | 'down';
  latencyMs: number;
  message?: string;
}

export interface InternalHealthReport {
  status: 'ok' | 'degraded';
  uptimeSeconds: number;
  timestamp: string;
  dependencies: {
    postgres: DependencyHealth;
    redis: DependencyHealth;
  };
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface ApiSuccessResponse<TData> {
  data: TData;
}
