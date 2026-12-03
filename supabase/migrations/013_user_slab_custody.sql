-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 013_user_slab_custody.sql  (ADD-ONLY)
-- Two NEW tables for tracking-only vault locations (Power Packs, Trove,
-- Stadium Vault, The Collectibles, Other) and optional per-user fee overrides.
--
-- It never drops or alters user_slabs, vault_fee_rules, or any other existing
-- table. (The only ALTER statements below enable RLS on the two NEW tables.)
-- Safe to re-run.
--
-- DO NOT APPLY to the shared production database until this branch is merged
-- and Trever says to. The public homepage and /calculator do not need these
-- tables. Logged-in add/edit of the new locations does.
--
-- user_slabs.vault_location stays limited to the original five codes. This
-- table is the source of truth for the display location. The old column gets
-- a compatibility fallback only (see lib/custody.ts):
--   Power Packs / Trove → psa_vault
--   The Collectibles → psa_vault or fanatics if the user picked one, else physical
--   Stadium Vault / Other → physical (UI must treat fees as unknown)
-- ════════════════════════════════════════════════════════════════════════════

-- ─── user_slab_custody: one optional row per slab ────────────────────────────
create table if not exists public.user_slab_custody (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references auth.users (id) on delete cascade,
  user_slab_id            uuid not null references public.user_slabs (id) on delete cascade,
  platform_code           text not null check (platform_code in (
                            'psa_vault', 'courtyard', 'ebay_vault', 'fanatics', 'physical',
                            'power_packs', 'trove', 'stadium_vault', 'the_collectibles', 'other'
                          )),
  custom_name             text check (custom_name is null or char_length(btrim(custom_name)) between 1 and 80),
  underlying_vault_code   text check (underlying_vault_code is null or underlying_vault_code in (
                            'psa_vault', 'courtyard', 'ebay_vault', 'fanatics', 'physical'
                          )),
  fees_known              boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint user_slab_custody_one_per_slab unique (user_slab_id),
  constraint user_slab_custody_other_name check (
    (platform_code = 'other' and custom_name is not null)
    or (platform_code <> 'other' and custom_name is null)
  ),
  constraint user_slab_custody_underlying check (
    underlying_vault_code is null
    or (platform_code = 'the_collectibles' and underlying_vault_code in ('psa_vault', 'fanatics'))
    or (platform_code = 'trove' and underlying_vault_code = 'psa_vault')
  )
);
create index if not exists user_slab_custody_user_idx on public.user_slab_custody (user_id);

-- ─── user_custody_fee_overrides: "enter your own" fees, per user + location ─
create table if not exists public.user_custody_fee_overrides (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  platform_code        text not null check (platform_code in (
                         'psa_vault', 'courtyard', 'ebay_vault', 'fanatics', 'physical',
                         'power_packs', 'trove', 'stadium_vault', 'the_collectibles', 'other'
                       )),
  custom_name          text check (custom_name is null or char_length(btrim(custom_name)) between 1 and 80),
  seller_fee_pct       numeric(6,4) check (seller_fee_pct is null or (seller_fee_pct >= 0 and seller_fee_pct <= 1)),
  flat_fee             numeric(8,2) check (flat_fee is null or flat_fee >= 0),
  shipping_deduction   numeric(8,2) check (shipping_deduction is null or shipping_deduction >= 0),
  withdrawal_fee       numeric(8,2) check (withdrawal_fee is null or withdrawal_fee >= 0),
  notes                text check (notes is null or char_length(notes) <= 500),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index if not exists user_custody_fee_overrides_uniq
  on public.user_custody_fee_overrides (user_id, platform_code, coalesce(custom_name, ''));
create index if not exists user_custody_fee_overrides_user_idx on public.user_custody_fee_overrides (user_id);

-- ─── Row level security: the owning user can select, insert, update, delete ─
alter table public.user_slab_custody enable row level security;
alter table public.user_custody_fee_overrides enable row level security;

drop policy if exists "user_slab_custody: own select" on public.user_slab_custody;
create policy "user_slab_custody: own select" on public.user_slab_custody
  for select using (auth.uid() = user_id);

drop policy if exists "user_slab_custody: own insert" on public.user_slab_custody;
create policy "user_slab_custody: own insert" on public.user_slab_custody
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.user_slabs s where s.id = user_slab_id and s.user_id = auth.uid())
  );

drop policy if exists "user_slab_custody: own update" on public.user_slab_custody;
create policy "user_slab_custody: own update" on public.user_slab_custody
  for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.user_slabs s where s.id = user_slab_id and s.user_id = auth.uid())
  );

drop policy if exists "user_slab_custody: own delete" on public.user_slab_custody;
create policy "user_slab_custody: own delete" on public.user_slab_custody
  for delete using (auth.uid() = user_id);

drop policy if exists "user_custody_fee_overrides: own select" on public.user_custody_fee_overrides;
create policy "user_custody_fee_overrides: own select" on public.user_custody_fee_overrides
  for select using (auth.uid() = user_id);

drop policy if exists "user_custody_fee_overrides: own insert" on public.user_custody_fee_overrides;
create policy "user_custody_fee_overrides: own insert" on public.user_custody_fee_overrides
  for insert with check (auth.uid() = user_id);

drop policy if exists "user_custody_fee_overrides: own update" on public.user_custody_fee_overrides;
create policy "user_custody_fee_overrides: own update" on public.user_custody_fee_overrides
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "user_custody_fee_overrides: own delete" on public.user_custody_fee_overrides;
create policy "user_custody_fee_overrides: own delete" on public.user_custody_fee_overrides
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.user_slab_custody to authenticated;
grant select, insert, update, delete on public.user_custody_fee_overrides to authenticated;
