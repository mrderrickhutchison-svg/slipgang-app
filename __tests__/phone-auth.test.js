import { Alert } from 'react-native';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import EmailAuth from '@/app/(auth)/phone';
import { supabase } from '@/lib/supabase';

jest.useFakeTimers();

const mockRouterBack = jest.fn();
const mockRouterPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockRouterBack, push: mockRouterPush }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signUp: jest.fn(),
      signInWithPassword: jest.fn(),
    },
  },
}));

describe('Email auth screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  test('defaults to login mode', async () => {
    await render(<EmailAuth />);
    expect(screen.getByText('Welcome back')).toBeOnTheScreen();
    expect(screen.getByText('Log in to The Doghouse')).toBeOnTheScreen();
    expect(screen.getByText('Log in →')).toBeOnTheScreen();
  });

  test('switches to signup mode and back', async () => {
    const user = userEvent.setup();
    await render(<EmailAuth />);

    await user.press(screen.getByLabelText('Switch to sign up'));
    expect(screen.getByText('Join the pack')).toBeOnTheScreen();
    expect(screen.getByText('Create account →')).toBeOnTheScreen();

    await user.press(screen.getByLabelText('Switch to log in'));
    expect(screen.getByText('Welcome back')).toBeOnTheScreen();
  });

  test('back button navigates back', async () => {
    const user = userEvent.setup();
    await render(<EmailAuth />);
    await user.press(screen.getByLabelText('Back'));
    expect(mockRouterBack).toHaveBeenCalled();
  });

  test('blocks submission on an invalid email', async () => {
    const user = userEvent.setup();
    await render(<EmailAuth />);
    await user.type(screen.getByPlaceholderText('Email address'), 'not-an-email');
    await user.type(screen.getByPlaceholderText('Password (6+ characters)'), 'password123');
    await user.press(screen.getByText('Log in →'));
    expect(Alert.alert).toHaveBeenCalledWith('Enter a valid email');
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  test('blocks submission on a short password', async () => {
    const user = userEvent.setup();
    await render(<EmailAuth />);
    await user.type(screen.getByPlaceholderText('Email address'), 'user@example.com');
    await user.type(screen.getByPlaceholderText('Password (6+ characters)'), '123');
    await user.press(screen.getByText('Log in →'));
    expect(Alert.alert).toHaveBeenCalledWith('Password must be 6+ characters');
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  test('logs in with valid credentials and shows no success alert', async () => {
    const user = userEvent.setup();
    supabase.auth.signInWithPassword.mockResolvedValue({ error: null });
    await render(<EmailAuth />);
    await user.type(screen.getByPlaceholderText('Email address'), 'user@example.com');
    await user.type(screen.getByPlaceholderText('Password (6+ characters)'), 'password123');
    await user.press(screen.getByText('Log in →'));

    await waitFor(() => {
      expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'user@example.com',
        password: 'password123',
      });
    });
    // The root layout redirects on the auth-state-change event this
    // triggers, so the screen itself must not also alert on success.
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  test('shows an alert when login fails', async () => {
    const user = userEvent.setup();
    supabase.auth.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    await render(<EmailAuth />);
    await user.type(screen.getByPlaceholderText('Email address'), 'user@example.com');
    await user.type(screen.getByPlaceholderText('Password (6+ characters)'), 'password123');
    await user.press(screen.getByText('Log in →'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Login Error', 'Invalid login credentials');
    });
  });

  test('signs up with valid credentials and prompts for email confirmation', async () => {
    const user = userEvent.setup();
    supabase.auth.signUp.mockResolvedValue({ error: null });
    await render(<EmailAuth />);
    await user.press(screen.getByLabelText('Switch to sign up'));
    await user.type(screen.getByPlaceholderText('Email address'), 'newuser@example.com');
    await user.type(screen.getByPlaceholderText('Password (6+ characters)'), 'password123');
    await user.press(screen.getByText('Create account →'));

    await waitFor(() => {
      expect(supabase.auth.signUp).toHaveBeenCalledWith({
        email: 'newuser@example.com',
        password: 'password123',
      });
    });
    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Check your email', 'Tap the confirmation link, then come back and log in.');
    });
  });

  test('shows an alert when signup fails', async () => {
    const user = userEvent.setup();
    supabase.auth.signUp.mockResolvedValue({ error: { message: 'User already registered' } });
    await render(<EmailAuth />);
    await user.press(screen.getByLabelText('Switch to sign up'));
    await user.type(screen.getByPlaceholderText('Email address'), 'newuser@example.com');
    await user.type(screen.getByPlaceholderText('Password (6+ characters)'), 'password123');
    await user.press(screen.getByText('Create account →'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith('Signup Error', 'User already registered');
    });
  });
});
