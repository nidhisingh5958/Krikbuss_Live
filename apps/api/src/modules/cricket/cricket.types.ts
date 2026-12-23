import type {
  BallCreatedEvent,
  BallExtraType,
  InningsStatus,
  MatchStatus,
  MatchType,
  PlayerSummary,
  TeamSummary,
  WicketType,
} from '@krikbuzz/shared';

export type { BallCreatedEvent };

export interface DeliveryInput {
  batterId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extraRuns?: number;
  extraType?: BallExtraType;
  isWicket?: boolean;
  wicketType?: WicketType | null;
  dismissedPlayerId?: string | null;
  fielderId?: string | null;
  crossedOnRunOut?: boolean;
  commentary?: string | null;
}

export interface InningsState {
  inningsId: string;
  matchId: string;
  cycleId: string;
  inningsNumber: number;
  matchType: MatchType;
  maxOvers: number;
  totalPlayersPerTeam: number;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  extras: number;
  currentOverDeliveries: number; // attempted deliveries in current over (including wides/no-balls)
  strikerId: string;
  nonStrikerId: string;
  currentBowlerId: string;
  lastBowlerId: string | null;
  dismissedPlayerIds: string[];
  target: number | null; // set in innings 2 (firstInningsRuns + 1)
  status: InningsStatus;
  matchStatus: MatchStatus;
}

export type InningsTerminationReason = 'ALL_OUT' | 'OVERS_COMPLETED' | 'TARGET_REACHED';

export interface AppliedDeliveryResult {
  overNumber: number;
  ballNumber: number; // legal ball index within over (0..6; unchanged on illegal balls)
  deliveryNumber: number; // attempted delivery number within over (1..)
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  extraType: BallExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  fielderId: string | null;
  isBowlerWicket: boolean;
  nextTotalRuns: number;
  nextTotalWickets: number;
  nextLegalBalls: number;
  nextExtras: number;
  nextStrikerId: string | null;
  nextNonStrikerId: string | null;
  nextLastBowlerId: string | null;
  isOverComplete: boolean;
  isInningsComplete: boolean;
  terminationReason: InningsTerminationReason | null;
  nextInningsStatus: InningsStatus;
  commentary: string | null;
}

export interface BallRecordForCalc {
  id: string;
  seq: number;
  overNumber: number;
  ballNumber: number;
  deliveryNumber: number;
  batterId: string;
  nonStrikerId: string | null;
  bowlerId: string;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  extraType: BallExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  fielderId: string | null;
}

export interface ScorecardCalculationInput {
  inningsId: string;
  inningsNumber: number;
  status: InningsStatus;
  battingTeam: TeamSummary;
  bowlingTeam: TeamSummary;
  battingPlayers: PlayerSummary[];
  bowlingPlayers: PlayerSummary[];
  balls: BallRecordForCalc[];
  maxOvers: number;
  target: number | null;
  currentStrikerId: string | null;
  currentNonStrikerId: string | null;
  currentBowlerId: string | null;
}

export interface MatchResultEvaluation {
  status: 'COMPLETED';
  winnerTeamId: string | null;
  resultSummary: string;
  isTie: boolean;
}
