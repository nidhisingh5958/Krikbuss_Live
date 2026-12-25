import { moderationResultSchema } from '@krikbuzz/shared';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { DEFAULT_MODERATION_MODELS, MODERATION_SYSTEM_PROMPT } from './moderation.constants.js';
import {
  ModerationUnavailableError,
  type ModerationInput,
  type ModerationProvider,
  type ModerationResult,
} from './moderation.types.js';

function parseModelJson(rawText: string, providerName: string): ModerationResult {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(unfenced);
  } catch {
    throw new ModerationUnavailableError(`Invalid JSON returned by ${providerName}`);
  }

  const validated = moderationResultSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new ModerationUnavailableError(`Invalid moderation schema returned by ${providerName}`);
  }

  return {
    ...validated.data,
    provider: providerName,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref();
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    throw new ModerationUnavailableError(
      error instanceof Error && error.name === 'AbortError'
        ? 'Moderation provider timed out'
        : 'Moderation provider request failed',
    );
  } finally {
    clearTimeout(timer);
  }
}

export class GeminiModerationProvider implements ModerationProvider {
  public readonly name = 'gemini';

  constructor(
    private readonly apiKey: string,
    private readonly model: string = DEFAULT_MODERATION_MODELS.gemini,
    private readonly timeoutMs: number = env.MODERATION_TIMEOUT_MS,
  ) {}

  public async moderate(input: ModerationInput): Promise<ModerationResult> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: MODERATION_SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Evaluate this cricket chat message:\n${JSON.stringify({ text: input.text })}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      },
      this.timeoutMs,
    );

    if (!res.ok) {
      throw new ModerationUnavailableError(`Gemini moderation returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new ModerationUnavailableError('Gemini moderation returned empty content');
    }

    return parseModelJson(text, this.name);
  }
}

export class OpenAiCompatibleModerationProvider implements ModerationProvider {
  constructor(
    public readonly name: 'groq' | 'openrouter',
    private readonly endpoint: string,
    private readonly apiKey: string,
    private readonly model: string,
    private readonly timeoutMs: number = env.MODERATION_TIMEOUT_MS,
  ) {}

  public async moderate(input: ModerationInput): Promise<ModerationResult> {
    const res = await fetchWithTimeout(
      this.endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: MODERATION_SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Evaluate this cricket chat message:\n${JSON.stringify({ text: input.text })}`,
            },
          ],
        }),
      },
      this.timeoutMs,
    );

    if (!res.ok) {
      throw new ModerationUnavailableError(`${this.name} moderation returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = body.choices?.[0]?.message?.content;
    if (!text) {
      throw new ModerationUnavailableError(`${this.name} moderation returned empty content`);
    }

    return parseModelJson(text, this.name);
  }
}

export function createConfiguredModerationProviders(): ModerationProvider[] {
  const candidates: Array<{
    key: 'gemini' | 'groq' | 'openrouter';
    build: () => ModerationProvider | null;
  }> = [
    {
      key: 'gemini',
      build: () =>
        env.GEMINI_API_KEY
          ? new GeminiModerationProvider(
              env.GEMINI_API_KEY,
              env.AI_PROVIDER === 'gemini' && env.MODERATION_MODEL
                ? env.MODERATION_MODEL
                : DEFAULT_MODERATION_MODELS.gemini,
            )
          : null,
    },
    {
      key: 'groq',
      build: () =>
        env.GROQ_API_KEY
          ? new OpenAiCompatibleModerationProvider(
              'groq',
              'https://api.groq.com/openai/v1/chat/completions',
              env.GROQ_API_KEY,
              env.AI_PROVIDER === 'groq' && env.MODERATION_MODEL
                ? env.MODERATION_MODEL
                : DEFAULT_MODERATION_MODELS.groq,
            )
          : null,
    },
    {
      key: 'openrouter',
      build: () =>
        env.OPENROUTER_API_KEY
          ? new OpenAiCompatibleModerationProvider(
              'openrouter',
              'https://openrouter.ai/api/v1/chat/completions',
              env.OPENROUTER_API_KEY,
              env.AI_PROVIDER === 'openrouter' && env.MODERATION_MODEL
                ? env.MODERATION_MODEL
                : DEFAULT_MODERATION_MODELS.openrouter,
            )
          : null,
    },
  ];

  // Prioritize configured AI_PROVIDER first, keeping other keyed providers as fallback.
  candidates.sort((a, b) => (a.key === env.AI_PROVIDER ? -1 : b.key === env.AI_PROVIDER ? 1 : 0));

  const providers: ModerationProvider[] = [];
  for (const c of candidates) {
    const built = c.build();
    if (built) {
      providers.push(built);
    }
  }

  return providers;
}

export function logModerationProviderFailure(provider: string, error: unknown): void {
  // Never log message content or API keys.
  logger.warn(
    { provider, err: error instanceof Error ? error.message : 'Unknown error' },
    'Moderation provider failed',
  );
}
