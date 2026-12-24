import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import Feed from '@/app/(tabs)/index';
import { supabase } from '@/lib/supabase';
import { fetchMyGangs, fetchGangMembersMap } from '@/lib/gangs';
import { recordTailAction, recordTailActionForPicks } from '@/lib/picks';

jest.useFakeTimers();

const mockRouterPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
    channel: jest.fn(),
    removeChannel: jest.fn(),
  },
}));

jest.mock('@/lib/gangs', () => ({
  fetchMyGangs: jest.fn(),
  fetchGangMembersMap: jest.fn(),
}));

jest.mock('@/lib/picks', () => ({
  ...jest.requireActual('@/lib/picks'),
  recordTailAction: jest.fn(),
  recordTailActionForPicks: jest.fn(),
}));

const TEST_USER = { id: 'user-1' };

const ONE_GANG = [
  { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123', created_by: 'user-1', my_display_name: 'Big Dog' },
];

const NAME_MAP = { 'user-1': 'Big Dog', 'user-2': 'Sharp Mike' };

const PICKS = [
  { id: 'p1', gang_id: 'g1', dropper_id: 'user-2', batch_id: null, title: 'Chiefs -3.5', odds: '-110', sportsbook: 'fanduel', status: 'pending', created_at: '2026-03-10T12:00:00Z', tails: [] },
  {
    id: 'p2', gang_id: 'g1', dropper_id: 'user-1', batch_id: 'b1', title: '49ers -6.5', odds: '-110', sportsbook: 'caesars',
    status: 'pending', created_at: '2026-03-10T11:00:00Z', tails: [],
    batches: { title: 'Sunday Parlay', created_at: '2026-03-10T11:00:00Z' },
  },
  {
    id: 'p3', gang_id: 'g1', dropper_id: 'user-1', batch_id: 'b1', title: 'Celtics ML', odds: '-200', sportsbook: 'caesars',
    status: 'pending', created_at: '2026-03-10T11:00:00Z', tails: [],
    batches: { title: 'Sunday Parlay', created_at: '2026-03-10T11:00:00Z' },
  },
];

function mockPicksFeedQuery(rows) {
  supabase.from.mockImplementation((table) => {
    if (table !== 'picks') throw new Error(`Unexpected table in test: ${table}`);
    const builder = {
      select: jest.fn(() => builder),
      order: jest.fn(() => builder),
      range: jest.fn(() => Promise.resolve({ data: rows, error: null })),
    };
    return builder;
  });
}

function channelInstanceFor(name) {
  const idx = supabase.channel.mock.calls.findIndex((call) => call[0] === name);
  if (idx === -1) throw new Error(`channel "${name}" was never created`);
  return supabase.channel.mock.results[idx].value;
}

describe('Gang Feed screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    supabase.auth.getUser.mockResolvedValue({ data: { user: TEST_USER } });
    supabase.channel.mockImplementation(() => ({
      on: jest.fn(() => ({ subscribe: jest.fn(() => ({})) })),
    }));
  });

  test('shows "join a gang" empty state when the user has no gangs', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue([]);
    await render(<Feed />);

    await waitFor(() => expect(screen.getByText('Join a gang first')).toBeOnTheScreen());
    expect(screen.queryByText('Drop a Pick')).not.toBeOnTheScreen();

    await user.press(screen.getByText('Go to Gang'));
    expect(mockRouterPush).toHaveBeenCalledWith('/(tabs)/gang');
  });

  test('shows "no picks yet" empty state for a gang with no picks', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembersMap.mockResolvedValue(NAME_MAP);
    mockPicksFeedQuery([]);
    await render(<Feed />);

    await waitFor(() => expect(screen.getByText('No picks yet')).toBeOnTheScreen());
    expect(screen.getByText('Be the first to drop one')).toBeOnTheScreen();
    expect(screen.getByText('Drop a Pick')).toBeOnTheScreen();
  });

  test('renders a standalone pick and a collapsed batch', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembersMap.mockResolvedValue(NAME_MAP);
    mockPicksFeedQuery(PICKS);
    await render(<Feed />);

    await waitFor(() => expect(screen.getByText('Chiefs -3.5')).toBeOnTheScreen());
    expect(screen.getByText('Sunday Parlay')).toBeOnTheScreen();
    expect(screen.getByText('2 picks')).toBeOnTheScreen();
    // Collapsed by default: individual batch pick titles aren't rendered yet.
    expect(screen.queryByText('49ers -6.5')).not.toBeOnTheScreen();
  });

  test('tailing a standalone pick records the action and updates the count locally without a refetch', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembersMap.mockResolvedValue(NAME_MAP);
    mockPicksFeedQuery(PICKS);
    recordTailAction.mockResolvedValue();
    await render(<Feed />);
    await waitFor(() => expect(screen.getByText('Chiefs -3.5')).toBeOnTheScreen());

    const fetchCallsBefore = supabase.from.mock.calls.length;
    await user.press(screen.getByLabelText('Tail, 0'));

    await waitFor(() => {
      expect(recordTailAction).toHaveBeenCalledWith('p1', 'user-1', 'tail');
    });
    expect(screen.getByLabelText('Tail, 1')).toBeOnTheScreen();
    expect(supabase.from.mock.calls.length).toBe(fetchCallsBefore);
  });

  test('tailing all picks in a batch records every pick at once', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembersMap.mockResolvedValue(NAME_MAP);
    mockPicksFeedQuery(PICKS);
    recordTailActionForPicks.mockResolvedValue();
    await render(<Feed />);
    await waitFor(() => expect(screen.getByText('Sunday Parlay')).toBeOnTheScreen());

    await user.press(screen.getByText('Tail all 2'));

    await waitFor(() => {
      expect(recordTailActionForPicks).toHaveBeenCalledWith(['p2', 'p3'], 'user-1', 'tail');
    });
  });

  test('scopes the picks realtime channel to the user\'s own gangs, and leaves tails unfiltered', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembersMap.mockResolvedValue(NAME_MAP);
    mockPicksFeedQuery(PICKS);
    await render(<Feed />);

    await waitFor(() => expect(supabase.channel).toHaveBeenCalledWith('feed-picks-changes'));
    expect(channelInstanceFor('feed-picks-changes').on).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({ event: '*', schema: 'public', table: 'picks', filter: 'gang_id=in.(g1)' }),
      expect.any(Function)
    );
    expect(channelInstanceFor('feed-tails-changes').on).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({ event: '*', schema: 'public', table: 'tails' }),
      expect.any(Function)
    );
    expect(channelInstanceFor('feed-tails-changes').on.mock.calls[0][1].filter).toBeUndefined();
  });

  test('navigates to drop a pick', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembersMap.mockResolvedValue(NAME_MAP);
    mockPicksFeedQuery(PICKS);
    await render(<Feed />);
    await waitFor(() => expect(screen.getByText('Drop a Pick')).toBeOnTheScreen());

    await user.press(screen.getByText('Drop a Pick'));
    expect(mockRouterPush).toHaveBeenCalledWith('/pick/new');
  });
});
