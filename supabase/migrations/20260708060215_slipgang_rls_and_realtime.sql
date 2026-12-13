-- ═══ ROW LEVEL SECURITY ═══
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bet_legs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gangs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gang_members ENABLE ROW LEVEL SECURITY;

-- Users manage their own profile
CREATE POLICY "Users see own profile" ON public.users FOR SELECT USING (id = auth.uid());
CREATE POLICY "Users update own profile" ON public.users FOR UPDATE USING (id = auth.uid());

-- Bets: owners have full control
CREATE POLICY "Users insert own bets" ON public.bets FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update own bets" ON public.bets FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users delete own bets" ON public.bets FOR DELETE USING (user_id = auth.uid());
-- Bets: owners + gang members can view (for leaderboard)
CREATE POLICY "Users and gang members see bets" ON public.bets FOR SELECT
  USING (
    user_id = auth.uid()
    OR user_id IN (
      SELECT gm2.user_id FROM public.gang_members gm1
      JOIN public.gang_members gm2 ON gm1.gang_id = gm2.gang_id
      WHERE gm1.user_id = auth.uid()
    )
  );

-- Bet legs follow parent bet ownership
CREATE POLICY "Users manage own legs" ON public.bet_legs FOR ALL
  USING (bet_id IN (SELECT id FROM public.bets WHERE user_id = auth.uid()));
CREATE POLICY "Gang members see legs" ON public.bet_legs FOR SELECT
  USING (bet_id IN (SELECT id FROM public.bets));

-- Alerts
CREATE POLICY "Users see own alerts" ON public.alerts FOR ALL USING (user_id = auth.uid());

-- Games and player stats are public read
CREATE POLICY "Games are public" ON public.games FOR SELECT USING (true);
CREATE POLICY "Player stats are public" ON public.player_stats FOR SELECT USING (true);

-- Gangs
CREATE POLICY "Members can view their gangs" ON public.gangs FOR SELECT
  USING (id IN (SELECT gang_id FROM public.gang_members WHERE user_id = auth.uid()));
CREATE POLICY "Anyone can create gangs" ON public.gangs FOR INSERT
  WITH CHECK (auth.uid() = created_by);
CREATE POLICY "Members see fellow members" ON public.gang_members FOR SELECT
  USING (gang_id IN (SELECT gang_id FROM public.gang_members WHERE user_id = auth.uid()));
CREATE POLICY "Users can join gangs" ON public.gang_members FOR INSERT
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can leave gangs" ON public.gang_members FOR DELETE
  USING (user_id = auth.uid());

-- ═══ REALTIME ═══
ALTER PUBLICATION supabase_realtime ADD TABLE public.games;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bets;
ALTER PUBLICATION supabase_realtime ADD TABLE public.bet_legs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.player_stats;
