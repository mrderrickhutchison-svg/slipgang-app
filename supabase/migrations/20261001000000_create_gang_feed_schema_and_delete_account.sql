-- Catch-up migration: reconstructs schema that was applied directly against
-- the remote project (outside Supabase's migration tracking, most likely via
-- the dashboard SQL editor) before this repo had a local supabase/migrations/
-- folder at all. The exact historical timestamp is unrecoverable; this file
-- is positioned between 20260921002703 and 20261211034839 because the Gang
-- Feed (batches/picks/tails) was live and in active use well before that
-- December security pass, which already assumes these tables exist.
--
-- Policies below intentionally call user_gang_ids(auth.uid()) (the original
-- one-argument overload from 20260708060232), NOT the no-arg user_gang_ids()
-- introduced later in 20261211034839. That rewrite's DROP POLICY/CREATE
-- POLICY statements already handle migrating these exact policies forward;
-- defining them here with the no-arg form would fail on a fresh sequential
-- replay, since that function doesn't exist yet at this point in history.

-- ═══ BATCHES ═══
-- A dropper can bundle multiple picks together ("Drop a Batch") so a gang
-- can tail/fade the whole group at once from the feed.
CREATE TABLE public.batches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gang_id UUID NOT NULL REFERENCES public.gangs(id) ON DELETE CASCADE,
  dropper_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ═══ PICKS ═══
-- A pick is a bet a gang member deliberately shares with their gang(s),
-- distinct from the private bets table. batch_id groups picks dropped
-- together via "Drop a Batch"; NULL means a standalone single pick.
CREATE TABLE public.picks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gang_id UUID NOT NULL REFERENCES public.gangs(id) ON DELETE CASCADE,
  dropper_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bet_id UUID REFERENCES public.bets(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  odds TEXT,
  sportsbook TEXT,
  bet_type TEXT,
  share_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'won', 'lost', 'pushed', 'void')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  settled_at TIMESTAMPTZ
);

-- ═══ TAILS ═══
-- Records a gang member's tail/fade response to a pick. One response per
-- person per pick (re-tailing/fading upserts via the unique constraint).
CREATE TABLE public.tails (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  pick_id UUID NOT NULL REFERENCES public.picks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('tail', 'fade')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(pick_id, user_id)
);

-- ═══ ROW LEVEL SECURITY ═══
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.picks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tails ENABLE ROW LEVEL SECURITY;

-- Batches
CREATE POLICY "Members create batches in their gangs" ON public.batches FOR INSERT
  WITH CHECK (dropper_id = auth.uid() AND gang_id IN (SELECT public.user_gang_ids(auth.uid())));
CREATE POLICY "Gang members see batches" ON public.batches FOR SELECT
  USING (gang_id IN (SELECT public.user_gang_ids(auth.uid())));
CREATE POLICY "Droppers update own batches" ON public.batches FOR UPDATE
  USING (dropper_id = auth.uid());
CREATE POLICY "Droppers delete own batches" ON public.batches FOR DELETE
  USING (dropper_id = auth.uid());

-- Picks
CREATE POLICY "Members drop picks to their gangs" ON public.picks FOR INSERT
  WITH CHECK (dropper_id = auth.uid() AND gang_id IN (SELECT public.user_gang_ids(auth.uid())));
CREATE POLICY "Gang members see picks" ON public.picks FOR SELECT
  USING (gang_id IN (SELECT public.user_gang_ids(auth.uid())));
CREATE POLICY "Droppers update own picks" ON public.picks FOR UPDATE
  USING (dropper_id = auth.uid());
CREATE POLICY "Droppers delete own picks" ON public.picks FOR DELETE
  USING (dropper_id = auth.uid());

-- Tails
CREATE POLICY "Users create own tails" ON public.tails FOR INSERT
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "Gang members see tails" ON public.tails FOR SELECT
  USING (pick_id IN (SELECT picks.id FROM public.picks WHERE picks.gang_id IN (SELECT public.user_gang_ids(auth.uid()))));
CREATE POLICY "Users update own tails" ON public.tails FOR UPDATE
  USING (user_id = auth.uid());
CREATE POLICY "Users delete own tails" ON public.tails FOR DELETE
  USING (user_id = auth.uid());

-- ═══ REALTIME ═══
ALTER PUBLICATION supabase_realtime ADD TABLE public.picks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tails;
ALTER PUBLICATION supabase_realtime ADD TABLE public.batches;

-- ═══ ACCOUNT DELETION ═══
-- Apple requires an in-app account deletion path for any app with accounts.
-- Deletes the caller's own data across every table, then the auth.users row
-- itself. Gangs the caller created are preserved (creator reference nulled)
-- if other members remain; deleted only once they're empty.
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Remove the user's tails
  DELETE FROM public.tails WHERE user_id = uid;

  -- Remove the user's picks (and batches they dropped)
  DELETE FROM public.picks WHERE dropper_id = uid;
  DELETE FROM public.batches WHERE dropper_id = uid;

  -- Remove the user's bets (bet_legs cascade via FK)
  DELETE FROM public.bets WHERE user_id = uid;

  -- Remove gang memberships
  DELETE FROM public.gang_members WHERE user_id = uid;

  -- Remove gangs the user CREATED only if they are now empty of members;
  -- otherwise leave the gang but null out the creator reference so it survives.
  UPDATE public.gangs SET created_by = NULL WHERE created_by = uid;
  DELETE FROM public.gangs g
    WHERE g.created_by IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.gang_members gm WHERE gm.gang_id = g.id);

  -- Remove alerts
  DELETE FROM public.alerts WHERE user_id = uid;

  -- Remove the profile row
  DELETE FROM public.users WHERE id = uid;

  -- Finally, remove the auth account itself
  DELETE FROM auth.users WHERE id = uid;
END;
$function$;
