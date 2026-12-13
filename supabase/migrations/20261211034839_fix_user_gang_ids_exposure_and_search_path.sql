-- 1. Replace user_gang_ids with a no-arg version that always reads auth.uid()
--    internally, so it can never return another user's gang memberships even
--    when invoked directly via the public RPC endpoint. SECURITY DEFINER is
--    still required so gang_members' own "Members see fellow members" policy
--    can call this without recursing into itself.
create or replace function public.user_gang_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select gang_id from public.gang_members where user_id = auth.uid();
$$;

revoke all on function public.user_gang_ids() from public;
grant execute on function public.user_gang_ids() to anon, authenticated;

-- 2. Point every RLS policy that called user_gang_ids(auth.uid()) at the new
--    no-arg version.
drop policy "Members create batches in their gangs" on public.batches;
create policy "Members create batches in their gangs" on public.batches
  for insert
  with check (dropper_id = auth.uid() and gang_id in (select user_gang_ids()));

drop policy "Gang members see batches" on public.batches;
create policy "Gang members see batches" on public.batches
  for select
  using (gang_id in (select user_gang_ids()));

drop policy "Members see fellow members" on public.gang_members;
create policy "Members see fellow members" on public.gang_members
  for select
  using (gang_id in (select user_gang_ids()));

drop policy "Members can view their gangs" on public.gangs;
create policy "Members can view their gangs" on public.gangs
  for select
  using (id in (select user_gang_ids()));

drop policy "Members drop picks to their gangs" on public.picks;
create policy "Members drop picks to their gangs" on public.picks
  for insert
  with check (dropper_id = auth.uid() and gang_id in (select user_gang_ids()));

drop policy "Gang members see picks" on public.picks;
create policy "Gang members see picks" on public.picks
  for select
  using (gang_id in (select user_gang_ids()));

drop policy "Gang members see tails" on public.tails;
create policy "Gang members see tails" on public.tails
  for select
  using (pick_id in (select picks.id from picks where picks.gang_id in (select user_gang_ids())));

drop policy "Users and gang members see bets" on public.bets;
create policy "Users and gang members see bets" on public.bets
  for select
  using (
    user_id = auth.uid()
    or user_id in (
      select gang_members.user_id from gang_members
      where gang_members.gang_id in (select user_gang_ids())
    )
  );

-- 3. Now safe to drop the old, caller-suppliable overload so it can never be
--    invoked with someone else's uid again.
drop function if exists public.user_gang_ids(uuid);

-- 4. Pin search_path on the other two advisor-flagged functions.
alter function public.handle_new_user() set search_path = public;
alter function public.update_updated_at() set search_path = public;
