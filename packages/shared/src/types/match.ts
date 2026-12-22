export type MatchStatus = 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ABANDONED';

export type MatchType = 'T20' | 'ODI' | 'TEST';

export type PlayerRole = 'BATTER' | 'BOWLER' | 'ALL_ROUNDER' | 'WICKET_KEEPER';

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  country: string;
  logoUrl: string | null;
}

export interface Player {
  id: string;
  name: string;
  teamId: string;
  role: PlayerRole;
  battingStyle: string | null;
  bowlingStyle: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Match {
  id: string;
  title: string;
  teamAId: string;
  teamBId: string;
  venue: string;
  matchType: MatchType;
  status: MatchStatus;
  currentInnings: number;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type InningsStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface Innings {
  id: string;
  matchId: string;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  extras: number;
  status: InningsStatus;
  createdAt: string;
  updatedAt: string;
}

export type BallExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';

export type WicketType =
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
  seq: number;
  overNumber: number;
  ballNumber: number;
  batterId: string;
  bowlerId: string;
  runs: number;
  extras: number;
  extraType: BallExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  commentary: string | null;
  createdAt: string;
}

export interface Commentary {
  id: string;
  ballId: string;
  text: string;
  provider: string;
  generatedAt: string;
  createdAt: string;
}
