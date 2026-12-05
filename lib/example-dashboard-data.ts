/**
 * Demo dashboard data for /get page screenshots.
 * Built from the homepage example portfolio (generic made-up cards, no real
 * names, art, or third-party logos) and the same fee engine as the app.
 */
import { EXAMPLE_SLABS, type ExampleLoc } from "@/components/home/example-portfolio";
import { DEFAULT_FEE_RULES, VAULT_LABELS } from "@/lib/constants";
import { bestPlaceToSell, calculateNetLiquidation, findOptimalExitVault } from "@/lib/services/fee-engine";
import type {
  CardSpec,
  Category,
  DashboardData,
  EnrichedSlab,
  Grader,
  LocationBreakdown,
  PortfolioHistoryPoint,
  SnapshotPoint,
  VaultCode,
} from "@/types/database";

const TODAY = "2026-11-30";

function categoryOf(s: (typeof EXAMPLE_SLABS)[number]): Category {
  const t = `${s.title} ${s.label}`.toLowerCase();
  return t.includes("dragon") || t.includes("fox") || t.includes("pokémon") || t.includes("pokemon")
    ? "tcg"
    : "sports";
}

function sportOf(s: (typeof EXAMPLE_SLABS)[number]): string {
  return categoryOf(s) === "tcg" ? "Trading Card Game" : "Sports";
}

function buildSlab(s: (typeof EXAMPLE_SLABS)[number], index: number): EnrichedSlab {
  const vault = s.loc as VaultCode;
  const grade = Number(s.grade);
  const spec: CardSpec = {
    id: `ex-spec-${s.id}`,
    category: categoryOf(s),
    sport_or_game: sportOf(s),
    year: Number(s.year),
    brand_set: "Example Set",
    card_number: String(index + 1),
    subject_name: s.label,
    variant: "Holo",
    grader: s.grader as Grader,
    grade,
    pop_count: null,
    pop_higher: null,
    last_synced_at: TODAY,
  };
  const net = calculateNetLiquidation(s.value, vault, DEFAULT_FEE_RULES);
  const exit = findOptimalExitVault(s.value, vault, DEFAULT_FEE_RULES);
  const unrealizedPnl = net.netPayout - s.cost;
  return {
    id: `ex-slab-${s.id}`,
    user_id: "example",
    card_spec_id: spec.id,
    cert_number: `SV-${10001 + index}`,
    grader: spec.grader,
    vault_location: vault,
    cost_basis: s.cost,
    acquired_date: "2025-08-01",
    front_image_url: `/get/thumbs/${s.id}.png`,
    back_image_url: null,
    notes: null,
    my_value: s.value,
    created_at: TODAY,
    spec,
    title: s.title,
    latestQuotes: {},
    valuation: {
      grossValue: s.value,
      valueSource: "my_value",
      netInCurrentVault: net,
      exit,
      unrealizedPnl,
      unrealizedPnlPct: s.cost > 0 ? Math.round(((unrealizedPnl / s.cost) * 100) * 100) / 100 : 0,
      feesKnown: true,
    },
    arbitrage: null,
    custody: null,
    displayLocationKey: vault,
    displayLocationLabel: VAULT_LABELS[vault],
    feeSourceVault: vault,
    feeOverride: null,
  };
}

export function buildExampleDashboardData(): Pick<
  DashboardData,
  "slabs" | "kpis" | "byVault" | "byCategory" | "history" | "locations" | "grossGain" | "snapshots" | "limits"
> {
  const slabs = EXAMPLE_SLABS.map(buildSlab);
  const totalGross = slabs.reduce((n, s) => n + s.valuation.grossValue, 0);
  const totalNet = slabs.reduce((n, s) => n + s.valuation.netInCurrentVault.netPayout, 0);
  const totalCost = slabs.reduce((n, s) => n + s.cost_basis, 0);
  const unrealizedPnl = totalNet - totalCost;
  const optimizerUpliftTotal = slabs.reduce((n, s) => n + Math.max(0, s.valuation.exit.upliftVsCurrent), 0);

  const locKeys = [...new Set(slabs.map((s) => s.vault_location))];
  const locations: LocationBreakdown[] = locKeys.map((key) => {
    const rows = slabs.filter((s) => s.vault_location === key);
    const value = rows.reduce((n, s) => n + s.valuation.grossValue, 0);
    const cost = rows.reduce((n, s) => n + s.cost_basis, 0);
    const gain = value - cost;
    return {
      key,
      label: VAULT_LABELS[key],
      count: rows.length,
      value,
      cost,
      gain,
      gainPct: cost > 0 ? Math.round(((gain / cost) * 100) * 100) / 100 : 0,
      share: totalGross > 0 ? (value / totalGross) * 100 : 0,
    };
  });

  const byVault = locations.map((l) => ({ key: l.key, label: l.label, value: l.value, count: l.count }));
  const byCategoryMap = new Map<string, { label: string; value: number; count: number }>();
  for (const s of slabs) {
    const key = s.spec.category;
    const cur = byCategoryMap.get(key) ?? { label: key === "tcg" ? "TCG" : "Sports", value: 0, count: 0 };
    cur.value += s.valuation.grossValue;
    cur.count += 1;
    byCategoryMap.set(key, cur);
  }
  const byCategory = [...byCategoryMap.entries()].map(([key, v]) => ({ key, ...v }));

  const history: PortfolioHistoryPoint[] = [];
  const points: SnapshotPoint[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(`${TODAY}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    const date = d.toISOString().slice(0, 10);
    const t = (29 - i) / 29;
    const factor = 0.92 + 0.08 * t;
    const gross = Math.round(totalGross * factor * 100) / 100;
    const net = Math.round(totalNet * factor * 100) / 100;
    const cost = totalCost;
    history.push({ date, gross, net, cost });
    points.push({ date, value: gross, cost, live: i === 0 });
  }

  return {
    slabs,
    kpis: {
      totalGross,
      totalNet,
      totalCost,
      unrealizedPnl,
      unrealizedPnlPct: totalCost > 0 ? Math.round(((unrealizedPnl / totalCost) * 100) * 100) / 100 : 0,
      activeArbitrageSpreads: 0,
      slabCount: slabs.length,
      optimizerUpliftTotal,
      ...bestPlaceToSell(slabs, totalNet, optimizerUpliftTotal),
    },
    byVault,
    byCategory,
    history,
    locations,
    grossGain: {
      value: totalGross,
      cost: totalCost,
      gain: totalGross - totalCost,
      gainPct: totalCost > 0 ? Math.round((((totalGross - totalCost) / totalCost) * 100) * 100) / 100 : 0,
    },
    snapshots: { available: true, points },
    limits: {
      maxSlabs: 500,
      insuranceReport: true,
      maxVaults: Infinity,
      exitOptimizer: true,
      csvExport: true,
      arbitrageScanner: true,
      bulkImport: true,
      spreadAlerts: true,
      maxWatchlist: 50,
      maxWantList: 50,
      legacy: "full",
      legacyPreviewSlabs: 3,
    },
  };
}

export const LOC_LABEL: Record<ExampleLoc, string> = {
  psa_vault: "PSA Vault",
  courtyard: "Courtyard",
  ebay_vault: "eBay Vault",
  fanatics: "Fanatics Collect",
  physical: "Your safe",
};
