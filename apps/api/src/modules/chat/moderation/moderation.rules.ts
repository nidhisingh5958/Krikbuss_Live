import type { ModerationResult } from './moderation.types.js';

/**
 * Normalizes simple obfuscation (leetspeak, repeated punctuation/zero-width chars)
 * solely for deterministic pre-screening. The original user message is never mutated.
 */
function normalizeForScreening(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a')
    .replace(/([a-z])\1{3,}/g, '$1$1');
}

const OBVIOUS_THREAT_PATTERNS: RegExp[] = [
  /\bi\s*(?:will|'ll|am going to)\s*(?:kill|murder|hunt|stab|shoot)\s*(?:you|him|her|them)\b/i,
  /\bgo\s+kill\s+yourself\b/i,
  /\bkys\b/i,
];

const SPAM_URL_PATTERN = /(https?:\/\/\S+\s*){3,}/i;
const REPEATED_CHAR_FLOOD_PATTERN = /(.)\1{24,}/;

/**
 * Basic deterministic pre-checks that supplement (never replace) AI moderation.
 * Returns a rejection result only for unmistakable severe threats or flooding spam;
 * returns `null` otherwise so the message proceeds to the AI moderation provider.
 */
export function runDeterministicPreChecks(rawText: string): ModerationResult | null {
  const normalized = normalizeForScreening(rawText);

  for (const pattern of OBVIOUS_THREAT_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        allowed: false,
        category: 'threat',
        reason: 'Message contains threatening language.',
        confidence: 0.99,
        provider: 'rules-precheck',
      };
    }
  }

  if (SPAM_URL_PATTERN.test(rawText) || REPEATED_CHAR_FLOOD_PATTERN.test(rawText)) {
    return {
      allowed: false,
      category: 'spam',
      reason: 'Message appears to be repetitive spam.',
      confidence: 0.95,
      provider: 'rules-precheck',
    };
  }

  return null;
}
