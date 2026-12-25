import type { z } from 'zod';

export type AiTaskKind = 'commentary' | 'ask' | 'summary';

export interface AiGenerateJsonInput<TSchema extends z.ZodTypeAny> {
  task: AiTaskKind;
  systemPrompt: string;
  userPrompt: string;
  schema: TSchema;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface AiGenerateJsonResult<TOutput> {
  data: TOutput;
  provider: string;
  model: string;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  generateJson<TSchema extends z.ZodTypeAny>(
    input: AiGenerateJsonInput<TSchema>,
  ): Promise<AiGenerateJsonResult<z.infer<TSchema>>>;
}

export class AiProviderError extends Error {
  public readonly provider: string;
  public readonly retryable: boolean;
  public readonly statusCode: number | undefined;

  constructor(
    message: string,
    options: { provider: string; retryable?: boolean; statusCode?: number },
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.provider = options.provider;
    this.retryable = options.retryable ?? true;
    this.statusCode = options.statusCode;
  }
}

export class AiNotConfiguredError extends AiProviderError {
  constructor() {
    super('No AI provider is configured for this environment.', {
      provider: 'none',
      retryable: false,
    });
    this.name = 'AiNotConfiguredError';
  }
}
