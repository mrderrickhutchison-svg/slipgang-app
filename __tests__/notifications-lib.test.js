import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { supabase } from '@/lib/supabase';
import { registerForPushNotificationsAsync, savePushToken } from '@/lib/notifications';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
}));

jest.mock('expo-constants', () => ({
  expoConfig: { extra: { eas: { projectId: 'test-project-id' } } },
}));

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'ios';
});

describe('registerForPushNotificationsAsync', () => {
  test('returns the token directly when permission is already granted', async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Notifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc]' });

    const token = await registerForPushNotificationsAsync();

    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'test-project-id' });
    expect(token).toBe('ExponentPushToken[abc]');
  });

  test('prompts for permission when not already granted, and returns the token if accepted', async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    Notifications.requestPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Notifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[xyz]' });

    const token = await registerForPushNotificationsAsync();

    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
    expect(token).toBe('ExponentPushToken[xyz]');
  });

  test('returns null without fetching a token when permission is declined', async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    Notifications.requestPermissionsAsync.mockResolvedValue({ status: 'denied' });

    const token = await registerForPushNotificationsAsync();

    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(token).toBeNull();
  });

  test('sets up an Android notification channel before requesting permission', async () => {
    Platform.OS = 'android';
    Notifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Notifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[droid]' });

    await registerForPushNotificationsAsync();

    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'default',
      expect.objectContaining({ name: 'default' })
    );
  });

  test('does not set up a notification channel on iOS', async () => {
    Notifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Notifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc]' });

    await registerForPushNotificationsAsync();

    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('savePushToken', () => {
  test('upserts the token keyed by token so re-registering the same device updates its owner', async () => {
    const upsert = jest.fn(() => Promise.resolve({ error: null }));
    supabase.from.mockReturnValue({ upsert });

    await savePushToken('user-1', 'ExponentPushToken[abc]');

    expect(supabase.from).toHaveBeenCalledWith('push_tokens');
    expect(upsert).toHaveBeenCalledWith(
      { user_id: 'user-1', token: 'ExponentPushToken[abc]' },
      { onConflict: 'token' }
    );
  });

  test('is a no-op when there is no token', async () => {
    await savePushToken('user-1', null);
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('throws on a failed upsert', async () => {
    supabase.from.mockReturnValue({ upsert: jest.fn(() => Promise.resolve({ error: { message: 'write failed' } })) });
    await expect(savePushToken('user-1', 'ExponentPushToken[abc]')).rejects.toEqual({ message: 'write failed' });
  });
});
