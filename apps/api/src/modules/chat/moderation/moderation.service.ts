import { moderationResultSchema } from '@krikbuzz/shared';
import { AppError } from '../../../utils/AppError.js';
import {
  createConfiguredModerationProviders,
  logModerationProviderFailure,
} from './moderation.provider.js';
import { runDeterministicPreChecks } from './moderation.rules.js';
import {
  ModerationUnavailableError,
  type ModerationInput,
  type ModerationProvider,
  type ModerationResult,
} from './moderation.types.js';

export class ModerationService {
  private customProviders: ModerationProvider[] | null = null;

  /**
   * Injects custom/mock providers for deterministic unit & integration testing.
   * Pass `null` to restore environment-configured providers.
   */
  public setProviders(providers: ModerationProvider[] | null): void {
    this.customProviders = providers;
  }

  private getProviders(): ModerationProvider[] {
    if (this.customProviders !== null) {
      return this.customProviders;
    }
    return createConfiguredModerationProviders();
  }

  public async evaluate(input: ModerationInput): Promise<ModerationResult> {
    // 1. Deterministic safety pre-check (supplements AI, never replaces it for allowed text).
    const preCheck = runDeterministicPreChecks(input.text);
    if (preCheck && !preCheck.allowed) {
      return preCheck;
    }

    // 2. Require an active AI moderation provider — fail closed if unconfigured or failing.
    const providers = this.getProviders();
    if (providers.length === 0) {
      throw new AppError(
        'Content moderation is temporarily unavailable. Please try again shortly.',
        {
          statusCode: 503,
          code: 'MODERATION_UNAVAILABLE',
        },
      );
    }

    let lastError: unknown = null;

    for (const provider of providers) {
      try {
        const rawResult = await provider.moderate(input);
        const validated = moderationResultSchema.safeParse({
          allowed: rawResult.allowed,
          category: rawResult.category,
          reason: rawResult.reason,
          confidence: rawResult.confidence,
        });

        if (!validated.success) {
          throw new ModerationUnavailableError(`Invalid result from ${provider.name}`);
        }

        return {
          ...validated.data,
          provider: rawResult.provider ?? provider.name,
        };
      } catch (error) {
        lastError = error;
        logModerationProviderFailure(provider.name, error);
      }
    }

    throw new AppError('Content moderation is temporarily unavailable. Please try again shortly.', {
      statusCode: 503,
      code: 'MODERATION_UNAVAILABLE',
      details: lastError instanceof ModerationUnavailableError ? undefined : undefined,
    });
  }
}

export const moderationService = new ModerationService();
