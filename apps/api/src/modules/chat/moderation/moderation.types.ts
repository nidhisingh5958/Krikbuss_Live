export interface ModerationInput {
  text: string;
  context: {
    matchId: string;
    userId: string;
  };
}

export interface ModerationResult {
  allowed: boolean;
  category?: string;
  reason?: string;
  confidence?: number;
  provider?: string;
}

export interface ModerationProvider {
  readonly name: string;
  moderate(input: ModerationInput): Promise<ModerationResult>;
}

export class ModerationUnavailableError extends Error {
  constructor(message = 'Content moderation service is temporarily unavailable') {
    super(message);
    this.name = 'ModerationUnavailableError';
  }
}
