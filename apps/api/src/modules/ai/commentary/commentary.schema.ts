import type { CommentaryDto, CommentaryStatus } from '@krikbuzz/shared';

export interface CommentaryRow {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  ballId: string;
  ballSeq: number;
  text: string;
  content: string | null;
  status: CommentaryStatus;
  provider: string | null;
  model: string | null;
  retryCount: number;
  generatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toCommentaryDto(row: CommentaryRow): CommentaryDto {
  const resolvedContent =
    row.status === 'GENERATED' ? (row.content ?? (row.text.length > 0 ? row.text : null)) : null;

  return {
    id: row.id,
    matchId: row.matchId,
    cycleId: row.cycleId,
    inningsId: row.inningsId,
    ballId: row.ballId,
    ballSeq: row.ballSeq,
    content: resolvedContent,
    status: row.status,
    provider: row.provider,
    model: row.model,
    retryCount: row.retryCount,
    generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
