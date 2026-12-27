import type { BallHistoryItem, MatchListResponse } from '@krikbuzz/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminSimulatorControls } from '@/components/admin-simulator-controls';
import { AskMatchPanel } from '@/components/ask-match-panel';
import { LeaderboardView } from '@/components/leaderboard-view';
import { formatDeliveryChip } from '@/components/match-scoreboard';
import { MatchesList } from '@/components/matches-list';
import { PredictionCard } from '@/components/prediction-card';
import { TeamCrest } from '@/components/ui/team-crest';
import { ApiClientError } from '@/services/api-client';
import { useAuthStore } from '@/store/auth.store';

const mockFetchMatches = vi.fn();
const mockControlSimulation = vi.fn();
const mockAskMatchApi = vi.fn();
const mockFetchPredictionStatus = vi.fn();
const mockSubmitPrediction = vi.fn();
const mockFetchGlobalLeaderboard = vi.fn();
const mockFetchMatchLeaderboard = vi.fn();

vi.mock('@/services/matches', () => ({
  fetchMatches: () => mockFetchMatches(),
  controlMatchSimulation: (...args: unknown[]) => mockControlSimulation(...args),
  fetchMatchDetail: vi.fn(),
  fetchMatchBalls: vi.fn(),
}));

vi.mock('@/services/ai', () => ({
  askMatchApi: (...args: unknown[]) => mockAskMatchApi(...args),
  fetchMatchCommentary: vi.fn(),
  fetchBallCommentary: vi.fn(),
}));

vi.mock('@/services/predictions', () => ({
  fetchPredictionStatus: (...args: unknown[]) => mockFetchPredictionStatus(...args),
  submitPredictionApi: (...args: unknown[]) => mockSubmitPrediction(...args),
  fetchMyPredictions: vi.fn(),
}));

