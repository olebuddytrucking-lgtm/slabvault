-- ─────────────────────────────────────────────────────────────────────────────
-- 014: shared-sales-pool reports, admin review and audit log
--      (ADD-ONLY: 3 new tables, 6 new functions, 2 new triggers on the new flags table.
--       No DROP, no TRUNCATE, no DELETE/UPDATE of existing data, and no ALTER of any existing
--       table or column. The only ALTER statements enable row level security on the new tables.)
--
-- What it adds
--   price_comp_flags       "Report this sale" rows (reason user_report) and automatic out-of-range flags
--                          (reason auto_out_of_range, reported_by null).
--                          - ONE report per user per sale: a real UNIQUE constraint (comp_id, reported_by).
--                          - `counted` = the report came from a TRUSTED reporter: an account at least 14 days
--                            old (auth.users.created_at, which users can't edit) that has added at least one slab
--                            or manual sale.
--                            The database decides it (trigger below); callers cannot set it.
--                            Only counted reports can hide a sale. Others are kept for admin review.
--                          - No self-reports and a limit of 10 reports per account in any rolling 24 hours are
--                            enforced in the trigger below as well as in the API.
--   price_comp_review      An admin's decision on a sale: 'restored' (put back; later reports don't hide it
--                          again) or 'removed' (hidden for good). decision_source is 'admin' or 'auto'
--                          (auto = restored by the 14-day rule). The sale row itself is never deleted.
--   price_comp_review_log  Audit log: when a sale was auto-hidden (3 different trusted reporters), when an admin
--                          restored/removed it, and when it was restored automatically after 14 days without a
--                          review, with a timestamp and a reason. Also remembers when the admin email about a
--                          hide went out. No foreign key on comp_id on purpose: the log outlives a deleted sale.
--
-- Auto-hide rule (computed, not stored): a sale is hidden when it has 3 counted reports from 3 different users and
-- no review row. The "hidden" log row is written by the trigger at the moment the 3rd counted report arrives.
--
-- Access (same approach as 011: RLS on every new table, nothing for anon, no client writes)
--   * anon: no access at all.
--   * signed-in users: no direct access to any of the three tables, so the reports table can't be read by other
--     users. A reporter doesn't need to read their own reports (the app shows a confirmation, nothing else).
--   * All reads and writes go through the server with the service role (which bypasses RLS), and the admin pages
--     check the admin on the server before they ask for anything.
--   * The 6 functions are executable by the service role only (the two trigger functions by no one: triggers don't need it).
--
-- Cleanup: rows in price_comp_flags go away with the sale (comp_id cascade) and with the reporter's account
-- (reported_by cascade), so account deletion needs no extra step. Review/log rows keep decided_by/admin_id as null
-- if that admin account is deleted.
--
-- APPLIED to the shared Supabase project as slabvault_014_price_comp_flags (verified Dec 5, 2026: RLS on, triggers and functions present). If it is ever missing, the report button says "Reporting isn't switched on yet", auto-flags are skipped and
-- values still compute normally. Needs migration 010 (price_comps) and the existing user_slabs table (and Supabase auth.users).
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Reports and automatic flags ----------------------------------------------
create table if not exists public.price_comp_flags (
  id           uuid primary key default gen_random_uuid(),
  comp_id      uuid not null references public.price_comps (id) on delete cascade,
  reason       text not null check (reason in ('user_report', 'auto_out_of_range')),
  reported_by  uuid references auth.users (id) on delete cascade,   -- null for automatic flags
  note         text check (note is null or char_length(note) <= 300),
  counted      boolean not null default false,                      -- set by the trigger; true = trusted reporter
  created_at   timestamptz not null default now(),
  constraint price_comp_flags_report_has_reporter check (reason <> 'user_report' or reported_by is not null),
  -- One report per user per sale. (Automatic flags have reported_by null, which a unique constraint treats as distinct.)
  constraint price_comp_flags_one_report_per_user unique (comp_id, reported_by)
);
create index if not exists price_comp_flags_created_idx  on public.price_comp_flags (created_at desc);
create index if not exists price_comp_flags_reporter_idx on public.price_comp_flags (reported_by, created_at desc) where reported_by is not null;
create index if not exists price_comp_flags_comp_idx     on public.price_comp_flags (comp_id) where counted;
-- One automatic flag per sale.
create unique index if not exists price_comp_flags_auto_uq on public.price_comp_flags (comp_id) where reason = 'auto_out_of_range';

-- 2. Admin decisions ------------------------------------------------------------
create table if not exists public.price_comp_review (
  comp_id          uuid primary key references public.price_comps (id) on delete cascade,
  status           text not null check (status in ('restored', 'removed')),
  decision_source  text not null default 'admin' check (decision_source in ('admin', 'auto')),
  decided_by       uuid references auth.users (id) on delete set null,   -- null for automatic restores
  decided_at       timestamptz not null default now()
);

-- 3. Audit log ------------------------------------------------------------------
create table if not exists public.price_comp_review_log (
  id           uuid primary key default gen_random_uuid(),
  comp_id      uuid not null,                                            -- no FK: the log outlives a deleted sale
  action       text not null check (action in ('hidden', 'restored', 'removed', 'auto_restored')),
  actor        text not null check (actor in ('system', 'admin')),
  admin_id     uuid references auth.users (id) on delete set null,
  reason       text not null,
  details      jsonb not null default '{}'::jsonb,
  notified_at  timestamptz,                                              -- 'hidden' rows: when the admin email was sent
  notify_error text,                                                     -- 'hidden' rows: last email problem, if any
  created_at   timestamptz not null default now()
);
create index if not exists price_comp_review_log_comp_idx    on public.price_comp_review_log (comp_id, created_at desc);
create index if not exists price_comp_review_log_created_idx on public.price_comp_review_log (created_at desc);
-- One "hidden" row per sale: the admin email can only be queued once per sale.
create unique index if not exists price_comp_review_log_hidden_uq on public.price_comp_review_log (comp_id) where action = 'hidden';
-- Hide notices still waiting for an email (the daily job retries these).
create index if not exists price_comp_review_log_unnotified_idx on public.price_comp_review_log (created_at) where action = 'hidden' and notified_at is null;

-- 4. Row level security: on for every new table, nothing for anon or signed-in users ------------
alter table public.price_comp_flags      enable row level security;
alter table public.price_comp_review     enable row level security;
alter table public.price_comp_review_log enable row level security;

revoke all on public.price_comp_flags, public.price_comp_review, public.price_comp_review_log from anon;
revoke all on public.price_comp_flags, public.price_comp_review, public.price_comp_review_log from authenticated;
-- No policies are created: with RLS on and no policy, only the service role (which bypasses RLS) can read or write.

-- 5. Report rules in the database --------------------------------------------------
-- Before a report is saved: no reporting your own sale, at most 10 reports per account per rolling 24 hours,
-- and `counted` is worked out here (14+ day old account with at least one slab or manual sale added).
-- Account age comes from auth.users.created_at (a signed-in user can't change it), so this function is SECURITY
-- DEFINER to be able to read it; nobody can call it directly (see the revokes at the end).
-- Keep the numbers in sync with config/pricing-pool.ts (MAX_REPORTS_PER_DAY, MIN_ACCOUNT_AGE_DAYS).
create or replace function public.price_comp_flag_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reason = 'user_report' then
    -- Serialize one reporter's inserts so two parallel requests can't both slip under the daily limit.
    perform pg_advisory_xact_lock(hashtextextended(new.reported_by::text, 0));
    -- Serialize reports on one sale, so the 2nd and 3rd report arriving together can't both count n = 2 and skip
    -- the 'hidden' log row (no email, no 14-day auto-restore). The lock is held until this transaction ends.
    perform pg_advisory_xact_lock(hashtextextended('comp:' || new.comp_id::text, 0));

    if exists (select 1 from public.price_comps c where c.id = new.comp_id and c.added_by = new.reported_by) then
      raise exception using errcode = 'P0001', message = 'self_report';
    end if;

    if (select count(*) from public.price_comp_flags f
         where f.reported_by = new.reported_by and f.reason = 'user_report' and f.created_at > now() - interval '24 hours') >= 10 then
      raise exception using errcode = 'P0001', message = 'daily_report_limit';
    end if;

    new.counted := exists (select 1 from auth.users u where u.id = new.reported_by and u.created_at <= now() - interval '14 days')
      and (exists (select 1 from public.user_slabs s where s.user_id = new.reported_by)
           or exists (select 1 from public.price_comps c where c.added_by = new.reported_by and c.source = 'manual'));
  else
    new.counted := false;   -- automatic flags never count toward hiding
  end if;
  return new;
end;
$$;

-- After a report is saved: when it is the one that makes 3 different trusted reporters, and nobody has reviewed the
-- sale, write the "hidden" audit row. (The unique index above makes this happen once per sale.)
create or replace function public.price_comp_flag_after_insert()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  if new.reason = 'user_report' and new.counted then
    select count(distinct f.reported_by) into n from public.price_comp_flags f where f.comp_id = new.comp_id and f.counted;
    if n >= 3 and not exists (select 1 from public.price_comp_review r where r.comp_id = new.comp_id) then
      insert into public.price_comp_review_log (comp_id, action, actor, reason, details)
      values (new.comp_id, 'hidden', 'system', n || ' different trusted reporters reported this sale', jsonb_build_object('counted_reports', n))
      on conflict do nothing;
    end if;
  end if;
  return new;
end;
$$;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'price_comp_flags_guard' and tgrelid = 'public.price_comp_flags'::regclass) then
    create trigger price_comp_flags_guard before insert on public.price_comp_flags
      for each row execute function public.price_comp_flag_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'price_comp_flags_after_insert' and tgrelid = 'public.price_comp_flags'::regclass) then
    create trigger price_comp_flags_after_insert after insert on public.price_comp_flags
      for each row execute function public.price_comp_flag_after_insert();
  end if;
