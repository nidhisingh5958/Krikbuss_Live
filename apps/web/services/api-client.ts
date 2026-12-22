import type { ApiErrorCode, ApiErrorDetail, ApiErrorResponse } from '@krikbuzz/shared';
import { publicEnv } from '@/lib/env';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode | string;
  public readonly details?: ApiErrorDetail[];

  constructor(
    message: string,
    status: number,
    code: ApiErrorCode | string,
    details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<TResponse>(
  path: string,
  options: RequestInit = {},
): Promise<TResponse> {
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${publicEnv.NEXT_PUBLIC_API_URL}${path}`, {
    ...options,
    headers,
    // Uses HttpOnly SameSite=Lax cookie managed by the API; no JWT is stored in localStorage.
    credentials: 'include',
    cache: 'no-store',
  });

  if (!response.ok) {
    let errorPayload: ApiErrorResponse | null = null;
    try {
      errorPayload = (await response.json()) as ApiErrorResponse;
    } catch {
      errorPayload = null;
    }

    const code = errorPayload?.error?.code ?? 'INTERNAL_SERVER_ERROR';
    const message = errorPayload?.error?.message ?? `Request failed with status ${response.status}`;
    const details = Array.isArray(errorPayload?.error?.details)
      ? (errorPayload.error.details as ApiErrorDetail[])
      : undefined;

    throw new ApiClientError(message, response.status, code, details);
  }

  return (await response.json()) as TResponse;
}
