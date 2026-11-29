-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault / VaultPulse — 001_initial_schema.sql
-- Tables, indexes, triggers, RLS, arbitrage view, fee-rule seed + demo market data
-- Run in Supabase SQL editor or with `supabase db push`.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;
-- pg_cron is optional (Dashboard → Database → Extensions → pg_cron). See bottom of file.

-- ─── profiles ────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  email              text,
  tier               text not null default 'free' check (tier in ('free', 'pro', 'flipper')),
  stripe_customer_id text unique,
  created_at         timestamptz not null default now()
);

-- ─── card_specs (canonical, shared across all users) ────────────────────────
create table if not exists public.card_specs (
  id             uuid primary key default gen_random_uuid(),
  category       text not null check (category in ('sports', 'tcg')),
  sport_or_game  text not null,
  year           int  not null default 0,
  brand_set      text not null default '',
  card_number    text not null default '',
  subject_name   text not null,
  variant        text not null default 'Base',
  grader         text not null check (grader in ('PSA', 'BGS', 'SGC', 'CGC')),
  grade          numeric(3,1) not null default 0,
  pop_count      int,          -- PSA Public API returns null; filled manually / by aggregator
  pop_higher     int,
  last_synced_at timestamptz,
  created_at     timestamptz not null default now(),
  constraint card_specs_canonical_key unique
    (category, sport_or_game, year, brand_set, card_number, variant, grader, grade)
);
create index if not exists card_specs_last_synced_idx on public.card_specs (last_synced_at nulls first);
create index if not exists card_specs_subject_idx on public.card_specs (lower(subject_name));

-- ─── user_slabs ──────────────────────────────────────────────────────────────
create table if not exists public.user_slabs (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  card_spec_id    uuid not null references public.card_specs (id) on delete restrict,
  cert_number     text not null,
  grader          text not null check (grader in ('PSA', 'BGS', 'SGC', 'CGC')),
  vault_location  text not null check (vault_location in ('psa_vault', 'courtyard', 'ebay_vault', 'fanatics', 'physical')),
  cost_basis      numeric(10,2) not null default 0 check (cost_basis >= 0),
  acquired_date   date,
  front_image_url text,
  back_image_url  text,
  notes           text,
  created_at      timestamptz not null default now(),
  constraint user_slabs_unique_cert unique (user_id, grader, cert_number)
);
create index if not exists user_slabs_user_idx on public.user_slabs (user_id);
create index if not exists user_slabs_spec_idx on public.user_slabs (card_spec_id);
create index if not exists user_slabs_cert_idx on public.user_slabs (grader, cert_number);

-- ─── market_quotes ───────────────────────────────────────────────────────────
create table if not exists public.market_quotes (
  id               uuid primary key default gen_random_uuid(),
  card_spec_id     uuid not null references public.card_specs (id) on delete cascade,
  source           text not null check (source in ('ebay_lowest_bin', 'ebay_median_comp', 'courtyard_buyback', 'psa_offer', 'fanatics_comp')),
  quote_type       text not null check (quote_type in ('buy_listing', 'comp', 'instant_buyback')),
  price            numeric(10,2) not null check (price >= 0),
  shipping_cost    numeric(10,2) not null default 0,
  listing_url      text,
  external_item_id text,
  recorded_at      timestamptz not null default now()
);
create index if not exists market_quotes_spec_time_idx on public.market_quotes (card_spec_id, recorded_at desc);
create index if not exists market_quotes_spec_source_idx on public.market_quotes (card_spec_id, source, recorded_at desc);

-- ─── vault_fee_rules ─────────────────────────────────────────────────────────
create table if not exists public.vault_fee_rules (
  vault_code           text primary key check (vault_code in ('psa_vault', 'courtyard', 'ebay_vault', 'fanatics', 'physical')),
  display_name         text not null,
  seller_fee_pct       numeric(5,4) not null,
  high_value_threshold numeric(10,2),
  high_value_fee_pct   numeric(5,4),
  flat_fee             numeric(6,2) not null default 0,
  shipping_deduction   numeric(6,2) not null default 0,
  withdrawal_fee       numeric(6,2) not null default 0
);

-- ─── watchlist_alerts ────────────────────────────────────────────────────────
create table if not exists public.watchlist_alerts (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  card_spec_id         uuid not null references public.card_specs (id) on delete cascade,
  target_max_buy_price numeric(10,2),
  min_arbitrage_spread numeric(10,2),
  is_active            boolean not null default true,
  last_triggered_at    timestamptz,
  created_at           timestamptz not null default now(),
  constraint watchlist_unique_spec unique (user_id, card_spec_id)
);
create index if not exists watchlist_user_idx on public.watchlist_alerts (user_id);
create index if not exists watchlist_active_spec_idx on public.watchlist_alerts (card_spec_id) where is_active;

