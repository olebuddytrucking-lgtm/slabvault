-- ════════════════════════════════════════════════════════════════════════════
-- SlabVault — 008_your_safe_display_name.sql  (ADD-ONLY)
-- Renames the physical vault's display label to "Your safe". It only updates
-- display_name on vault_fee_rules; it never drops or alters the table shape.
-- Safe to re-run. Do not apply to the shared remote database until this
-- branch is merged, so production UI does not change early.
-- ════════════════════════════════════════════════════════════════════════════

update public.vault_fee_rules
set display_name = 'Your safe'
where vault_code = 'physical'
  and display_name is distinct from 'Your safe';
