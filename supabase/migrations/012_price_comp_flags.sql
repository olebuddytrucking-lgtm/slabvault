-- ─────────────────────────────────────────────────────────────────────────────
-- 012: price_comp_flags (ADD-ONLY: one new table, no DROP, no ALTER of existing tables)
-- Shared sales pool abuse brakes:
--   - "Report this sale" (reason user_report, reported_by = the reporter)
--   - auto-flag when a new sale is over 2x / under 0.5x the other collectors' median
--     (reason auto_out_of_range, reported_by null)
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
  constraint price_comp_flags_report_has_reporter check (reason <> 'user_report' or reported_by is not null)
);
create index if not exists price_comp_flags_created_idx on public.price_comp_flags (created_at desc);
create index if not exists price_comp_flags_reporter_idx on public.price_comp_flags (reported_by, created_at desc) where reported_by is not null;
-- One report per person per sale, one auto flag per sale.
create unique index if not exists price_comp_flags_report_uq on public.price_comp_flags (comp_id, reported_by) where reported_by is not null;
create unique index if not exists price_comp_flags_auto_uq on public.price_comp_flags (comp_id) where reason = 'auto_out_of_range';

alter table public.price_comp_flags enable row level security;
-- No policies: anon and signed-in users can't read or write it. The service role bypasses RLS.
revoke all on public.price_comp_flags from anon, authenticated;
