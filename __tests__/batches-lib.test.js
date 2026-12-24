import { supabase } from '@/lib/supabase';
import { createBatchWithPicks } from '@/lib/batches';

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('createBatchWithPicks', () => {
  test('creates the batch row then inserts every pick with that batch_id', async () => {
    const batchSingle = jest.fn(() => Promise.resolve({ data: { id: 'b1' }, error: null }));
    const batchInsert = jest.fn(() => ({ select: jest.fn(() => ({ single: batchSingle })) }));
    const picksInsert = jest.fn(() => Promise.resolve({ error: null }));

    supabase.from.mockImplementation((table) => {
      if (table === 'batches') return { insert: batchInsert };
      if (table === 'picks') return { insert: picksInsert };
      throw new Error(`Unexpected table: ${table}`);
    });

    const picks = [
      { title: 'Chiefs -3.5', odds: '-110', sportsbook: 'fanduel' },
      { title: 'Celtics ML', sportsbook: 'draftkings', shareUrl: 'https://sportsbook.example/bet/1' },
    ];
    const batch = await createBatchWithPicks('gang-1', 'dropper-1', 'Sunday Parlay', picks);

    expect(batchInsert).toHaveBeenCalledWith({ gang_id: 'gang-1', dropper_id: 'dropper-1', title: 'Sunday Parlay' });
    expect(picksInsert).toHaveBeenCalledWith([
      { gang_id: 'gang-1', dropper_id: 'dropper-1', batch_id: 'b1', title: 'Chiefs -3.5', odds: '-110', sportsbook: 'fanduel', share_url: null, status: 'pending' },
      { gang_id: 'gang-1', dropper_id: 'dropper-1', batch_id: 'b1', title: 'Celtics ML', odds: null, sportsbook: 'draftkings', share_url: 'https://sportsbook.example/bet/1', status: 'pending' },
    ]);
    expect(batch).toEqual({ id: 'b1' });
  });

  test('throws if the batch insert fails, without inserting picks', async () => {
    supabase.from.mockImplementation((table) => {
      if (table === 'batches') {
        return { insert: jest.fn(() => ({ select: jest.fn(() => ({ single: jest.fn(() => Promise.resolve({ data: null, error: { message: 'insert failed' } })) })) })) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    await expect(createBatchWithPicks('gang-1', 'dropper-1', 'Sunday Parlay', [{ title: 'x', sportsbook: 'fanduel' }]))
      .rejects.toEqual({ message: 'insert failed' });
  });

  test('throws if inserting the picks fails', async () => {
    const batchSingle = jest.fn(() => Promise.resolve({ data: { id: 'b1' }, error: null }));
    supabase.from.mockImplementation((table) => {
      if (table === 'batches') return { insert: jest.fn(() => ({ select: jest.fn(() => ({ single: batchSingle })) })) };
      if (table === 'picks') return { insert: jest.fn(() => Promise.resolve({ error: { message: 'picks insert failed' } })) };
    });

    await expect(createBatchWithPicks('gang-1', 'dropper-1', 'Sunday Parlay', [{ title: 'x', sportsbook: 'fanduel' }]))
      .rejects.toEqual({ message: 'picks insert failed' });
  });
});
