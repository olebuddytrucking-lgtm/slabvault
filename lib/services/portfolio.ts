import "server-only";
import { CATEGORY_LABELS, VALUE_SOURCE_PRIORITY, VAULT_LABELS } from "@/lib/constants";
import { env, isBillingConfigured, isEbayConfigured, isPsaConfigured, isStripeConfigured, isSupabaseConfigured } from "@/lib/env";
import type { DataStore } from "@/lib/data/store";
import { evaluateArbitrage, scanArbitrage } from "@/lib/services/arbitrage-scanner";
import { bestPlaceToSell, calculateNetLiquidation, findOptimalExitVault } from "@/lib/services/fee-engine";
import { groupQuotesBySpec, latestQuotesBySpec, marketValueFromQuotes } from "@/lib/services/quotes";
import { limitsFor } from "@/lib/tiers";
import { addDays, buildSnapshotSeries, summarizePortfolio, utcToday } from "@/lib/portfolio-math";
import { canonicalTitle, round2, toIsoDate } from "@/lib/utils";
import type {
  AllocationSlice,
  CardSpec,
  DashboardData,
  EnrichedSlab,
  MarketQuote,
  PortfolioHistoryPoint,
  VaultCode,
  VaultFeeRule,
  WatchlistItem,
} from "@/types/database";

const DAY = 86_400_000;

