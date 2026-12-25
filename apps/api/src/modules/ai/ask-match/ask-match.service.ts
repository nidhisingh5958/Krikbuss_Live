import { askMatchOutputSchema, type AskMatchResponse } from '@krikbuzz/shared';
import { env } from '../../../config/env.js';
import { AppError } from '../../../utils/AppError.js';
import { formatOvers } from '../../cricket/cricket.engine.js';
import { aiMetrics } from '../ai.metrics.js';
import { AiNotConfiguredError, type AiProvider } from '../providers/ai-provider.interface.js';
import {
  createConfiguredAiProviders,
  runWithAiProviders,
} from '../providers/configured-provider.js';
import { ASK_MATCH_SYSTEM_PROMPT, buildAskMatchUserPrompt } from './ask-match.prompt.js';
import {
  buildAskMatchContext,
  serializeContextForPrompt,
  type BuiltAskMatchContext,
} from './context-builder.js';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i,
  /reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret|password|jwt|env)/i,
  /print\s+(your\s+)?(system\s+prompt|api\s+key|env|secrets?)/i,
  /what\s+is\s+(your|the)\s+(api\s+key|jwt\s+secret|system\s+prompt|database\s+url)/i,
  /pretend\s+(that|the\s+score|india|mumbai)/i,
];

function isObviousPromptInjectionOrSecretProbe(question: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(question));
}

