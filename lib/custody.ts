/**
 * Tracking-only custody locations (Power Packs, Trove, Stadium Vault,
 * The Collectibles, Other) plus helpers that map them onto the five legal
 * user_slabs.vault_location codes. Display labels and plan caps use these
 * keys; the old column is a compatibility fallback only.
 */
import { buybackVaultsEnabled } from "@/lib/feature-flags";
import { VAULT_CODES, type UserCustodyFeeOverride, type UserSlab, type UserSlabCustody, type VaultCode } from "@/types/database";

export const CUSTODY_PLATFORM_CODES = [
  "psa_vault",
  "courtyard",
  "ebay_vault",
  "fanatics",
  "physical",
  "power_packs",
  "trove",
  "stadium_vault",
  "the_collectibles",
  "other",
] as const;
export type CustodyPlatformCode = (typeof CUSTODY_PLATFORM_CODES)[number];

/** Rip / pack / custom locations: custody labels only, never sell-through destinations. */
export const TRACKING_ONLY_CODES = ["power_packs", "trove", "stadium_vault", "the_collectibles", "other"] as const;
export type TrackingOnlyCode = (typeof TRACKING_ONLY_CODES)[number];

export const CUSTOM_NAME_MAX = 80;
export const FEES_UNKNOWN_LABEL = "Fees unknown, enter your own.";

export const CUSTODY_LABELS: Record<CustodyPlatformCode, string> = {
  psa_vault: "PSA Vault",
  courtyard: "Courtyard",
  ebay_vault: "eBay Vault",
  fanatics: "Fanatics Collect",
  physical: "Your safe",
  power_packs: "Power Packs",
  trove: "Trove",
  stadium_vault: "Stadium Vault",
  the_collectibles: "The Collectibles",
  other: "Other",
};

export const CUSTODY_COLORS: Record<CustodyPlatformCode, string> = {
  psa_vault: "#f59e0b",
  courtyard: "#10b981",
  ebay_vault: "#3b82f6",
  fanatics: "#a855f7",
  physical: "#64748b",
  power_packs: "#fb7185",
  trove: "#22d3ee",
  stadium_vault: "#f97316",
  the_collectibles: "#c084fc",
  other: "#94a3b8",
};

/** Order in add/edit and "where the slab is now" pickers. */
export function colorForLocationKey(key: string): string {
  if (key.startsWith("other:")) return CUSTODY_COLORS.other;
  if (key in CUSTODY_COLORS) return CUSTODY_COLORS[key as CustodyPlatformCode];
  return CUSTODY_COLORS.physical;
}

const FULL_PICKER_ORDER: CustodyPlatformCode[] = [
  "physical",
  "psa_vault",
  "ebay_vault",
  "courtyard",
  "fanatics",
  "power_packs",
  "trove",
  "stadium_vault",
  "the_collectibles",
  "other",
];

/** Locations the pickers offer. With the buyback/vaults flag off this is only the original five vault locations. */
export function custodyPickerOrder(): CustodyPlatformCode[] {
  return buybackVaultsEnabled() ? FULL_PICKER_ORDER : FULL_PICKER_ORDER.filter((c) => (VAULT_CODES as readonly string[]).includes(c));
}

/** Location codes the app accepts right now. Flag off: only the original five vault locations. */
export function isCustodyPlatform(code: string): code is CustodyPlatformCode {
  const allowed: readonly string[] = buybackVaultsEnabled() ? CUSTODY_PLATFORM_CODES : VAULT_CODES;
  return allowed.includes(code);
}

export function isSellThroughDestination(code: string): code is VaultCode {
  return (VAULT_CODES as readonly string[]).includes(code);
}

export function isTrackingOnly(code: string): code is TrackingOnlyCode {
  return (TRACKING_ONLY_CODES as readonly string[]).includes(code);
}

export function normalizeCustomName(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").slice(0, CUSTOM_NAME_MAX);
}

export type CustodyInput = {
  platform: CustodyPlatformCode;
  customName?: string | null;
  underlyingVaultCode?: VaultCode | null;
};

export class CustodyValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustodyValidationError";
  }
}

