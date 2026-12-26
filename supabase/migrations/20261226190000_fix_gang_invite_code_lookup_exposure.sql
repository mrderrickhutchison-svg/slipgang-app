-- "Anyone can look up gang by invite code" used `USING (true)`, which isn't
-- scoped to "the caller already knows this gang's invite code" at all - RLS
-- can't see the client's WHERE clause, so `true` just means every row in
-- gangs (including every other gang's invite_code) was selectable by
-- anyone, logged in or not. Replace it with a SECURITY DEFINER function
-- that takes the code as an explicit parameter and returns only a match -
-- the function's own logic bounds what's returned, not a blanket policy.

drop policy "Anyone can look up gang by invite code" on public.gangs;

create or replace function public.find_gang_by_invite_code(p_invite_code text)
returns table (id uuid, name text, invite_code text)
language sql
stable
security definer
set search_path = public
as $$
  select g.id, g.name, g.invite_code
  from public.gangs g
  where g.invite_code = upper(trim(p_invite_code))
  limit 1;
$$;

-- Supabase grants EXECUTE on new functions to anon/authenticated directly
-- via default privileges, separate from the PUBLIC pseudo-role - revoking
-- from PUBLIC alone isn't enough to actually lock anon out.
revoke all on function public.find_gang_by_invite_code(text) from public;
revoke execute on function public.find_gang_by_invite_code(text) from anon;
grant execute on function public.find_gang_by_invite_code(text) to authenticated;
