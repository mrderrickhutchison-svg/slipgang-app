-- The earlier REVOKE ... FROM PUBLIC didn't close this: anon/authenticated
-- hold direct EXECUTE grants on this function (Supabase's default schema
-- bootstrap grants EXECUTE on all public functions to these roles
-- independently of the PUBLIC pseudo-role). Revoke from them explicitly too.
revoke execute on function public.handle_new_user() from anon, authenticated;
