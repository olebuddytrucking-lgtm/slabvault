import "server-only";
import { isEbayConfigured, isSupabaseConfigured } from "@/lib/env";
import { findDemoCard } from "@/lib/data/demo-catalog";
import type { DataStore } from "@/lib/data/store";
import { evaluateArbitrage } from "@/lib/services/arbitrage-scanner";
import { searchLowestGradedListings, type EbayMarketSnapshot } from "@/lib/services/ebay-api";
import { latestQuotesBySpec } from "@/lib/services/quotes";
import { hashString, round2, seededRandom } from "@/lib/utils";
import type { ArbitrageOpportunity, CardSpec, MarketQuoteInsert, VaultFeeRule, WatchlistAlert } from "@/types/database";

export interface SpecSyncResult {
  specId: string;
  ok: boolean;
  inserted: number;
  snapshot?: EbayMarketSnapshot;
  error?: string;
}

/** Pull fresh eBay listings for one spec and append quotes. */
export async function syncSpecQuotes(store: DataStore, spec: CardSpec): Promise<SpecSyncResult> {
  try {
    const snapshot = await searchLowestGradedListings(spec);
    const now = new Date().toISOString();
    const rows: MarketQuoteInsert[] = [];

    if (snapshot.lowest) {
      rows.push({
        card_spec_id: spec.id,
        source: "ebay_lowest_bin",
        quote_type: "buy_listing",
        price: snapshot.lowest.price,
        shipping_cost: snapshot.lowest.shipping,
        listing_url: snapshot.lowest.url,
        external_item_id: snapshot.lowest.itemId,
        recorded_at: now,
      });
    }
    if (snapshot.medianAsk != null) {
      // Browse API exposes active listings only; median active ask is our comp proxy.
      // Swap in Marketplace Insights / 130point / Card Ladder sold data here if you have access.
      rows.push({
        card_spec_id: spec.id,
        source: "ebay_median_comp",
        quote_type: "comp",
        price: snapshot.medianAsk,
        shipping_cost: 0,
        listing_url: null,
        external_item_id: null,
        recorded_at: now,
      });
    }

    // No public APIs exist for Courtyard / PSA Vault / Fanatics offers. In memory/demo
    // mode we simulate them for catalog cards so arbitrage + optimizer stay populated.
    // Never write simulated quotes into a live Supabase database.
    if (!isEbayConfigured() && !isSupabaseConfigured()) rows.push(...simulatedVaultQuotes(spec, now));

    if (rows.length) await store.insertQuotes(rows);
    await store.markSpecSynced(spec.id, now);
    return { specId: spec.id, ok: true, inserted: rows.length, snapshot };
  } catch (err) {
    return { specId: spec.id, ok: false, inserted: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

function simulatedVaultQuotes(spec: CardSpec, now: string): MarketQuoteInsert[] {
  const demo = findDemoCard(spec);
  if (!demo) return [];
  const rand = seededRandom(hashString(`${spec.id}:${now.slice(0, 10)}:vault`));
  const wobble = () => 1 + (rand() - 0.5) * 0.02;
  const out: MarketQuoteInsert[] = [];
  const base = { card_spec_id: spec.id, shipping_cost: 0, external_item_id: null, recorded_at: now };
  if (demo.courtyardBuyback) out.push({ ...base, source: "courtyard_buyback", quote_type: "instant_buyback", price: round2(demo.courtyardBuyback * wobble()), listing_url: "https://courtyard.io" });
  if (demo.psaOffer) out.push({ ...base, source: "psa_offer", quote_type: "instant_buyback", price: round2(demo.psaOffer * wobble()), listing_url: "https://www.psacard.com/vault" });
  if (demo.fanaticsComp) out.push({ ...base, source: "fanatics_comp", quote_type: "comp", price: round2(demo.fanaticsComp * wobble()), listing_url: "https://www.fanaticscollect.com" });
  return out;
}

export interface TriggeredAlert {
  watch: WatchlistAlert;
  spec: CardSpec;
  reason: string;
  lowestAsk: number | null;
  listingUrl: string | null;
  spread: number | null;
  opportunity: ArbitrageOpportunity | null;
}

/** Check active watchlist alerts for the given specs; marks newly-triggered ones. */
export async function evaluateWatchAlerts(
  store: DataStore,
  specs: CardSpec[],
  feeRules: VaultFeeRule[],
  opts: { cooldownHours?: number } = {},
): Promise<TriggeredAlert[]> {
  if (!specs.length) return [];
  const watches = await store.listActiveWatchesForSpecs(specs.map((s) => s.id));
  if (!watches.length) return [];

  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const latest = latestQuotesBySpec(await store.listQuotes([...new Set(watches.map((w) => w.card_spec_id))], since), 7);
  const specById = new Map(specs.map((s) => [s.id, s]));
  const cooldownMs = (opts.cooldownHours ?? 6) * 3_600_000;
  const triggered: TriggeredAlert[] = [];

  for (const w of watches) {
    const spec = specById.get(w.card_spec_id);
    if (!spec) continue;
    if (w.last_triggered_at && Date.now() - Date.parse(w.last_triggered_at) < cooldownMs) continue;
    const q = latest[w.card_spec_id];
    const ask = q?.ebay_lowest_bin ? round2(Number(q.ebay_lowest_bin.price) + Number(q.ebay_lowest_bin.shipping_cost)) : null;
    const opp = evaluateArbitrage(spec, q, { feeRules, includeBelowThreshold: true });
    const reasons: string[] = [];
    if (w.target_max_buy_price != null && ask != null && ask <= w.target_max_buy_price) reasons.push(`ask $${ask} ≤ target $${w.target_max_buy_price}`);
    if (w.min_arbitrage_spread != null && opp && opp.netSpread > w.min_arbitrage_spread) reasons.push(`spread $${opp.netSpread} > $${w.min_arbitrage_spread}`);
    if (reasons.length) {
      triggered.push({
        watch: w,
        spec,
        reason: reasons.join(" · "),
        lowestAsk: ask,
        listingUrl: q?.ebay_lowest_bin?.listing_url ?? null,
        spread: opp?.netSpread ?? null,
        opportunity: opp,
      });
    }
  }

  if (triggered.length) await store.markWatchesTriggered(triggered.map((t) => t.watch.id));
  return triggered;
}
