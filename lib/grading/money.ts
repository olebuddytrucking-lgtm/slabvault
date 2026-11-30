import { GRADE_CHECK } from "@/config/grade-check";
import type { GradeConfidence, GradeProbability, GradeVerdict, GradedValues } from "@/types/database";

export interface MoneyInput {
  distribution: GradeProbability[];
  confidence: GradeConfidence;
  rawValue: number;
  gradedValues: GradedValues;
  fee: number;
  shipping: number;
}

export interface MoneyResult {
  expectedValue: number;
  gain: number;
  verdict: GradeVerdict;
  reason: string;
  /** No prices entered at all: verdict is KEEP until they are. */
  needsPrices: boolean;
  /** Value used for each grade in the distribution (after filling gaps). */
  valuesUsed: { grade: number; value: number }[];
}

const cents = (n: number) => Math.round(n * 100) / 100;
const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
const usd = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;

/**
 * Value at a grade. If the user skipped that grade, use the nearest lower grade
 * they priced (a 9 is worth at least an 8); with nothing lower, fall back to raw.
 */
export function valueAtGrade(grade: number, values: GradedValues, rawValue: number): number {
  for (let g = grade; g >= 1; g--) {
    const v = values[String(g)];
    if (v != null && Number.isFinite(v) && v > 0) return v;
  }
  return pos(rawValue);
}

export function computeMoney(input: MoneyInput): MoneyResult {
  const raw = pos(input.rawValue);
  const fee = pos(input.fee);
  const shipping = pos(input.shipping);
  const anyGraded = Object.values(input.gradedValues).some((v) => v != null && v > 0);
  const totalPct = input.distribution.reduce((a, d) => a + d.pct, 0) || 100;

  const valuesUsed = input.distribution.map((d) => ({ grade: d.grade, value: valueAtGrade(d.grade, input.gradedValues, raw) }));
  const expectedValue = cents(input.distribution.reduce((sum, d, i) => sum + (d.pct / totalPct) * (valuesUsed[i]?.value ?? 0), 0));
  const gain = cents(expectedValue - fee - shipping - raw);

  if (raw === 0 && !anyGraded) {
    return { expectedValue, gain, verdict: "keep", reason: "Add what it sells for raw and graded to get a verdict.", needsPrices: true, valuesUsed };
  }
  if (gain >= GRADE_CHECK.gradeItMinGain && input.confidence !== "low") {
    return { expectedValue, gain, verdict: "grade_it", reason: `Expected to be worth about ${usd(gain)} more graded than sold raw, after fees and shipping.`, needsPrices: false, valuesUsed };
  }
  if (gain < GRADE_CHECK.sellRawBelowGain) {
    return { expectedValue, gain, verdict: "sell_raw", reason: `Grading would likely leave you about ${usd(gain)} worse off than selling raw, after fees and shipping.`, needsPrices: false, valuesUsed };
  }
  const reason =
    gain >= GRADE_CHECK.gradeItMinGain
      ? `Could gain about ${usd(gain)}, but we're not confident in the photos. Keep it, or check again with better photos.`
      : `Only about ${usd(gain)} better graded after costs. Keep it, or check again with better photos.`;
  return { expectedValue, gain, verdict: "keep", reason, needsPrices: false, valuesUsed };
}

export const VERDICT_LABEL: Record<GradeVerdict, string> = { grade_it: "Grade it", sell_raw: "Sell raw", keep: "Keep" };
