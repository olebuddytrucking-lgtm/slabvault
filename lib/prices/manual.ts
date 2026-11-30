import type { GradedValues } from "@/types/database";
import type { PriceQuery, PriceQuote, PriceSource } from "@/lib/prices/types";

const clean = (v: number | null | undefined) => (v != null && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined);

export function cleanGradedValues(values: GradedValues): GradedValues {
  const out: GradedValues = {};
  for (const [k, v] of Object.entries(values)) {
    const g = Number(k);
    const c = clean(v);
    if (Number.isInteger(g) && g >= 1 && g <= 10 && c != null) out[String(g)] = c;
  }
  return out;
}

/** The user types the raw value and graded values; their last graded values are remembered as defaults. */
export class ManualPriceSource implements PriceSource {
  readonly id = "manual" as const;
  readonly label = "Your prices";
  readonly enabled = true;
  constructor(
    private entered: { rawValue: number; gradedValues: GradedValues },
    private defaults: GradedValues = {},
  ) {}

  async getPrices(_query: PriceQuery): Promise<PriceQuote> {
    void _query;
    const graded = cleanGradedValues({ ...this.defaults, ...this.entered.gradedValues });
    return { rawValue: clean(this.entered.rawValue) ?? 0, gradedValues: graded, source: "manual", asOf: new Date().toISOString() };
  }
}
