import "server-only";
// Server glue: load the shared comp pools for many slabs/wants at once and compute fair values.
// Everything returned from here to the browser goes through toPublicComps(), which drops the
// contributor id and other users' links.
import { cardKeyFromSpec, poolId } from "@/lib/pricing/cardKey";
import { computeFairValue, splitOutliers, type FairValueResult } from "@/lib/pricing/fairValue";
import type { PoolRef, PricingStore, StoredComp } from "@/lib/pricing/store";
import type { PricingSummary, PublicComp } from "@/lib/pricing/types";
import type { CardSpec, Grader } from "@/types/database";

export const utcToday = () => new Date().toISOString().slice(0, 10);
export const daysBefore = (isoDate: string, days: number) => new Date(Date.parse(`${isoDate}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

export interface SlabForPricing {
  id: string;
  spec: Pick<CardSpec, "year" | "brand_set" | "card_number" | "variant" | "grader" | "grade">;
  my_value?: number | null;
  cost_basis: number;
}

export function poolForSpec(spec: SlabForPricing["spec"]): PoolRef | null {
  const cardKey = cardKeyFromSpec(spec);
  return cardKey ? { cardKey, grader: spec.grader, grade: Number(spec.grade) } : null;
}

export function summarize(pool: PoolRef | null, grader: Grader, grade: number, r: FairValueResult): PricingSummary {
  return { cardKey: pool?.cardKey ?? null, grader, grade, value: r.value, confidence: r.confidence, n: r.n, windowDays: r.windowDays, basis: r.basis };
}

/** Browser-safe comps: no contributor, and links only for the viewer's own entries. */
export function toPublicComps(comps: StoredComp[], r: FairValueResult, viewerId: string): PublicComp[] {
  const usedIds = new Set(r.used.map((c) => c.id));
  const outlierIds = new Set(r.outliers.map((c) => c.id));
  return [...comps]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((c) => {
      const mine = c.addedBy != null && c.addedBy === viewerId;
      return {
        id: c.id,
        price: c.price,
        date: c.date,
        source: c.source,
        mine,
        outlier: outlierIds.has(c.id),
        used: usedIds.has(c.id),
        url: mine ? c.url : null,
      };
    });
}

export interface FairValueBundle {
  available: boolean;
  /** keyed by slab id */
  results: Map<string, { pool: PoolRef | null; result: FairValueResult; comps: StoredComp[] }>;
}

export async function fairValuesForSlabs(store: PricingStore, slabs: SlabForPricing[], today = utcToday()): Promise<FairValueBundle> {
  const pools = slabs.map((s) => poolForSpec(s.spec));
  const refs = pools.filter((p): p is PoolRef => p != null);
  const { available, byPool } = await store.listPoolComps(refs, daysBefore(today, 181));
  const results: FairValueBundle["results"] = new Map();
  slabs.forEach((s, i) => {
    const pool = pools[i] ?? null;
    const comps = pool ? byPool.get(poolId(pool.cardKey, pool.grader, pool.grade)) ?? [] : [];
    const result = computeFairValue({ comps, today, myValue: s.my_value ?? null, costBasis: s.cost_basis });
    results.set(s.id, { pool, result, comps });
  });
  return { available, results };
}

/** Values at each grade of a want item's range (0.5 steps). */
export async function fairValuesForPools(store: PricingStore, pools: PoolRef[], today = utcToday()) {
  const { available, byPool } = await store.listPoolComps(pools, daysBefore(today, 181));
  const out = new Map<string, FairValueResult>();
  for (const p of pools) {
    const id = poolId(p.cardKey, p.grader, p.grade);
    out.set(id, computeFairValue({ comps: byPool.get(id) ?? [], today }));
  }
  return { available, byPool: out };
}

export { splitOutliers };
