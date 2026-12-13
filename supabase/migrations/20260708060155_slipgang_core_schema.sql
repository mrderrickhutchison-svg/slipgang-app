-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ═══ USER PROFILES ═══
-- Linked to Supabase auth.users, auto-created on signup
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  display_name TEXT,
  state TEXT, -- US state for affiliate geo-compliance
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'pro', 'sharp')),
  alert_preference TEXT NOT NULL DEFAULT 'smart' CHECK (alert_preference IN ('everything', 'smart', 'results')),
  default_grouping TEXT NOT NULL DEFAULT 'game' CHECK (default_grouping IN ('game', 'book', 'status', 'sport', 'type')),
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Auto-create profile row when a user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email)
  VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ═══ GAMES ═══
CREATE TABLE public.games (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  external_id TEXT,
  sport TEXT NOT NULL,
  league TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  home_score INTEGER DEFAULT 0,
  away_score INTEGER DEFAULT 0,
  period TEXT,
  time_remaining TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'final', 'postponed')),
  start_time TIMESTAMPTZ NOT NULL,
  raw_data JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ═══ BETS ═══
CREATE TABLE public.bets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sportsbook TEXT NOT NULL,
  bet_type TEXT NOT NULL CHECK (bet_type IN ('single', 'parlay', 'sgp', 'teaser', 'round_robin')),
  odds TEXT NOT NULL,
  odds_decimal NUMERIC,
  stake NUMERIC NOT NULL,
  potential_payout NUMERIC NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'winning', 'losing', 'won', 'lost', 'pushed', 'cashed_out')),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_live BOOLEAN NOT NULL DEFAULT false,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('share_extension', 'screenshot', 'auto_sync', 'manual')),
  confirmation_status TEXT NOT NULL DEFAULT 'confirmed' CHECK (confirmation_status IN ('pending_confirmation', 'confirmed', 'rejected')),
  raw_source TEXT,
  parsed_data JSONB DEFAULT '{}',
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ═══ BET LEGS ═══
CREATE TABLE public.bet_legs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  bet_id UUID NOT NULL REFERENCES public.bets(id) ON DELETE CASCADE,
  game_id UUID REFERENCES public.games(id),
  selection TEXT NOT NULL,
  leg_type TEXT,
  player_name TEXT,
  team TEXT,
  stat_type TEXT,
  stat_target NUMERIC,
  stat_current NUMERIC,
  line TEXT,
  odds TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'winning', 'losing', 'won', 'lost', 'pushed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ═══ PLAYER STATS ═══
CREATE TABLE public.player_stats (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  team TEXT,
  stat_type TEXT NOT NULL,
  stat_value NUMERIC NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(game_id, player_name, stat_type)
);

-- ═══ ALERTS ═══
CREATE TABLE public.alerts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bet_id UUID REFERENCES public.bets(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('leg_won', 'leg_lost', 'bet_won', 'bet_lost', 'bet_danger', 'bet_looking_good', 'game_starting', 'cashout_spike')),
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'push' CHECK (channel IN ('push', 'email')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

-- ═══ GANGS (social groups) ═══
CREATE TABLE public.gangs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.gang_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gang_id UUID NOT NULL REFERENCES public.gangs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(gang_id, user_id)
);

-- ═══ INDEXES ═══
CREATE INDEX idx_bets_user_status ON public.bets(user_id, status);
CREATE INDEX idx_bets_user_book ON public.bets(user_id, sportsbook);
CREATE INDEX idx_bets_user_created ON public.bets(user_id, created_at DESC);
CREATE INDEX idx_bet_legs_game ON public.bet_legs(game_id);
CREATE INDEX idx_bet_legs_bet ON public.bet_legs(bet_id);
CREATE INDEX idx_games_status ON public.games(status, start_time);
CREATE INDEX idx_games_external ON public.games(external_id);
CREATE INDEX idx_player_stats_game ON public.player_stats(game_id, player_name);
CREATE INDEX idx_alerts_user ON public.alerts(user_id, sent_at DESC);
CREATE INDEX idx_gang_members_gang ON public.gang_members(gang_id);
CREATE INDEX idx_gang_members_user ON public.gang_members(user_id);

-- ═══ UPDATED_AT TRIGGER ═══
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_bets_updated_at BEFORE UPDATE ON public.bets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_bet_legs_updated_at BEFORE UPDATE ON public.bet_legs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_games_updated_at BEFORE UPDATE ON public.games FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
