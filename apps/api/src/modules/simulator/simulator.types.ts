export type SimulationProfile = 'balanced' | 'high_scoring' | 'bowling_friendly';

export type Rng = () => number;

export interface SimulatorStatus {
  matchId: string;
  running: boolean;
  hasLock: boolean;
  intervalMs: number;
  profile: SimulationProfile;
  ownerId: string;
}

export interface DeliveryGenerationContext {
  batter: { id: string; name: string; battingRating: number };
  nonStriker: { id: string; name: string };
  bowler: { id: string; name: string; bowlingRating: number };
  fieldingTeamPlayers: Array<{ id: string; name: string; role: string }>;
  inningsNumber: number;
  overNumber: number;
  maxOvers: number;
  wicketsRemaining: number;
  requiredRunRate: number | null;
  profile: SimulationProfile;
  rng: Rng;
}
