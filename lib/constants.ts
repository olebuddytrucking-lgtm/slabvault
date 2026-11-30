import type { QuoteSource, Tier, TierLimits, VaultCode, VaultFeeRule } from "@/types/database";

export const VAULT_LABELS: Record<VaultCode, string> = {
  psa_vault: "PSA Vault",
  courtyard: "Courtyard",
  ebay_vault: "eBay Vault",
  fanatics: "Fanatics Collect",
  physical: "Physical Safe",
};

export const VAULT_COLORS: Record<VaultCode, string> = {
  psa_vault: "#f59e0b",
  courtyard: "#10b981",
  ebay_vault: "#3b82f6",
  fanatics: "#a855f7",
  physical: "#64748b",
};

export const CATEGORY_LABELS = { sports: "Sports", tcg: "TCG" } as const;
export const CATEGORY_COLORS = { sports: "#38bdf8", tcg: "#f472b6" } as const;

export const QUOTE_SOURCE_LABELS: Record<QuoteSource, string> = {
  ebay_lowest_bin: "eBay lowest BIN",
  ebay_median_comp: "eBay median",
  courtyard_buyback: "Courtyard buyback",
  psa_offer: "PSA Vault offer",
  fanatics_comp: "Fanatics comp",
};

/** Which vault's fee schedule applies when exiting through a given quote source. */
export const SOURCE_EXIT_VAULT: Record<QuoteSource, VaultCode> = {
  ebay_lowest_bin: "ebay_vault",
  ebay_median_comp: "ebay_vault",
  courtyard_buyback: "courtyard",
  psa_offer: "psa_vault",
  fanatics_comp: "fanatics",
};

/** Precedence used to pick a slab's "market value". */
export const VALUE_SOURCE_PRIORITY: QuoteSource[] = [
  "ebay_median_comp",
  "fanatics_comp",
  "courtyard_buyback",
  "psa_offer",
  "ebay_lowest_bin",
];

/** Same values seeded in 001_initial_schema.sql — used by the in-memory store and as a fallback. */
export const DEFAULT_FEE_RULES: VaultFeeRule[] = [
  { vault_code: "psa_vault", display_name: "PSA Vault", seller_fee_pct: 0.08, high_value_threshold: 1000, high_value_fee_pct: 0.06, flat_fee: 0, shipping_deduction: 0, withdrawal_fee: 5 },
  { vault_code: "courtyard", display_name: "Courtyard", seller_fee_pct: 0.05, high_value_threshold: null, high_value_fee_pct: null, flat_fee: 0, shipping_deduction: 0, withdrawal_fee: 0 },
  { vault_code: "ebay_vault", display_name: "eBay Vault", seller_fee_pct: 0.1235, high_value_threshold: 750, high_value_fee_pct: 0.08, flat_fee: 0, shipping_deduction: 0, withdrawal_fee: 0 },
  { vault_code: "fanatics", display_name: "Fanatics Collect", seller_fee_pct: 0.1, high_value_threshold: 1000, high_value_fee_pct: 0.08, flat_fee: 0, shipping_deduction: 0, withdrawal_fee: 0 },
  { vault_code: "physical", display_name: "Physical Safe", seller_fee_pct: 0.1325, high_value_threshold: null, high_value_fee_pct: null, flat_fee: 0, shipping_deduction: 15, withdrawal_fee: 0 },
];

export const TIER_LIMITS: Record<Tier, TierLimits> = {
  free: { maxSlabs: 25, insuranceReport: false, maxVaults: 2, exitOptimizer: false, csvExport: false, arbitrageScanner: false, bulkImport: false, spreadAlerts: false, maxWatchlist: 3 },
  pro: { maxSlabs: Infinity, insuranceReport: true, maxVaults: 5, exitOptimizer: true, csvExport: true, arbitrageScanner: false, bulkImport: false, spreadAlerts: false, maxWatchlist: 25 },
  flipper: { maxSlabs: Infinity, insuranceReport: true, maxVaults: 5, exitOptimizer: true, csvExport: true, arbitrageScanner: true, bulkImport: true, spreadAlerts: true, maxWatchlist: Infinity },
};

export const TIER_PRICING: Record<Tier, { label: string; short: string; price: string; blurb: string }> = {
  free: { label: "Free", short: "Free", price: "$0", blurb: "25 slabs · 2 vaults · manual refresh" },
  pro: { label: "Collector Pro", short: "Pro", price: "$14.99/mo", blurb: "Unlimited slabs · all vaults · exit optimizer · CSV export · insurance PDF" },
  flipper: { label: "Flipper / Dealer", short: "Flipper", price: "$49/mo", blurb: "Everything in Pro · unlimited watchlist · flipper tools as they ship" },
};

/** Public contact addresses (forwarded to the studio inbox via Forward Email). */
export const SUPPORT_EMAIL = "support@getslabvault.com";
export const PRIVACY_EMAIL = "privacy@getslabvault.com";

/** Founding Member Pass: early subscribers keep their launch price while subscribed. */
export const FOUNDING_MEMBER_SEATS = 25;

/** Arbitrage feed thresholds from the spec. */
export const ARBITRAGE_MIN_SPREAD = 15;
export const ARBITRAGE_MIN_ROI_PCT = 12;
/** Insured shipping to send a slab *into* Courtyard / PSA / Fanatics before selling there. */
export const ARBITRAGE_INBOUND_SHIPPING = 12;
/** Manual refresh cooldown per card spec, protects PSA/eBay quotas. */
export const MANUAL_REFRESH_COOLDOWN_MIN = 10;
export const BULK_IMPORT_MAX = 100;

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
