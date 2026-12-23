-- Every RLS policy called bare auth.uid() in its USING/WITH CHECK clause.
-- Postgres re-evaluates a bare function call once per row scanned; wrapping
-- it as (select auth.uid()) lets the planner evaluate it once per statement
-- (an InitPlan) instead, per Supabase's documented RLS performance
-- guidance. Purely a performance change - every condition below is
-- logically identical to what it replaces.
--
-- Policies that already only reference auth.uid() indirectly through
-- user_gang_ids() (an uncorrelated subquery the planner already evaluates
-- once) are left alone - rewriting those wouldn't change anything.

alter policy "Users see own alerts" on public.alerts
  using (user_id = (select auth.uid()));

alter policy "Droppers delete own batches" on public.batches
  using (dropper_id = (select auth.uid()));

alter policy "Droppers update own batches" on public.batches
  using (dropper_id = (select auth.uid()))
  with check ((dropper_id = (select auth.uid())) and (gang_id in (select user_gang_ids())));

alter policy "Members create batches in their gangs" on public.batches
  with check ((dropper_id = (select auth.uid())) and (gang_id in (select user_gang_ids())));

alter policy "Users manage own legs" on public.bet_legs
  using (bet_id in (select id from public.bets where user_id = (select auth.uid())));

alter policy "Users delete own bets" on public.bets
  using (user_id = (select auth.uid()));

alter policy "Users insert own bets" on public.bets
  with check (user_id = (select auth.uid()));

alter policy "Users see own bets" on public.bets
  using (user_id = (select auth.uid()));

alter policy "Users update own bets" on public.bets
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy "Users can join gangs" on public.gang_members
  with check (user_id = (select auth.uid()));

alter policy "Users can leave gangs" on public.gang_members
  using (user_id = (select auth.uid()));

alter policy "Anyone can create gangs" on public.gangs
  with check ((select auth.uid()) = created_by);

alter policy "Droppers delete own picks" on public.picks
  using (dropper_id = (select auth.uid()));

alter policy "Droppers update own picks" on public.picks
  using (dropper_id = (select auth.uid()))
  with check ((dropper_id = (select auth.uid())) and (gang_id in (select user_gang_ids())));

alter policy "Members drop picks to their gangs" on public.picks
  with check ((dropper_id = (select auth.uid())) and (gang_id in (select user_gang_ids())));

alter policy "Users create own tails" on public.tails
  with check (user_id = (select auth.uid()));

alter policy "Users delete own tails" on public.tails
  using (user_id = (select auth.uid()));

alter policy "Users update own tails" on public.tails
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter policy "Users see own profile" on public.users
  using (id = (select auth.uid()));

alter policy "Users update own profile" on public.users
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

alter policy "Users delete own screenshots" on storage.objects
  using (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter policy "Users update own screenshots" on storage.objects
  using (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter policy "Users upload own screenshots" on storage.objects
  with check (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);

alter policy "Users view own screenshots" on storage.objects
  using (bucket_id = 'bet-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);
