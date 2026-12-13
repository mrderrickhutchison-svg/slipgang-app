-- handle_new_user is a trigger-only function (fires via on_auth_user_created
-- AFTER INSERT ON auth.users). Trigger execution doesn't require EXECUTE
-- privilege on the function, so revoking public access only closes the
-- unnecessary direct RPC path (/rest/v1/rpc/handle_new_user) without
-- affecting signup.
revoke all on function public.handle_new_user() from public;
