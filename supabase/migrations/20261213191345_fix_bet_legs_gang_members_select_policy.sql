-- "Gang members see legs" had no filtering condition at all
-- (bet_id IN (SELECT bets.id FROM bets), unconditionally true for any
-- existing bet_id since bet_legs.bet_id always references bets.id via FK).
-- Combined with Postgres OR-ing multiple permissive SELECT policies
-- together, this granted every user read access to every bet_legs row in
-- the database, completely bypassing the ownership/gang-membership
-- restriction that "Users manage own legs" (ALL) otherwise enforces.
--
-- Fix: mirror bets' own SELECT access model exactly (own bets, or bets
-- belonging to a fellow gang member) instead of leaving it unscoped.
drop policy "Gang members see legs" on public.bet_legs;

create policy "Gang members see legs" on public.bet_legs
  for select
  using (
    bet_id in (
      select bets.id from bets
      where bets.user_id = auth.uid()
         or bets.user_id in (
           select gang_members.user_id from gang_members
           where gang_members.gang_id in (select user_gang_ids())
         )
    )
  );
