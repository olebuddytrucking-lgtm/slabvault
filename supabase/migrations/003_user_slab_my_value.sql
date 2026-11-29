-- 003: optional owner-entered value per slab (additive, nullable, safe to re-run).
-- Used as the portfolio value when no market quote exists yet (PSA / eBay not connected).
alter table public.user_slabs
  add column if not exists my_value numeric(10,2);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_slabs_my_value_nonneg') then
    alter table public.user_slabs add constraint user_slabs_my_value_nonneg check (my_value is null or my_value >= 0);
  end if;
end $$;

-- Ask PostgREST to pick up the new column right away.
notify pgrst, 'reload schema';
