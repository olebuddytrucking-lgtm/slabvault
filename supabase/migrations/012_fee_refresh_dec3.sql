-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 012_fee_refresh_dec3.sql  (ADD-ONLY, DATA ONLY)
-- Keeps the vault_fee_rules ROWS in step with config/fees.ts after the
-- 2026-12-03 fee refresh. It only UPDATEs values in existing rows; it never
-- drops or alters the table shape. Safe to re-run.
--
-- DO NOT APPLY to the shared remote database until this branch is merged, so
-- production does not change early. The public site (homepage + /calculator)
-- reads config/fees.ts, not these rows; only the logged-in dashboard reads them.
--
--   courtyard : 0% marketplace fee (was 5%).
--               Courtyard's "not accepting new cards" status lives in config/fees.ts
--               (acceptingNewCards), not in this table.
--   fanatics  : 6% Buy Now fee when listed under 120% of market value (was 10% / 8% at $1,000).
--               The fee at or above 120% is not published, so no second band is stored.
--               The 3% / 1% retrieval fee (withdrawal_fee_pct) lives in config/fees.ts.
--   psa_vault : NOT changed (sources disagree; labeled "Estimate, verify with PSA").
--   ebay_vault, physical: NOT changed.
-- ════════════════════════════════════════════════════════════════════════════

update public.vault_fee_rules
set seller_fee_pct = 0.0000,
    high_value_threshold = null,
    high_value_fee_pct = null
where vault_code = 'courtyard';

update public.vault_fee_rules
set seller_fee_pct = 0.0600,
    high_value_threshold = null,
    high_value_fee_pct = null
where vault_code = 'fanatics';
