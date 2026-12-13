-- bets' SELECT policy previously let any gang-mate read ALL of a user's
-- tracked bets, not just picks they chose to drop. No app code queries that
-- gang-wide clause (every .from('bets') read filters .eq('user_id', ...) on
-- the signed-in user already) and it contradicts the dedicated picks/tails
-- sharing mechanism, which exists specifically so sharing is opt-in per
-- bet, not automatic for everything a user tracks. Tighten to owner-only.
drop policy "Users and gang members see bets" on public.bets;

create policy "Users see own bets" on public.bets
  for select
  using (user_id = auth.uid());
