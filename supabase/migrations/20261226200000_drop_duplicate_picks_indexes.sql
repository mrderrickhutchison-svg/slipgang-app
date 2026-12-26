-- The performance advisor flagged idx_picks_batch/idx_picks_batch_id and
-- idx_picks_dropper/idx_picks_dropper_id as byte-identical duplicate
-- indexes - these weren't created by any migration in this repo, so they
-- must have been added directly at some point outside migration history.
-- Every INSERT/UPDATE on picks was paying to maintain both copies of each
-- for zero extra query benefit.
drop index if exists public.idx_picks_batch;
drop index if exists public.idx_picks_dropper;

-- Not flagged by the advisor's exact-match check, but equally redundant:
-- idx_picks_gang/idx_batches_gang are composite (gang_id, created_at DESC)
-- indexes that already cover any query filtering on gang_id alone, via the
-- leftmost-column rule - so the single-column idx_picks_gang_id/
-- idx_batches_gang_id this repo's own earlier migration added give the
-- planner nothing it doesn't already have from the composite index.
drop index if exists public.idx_picks_gang_id;
drop index if exists public.idx_batches_gang_id;
