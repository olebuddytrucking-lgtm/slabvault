// Pure fair-value math (no I/O). One collector = one vote:
//  1. Only sales of ONE exact card_key + grader + grade pool (the caller filters), in the last
//     90 days (180 when fewer than MIN_COLLECTORS collectors have sales in 90).
//  2. Each collector's most recent MAX_SALES_PER_COLLECTOR sales count; their median is their vote.
//     Sales from accounts under MIN_ACCOUNT_AGE_DAYS don't count toward the shared value.
//  3. Outlier votes are dropped (fewer than SMALL_POOL_COLLECTORS: over 2x / under 0.5x the median of
//     the others; otherwise Tukey fences on the votes).
//  4. The shared value is the median of the remaining votes, shown only with at least
//     MIN_COLLECTORS_FOR_SHARED_VALUE collectors. Below that, a collector sees their own value
//     ("Based on your sales only") and everyone else sees "Not enough sales yet".
// Raw sales are never averaged. Nothing in here can see another grade's sales.
import {
  CONFIDENCE_BY_COLLECTORS,
  MAX_SALES_PER_COLLECTOR,
  MIN_COLLECTORS_FOR_SHARED_VALUE,
  OUTLIER_HIGH_X,
  OUTLIER_LOW_X,
  SMALL_POOL_COLLECTORS,
} from "@/config/pricing-pool";

export type Confidence = "high" | "medium" | "low" | "none";
export type CompSource = "manual" | "ebay_sold" | "other";
export type ValueBasis = "sales" | "own_sales" | "your_value" | "cost_basis";

export interface PriceComp {
  id: string;
  /** Sale price in USD. */
  price: number;
  /** YYYY-MM-DD (UTC). */
  date: string;
  source: CompSource;
  /**
   * Opaque server-side contributor id, used ONLY to cap how many of one person's sales
   * count. Stripped before anything is sent to the browser.
   */
  contributor?: string | null;
  /** True when the signed-in user entered this sale (so they can delete it, and see their own value). */
  mine?: boolean;
  /** False when the account that added it is too new to count toward shared values. Default true. */
  eligible?: boolean;
}

export interface FairValueInput {
  comps: PriceComp[];
  /** YYYY-MM-DD (UTC). */
  today: string;
  myValue?: number | null;
  costBasis?: number | null;
  /** Max sales one contributor can add to a pool's window (shared manual comps). Default 3. */
  maxPerContributor?: number;
  /** Override MIN_COLLECTORS_FOR_SHARED_VALUE (tests). */
  minCollectors?: number;
}

export interface FairValueResult {
  /** Shared value, your own sales value, or the fallback (your value / cost basis). */
  value: number | null;
  /** Based on collectors (M), not sales. */
  confidence: Confidence;
  /** Sales actually used (after the window, the contributor cap, account age and outlier trimming). */
  n: number;
  /** Different collectors behind the value (M). 1 for "your sales only", 0 with no sales. */
  collectors: number;
  windowDays: 90 | 180;
  /** Sales used, oldest first (for the chart). */
  used: PriceComp[];
  /** Sales in the window that were ignored as outliers. */
  outliers: PriceComp[];
  basis: ValueBasis;
}

export const PRIMARY_WINDOW_DAYS = 90;
export const WIDE_WINDOW_DAYS = 180;
export const MIN_FOR_PRIMARY = MIN_COLLECTORS_FOR_SHARED_VALUE;
export const DEFAULT_MAX_PER_CONTRIBUTOR = MAX_SALES_PER_COLLECTOR;

/** Confidence from the number of COLLECTORS behind a shared value. */
export function confidenceFor(collectors: number, minCollectors: number = MIN_COLLECTORS_FOR_SHARED_VALUE): Confidence {
  if (collectors >= CONFIDENCE_BY_COLLECTORS.high) return "high";
  if (collectors >= CONFIDENCE_BY_COLLECTORS.medium) return "medium";
  if (collectors >= minCollectors) return "low";
  return "none";
}

const DAY_MS = 86_400_000;
export function ageDays(date: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS);
}

