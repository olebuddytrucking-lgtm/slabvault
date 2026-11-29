-- ════════════════════════════════════════════════════════════════════════════
-- OPTIONAL DEMO SEED — DO NOT RUN ON PRODUCTION
-- File: supabase/seed_demo.sql
--
-- Inserts 14 illustrative card_specs and 30 days of fake market_quotes
-- (mirrors lib/data/demo-seed.ts). This is only for local/staging exploration
-- of the arbitrage feed when you are not using the in-memory demo store.
--
-- Never run this file against a live Supabase project that real users share.
-- The app's "Load Demo Portfolio" button is also disabled whenever Supabase
-- is configured, so demo slabs cannot land in a production portfolio.
-- ════════════════════════════════════════════════════════════════════════════

with demo (n, id, category, sport_or_game, year, brand_set, card_number, subject_name, variant, grade,
           comp, bin, bin_ship, cy_buyback, psa_offer, fan_comp) as (
  values
  ( 1, '11111111-0000-4000-8000-000000000001'::uuid, 'sports', 'Basketball', 2023, 'Panini Prizm', '136', 'Victor Wembanyama', 'Silver Prizm', 10.0, 1450.00, 1595.00, 0.00, null::numeric, 1310.00, 1420.00),
  ( 2, '11111111-0000-4000-8000-000000000002'::uuid, 'sports', 'Football',   2017, 'Panini Prizm', '269', 'Patrick Mahomes II', 'Base', 10.0, 1180.00, 1299.00, 0.00, null, null, 1150.00),
  ( 3, '11111111-0000-4000-8000-000000000003'::uuid, 'sports', 'Baseball',   2018, 'Topps Update', 'US1', 'Shohei Ohtani', 'Base', 10.0, 420.00, 459.00, 4.99, null, null, null),
  ( 4, '11111111-0000-4000-8000-000000000004'::uuid, 'tcg',    'Pokemon',    2023, 'Pokemon SV 151', '199', 'Charizard ex', 'Special Illustration Rare', 10.0, 365.00, 255.00, 5.00, 330.00, null, null),
  ( 5, '11111111-0000-4000-8000-000000000005'::uuid, 'tcg',    'Pokemon',    2021, 'Pokemon Evolving Skies', '215', 'Umbreon VMAX', 'Alternate Art', 10.0, 2050.00, 1690.00, 0.00, 1820.00, null, null),
  ( 6, '11111111-0000-4000-8000-000000000006'::uuid, 'sports', 'Basketball', 2018, 'Panini Prizm', '280', 'Luka Doncic', 'Base', 10.0, 540.00, 589.00, 0.00, null, null, 525.00),
  ( 7, '11111111-0000-4000-8000-000000000007'::uuid, 'sports', 'Baseball',   2011, 'Topps Update', 'US175', 'Mike Trout', 'Base', 10.0, 950.00, 1025.00, 0.00, null, 880.00, null),
  ( 8, '11111111-0000-4000-8000-000000000008'::uuid, 'tcg',    'Pokemon',    2024, 'Pokemon Surging Sparks', '238', 'Pikachu ex', 'Special Illustration Rare', 10.0, 520.00, 380.00, 0.00, null, 440.00, null),
  ( 9, '11111111-0000-4000-8000-000000000009'::uuid, 'tcg',    'Pokemon',    2025, 'Pokemon Prismatic Evolutions', '161', 'Umbreon ex', 'Special Illustration Rare', 10.0, 1300.00, 1389.00, 0.00, 1180.00, null, null),
  (10, '11111111-0000-4000-8000-000000000010'::uuid, 'tcg',    'One Piece',  2022, 'One Piece Romance Dawn', 'OP01-120', 'Shanks', 'Alternate Art', 10.0, 350.00, 262.00, 4.00, 315.00, null, null),
  (11, '11111111-0000-4000-8000-000000000011'::uuid, 'sports', 'Football',   2020, 'Panini Prizm', '325', 'Justin Herbert', 'Base', 10.0, 190.00, 209.00, 4.50, null, null, 185.00),
  (12, '11111111-0000-4000-8000-000000000012'::uuid, 'tcg',    'Pokemon',    2023, 'Pokemon Crown Zenith', 'GG69', 'Giratina VSTAR', 'Galarian Gallery', 10.0, 240.00, 262.00, 0.00, 205.00, null, null),
  (13, '11111111-0000-4000-8000-000000000013'::uuid, 'sports', 'Basketball', 2003, 'Topps Chrome', '111', 'LeBron James', 'Base', 9.0, 2400.00, 1850.00, 15.00, null, null, 2350.00),
  (14, '11111111-0000-4000-8000-000000000014'::uuid, 'tcg',    'Pokemon',    1999, 'Pokemon Base Set', '4', 'Charizard', 'Holo Unlimited', 9.0, 1250.00, 1349.00, 0.00, null, null, null)
),
ins_specs as (
  insert into public.card_specs (id, category, sport_or_game, year, brand_set, card_number, subject_name, variant, grader, grade, last_synced_at)
  select id, category, sport_or_game, year, brand_set, card_number, subject_name, variant, 'PSA', grade, now() from demo
  on conflict do nothing
  returning id
),
comp_series as (
  insert into public.market_quotes (card_spec_id, source, quote_type, price, recorded_at)
  select d.id, 'ebay_median_comp', 'comp',
         round((d.comp::float8 * (1 + 0.05 * sin(g * 0.45 + d.n) - 0.05 * sin(d.n) + 0.0015 * g))::numeric, 2),
         now() - make_interval(days => g)
  from demo d
  join ins_specs s on s.id = d.id
  cross join generate_series(0, 29) as g
  returning 1
)
insert into public.market_quotes (card_spec_id, source, quote_type, price, shipping_cost, listing_url, external_item_id, recorded_at)
select d.id, 'ebay_lowest_bin', 'buy_listing', d.bin, d.bin_ship,
       'https://www.ebay.com/sch/i.html?_nkw=' || replace(d.year || ' ' || d.brand_set || ' ' || d.subject_name || ' PSA ' || d.grade::int, ' ', '+'),
       'demo-' || d.n, now()
from demo d join ins_specs s on s.id = d.id
union all
select d.id, 'courtyard_buyback', 'instant_buyback', d.cy_buyback, 0, 'https://courtyard.io', null, now()
from demo d join ins_specs s on s.id = d.id where d.cy_buyback is not null
union all
select d.id, 'psa_offer', 'instant_buyback', d.psa_offer, 0, 'https://www.psacard.com/vault', null, now()
from demo d join ins_specs s on s.id = d.id where d.psa_offer is not null
union all
select d.id, 'fanatics_comp', 'comp', d.fan_comp, 0, 'https://www.fanaticscollect.com', null, now()
from demo d join ins_specs s on s.id = d.id where d.fan_comp is not null;