end $$;

-- 6. Admin decision and automatic restore (each one atomic: decision + audit row together) ------
-- Admin restore/remove. Called by the server only after it has checked the admin.
create or replace function public.price_comp_admin_decide(p_comp_id uuid, p_status text, p_admin_id uuid)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if p_status not in ('restored', 'removed') then
    raise exception using errcode = 'P0001', message = 'bad_status';
  end if;
  insert into public.price_comp_review (comp_id, status, decision_source, decided_by, decided_at)
  values (p_comp_id, p_status, 'admin', p_admin_id, now())
  on conflict (comp_id) do update
    set status = excluded.status, decision_source = 'admin', decided_by = excluded.decided_by, decided_at = excluded.decided_at;
  insert into public.price_comp_review_log (comp_id, action, actor, admin_id, reason)
  values (p_comp_id, p_status, 'admin', p_admin_id, case p_status when 'restored' then 'Admin restored the sale' else 'Admin removed the sale' end);
end;
$$;

-- Restore every hidden sale that has gone p_days days without a review. Run daily by /api/cron/review-hidden-sales.
create or replace function public.price_comp_auto_restore(p_days integer default 14)
returns table (restored_comp_id uuid, hidden_since timestamptz)
language plpgsql
set search_path = public, pg_temp
as $$
begin
  return query
  with due as (
    select l.comp_id as cid, l.created_at as hid
    from public.price_comp_review_log l
    where l.action = 'hidden'
      and l.created_at <= now() - make_interval(days => p_days)
      and exists (select 1 from public.price_comps c where c.id = l.comp_id)
      and not exists (select 1 from public.price_comp_review r where r.comp_id = l.comp_id)
  ),
  restored as (
    insert into public.price_comp_review (comp_id, status, decision_source, decided_by)
    select d.cid, 'restored', 'auto', null from due d
    on conflict (comp_id) do nothing
    returning comp_id
  ),
  logged as (
    insert into public.price_comp_review_log (comp_id, action, actor, reason, details)
    select r.comp_id, 'auto_restored', 'system',
           'No admin review within ' || p_days || ' days; restored automatically',
           jsonb_build_object('hidden_at', d.hid, 'days', p_days)
    from restored r join due d on d.cid = r.comp_id
    returning comp_id
  )
  select r.comp_id, d.hid from restored r join due d on d.cid = r.comp_id;
