export type MatchMode = 'single' | 'tournament';
export type MatchStage = 'single' | 'league' | 'tiebreaker' | 'semifinal' | 'final';
export type MatchStatus = 'live' | 'innings_break' | 'super_over_break' | 'completed';
export type TournamentStatus = 'league' | 'tiebreaker' | 'knockouts' | 'completed';
export type ExtraType = 'none' | 'wide' | 'noball';

export interface InningsSummary {
  battingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  wides: number;
  noBalls: number;
}

export interface BallEvent {
  id: string;
  innings: 1 | 2;
  overNum: number;
  ballInOver: number;
  runsOffBat: number;
  totalRuns: number;
  extraType: ExtraType;
  isWicket: boolean;
  label: string;
  commentary: string;
}

export interface SuperOverState {
  active: boolean;
  round: number;
  status: MatchStatus;
  currentInnings: 1 | 2;
  battingFirst: string;
  oversLimit: number;
  wicketsLimit: number;
  innings1: InningsSummary;
  innings2: InningsSummary;
  ballEvents: BallEvent[];
}

export interface MatchDoc {
  id: string;
  shareCode: string;
  mode: MatchMode;
  tournamentId: string;
  stage: MatchStage;
  ownerId: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  wicketsLimit: number;
  streamUrl: string;
  status: MatchStatus;
  currentInnings: 1 | 2;
  battingFirst: string;
  innings1: InningsSummary;
  innings2: InningsSummary;
  superOver?: SuperOverState;
  winner: string;
  resultText: string;
  ballEvents: BallEvent[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TournamentFixture {
  matchId: string;
  teamA: string;
  teamB: string;
  stage: Exclude<MatchStage, 'single'>;
  status: 'scheduled' | 'live' | 'completed';
  innings1Runs: number;
  innings1Wickets: number;
  innings1LegalBalls: number;
  innings1BattingTeam: string;
  innings2Runs: number;
  innings2Wickets: number;
  innings2LegalBalls: number;
  innings2BattingTeam: string;
  oversLimit: number;
  wicketsLimit: number;
  winner: string;
  resultText: string;
}

export interface TournamentDoc {
  id: string;
  otpCode: string;
  name: string;
  ownerId: string;
  oversPerMatch: number;
  wicketsPerInnings: number;
  teams: string[];
  fixtures: TournamentFixture[];
  status: TournamentStatus;
  champion: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StandingsRow {
  team: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
  runsFor: number;
  ballsFaced: number;
  runsAgainst: number;
  ballsBowled: number;
}

export interface TieBreakerPair {
  teamA: string;
  teamB: string;
  points: number;
  nrr: number;
}
