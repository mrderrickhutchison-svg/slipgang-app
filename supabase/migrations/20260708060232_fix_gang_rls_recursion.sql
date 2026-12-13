-- Fix infinite recursion in gang_members RLS by using a SECURITY DEFINER helper
CREATE OR REPLACE FUNCTION public.user_gang_ids(uid UUID)
RETURNS SETOF UUID AS $$
  SELECT gang_id FROM public.gang_members WHERE user_id = uid;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Replace recursive policies
DROP POLICY "Members see fellow members" ON public.gang_members;
CREATE POLICY "Members see fellow members" ON public.gang_members FOR SELECT
  USING (gang_id IN (SELECT public.user_gang_ids(auth.uid())));

DROP POLICY "Members can view their gangs" ON public.gangs;
CREATE POLICY "Members can view their gangs" ON public.gangs FOR SELECT
  USING (id IN (SELECT public.user_gang_ids(auth.uid())));

-- Also fix the bets gang policy to use the helper
DROP POLICY "Users and gang members see bets" ON public.bets;
CREATE POLICY "Users and gang members see bets" ON public.bets FOR SELECT
  USING (
    user_id = auth.uid()
    OR user_id IN (
      SELECT user_id FROM public.gang_members
      WHERE gang_id IN (SELECT public.user_gang_ids(auth.uid()))
    )
  );

-- Gangs need to be discoverable by invite code for joining
CREATE POLICY "Anyone can look up gang by invite code" ON public.gangs FOR SELECT USING (true);
