// ─────────────────────────────────────────────────────────────────────────────
// Homepage "Built for people who actually hold slabs" cards.
// Flip a card by changing status to "available" or "soon" and redeploying.
// Rule: "available" ONLY when it works in the app today (checked 2026-12-02, smart pricing branch).
// ─────────────────────────────────────────────────────────────────────────────

export type FeatureStatus = "available" | "soon";
export type FeatureIcon = "chart" | "scale" | "shield" | "bell" | "mail" | "clipboard" | "heart" | "sparkles" | "gauge" | "scan";

export interface FeatureCard {
  id: string;
  title: string;
  line: string;
  icon: FeatureIcon;
  status: FeatureStatus;
}

/** Plain-language definitions, used once on the homepage feature cards and once in the FAQ. */
export const WANT_LIST_DEFINITION = "Want list: cards you're hunting for.";
export const WATCHLIST_DEFINITION = "Watchlist: get price alerts on cards you're tracking.";

export const FEATURE_CARDS: FeatureCard[] = [
  { id: "portfolio", title: "Portfolio value and profit", line: "Total value, cost basis and gain or loss across every vault, with daily history.", icon: "chart", status: "available" },
  { id: "net-payout", title: "Net payout after fees", line: "What you'd take home selling each slab, every fee shown line by line.", icon: "scale", status: "available" },
  { id: "insurance", title: "Insurance report", line: "A printable PDF inventory with values, certs and locations. Collector Pro and Flipper.", icon: "shield", status: "available" },
  { id: "values", title: "Values with a confidence label", line: "Each value has a High, Medium, Low or None confidence label and the number of sales behind it. Sales are matched to the same card, grade and grader.", icon: "gauge", status: "available" },
  { id: "scan", title: "Slab Scan", line: "Scan the barcode or QR on the slab label to fill in the cert number, then check it on the grader's own site. PSA auto-fill of card details is coming soon.", icon: "scan", status: "available" },
  { id: "alerts", title: "Watchlist", line: `${WATCHLIST_DEFINITION} Price alerts start when live eBay prices are connected.`, icon: "bell", status: "soon" },
  { id: "digest", title: "Weekly vault digest", line: "One email a week: what moved, what you'd net, what to watch.", icon: "mail", status: "soon" },
  { id: "submissions", title: "Grading submission tracker", line: "Track raw cards out at PSA, BGS, SGC or CGC until they come back slabbed.", icon: "clipboard", status: "soon" },
  { id: "want-list", title: "Want list", line: `${WANT_LIST_DEFINITION} Save the grades and a max price for each, and see each grade's sales-based value. Want list alerts, a price alert when a card on your list is listed under its value, start when live listings are connected.`, icon: "heart", status: "available" },
  { id: "showcase", title: "Showcase page", line: "A shareable page of the slabs you choose to show off. Values stay private.", icon: "sparkles", status: "soon" },
];

export const FEATURE_STATUS_LABEL: Record<FeatureStatus, string> = { available: "Available now", soon: "Coming soon" };

/** Play mode drops plan-tier names from feature blurbs. Website copy is unchanged. */
export function featureCardLine(card: FeatureCard, play: boolean): string {
  if (!play) return card.line;
  if (card.id === "insurance") return "A printable PDF inventory with values, certs and locations.";
  return card.line;
}
