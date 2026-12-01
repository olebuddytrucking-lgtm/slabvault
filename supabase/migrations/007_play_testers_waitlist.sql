-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 007_play_testers_waitlist.sql  (ADD-ONLY)
-- Creates public.play_testers_waitlist with RLS and an insert-only policy for
-- anon and authenticated. It never alters, drops or truncates any existing
-- table. Safe to re-run (everything is "if not exists").
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.play_testers_waitlist (
  id         uuid primary key default gen_random_uuid(),
  email      text not null check (char_length(email) between 3 and 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  source     text not null default 'get' check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);

create unique index if not exists play_testers_waitlist_email_uq
  on public.play_testers_waitlist (lower(email));

alter table public.play_testers_waitlist enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'play_testers_waitlist'
      and policyname = 'play_testers_waitlist: insert only'
  ) then
    create policy "play_testers_waitlist: insert only"
      on public.play_testers_waitlist
      for insert
      to anon, authenticated
      with check (
        char_length(email) between 3 and 254
        and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
      );
  end if;
end $$;

-- Data API: insert only. No SELECT/UPDATE/DELETE for anon or authenticated.
revoke all on table public.play_testers_waitlist from anon, authenticated, public;
grant insert on table public.play_testers_waitlist to anon, authenticated;
