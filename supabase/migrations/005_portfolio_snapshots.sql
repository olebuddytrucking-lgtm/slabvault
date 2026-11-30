-- 005: daily portfolio value snapshots (ADD-ONLY: creates one new table; touches no existing table).
-- Safe to re-run. Written by the daily cron (/api/cron/portfolio-snapshots) with the service role.
-- Users can only read their own rows. Nothing here changes user_slabs, card_specs or any other table.

create table if not exists public.portfolio_snapshots (
  user_id        uuid          not null references auth.users (id) on delete cascade,
  snapshot_date  date          not null,
  total_value    numeric(12,2) not null default 0 check (total_value >= 0),
  total_cost     numeric(12,2) not null default 0 check (total_cost >= 0),
  slab_count     integer       not null default 0 check (slab_count >= 0),
  -- { "psa_vault": 1234.50, "physical": 99.00, ... } gross value per vault location
  by_vault       jsonb         not null default '{}'::jsonb,
  created_at     timestamptz   not null default now(),
  primary key (user_id, snapshot_date)
);

create index if not exists portfolio_snapshots_date_idx on public.portfolio_snapshots (snapshot_date);

-- Row level security on the NEW table only.
alter table public.portfolio_snapshots enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'portfolio_snapshots' and policyname = 'portfolio_snapshots: read own'
  ) then
    create policy "portfolio_snapshots: read own" on public.portfolio_snapshots
      for select using (auth.uid() = user_id);
  end if;
end $$;

-- Writes come only from the service role (cron); no insert/update/delete policy for users.

notify pgrst, 'reload schema';
