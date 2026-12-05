import { CONFIG_FEE_RULES, ESTIMATED_MOVE_IN_COST } from "@/config/fees";
import type { QuoteSource, Tier, TierLimits, VaultCode, VaultFeeRule } from "@/types/database";

export const VAULT_LABELS: Record<VaultCode, string> = {
  psa_vault: "PSA Vault",
  courtyard: "Courtyard",
  ebay_vault: "eBay Vault",
  fanatics: "Fanatics Collect",
  physical: "Your safe",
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

/** Same values seeded in 001_initial_schema.sql. Source of truth is config/fees.ts. */
export const DEFAULT_FEE_RULES: VaultFeeRule[] = CONFIG_FEE_RULES;

export const TIER_LIMITS: Record<Tier, TierLimits> = {
  free: { maxSlabs: 25, insuranceReport: false, maxVaults: 2, exitOptimizer: false, csvExport: false, arbitrageScanner: false, bulkImport: false, spreadAlerts: false, maxWatchlist: 3, maxWantList: 3, legacy: "preview", legacyPreviewSlabs: 3 },
  pro: { maxSlabs: Infinity, insuranceReport: true, maxVaults: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? Infinity : 5, exitOptimizer: true, csvExport: true, arbitrageScanner: false, bulkImport: false, spreadAlerts: false, maxWatchlist: 25, maxWantList: 25, legacy: "full", legacyPreviewSlabs: 3 },
  flipper: { maxSlabs: Infinity, insuranceReport: true, maxVaults: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? Infinity : 5, exitOptimizer: true, csvExport: true, arbitrageScanner: true, bulkImport: true, spreadAlerts: true, maxWatchlist: Infinity, maxWantList: Infinity, legacy: "full", legacyPreviewSlabs: 3 },
};

export const TIER_PRICING: Record<Tier, { label: string; short: string; price: string; blurb: string }> = {
  free: { label: "Free", short: "Free", price: "$0", blurb: "25 slabs · 2 vaults · spreadsheet import up to 25 slabs" },
  pro: { label: "Collector Pro", short: "Pro", price: "$14.99/mo", blurb: `Unlimited slabs · ${process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? "all vault locations including Other" : "all vaults"} · spreadsheet import up to 500 per file · exit optimizer · CSV export · insurance PDF` },
  flipper: { label: "Flipper", short: "Flipper", price: "$49/mo", blurb: "Everything in Collector Pro · unlimited price alerts (coming soon) · Flipper tools as they ship" },
};

/**
 * Public contact addresses. Override with the SUPPORT_EMAIL / PRIVACY_EMAIL env vars.
 * Read at build/render on the server; client components receive them as props.
 */
export const SUPPORT_EMAIL = (process.env.SUPPORT_EMAIL ?? "").trim() || "support@getslabvault.com";
export const PRIVACY_EMAIL = (process.env.PRIVACY_EMAIL ?? "").trim() || "privacy@getslabvault.com";

/** Founding Member Pass: early subscribers keep their launch price while subscribed. */
export const FOUNDING_MEMBER_SEATS = 25;

/** Arbitrage feed thresholds from the spec. */
export const ARBITRAGE_MIN_SPREAD = 15;
export const ARBITRAGE_MIN_ROI_PCT = 12;
/** Insured shipping to send a slab *into* Courtyard / PSA / Fanatics before selling there. */
export const ARBITRAGE_INBOUND_SHIPPING = ESTIMATED_MOVE_IN_COST;
/** Manual refresh cooldown per card spec, protects PSA/eBay quotas. */
export const MANUAL_REFRESH_COOLDOWN_MIN = 10;
export const BULK_IMPORT_MAX = 100;

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