vi.mock('@/services/leaderboard', () => ({
  fetchGlobalLeaderboard: (...args: unknown[]) => mockFetchGlobalLeaderboard(...args),
  fetchMatchLeaderboard: (...args: unknown[]) => mockFetchMatchLeaderboard(...args),
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function makeBall(overrides: Partial<BallHistoryItem>): BallHistoryItem {
  return {
    id: 'b-1',
    matchId: 'demo',
    cycleId: 'c-1',
    inningsId: 'i-1',
    inningsNumber: 1,
    seq: 1,
    overNumber: 0,
    ballNumber: 1,
    deliveryNumber: 1,
    batter: { id: 'p1', name: 'Aarav' },
    nonStriker: { id: 'p2', name: 'Rohan' },
    bowler: { id: 'bw1', name: 'Reed' },
    batRuns: 0,
    extraRuns: 0,
    totalRuns: 0,
    extraType: 'NONE',
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    fielder: null,
    commentary: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: null, status: 'unauthenticated', initialized: true });
});

describe('UI primitives & delivery formatting', () => {
  it('renders team crest initials and formats delivery chips accurately', () => {
    render(<TeamCrest shortName="MUM" accent />);
    expect(screen.getByText('MUM')).toBeInTheDocument();

    expect(formatDeliveryChip(makeBall({ batRuns: 0 })).label).toBe('0');
    expect(formatDeliveryChip(makeBall({ batRuns: 4 })).label).toBe('4');
    expect(formatDeliveryChip(makeBall({ batRuns: 6 })).label).toBe('6');
    expect(formatDeliveryChip(makeBall({ isWicket: true, wicketType: 'BOWLED' })).label).toBe('W');
    expect(
      formatDeliveryChip(
        makeBall({ extraType: 'WIDE', extraRuns: 1, totalRuns: 1, isLegal: false }),
      ).label,
    ).toBe('Wd');
    expect(
      formatDeliveryChip(
        makeBall({ extraType: 'NO_BALL', batRuns: 2, extraRuns: 1, totalRuns: 3, isLegal: false }),
      ).label,
    ).toBe('2Nb');
    expect(
      formatDeliveryChip(makeBall({ extraType: 'LEG_BYE', extraRuns: 2, totalRuns: 2 })).label,
    ).toBe('2LB');
  });
});

describe('MatchesList', () => {
  it('renders matches from API and supports search & status filtering', async () => {
    const payload: MatchListResponse = {
      matches: [
        {
          id: 'demo',
          title: 'Mumbai Mavericks vs Sydney Strikers',
          venue: 'Wankhede Stadium',
          matchType: 'T20',
          maxOvers: 20,
          status: 'LIVE',
          currentInnings: 1,
          activeCycleNumber: 1,
          lastBallSeq: 12,
          teamA: {
            id: 'a',
            name: 'Mumbai Mavericks',
            shortName: 'MUM',
            country: 'India',
            logoUrl: null,
          },
          teamB: {
            id: 'b',
            name: 'Sydney Strikers',
            shortName: 'SYD',
            country: 'Australia',
            logoUrl: null,
          },
          currentCycle: null,
          score: {
            runs: 24,
            wickets: 1,
            legalBalls: 12,
            overs: '2.0',
            runRate: 12,
            battingTeamShortName: 'MUM',
          },
          inningsSummaries: [],
          resultSummary: null,
          startedAt: null,
          endedAt: null,
        },
        {
          id: 'match-2',
          title: 'London Lions vs Cape Cobras',
          venue: "Lord's",
          matchType: 'T20',
          maxOvers: 20,
          status: 'COMPLETED',
          currentInnings: 2,
          activeCycleNumber: 1,
          lastBallSeq: 240,
          teamA: {
            id: 'c',
            name: 'London Lions',
            shortName: 'LON',
            country: 'UK',
            logoUrl: null,
          },
          teamB: {
            id: 'd',
            name: 'Cape Cobras',
            shortName: 'CAP',
            country: 'SA',
            logoUrl: null,
          },
          currentCycle: null,
          score: null,
          inningsSummaries: [],
          resultSummary: 'London Lions won by 10 runs',
          startedAt: null,
          endedAt: null,
        },
      ],
    };
    mockFetchMatches.mockResolvedValue(payload);

    renderWithQuery(<MatchesList />);

    expect(await screen.findByText(/Mumbai Mavericks vs Sydney Strikers/)).toBeInTheDocument();
    expect(screen.getByText(/London Lions vs Cape Cobras/)).toBeInTheDocument();
    expect(screen.getByText('24/1')).toBeInTheDocument();

    // Status filter: Completed
    fireEvent.click(screen.getByRole('button', { name: 'Completed' }));
    expect(screen.queryByText(/Mumbai Mavericks/)).not.toBeInTheDocument();
    expect(screen.getByText(/London Lions vs Cape Cobras/)).toBeInTheDocument();

    // Reset via All and search
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByLabelText(/Search matches/i), { target: { value: 'Wankhede' } });
    expect(screen.getByText(/Mumbai Mavericks/)).toBeInTheDocument();
    expect(screen.queryByText(/London Lions/)).not.toBeInTheDocument();
  });
});

describe('AskMatchPanel', () => {
  it('shows sign-in prompt when unauthenticated and renders grounded answers when signed in', async () => {
    const { rerender } = render(<AskMatchPanel matchId="demo" />);
    expect(screen.getByText(/Sign in/i)).toBeInTheDocument();

    useAuthStore.setState({
      user: { id: 'u1', name: 'Nidhi', email: 'n@example.com', role: 'FAN', avatarUrl: null },
      status: 'authenticated',
      initialized: true,
    });
    mockAskMatchApi.mockResolvedValueOnce({ answer: 'Mumbai Mavericks are 24/1 after 2.0 overs.' });

    rerender(<AskMatchPanel matchId="demo" cycleId="c1" />);
    fireEvent.click(screen.getByRole('button', { name: 'What is the current run rate?' }));

    expect(
      await screen.findByText('Mumbai Mavericks are 24/1 after 2.0 overs.'),
    ).toBeInTheDocument();
    expect(mockAskMatchApi).toHaveBeenCalledWith('demo', 'What is the current run rate?', 'c1');

    // Unavailable AI returns distinct warning alert without fabricating answer.
    mockAskMatchApi.mockRejectedValueOnce(
      new ApiClientError('No AI provider configured.', 503, 'AI_UNAVAILABLE'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Summarize the last over.' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No AI provider configured.');
  });
});

describe('PredictionCard', () => {
  it('allows authenticated fan to select a bucket and submit before lock', async () => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Nidhi', email: 'n@example.com', role: 'FAN', avatarUrl: null },
      status: 'authenticated',
      initialized: true,
    });

    mockFetchPredictionStatus.mockResolvedValue({
      matchId: 'demo',
      cycleId: 'c1',
      cycleNumber: 1,
      currentInnings: 1,
      currentOver: 1,
      nextEligibleOver: 2,
      maxOvers: 20,
      isWindowOpen: true,
      reasonClosed: null,
      hasPredicted: false,
      existingPrediction: null,
      latestScoredPrediction: null,
      availableBuckets: ['0-5', '6-10', '11+'],
    });
    mockSubmitPrediction.mockResolvedValue({
      success: true,
      prediction: {
        id: 'p1',
        matchId: 'demo',
        cycleId: 'c1',
        cycleNumber: 1,
        innings: 1,
        over: 2,
        bucket: '6-10',
        actualRuns: null,
        actualBucket: null,
        points: 0,
        outcome: null,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        lockedAt: null,
        scoredAt: null,
      },
    });

    renderWithQuery(<PredictionCard matchId="demo" />);
    expect(await screen.findByText(/Inn 1 · Over 2/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /6–10/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit Prediction' }));

    await waitFor(() => {
      expect(mockSubmitPrediction).toHaveBeenCalledWith('demo', {
        innings: 1,
        over: 2,
        bucket: '6-10',
      });
    });
  });
});

