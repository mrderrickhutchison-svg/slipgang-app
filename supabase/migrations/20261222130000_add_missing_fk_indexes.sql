-- picks/batches were added in 20261001000000 without any indexes on their
-- foreign-key columns. gang_id and dropper_id are both filtered directly by
-- app queries (app/(tabs)/gang.js) and re-checked by every RLS policy that
-- scopes picks/batches to a gang's members, so both tables would hit a seq
-- scan on every row as gangs/picks grow. bet_id and batch_id back FK joins
-- (picks -> bets, picks -> batches) that have the same problem.

create index idx_picks_gang_id on public.picks(gang_id);
create index idx_picks_dropper_id on public.picks(dropper_id);
create index idx_picks_bet_id on public.picks(bet_id);
create index idx_picks_batch_id on public.picks(batch_id);
create index idx_batches_gang_id on public.batches(gang_id);
create index idx_batches_dropper_id on public.batches(dropper_id);
