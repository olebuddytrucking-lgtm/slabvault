-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 011_legacy_mode.sql  (ADD-ONLY)  — Legacy Mode, PHASE 1
-- Binder + Heir Guide. Creates three NEW tables: legacy_settings, legacy_heirs,
-- legacy_slab_entries, their indexes and owner-only RLS policies.
--
-- It never alters, drops or truncates any existing table. (The only ALTER
-- statements below enable RLS on the three NEW tables.) No functions, no
-- triggers, no cron. Safe to re-run.
--
-- Revision 2 (Trever's review, Dec 2 2026, 9:57 PM MST):
--  * added legacy_slab_entries_slab_idx (user_slab_id)
--  * legacy_heirs now has updated_at like the other two tables. There is no
--    trigger: the app sets updated_at = now() on every insert and update.
--  * Signed-in users can READ their own rows but cannot write directly. The
--    browser's Supabase key cannot insert/update/delete these tables; every
--    write goes through SlabVault's server, which enforces the Free 3-slab
--    limit and the password/PIN/combination check before saving.
--
-- Data protection (Trever, Dec 2 2026): nothing tied to billing or plan changes
-- deletes Legacy rows. The only ways rows go away are the owner's own actions
-- (removing an heir, clearing a slab's plan, deleting that slab) or deleting
-- the account. A lapsed plan keeps everything; the app shows it read-only.
--
-- Phase 2 tables (trusted contact, timer, notices, tokens, releases, audit,
-- suppressions, runs) are NOT in this file. They come in a later, separate
-- add-only migration after Phase 1 merges.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── legacy_settings: one row per user (collection-level instructions) ───────
create table if not exists public.legacy_settings (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  display_name         text check (display_name is null or char_length(display_name) <= 40),
  family_instructions  text check (family_instructions is null or char_length(family_instructions) <= 4000),
  attorney_name        text check (attorney_name is null or char_length(attorney_name) <= 120),
  attorney_contact     text check (attorney_contact is null or char_length(attorney_contact) <= 200),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ─── legacy_heirs: the people a slab can go to ───────────────────────────────
-- Heir emails are only for the owner's own reference. SlabVault never emails heirs.
create table if not exists public.legacy_heirs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  first_name    text not null check (char_length(btrim(first_name)) between 1 and 40),
  relationship  text not null check (char_length(btrim(relationship)) between 1 and 40),
  email         text check (email is null or (char_length(email) <= 254 and email = lower(email)
                                              and email ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists legacy_heirs_user_idx on public.legacy_heirs (user_id);

-- ─── legacy_slab_entries: the per-slab plan ──────────────────────────────────
-- New FK from a NEW table to user_slabs(id); user_slabs itself is not changed.
create table if not exists public.legacy_slab_entries (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users (id) on delete cascade,
  user_slab_id           uuid not null references public.user_slabs (id) on delete cascade,
  heir_id                uuid references public.legacy_heirs (id) on delete set null,
  decision               text not null default 'undecided' check (decision in ('undecided', 'keep', 'sell')),
  personal_note          text check (personal_note is null or char_length(personal_note) <= 500),
  note_private           boolean not null default false,
  account_email          text check (account_email is null or (char_length(account_email) <= 254 and account_email = lower(account_email)
                                                              and account_email ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$')),
  safe_location          text check (safe_location is null or char_length(safe_location) <= 200),
  -- Home-safe location is private by default (only the owner sees it until a later
  -- Phase 2 release, and only if the owner turns this off or the release rules allow it).
  safe_location_private  boolean not null default true,
  is_private             boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint legacy_slab_entries_one_per_slab unique (user_id, user_slab_id)
);
create index if not exists legacy_slab_entries_user_idx on public.legacy_slab_entries (user_id);
create index if not exists legacy_slab_entries_slab_idx on public.legacy_slab_entries (user_slab_id);
create index if not exists legacy_slab_entries_heir_idx on public.legacy_slab_entries (heir_id) where heir_id is not null;

-- ─── Row level security: owner can read; only the server writes ─────────────
alter table public.legacy_settings     enable row level security;
alter table public.legacy_heirs        enable row level security;
alter table public.legacy_slab_entries enable row level security;

-- Nothing for anonymous visitors.
revoke all on public.legacy_settings, public.legacy_heirs, public.legacy_slab_entries from anon;

-- Signed-in users: read their own rows only. No direct writes from the browser,
-- so the Free 3-slab limit and the password/PIN/combination check (enforced in
-- SlabVault's server code) can't be skipped by calling the database directly.
-- The server writes with the service role and always filters by the user's id.
revoke all on public.legacy_settings, public.legacy_heirs, public.legacy_slab_entries from authenticated;
grant select on public.legacy_settings, public.legacy_heirs, public.legacy_slab_entries to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'legacy_settings' and policyname = 'legacy_settings_owner_select') then
    create policy legacy_settings_owner_select on public.legacy_settings for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'legacy_heirs' and policyname = 'legacy_heirs_owner_select') then
    create policy legacy_heirs_owner_select on public.legacy_heirs for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'legacy_slab_entries' and policyname = 'legacy_entries_owner_select') then
    create policy legacy_entries_owner_select on public.legacy_slab_entries for select to authenticated using (user_id = auth.uid());
  end if;
end $$;