export async function buildDashboardData(store: DataStore, userId: string, email: string | null): Promise<DashboardData> {
  const [profile, feeRules, slabs, watches] = await Promise.all([
    store.getProfile(userId, email),
    store.listFeeRules(),
    store.listUserSlabs(userId),
    store.listWatchlist(userId),
  ]);

  const personalSpecIds = [...new Set([...slabs.map((s) => s.card_spec_id), ...watches.map((w) => w.card_spec_id)])];
  const [personalSpecs, globalSpecs] = await Promise.all([
    store.getCardSpecs(personalSpecIds),
    store.listRecentlySyncedSpecs(new Date(Date.now() - 7 * DAY).toISOString(), 300),
  ]);

  const specById = new Map<string, CardSpec>();
  for (const s of [...globalSpecs, ...personalSpecs]) specById.set(s.id, s);
  const globalOnlyIds = globalSpecs.map((s) => s.id).filter((id) => !personalSpecIds.includes(id));

  const [personalQuotes, globalQuotes] = await Promise.all([
    store.listQuotes(personalSpecIds, new Date(Date.now() - 31 * DAY).toISOString()),
    store.listQuotes(globalOnlyIds, new Date(Date.now() - 7 * DAY).toISOString()),
  ]);
  const allQuotes = [...personalQuotes, ...globalQuotes];
  const latestAny = latestQuotesBySpec(allQuotes);
  const latestFresh = latestQuotesBySpec(allQuotes, 7);

  const ownedSpecIds = new Set(slabs.map((s) => s.card_spec_id));
  const watchedSpecIds = new Set(watches.map((w) => w.card_spec_id));
  const scanOpts = { feeRules, ownedSpecIds, watchedSpecIds, includeBelowThreshold: true };

  // ── Enriched slabs ──
  const enriched: EnrichedSlab[] = [];
  for (const slab of slabs) {
    const spec = specById.get(slab.card_spec_id);
    if (!spec) continue;
    const latest = latestAny[spec.id] ?? {};
    const mv = marketValueFromQuotes(latest);
    const myValue = slab.my_value == null ? null : Number(slab.my_value);
    const grossValue = mv?.value ?? myValue ?? Number(slab.cost_basis);
    const netInCurrentVault = calculateNetLiquidation(grossValue, slab.vault_location, feeRules);
    const exit = findOptimalExitVault(grossValue, slab.vault_location, feeRules);
    const cost = Number(slab.cost_basis);
    const pnl = round2(netInCurrentVault.netPayout - cost);
    enriched.push({
      ...slab,
      spec,
      title: canonicalTitle(spec),
      latestQuotes: latest,
      valuation: {
        grossValue,
        valueSource: mv?.source ?? (myValue != null ? "my_value" : "cost_basis"),
        netInCurrentVault,
        exit,
        unrealizedPnl: pnl,
        unrealizedPnlPct: cost > 0 ? round2((pnl / cost) * 100) : 0,
      },
      arbitrage: evaluateArbitrage(spec, latestFresh[spec.id], scanOpts),
    });
  }
  enriched.sort((a, b) => b.valuation.grossValue - a.valuation.grossValue);

  // ── Arbitrage (all specs with fresh quotes) ──
  const arbitrage = scanArbitrage([...specById.values()], latestFresh, scanOpts);

  // ── KPIs ──
  const totalGross = round2(enriched.reduce((s, x) => s + x.valuation.grossValue, 0));
  const totalNet = round2(enriched.reduce((s, x) => s + x.valuation.netInCurrentVault.netPayout, 0));
  const totalCost = round2(enriched.reduce((s, x) => s + Number(x.cost_basis), 0));
  const unrealizedPnl = round2(totalNet - totalCost);

  // ── Allocation ──
  const byVaultMap = new Map<VaultCode, AllocationSlice>();
  const byCatMap = new Map<string, AllocationSlice>();
  for (const s of enriched) {
    const v = byVaultMap.get(s.vault_location) ?? { key: s.vault_location, label: VAULT_LABELS[s.vault_location], value: 0, count: 0 };
    v.value = round2(v.value + s.valuation.grossValue);
    v.count += 1;
    byVaultMap.set(s.vault_location, v);
    const c = byCatMap.get(s.spec.category) ?? { key: s.spec.category, label: CATEGORY_LABELS[s.spec.category], value: 0, count: 0 };
    c.value = round2(c.value + s.valuation.grossValue);
    c.count += 1;
    byCatMap.set(s.spec.category, c);
  }

  // ── Watchlist ──
  const watchlist: WatchlistItem[] = watches
    .map((w) => {
      const spec = specById.get(w.card_spec_id);
      if (!spec) return null;
      const bin = latestFresh[spec.id]?.ebay_lowest_bin;
      const lowestAsk = bin ? round2(Number(bin.price) + Number(bin.shipping_cost)) : null;
      const opp = evaluateArbitrage(spec, latestFresh[spec.id], scanOpts);
      const spread = opp?.netSpread ?? null;
      const isTriggered =
        w.is_active &&
        ((w.target_max_buy_price != null && lowestAsk != null && lowestAsk <= w.target_max_buy_price) ||
          (w.min_arbitrage_spread != null && spread != null && spread > w.min_arbitrage_spread));
      return { ...w, spec, title: canonicalTitle(spec), lowestAsk, lowestAskUrl: bin?.listing_url ?? null, currentSpread: spread, isTriggered };
    })
    .filter((x): x is WatchlistItem => x !== null);

  // ── Portfolio dashboard: value vs cost by location + daily snapshots (migration 005) ──
  const summary = summarizePortfolio(
    enriched.map((s) => ({ vault: s.vault_location, value: s.valuation.grossValue, cost: Number(s.cost_basis) })),
    VAULT_LABELS,
  );
  const today = utcToday();
  let snapshotRows: Awaited<ReturnType<DataStore["listPortfolioSnapshots"]>> = { available: false, rows: [] };
  try {
    snapshotRows = await store.listPortfolioSnapshots(userId, addDays(today, -730));
  } catch (err) {
    console.warn("[portfolio] snapshots unavailable:", err instanceof Error ? err.message : String(err));
  }
  const snapshotPoints = buildSnapshotSeries(snapshotRows.rows, {
    today,
    live: enriched.length > 0 ? { value: summary.totalValue, cost: summary.totalCost } : null,
  });

  const quoteHistory = groupQuotesBySpec(personalQuotes);
  for (const k of Object.keys(quoteHistory)) quoteHistory[k] = quoteHistory[k]!.slice(0, 80);

  return {
    mode: store.mode,
    profile,
    limits: limitsFor(profile.tier),
    feeRules,
    slabs: enriched,
    kpis: {
      totalGross,
      totalNet,
      totalCost,
      unrealizedPnl,
      unrealizedPnlPct: totalCost > 0 ? round2((unrealizedPnl / totalCost) * 100) : 0,
      activeArbitrageSpreads: arbitrage.filter((a) => a.qualifies).length,
      slabCount: enriched.length,
      optimizerUpliftTotal: round2(enriched.reduce((s, x) => s + (x.valuation.exit.shouldMove ? x.valuation.exit.upliftVsCurrent : 0), 0)),
      ...bestPlaceToSell(
        enriched,
        totalNet,
        round2(enriched.reduce((s, x) => s + (x.valuation.exit.shouldMove ? x.valuation.exit.upliftVsCurrent : 0), 0)),
      ),
    },
    byVault: [...byVaultMap.values()].sort((a, b) => b.value - a.value),
    byCategory: [...byCatMap.values()].sort((a, b) => b.value - a.value),
    history: buildHistory(enriched, personalQuotes, feeRules),
    arbitrage,
    watchlist,
    specsForWatch: [...specById.values()]
      .map((s) => ({ id: s.id, title: canonicalTitle(s) }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    integrations: { psa: isPsaConfigured(), ebay: isEbayConfigured(), stripe: isStripeConfigured(), supabase: isSupabaseConfigured() },
    quoteHistory,
    locations: summary.byLocation,
    grossGain: { value: summary.totalValue, cost: summary.totalCost, gain: summary.gain, gainPct: summary.gainPct },
    snapshots: { available: snapshotRows.available, points: snapshotPoints },
    billing: {
      enabled: isBillingConfigured(),
      prices: { pro: env().STRIPE_PRICE_PRO ?? null, flipper: env().STRIPE_PRICE_FLIPPER ?? null },
      canManage: isStripeConfigured() && Boolean(profile.stripe_customer_id),
    },
  };
}

/** 30-day portfolio value: each slab valued at its latest quote on or before each day. */
function buildHistory(slabs: EnrichedSlab[], quotes: MarketQuote[], feeRules: VaultFeeRule[]): PortfolioHistoryPoint[] {
  const bySpec = groupQuotesBySpec(quotes.filter((q) => q.quote_type === "comp" || q.source === "ebay_lowest_bin"));
  // ascending per spec
  for (const k of Object.keys(bySpec)) bySpec[k]!.reverse();

  const points: PortfolioHistoryPoint[] = [];
  const today = new Date();
  today.setUTCHours(23, 59, 59, 999);

  for (let d = 29; d >= 0; d--) {
    const end = today.getTime() - d * DAY;
    let gross = 0;
    let net = 0;
    let cost = 0;
    for (const s of slabs) {
      const acquired = s.acquired_date ? Date.parse(s.acquired_date) : Date.parse(s.created_at);
      if (Number.isFinite(acquired) && acquired > end) continue;
      const series = bySpec[s.card_spec_id] ?? [];
      let value: number | null = null;
      for (const src of VALUE_SOURCE_PRIORITY) {
        const hit = [...series].reverse().find((q) => q.source === src && Date.parse(q.recorded_at) <= end);
        if (hit) {
          value = Number(hit.price);
          break;
        }
      }
      if (value == null) value = series[0] ? Number(series[0].price) : s.valuation.grossValue;
      gross += value;
      net += calculateNetLiquidation(value, s.vault_location, feeRules).netPayout;
      cost += Number(s.cost_basis);
    }
    points.push({ date: toIsoDate(new Date(end)), gross: round2(gross), net: round2(net), cost: round2(cost) });
  }
  return points;
}
