-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 010_smart_pricing.sql  (ADD-ONLY)
-- Smart Pricing, Want List and Slab Scan.
-- Creates: type price_comp_source; tables price_comps, want_list, alert_settings,
-- want_alerts; their indexes and RLS policies.
-- It never alters, drops or truncates any existing table. (The only ALTER
-- statements below enable RLS on the four NEW tables.) Safe to re-run.
-- ════════════════════════════════════════════════════════════════════════════

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typname = 'price_comp_source' and n.nspname = 'public') then
    create type public.price_comp_source as enum ('manual', 'ebay_sold', 'other');
  end if;
end $$;

-- ─── price_comps: sold prices for ONE card_key + grader + grade ──────────────
-- Manual comps are a SHARED pool (everyone with that card + grader + grade sees the
-- value they produce). added_by is stored for rate limits, "delete my own" and abuse
-- handling, but is only ever read by the server: other users never see who entered a sale.
-- ebay_sold rows (only once eBay approves) stay separate: service-role only.
create table if not exists public.price_comps (
  id          uuid primary key default gen_random_uuid(),
  card_key    text not null check (char_length(card_key) between 5 and 200
                                   and card_key ~ '^[0-9]{1,4}\|[a-z0-9 \-]*\|[a-z0-9\-]+\|[a-z0-9 \-]+$'),
  grader      text not null check (grader in ('PSA', 'BGS', 'SGC', 'CGC')),
  grade       numeric(3,1) not null check (grade between 0 and 10),
  sale_price  numeric(10,2) not null check (sale_price > 0 and sale_price <= 10000000),
  sale_date   date not null check (sale_date <= ((now() at time zone 'utc')::date + 1) and sale_date >= date '2000-01-01'),
  source      public.price_comp_source not null,
  source_url  text check (source_url is null or (source_url ~ '^https://' and char_length(source_url) <= 500)),
  added_by    uuid references auth.users (id) on delete cascade,   -- null for automatic rows
  created_at  timestamptz not null default now(),
  constraint price_comps_manual_has_owner check (source <> 'manual' or added_by is not null)
);
create index if not exists price_comps_lookup_idx   on public.price_comps (card_key, grader, grade, sale_date desc);
create index if not exists price_comps_added_by_idx on public.price_comps (added_by, created_at desc) where added_by is not null;
create unique index if not exists price_comps_ebay_url_uq on public.price_comps (source_url) where source = 'ebay_sold';
-- The same person can't enter the exact same sale twice.
create unique index if not exists price_comps_manual_dupe_uq
  on public.price_comps (added_by, card_key, grader, grade, sale_price, sale_date) where source = 'manual';

-- ─── want_list: cards a user wants, by grader + grade range ──────────────────
create table if not exists public.want_list (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  card_key      text not null check (char_length(card_key) between 5 and 200
                                     and card_key ~ '^[0-9]{1,4}\|[a-z0-9 \-]*\|[a-z0-9\-]+\|[a-z0-9 \-]+$'),
  -- Plain uuid (no foreign key) so nothing is attached to the existing card_specs table.
  card_spec_id  uuid,
  -- Display + matching fields (name, set, number, variant as the user saw them).
  subject_name  text not null check (char_length(subject_name) between 1 and 80),
  year          integer check (year is null or year between 0 and 2100),
  brand_set     text not null default '' check (char_length(brand_set) <= 80),
  card_number   text not null check (char_length(card_number) between 1 and 20),
  variant       text not null default '' check (char_length(variant) <= 60),
  grader        text not null check (grader in ('PSA', 'BGS', 'SGC', 'CGC')),
  grade_min     numeric(3,1) not null check (grade_min between 0 and 10),
  grade_max     numeric(3,1) not null check (grade_max between 0 and 10),
  max_price     numeric(10,2) check (max_price is null or (max_price > 0 and max_price <= 10000000)),
  notes         text check (notes is null or char_length(notes) <= 500),
  created_at    timestamptz not null default now(),
  constraint want_list_grade_range check (grade_min <= grade_max),
  constraint want_list_user_card_uq unique (user_id, card_key, grader, grade_min, grade_max)
);
create index if not exists want_list_user_idx  on public.want_list (user_id, created_at desc);
create index if not exists want_list_match_idx on public.want_list (card_key, grader);

-- ─── alert_settings: per-user under-value % and email opt-out ────────────────
-- No row = defaults (10%, email on). Emails stay switched off app-wide until a
-- mailing address is configured (WANT_ALERT_EMAILS).
create table if not exists public.alert_settings (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  under_value_pct  numeric(4,1) not null default 10 check (under_value_pct between 0 and 90),
  email_alerts     boolean not null default true,
  unsubscribed_at  timestamptz,
  updated_at       timestamptz not null default now()
);

-- ─── want_alerts: in-app alert history (written by the server only) ──────────
create table if not exists public.want_alerts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  want_id        uuid not null references public.want_list (id) on delete cascade,
  listing_url    text not null check (listing_url ~ '^https://' and char_length(listing_url) <= 500),
  listing_title  text not null check (char_length(listing_title) <= 300),
  listing_price  numeric(10,2) not null check (listing_price > 0),
  threshold      numeric(10,2) not null,
  fair_value     numeric(10,2),
  confidence     text check (confidence in ('high', 'medium')),
  why_matched    jsonb not null,
  emailed_at     timestamptz,
  clicked_at     timestamptz,
  created_at     timestamptz not null default now(),
  constraint want_alerts_once unique (want_id, listing_url)
);
create index if not exists want_alerts_user_idx   on public.want_alerts (user_id, created_at desc);
create index if not exists want_alerts_digest_idx on public.want_alerts (user_id) where emailed_at is null;

-- ─── Row level security (on the four NEW tables only) ────────────────────────
alter table public.price_comps    enable row level security;
alter table public.want_list      enable row level security;
alter table public.alert_settings enable row level security;
alter table public.want_alerts    enable row level security;

do $$ begin
  -- price_comps: a signed-in user can read and delete ONLY their own manual sales.
  -- No insert policy: new sales go through the server (validation + rate limit).
  -- Nobody can read other people's rows through the API; pooled values are computed
  -- server-side and returned without any contributor information.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'price_comps' and policyname = 'price_comps: read own manual') then
    create policy "price_comps: read own manual" on public.price_comps
      for select to authenticated using (added_by = (select auth.uid()) and source = 'manual');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'price_comps' and policyname = 'price_comps: delete own manual') then
    create policy "price_comps: delete own manual" on public.price_comps
      for delete to authenticated using (added_by = (select auth.uid()) and source = 'manual');
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'want_list' and policyname = 'want_list: owner only') then
    create policy "want_list: owner only" on public.want_list
      for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'alert_settings' and policyname = 'alert_settings: owner only') then
    create policy "alert_settings: owner only" on public.alert_settings
      for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'want_alerts' and policyname = 'want_alerts: owner read') then
    create policy "want_alerts: owner read" on public.want_alerts
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;
-- want_alerts: no insert/update/delete policies → only the service role (cron) writes.
-- anon has no policies on any of the four tables → no access.
