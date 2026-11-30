/**
 * "% under recent sales": only when a real median AND its source are recorded.
 * Never invents a discount. Returns a whole-number percent or null.
 */
export function discountPct(d: { price: number; recent_sales_median: number | null; median_source: string | null }): number | null {
  if (d.recent_sales_median == null || !d.median_source) return null;
  if (!(d.recent_sales_median > 0) || !(d.price > 0) || d.price >= d.recent_sales_median) return null;
  const pct = Math.floor(((d.recent_sales_median - d.price) / d.recent_sales_median) * 100);
  return pct >= 1 ? pct : null;
}
