/**
 * Feature flags. Every flag defaults to OFF: it is on only when the env var is exactly "true". Missing, empty, "1", "false", or any other value leaves it off.
 *
 * NEXT_PUBLIC_FEATURE_BUYBACK gates the buyback-and-vaults work: the extra custody locations
 * (Power Packs, Trove, Stadium Vault, The Collectibles, Other), the custom-fee form, the plan-cap
 * copy that mentions them, and the user_slab_custody / user_custody_fee_overrides tables (migration 013).
 * While it is off, the app behaves exactly as it did before that work: five vault locations,
 * no custody table reads or writes, and nothing in the UI, calculator, CSV import or server actions hints at it.
 *
 * It is read at call time and uses the literal env name so Next.js can inline it into the browser bundle.
 */
export const BUYBACK_FLAG_NAME = "NEXT_PUBLIC_FEATURE_BUYBACK";

export function buybackVaultsEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_FEATURE_BUYBACK;
  return v === "true";
}
