-- Security hardening for rpc_coin_set_balance.
-- The function was previously executable by authenticated users, which allowed
-- any logged-in user to modify their own Coin Wallet balance. Revoke that
-- access. Only trusted server/service roles may invoke it (none do in production).

revoke all on function public.rpc_coin_set_balance(integer, text) from public, anon, authenticated;

-- Keep the function available to service_role for any trusted server-side
-- maintenance, but ordinary users cannot execute it.
grant execute on function public.rpc_coin_set_balance(integer, text) to service_role;