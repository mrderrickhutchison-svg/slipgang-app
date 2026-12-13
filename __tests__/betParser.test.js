import { parseBetText } from '@/lib/betParser';

describe('parseBetText', () => {
  test('empty or whitespace-only input returns not-ok and needs review', () => {
    expect(parseBetText('')).toEqual({
      ok: false,
      needsReview: true,
      data: {
        sportsbook: null,
        bet_type: null,
        odds: null,
        odds_decimal: null,
        stake: null,
        potential_payout: null,
        legs: [],
      },
    });
    expect(parseBetText('   \n  ').ok).toBe(false);
  });

  describe('sportsbook detection', () => {
    test.each([
      ['FanDuel', 'fanduel'],
      ['DraftKings', 'draftkings'],
      ['BetMGM', 'betmgm'],
      ['Caesars', 'caesars'],
      ['ESPN BET', 'espnbet'],
      ['Fanatics', 'fanatics'],
    ])('detects %s from text', (label, key) => {
      const result = parseBetText(`${label}\nChiefs ML\n+150`);
      expect(result.data.sportsbook).toBe(key);
    });

    test('returns null sportsbook when none mentioned', () => {
      const result = parseBetText('Chiefs ML\n+150');
      expect(result.data.sportsbook).toBeNull();
    });

    test('a standalone sportsbook name line is not treated as a leg', () => {
      const result = parseBetText('FanDuel\nChiefs ML');
      expect(result.data.legs).toHaveLength(1);
      expect(result.data.legs[0].selection).toBe('Chiefs ML');
    });
  });

  describe('bet type detection', () => {
    test('detects same game parlay / sgp hint', () => {
      expect(parseBetText('Same Game Parlay\nChiefs ML').data.bet_type).toBe('sgp');
      expect(parseBetText('SGP\nChiefs ML').data.bet_type).toBe('sgp');
    });

    test('detects parlay hint', () => {
      expect(parseBetText('Parlay\nChiefs ML\nBills ML').data.bet_type).toBe('parlay');
    });

    test('detects single/straight bet hint', () => {
      expect(parseBetText('Single\nChiefs ML').data.bet_type).toBe('single');
      expect(parseBetText('Straight Bet\nChiefs ML').data.bet_type).toBe('single');
    });

    test('falls back to parlay when multiple legs and no hint', () => {
      const result = parseBetText('Chiefs ML\nBills ML');
      expect(result.data.bet_type).toBe('parlay');
    });

    test('falls back to single when one leg and no hint', () => {
      const result = parseBetText('Chiefs ML');
      expect(result.data.bet_type).toBe('single');
    });
  });

  describe('odds extraction', () => {
    test('extracts odds from a parlay header with parentheses', () => {
      const result = parseBetText('Parlay (+520)\nChiefs ML\nBills ML');
      expect(result.data.odds).toBe('+520');
      expect(result.data.odds_decimal).toBeCloseTo(6.2);
    });

    test('extracts odds from a leg-count parlay header', () => {
      const result = parseBetText('3-Leg Parlay +890\nChiefs ML\nBills ML\nLions ML');
      expect(result.data.odds).toBe('+890');
    });

    test('extracts a standalone odds line', () => {
      const result = parseBetText('Chiefs ML\n-110');
      expect(result.data.odds).toBe('-110');
      expect(result.data.odds_decimal).toBeCloseTo(100 / 110 + 1);
    });

    test('first odds value found wins when multiple present', () => {
      const result = parseBetText('Parlay (+520)\nChiefs ML\n-110');
      expect(result.data.odds).toBe('+520');
    });

    test('odds is null when none present', () => {
      const result = parseBetText('Chiefs ML');
      expect(result.data.odds).toBeNull();
      expect(result.data.odds_decimal).toBeNull();
    });
  });

  describe('stake and payout extraction', () => {
    test('extracts stake and payout from "X to win Y"', () => {
      const result = parseBetText('Chiefs ML\n$20 to win $45.50');
      expect(result.data.stake).toBe(20);
      expect(result.data.potential_payout).toBe(45.5);
    });

    test('extracts stake from a standalone "Wager:" line', () => {
      const result = parseBetText('Chiefs ML\nWager: $25');
      expect(result.data.stake).toBe(25);
    });

    test('extracts payout from a standalone "To Win:" line', () => {
      const result = parseBetText('Chiefs ML\nTo Win: $60');
      expect(result.data.potential_payout).toBe(60);
    });

    test('extracts payout from a "Potential Payout:" line', () => {
      const result = parseBetText('Chiefs ML\nPotential Payout: $150.25');
      expect(result.data.potential_payout).toBe(150.25);
    });

    test('handles thousands separators', () => {
      const result = parseBetText('Chiefs ML\n$1,000 to win $2,500');
      expect(result.data.stake).toBe(1000);
      expect(result.data.potential_payout).toBe(2500);
    });
  });

  describe('leg classification', () => {
    test('classifies a player prop via threshold pattern', () => {
      const result = parseBetText('Mahomes 2+ Passing TDs');
      expect(result.data.legs[0].type).toBe('player_prop');
    });

    test('classifies a player prop via stat keyword', () => {
      const result = parseBetText('Kelce Over 6.5 Receptions');
      expect(result.data.legs[0].type).toBe('player_prop');
    });

    test('classifies a plain game total as "total"', () => {
      const result = parseBetText('Over 47.5');
      expect(result.data.legs[0].type).toBe('total');
    });

    test('classifies an over/under with trailing text as a player prop', () => {
      const result = parseBetText('Cooper Kupp Over 6.5 Catches Yes');
      expect(result.data.legs[0].type).toBe('player_prop');
    });

    test('classifies a spread as "spread"', () => {
      const result = parseBetText('Chiefs -3.5');
      expect(result.data.legs[0].type).toBe('spread');
    });

    test('classifies a moneyline as "moneyline"', () => {
      const result = parseBetText('Chiefs ML');
      expect(result.data.legs[0].type).toBe('moneyline');
      expect(parseBetText('Chiefs Moneyline').data.legs[0].type).toBe('moneyline');
    });

    test('strips a trailing odds parenthetical from the selection text', () => {
      const result = parseBetText('Chiefs ML (-150)');
      expect(result.data.legs[0].selection).toBe('Chiefs ML');
    });
  });

  describe('noise filtering', () => {
    test('ignores URL lines', () => {
      const result = parseBetText('Chiefs ML\nhttps://fanduel.com/share/abc123');
      expect(result.data.legs).toHaveLength(1);
    });

    test('ignores matchup header lines', () => {
      const result = parseBetText('Chiefs @ Bills\nChiefs ML');
      expect(result.data.legs).toHaveLength(1);
      expect(result.data.legs[0].selection).toBe('Chiefs ML');
    });

    test('ignores known promotional/legal noise lines', () => {
      const result = parseBetText('Chiefs ML\nMust be 21+ to participate\nBet responsibly. Gambling problem? Call 1-800-GAMBLER');
      expect(result.data.legs).toHaveLength(1);
    });
  });

  describe('needsReview flag', () => {
    test('is true when sportsbook, odds, or stake is missing', () => {
      expect(parseBetText('Chiefs ML').needsReview).toBe(true);
    });

    test('is true when there are no legs at all', () => {
      const result = parseBetText('FanDuel\n+150\n$20 to win $45');
      expect(result.data.legs).toHaveLength(0);
      expect(result.needsReview).toBe(true);
      expect(result.ok).toBe(false);
    });

    test('is false when sportsbook, odds, stake, and at least one leg are all present', () => {
      const result = parseBetText('FanDuel\nParlay (+450)\nChiefs -3.5\nMahomes Over 2.5 Passing TDs\n$20 to win $110');
      expect(result.needsReview).toBe(false);
      expect(result.ok).toBe(true);
    });
  });

  test('full realistic multi-leg parlay slip parses end to end', () => {
    const text = [
      'FanDuel',
      'Parlay (+450)',
      'Chiefs -3.5',
      'Mahomes Over 2.5 Passing TDs',
      '$20 to win $110',
    ].join('\n');

    const result = parseBetText(text);

    expect(result.ok).toBe(true);
    expect(result.needsReview).toBe(false);
    expect(result.data).toEqual({
      sportsbook: 'fanduel',
      bet_type: 'parlay',
      odds: '+450',
      odds_decimal: 5.5,
      stake: 20,
      potential_payout: 110,
      legs: [
        { selection: 'Chiefs -3.5', type: 'spread', status: 'pending' },
        { selection: 'Mahomes Over 2.5 Passing TDs', type: 'player_prop', status: 'pending' },
      ],
    });
  });
});
