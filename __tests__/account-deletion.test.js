import { Alert } from 'react-native';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import Settings from '@/app/(tabs)/settings';
import { supabase } from '@/lib/supabase';

jest.useFakeTimers();

const mockRouterReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockRouterReplace }),
}));

jest.mock('@/lib/onboardingContext', () => ({
  useOnboarding: () => ({ resetOnboarding: jest.fn() }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn(), signOut: jest.fn() },
    rpc: jest.fn(),
  },
}));

const TEST_USER = { id: 'user-1', email: 'me@example.com' };

async function pressDeleteAndConfirm(user) {
  await user.press(screen.getByText('Delete Account'));
  const buttons = Alert.alert.mock.calls[Alert.alert.mock.calls.length - 1][2];
  const deleteButton = buttons.find((b) => b.text === 'Delete');
  return deleteButton.onPress();
}

describe('Account deletion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    supabase.auth.getUser.mockResolvedValue({ data: { user: TEST_USER } });
    supabase.auth.signOut.mockResolvedValue({ error: null });
  });

  test('asks for confirmation before deleting, with a destructive Delete action', async () => {
    const user = userEvent.setup();
    await render(<Settings />);
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());

    await user.press(screen.getByText('Delete Account'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Delete Account?',
      'This permanently deletes your account, your bets, your picks, and removes you from all gangs. This cannot be undone.',
      expect.arrayContaining([
        expect.objectContaining({ text: 'Cancel', style: 'cancel' }),
        expect.objectContaining({ text: 'Delete', style: 'destructive' }),
      ])
    );
  });

  test('calls the delete_my_account RPC then signs out on confirm', async () => {
    const user = userEvent.setup();
    supabase.rpc.mockResolvedValue({ error: null });
    await render(<Settings />);
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());

    await pressDeleteAndConfirm(user);

    expect(supabase.rpc).toHaveBeenCalledWith('delete_my_account');
    expect(supabase.auth.signOut).toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Account Deleted', 'Your account has been deleted.');
  });

  test('shows the deleting state while the RPC is in flight, then clears it', async () => {
    const user = userEvent.setup();
    let resolveRpc;
    supabase.rpc.mockReturnValue(new Promise((resolve) => { resolveRpc = resolve; }));
    await render(<Settings />);
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());

    await user.press(screen.getByText('Delete Account'));
    const buttons = Alert.alert.mock.calls[0][2];
    const pressPromise = buttons.find((b) => b.text === 'Delete').onPress();

    await waitFor(() => expect(screen.getByText('Deleting...')).toBeOnTheScreen());
    expect(screen.getByRole('button', { name: 'Deleting...' })).toBeDisabled();

    resolveRpc({ error: null });
    await pressPromise;

    await waitFor(() => expect(screen.getByText('Delete Account')).toBeOnTheScreen());
  });

  test('shows an error and does not sign out when the RPC fails', async () => {
    const user = userEvent.setup();
    supabase.rpc.mockResolvedValue({ error: { message: 'Could not delete account' } });
    await render(<Settings />);
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());

    await pressDeleteAndConfirm(user);

    expect(Alert.alert).toHaveBeenCalledWith('Error', 'Could not delete account');
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  test('signing out asks for confirmation separately from account deletion', async () => {
    const user = userEvent.setup();
    await render(<Settings />);
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());

    await user.press(screen.getByText('Sign Out'));
    expect(Alert.alert).toHaveBeenCalledWith(
      'Sign Out',
      'Are you sure?',
      expect.arrayContaining([expect.objectContaining({ text: 'Sign Out', style: 'destructive' })])
    );
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});
