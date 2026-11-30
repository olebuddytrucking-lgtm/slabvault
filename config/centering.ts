/**
 * Centering → highest achievable grade. Tune these freely.
 * `worstPct` is the larger share on the worse axis: 55 means 55/45.
 * A side qualifies for `maxGrade` when its worse axis is at or under `worstPct`.
 */
export interface CenteringStep {
  worstPct: number;
  maxGrade: number;
}

/** Front: within 55/45 → 10, 60/40 → 9, 65/35 → 8, 70/30 → 7 ... */
export const FRONT_CENTERING: CenteringStep[] = [
  { worstPct: 55, maxGrade: 10 },
  { worstPct: 60, maxGrade: 9 },
  { worstPct: 65, maxGrade: 8 },
  { worstPct: 70, maxGrade: 7 },
  { worstPct: 75, maxGrade: 6 },
  { worstPct: 80, maxGrade: 5 },
  { worstPct: 85, maxGrade: 4 },
  { worstPct: 90, maxGrade: 3 },
];
export const FRONT_CENTERING_FLOOR = 2;

/** Back is judged more loosely: 75/25 → 10, 90/10 → 9. */
export const BACK_CENTERING: CenteringStep[] = [
  { worstPct: 75, maxGrade: 10 },
  { worstPct: 90, maxGrade: 9 },
];
export const BACK_CENTERING_FLOOR = 8;
