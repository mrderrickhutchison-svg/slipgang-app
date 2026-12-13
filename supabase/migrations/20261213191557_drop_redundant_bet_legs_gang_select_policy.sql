-- Now that bets' SELECT policy is owner-only, the gang-sharing clause in
-- "Gang members see legs" is stale: it would let a gang-mate read someone's
-- bet_legs (player props, stat targets) even though they can no longer see
-- the parent bet row at all, re-opening the same class of leak just fixed.
-- "Users manage own legs" (ALL, owner-only) already fully covers legitimate
-- access, so this policy is now pure redundant exposure. Drop it.
drop policy "Gang members see legs" on public.bet_legs;
