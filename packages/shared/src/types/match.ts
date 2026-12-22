export type MatchStatus =
  'SCHEDULED' | 'TOSS' | 'LIVE' | 'INNINGS_BREAK' | 'COMPLETED' | 'ABANDONED' | 'POSTPONED';

export type MatchFormat = 'T20' | 'ODI' | 'TEST' | 'T10';

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  countryCode: string | null;
  primaryColor: string | null;
  logoUrl: string | null;
}

export interface Match {
  id: string;
  slug: string;
  title: string;
  seriesName: string;
  format: MatchFormat;
  status: MatchStatus;
  venue: string;
  city: string;
  scheduledStartAt: string;
  startedAt: string | null;
  completedAt: string | null;
  totalOvers: number;
  homeTeam: TeamSummary;
  awayTeam: TeamSummary;
  tossWinnerTeamId: string | null;
  tossDecision: 'BAT' | 'BOWL' | null;
  winnerTeamId: string | null;
  resultSummary: string | null;
  currentInningsNumber: number | null;
  lastSequence: number;
  createdAt: string;
  updatedAt: string;
}

export type InningsStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'DECLARED';

export interface Innings {
  id: string;
  matchId: string;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  status: InningsStatus;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  extras: number;
  targetRuns: number | null;
  runRate: number;
  requiredRunRate: number | null;
  createdAt: string;
  updatedAt: string;
}

export type BallExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE' | 'PENALTY';

export type WicketType =
  | 'NONE'
  | 'BOWLED'
  | 'CAUGHT'
  | 'LBW'
  | 'RUN_OUT'
  | 'STUMPED'
  | 'HIT_WICKET'
  | 'RETIRED_HURT'
  | 'OBSTRUCTING_FIELD';

export interface Ball {
  id: string;
  matchId: string;
  inningsId: string;
  sequence: number;
  overNumber: number;
  ballInOver: number;
  isLegalDelivery: boolean;
  batterId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsOffBat: number;
  extraRuns: number;
  totalRuns: number;
  extraType: BallExtraType;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedBatterId: string | null;
  commentaryText: string | null;
  occurredAt: string;
}
