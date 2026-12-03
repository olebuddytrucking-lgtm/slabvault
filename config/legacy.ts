/**
 * Legacy Mode settings (Phase 1: Binder + Heir Guide).
 *
 * The "fair offer" numbers below are the plan defaults Trever can change here.
 * They are judgment calls read by families, so keep them conservative.
 */

/** Any offer under this share of the estimated value is "likely a lowball". */
export const LOWBALL_FLOOR_PCT = 0.7;

/** A typical fair dealer offer, as a share of the estimated value [low, high]. Dealers need room to resell. */
export const COMMON_DEALER_RANGE: readonly [number, number] = [0.75, 0.9];

/** Only give a specific fair-offer number when the value comes from sales with at least this confidence. */
export const FAIR_OFFER_MIN_CONFIDENCE: readonly ("high" | "medium")[] = ["high", "medium"];

/** Free plan: the binder works for this many slabs (a preview). Paid plans: every slab. */
export const LEGACY_PREVIEW_SLABS = 3;

/** Most heirs one person can add. */
export const MAX_HEIRS = 12;

/** Field limits (the migration has the same check constraints). */
export const LEGACY_LIMITS = {
  heirFirstName: 40,
  heirRelationship: 40,
  email: 254,
  personalNote: 500,
  safeLocation: 200,
  familyInstructions: 4000,
  attorneyName: 120,
  attorneyContact: 200,
  displayName: 40,
} as const;

export const NEVER_PASSWORDS_HINT = "Never write passwords here.";

export const SAFE_LOCATION_HINT = "Keep it vague, e.g. 'second shelf, blue folder'. Never write the combination.";

export const SECRET_BLOCKED_MESSAGE =
  "This looks like a password or a combination. Please don't write those here. Tell your family where to find it instead, e.g. 'in the blue folder in the home safe.'";

export const LEGACY_DISCLAIMER =
  "Values are estimates, not an appraisal. This is not legal, tax or financial advice. Talk to an estate attorney.";

export const LEGACY_TAGLINE = "Your Legacy. A calm place to decide who gets what, and leave your family a clear guide.";
