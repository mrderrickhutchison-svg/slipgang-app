-- Push notification support: one row per registered device token, and a new
-- alert type for "a gang member dropped a pick/batch" so the existing alerts
-- table (previously unused) starts getting real rows.

create table public.push_tokens (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);

alter table public.push_tokens enable row level security;

create policy "Users manage own push tokens" on public.push_tokens
  for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create index idx_push_tokens_user_id on public.push_tokens(user_id);

-- Links an alert back to the pick it's about, the same way bet_id already
-- links a bet-result alert back to its bet.
alter table public.alerts add column pick_id uuid references public.picks(id) on delete cascade;

alter table public.alerts drop constraint alerts_alert_type_check;
alter table public.alerts add constraint alerts_alert_type_check
  check (alert_type in (
    'leg_won', 'leg_lost', 'bet_won', 'bet_lost', 'bet_danger', 'bet_looking_good',
    'game_starting', 'cashout_spike', 'pick_dropped'
  ));
