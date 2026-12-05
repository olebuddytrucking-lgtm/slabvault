import "server-only";
import { QUOTE_SOURCE_LABELS, VAULT_LABELS } from "@/lib/constants";
import type { DataStore } from "@/lib/data/store";
import { evaluateArbitrage } from "@/lib/services/arbitrage-scanner";
import { calculateNetLiquidation, findOptimalExitVault } from "@/lib/services/fee-engine";
import { syncSpecQuotes } from "@/lib/services/quote-sync";
import { latestQuotesBySpec, marketValueFromQuotes } from "@/lib/services/quotes";
import { canonicalTitle, round2 } from "@/lib/utils";
import type { CardSpec, MarketQuote, QuoteSource, TierLimits, VaultCode } from "@/types/database";

const DAY = 86_400_000;

/** Make sure a spec has fresh-ish quotes (syncs once if it has none in 7 days). */
export async function ensureQuotes(store: DataStore, spec: CardSpec): Promise<MarketQuote[]> {
  const since = new Date(Date.now() - 31 * DAY).toISOString();
  let quotes = await store.listQuotes([spec.id], since);
  const fresh = quotes.some((q) => Date.now() - Date.parse(q.recorded_at) < 7 * DAY);
  if (!fresh) {
    await syncSpecQuotes(store, spec);
    quotes = await store.listQuotes([spec.id], since);
  }
  return quotes;
}

export interface SlabSnapshot {
  title: string;
  marketValue: number | null;
  valueSource: string;
  net: { vault: VaultCode; vaultLabel: string; gross: number; fees: number; netPayout: number; takeHomePct: number } | null;
  bestExit: { vault: VaultCode; vaultLabel: string; netAfterTransfer: number; uplift: number; shouldMove: boolean } | null;
  pnl: { amount: number; pct: number } | null;
  arbitrage:
    | { locked: true }
    | { locked: false; active: boolean; netSpread: number; roiPct: number; confidence: string; qualifies: boolean; buyAllIn: number; exitVia: string }
    | null;
}

/** Valuation of one owned slab, for the extension badge. */
export async function snapshotForSlab(
  store: DataStore,
  spec: CardSpec,
  vault: VaultCode,
  costBasis: number,
  limits: TierLimits,
): Promise<SlabSnapshot> {
  const [feeRules, quotes] = await Promise.all([store.listFeeRules(), ensureQuotes(store, spec)]);
  const latest = latestQuotesBySpec(quotes)[spec.id];
  const fresh = latestQuotesBySpec(quotes, 7)[spec.id];
  const mv = marketValueFromQuotes(latest);
  const title = canonicalTitle(spec);
  if (!mv) return { title, marketValue: null, valueSource: "none", net: null, bestExit: null, pnl: null, arbitrage: null };

  const n = calculateNetLiquidation(mv.value, vault, feeRules);
  const exit = findOptimalExitVault(mv.value, vault, feeRules);
  const opp = evaluateArbitrage(spec, fresh, { feeRules, includeBelowThreshold: true });
  const pnl = round2(n.netPayout - costBasis);

  return {
    title,
    marketValue: mv.value,
    valueSource: QUOTE_SOURCE_LABELS[mv.source],
    net: { vault, vaultLabel: VAULT_LABELS[vault], gross: n.grossValue, fees: round2(n.feeAmount + n.flatDeductions), netPayout: n.netPayout, takeHomePct: n.effectiveTakeHomePct },
    bestExit: limits.exitOptimizer
      ? { vault: exit.best.vaultCode, vaultLabel: exit.best.displayName, netAfterTransfer: exit.best.netAfterTransfer, uplift: exit.upliftVsCurrent, shouldMove: exit.shouldMove }
      : null,
    pnl: costBasis > 0 ? { amount: pnl, pct: round2((pnl / costBasis) * 100) } : null,
    arbitrage: !limits.arbitrageScanner
      ? { locked: true }
      : opp
        ? { locked: false, active: true, netSpread: opp.netSpread, roiPct: opp.roiPct, confidence: opp.confidence, qualifies: opp.qualifies, buyAllIn: opp.buyAllIn, exitVia: QUOTE_SOURCE_LABELS[opp.bestExit.source] }
        : { locked: false, active: false, netSpread: 0, roiPct: 0, confidence: "low", qualifies: false, buyAllIn: 0, exitVia: "" },
  };
}

export interface ListingCheck {
  title: string;
  marketValue: number | null;
  valueSource: string;
  listing: { price: number; shipping: number; allIn: number };
  /** If you bought this slab and resold at market value — net per platform (from your safe). */
  payouts: { vault: VaultCode; vaultLabel: string; netAfterTransfer: number }[];
  arbitrage:
    | { locked: true }
    | { locked: false; netSpread: number; roiPct: number; confidence: string; qualifies: boolean; exitVia: string; exitNet: number }
    | null;
}

/** "Should I buy this eBay listing?" — compares the listing's all-in price to fee-adjusted exits. */
export async function checkListing(
  store: DataStore,
  spec: CardSpec,
  listingPrice: number,
  shipping: number,
  limits: TierLimits,
): Promise<ListingCheck> {
  const [feeRules, quotes] = await Promise.all([store.listFeeRules(), ensureQuotes(store, spec)]);
  const latest = latestQuotesBySpec(quotes)[spec.id] ?? {};
  const fresh = latestQuotesBySpec(quotes, 7)[spec.id] ?? {};
  const mv = marketValueFromQuotes(latest);
  const allIn = round2(listingPrice + shipping);

  // Treat this exact listing as the buy side.
  const synthetic: MarketQuote = {
    id: "listing",
    card_spec_id: spec.id,
    source: "ebay_lowest_bin",
    quote_type: "buy_listing",
    price: listingPrice,
    shipping_cost: shipping,
    listing_url: null,
    external_item_id: null,
    recorded_at: new Date().toISOString(),
  };
  const withListing = { ...fresh, ebay_lowest_bin: synthetic } as Partial<Record<QuoteSource, MarketQuote>>;
  const opp = evaluateArbitrage(spec, withListing, { feeRules, includeBelowThreshold: true });
  const exit = mv ? findOptimalExitVault(mv.value, "physical", feeRules) : null;

  return {
    title: canonicalTitle(spec),
    marketValue: mv?.value ?? null,
    valueSource: mv ? QUOTE_SOURCE_LABELS[mv.source] : "none",
    listing: { price: listingPrice, shipping, allIn },
    payouts: exit ? exit.options.filter((o) => o.available).map((o) => ({ vault: o.vaultCode, vaultLabel: o.displayName, netAfterTransfer: o.netAfterTransfer })) : [],
    arbitrage: !limits.arbitrageScanner
      ? { locked: true }
      : opp
        ? { locked: false, netSpread: opp.netSpread, roiPct: opp.roiPct, confidence: opp.confidence, qualifies: opp.qualifies, exitVia: QUOTE_SOURCE_LABELS[opp.bestExit.source], exitNet: opp.bestExit.netExit }
        : null,
  };
}
