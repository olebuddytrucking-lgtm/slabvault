import type { GradeConfidence, GradeProbability } from "@/types/database";

export type ImageQuality = "good" | "fair" | "poor";

export interface CombineInput {
  centeringCap: number;
  corners: number;
  edges: number;
  surface: number;
  imageQuality: ImageQuality;
  hasBack: boolean;
}

export interface GradeEstimate {
  /** Top 3 grades, highest grade first, whole percents summing to 100. */
  distribution: GradeProbability[];
  low: number;
  high: number;
  /** e.g. "PSA 8–9" (or "PSA 9" when the range is one grade). */
  rangeLabel: string;
  confidence: GradeConfidence;
  /** Internal centre of the estimate (not shown as a promise). */
  center: number;
  /** Hard ceiling: centering cap and weakest factor. */
  ceiling: number;
}

const clampScore = (n: number) => Math.min(10, Math.max(1, Number.isFinite(n) ? n : 1));

/** Abramowitz–Stegun erf approximation (max error ~1.5e-7). */
function erf(x: number): number {
  const s = Math.sign(x);
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
const cdf = (x: number, mu: number, sigma: number) => 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));

/** Rounds fractions to whole percents that sum exactly to 100 (largest remainder). */
export function toWholePercents(weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return weights.map((_, i) => (i === 0 ? 100 : 0));
  const raw = weights.map((w) => (w / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left -= 1;
  }
  return floors;
}

const downgrade = (c: GradeConfidence): GradeConfidence => (c === "high" ? "medium" : "low");

/**
 * Overall grade is capped by the weakest factor and by centering. We place a
 * bell curve under that ceiling, keep the 3 most likely grades and normalise.
 */
export function combineGrade(input: CombineInput): GradeEstimate {
  const scores = [clampScore(input.corners), clampScore(input.edges), clampScore(input.surface)];
  const weakest = Math.min(...scores);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const cap = Math.min(10, Math.max(1, Math.floor(input.centeringCap)));
  const ceiling = Math.max(1, Math.min(cap, Math.floor(weakest + 0.5)));
  const center = Math.min(ceiling, (weakest + mean) / 2);
  const sigma = (input.imageQuality === "good" ? 0.6 : 0.85) + (input.hasBack ? 0 : 0.15);

  const weights: { grade: number; w: number }[] = [];
  for (let g = 1; g <= ceiling; g++) {
    const lo = g === 1 ? -Infinity : g - 0.5;
    const hi = g === ceiling ? Infinity : g + 0.5;
    weights.push({ grade: g, w: cdf(hi, center, sigma) - cdf(lo, center, sigma) });
  }
  const top = weights.sort((a, b) => b.w - a.w || b.grade - a.grade).slice(0, 3);
  const pcts = toWholePercents(top.map((t) => t.w));
  const distribution = top
    .map((t, i) => ({ grade: t.grade, pct: pcts[i] ?? 0 }))
    .filter((d) => d.pct > 0)
    .sort((a, b) => b.grade - a.grade);

  const likely = distribution.filter((d) => d.pct >= 15);
  const range = likely.length ? likely : distribution.slice(0, 1);
  const low = Math.min(...range.map((d) => d.grade));
  const high = Math.max(...range.map((d) => d.grade));

  const best = Math.max(...distribution.map((d) => d.pct));
  let confidence: GradeConfidence = best >= 60 ? "high" : best >= 40 ? "medium" : "low";
  if (input.imageQuality === "fair") confidence = downgrade(confidence);
  if (input.imageQuality === "poor") confidence = "low";
  if (!input.hasBack && confidence === "high") confidence = "medium";

  return { distribution, low, high, rangeLabel: low === high ? `PSA ${high}` : `PSA ${low}–${high}`, confidence, center, ceiling };
}

export function rangeLabelOf(distribution: GradeProbability[]): string {
  if (!distribution.length) return "—";
  const likely = distribution.filter((d) => d.pct >= 15);
  const r = likely.length ? likely : distribution;
  const low = Math.min(...r.map((d) => d.grade));
  const high = Math.max(...r.map((d) => d.grade));
  return low === high ? `PSA ${high}` : `PSA ${low}–${high}`;
}
