import { Alert, Share } from 'react-native';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import Gang from '@/app/(tabs)/gang';
import { supabase } from '@/lib/supabase';
import { fetchMyGangs, fetchGangMembers, createGang, joinGangByCode, leaveGang } from '@/lib/gangs';
import * as Clipboard from 'expo-clipboard';

jest.useFakeTimers();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
  },
}));

jest.mock('@/lib/gangs', () => ({
  fetchMyGangs: jest.fn(),
  fetchGangMembers: jest.fn(),
  createGang: jest.fn(),
  joinGangByCode: jest.fn(),
  leaveGang: jest.fn(),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(),
}));

const TEST_USER = { id: 'user-1' };

const ONE_GANG = [
  { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123', created_by: 'user-1', my_display_name: 'Big Dog' },
];

const MEMBERS = [
  { user_id: 'user-1', display_name: 'Big Dog', joined_at: '2026-01-01' },
  { user_id: 'user-2', display_name: 'Sharp Mike', joined_at: '2026-01-02' },
];

const PICKS_FOR_LEADERBOARD = [
  { dropper_id: 'user-1', status: 'won' },
  { dropper_id: 'user-1', status: 'won' },
  { dropper_id: 'user-1', status: 'lost' },
  { dropper_id: 'user-2', status: 'won' },
  { dropper_id: 'user-2', status: 'pending' },
];

function mockPicksQuery(data = PICKS_FOR_LEADERBOARD) {
  supabase.from.mockImplementation((table) => {
    if (table !== 'picks') throw new Error(`Unexpected table in test: ${table}`);
    return { select: jest.fn(() => ({ eq: jest.fn(() => Promise.resolve({ data, error: null })) })) };
  });
}

describe('Gang screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    supabase.auth.getUser.mockResolvedValue({ data: { user: TEST_USER } });
  });

  test('shows the empty state with no gang', async () => {
    fetchMyGangs.mockResolvedValue([]);
    await render(<Gang />);
    await waitFor(() => expect(screen.getByText('No gang yet')).toBeOnTheScreen());
    expect(fetchGangMembers).not.toHaveBeenCalled();
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('shows the gang card and a leaderboard ranked by wins', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembers.mockResolvedValue(MEMBERS);
    mockPicksQuery();

    await render(<Gang />);

    await waitFor(() => expect(screen.getByText('The Doghouse')).toBeOnTheScreen());
    expect(screen.getByText('ABC123')).toBeOnTheScreen();
    expect(screen.getByText('2 members')).toBeOnTheScreen();

    // Big Dog: 2W-1L (67%), ranked #1 over Sharp Mike: 1W-0L (100%) since rank is by wins first
    expect(screen.getByText('#1')).toBeOnTheScreen();
    expect(screen.getByText('Big Dog')).toBeOnTheScreen();
    expect(screen.getByText('2-1')).toBeOnTheScreen();
    expect(screen.getByText('67%')).toBeOnTheScreen();
    expect(screen.getByText('#2')).toBeOnTheScreen();
    expect(screen.getByText('Sharp Mike')).toBeOnTheScreen();
    expect(screen.getByText('1-0')).toBeOnTheScreen();
    expect(screen.getByText('100%')).toBeOnTheScreen();
  });

  test('still lists members with a zero record when nobody has dropped a pick', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembers.mockResolvedValue(MEMBERS);
    mockPicksQuery([]);

    await render(<Gang />);
    await waitFor(() => expect(screen.getByText('Big Dog')).toBeOnTheScreen());
    expect(screen.getAllByText('0-0')).toHaveLength(2);
  });

  test('shows a no-picks message when the gang has no members at all', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembers.mockResolvedValue([]);
    mockPicksQuery([]);

    await render(<Gang />);
    await waitFor(() => expect(screen.getByText('No picks dropped yet.')).toBeOnTheScreen());
  });

  test('copies the invite code to the clipboard', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembers.mockResolvedValue(MEMBERS);
    mockPicksQuery();
    await render(<Gang />);
    await waitFor(() => expect(screen.getByText('The Doghouse')).toBeOnTheScreen());

    await user.press(screen.getByLabelText('Copy invite code'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('ABC123');
    expect(screen.getByText('Copied!')).toBeOnTheScreen();
  });

  test('shares the invite code', async () => {
    const user = userEvent.setup();
    jest.spyOn(Share, 'share').mockImplementation(() => Promise.resolve({ action: 'sharedAction' }));
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    fetchGangMembers.mockResolvedValue(MEMBERS);
    mockPicksQuery();
    await render(<Gang />);
    await waitFor(() => expect(screen.getByText('The Doghouse')).toBeOnTheScreen());

    await user.press(screen.getByText('Share Invite'));
    expect(Share.share).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('ABC123') })
    );
  });

  describe('creating a gang', () => {
    async function openForms(user) {
      fetchMyGangs.mockResolvedValue([]);
      await render(<Gang />);
      await waitFor(() => expect(screen.getByText('No gang yet')).toBeOnTheScreen());
      await user.press(screen.getByText('+ Create or Join a Gang'));
    }

    test('blocks submission when the name or display name is missing', async () => {
      const user = userEvent.setup();
      await openForms(user);
      await user.press(screen.getByText('Create Gang'));
      expect(Alert.alert).toHaveBeenCalledWith('Fill in a gang name and your display name');
      expect(createGang).not.toHaveBeenCalled();
    });

    test('creates the gang and shows the invite code', async () => {
      const user = userEvent.setup();
      createGang.mockResolvedValue({ id: 'g1', name: 'The Doghouse', invite_code: 'ABC123' });
      await openForms(user);
      // mock the post-create refetch so fetchAll(gang.id) resolves cleanly
      fetchMyGangs.mockResolvedValue(ONE_GANG);
      fetchGangMembers.mockResolvedValue(MEMBERS);
      mockPicksQuery();

      await user.type(screen.getByPlaceholderText('Gang name'), 'The Doghouse');
      await user.type(screen.getAllByPlaceholderText('Your display name')[0], 'Big Dog');
      await user.press(screen.getByText('Create Gang'));

      await waitFor(() => {
        expect(createGang).toHaveBeenCalledWith('user-1', 'The Doghouse', 'Big Dog');
      });
      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Gang created', 'Share code ABC123 with your crew.');
      });
    });

    test('shows an error alert when creation fails', async () => {
      const user = userEvent.setup();
      createGang.mockRejectedValue({ message: 'Gang name already taken' });
      await openForms(user);

      await user.type(screen.getByPlaceholderText('Gang name'), 'The Doghouse');
      await user.type(screen.getAllByPlaceholderText('Your display name')[0], 'Big Dog');
      await user.press(screen.getByText('Create Gang'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Error', 'Gang name already taken');
      });
    });
  });

  describe('joining a gang', () => {
    async function openForms(user) {
      fetchMyGangs.mockResolvedValue([]);
      await render(<Gang />);
      await waitFor(() => expect(screen.getByText('No gang yet')).toBeOnTheScreen());
      await user.press(screen.getByText('+ Create or Join a Gang'));
    }

    test('blocks submission when the code or display name is missing', async () => {
      const user = userEvent.setup();
      await openForms(user);
      await user.press(screen.getByText('Join Gang'));
      expect(Alert.alert).toHaveBeenCalledWith('Fill in the invite code and your display name');
      expect(joinGangByCode).not.toHaveBeenCalled();
    });

    test('joins the gang with the entered code and display name', async () => {
      const user = userEvent.setup();
      joinGangByCode.mockResolvedValue({ id: 'g1', name: 'The Doghouse', invite_code: 'ABC123' });
      await openForms(user);
      fetchMyGangs.mockResolvedValue(ONE_GANG);
      fetchGangMembers.mockResolvedValue(MEMBERS);
      mockPicksQuery();

      await user.type(screen.getByPlaceholderText('Invite code'), 'ABC123');
      await user.type(screen.getAllByPlaceholderText('Your display name')[1], 'Sharp Mike');
      await user.press(screen.getByText('Join Gang'));

      await waitFor(() => {
        expect(joinGangByCode).toHaveBeenCalledWith('user-1', 'ABC123', 'Sharp Mike');
      });
    });

    test('shows an error alert when joining fails', async () => {
      const user = userEvent.setup();
      joinGangByCode.mockRejectedValue({ message: 'No gang found with that invite code.' });
      await openForms(user);

      await user.type(screen.getByPlaceholderText('Invite code'), 'NOPE12');
      await user.type(screen.getAllByPlaceholderText('Your display name')[1], 'Sharp Mike');
      await user.press(screen.getByText('Join Gang'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Error', 'No gang found with that invite code.');
      });
    });
  });

  describe('leaving a gang', () => {
    test('confirms before leaving, then calls leaveGang', async () => {
      const user = userEvent.setup();
      fetchMyGangs.mockResolvedValue(ONE_GANG);
      fetchGangMembers.mockResolvedValue(MEMBERS);
      mockPicksQuery();
      leaveGang.mockResolvedValue();
      await render(<Gang />);
      await waitFor(() => expect(screen.getByText('The Doghouse')).toBeOnTheScreen());

      await user.press(screen.getByText('Leave'));
      expect(Alert.alert).toHaveBeenCalledWith(
        'Leave Gang',
        'Leave "The Doghouse"?',
        expect.any(Array)
      );

      // Simulate the user confirming the destructive action in the native dialog.
      const buttons = Alert.alert.mock.calls[0][2];
      const leaveButton = buttons.find(b => b.text === 'Leave');
      await leaveButton.onPress();

      expect(leaveGang).toHaveBeenCalledWith('user-1', 'g1');
    });

    test('shows an error alert when leaving fails', async () => {
      const user = userEvent.setup();
      fetchMyGangs.mockResolvedValue(ONE_GANG);
      fetchGangMembers.mockResolvedValue(MEMBERS);
      mockPicksQuery();
      leaveGang.mockRejectedValue({ message: 'Network error' });
      await render(<Gang />);
      await waitFor(() => expect(screen.getByText('The Doghouse')).toBeOnTheScreen());

      await user.press(screen.getByText('Leave'));
      const buttons = Alert.alert.mock.calls[0][2];
      const leaveButton = buttons.find(b => b.text === 'Leave');
      await leaveButton.onPress();

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Error', 'Network error');
      });
    });
  });
});
