-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 009_revoke_trigger_function_execute.sql
-- Grants only. No table, column, function body or trigger is changed or dropped.
--
-- Why: four SECURITY DEFINER functions are trigger / event-trigger helpers. They
-- are never meant to be called by a client, but PostgREST exposes every function
-- in `public` that anon/authenticated may EXECUTE as /rest/v1/rpc/<name>.
-- The Supabase advisor flags them (lint 0028 / 0029).
--
--   enforce_grade_check_quota()  trigger on public.grade_checks (grade_checks_quota)
--   enforce_slab_tier_limits()   trigger on public.user_slabs   (user_slabs_tier_limits)
--   handle_new_user()            trigger on auth.users          (on_auth_user_created)
--   rls_auto_enable()            event trigger                  (ensure_rls)
--
-- IMPORTANT: these four also carry a PUBLIC execute grant (=X/postgres), and anon
-- and authenticated inherit from PUBLIC. Revoking only from anon/authenticated
-- would leave them callable, so PUBLIC is revoked too.
--
-- Triggers keep firing: Postgres checks EXECUTE on a trigger function only when
-- the trigger is CREATED, never when it fires, and event triggers are the same.
-- Owner (postgres) and service_role keep their grants.
--
-- public_grade_check(uuid) is deliberately NOT revoked: the Grade Check share
-- page calls it over RPC as anon/authenticated (lib/data/supabase-store.ts,
-- feature/grade-check). It is safe to expose: search_path is pinned to public,
-- its only argument is a uuid (type-validated), it is STABLE and read-only, it
-- returns only rows with is_public = true and never returns user_id, and the
-- per-user quota is enforced on INSERT by the grade_checks_quota trigger above.
-- The advisor will keep listing it; that is expected and intentional.
--
-- Idempotent and safe to re-run. Do NOT apply to the shared remote database
-- until this branch is merged (see supabase/AUTH_HARDENING.md for the order).
-- Rollback (restores the old, looser grants):
--   grant execute on function public.enforce_grade_check_quota() to public, anon, authenticated;
--   grant execute on function public.enforce_slab_tier_limits()  to public, anon, authenticated;
--   grant execute on function public.handle_new_user()           to public, anon, authenticated;
--   grant execute on function public.rls_auto_enable()           to public, anon, authenticated;
-- ════════════════════════════════════════════════════════════════════════════

revoke execute on function public.enforce_grade_check_quota() from public, anon, authenticated;
revoke execute on function public.enforce_slab_tier_limits()  from public, anon, authenticated;
revoke execute on function public.handle_new_user()           from public, anon, authenticated;
revoke execute on function public.rls_auto_enable()           from public, anon, authenticated;
