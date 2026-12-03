// Pure fair-value math (no I/O). Spec: median of same card + grader + grade sales in the last
// 90 days (180 when fewer than 3), outliers outside 1.5×IQR ignored, confidence by sale count.
//
// The caller passes comps ALREADY filtered to one exact card_key + grader + grade pool.
// Nothing in here can see another grade's sales, so a PSA 9 sale can never move a PSA 10 value.

export type Confidence = "high" | "medium" | "low" | "none";
export type CompSource = "manual" | "ebay_sold" | "other";
export type ValueBasis = "sales" | "your_value" | "cost_basis";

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
  /** True when the signed-in user entered this sale (so they can delete it). */
  mine?: boolean;
}

export interface FairValueInput {
  comps: PriceComp[];
  /** YYYY-MM-DD (UTC). */
  today: string;
  myValue?: number | null;
  costBasis?: number | null;
  /** Max sales one contributor can add to a pool's window (shared manual comps). Default 3. */
  maxPerContributor?: number;
}

export interface FairValueResult {
  /** Sales-based value, or the fallback (your value / cost basis) when confidence is None. */
  value: number | null;
  confidence: Confidence;
  /** Sales actually used (after the window, the contributor cap and outlier trimming). */
  n: number;
  windowDays: 90 | 180;
  /** Sales used, oldest first (for the chart). */
  used: PriceComp[];
  /** Sales in the window that were ignored as outliers. */
  outliers: PriceComp[];
  basis: ValueBasis;
}

export const PRIMARY_WINDOW_DAYS = 90;
export const WIDE_WINDOW_DAYS = 180;
export const MIN_FOR_PRIMARY = 3;
export const DEFAULT_MAX_PER_CONTRIBUTOR = 3;

export function confidenceFor(n: number): Confidence {
  if (n >= 8) return "high";
  if (n >= 3) return "medium";
  if (n >= 1) return "low";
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

export function computeFairValue(input: FairValueInput): FairValueResult {
  const max = input.maxPerContributor ?? DEFAULT_MAX_PER_CONTRIBUTOR;
  const valid = input.comps.filter((c) => Number.isFinite(c.price) && c.price > 0 && /^\d{4}-\d{2}-\d{2}$/.test(c.date));

  let windowDays: 90 | 180 = PRIMARY_WINDOW_DAYS;
  let pool = capPerContributor(inWindow(valid, input.today, PRIMARY_WINDOW_DAYS), max);
  if (pool.length < MIN_FOR_PRIMARY) {
    windowDays = WIDE_WINDOW_DAYS;
    pool = capPerContributor(inWindow(valid, input.today, WIDE_WINDOW_DAYS), max);
  }

  const { kept, outliers } = splitOutliers(pool);
  const n = kept.length;
  const confidence = confidenceFor(n);
  const used = [...kept].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  if (n > 0) {
    const med = medianOf(kept.map((c) => c.price));
    return { value: med == null ? null : round2(med), confidence, n, windowDays, used, outliers, basis: "sales" };
  }
  const my = input.myValue == null ? null : Number(input.myValue);
  if (my != null && Number.isFinite(my)) return { value: my, confidence, n: 0, windowDays, used: [], outliers, basis: "your_value" };
  const cost = input.costBasis == null ? null : Number(input.costBasis);
  return { value: cost != null && Number.isFinite(cost) ? cost : null, confidence, n: 0, windowDays, used: [], outliers, basis: "cost_basis" };
}

// ─── Display wording (shared by UI and tests) ────────────────────────────────

export const CONFIDENCE_LABELS: Record<Confidence, string> = { high: "High", medium: "Medium", low: "Low", none: "None" };

/** Headline label for a value. Never says "market" when there are no sales. */
export function valueLabel(r: Pick<FairValueResult, "basis">): string {
  if (r.basis === "sales") return "Sales-based value";
  if (r.basis === "your_value") return "Your value";
  return "Cost basis";
}

/** "Based on 5 sales, last 90 days" or "Your value · no sales yet". */
export function valueSubline(r: Pick<FairValueResult, "basis" | "n" | "windowDays">): string {
  if (r.basis === "sales") return `Based on ${r.n} sale${r.n === 1 ? "" : "s"}, last ${r.windowDays} days`;
  if (r.basis === "your_value") return "Your value · no sales yet";
  return "Cost basis · no sales yet";
}
