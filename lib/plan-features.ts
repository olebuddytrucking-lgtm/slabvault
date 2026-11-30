/**
 * Plan feature lists shared by the landing page and the in-app upgrade screen.
 * `soon` marks features that are NOT built yet. They're shown with
 * SOON_LABEL so nobody pays for something they think is live today.
 */
export const SOON_LABEL = "Coming soon, included when it ships";
/** Inline form used right inside plan lists: "25 watchlist alerts (coming soon, included when it ships)". */
export const SOON_INLINE = "(coming soon, included when it ships)";

export interface PlanFeature {
  text: string;
  /** Not built yet: rendered with SOON_LABEL. Optional detail after it. */
  soon?: boolean;
  /** Short clarification under the line. */
  note?: string;
}

export type PlanId = "free" | "pro" | "flipper";

const PSA_LOOKUP: PlanFeature = { text: "PSA cert lookup", soon: true, note: "Pending PSA's API approval. Paste a cert and the card details fill in." };
const EBAY_COMPS: PlanFeature = { text: "Live eBay comps", soon: true, note: "Keeps values current automatically. Until then, values are the ones you enter." };

export const PLAN_FEATURES: Record<PlanId, PlanFeature[]> = {
  free: [
    { text: "Up to 25 slabs" },
    { text: "2 vault locations" },
    { text: "Manual and spreadsheet entry" },
    { text: "Portfolio value and P&L" },
    { text: "Net payout after fees" },
    { text: "3 watchlist alerts", soon: true, note: "Set them up now; they start firing once live eBay prices ship." },
  ],
  pro: [
    { text: "Unlimited slabs" },
    { text: "All 5 vault locations" },
    { text: "Best place to sell each slab" },
    { text: "CSV tax / cost-basis export" },
    { text: "Insurance PDF report" },
    { text: "25 watchlist alerts", soon: true, note: "Set them up now; they start firing once live eBay prices ship." },
    PSA_LOOKUP,
    EBAY_COMPS,
  ],
  flipper: [
    { text: "Everything in Collector Pro" },
    { text: "Unlimited watchlist alerts", soon: true, note: "Set them up now; they start firing once live eBay prices ship." },
    { text: "Priority feature requests" },
    { text: "Arbitrage scanner", soon: true, note: "Needs live eBay comps." },
    { text: "Bulk cert import", soon: true, note: "Needs PSA cert lookup, pending PSA's API approval." },
    { text: "Instant spread alerts", soon: true },
  ],
};

/** Everything not built yet, for the Founding Member offer. */
export const COMING_SOON_FEATURES: PlanFeature[] = [
  PSA_LOOKUP,
  EBAY_COMPS,
  { text: "Watchlist price alerts", soon: true, note: "Set them up now; they fire once live eBay prices ship." },
  { text: "Arbitrage scanner (Flipper)", soon: true, note: "Needs live eBay comps." },
  { text: "Bulk cert import (Flipper)", soon: true, note: "Needs PSA cert lookup." },
  { text: "Instant spread alerts (Flipper)", soon: true },
];
