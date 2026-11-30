-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 006_deals_waitlist.sql  (ADD-ONLY)
-- Creates: type deal_platform; tables deals, deal_clicks, grade_check_waitlist;
-- their indexes and RLS policies. It never alters, drops or truncates any
-- existing table. Safe to re-run (everything is "if not exists").
-- ════════════════════════════════════════════════════════════════════════════

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typname = 'deal_platform' and n.nspname = 'public') then
    create type public.deal_platform as enum ('ebay', 'fanatics_collect', 'other');
  end if;
end $$;

-- ─── deals: affiliate listings shown in the homepage "Deals radar" ───────────
create table if not exists public.deals (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null check (char_length(title) between 3 and 140),
  grade               text not null check (char_length(grade) between 1 and 8),
  grader              text not null check (grader in ('PSA', 'BGS', 'SGC', 'CGC', 'TAG', 'other')),
  platform            public.deal_platform not null,
  listing_url         text not null check (listing_url ~ '^https://'),
  affiliate_url       text not null check (affiliate_url ~ '^https://'),
  price               numeric(12,2) not null check (price > 0),
  recent_sales_median numeric(12,2) check (recent_sales_median is null or recent_sales_median > 0),
  -- "% under recent sales" is shown ONLY when both median and its source are set.
  median_source       text check (median_source is null or char_length(median_source) between 3 and 120),
  median_checked_at   timestamptz,
  image_url           text check (image_url is null or image_url ~ '^https://'),
  is_active           boolean not null default true,
  expires_at          timestamptz not null default (now() + interval '14 days'),
  created_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists deals_live_idx on public.deals (expires_at) where is_active;

-- ─── deal_clicks: /go/[dealId] click log (no IP, no user agent) ──────────────
create table if not exists public.deal_clicks (
  id         bigint generated always as identity primary key,
  deal_id    uuid not null references public.deals (id) on delete cascade,
  user_id    uuid references auth.users (id) on delete set null,
  section    text not null default 'home' check (section in ('home', 'deals', 'email', 'other')),
  created_at timestamptz not null default now()
);
create index if not exists deal_clicks_deal_idx on public.deal_clicks (deal_id, created_at);

-- ─── grade_check_waitlist: "Get notified" emails for Grade Check ─────────────
create table if not exists public.grade_check_waitlist (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (char_length(email) between 3 and 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  user_id     uuid references auth.users (id) on delete cascade,
  source      text not null default 'home' check (char_length(source) <= 40),
  created_at  timestamptz not null default now(),
  notified_at timestamptz
);
create unique index if not exists grade_check_waitlist_email_uq on public.grade_check_waitlist (lower(email));

-- ─── Row level security (on the three NEW tables only) ───────────────────────
alter table public.deals                enable row level security;
alter table public.deal_clicks          enable row level security;
alter table public.grade_check_waitlist enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'deals' and policyname = 'deals: public read live') then
    create policy "deals: public read live" on public.deals
      for select to anon, authenticated
      using (is_active and expires_at > now());
  end if;
end $$;
-- deals: no insert/update/delete policies, so only the service role (server code,
--   after the ADMIN_USER_IDS check) can write.
-- deal_clicks, grade_check_waitlist: no policies at all, so only the service role
--   can read or write them (the /go route and the waitlist server action).
