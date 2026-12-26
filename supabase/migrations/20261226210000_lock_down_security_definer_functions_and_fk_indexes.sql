-- delete_my_account() and user_gang_ids() both check auth.uid() internally
-- and do nothing useful for an unauthenticated caller (delete_my_account
-- raises "Not authenticated"; user_gang_ids returns no rows for a null
-- user), so there's no real exploit here - but the security advisor is
-- right that there's no reason either should be callable by a request with
-- no JWT at all. Revoke from anon (and, for delete_my_account, the PUBLIC
-- pseudo-role it was never revoked from) while leaving authenticated's
-- grant alone: a logged-in user deleting their own account is the whole
-- point of delete_my_account, and RLS policies that call user_gang_ids()
-- need the authenticated role's own EXECUTE grant to evaluate at all.
revoke execute on function public.delete_my_account() from public;
revoke execute on function public.delete_my_account() from anon;
revoke execute on function public.user_gang_ids() from anon;

-- Missing foreign-key indexes flagged by the performance advisor.
create index idx_alerts_bet_id on public.alerts(bet_id);
create index idx_alerts_pick_id on public.alerts(pick_id);
create index idx_gangs_created_by on public.gangs(created_by);
