-- ─────────────────────────────────────────────────────────────────────────────
-- 004 · Grade Check  (ADD-ONLY)
-- Creates NEW objects only: 2 tables, their indexes / RLS policies, 3 functions,
-- 1 trigger on the NEW grade_checks table, 1 private storage bucket and its
-- storage policies. It never drops, alters or truncates an existing table.
-- Safe to re-run (if-not-exists / or-replace on new objects only).
-- Independent of 003 (user_slabs.my_value); either order works.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── grade_checks ────────────────────────────────────────────────────────────
create table if not exists public.grade_checks (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  card_name          text not null default '',
  year               int,
  set_name           text,
  card_number        text,
  front_image_path   text,
  back_image_path    text,
  centering_front    jsonb,
  centering_back     jsonb,
  corners            jsonb,
  edges              jsonb,
  surface            jsonb,
  grade_distribution jsonb not null default '[]'::jsonb,
  confidence         text check (confidence in ('low', 'medium', 'high')),
  raw_value          numeric(10,2) not null default 0,
  graded_values      jsonb not null default '{}'::jsonb,
  fee                numeric(10,2) not null default 0,
  shipping           numeric(10,2) not null default 0,
  expected_value     numeric(10,2) not null default 0,
  gain               numeric(10,2) not null default 0,
  verdict            text check (verdict in ('grade_it', 'sell_raw', 'keep')),
  status             text not null default 'checked' check (status in ('checked', 'to_grade')),
  is_public          boolean not null default false,
  created_at         timestamptz not null default now()
);
create index if not exists grade_checks_user_created_idx on public.grade_checks (user_id, created_at desc);

-- ─── user_grade_settings ─────────────────────────────────────────────────────
create table if not exists public.user_grade_settings (
  user_id               uuid primary key references auth.users (id) on delete cascade,
  default_fee           numeric(10,2) not null default 25,
  default_shipping      numeric(10,2) not null default 15,
  graded_value_defaults jsonb not null default '{}'::jsonb,
  updated_at            timestamptz not null default now()
);

-- ─── Row Level Security (own rows only) ──────────────────────────────────────
alter table public.grade_checks        enable row level security;
alter table public.user_grade_settings enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grade_checks' and policyname = 'grade_checks: own select') then
    create policy "grade_checks: own select" on public.grade_checks for select using (auth.uid() = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grade_checks' and policyname = 'grade_checks: own insert') then
    create policy "grade_checks: own insert" on public.grade_checks for insert with check (auth.uid() = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grade_checks' and policyname = 'grade_checks: own update') then
    create policy "grade_checks: own update" on public.grade_checks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'grade_checks' and policyname = 'grade_checks: own delete') then
    create policy "grade_checks: own delete" on public.grade_checks for delete using (auth.uid() = user_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_grade_settings' and policyname = 'user_grade_settings: own all') then
    create policy "user_grade_settings: own all" on public.user_grade_settings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

-- ─── Public share page: safe columns only, only when is_public ───────────────
-- No anon policy on the table (it would expose user_id). Anonymous visitors call
-- this function, which returns no user info.
create or replace function public.public_grade_check(p_id uuid)
returns table (
  id uuid, card_name text, year int, set_name text, card_number text,
  front_image_path text, centering_front jsonb, centering_back jsonb,
  corners jsonb, edges jsonb, surface jsonb, grade_distribution jsonb,
  confidence text, raw_value numeric, expected_value numeric, gain numeric,
  verdict text, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select g.id, g.card_name, g.year, g.set_name, g.card_number, g.front_image_path,
         g.centering_front, g.centering_back, g.corners, g.edges, g.surface,
         g.grade_distribution, g.confidence, g.raw_value, g.expected_value, g.gain,
         g.verdict, g.created_at
  from public.grade_checks g
  where g.id = p_id and g.is_public = true
$$;
revoke all on function public.public_grade_check(uuid) from public;
grant execute on function public.public_grade_check(uuid) to anon, authenticated;

-- ─── Free-tier quota backstop (app enforces first): 3 per calendar month (UTC)
create or replace function public.enforce_grade_check_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_tier text;
  v_used int;
begin
  select tier into v_tier from public.profiles where id = new.user_id;
  if coalesce(v_tier, 'free') <> 'free' then
    return new;
  end if;
  select count(*) into v_used from public.grade_checks
   where user_id = new.user_id
     and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  if v_used >= 3 then
    raise exception 'FREE_TIER_GRADE_CHECKS: Free accounts get 3 Grade Checks a month. Upgrade to Pro for unlimited checks.';
  end if;
  return new;
end $$;

create or replace trigger grade_checks_quota
  before insert on public.grade_checks
  for each row execute function public.enforce_grade_check_quota();

-- ─── Private storage bucket: one folder per user ({user_id}/...) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('grade-check-photos', 'grade-check-photos', false, 5242880, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grade-check-photos: own read') then
    create policy "grade-check-photos: own read" on storage.objects for select to authenticated
  using (bucket_id = 'grade-check-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grade-check-photos: own write') then
    create policy "grade-check-photos: own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'grade-check-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'grade-check-photos: own delete') then
    create policy "grade-check-photos: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'grade-check-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
