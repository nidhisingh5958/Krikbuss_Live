import type {
  AdminModerationListResponse,
  ChatHistoryResponse,
  DeleteChatMessageResponse,
  ModerationStatus,
  SendChatMessageResponse,
} from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function fetchChatHistory(
  matchId: string,
  params: { limit?: number; before?: string; cycleId?: string } = {},
): Promise<ChatHistoryResponse> {
  const qs = new URLSearchParams();
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.before) qs.set('before', params.before);
  if (params.cycleId) qs.set('cycleId', params.cycleId);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<ChatHistoryResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/chat${suffix}`,
    { method: 'GET' },
  );
}

export function sendChatMessageApi(
  matchId: string,
  text: string,
): Promise<SendChatMessageResponse> {
  return apiFetch<SendChatMessageResponse>(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function deleteChatMessageApi(
  matchId: string,
  messageId: string,
): Promise<DeleteChatMessageResponse> {
  return apiFetch<DeleteChatMessageResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/chat/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  );
}

export function fetchAdminModerationMessages(
  params: { matchId?: string; status?: ModerationStatus; limit?: number; offset?: number } = {},
): Promise<AdminModerationListResponse> {
  const qs = new URLSearchParams();
  if (params.matchId) qs.set('matchId', params.matchId);
  if (params.status) qs.set('status', params.status);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<AdminModerationListResponse>(`/api/admin/chat${suffix}`, { method: 'GET' });
}

export function adminDeleteChatMessageApi(messageId: string): Promise<DeleteChatMessageResponse> {
  return apiFetch<DeleteChatMessageResponse>(`/api/admin/chat/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
  });
}
