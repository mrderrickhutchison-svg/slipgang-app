import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import MyBets from '@/app/(tabs)/mybets';
import { supabase } from '@/lib/supabase';

jest.useFakeTimers();
jest.setSystemTime(new Date('2026-03-15T12:00:00Z'));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

const TEST_USER = { id: 'user-1' };

const ACTIVE_BETS = [
  { id: 'a1', user_id: 'user-1', sportsbook: 'fanduel', bet_type: 'single', odds: '-110', stake: 50, potential_payout: 95.45, status: 'pending', raw_source: 'Chiefs -3.5', bet_legs: [], created_at: '2026-03-01T00:00:00Z' },
  { id: 'a2', user_id: 'user-1', sportsbook: 'draftkings', bet_type: 'single', odds: '+120', stake: 25, potential_payout: 55, status: 'winning', raw_source: 'Lakers ML', bet_legs: [], created_at: '2026-03-02T00:00:00Z' },
  { id: 'a3', user_id: 'user-1', sportsbook: 'betmgm', bet_type: 'single', odds: '-150', stake: 100, potential_payout: 166.67, status: 'losing', raw_source: 'Celtics -5.5', bet_legs: [], created_at: '2026-03-03T00:00:00Z' },
];

const SETTLED_BETS = [
  { id: 's1', sportsbook: 'fanduel', bet_type: 'single', odds: '-110', stake: 50, potential_payout: 90, status: 'won', raw_source: 'Chiefs -3.5', settled_at: '2026-03-05T00:00:00Z' },
  { id: 's2', sportsbook: 'draftkings', bet_type: 'single', odds: '+120', stake: 30, potential_payout: 55, status: 'lost', raw_source: 'Lakers ML', settled_at: '2026-03-10T00:00:00Z' },
  { id: 's3', sportsbook: 'betmgm', bet_type: 'single', odds: '-150', stake: 40, potential_payout: 70, status: 'won', raw_source: 'Celtics -5.5', settled_at: '2026-02-10T00:00:00Z' },
  { id: 's4', sportsbook: 'caesars', bet_type: 'single', odds: '-110', stake: 20, potential_payout: 38, status: 'pushed', raw_source: 'Nuggets -2.5', settled_at: '2026-03-12T00:00:00Z' },
];

function mockBetsQuery({ active = ACTIVE_BETS, settled = SETTLED_BETS } = {}) {
  supabase.from.mockImplementation((table) => {
    if (table !== 'bets') throw new Error(`Unexpected table in test: ${table}`);
    let statusFilter = [];
    const builder = {
      select: jest.fn(() => builder),
      eq: jest.fn(() => builder),
      in: jest.fn((_col, values) => { statusFilter = values; return builder; }),
      order: jest.fn(() => builder),
      limit: jest.fn(() => {
        const isActive = statusFilter.includes('pending');
        return Promise.resolve({ data: isActive ? active : settled, error: null });
      }),
    };
    return builder;
  });
}

describe('My Bets screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    supabase.auth.getUser.mockResolvedValue({ data: { user: TEST_USER } });
    supabase.channel.mockImplementation(() => ({
      on: jest.fn(() => ({ subscribe: jest.fn(() => ({})) })),
    }));
  });

  test('shows active bets with correct summary stats', async () => {
    mockBetsQuery();
    await render(<MyBets />);

    await waitFor(() => {
      expect(screen.getByText('Chiefs -3.5')).toBeOnTheScreen();
    });
    // Active: 3 total, 1 winning, 1 losing, 1 pending, $175 at risk (50+25+100)
    expect(screen.getByText('3')).toBeOnTheScreen();
    expect(screen.getByText('$175')).toBeOnTheScreen();
    expect(screen.getByText('Lakers ML')).toBeOnTheScreen();
    expect(screen.getByText('Celtics -5.5')).toBeOnTheScreen();
  });

  test('shows the empty state when there are no active bets', async () => {
    mockBetsQuery({ active: [] });
    await render(<MyBets />);
    await waitFor(() => {
      expect(screen.getByText('The Doghouse is empty')).toBeOnTheScreen();
    });
    expect(screen.getByText('Add your first bet to start tracking!')).toBeOnTheScreen();
  });

  test('switches to the Settled tab and shows computed P&L stats', async () => {
    const user = userEvent.setup();
    mockBetsQuery();
    await render(<MyBets />);
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());

    await user.press(screen.getByText('Settled'));

    // wins=2 (s1,s3), losses=1 (s2) -> "2W-1L"
    await waitFor(() => {
      expect(screen.getByText('2W-1L')).toBeOnTheScreen();
    });
    // wagered = 50+30+40+20 = 140
    expect(screen.getByText('$140')).toBeOnTheScreen();
    // winRate = round(2/3*100) = 67%
    expect(screen.getByText('67%')).toBeOnTheScreen();
    // This month (s1,s2,s4): wagered 100, won payout 90 -> netPL = -10
    expect(screen.getByText('-$10')).toBeOnTheScreen();
    // vs last month: -10 - 30 = -40
    expect(screen.getByText(/-\$40 vs last month/)).toBeOnTheScreen();
  });

  test('shows settled bet outcomes with the correct result label', async () => {
    const user = userEvent.setup();
    mockBetsQuery();
    await render(<MyBets />);
    await user.press(screen.getByText('Settled'));

    await waitFor(() => expect(screen.getAllByText('WON')).toHaveLength(2));
    expect(screen.getByText('LOST')).toBeOnTheScreen();
    expect(screen.getByText('PUSH')).toBeOnTheScreen();
    // a lost bet's payout column shows $0, not the stored potential_payout
    expect(screen.getByText('$30.00 → $0')).toBeOnTheScreen();
    expect(screen.getByText('$50.00 → $90')).toBeOnTheScreen();
  });

  test('hides the "vs last month" line when there are no settled bets from last month', async () => {
    const user = userEvent.setup();
    mockBetsQuery({ settled: SETTLED_BETS.filter(b => b.id !== 's3') });
    await render(<MyBets />);
    await user.press(screen.getByText('Settled'));

    await waitFor(() => expect(screen.getByText('Net P&L')).toBeOnTheScreen());
    expect(screen.queryByText(/vs last month/)).not.toBeOnTheScreen();
  });

  test('shows the empty state when there are no settled bets', async () => {
    const user = userEvent.setup();
    mockBetsQuery({ settled: [] });
    await render(<MyBets />);
    await user.press(screen.getByText('Settled'));

    await waitFor(() => {
      expect(screen.getByText('No settled bets yet')).toBeOnTheScreen();
    });
  });

  test('scopes the realtime subscription to the signed-in user', async () => {
    mockBetsQuery();
    await render(<MyBets />);

    await waitFor(() => expect(supabase.channel).toHaveBeenCalledWith('bets-changes'));
    const channelInstance = supabase.channel.mock.results[0].value;
    expect(channelInstance.on).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({ event: '*', schema: 'public', table: 'bets', filter: 'user_id=eq.user-1' }),
      expect.any(Function)
    );
  });

  test('selecting a group-by tab marks it selected', async () => {
    const user = userEvent.setup();
    mockBetsQuery();
    await render(<MyBets />);
    await waitFor(() => expect(screen.getByText('Chiefs -3.5')).toBeOnTheScreen());

    const bookTab = screen.getByText('Book');
    await user.press(bookTab);
    expect(screen.getByRole('tab', { name: 'Book', selected: true })).toBeOnTheScreen();
  });
});