/** Deterministic order: price, then date, then id. */
export function sortComps(comps: PriceComp[]): PriceComp[] {
  return [...comps].sort((a, b) => a.price - b.price || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Excel QUARTILE.INC (linear interpolation). `sorted` must be ascending. */
export function quartileInc(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** Tukey fences, inclusive: keep Q1 − 1.5·IQR ≤ price ≤ Q3 + 1.5·IQR. */
export function splitOutliers(comps: PriceComp[]): { kept: PriceComp[]; outliers: PriceComp[] } {
  const sorted = sortComps(comps);
  if (sorted.length < 2) return { kept: sorted, outliers: [] };
  const prices = sorted.map((c) => c.price);
  const q1 = quartileInc(prices, 0.25);
  const q3 = quartileInc(prices, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  const eps = 1e-9;
  const kept: PriceComp[] = [];
  const outliers: PriceComp[] = [];
  for (const c of sorted) (c.price >= lo - eps && c.price <= hi + eps ? kept : outliers).push(c);
  return { kept, outliers };
}

export function medianOf(sortedPrices: number[]): number | null {
  if (sortedPrices.length === 0) return null;
  const mid = Math.floor(sortedPrices.length / 2);
  return sortedPrices.length % 2 === 0 ? (sortedPrices[mid - 1]! + sortedPrices[mid]!) / 2 : sortedPrices[mid]!;
}

/**
 * Shared comps safety: one contributor's sales count at most `max` times per pool
 * (their most recent ones). Automatic rows (no contributor) are not capped.
 */
export function capPerContributor(comps: PriceComp[], max: number = DEFAULT_MAX_PER_CONTRIBUTOR): PriceComp[] {
  const byNewest = [...comps].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const seen = new Map<string, number>();
  const out: PriceComp[] = [];
  for (const c of byNewest) {
    if (!c.contributor) {
      out.push(c);
      continue;
    }
    const k = seen.get(c.contributor) ?? 0;
    if (k >= max) continue;
    seen.set(c.contributor, k + 1);
    out.push(c);
  }
  return out;
}

function inWindow(comps: PriceComp[], today: string, days: number) {
  // A sale dated "tomorrow" in UTC can happen for US evening entries; allow 1 day of skew.
  return comps.filter((c) => {
    const age = ageDays(c.date, today);
    return age >= -1 && age <= days;
  });
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** One vote per collector. Automatic rows (no contributor) each count as their own source. */
export interface CollectorVote {
  key: string;
  comps: PriceComp[];
  median: number;
}

export function votesOf(comps: PriceComp[]): CollectorVote[] {
  const groups = new Map<string, PriceComp[]>();
  for (const c of comps) {
    const key = c.contributor ? `u:${c.contributor}` : `a:${c.id}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({ key, comps: list, median: medianOf(list.map((c) => c.price).sort((x, y) => x - y))! }))
    .sort((a, b) => a.median - b.median || a.key.localeCompare(b.key));
}

/** True when `price` is over OUTLIER_HIGH_X or under OUTLIER_LOW_X of `reference`. */
export function outsideNormalRange(price: number, reference: number | null): boolean {
  if (reference == null || !(reference > 0)) return false;
  const r = price / reference;
  return r > OUTLIER_HIGH_X || r < OUTLIER_LOW_X;
}

/**
 * Drop outlier VOTES. With fewer than SMALL_POOL_COLLECTORS: a vote over 2x or under 0.5x the median
 * of the OTHER votes is dropped, the most extreme first, then re-checked (so 10, 10, 1000 drops 1000,
 * not the two 10s). With more: Tukey fences on the votes.
 */
export function splitOutlierVotes(votes: CollectorVote[]): { kept: CollectorVote[]; outliers: CollectorVote[] } {
  if (votes.length >= SMALL_POOL_COLLECTORS) {
    const asComps = votes.map((v) => ({ id: v.key, price: v.median, date: "2000-01-01", source: "other" as const }));
    const { kept } = splitOutliers(asComps);
    const keep = new Set(kept.map((c) => c.id));
    return { kept: votes.filter((v) => keep.has(v.key)), outliers: votes.filter((v) => !keep.has(v.key)) };
  }
  let kept = [...votes];
  const outliers: CollectorVote[] = [];
  while (kept.length >= 2) {
    const scored = kept.map((v) => {
      const others = kept.filter((o) => o !== v).map((o) => o.median).sort((x, y) => x - y);
      const ref = medianOf(others)!;
      return { v, bad: outsideNormalRange(v.median, ref), dev: Math.abs(Math.log(v.median / ref)) };
    });
    const bad = scored.filter((x) => x.bad);
    if (bad.length === 0) break;
    const worst = Math.max(...bad.map((x) => x.dev));
    const drop = new Set(bad.filter((x) => worst - x.dev < 1e-9).map((x) => x.v));
    outliers.push(...drop);
    kept = kept.filter((v) => !drop.has(v));
  }
  return { kept, outliers };
}

const distinctCollectors = (comps: PriceComp[]) => votesOf(comps).length;

export function computeFairValue(input: FairValueInput): FairValueResult {
  const max = input.maxPerContributor ?? DEFAULT_MAX_PER_CONTRIBUTOR;
  const minCollectors = input.minCollectors ?? MIN_COLLECTORS_FOR_SHARED_VALUE;
  const valid = input.comps.filter((c) => Number.isFinite(c.price) && c.price > 0 && /^\d{4}-\d{2}-\d{2}$/.test(c.date));
  const shareable = (cs: PriceComp[]) => cs.filter((c) => c.eligible !== false);

  let windowDays: 90 | 180 = PRIMARY_WINDOW_DAYS;
  let pool = capPerContributor(inWindow(valid, input.today, PRIMARY_WINDOW_DAYS), max);
  if (distinctCollectors(shareable(pool)) < minCollectors) {
    windowDays = WIDE_WINDOW_DAYS;
    pool = capPerContributor(inWindow(valid, input.today, WIDE_WINDOW_DAYS), max);
  }

  const { kept, outliers } = splitOutlierVotes(votesOf(shareable(pool)));
  const outlierComps = outliers.flatMap((v) => v.comps);
  const byDate = (cs: PriceComp[]) => [...cs].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  if (kept.length >= minCollectors) {
    const used = byDate(kept.flatMap((v) => v.comps));
    const med = medianOf(kept.map((v) => v.median).sort((x, y) => x - y));
    return { value: med == null ? null : round2(med), confidence: confidenceFor(kept.length, minCollectors), n: used.length, collectors: kept.length, windowDays, used, outliers: outlierComps, basis: "sales" };
  }

  // Not enough collectors for a shared value: the viewer sees only their own sales (if any).
  const own = pool.filter((c) => c.mine);
  if (own.length > 0) {
    const med = medianOf(own.map((c) => c.price).sort((x, y) => x - y));
    return { value: med == null ? null : round2(med), confidence: "low", n: own.length, collectors: 1, windowDays, used: byDate(own), outliers: [], basis: "own_sales" };
  }
  const my = input.myValue == null ? null : Number(input.myValue);
  if (my != null && Number.isFinite(my)) return { value: my, confidence: "none", n: 0, collectors: 0, windowDays, used: [], outliers: outlierComps, basis: "your_value" };
  const cost = input.costBasis == null ? null : Number(input.costBasis);
  return { value: cost != null && Number.isFinite(cost) ? cost : null, confidence: "none", n: 0, collectors: 0, windowDays, used: [], outliers: outlierComps, basis: "cost_basis" };
}

/** Median of the OTHER collectors' votes (eligible sales, capped), for auto-flagging a new sale. */
export function othersReference(comps: PriceComp[], today: string, excludeContributor: string | null): number | null {
  const pool = capPerContributor(inWindow(comps.filter((c) => c.eligible !== false && c.contributor !== excludeContributor), today, WIDE_WINDOW_DAYS));
  const votes = votesOf(pool);
  return votes.length ? medianOf(votes.map((v) => v.median).sort((x, y) => x - y)) : null;
}

// ─── Display wording (shared by UI and tests) ────────────────────────────────

export const CONFIDENCE_LABELS: Record<Confidence, string> = { high: "High", medium: "Medium", low: "Low", none: "None" };

/** Headline label for a value. Never says "market" when there are no sales. */
export function valueLabel(r: Pick<FairValueResult, "basis">): string {
  if (r.basis === "sales") return "Sales-based value";
  if (r.basis === "own_sales") return "Your sales only";
  if (r.basis === "your_value") return "Your value";
  return "Cost basis";
}

export const NOT_ENOUGH_SALES = "Not enough sales yet";
export const YOUR_SALES_ONLY = "Based on your sales only";

/** "Based on 5 sales from 3 collectors", "Based on your sales only" or "Your value · Not enough sales yet". */
export function valueSubline(r: Pick<FairValueResult, "basis" | "n" | "collectors">): string {
  if (r.basis === "sales") return `Based on ${r.n} sale${r.n === 1 ? "" : "s"} from ${r.collectors} collector${r.collectors === 1 ? "" : "s"}`;
  if (r.basis === "own_sales") return YOUR_SALES_ONLY;
  if (r.basis === "your_value") return `Your value · ${NOT_ENOUGH_SALES}`;
  return `Cost basis · ${NOT_ENOUGH_SALES}`;
}
