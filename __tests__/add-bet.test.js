import { Alert } from 'react-native';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import AddBet from '@/app/(tabs)/add';
import { supabase } from '@/lib/supabase';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';

jest.useFakeTimers();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
    storage: { from: jest.fn() },
  },
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
}));

jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn(),
  EncodingType: { Base64: 'base64' },
}));

jest.mock('base64-arraybuffer', () => ({
  decode: jest.fn(() => new ArrayBuffer(8)),
}));

const TEST_USER = { id: 'user-1' };

// Builds a chainable insert() result that works both when awaited directly
// (manual flow: `await supabase.from('bets').insert({...})`) and when
// chained further (paste flow: `.insert({...}).select().single()`).
function makeInsertResult({ error = null, singleData = null, singleError = error } = {}) {
  return {
    then: (resolve) => resolve({ error }),
    select: () => ({
      single: () => Promise.resolve({ data: singleData, error: singleError }),
    }),
  };
}

describe('Add Bet screen', () => {
  let betsInsertMock;
  let betLegsInsertMock;
  let storageUploadMock;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    supabase.auth.getUser.mockResolvedValue({ data: { user: TEST_USER } });

    betsInsertMock = jest.fn(() => makeInsertResult({ error: null, singleData: { id: 'bet-1' } }));
    betLegsInsertMock = jest.fn(() => Promise.resolve({ error: null }));
    storageUploadMock = jest.fn(() => Promise.resolve({ error: null }));

    supabase.from.mockImplementation((table) => {
      if (table === 'bets') return { insert: betsInsertMock };
      if (table === 'bet_legs') return { insert: betLegsInsertMock };
      throw new Error(`Unexpected table in test: ${table}`);
    });
    supabase.storage.from.mockImplementation((bucket) => {
      if (bucket === 'bet-screenshots') return { upload: storageUploadMock };
      throw new Error(`Unexpected bucket in test: ${bucket}`);
    });
  });

  test('defaults to Paste mode', async () => {
    await render(<AddBet />);
    expect(screen.getByText('Paste Bet Slip')).toBeOnTheScreen();
    expect(screen.queryByText("What's the bet?")).not.toBeOnTheScreen();
  });

  describe('Manual mode', () => {
    async function goToManual(user) {
      await render(<AddBet />);
      await user.press(screen.getByText('Manual'));
    }

    test('computes payout preview for positive odds', async () => {
      const user = userEvent.setup();
      await goToManual(user);
      await user.type(screen.getByPlaceholderText('+150 or -110'), '150');
      await user.type(screen.getByPlaceholderText('50'), '100');
      expect(screen.getByText('$250.00')).toBeOnTheScreen();
    });

    test('computes payout preview for negative odds', async () => {
      const user = userEvent.setup();
      await goToManual(user);
      await user.type(screen.getByPlaceholderText('+150 or -110'), '-110');
      await user.type(screen.getByPlaceholderText('50'), '110');
      expect(screen.getByText('$210.00')).toBeOnTheScreen();
    });

    test('shows a placeholder dash when odds or stake is missing', async () => {
      const user = userEvent.setup();
      await goToManual(user);
      expect(screen.getByText('—')).toBeOnTheScreen();
    });

    test('blocks submission and alerts when odds/stake are missing', async () => {
      const user = userEvent.setup();
      await goToManual(user);
      await user.press(screen.getByText('Track this bet'));
      expect(Alert.alert).toHaveBeenCalledWith('Fill in odds and stake');
      expect(betsInsertMock).not.toHaveBeenCalled();
    });

    test('submits the correct row shape to the bets table', async () => {
      const user = userEvent.setup();
      await goToManual(user);
      await user.type(screen.getByPlaceholderText('+150 or -110'), '150');
      await user.type(screen.getByPlaceholderText('50'), '100');
      await user.press(screen.getByText('Track this bet'));

      await waitFor(() => {
        expect(betsInsertMock).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: 'user-1',
            sportsbook: 'fanduel',
            bet_type: 'single',
            odds: '+150',
            odds_decimal: 2.5,
            stake: 100,
            potential_payout: 250,
            status: 'pending',
            source: 'manual',
          })
        );
      });
      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Bet tracked', 'Your bet is in The Doghouse.');
      });
    });
  });

  describe('Paste mode', () => {
    const SLIP = ['FanDuel', 'Parlay (+450)', 'Chiefs -3.5', 'Mahomes Over 2.5 Passing TDs', '$20 to win $110'].join('\n');

    async function parseSlip(user) {
      await render(<AddBet />);
      await user.paste(screen.getByPlaceholderText('Paste your copied bet slip text here...'), SLIP);
      await user.press(screen.getByText('Parse Bet'));
    }

    test('parses a valid slip and shows an editable preview with legs', async () => {
      const user = userEvent.setup();
      await parseSlip(user);
      expect(screen.getByText('Legs (2)')).toBeOnTheScreen();
      expect(screen.getByDisplayValue('Chiefs -3.5')).toBeOnTheScreen();
      expect(screen.getByDisplayValue('Mahomes Over 2.5 Passing TDs')).toBeOnTheScreen();
      // All required fields present, so no "double-check" review warning.
      expect(screen.queryByText(/Double-check the details/)).not.toBeOnTheScreen();
    });

    test('shows an empty-state message when nothing parses', async () => {
      const user = userEvent.setup();
      await render(<AddBet />);
      await user.paste(
        screen.getByPlaceholderText('Paste your copied bet slip text here...'),
        'Must be 21+ to participate'
      );
      await user.press(screen.getByText('Parse Bet'));
      expect(screen.getByText("Couldn't find any bet legs in that text. Try pasting more of the slip.")).toBeOnTheScreen();
    });

    test('removing a leg updates the leg count', async () => {
      const user = userEvent.setup();
      await parseSlip(user);
      const removeButtons = screen.getAllByText('✕');
      await user.press(removeButtons[0]);
      expect(screen.getByText('Legs (1)')).toBeOnTheScreen();
    });

    test('submits bet and bet_legs with the correct shape', async () => {
      const user = userEvent.setup();
      await parseSlip(user);
      await user.press(screen.getByText('Track this bet'));

      await waitFor(() => {
        expect(betsInsertMock).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: 'user-1',
            sportsbook: 'fanduel',
            bet_type: 'parlay',
            odds: '+450',
            odds_decimal: 5.5,
            stake: 20,
            potential_payout: 110,
            status: 'pending',
            source: 'share_extension',
            confirmation_status: 'confirmed',
          })
        );
      });

      await waitFor(() => {
        expect(betLegsInsertMock).toHaveBeenCalledWith([
          expect.objectContaining({ bet_id: 'bet-1', selection: 'Chiefs -3.5', leg_type: 'spread', sort_order: 0 }),
          expect.objectContaining({ bet_id: 'bet-1', selection: 'Mahomes Over 2.5 Passing TDs', leg_type: 'player_prop', sort_order: 1 }),
        ]);
      });
    });

    test('marks confirmation_status as pending_confirmation when the parse needs review', async () => {
      const user = userEvent.setup();
      await render(<AddBet />);
      // Missing stake/payout entirely -> needsReview.
      await user.paste(
        screen.getByPlaceholderText('Paste your copied bet slip text here...'),
        'FanDuel\nChiefs -3.5'
      );
      await user.press(screen.getByText('Parse Bet'));
      expect(screen.getByText(/Double-check the details/)).toBeOnTheScreen();

      await user.press(screen.getByText('Track this bet'));
      await waitFor(() => {
        expect(betsInsertMock).toHaveBeenCalledWith(
          expect.objectContaining({ confirmation_status: 'pending_confirmation' })
        );
      });
    });
  });

  describe('Screenshot mode', () => {
    async function goToScreenshotWithImage(user) {
      await render(<AddBet />);
      await user.press(screen.getByText('Screenshot'));

      ImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ status: 'granted' });
      ImagePicker.launchImageLibraryAsync.mockResolvedValue({
        canceled: false,
        assets: [{ uri: 'file://test-screenshot.jpg' }],
      });
      await user.press(screen.getByText('Photo Library'));
      expect(await screen.findByText('✕ Remove')).toBeOnTheScreen();
    }

    test('picking an image shows a preview with a remove option', async () => {
      const user = userEvent.setup();
      await goToScreenshotWithImage(user);
    });

    test('does not show the preview when permission is denied', async () => {
      const user = userEvent.setup();
      await render(<AddBet />);
      await user.press(screen.getByText('Screenshot'));
      ImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ status: 'denied' });

      await user.press(screen.getByText('Photo Library'));
      expect(Alert.alert).toHaveBeenCalledWith('Permission needed', expect.any(String));
      expect(screen.queryByText('✕ Remove')).not.toBeOnTheScreen();
    });

    test('uploads to storage and does NOT insert a placeholder bet row', async () => {
      const user = userEvent.setup();
      await goToScreenshotWithImage(user);
      FileSystem.readAsStringAsync.mockResolvedValue('ZmFrZS1iYXNlNjQ=');

      await user.press(screen.getByText('Upload & Track'));

      await waitFor(() => {
        expect(storageUploadMock).toHaveBeenCalledWith(
          expect.stringMatching(/^user-1\/\d+\.jpg$/),
          expect.any(ArrayBuffer),
          { contentType: 'image/jpeg' }
        );
      });

      // Regression guard: screenshot upload must never create a junk bet row.
      expect(supabase.from).not.toHaveBeenCalledWith('bets');
      expect(betsInsertMock).not.toHaveBeenCalled();

      expect(Alert.alert).toHaveBeenCalledWith(
        'Screenshot saved',
        expect.stringContaining("Automatic reading isn't available yet")
      );
    });

    test('shows an error and keeps the screenshot when upload fails', async () => {
      const user = userEvent.setup();
      await goToScreenshotWithImage(user);
      FileSystem.readAsStringAsync.mockResolvedValue('ZmFrZS1iYXNlNjQ=');
      storageUploadMock.mockResolvedValueOnce({ error: { message: 'Network error' } });

      await user.press(screen.getByText('Upload & Track'));

      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith('Upload failed', 'Network error');
      });
      expect(betsInsertMock).not.toHaveBeenCalled();
    });
  });
});
