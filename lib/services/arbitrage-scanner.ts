// ─────────────────────────────────────────────────────────────────────────────
// Arbitrage scanner (pure). Mirrors the `arbitrage_opportunities` SQL view:
// cheapest all-in BIN  vs  best net exit (instant buyback or comp) after fees.
// ─────────────────────────────────────────────────────────────────────────────
import { moveInCostFor } from "@/config/fees";
import {
  ARBITRAGE_MIN_ROI_PCT,
  ARBITRAGE_MIN_SPREAD,
  SOURCE_EXIT_VAULT,
} from "@/lib/constants";
import { calculateNetLiquidation, type FeeRuleSet } from "@/lib/services/fee-engine";
import type { LatestQuoteMap } from "@/lib/services/quotes";
import { canonicalTitle, round2 } from "@/lib/utils";
import type { ArbitrageConfidence, ArbitrageExit, ArbitrageOpportunity, CardSpec, MarketQuote } from "@/types/database";

export interface ScanOptions {
  feeRules: FeeRuleSet;
  ownedSpecIds?: Set<string>;
  watchedSpecIds?: Set<string>;
  minSpread?: number;
  minRoiPct?: number;
  /** Include positive spreads below the thresholds (flagged qualifies=false). */
  includeBelowThreshold?: boolean;
}

function exitFor(q: MarketQuote, feeRules: FeeRuleSet): ArbitrageExit {
  const exitVault = SOURCE_EXIT_VAULT[q.source];
  const net = calculateNetLiquidation(Number(q.price), exitVault, feeRules);
  const inbound = exitVault === "ebay_vault" || exitVault === "physical" ? 0 : moveInCostFor(exitVault);
  return {
    source: q.source,
    quoteType: q.quote_type,
    exitVault,
    grossPrice: Number(q.price),
    feeAmount: round2(net.feeAmount + net.flatDeductions),
    inboundShipping: inbound,
    netExit: round2(net.netPayout - inbound),
  };
}

export function evaluateArbitrage(
  spec: CardSpec,
  latest: LatestQuoteMap | undefined,
  opts: ScanOptions,
): ArbitrageOpportunity | null {
  if (!latest) return null;
  const buy = latest.ebay_lowest_bin;
  if (!buy || Number(buy.price) <= 0) return null;

  const buyAllIn = round2(Number(buy.price) + Number(buy.shipping_cost || 0));
  const buyVault = SOURCE_EXIT_VAULT[buy.source];
  // Cross-platform only: an eBay median-ask is the same venue as an eBay BIN buy
  // and is not a real exit (it's the bid-ask of active listings).
  const exitQuotes = Object.values(latest).filter(
    (q): q is MarketQuote =>
      Boolean(q) &&
      (q!.quote_type === "instant_buyback" || q!.quote_type === "comp") &&
      SOURCE_EXIT_VAULT[q!.source] !== buyVault,
  );
  if (exitQuotes.length === 0) return null;

  const exits = exitQuotes.map((q) => exitFor(q, opts.feeRules)).sort((a, b) => b.netExit - a.netExit);
  const bestExit = exits[0]!;
  const netSpread = round2(bestExit.netExit - buyAllIn);
  if (netSpread <= 0) return null;

  const roiPct = round2((netSpread / buyAllIn) * 100);
  const buybackWins = exits.some((e) => e.quoteType === "instant_buyback" && e.netExit > buyAllIn);
  const compWins = exits.some((e) => e.quoteType === "comp" && e.netExit > buyAllIn);
  const confidence: ArbitrageConfidence = buybackWins ? "high" : compWins ? "medium" : "low";

  const minSpread = opts.minSpread ?? ARBITRAGE_MIN_SPREAD;
  const minRoi = opts.minRoiPct ?? ARBITRAGE_MIN_ROI_PCT;

  return {
    cardSpecId: spec.id,
    spec,
    title: canonicalTitle(spec),
    buyPrice: Number(buy.price),
    buyShipping: Number(buy.shipping_cost || 0),
    buyAllIn,
    buyUrl: buy.listing_url,
    bestExit,
    exits,
    netSpread,
    roiPct,
    confidence,
    qualifies: netSpread > minSpread && roiPct > minRoi,
    ownedByUser: opts.ownedSpecIds?.has(spec.id) ?? false,
    onWatchlist: opts.watchedSpecIds?.has(spec.id) ?? false,
  };
}

const CONFIDENCE_RANK: Record<ArbitrageConfidence, number> = { high: 3, medium: 2, low: 1 };

/** Ranked list: qualifying first, then by confidence, then by $ spread. */
export function scanArbitrage(
  specs: CardSpec[],
  latestBySpec: Record<string, LatestQuoteMap>,
  opts: ScanOptions,
): ArbitrageOpportunity[] {
  const results: ArbitrageOpportunity[] = [];
  for (const spec of specs) {
    const opp = evaluateArbitrage(spec, latestBySpec[spec.id], opts);
    if (!opp) continue;
    if (!opp.qualifies && !opts.includeBelowThreshold) continue;
    results.push(opp);
  }
  return results.sort(
    (a, b) =>
      Number(b.qualifies) - Number(a.qualifies) ||
      CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] ||
      b.netSpread - a.netSpread,
  );
}