-- ════════════════════════════════════════════════════════════════════════════
-- Functions & triggers
-- ════════════════════════════════════════════════════════════════════════════

-- Auto-create a profile when a user signs up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep user_slabs.grader in sync with the canonical spec
create or replace function public.sync_slab_grader()
returns trigger language plpgsql set search_path = public as $$
begin
  select cs.grader into new.grader from public.card_specs cs where cs.id = new.card_spec_id;
  return new;
end $$;

drop trigger if exists user_slabs_sync_grader on public.user_slabs;
create trigger user_slabs_sync_grader
  before insert or update of card_spec_id on public.user_slabs
  for each row execute function public.sync_slab_grader();

-- Defense-in-depth tier limits (app enforces the same rules first).
-- The service role (demo seeding, admin tooling) bypasses these.
create or replace function public.enforce_slab_tier_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_tier   text;
  v_count  int;
  v_vaults int;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  select tier into v_tier from public.profiles where id = new.user_id;
  if coalesce(v_tier, 'free') <> 'free' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select count(*) into v_count from public.user_slabs where user_id = new.user_id;
    if v_count >= 25 then
      raise exception 'FREE_TIER_SLAB_LIMIT: Free plan is limited to 25 slabs' using errcode = 'P0001';
    end if;
  end if;

  select count(distinct vault_location) into v_vaults
  from public.user_slabs
  where user_id = new.user_id and vault_location <> new.vault_location and id <> new.id;
  if v_vaults >= 2 then
    raise exception 'FREE_TIER_VAULT_LIMIT: Free plan supports 2 vault locations' using errcode = 'P0001';
  end if;

  return new;
end $$;

drop trigger if exists user_slabs_tier_limits on public.user_slabs;
create trigger user_slabs_tier_limits
  before insert or update of vault_location on public.user_slabs
  for each row execute function public.enforce_slab_tier_limits();

-- Net payout after a vault's fees (mirrors lib/services/fee-engine.ts)
create or replace function public.fn_net_payout(p_price numeric, p_vault text)
returns numeric language sql stable set search_path = public as $$
  select greatest(0, round(
    p_price
    - p_price * case
        when r.high_value_threshold is not null and p_price >= r.high_value_threshold
          then coalesce(r.high_value_fee_pct, r.seller_fee_pct)
        else r.seller_fee_pct
      end
    - r.flat_fee
    - r.shipping_deduction, 2))
  from public.vault_fee_rules r
  where r.vault_code = p_vault
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- arbitrage_opportunities VIEW
-- Latest 7-day quotes per source → cheapest all-in buy listing vs best net exit.
-- Exits to Courtyard / PSA / Fanatics subtract $12 insured inbound shipping
-- (ARBITRAGE_INBOUND_SHIPPING in lib/services/arbitrage-scanner.ts).
-- ════════════════════════════════════════════════════════════════════════════
create or replace view public.arbitrage_opportunities
with (security_invoker = true) as
with recent as (
  select distinct on (q.card_spec_id, q.source) q.*
  from public.market_quotes q
  where q.recorded_at > now() - interval '7 days'
  order by q.card_spec_id, q.source, q.recorded_at desc
),
buy as (
  select distinct on (r.card_spec_id)
    r.card_spec_id, r.price, r.shipping_cost,
    (r.price + r.shipping_cost) as buy_all_in,
    r.listing_url, r.external_item_id
  from recent r
  where r.quote_type = 'buy_listing'
  order by r.card_spec_id, (r.price + r.shipping_cost) asc
),
exits as (
  select
    r.card_spec_id, r.source, r.quote_type, r.price,
    case r.source
      when 'courtyard_buyback' then 'courtyard'
      when 'psa_offer'         then 'psa_vault'
      when 'fanatics_comp'     then 'fanatics'
      else 'ebay_vault'
    end as exit_vault
  from recent r
  where r.quote_type in ('instant_buyback', 'comp')
    -- Cross-platform only: never treat same-venue eBay median-ask as an exit.
    and r.source not in ('ebay_median_comp', 'ebay_lowest_bin')
),
exits_net as (
  select e.*,
    public.fn_net_payout(e.price, e.exit_vault)
      - case when e.exit_vault in ('ebay_vault', 'physical') then 0 else 12 end as net_exit
  from exits e
),
best_exit as (
  select distinct on (x.card_spec_id) x.*
  from exits_net x
  order by x.card_spec_id, x.net_exit desc
)
select
  cs.id            as card_spec_id,
  cs.category,
  cs.sport_or_game,
  cs.year,
  cs.brand_set,
  cs.card_number,
  cs.subject_name,
  cs.variant,
  cs.grader,
  cs.grade,
  b.price          as buy_price,
  b.shipping_cost  as buy_shipping,
  b.buy_all_in,
  b.listing_url,
  b.external_item_id,
  be.source        as exit_source,
  be.price         as exit_gross,
  be.exit_vault,
  be.net_exit,
  round(be.net_exit - b.buy_all_in, 2) as net_spread,
  round((be.net_exit - b.buy_all_in) / nullif(b.buy_all_in, 0) * 100, 2) as roi_pct,
  case
    when exists (select 1 from exits_net x where x.card_spec_id = cs.id
                 and x.quote_type = 'instant_buyback' and x.net_exit > b.buy_all_in) then 'high'
    when exists (select 1 from exits_net x where x.card_spec_id = cs.id
                 and x.quote_type = 'comp' and x.net_exit > b.buy_all_in) then 'medium'
    else 'low'
  end as confidence
