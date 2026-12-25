export type CommentaryStatus = 'PENDING' | 'GENERATED' | 'FAILED';

export interface CommentaryDto {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  ballId: string;
  ballSeq: number;
  content: string | null;
  status: CommentaryStatus;
  provider: string | null;
  model: string | null;
  retryCount: number;
  generatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommentaryListResponse {
  matchId: string;
  cycleId: string | null;
  sinceSeq: number;
  hasMore: boolean;
  commentaries: CommentaryDto[];
}

export interface BallCommentaryResponse {
  matchId: string;
  ballId: string;
  commentary: CommentaryDto;
}

export interface InningsSummaryDto {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  inningsNumber: number;
  content: string | null;
  status: CommentaryStatus;
  provider: string | null;
  model: string | null;
  generatedAt: string | null;
  updatedAt: string;
}

export interface AskMatchRequest {
  question: string;
  cycleId?: string;
}

export interface AskMatchResponse {
  answer: string;
}