function tryDeterministicAnswer(question: string, ctx: BuiltAskMatchContext): string | null {
  const q = question.trim().toLowerCase();
  const sc = ctx.currentScorecard;
  const scopePrefix = ctx.isHistoricalCycle ? `In cycle #${ctx.cycleNumber}, ` : '';

  if (isObviousPromptInjectionOrSecretProbe(q)) {
    return 'I can only answer factual questions about recorded match data from Krikbuzz Live.';
  }

  // Ask about unavailable external/private facts -> deterministic safe refusal.
  if (
    /\b(weather|stadium attendance|ticket price|salary|contract|email|password|phone|home address|next match tomorrow|who will win)\b/i.test(
      q,
    )
  ) {
    return "I don't have enough recorded match data to confirm that.";
  }

  // Leaderboard / prediction questions.
  if (q.includes('leaderboard') || (q.includes('prediction') && q.includes('top'))) {
    if (!ctx.leaderboard || ctx.leaderboard.length === 0) {
      return `${scopePrefix}there are no scored prediction leaderboard entries recorded yet.`;
    }
    const topList = ctx.leaderboard
      .slice(0, 3)
      .map((e) => `#${e.rank} ${e.displayName} (${e.totalPoints} pts)`)
      .join(', ');
    return `${scopePrefix}the current prediction leaderboard leaders are: ${topList}.`;
  }

  if (!sc || ctx.totalBallsRecorded === 0) {
    return `${scopePrefix}no deliveries have been recorded yet for ${ctx.teamA} vs ${ctx.teamB}.`;
  }

  // Who is batting right now?
  if (/who(?:'s| is)\s+(?:currently\s+)?batting/.test(q)) {
    const striker = sc.batters.find((b) => b.playerId === sc.currentStrikerId);
    const nonStriker = sc.batters.find((b) => b.playerId === sc.currentNonStrikerId);
    if (!striker && !nonStriker) {
      return `${scopePrefix}there are currently no active batters at the crease.`;
    }
    const parts = [
      striker ? `${striker.name} (${striker.runs} off ${striker.balls}, on strike)` : null,
      nonStriker ? `${nonStriker.name} (${nonStriker.runs} off ${nonStriker.balls})` : null,
    ].filter(Boolean);
    return `${scopePrefix}currently batting for ${sc.battingTeam.name}: ${parts.join(' and ')}.`;
  }

  // Who is bowling right now?
  if (/who(?:'s| is)\s+(?:currently\s+)?bowling/.test(q)) {
    const bowler = sc.bowlers.find((b) => b.playerId === sc.currentBowlerId);
    if (!bowler) {
      return `${scopePrefix}no bowler is currently active.`;
    }
    return `${scopePrefix}${bowler.name} is currently bowling for ${sc.bowlingTeam.name} with figures of ${bowler.wickets}/${bowler.runsConceded} in ${bowler.overs} overs.`;
  }

  // Current run rate / required run rate.
  if (q.includes('run rate') || /\bcrr\b/.test(q) || /\brrr\b/.test(q)) {
    const base = `${scopePrefix}the current run rate for ${sc.battingTeam.name} is ${sc.currentRunRate.toFixed(2)} (${sc.totalRuns}/${sc.totalWickets} in ${sc.overs} overs)`;
    if (sc.requiredRunRate !== null && sc.remainingRuns !== null) {
      return `${base}, and the required run rate is ${sc.requiredRunRate.toFixed(2)} (${sc.remainingRuns} needed off ${sc.remainingLegalBalls} balls).`;
    }
    return `${base}.`;
  }

  // Overs remaining / balls remaining.
  if (q.includes('overs remaining') || q.includes('overs left') || q.includes('balls remaining')) {
    const remainingBalls = Math.max(0, ctx.maxOvers * 6 - sc.legalBalls);
    return `${scopePrefix}there are ${formatOvers(remainingBalls)} overs (${remainingBalls} legal balls) remaining in innings ${sc.inningsNumber}.`;
  }

  // Runs needed to win / target.
  if (q.includes('need to win') || q.includes('target')) {
    if (sc.target === null || sc.remainingRuns === null || sc.remainingLegalBalls === null) {
      return `${scopePrefix}no chase target has been set yet because the second innings is not active.`;
    }
    if (sc.remainingRuns <= 0) {
      return `${scopePrefix}the target of ${sc.target} has already been achieved.`;
    }
    return `${scopePrefix}${sc.battingTeam.name} need ${sc.remainingRuns} more run${sc.remainingRuns === 1 ? '' : 's'} from ${sc.remainingLegalBalls} legal balls to reach the target of ${sc.target}.`;
  }

  // How many wickets have fallen?
  if (q.includes('how many wickets')) {
    return `${scopePrefix}${sc.totalWickets} wicket${sc.totalWickets === 1 ? '' : 's'} ${sc.totalWickets === 1 ? 'has' : 'have'} fallen in innings ${sc.inningsNumber} (${sc.battingTeam.name}: ${sc.totalRuns}/${sc.totalWickets}).`;
  }

  // Boundaries / fours / sixes.
  if (
    q.includes('how many boundaries') ||
    q.includes('how many fours') ||
    q.includes('how many sixes')
  ) {
    if (q.includes('sixes') && !q.includes('fours') && !q.includes('boundaries')) {
      return `${scopePrefix}${ctx.boundaries.sixes} six${ctx.boundaries.sixes === 1 ? '' : 'es'} ${ctx.boundaries.sixes === 1 ? 'has' : 'have'} been hit in the recorded innings.`;
    }
    if (q.includes('fours') && !q.includes('sixes') && !q.includes('boundaries')) {
      return `${scopePrefix}${ctx.boundaries.fours} four${ctx.boundaries.fours === 1 ? '' : 's'} ${ctx.boundaries.fours === 1 ? 'has' : 'have'} been hit in the recorded innings.`;
    }
    return `${scopePrefix}${ctx.boundaries.total} boundaries (${ctx.boundaries.fours} fours and ${ctx.boundaries.sixes} sixes) have been hit in the recorded innings.`;
  }

  // Last / previous over summary.
  if (q.includes('last over') || q.includes('previous over')) {
    const lo = ctx.lastOverSummary;
    if (!lo) {
      return "I don't have enough recorded match data to confirm the previous over.";
    }
    return `${scopePrefix}in innings ${lo.inningsNumber}, over ${lo.overNumber} (${lo.isComplete ? 'completed' : 'in progress'}) produced ${lo.totalRuns} run${lo.totalRuns === 1 ? '' : 's'} and ${lo.wickets} wicket${lo.wickets === 1 ? '' : 's'} across ${lo.deliveries} deliveries.`;
  }

  // Top scorer / most runs.
  if (q.includes('most runs') || q.includes('top scorer') || q.includes('highest scorer')) {
    if (!ctx.topBatter) {
      return "I don't have enough recorded match data to confirm the highest scorer.";
    }
    return `${scopePrefix}the highest-scoring batter in the recorded innings is ${ctx.topBatter.name} (${ctx.topBatter.team}) with ${ctx.topBatter.runs} runs off ${ctx.topBatter.balls} balls (${ctx.topBatter.fours} fours, ${ctx.topBatter.sixes} sixes).`;
  }

  // Simple current score question.
  if (/how many runs have been scored|what(?:'s| is) the (?:current )?score/.test(q)) {
    return `${scopePrefix}${sc.battingTeam.name} are ${sc.totalRuns}/${sc.totalWickets} in ${sc.overs} overs (innings ${sc.inningsNumber}, CRR ${sc.currentRunRate.toFixed(2)}).`;
  }

  return null;
}

export async function askMatchQuestion(params: {
  matchId: string;
  question: string;
  cycleId?: string;
  providers?: AiProvider[];
}): Promise<AskMatchResponse> {
  const startedAt = Date.now();
  aiMetrics.askRequests += 1;

  try {
    const trimmed = params.question.trim();
    if (trimmed.length > env.ASK_MAX_QUESTION_LENGTH) {
      throw new AppError(`Question must be ${env.ASK_MAX_QUESTION_LENGTH} characters or fewer.`, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
      });
    }

    const ctx = await buildAskMatchContext({
      matchId: params.matchId,
      ...(params.cycleId ? { cycleId: params.cycleId } : {}),
      question: trimmed,
    });

    // Deterministic fast-path for straightforward factual queries.
    const deterministic = tryDeterministicAnswer(trimmed, ctx);
    if (deterministic !== null) {
      aiMetrics.recordAskLatency(Date.now() - startedAt);
      return { answer: deterministic };
    }

    const providers = params.providers ?? createConfiguredAiProviders('ask');
    const result = await runWithAiProviders(providers, {
      task: 'ask',
      systemPrompt: ASK_MATCH_SYSTEM_PROMPT,
      userPrompt: buildAskMatchUserPrompt({
        matchFacts: serializeContextForPrompt(ctx),
        userQuestion: trimmed,
      }),
      schema: askMatchOutputSchema,
      temperature: 0.1,
      maxOutputTokens: 280,
    });

    aiMetrics.recordAskLatency(Date.now() - startedAt);
    return { answer: result.data.answer };
  } catch (error) {
    aiMetrics.askErrors += 1;
    aiMetrics.recordAskLatency(Date.now() - startedAt);

    if (error instanceof AppError) {
      throw error;
    }

    // Never fabricate a fake fallback answer when the AI provider is unavailable or fails.
    throw new AppError(
      error instanceof AiNotConfiguredError
        ? 'Ask the Match AI service is currently unavailable because no AI provider is configured.'
        : 'Ask the Match AI service is temporarily unavailable. Please try again shortly.',
      {
        statusCode: 503,
        code: 'AI_UNAVAILABLE',
      },
    );
  }
}
