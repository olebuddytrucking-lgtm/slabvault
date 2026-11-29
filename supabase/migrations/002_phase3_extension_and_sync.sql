-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 002_phase3_extension_and_sync.sql
-- Chrome extension tokens, cron idempotency locks (sync_in_progress + job lock)
-- Safe to re-run.
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Extension tokens (only a SHA-256 hash is stored) ───────────────────────
create table if not exists public.extension_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  token_hash   text not null unique,
  token_hint   text not null,              -- last 4 chars, for the UI
  label        text not null default 'Chrome extension',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
create index if not exists extension_tokens_user_idx on public.extension_tokens (user_id);

alter table public.extension_tokens enable row level security;
drop policy if exists "extension_tokens: read own" on public.extension_tokens;
create policy "extension_tokens: read own" on public.extension_tokens
  for select to authenticated using (user_id = auth.uid());
-- Inserts / revokes / lookups go through the server with the service role.

-- ─── Per-row claim lock for the price-sync cron ─────────────────────────────
alter table public.card_specs add column if not exists sync_in_progress timestamptz;
create index if not exists card_specs_sync_queue_idx
  on public.card_specs (last_synced_at asc nulls first) where sync_in_progress is null;

/**
 * Atomically claims up to p_limit stale specs (oldest first) so overlapping cron
 * runs never process the same card. Claims older than p_lock_ttl_seconds are
 * considered abandoned (crashed run) and can be re-claimed.
 */
create or replace function public.claim_stale_card_specs(
  p_stale_before timestamptz,
  p_limit int,
  p_lock_ttl_seconds int default 600
)
returns setof public.card_specs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select cs.id
    from public.card_specs cs
    where (cs.last_synced_at is null or cs.last_synced_at < p_stale_before)
      and (cs.sync_in_progress is null or cs.sync_in_progress < now() - make_interval(secs => p_lock_ttl_seconds))
    order by cs.last_synced_at asc nulls first
    limit greatest(p_limit, 0)
    for update skip locked
  )
  update public.card_specs cs
     set sync_in_progress = now()
    from candidates c
   where cs.id = c.id
  returning cs.*;
end $$;

-- ─── Whole-job lock (one cron run at a time) ────────────────────────────────
create table if not exists public.job_locks (
  name         text primary key,
  locked_until timestamptz not null,
  locked_by    text not null,
  updated_at   timestamptz not null default now()
);
alter table public.job_locks enable row level security; -- service role only

create or replace function public.acquire_job_lock(p_name text, p_owner text, p_ttl_seconds int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_ok boolean;
begin
  insert into public.job_locks as jl (name, locked_until, locked_by, updated_at)
  values (p_name, now() + make_interval(secs => p_ttl_seconds), p_owner, now())
  on conflict (name) do update
    set locked_until = excluded.locked_until, locked_by = excluded.locked_by, updated_at = now()
    where jl.locked_until < now()
  returning true into v_ok;
  return coalesce(v_ok, false);
end $$;

create or replace function public.release_job_lock(p_name text, p_owner text)
returns void
language sql security definer set search_path = public as $$
  update public.job_locks set locked_until = now(), updated_at = now()
  where name = p_name and locked_by = p_owner;
$$;

revoke all on function public.claim_stale_card_specs(timestamptz, int, int) from public, anon, authenticated;
revoke all on function public.acquire_job_lock(text, text, int) from public, anon, authenticated;
revoke all on function public.release_job_lock(text, text) from public, anon, authenticated;
grant execute on function public.claim_stale_card_specs(timestamptz, int, int) to service_role;
grant execute on function public.acquire_job_lock(text, text, int) to service_role;
grant execute on function public.release_job_lock(text, text) to service_role;
