/** Shared manual comps: limits per signed-in user (enforced server-side; there is no client insert policy). */
export const COMP_LIMITS = { perHour: 20, perDay: 60, perCardPer180Days: 10 } as const;
/** Oldest sale date accepted for a manual comp. */
export const COMP_MAX_AGE_DAYS = 730;
