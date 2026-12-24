import { supabase } from '@/lib/supabase';
import { recordTailAction, recordTailActionForPicks, groupPicksIntoFeedItems } from '@/lib/picks';

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('recordTailAction', () => {
  test('upserts a single tail/fade row keyed on pick+user', async () => {
    const upsert = jest.fn(() => Promise.resolve({ error: null }));
    supabase.from.mockReturnValue({ upsert });

    await recordTailAction('pick-1', 'user-1', 'tail');
    expect(supabase.from).toHaveBeenCalledWith('tails');
    expect(upsert).toHaveBeenCalledWith(
      { pick_id: 'pick-1', user_id: 'user-1', action: 'tail' },
      { onConflict: 'pick_id,user_id' }
    );
  });

  test('throws on a failed upsert', async () => {
    supabase.from.mockReturnValue({ upsert: jest.fn(() => Promise.resolve({ error: { message: 'write failed' } })) });
    await expect(recordTailAction('pick-1', 'user-1', 'fade')).rejects.toEqual({ message: 'write failed' });
  });
});

describe('recordTailActionForPicks', () => {
  test('upserts one row per pick in a single request', async () => {
    const upsert = jest.fn(() => Promise.resolve({ error: null }));
    supabase.from.mockReturnValue({ upsert });

    await recordTailActionForPicks(['p1', 'p2', 'p3'], 'user-1', 'tail');
    expect(upsert).toHaveBeenCalledWith(
      [
        { pick_id: 'p1', user_id: 'user-1', action: 'tail' },
        { pick_id: 'p2', user_id: 'user-1', action: 'tail' },
        { pick_id: 'p3', user_id: 'user-1', action: 'tail' },
      ],
      { onConflict: 'pick_id,user_id' }
    );
  });

  test('is a no-op for an empty or missing pick list', async () => {
    await recordTailActionForPicks([], 'user-1', 'tail');
    await recordTailActionForPicks(undefined, 'user-1', 'tail');
    expect(supabase.from).not.toHaveBeenCalled();
  });
});

describe('groupPicksIntoFeedItems', () => {
  test('keeps standalone picks (no batch_id) as individual items', () => {
    const picks = [
      { id: 'p1', batch_id: null, created_at: '2026-01-02' },
      { id: 'p2', batch_id: null, created_at: '2026-01-01' },
    ];
    const items = groupPicksIntoFeedItems(picks);
    expect(items).toEqual([
      { type: 'pick', key: 'pick-p1', pick: picks[0] },
      { type: 'pick', key: 'pick-p2', pick: picks[1] },
    ]);
  });

  test('collapses picks sharing a batch_id into one batch item at its first position', () => {
    const picks = [
      { id: 'p1', batch_id: null, created_at: '2026-01-03' },
      { id: 'p2', batch_id: 'b1', dropper_id: 'u1', created_at: '2026-01-02', batches: { title: 'Sunday Parlay', created_at: '2026-01-02' } },
      { id: 'p3', batch_id: 'b1', dropper_id: 'u1', created_at: '2026-01-02', batches: { title: 'Sunday Parlay', created_at: '2026-01-02' } },
      { id: 'p4', batch_id: null, created_at: '2026-01-01' },
    ];
    const items = groupPicksIntoFeedItems(picks);

    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({ type: 'pick', key: 'pick-p1', pick: picks[0] });
    expect(items[1]).toMatchObject({
      type: 'batch',
      key: 'batch-b1',
      batchId: 'b1',
      title: 'Sunday Parlay',
      dropperId: 'u1',
      picks: [picks[1], picks[2]],
    });
    expect(items[2]).toEqual({ type: 'pick', key: 'pick-p4', pick: picks[3] });
  });

  test('falls back to the pick\'s own created_at when the batch relation is missing', () => {
    const picks = [{ id: 'p1', batch_id: 'b1', dropper_id: 'u1', created_at: '2026-01-05' }];
    const items = groupPicksIntoFeedItems(picks);
    expect(items[0].createdAt).toBe('2026-01-05');
    expect(items[0].title).toBeUndefined();
  });

  test('returns an empty array for no picks', () => {
    expect(groupPicksIntoFeedItems([])).toEqual([]);
  });
});
