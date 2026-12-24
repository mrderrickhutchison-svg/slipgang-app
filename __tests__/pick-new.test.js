import { Alert } from 'react-native';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import DropPick from '@/app/pick/new';
import { supabase } from '@/lib/supabase';
import { fetchMyGangs } from '@/lib/gangs';
import { createBatchWithPicks } from '@/lib/batches';

jest.useFakeTimers();

const mockRouterBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockRouterBack }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
  },
}));

jest.mock('@/lib/gangs', () => ({
  fetchMyGangs: jest.fn(),
}));

jest.mock('@/lib/batches', () => ({
  createBatchWithPicks: jest.fn(),
}));

const TEST_USER = { id: 'user-1' };
const ONE_GANG = [{ id: 'g1', name: 'The Doghouse', invite_code: 'ABC123', created_by: 'user-1', my_display_name: 'Big Dog' }];
const TWO_GANGS = [
  { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123', created_by: 'user-1', my_display_name: 'Big Dog' },
  { id: 'g2', name: 'Sharp Shooters', invite_code: 'XYZ789', created_by: 'user-2', my_display_name: 'Big Dog' },
];

describe('Drop a Pick screen', () => {
  let picksInsert;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    supabase.auth.getUser.mockResolvedValue({ data: { user: TEST_USER } });
    picksInsert = jest.fn(() => Promise.resolve({ error: null }));
    supabase.from.mockReturnValue({ insert: picksInsert });
  });

  test('defaults to single-pick mode', async () => {
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    await render(<DropPick />);
    expect(screen.getByText('Drop a Pick')).toBeOnTheScreen();
    expect(screen.getByText('Drop this pick')).toBeOnTheScreen();
  });

  test('switches to batch mode', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    await render(<DropPick />);
    await user.press(screen.getByText('Batch'));
    expect(screen.getByText('Drop a Batch')).toBeOnTheScreen();
    expect(screen.getByText('Batch Title')).toBeOnTheScreen();
  });

  test('blocks single-pick submission without a title', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    await render(<DropPick />);
    await waitFor(() => expect(fetchMyGangs).toHaveBeenCalled());

    await user.press(screen.getByText('Drop this pick'));
    expect(Alert.alert).toHaveBeenCalledWith('Add a title', expect.any(String));
    expect(picksInsert).not.toHaveBeenCalled();
  });

  test('blocks single-pick submission with no gang to drop into', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue([]);
    await render(<DropPick />);
    await waitFor(() => expect(fetchMyGangs).toHaveBeenCalled());

    await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Cardinals NFC Champion');
    await user.press(screen.getByText('Drop this pick'));
    expect(Alert.alert).toHaveBeenCalledWith('Pick a gang to drop this in');
    expect(picksInsert).not.toHaveBeenCalled();
  });

  test('submits a single pick with the right shape and navigates back', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    await render(<DropPick />);
    await waitFor(() => expect(fetchMyGangs).toHaveBeenCalled());

    await user.press(screen.getByText('DraftKings'));
    await user.type(screen.getByPlaceholderText('Paste the share URL (optional)'), 'https://sportsbook.example/bet/1');
    await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Cardinals NFC Champion');
    await user.type(screen.getByPlaceholderText('+150 or -110'), '+450');
    await user.press(screen.getByText('Drop this pick'));

    await waitFor(() => {
      expect(picksInsert).toHaveBeenCalledWith({
        gang_id: 'g1',
        dropper_id: 'user-1',
        title: 'Cardinals NFC Champion',
        odds: '+450',
        sportsbook: 'draftkings',
        share_url: 'https://sportsbook.example/bet/1',
        status: 'pending',
      });
    });
    expect(mockRouterBack).toHaveBeenCalled();
  });

  test('shows an alert and does not navigate back when the insert fails', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(ONE_GANG);
    picksInsert.mockResolvedValue({ error: { message: 'Network error' } });
    await render(<DropPick />);
    await waitFor(() => expect(fetchMyGangs).toHaveBeenCalled());

    await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Cardinals NFC Champion');
    await user.press(screen.getByText('Drop this pick'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Error', 'Network error');
    });
    expect(mockRouterBack).not.toHaveBeenCalled();
  });

  test('lets a multi-gang user choose which gang to drop into', async () => {
    const user = userEvent.setup();
    fetchMyGangs.mockResolvedValue(TWO_GANGS);
    await render(<DropPick />);
    await waitFor(() => expect(screen.getByText('Drop to which gang?')).toBeOnTheScreen());

    await user.press(screen.getByText('Sharp Shooters'));
    await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Cardinals NFC Champion');
    await user.press(screen.getByText('Drop this pick'));

    await waitFor(() => {
      expect(picksInsert).toHaveBeenCalledWith(expect.objectContaining({ gang_id: 'g2' }));
    });
  });

  describe('batch mode', () => {
    async function goToBatchMode(user) {
      fetchMyGangs.mockResolvedValue(ONE_GANG);
      await render(<DropPick />);
      await waitFor(() => expect(fetchMyGangs).toHaveBeenCalled());
      await user.press(screen.getByText('Batch'));
    }

    test('blocks adding a pick to the batch without a title', async () => {
      const user = userEvent.setup();
      await goToBatchMode(user);
      await user.press(screen.getByText('+ Add pick to batch'));
      expect(Alert.alert).toHaveBeenCalledWith('Add a title', expect.any(String));
    });

    test('adds a pick to the batch and resets the pick fields', async () => {
      const user = userEvent.setup();
      await goToBatchMode(user);
      await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Chiefs -3.5');
      await user.type(screen.getByPlaceholderText('+150 or -110'), '-110');
      await user.press(screen.getByText('+ Add pick to batch'));

      expect(screen.getByText('Picks in this batch (1)')).toBeOnTheScreen();
      expect(screen.getByText('Chiefs -3.5')).toBeOnTheScreen();
      expect(screen.getByPlaceholderText('e.g. Cardinals NFC Champion').props.value).toBe('');
      expect(screen.getByPlaceholderText('+150 or -110').props.value).toBe('');
    });

    test('removes a pick from the batch', async () => {
      const user = userEvent.setup();
      await goToBatchMode(user);
      await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Chiefs -3.5');
      await user.press(screen.getByText('+ Add pick to batch'));
      expect(screen.getByText('Picks in this batch (1)')).toBeOnTheScreen();

      await user.press(screen.getByLabelText('Remove Chiefs -3.5 from batch'));
      expect(screen.queryByText('Chiefs -3.5')).not.toBeOnTheScreen();
    });

    test('the submit button stays disabled until at least one pick is added', async () => {
      const user = userEvent.setup();
      await goToBatchMode(user);
      expect(screen.getByRole('button', { name: 'Drop 0 picks' })).toBeDisabled();
    });

    test('blocks batch submission without a batch title', async () => {
      const user = userEvent.setup();
      await goToBatchMode(user);
      await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Chiefs -3.5');
      await user.press(screen.getByText('+ Add pick to batch'));

      await user.press(screen.getByText('Drop 1 pick'));
      expect(Alert.alert).toHaveBeenCalledWith('Add a batch title', expect.any(String));
      expect(createBatchWithPicks).not.toHaveBeenCalled();
    });

    test('submits the batch and navigates back', async () => {
      const user = userEvent.setup();
      createBatchWithPicks.mockResolvedValue({ id: 'b1' });
      await goToBatchMode(user);

      await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Chiefs -3.5');
      await user.type(screen.getByPlaceholderText('+150 or -110'), '-110');
      await user.press(screen.getByText('+ Add pick to batch'));
      await user.type(screen.getByPlaceholderText('e.g. Sunday Card'), 'Sunday Card');
      await user.press(screen.getByText('Drop 1 pick'));

      await waitFor(() => {
        expect(createBatchWithPicks).toHaveBeenCalledWith(
          'g1', 'user-1', 'Sunday Card',
          [{ title: 'Chiefs -3.5', odds: '-110', sportsbook: 'fanduel', shareUrl: '' }]
        );
      });
      expect(mockRouterBack).toHaveBeenCalled();
    });

    test('shows an alert when the batch submission fails', async () => {
      const user = userEvent.setup();
      createBatchWithPicks.mockRejectedValue({ message: 'Network error' });
      await goToBatchMode(user);

      await user.type(screen.getByPlaceholderText('e.g. Cardinals NFC Champion'), 'Chiefs -3.5');
      await user.press(screen.getByText('+ Add pick to batch'));
      await user.type(screen.getByPlaceholderText('e.g. Sunday Card'), 'Sunday Card');
      await user.press(screen.getByText('Drop 1 pick'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Error', 'Network error');
      });
      expect(mockRouterBack).not.toHaveBeenCalled();
    });
  });
});
