/** Grade Check knobs. Change numbers here, not in code. */
export const GRADE_CHECK = {
  /** Free plan: checks per calendar month (UTC). Pro / Flipper are unlimited. */
  freeChecksPerMonth: 3,
  /** Verdict rules: gain ≥ this and confidence not low → GRADE IT. */
  gradeItMinGain: 15,
  /** Gain below this → SELL RAW. Between the two → KEEP. */
  sellRawBelowGain: 0,
  /** Batch mode (Pro): cards per stack. */
  batchMax: 20,
  /** Starting defaults until the user saves their own. */
  defaultFee: 25,
  defaultShipping: 15,
  /** Longest photo side sent to the server / model (px). */
  maxImageSide: 1600,
  /** Local photo checks, run before any AI call (saves money, no guessing). */
  /** Share of blown-out pixels (≥ glareLevel) that counts as glare. Tune with real photos. */
  glareLevel: 252,
  glareMaxFraction: 0.03,
  /** Laplacian variance on a 256px-wide copy; below this = blurry. */
  blurMinVariance: 25,
} as const;

/** Grades shown in the price form (PSA 1–10). */
export const PRICE_GRADES = [10, 9, 8, 7, 6, 5] as const;

export const GRADE_CHECK_FINE_PRINT =
  "Grades are estimates from your photos, not a promise of what PSA or any grader will give. Prices are recent sales and can change. SlabVault isn't affiliated with PSA, eBay, Courtyard or Fanatics.";

export const NON_AFFILIATION = "SlabVault isn't affiliated with PSA, eBay, Courtyard or Fanatics.";
