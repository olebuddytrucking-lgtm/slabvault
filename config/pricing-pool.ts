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

/** Only sales from the last this-many days count toward a value (shared or your own). One number, used everywhere, including the FAQ copy. */
export const MAX_SALE_AGE_DAYS = 90;

/** Most recent sales per collector that count in one card + grader + grade pool (existing limit). */
export const MAX_SALES_PER_COLLECTOR = 3;

/** Confidence is based on collectors (M), not sales (N). Below MIN_COLLECTORS there is no shared value. */
export const CONFIDENCE_BY_COLLECTORS = { high: 8, medium: 5 } as const;

/** Reports one account can file in any rolling 24 hours (abuse brake on the "Report this sale" button). */
export const MAX_REPORTS_PER_DAY = 10;

/**
 * A sale reported by this many DIFFERENT TRUSTED users is hidden from every value until an admin restores or
 * removes it. Trusted = account at least MIN_ACCOUNT_AGE_DAYS old that has added at least one sale or slab.
 * Reports from anyone else are kept for admin review but never hide a sale.
 */
export const REPORTS_TO_HIDE = 3;

/** A hidden sale nobody reviews for this many days is put back automatically (and the restore is logged). */
export const UNREVIEWED_RESTORE_DAYS = 14;
