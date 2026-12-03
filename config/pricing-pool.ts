// ─────────────────────────────────────────────────────────────────────────────
// Shared sales pool rules (one collector = one vote). Change a number here and redeploy.
// Used by lib/pricing/fairValue.ts (pure math), the store (account age) and the FAQ copy.
// ─────────────────────────────────────────────────────────────────────────────

/** A shared value is shown to others only when at least this many DIFFERENT collectors count. */
export const MIN_COLLECTORS_FOR_SHARED_VALUE = 3;

/** Below this many collectors, a collector's median is dropped when it's over HIGH_X or under LOW_X the others' median. */
export const SMALL_POOL_COLLECTORS = 5;
export const OUTLIER_HIGH_X = 2;
export const OUTLIER_LOW_X = 0.5;

/** Sales from accounts younger than this don't count toward shared values (the owner still sees them). */
export const MIN_ACCOUNT_AGE_DAYS = 14;

/** Most recent sales per collector that count in one card + grader + grade pool (existing limit). */
export const MAX_SALES_PER_COLLECTOR = 3;

/** Confidence is based on collectors (M), not sales (N). Below MIN_COLLECTORS there is no shared value. */
export const CONFIDENCE_BY_COLLECTORS = { high: 8, medium: 5 } as const;

/** Reports one account can file per day (abuse brake on the "Report this sale" button). */
export const MAX_REPORTS_PER_DAY = 20;
