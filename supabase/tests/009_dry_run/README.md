Local dry run of migration 009 on an in-memory Postgres (PGlite), no network and no production access.
Function bodies in `prod_function_defs.sql` were read from production with `pg_get_functiondef`.

    npm i --no-save @electric-sql/pglite && node supabase/tests/009_dry_run/test.mjs

Checks: before = advisor finding reproduced; after = revoked for anon/authenticated, service_role kept; the sign-up, slab-limit, grade-check-quota triggers and the RLS event trigger still fire; `public_grade_check` still works for anon and is safe (uuid-typed, public rows only, no user_id).
