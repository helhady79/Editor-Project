-- rls_auto_enable() only needs to run from its event trigger, which doesn't require EXECUTE.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
