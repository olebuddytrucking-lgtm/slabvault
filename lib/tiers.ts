import { TIER_LIMITS } from "@/lib/constants";
import type { Tier, TierLimits, UserSlab, VaultCode } from "@/types/database";

export const limitsFor = (tier: Tier): TierLimits => TIER_LIMITS[tier] ?? TIER_LIMITS.free;

export class TierLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TierLimitError";
  }
}

/** Throws a friendly TierLimitError if adding these slabs would break the plan's caps. */
export function assertCanAddSlabs(tier: Tier, existing: Pick<UserSlab, "vault_location">[], newVaults: VaultCode[]) {
  const limits = limitsFor(tier);
  const total = existing.length + newVaults.length;
  if (total > limits.maxSlabs) {
    const room = Math.max(0, limits.maxSlabs - existing.length);
    throw new TierLimitError(
      `The ${tier} plan holds up to ${limits.maxSlabs} slabs (you have room for ${room} more). Upgrade to Pro for unlimited slabs.`,
    );
  }
  const vaults = new Set<VaultCode>([...existing.map((s) => s.vault_location), ...newVaults]);
  if (vaults.size > limits.maxVaults) {
    throw new TierLimitError(`The ${tier} plan tracks ${limits.maxVaults} vault locations. Upgrade to Pro to track all vaults.`);
  }
}

export function assertFeature(tier: Tier, feature: keyof Omit<TierLimits, "maxSlabs" | "maxVaults" | "maxWatchlist">, label: string) {
  if (!limitsFor(tier)[feature]) {
    const needed = TIER_LIMITS.pro[feature] ? "Pro" : "Flipper";
    throw new TierLimitError(`${label} is a ${needed} feature. Upgrade to unlock it.`);
  }
}