from public.card_specs cs
join buy b        on b.card_spec_id = cs.id
join best_exit be on be.card_spec_id = cs.id
where be.net_exit - b.buy_all_in > 0;

-- ════════════════════════════════════════════════════════════════════════════
-- Row-Level Security
-- Shared tables (card_specs, market_quotes) are read-only for users; the server
-- writes them with the service role so quotes can't be spoofed.
-- ════════════════════════════════════════════════════════════════════════════
alter table public.profiles         enable row level security;
alter table public.card_specs       enable row level security;
alter table public.user_slabs       enable row level security;
alter table public.market_quotes    enable row level security;
alter table public.vault_fee_rules  enable row level security;
alter table public.watchlist_alerts enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = auth.uid());
-- No user UPDATE policy: tier / stripe_customer_id change only via the Stripe webhook (service role).

drop policy if exists "card_specs: read" on public.card_specs;
create policy "card_specs: read" on public.card_specs
  for select to authenticated using (true);

drop policy if exists "market_quotes: read" on public.market_quotes;
create policy "market_quotes: read" on public.market_quotes
  for select to authenticated using (true);

drop policy if exists "vault_fee_rules: read" on public.vault_fee_rules;
create policy "vault_fee_rules: read" on public.vault_fee_rules
  for select to anon, authenticated using (true);

drop policy if exists "user_slabs: own select" on public.user_slabs;
create policy "user_slabs: own select" on public.user_slabs
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "user_slabs: own insert" on public.user_slabs;
create policy "user_slabs: own insert" on public.user_slabs
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "user_slabs: own update" on public.user_slabs;
create policy "user_slabs: own update" on public.user_slabs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "user_slabs: own delete" on public.user_slabs;
create policy "user_slabs: own delete" on public.user_slabs
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "watchlist: own all" on public.watchlist_alerts;
create policy "watchlist: own all" on public.watchlist_alerts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.arbitrage_opportunities to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- Seed: vault fee rules
-- ════════════════════════════════════════════════════════════════════════════
insert into public.vault_fee_rules
  (vault_code, display_name, seller_fee_pct, high_value_threshold, high_value_fee_pct, flat_fee, shipping_deduction, withdrawal_fee)
values
  ('psa_vault',  'PSA Vault',        0.0800, 1000.00, 0.0600, 0.00,  0.00, 5.00),
  ('courtyard',  'Courtyard',        0.0500, null,    null,   0.00,  0.00, 0.00),
  ('ebay_vault', 'eBay Vault',       0.1235, 750.00,  0.0800, 0.00,  0.00, 0.00),
  ('fanatics',   'Fanatics Collect', 0.1000, 1000.00, 0.0800, 0.00,  0.00, 0.00),
  ('physical',   'Physical Safe',    0.1325, null,    null,   0.00, 15.00, 0.00)
on conflict (vault_code) do nothing;

-- ════════════════════════════════════════════════════════════════════════════
-- Demo card_specs + fake market quotes live in supabase/seed_demo.sql.
-- DO NOT run that file on production — it would pollute shared market data.
-- ════════════════════════════════════════════════════════════════════════════

-- ════════════════════════════════════════════════════════════════════════════
-- Optional: pg_cron + pg_net — hit the sync endpoint every 6 hours from Postgres
-- (use this instead of, or in addition to, vercel.json crons)
-- ════════════════════════════════════════════════════════════════════════════
-- create extension if not exists pg_net;
-- select cron.schedule(
--   'slabvault-sync-quotes', '17 */6 * * *',
--   $$ select net.http_get(
--        url     := 'https://YOUR-APP.vercel.app/api/cron/sync-quotes',
--        headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
--      ); $$
-- );