describe('LeaderboardView', () => {
  it('displays competition-ranked tied entries and highlights current user', async () => {
    useAuthStore.setState({
      user: { id: 'u2', name: 'Riya Fan', email: 'r@example.com', role: 'FAN', avatarUrl: null },
      status: 'authenticated',
      initialized: true,
    });
    mockFetchGlobalLeaderboard.mockResolvedValue({
      scope: 'global',
      period: 'all',
      total: 2,
      limit: 50,
      offset: 0,
      updatedAt: new Date().toISOString(),
      currentUserEntry: {
        rank: 1,
        userId: 'u2',
        displayName: 'Riya Fan',
        avatarUrl: null,
        totalPoints: 20,
        exactPredictions: 2,
        adjacentPredictions: 0,
        correctPredictions: 2,
        totalPredictions: 2,
        accuracy: 100,
      },
      entries: [
        {
          rank: 1,
          userId: 'u1',
          displayName: 'Aarav Fan',
          avatarUrl: null,
          totalPoints: 20,
          exactPredictions: 2,
          adjacentPredictions: 0,
          correctPredictions: 2,
          totalPredictions: 2,
          accuracy: 100,
        },
        {
          rank: 1,
          userId: 'u2',
          displayName: 'Riya Fan',
          avatarUrl: null,
          totalPoints: 20,
          exactPredictions: 2,
          adjacentPredictions: 0,
          correctPredictions: 2,
          totalPredictions: 2,
          accuracy: 100,
        },
      ],
    });

    renderWithQuery(<LeaderboardView />);
    expect(await screen.findAllByText('Aarav Fan')).not.toHaveLength(0);
    expect(screen.getByText(/Your position:/)).toBeInTheDocument();
    expect(screen.getByText('you')).toBeInTheDocument();
  });
});

describe('AdminSimulatorControls', () => {
  it('hides controls for FAN users and requires confirmation before ADMIN actions', async () => {
    useAuthStore.setState({
      user: { id: 'u1', name: 'Fan', email: 'f@example.com', role: 'FAN', avatarUrl: null },
      status: 'authenticated',
      initialized: true,
    });
    const { container, rerender } = render(
      <AdminSimulatorControls matchId="demo" simulatorRunning={false} />,
    );
    expect(container.firstChild).toBeNull();

    useAuthStore.setState({
      user: { id: 'admin', name: 'Admin', email: 'a@example.com', role: 'ADMIN', avatarUrl: null },
      status: 'authenticated',
      initialized: true,
    });
    mockControlSimulation.mockResolvedValue({
      matchId: 'demo',
      action: 'step',
      running: false,
      cycleId: 'c1',
      cycleNumber: 1,
      seq: 5,
      matchStatus: 'LIVE',
    });

    rerender(<AdminSimulatorControls matchId="demo" simulatorRunning={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Step 1 ball/i }));
    expect(screen.getByText(/Confirm action:/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(mockControlSimulation).toHaveBeenCalledWith('demo', 'step');
    });
    expect(await screen.findByText(/Simulator step complete/)).toBeInTheDocument();
  });
});
