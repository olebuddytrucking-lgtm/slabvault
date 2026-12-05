-- ─────────────────────────────────────────────────────────────────────────────
-- 014: price_comp_flags + price_comp_review (ADD-ONLY: two new tables, no DROP, no ALTER of existing tables)
-- Shared sales pool abuse brakes:
--   - "Report this sale" (reason user_report, reported_by = the reporter)
--     One report per user per sale: a real UNIQUE constraint (comp_id, reported_by).
--   - auto-flag when a new sale is over 2x / under 0.5x the other collectors' median
--     (reason auto_out_of_range, reported_by null; one per sale; does not count toward auto-hide)
--   - auto-hide: a sale reported by REPORTS_TO_HIDE (3, config/pricing-pool.ts) DIFFERENT users is hidden from
--     every value. That is computed from the rows here, so nothing is stored for it.
--   - price_comp_review: an admin's decision on a sale ('restored' puts it back and later reports don't hide it
--     again; 'removed' keeps it hidden for good). The sale itself is never deleted.
-- The daily limit per account (10 in any rolling 24 hours) and the no-self-report rule are checked by the API.
-- Read and written ONLY by the server with the service role (no client policies), listed
-- for the owner on /admin/sales. Rows go away with the sale (comp_id cascade) and with the
-- reporter's account (reported_by cascade), so account deletion needs no extra step.
-- NOT APPLIED. Until it runs, the report button says "Reporting isn't switched on yet",
-- auto-flags are skipped, and values still compute normally.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.price_comp_flags (
  id           uuid primary key default gen_random_uuid(),
  comp_id      uuid not null references public.price_comps (id) on delete cascade,
  reason       text not null check (reason in ('user_report', 'auto_out_of_range')),
  reported_by  uuid references auth.users (id) on delete cascade,   -- null for auto flags
  note         text check (note is null or char_length(note) <= 300),
  created_at   timestamptz not null default now(),
  constraint price_comp_flags_report_has_reporter check (reason <> 'user_report' or reported_by is not null),
  -- One report per user per sale. (Auto flags have reported_by null, which a unique constraint treats as distinct.)
  constraint price_comp_flags_one_report_per_user unique (comp_id, reported_by)
);
create index if not exists price_comp_flags_created_idx on public.price_comp_flags (created_at desc);
create index if not exists price_comp_flags_reporter_idx on public.price_comp_flags (reported_by, created_at desc) where reported_by is not null;
create index if not exists price_comp_flags_comp_idx on public.price_comp_flags (comp_id);
-- One auto flag per sale.
create unique index if not exists price_comp_flags_auto_uq on public.price_comp_flags (comp_id) where reason = 'auto_out_of_range';

alter table public.price_comp_flags enable row level security;
-- No policies: anon and signed-in users can't read or write it. The service role bypasses RLS.
revoke all on public.price_comp_flags from anon, authenticated;

-- Admin decisions. Written only by the server (service role) from /admin/sales.
create table if not exists public.price_comp_review (
  comp_id     uuid primary key references public.price_comps (id) on delete cascade,
  status      text not null check (status in ('restored', 'removed')),
  decided_by  uuid references auth.users (id) on delete set null,
  decided_at  timestamptz not null default now()
);
alter table public.price_comp_review enable row level security;
revoke all on public.price_comp_review from anon, authenticated;