end;
$$;

-- Safety net for the daily job: any sale with 3 or more counted reports from different users, no review row and no
-- 'hidden' log row (for example if a race ever slipped past the lock) gets the 'hidden' row now, so the admin email
-- goes out and the 14-day auto-restore applies. The 14 days run from this moment.
create or replace function public.price_comp_backfill_hidden()
returns table (backfilled_comp_id uuid, counted_reports integer)
language plpgsql
set search_path = public, pg_temp
as $$
begin
  return query
  with qualifying as (
    select f.comp_id as cid, count(distinct f.reported_by)::integer as n
    from public.price_comp_flags f
    where f.counted and f.reason = 'user_report'
    group by f.comp_id
    having count(distinct f.reported_by) >= 3
  ),
  missing as (
    select q.cid, q.n from qualifying q
    where exists (select 1 from public.price_comps c where c.id = q.cid)
      and not exists (select 1 from public.price_comp_review r where r.comp_id = q.cid)
      and not exists (select 1 from public.price_comp_review_log l where l.comp_id = q.cid and l.action = 'hidden')
  ),
  added as (
    insert into public.price_comp_review_log (comp_id, action, actor, reason, details)
    select m.cid, 'hidden', 'system', m.n || ' different trusted reporters reported this sale (found by the daily check)',
           jsonb_build_object('counted_reports', m.n, 'backfilled', true)
    from missing m
    on conflict do nothing
    returning comp_id
  )
  select m.cid, m.n from missing m join added a on a.comp_id = m.cid;
end;
$$;

-- Which of these accounts are at least p_days days old, by auth.users.created_at. Used to decide whose sales count
-- toward shared values. SECURITY DEFINER because auth.users isn't readable through the normal API.
create or replace function public.price_comp_old_enough_accounts(p_ids uuid[], p_days integer default 14)
returns table (account_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.id from auth.users u where u.id = any (p_ids) and u.created_at <= now() - make_interval(days => p_days);
$$;

-- Functions: service role only (revoked from everyone else, including the default PUBLIC grant).
revoke all on function public.price_comp_flag_guard()                       from public, anon, authenticated;
revoke all on function public.price_comp_flag_after_insert()                from public, anon, authenticated;
revoke all on function public.price_comp_admin_decide(uuid, text, uuid)     from public, anon, authenticated;
revoke all on function public.price_comp_auto_restore(integer)              from public, anon, authenticated;
revoke all on function public.price_comp_backfill_hidden()                  from public, anon, authenticated;
revoke all on function public.price_comp_old_enough_accounts(uuid[], integer) from public, anon, authenticated;
grant execute on function public.price_comp_admin_decide(uuid, text, uuid)  to service_role;
grant execute on function public.price_comp_auto_restore(integer)           to service_role;
grant execute on function public.price_comp_backfill_hidden()               to service_role;
grant execute on function public.price_comp_old_enough_accounts(uuid[], integer) to service_role;
