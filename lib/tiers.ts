import { TIER_LIMITS } from "@/lib/constants";
import { locationKey, locationKeyFromLegacyVault, type CustodyInput } from "@/lib/custody";
import type { Tier, TierLimits, UserSlab, VaultCode } from "@/types/database";

export const limitsFor = (tier: Tier): TierLimits => TIER_LIMITS[tier] ?? TIER_LIMITS.free;

export function formatVaultCap(maxVaults: number): string {
  return Number.isFinite(maxVaults) ? String(maxVaults) : "all";
}

export type LocationRef =
  | string
  | CustodyInput
  | Pick<UserSlab, "vault_location">
  | { locationKey: string };

export function locationKeyOf(ref: LocationRef): string {
  if (typeof ref === "string") return ref;
  if ("locationKey" in ref && typeof ref.locationKey === "string") return ref.locationKey;
  if ("platform" in ref) return locationKey(ref);
  return locationKeyFromLegacyVault((ref as Pick<UserSlab, "vault_location">).vault_location);
}


export class TierLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TierLimitError";
  }
}

/** "play" copy is for the Google Play TWA: no upgrade, plan, price, or website wording. */
export type LimitAudience = "web" | "play";

/**
 * Settings subtitle in Play mode: only the Free plan name is allowed.
 * Paid tiers must not be named (no Collector Pro / Flipper / Founding).
 */
export function playSettingsPlanLabel(tier: Tier): string | null {
  return tier === "free" ? "Free plan" : null;
}

export function overLimitMessage(
  maxSlabs: number,
  maxVaults: number,
  planLabel: string,
  audience: LimitAudience = "web",
): string {
  if (audience === "play") {
    return `This account can track ${maxSlabs} slabs and ${formatVaultCap(maxVaults)} vault locations. Existing slabs stay visible.`;
  }
  return `You're over the ${planLabel} plan limits (${maxSlabs} slabs / ${formatVaultCap(maxVaults)} vaults). Existing slabs stay visible; adding new ones needs an upgrade.`;
}


export function slabCapMessage(tier: Tier, maxSlabs: number, room: number, audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return `You can keep up to ${maxSlabs} slabs on this account (room for ${room} more).`;
  }
  return `The ${tier} plan holds up to ${maxSlabs} slabs (you have room for ${room} more). Upgrade to Pro for unlimited slabs.`;
}

export function vaultCapMessage(tier: Tier, maxVaults: number, audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return `This account can track ${formatVaultCap(maxVaults)} vault locations.`;
  }
  if (!Number.isFinite(maxVaults)) {
    return `The ${tier} plan tracks all vault locations, including Other.`;
  }
  return `The ${tier} plan tracks ${maxVaults} vault locations. Upgrade to Pro to track all vaults.`;
}

export function featureGateMessage(label: string, needed: "Pro" | "Flipper", audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return `${label} isn't available on this account.`;
  }
  return `${label} is a ${needed} feature. Upgrade to unlock it.`;
}

export function watchlistCapMessage(maxWatchlist: number, audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return `You can have up to ${maxWatchlist} alerts on this account.`;
  }
  return `Your plan allows ${maxWatchlist} price alerts. Upgrade for more.`;
}

export function wantListCapMessage(maxWantList: number, audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return `You've reached the ${maxWantList}-card want list limit on this account.`;
  }
  return `Your plan allows ${maxWantList} want list cards. Upgrade for more.`;
}

export function spreadAlertMessage(audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return "Instant spread alerts aren't available in the Android app.";
  }
  return "Instant price alerts on spreads are a Flipper feature. Use a target buy price instead, or upgrade.";
}

export function moveVaultCapMessage(maxVaults: number, vaultLabel: string, audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return `This account can track ${formatVaultCap(maxVaults)} vault locations, so this slab can't be moved to ${vaultLabel}.`;
  }
  if (!Number.isFinite(maxVaults)) {
    return `Your plan already includes ${vaultLabel}.`;
  }
  return `Your plan tracks ${maxVaults} vaults. Upgrade to move a slab into ${vaultLabel}.`;
}

export function insuranceReportMessage(audience: LimitAudience = "web"): string {
  if (audience === "play") {
    return "The insurance report isn't available on this account.";
  }
  return "The insurance report is a Collector Pro feature. Upgrade to unlock it.";
}

function neededTier(feature: keyof Omit<TierLimits, "maxSlabs" | "maxVaults" | "maxWatchlist" | "maxWantList" | "legacy" | "legacyPreviewSlabs">): "Pro" | "Flipper" {
  return TIER_LIMITS.pro[feature] ? "Pro" : "Flipper";
}

/** Throws a friendly TierLimitError if adding these slabs would break the plan's caps. Distinct display labels count (Power Packs and PSA Vault are two). */
export function assertCanAddSlabs(
  tier: Tier,
  existing: LocationRef[],
  newLocations: LocationRef[],
  audience: LimitAudience = "web",
) {
  const limits = limitsFor(tier);
  const total = existing.length + newLocations.length;
  if (total > limits.maxSlabs) {
    const room = Math.max(0, limits.maxSlabs - existing.length);
    throw new TierLimitError(slabCapMessage(tier, limits.maxSlabs, room, audience));
  }
  const vaults = new Set<string>([...existing.map(locationKeyOf), ...newLocations.map(locationKeyOf)]);
  if (vaults.size > limits.maxVaults) {
    throw new TierLimitError(vaultCapMessage(tier, limits.maxVaults, audience));
  }
}

export function assertCanUseLocation(
  tier: Tier,
  existingKeys: LocationRef[],
  next: LocationRef,
  nextLabel: string,
  audience: LimitAudience = "web",
) {
  const limits = limitsFor(tier);
  const key = locationKeyOf(next);
  const already = existingKeys.some((k) => locationKeyOf(k) === key);
  if (already) return;
  if (new Set([...existingKeys.map(locationKeyOf), key]).size > limits.maxVaults) {
    throw new TierLimitError(moveVaultCapMessage(limits.maxVaults, nextLabel, audience));
  }
}

export function assertFeature(
  tier: Tier,
  feature: keyof Omit<TierLimits, "maxSlabs" | "maxVaults" | "maxWatchlist" | "maxWantList" | "legacy" | "legacyPreviewSlabs">,
  label: string,
  audience: LimitAudience = "web",
) {
  if (!limitsFor(tier)[feature]) {
    throw new TierLimitError(featureGateMessage(label, neededTier(feature), audience));
  }
}

/** Legacy Mode is website only, so there is no Play wording (it's hidden in Play). */
export function legacyPreviewMessage(previewSlabs: number): string {
  return `The Free plan lets you plan ${previewSlabs} slabs. Upgrade to Collector Pro to plan all your slabs.`;
}

export function legacyLapsedMessage(): string {
  return "Your paid plan has ended, so your Legacy is read-only for now. Everything you planned is kept and your family's guide still works. Renew to make changes.";
}

/** Fair Split and the Snapshot PDF are paid-plan Legacy features (website only; hidden in Play). */
export function legacyPaidFeatureMessage(feature: "split" | "snapshot"): string {
  return feature === "split"
    ? "Fair Split is part of Collector Pro. Upgrade to have SlabVault suggest an even split of your slabs."
    : "The Legacy snapshot PDF is part of Collector Pro. Upgrade to download a printable copy of your plan.";
}
