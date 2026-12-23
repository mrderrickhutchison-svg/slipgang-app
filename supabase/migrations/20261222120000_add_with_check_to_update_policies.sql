-- UPDATE policies on users/bets/batches/picks/tails only had a USING clause,
-- which gates which existing row you can target but says nothing about what
-- the row is allowed to become. Without WITH CHECK, a caller hitting the
-- Supabase REST API directly (not through the app, which never calls
-- .update() on these columns today) could update a row they own into a
-- state they shouldn't be able to reach — e.g. a dropper reassigning one of
-- their own picks/batches to a gang_id for a gang they're not a member of.
-- storage.objects' "Users update own screenshots" policy already paired
-- USING with WITH CHECK correctly; this applies the same pattern here.

alter policy "Users update own profile" on public.users
  with check (id = auth.uid());

alter policy "Users update own bets" on public.bets
  with check (user_id = auth.uid());

alter policy "Droppers update own batches" on public.batches
  with check (dropper_id = auth.uid() and gang_id in (select user_gang_ids()));

alter policy "Droppers update own picks" on public.picks
  with check (dropper_id = auth.uid() and gang_id in (select user_gang_ids()));

alter policy "Users update own tails" on public.tails
  with check (user_id = auth.uid());
