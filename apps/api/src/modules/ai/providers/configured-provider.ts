import type { z } from 'zod';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import {
  AiNotConfiguredError,
  AiProviderError,
  type AiGenerateJsonInput,
  type AiGenerateJsonResult,
  type AiProvider,
  type AiTaskKind,
} from './ai-provider.interface.js';

export const DEFAULT_AI_MODELS = {
  gemini: 'gemini-2.0-flash',
  groq: 'llama-3.1-8b-instant',
  openrouter: 'meta-llama/llama-3.1-8b-instruct:free',
} as const;

function sanitizeErrorText(raw: string): string {
  // Never propagate keys, tokens, or oversized upstream bodies into logs/DB.
  return raw
    .replace(/key=[^&\s"']+/gi, 'key=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 200);
}

function parseValidatedJson<TSchema extends z.ZodTypeAny>(
  rawText: string,
  schema: TSchema,
  providerName: string,
): z.infer<TSchema> {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    throw new AiProviderError(`Invalid JSON returned by ${providerName}`, {
      provider: providerName,
      retryable: true,
    });
  }

  const validated = schema.safeParse(parsed);
  if (!validated.success) {
    throw new AiProviderError(`Schema validation failed for ${providerName} output`, {
      provider: providerName,
      retryable: true,
    });
  }

  return validated.data;
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  providerName: string,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref();
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    throw new AiProviderError(
      timedOut ? `${providerName} request timed out` : `${providerName} network request failed`,
      { provider: providerName, retryable: true },
    );
  } finally {
    clearTimeout(timer);
  }
}

export class GeminiAiProvider implements AiProvider {
  public readonly name = 'gemini';

  constructor(
    private readonly apiKey: string,
    public readonly model: string = DEFAULT_AI_MODELS.gemini,
    private readonly defaultTimeoutMs: number = env.AI_TIMEOUT_MS,
  ) {}

  public async generateJson<TSchema extends z.ZodTypeAny>(
    input: AiGenerateJsonInput<TSchema>,
  ): Promise<AiGenerateJsonResult<z.infer<TSchema>>> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const timeoutMs = input.timeoutMs ?? this.defaultTimeoutMs;

    const res = await fetchJsonWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: input.userPrompt }] }],
          generationConfig: {
            temperature: input.temperature ?? 0.3,
            maxOutputTokens: input.maxOutputTokens ?? 256,
            responseMimeType: 'application/json',
          },
        }),
      },
      timeoutMs,
      this.name,
    );

    if (!res.ok) {
      throw new AiProviderError(`${this.name} returned HTTP ${res.status}`, {
        provider: this.name,
        retryable: isRetryableHttpStatus(res.status),
        statusCode: res.status,
      });
    }

    const body = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new AiProviderError(`${this.name} returned empty content`, {
        provider: this.name,
        retryable: true,
      });
    }

    return {
      data: parseValidatedJson(text, input.schema, this.name),
      provider: this.name,
      model: this.model,
    };
  }
}

export class OpenAiCompatibleAiProvider implements AiProvider {
  constructor(
    public readonly name: 'groq' | 'openrouter',
    private readonly endpoint: string,
    private readonly apiKey: string,
    public readonly model: string,
    private readonly defaultTimeoutMs: number = env.AI_TIMEOUT_MS,
  ) {}

  public async generateJson<TSchema extends z.ZodTypeAny>(
    input: AiGenerateJsonInput<TSchema>,
  ): Promise<AiGenerateJsonResult<z.infer<TSchema>>> {
    const timeoutMs = input.timeoutMs ?? this.defaultTimeoutMs;
    const res = await fetchJsonWithTimeout(
      this.endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: input.temperature ?? 0.3,
          max_tokens: input.maxOutputTokens ?? 256,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: input.systemPrompt },
            { role: 'user', content: input.userPrompt },
          ],
        }),
      },
      timeoutMs,
      this.name,
    );

    if (!res.ok) {
      throw new AiProviderError(`${this.name} returned HTTP ${res.status}`, {
        provider: this.name,
        retryable: isRetryableHttpStatus(res.status),
        statusCode: res.status,
      });
    }

    const body = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = body.choices?.[0]?.message?.content;
    if (!text) {
      throw new AiProviderError(`${this.name} returned empty content`, {
        provider: this.name,
        retryable: true,
      });
    }

    return {
      data: parseValidatedJson(text, input.schema, this.name),
      provider: this.name,
      model: this.model,
    };
  }
}

function resolveModelForProvider(
  provider: 'gemini' | 'groq' | 'openrouter',
  task: AiTaskKind,
): string {
  const override = task === 'ask' ? env.AI_ASK_MODEL : env.AI_COMMENTARY_MODEL;
  if (override && env.AI_PROVIDER === provider) {
    return override;
  }
  return DEFAULT_AI_MODELS[provider];
}

export function createConfiguredAiProviders(task: AiTaskKind): AiProvider[] {
  const candidates: Array<{
    key: 'gemini' | 'groq' | 'openrouter';
    build: () => AiProvider | null;
  }> = [
    {
      key: 'gemini',
      build: () =>
        env.GEMINI_API_KEY
          ? new GeminiAiProvider(env.GEMINI_API_KEY, resolveModelForProvider('gemini', task))
          : null,
    },
    {
      key: 'groq',
      build: () =>
        env.GROQ_API_KEY
          ? new OpenAiCompatibleAiProvider(
              'groq',
              'https://api.groq.com/openai/v1/chat/completions',
              env.GROQ_API_KEY,
              resolveModelForProvider('groq', task),
            )
          : null,
    },
    {
      key: 'openrouter',
      build: () =>
        env.OPENROUTER_API_KEY
          ? new OpenAiCompatibleAiProvider(
              'openrouter',
              'https://openrouter.ai/api/v1/chat/completions',
              env.OPENROUTER_API_KEY,
              resolveModelForProvider('openrouter', task),
            )
          : null,
    },
  ];

  candidates.sort((a, b) => (a.key === env.AI_PROVIDER ? -1 : b.key === env.AI_PROVIDER ? 1 : 0));

  const providers: AiProvider[] = [];
  for (const candidate of candidates) {
    const built = candidate.build();
    if (built) {
      providers.push(built);
    }
  }
  return providers;
}

export async function runWithAiProviders<TSchema extends z.ZodTypeAny>(
  providers: AiProvider[],
  input: AiGenerateJsonInput<TSchema>,
): Promise<AiGenerateJsonResult<z.infer<TSchema>>> {
  if (providers.length === 0) {
    throw new AiNotConfiguredError();
  }

  let lastError: AiProviderError | null = null;
  for (const provider of providers) {
    try {
      return await provider.generateJson(input);
    } catch (error) {
      const normalized =
        error instanceof AiProviderError
          ? error
          : new AiProviderError(
              sanitizeErrorText(error instanceof Error ? error.message : 'AI provider failure'),
              { provider: provider.name, retryable: true },
            );
      lastError = normalized;
      logger.warn(
        {
          task: input.task,
          provider: provider.name,
          retryable: normalized.retryable,
          err: sanitizeErrorText(normalized.message),
        },
        'AI provider call failed',
      );
    }
  }

  throw lastError ?? new AiNotConfiguredError();
}

export { sanitizeErrorText };
