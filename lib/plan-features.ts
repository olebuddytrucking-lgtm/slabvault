import { buybackVaultsEnabled } from "@/lib/feature-flags";

/**
 * Plan feature lists shared by the landing page and the in-app upgrade screen.
 * `soon` marks features that are NOT built yet. They're shown with
 * SOON_LABEL so nobody pays for something they think is live today.
 */

export const SOON_LABEL = "Coming soon, included when it ships";
/** Inline form used right inside plan lists: "25 watchlist alerts (coming soon, included when it ships)". */
export const SOON_INLINE = "(coming soon, included when it ships)";
export const SOON_INLINE_SHORT = "(coming soon)";

/** Spreadsheet import limits shown on pricing; enforced server-side in importCsvSlabs (CSV_MAX_ROWS + TIER_LIMITS.maxSlabs). */
export const IMPORT_LIMIT_TEXT: Record<"free" | "pro", string> = {
  free: "Spreadsheet import: up to 25 slabs total",
  pro: "Spreadsheet import: up to 500 slabs per import",
};

export interface PlanFeature {
  text: string;
  /** Not built yet: rendered with SOON_LABEL. Optional detail after it. */
  soon?: boolean;
  /** Short clarification under the line. */
  note?: string;
  /** Override the inline "coming soon" suffix (Free uses the shorter "(coming soon)"). */
  soonInline?: string;
}

/** Inline "coming soon" tag. When a note follows, add a period and a trailing space so the next sentence cannot run together in the HTML, even if the CSS line break is ignored. */
export function soonSuffix(feature: PlanFeature): string | null {
  if (!feature.soon) return null;
  const tag = feature.soonInline ?? SOON_INLINE;
  if (!feature.note) return tag;
  const withPeriod = /[.!?]$/.test(tag) ? tag : `${tag}.`;
  return `${withPeriod} `;
}

export type PlanId = "free" | "pro" | "flipper";

const PSA_LOOKUP: PlanFeature = { text: "PSA cert lookup", soon: true, note: "Pending PSA's API approval. Paste a cert and the card details fill in." };
const EBAY_COMPS: PlanFeature = { text: "Live eBay comps", soon: true, note: "Keeps values current automatically." };

export const PLAN_FEATURES: Record<PlanId, PlanFeature[]> = {
  free: [
    { text: "Up to 25 slabs" },
    { text: "2 vault locations" },
    { text: "Manual entry" },
    { text: IMPORT_LIMIT_TEXT.free },
    { text: "Portfolio value and P&L" },
    { text: "Net payout after fees" },
    { text: "Sales-based values with confidence" },
    { text: "Slab Scan" },
    { text: "3 want list cards" },
    { text: "3 watchlist alerts", soon: true, soonInline: SOON_INLINE_SHORT, note: "They start firing once live eBay prices ship." },
  ],
  pro: [
    { text: "Unlimited slabs" },
    { text: buybackVaultsEnabled() ? "All vault locations, including Other" : "All 5 vault locations" },
    { text: IMPORT_LIMIT_TEXT.pro },
    { text: "Best place to sell each slab" },
    { text: "CSV tax / cost-basis export" },
    { text: "Insurance PDF report" },
    { text: "Sales-based values with confidence" },
    { text: "Slab Scan" },
    { text: "25 want list cards" },
    { text: "25 watchlist alerts", soon: true, note: "They start firing once live eBay prices ship." },
    PSA_LOOKUP,
    EBAY_COMPS,
  ],
  flipper: [
    { text: "Everything in Collector Pro" },
    { text: "Unlimited want list cards", note: "Collector Pro has 25." },
    { text: "Unlimited watchlist alerts", soon: true, note: "Collector Pro has 25. They start firing once live eBay prices ship." },
    { text: "Instant price alerts on arbitrage spreads", soon: true },
    { text: "Arbitrage scanner", soon: true, note: "Needs live eBay comps." },
    { text: "Bulk cert import", soon: true, note: "Needs PSA cert lookup, pending PSA's API approval." },
    { text: "Priority feature requests" },
  ],
};

/** Everything not built yet, for the Founding Member offer. */
export const COMING_SOON_FEATURES: PlanFeature[] = [
  PSA_LOOKUP,
  EBAY_COMPS,
  { text: "Price alerts for watchlist cards", soon: true, note: "They fire once live eBay prices ship." },
  { text: "Price alerts for want list cards", soon: true, note: "They start when live listings are connected." },
  { text: "Arbitrage scanner (Flipper)", soon: true, note: "Needs live eBay comps." },
  { text: "Bulk cert import (Flipper)", soon: true, note: "Needs PSA cert lookup." },
  { text: "Instant price alerts on arbitrage spreads (Flipper)", soon: true },
];
