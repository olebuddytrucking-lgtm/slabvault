// Pure portfolio math (no server-only imports) so it can be unit-tested and reused by the cron + PDF.
import type { LocationBreakdown, PortfolioSnapshot, SnapshotPoint, VaultCode } from "@/types/database";

export type ValueSource = "market" | "my_value" | "cost_basis";

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const finiteOr = (v: unknown, fallback: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
};

/**
 * What a single slab is worth today: live market quote, else the owner's own estimate
 * (`my_value`, migration 003 — may be missing/undefined), else what they paid.
 */
export function slabValue(input: { marketValue?: number | null; myValue?: number | null; costBasis?: number | null }): {
  value: number;
  source: ValueSource;
} {
  const market = finiteOr(input.marketValue, Number.NaN);
  if (Number.isFinite(market) && market > 0) return { value: r2(market), source: "market" };
  const mine = finiteOr(input.myValue, Number.NaN);
  if (Number.isFinite(mine) && mine >= 0 && input.myValue != null) return { value: r2(mine), source: "my_value" };
  return { value: r2(Math.max(0, finiteOr(input.costBasis, 0))), source: "cost_basis" };
}

export const gainPct = (gain: number, cost: number) => (cost > 0 ? r2((gain / cost) * 100) : 0);

export interface ValuedItem {
  vault: VaultCode | string;
  value: number;
  cost: number;
}

export interface PortfolioSummary {
  totalValue: number;
  totalCost: number;
  gain: number;
  gainPct: number;
  count: number;
  byLocation: LocationBreakdown[];
  byVault: Partial<Record<VaultCode, number>>;
}

/** Totals, gain/loss vs cost basis, and a per-location breakdown (largest value first). */
export function summarizePortfolio(items: ValuedItem[], labels: Record<string, string>): PortfolioSummary {
  const map = new Map<string, { count: number; value: number; cost: number }>();
  let totalValue = 0;
  let totalCost = 0;
  for (const it of items) {
    const value = Math.max(0, finiteOr(it.value, 0));
    const cost = Math.max(0, finiteOr(it.cost, 0));
    totalValue += value;
    totalCost += cost;
    const row = map.get(it.vault) ?? { count: 0, value: 0, cost: 0 };
    row.count += 1;
    row.value += value;
    row.cost += cost;
    map.set(it.vault, row);
  }
  totalValue = r2(totalValue);
  totalCost = r2(totalCost);
  const byLocation: LocationBreakdown[] = [...map.entries()]
    .map(([key, row]) => {
      const value = r2(row.value);
      const cost = r2(row.cost);
      const gain = r2(value - cost);
      return {
        key,
        label: labels[key] ?? key,
        count: row.count,
        value,
        cost,
        gain,
        gainPct: gainPct(gain, cost),
        share: totalValue > 0 ? r2((value / totalValue) * 100) : 0,
      };
    })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const gain = r2(totalValue - totalCost);
  return {
    totalValue,
    totalCost,
    gain,
    gainPct: gainPct(gain, totalCost),
    count: items.length,
    byLocation,
    byVault: Object.fromEntries(byLocation.map((l) => [l.key, l.value])) as Partial<Record<VaultCode, number>>,
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Chart series from stored daily snapshots: sorted, one point per day (latest row wins),
 * limited to the last `days` days (0 = all), with today's live value replacing/adding today's point.
 */
export function buildSnapshotSeries(
  snapshots: Pick<PortfolioSnapshot, "snapshot_date" | "total_value" | "total_cost">[],
  opts: { today: string; live?: { value: number; cost: number } | null; days?: number },
): SnapshotPoint[] {
  const byDate = new Map<string, SnapshotPoint>();
  for (const s of snapshots) {
    const date = String(s.snapshot_date).slice(0, 10);
    if (!DATE_RE.test(date) || date > opts.today) continue;
    byDate.set(date, { date, value: r2(finiteOr(s.total_value, 0)), cost: r2(finiteOr(s.total_cost, 0)) });
  }
  if (opts.live) byDate.set(opts.today, { date: opts.today, value: r2(opts.live.value), cost: r2(opts.live.cost), live: true });
  let points = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (opts.days && opts.days > 0) {
    const cutoff = addDays(opts.today, -(opts.days - 1));
    points = points.filter((p) => p.date >= cutoff);
  }
  return points;
}

/** Change from the first to the last point of a series. */
export function seriesChange(points: SnapshotPoint[]): { abs: number; pct: number } {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || points.length < 2) return { abs: 0, pct: 0 };
  const abs = r2(last.value - first.value);
  return { abs, pct: first.value > 0 ? r2((abs / first.value) * 100) : 0 };
}

export function addDays(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export const utcToday = (now = new Date()) => now.toISOString().slice(0, 10);

/** Build the row the cron stores for one user. */
export function snapshotRow(userId: string, date: string, summary: PortfolioSummary): PortfolioSnapshot {
  return {
    user_id: userId,
    snapshot_date: date,
    total_value: summary.totalValue,
    total_cost: summary.totalCost,
    slab_count: summary.count,
    by_vault: summary.byVault,
  };
}
