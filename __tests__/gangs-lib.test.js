import { supabase } from '@/lib/supabase';
import {
  fetchMyGangs,
  fetchGangMembersMap,
  fetchGangMembers,
  createGang,
  joinGangByCode,
  leaveGang,
} from '@/lib/gangs';

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('fetchMyGangs', () => {
  test('flattens membership rows into gang objects', async () => {
    const eq = jest.fn(() => Promise.resolve({
      data: [
        { gang_id: 'g1', display_name: 'Big Dog', gangs: { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123', created_by: 'user-1' } },
      ],
      error: null,
    }));
    supabase.from.mockReturnValue({ select: jest.fn(() => ({ eq })) });

    const result = await fetchMyGangs('user-1');
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(result).toEqual([
      { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123', created_by: 'user-1', my_display_name: 'Big Dog' },
    ]);
  });

  test('drops membership rows whose gang was deleted', async () => {
    const eq = jest.fn(() => Promise.resolve({
      data: [
        { gang_id: 'g1', display_name: 'Big Dog', gangs: null },
        { gang_id: 'g2', display_name: 'Sharp Mike', gangs: { id: 'g2', name: 'Sharp Shooters', invite_code: 'XYZ789', created_by: 'user-2' } },
      ],
      error: null,
    }));
    supabase.from.mockReturnValue({ select: jest.fn(() => ({ eq })) });

    const result = await fetchMyGangs('user-1');
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('Sharp Shooters');
  });

  test('throws on a query error', async () => {
    const eq = jest.fn(() => Promise.resolve({ data: null, error: { message: 'boom' } }));
    supabase.from.mockReturnValue({ select: jest.fn(() => ({ eq })) });
    await expect(fetchMyGangs('user-1')).rejects.toEqual({ message: 'boom' });
  });
});

describe('fetchGangMembersMap', () => {
  test('returns an empty map without querying for an empty gang list', async () => {
    const result = await fetchGangMembersMap([]);
    expect(result).toEqual({});
    expect(supabase.from).not.toHaveBeenCalled();
  });

  test('maps user_id to display_name across gangs', async () => {
    const inFn = jest.fn(() => Promise.resolve({
      data: [
        { user_id: 'u1', display_name: 'Big Dog' },
        { user_id: 'u2', display_name: 'Sharp Mike' },
      ],
      error: null,
    }));
    supabase.from.mockReturnValue({ select: jest.fn(() => ({ in: inFn })) });

    const result = await fetchGangMembersMap(['g1', 'g2']);
    expect(inFn).toHaveBeenCalledWith('gang_id', ['g1', 'g2']);
    expect(result).toEqual({ u1: 'Big Dog', u2: 'Sharp Mike' });
  });
});

describe('fetchGangMembers', () => {
  test('orders members by join time', async () => {
    const order = jest.fn(() => Promise.resolve({
      data: [{ user_id: 'u1', display_name: 'Big Dog', joined_at: '2026-01-01' }],
      error: null,
    }));
    const eq = jest.fn(() => ({ order }));
    supabase.from.mockReturnValue({ select: jest.fn(() => ({ eq })) });

    const result = await fetchGangMembers('g1');
    expect(eq).toHaveBeenCalledWith('gang_id', 'g1');
    expect(order).toHaveBeenCalledWith('joined_at', { ascending: true });
    expect(result).toEqual([{ user_id: 'u1', display_name: 'Big Dog', joined_at: '2026-01-01' }]);
  });
});

describe('createGang', () => {
  test('creates the gang then adds the creator as a member', async () => {
    const gangInsertSingle = jest.fn(() => Promise.resolve({ data: { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123' }, error: null }));
    const gangInsertSelect = jest.fn(() => ({ single: gangInsertSingle }));
    const gangInsert = jest.fn(() => ({ select: gangInsertSelect }));
    const memberInsert = jest.fn(() => Promise.resolve({ error: null }));

    supabase.from.mockImplementation((table) => {
      if (table === 'gangs') return { insert: gangInsert };
      if (table === 'gang_members') return { insert: memberInsert };
      throw new Error(`Unexpected table: ${table}`);
    });

    const gang = await createGang('user-1', 'The Doghouse', 'Big Dog');

    expect(gangInsert).toHaveBeenCalledWith(expect.objectContaining({
      name: 'The Doghouse',
      created_by: 'user-1',
      invite_code: expect.stringMatching(/^[A-Z0-9]{6}$/),
    }));
    expect(memberInsert).toHaveBeenCalledWith({ gang_id: 'g1', user_id: 'user-1', display_name: 'Big Dog' });
    expect(gang).toEqual({ id: 'g1', name: 'The Doghouse', invite_code: 'ABC123' });
  });

  test('throws if the membership insert fails, without swallowing the error', async () => {
    const gangInsertSingle = jest.fn(() => Promise.resolve({ data: { id: 'g1' }, error: null }));
    supabase.from.mockImplementation((table) => {
      if (table === 'gangs') return { insert: jest.fn(() => ({ select: jest.fn(() => ({ single: gangInsertSingle })) })) };
      if (table === 'gang_members') return { insert: jest.fn(() => Promise.resolve({ error: { message: 'duplicate member' } })) };
    });

    await expect(createGang('user-1', 'The Doghouse', 'Big Dog')).rejects.toEqual({ message: 'duplicate member' });
  });
});

describe('joinGangByCode', () => {
  test('looks up the gang by an exact, uppercased invite code', async () => {
    const maybeSingle = jest.fn(() => Promise.resolve({ data: { id: 'g1', name: 'The Doghouse', invite_code: 'ABC123' }, error: null }));
    const eq = jest.fn(() => ({ maybeSingle }));
    const memberInsert = jest.fn(() => Promise.resolve({ error: null }));

    supabase.from.mockImplementation((table) => {
      if (table === 'gangs') return { select: jest.fn(() => ({ eq })) };
      if (table === 'gang_members') return { insert: memberInsert };
    });

    const gang = await joinGangByCode('user-2', ' abc123 ', 'Sharp Mike');
    expect(eq).toHaveBeenCalledWith('invite_code', 'ABC123');
    expect(memberInsert).toHaveBeenCalledWith({ gang_id: 'g1', user_id: 'user-2', display_name: 'Sharp Mike' });
    expect(gang.name).toBe('The Doghouse');
  });

  test('throws a clear error when no gang matches the code', async () => {
    const maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
    supabase.from.mockReturnValue({ select: jest.fn(() => ({ eq: jest.fn(() => ({ maybeSingle })) })) });

    await expect(joinGangByCode('user-2', 'NOPE12', 'Sharp Mike')).rejects.toThrow('No gang found with that invite code.');
  });
});

describe('leaveGang', () => {
  test('deletes the membership row for that user and gang', async () => {
    const secondEq = jest.fn(() => Promise.resolve({ error: null }));
    const firstEq = jest.fn(() => ({ eq: secondEq }));
    supabase.from.mockReturnValue({ delete: jest.fn(() => ({ eq: firstEq })) });

    await leaveGang('user-1', 'g1');
    expect(firstEq).toHaveBeenCalledWith('gang_id', 'g1');
    expect(secondEq).toHaveBeenCalledWith('user_id', 'user-1');
  });
});
