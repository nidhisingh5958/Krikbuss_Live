export type MatchStatus =
  'UPCOMING' | 'SCHEDULED' | 'LIVE' | 'INNINGS_BREAK' | 'COMPLETED' | 'ABANDONED';

export type MatchCycleStatus = 'SCHEDULED' | 'LIVE' | 'INNINGS_BREAK' | 'COMPLETED' | 'ABANDONED';

export type MatchType = 'T20' | 'ODI' | 'TEST';

export type PlayerRole = 'BATTER' | 'BOWLER' | 'ALL_ROUNDER' | 'WICKET_KEEPER';

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  country: string;
  logoUrl: string | null;
}

export interface PlayerSummary {
  id: string;
  name: string;
  teamId: string;
  role: PlayerRole;
  battingStyle: string | null;
  bowlingStyle: string | null;
  battingRating: number;
  bowlingRating: number;
  battingOrder: number;
}

export interface Player extends PlayerSummary {
  createdAt: string;
  updatedAt: string;
}

export interface MatchCycleSummary {
  id: string;
  matchId: string;
  cycleNumber: number;
  status: MatchCycleStatus;
  currentInnings: number;
  winnerTeamId: string | null;
  resultSummary: string | null;
  startedAt: string;
  endedAt: string | null;
}

export interface Match {
  id: string;
  title: string;
  teamAId: string;
  teamBId: string;
  venue: string;
  matchType: MatchType;
  maxOvers: number;
  status: MatchStatus;
  currentInnings: number;
  activeCycleNumber: number;
  lastBallSeq: number;
  resultSummary: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type InningsStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface Innings {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  extras: number;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastBowlerId: string | null;
  status: InningsStatus;
  createdAt: string;
  updatedAt: string;
}

export type BallExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE' | 'PENALTY';

export type WicketType =
  | 'BOWLED'
  | 'CAUGHT'
  | 'LBW'
  | 'RUN_OUT'
  | 'STUMPED'
  | 'HIT_WICKET'
  | 'RETIRED_HURT'
  | 'RETIRED_OUT'
  | 'OBSTRUCTING_FIELD';

export interface Ball {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  seq: number;
  overNumber: number;
  ballNumber: number;
  deliveryNumber: number;
  batterId: string;
  nonStrikerId: string | null;
  bowlerId: string;
  runs: number;
  extras: number;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  extraType: BallExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayerId: string | null;
  fielderId: string | null;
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

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalties: number;
  total: number;
}

export interface BattingScorecardLine {
  playerId: string;
  name: string;
  role: PlayerRole;
  battingOrder: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  isOnStrike: boolean;
  isAtCrease: boolean;
  dismissalText: string | null;
}

export interface BowlingFiguresLine {
  playerId: string;
  name: string;
  role: PlayerRole;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  isCurrentBowler: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  playerId: string;
  playerName: string;
  seq: number;
}

export interface InningsScorecard {
  inningsId: string;
  inningsNumber: number;
  status: InningsStatus;
  battingTeam: TeamSummary;
  bowlingTeam: TeamSummary;
  totalRuns: number;
  totalWickets: number;
  legalBalls: number;
  overs: string;
  currentRunRate: number;
  target: number | null;
  remainingRuns: number | null;
  remainingLegalBalls: number | null;
  requiredRunRate: number | null;
  extras: ExtrasBreakdown;
  batters: BattingScorecardLine[];
  bowlers: BowlingFiguresLine[];
  fallOfWickets: FallOfWicket[];
  currentStrikerId: string | null;
  currentNonStrikerId: string | null;
  currentBowlerId: string | null;
}

export interface MatchListItem {
  id: string;
  title: string;
  venue: string;
  matchType: MatchType;
  maxOvers: number;
  status: MatchStatus;
  currentInnings: number;
  activeCycleNumber: number;
  lastBallSeq: number;
  teamA: TeamSummary;
  teamB: TeamSummary;
  currentCycle: MatchCycleSummary | null;
  score: {
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
    battingTeamShortName: string;
  } | null;
  inningsSummaries: Array<{
    inningsNumber: number;
    battingTeamShortName: string;
    runs: number;
    wickets: number;
    overs: string;
  }>;
  resultSummary: string | null;
  startedAt: string | null;
  endedAt: string | null;
}

export interface BallHistoryItem {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  inningsNumber: number;
  seq: number;
  overNumber: number;
  ballNumber: number;
  deliveryNumber: number;
  batter: Pick<PlayerSummary, 'id' | 'name'>;
  nonStriker: Pick<PlayerSummary, 'id' | 'name'> | null;
  bowler: Pick<PlayerSummary, 'id' | 'name'>;
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  extraType: BallExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedPlayer: Pick<PlayerSummary, 'id' | 'name'> | null;
  fielder: Pick<PlayerSummary, 'id' | 'name'> | null;
  commentary: string | null;
  createdAt: string;
}

export interface MatchDetail {
  id: string;
  title: string;
  venue: string;
  matchType: MatchType;
  maxOvers: number;
  status: MatchStatus;
  currentInnings: number;
  activeCycleNumber: number;
  lastBallSeq: number;
  resultSummary: string | null;
  startedAt: string | null;
  endedAt: string | null;
  teamA: TeamSummary;
  teamB: TeamSummary;
  currentCycle: MatchCycleSummary | null;
  battingTeam: TeamSummary | null;
  bowlingTeam: TeamSummary | null;
  currentBatter: BattingScorecardLine | null;
  nonStriker: BattingScorecardLine | null;
  currentBowler: BowlingFiguresLine | null;
  target: number | null;
  currentScorecard: InningsScorecard | null;
  inningsScorecards: InningsScorecard[];
  recentBalls: BallHistoryItem[];
  simulatorRunning: boolean;
}

export interface MatchListResponse {
  matches: MatchListItem[];
}

export interface MatchBallsResponse {
  matchId: string;
  since: number;
  lastSeq: number;
  hasMore: boolean;
  balls: BallHistoryItem[];
}

export type SimulationAction = 'step' | 'start' | 'stop';

export interface SimulationControlResponse {
  matchId: string;
  action: SimulationAction;
  running: boolean;
  cycleId: string | null;
  cycleNumber: number | null;
  seq: number | null;
  matchStatus: MatchStatus;
  ball?: BallHistoryItem;
}

export interface BallCreatedEvent {
  type: 'ball.created';
  matchId: string;
  cycleId: string;
  seq: number;
  ball: Ball;
  ballHistory?: BallHistoryItem;
  scorecard: InningsScorecard;
}