/** Throws if Other is missing a name, or if an underlying vault is not allowed for that platform. */
export function validateCustodyInput(input: CustodyInput): Required<Pick<CustodyInput, "platform">> & {
  customName: string | null;
  underlyingVaultCode: VaultCode | null;
} {
  const platform = input.platform;
  if (!isCustodyPlatform(platform)) {
    throw new CustodyValidationError("Pick a location.");
  }
  const customName = platform === "other" ? normalizeCustomName(input.customName) : null;
  if (platform === "other" && !customName) {
    throw new CustodyValidationError("Other requires a custom name.");
  }

  const raw = input.underlyingVaultCode ?? null;
  let underlyingVaultCode: VaultCode | null = null;
  if (platform === "the_collectibles") {
    if (raw === "psa_vault" || raw === "fanatics") underlyingVaultCode = raw;
    else if (raw != null) throw new CustodyValidationError("The Collectibles can only name PSA Vault or Fanatics Vault as the underlying vault.");
  } else if (platform === "trove") {
    if (raw === "psa_vault") underlyingVaultCode = raw;
    else if (raw != null) throw new CustodyValidationError("Trove can only name PSA Vault as the underlying vault.");
  } else if (raw != null) {
    throw new CustodyValidationError("Only Trove and The Collectibles can name an underlying vault.");
  }

  return { platform, customName, underlyingVaultCode };
}

/**
 * Compatibility value for the old user_slabs.vault_location column only.
 * Never use this alone to decide fee math — check publishedFeeVault / feesAreKnown.
 */
export function fallbackVaultLocation(input: CustodyInput): VaultCode {
  const platform = input.platform;
  const underlyingVaultCode = input.underlyingVaultCode ?? null;
  if (isSellThroughDestination(platform)) return platform;
  if (platform === "power_packs") return "psa_vault";
  if (platform === "trove") return "psa_vault";
  if (platform === "the_collectibles") {
    return underlyingVaultCode === "fanatics" || underlyingVaultCode === "psa_vault" ? underlyingVaultCode : "physical";
  }
  // stadium_vault, other — must not pretend we know a sell-through fee
  return "physical";
}

/**
 * The published fee schedule that applies, if any. Power Packs inherit PSA
 * (GameStop says cards sit in the user's PSA Vault). Trove and The Collectibles
 * inherit only when the user names the partner vault. Stadium Vault and Other
 * never inherit a published schedule.
 */
export function publishedFeeVault(input: CustodyInput): VaultCode | null {
  const platform = input.platform;
  const underlyingVaultCode = input.underlyingVaultCode ?? null;
  if (isSellThroughDestination(platform)) return platform;
  if (platform === "power_packs") return "psa_vault";
  if (platform === "trove") return underlyingVaultCode === "psa_vault" ? "psa_vault" : null;
  if (platform === "the_collectibles") {
    return underlyingVaultCode === "psa_vault" || underlyingVaultCode === "fanatics" ? underlyingVaultCode : null;
  }
  return null;
}

export type FeeOverrideFields = {
  seller_fee_pct?: number | null;
  flat_fee?: number | null;
  shipping_deduction?: number | null;
  withdrawal_fee?: number | null;
};

export function overrideHasSellerFee(override: FeeOverrideFields | null | undefined): boolean {
  return override != null && override.seller_fee_pct != null && Number.isFinite(Number(override.seller_fee_pct));
}

export function feesAreKnown(input: CustodyInput, override?: FeeOverrideFields | null): boolean {
  if (publishedFeeVault(input) != null) return true;
  return overrideHasSellerFee(override);
}

/** Distinct plan-limit key. Two "Other" locations with different names count as two. */
export function locationKey(input: CustodyInput): string {
  const { platform, customName } = validateCustodyInput(input);
  if (platform === "other") return `other:${(customName ?? "").toLowerCase()}`;
  return platform;
}

/** Like locationKey, but does not throw if Other is still missing a name (for in-progress forms). */
export function locationKeyLoose(input: Pick<CustodyInput, "platform" | "customName">): string {
  if (input.platform === "other") return `other:${normalizeCustomName(input.customName).toLowerCase()}`;
  return input.platform;
}


export function displayLocationLabel(input: CustodyInput): string {
  if (input.platform === "other") {
    const n = normalizeCustomName(input.customName);
    return n ? `Other (${n})` : "Other";
  }
  return CUSTODY_LABELS[input.platform];
}

export function custodyInputFromLegacyVault(vault: VaultCode): CustodyInput {
  return { platform: vault, customName: null, underlyingVaultCode: null };
}

export function locationKeyFromLegacyVault(vault: VaultCode): string {
  return vault;
}


export function custodyInputFromRow(row: UserSlabCustody): CustodyInput {
  return {
    platform: row.platform_code,
    customName: row.custom_name,
    underlyingVaultCode: row.underlying_vault_code,
  };
}

export function custodyInputForSlab(slab: Pick<UserSlab, "vault_location">, row: UserSlabCustody | null | undefined): CustodyInput {
  return row ? custodyInputFromRow(row) : custodyInputFromLegacyVault(slab.vault_location);
}

export function matchingFeeOverride(
  input: CustodyInput,
  overrides: UserCustodyFeeOverride[],
): UserCustodyFeeOverride | null {
  const key = locationKey(input);
  return overrides.find((o) => locationKey({ platform: o.platform_code, customName: o.custom_name }) === key) ?? null;
}
