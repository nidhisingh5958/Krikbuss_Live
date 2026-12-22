import { z } from 'zod';

export const userRoleSchema = z.enum(['FAN', 'MODERATOR', 'SCORER', 'ADMIN']);

export const matchStatusSchema = z.enum([
  'SCHEDULED',
  'TOSS',
  'LIVE',
  'INNINGS_BREAK',
  'COMPLETED',
  'ABANDONED',
  'POSTPONED',
]);

export const matchFormatSchema = z.enum(['T20', 'ODI', 'TEST', 'T10']);

export const ballExtraTypeSchema = z.enum(['NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE', 'PENALTY']);

export const wicketTypeSchema = z.enum([
  'NONE',
  'BOWLED',
  'CAUGHT',
  'LBW',
  'RUN_OUT',
  'STUMPED',
  'HIT_WICKET',
  'RETIRED_HURT',
  'OBSTRUCTING_FIELD',
]);

export const predictionBucketSchema = z.enum([
  'DOT',
  'SINGLE',
  'TWO_OR_THREE',
  'FOUR',
  'SIX',
  'WICKET',
  'EXTRA',
  'OVER_RUNS_UNDER',
  'OVER_RUNS_PAR',
  'OVER_RUNS_OVER',
  'MATCH_HOME_WIN',
  'MATCH_AWAY_WIN',
  'MATCH_DRAW_OR_TIE',
]);

export const predictionStatusSchema = z.enum([
  'OPEN',
  'LOCKED',
  'SETTLED_WON',
  'SETTLED_LOST',
  'VOID',
]);

export const chatMessageContentSchema = z
  .string()
  .trim()
  .min(1, 'Message cannot be empty')
  .max(500, 'Message must be 500 characters or fewer');

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
});
