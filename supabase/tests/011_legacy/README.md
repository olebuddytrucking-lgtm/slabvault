Local dry run of migration 011 (Legacy Mode, Phase 1) on an in-memory Postgres (PGlite). No network, no Supabase access.

    npm i --no-save @electric-sql/pglite && node supabase/tests/011_legacy/test.mjs

Checks: applies and re-runs cleanly; existing tables unchanged; RLS on all three new tables; no triggers;
two-user RLS (no cross-user reads/writes, can't attach another user's slab or heir); length/format checks;
safe_location_private defaults to true; tier change deletes nothing; removing an heir unassigns (plan kept);
account deletion cascades.
