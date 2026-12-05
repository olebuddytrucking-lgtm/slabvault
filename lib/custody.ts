/**
 * Tracking-only custody locations (Power Packs, Trove, Stadium Vault,
 * The Collectibles, Other) plus helpers that map them onto the five legal
 * user_slabs.vault_location codes. Display labels and plan caps use these
 * keys; the old column is a compatibility fallback only.
 */
import {
  EXTRA_COLORS,
  EXTRA_LABELS,
  EXTRA_PICKER_ORDER,
  EXTRA_PLATFORM_CODES,
  extraFallbackVault,
  extraPublishedFeeVault,
  validateExtraCustody,
} from "@/lib/custody-extra";
import { VAULT_CODES, type CustodyPlatformCode, type UserCustodyFeeOverride, type UserSlab, type UserSlabCustody, type VaultCode } from "@/types/database";

/**
 * The extra locations (Power Packs, Trove, ...) live in lib/custody-extra.ts and are only referenced behind
 * process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true". next.config.ts turns that flag into a build-time constant, so with the flag off the
 * bundler drops those branches and the extra names never reach the browser bundle (tests/bundle-leak.test.ts).
 */
export type { CustodyPlatformCode };
const BASE_PLATFORM_CODES = ["psa_vault", "courtyard", "ebay_vault", "fanatics", "physical"] as const;
export const CUSTODY_PLATFORM_CODES: readonly CustodyPlatformCode[] = process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true"
  ? [...BASE_PLATFORM_CODES, ...EXTRA_PLATFORM_CODES]
  : BASE_PLATFORM_CODES;

/** Rip / pack / custom locations: custody labels only, never sell-through destinations. */
export type TrackingOnlyCode = "power_packs" | "trove" | "stadium_vault" | "the_collectibles" | "other";
export const TRACKING_ONLY_CODES: readonly TrackingOnlyCode[] = process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? EXTRA_PLATFORM_CODES : [];

export const CUSTOM_NAME_MAX = 80;
/** Only ever shown for the extra locations, so with the flag off it is an empty string and the sentence is not in the browser bundle. */
export const FEES_UNKNOWN_LABEL = process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? "Fees unknown, enter your own." : "";

const BASE_LABELS = {
  psa_vault: "PSA Vault",
  courtyard: "Courtyard",
  ebay_vault: "eBay Vault",
  fanatics: "Fanatics Collect",
  physical: "Your safe",
};
export const CUSTODY_LABELS = (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? { ...BASE_LABELS, ...EXTRA_LABELS } : BASE_LABELS) as Record<CustodyPlatformCode, string>;

const BASE_COLORS = {
  psa_vault: "#f59e0b",
  courtyard: "#10b981",
  ebay_vault: "#3b82f6",
  fanatics: "#a855f7",
  physical: "#64748b",
};
export const CUSTODY_COLORS = (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? { ...BASE_COLORS, ...EXTRA_COLORS } : BASE_COLORS) as Record<CustodyPlatformCode, string>;

/** Order in add/edit and "where the slab is now" pickers. */
export function colorForLocationKey(key: string): string {
  if (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && key.startsWith("other:")) return CUSTODY_COLORS.other;
  if (key in CUSTODY_COLORS) return CUSTODY_COLORS[key as CustodyPlatformCode];
  return CUSTODY_COLORS.physical;
}

const BASE_PICKER_ORDER: CustodyPlatformCode[] = ["physical", "psa_vault", "ebay_vault", "courtyard", "fanatics"];

/** Locations the pickers offer. With the buyback/vaults flag off this is only the original five vault locations. */
export function custodyPickerOrder(): CustodyPlatformCode[] {
  return process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? [...BASE_PICKER_ORDER, ...EXTRA_PICKER_ORDER] : BASE_PICKER_ORDER;
}

/** Location codes the app accepts right now. Flag off: only the original five vault locations. */
export function isCustodyPlatform(code: string): code is CustodyPlatformCode {
  const allowed: readonly string[] = process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? CUSTODY_PLATFORM_CODES : VAULT_CODES;
  return allowed.includes(code);
}

export function isSellThroughDestination(code: string): code is VaultCode {
  return (VAULT_CODES as readonly string[]).includes(code);
}

export function isTrackingOnly(code: string): code is TrackingOnlyCode {
  return process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && !isSellThroughDestination(code) && (CUSTODY_PLATFORM_CODES as readonly string[]).includes(code);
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
  if (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true") {
    const r = validateExtraCustody(platform, input.customName, input.underlyingVaultCode ?? null);
    if ("error" in r) throw new CustodyValidationError(r.error);
    return { platform, customName: r.customName, underlyingVaultCode: r.underlyingVaultCode };
  }
  // Flag off: only the five vault locations exist, and none of them can name an underlying vault.
  if (input.underlyingVaultCode != null) throw new CustodyValidationError("Pick a location.");
  return { platform, customName: null, underlyingVaultCode: null };
}

/**
 * Compatibility value for the old user_slabs.vault_location column only.
 * Never use this alone to decide fee math — check publishedFeeVault / feesAreKnown.
 */
export function fallbackVaultLocation(input: CustodyInput): VaultCode {
  const platform = input.platform;
  if (isSellThroughDestination(platform)) return platform;
  return process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? extraFallbackVault(platform, input.underlyingVaultCode ?? null) : "physical";
}

/**
 * The published fee schedule that applies, if any. Power Packs inherit PSA
 * (GameStop says cards sit in the user's PSA Vault). Trove and The Collectibles
 * inherit only when the user names the partner vault. Stadium Vault and Other
 * never inherit a published schedule.
 */
export function publishedFeeVault(input: CustodyInput): VaultCode | null {
  const platform = input.platform;
  if (isSellThroughDestination(platform)) return platform;
  return process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? extraPublishedFeeVault(platform, input.underlyingVaultCode ?? null) : null;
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
  if (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && platform === "other") return `other:${(customName ?? "").toLowerCase()}`;
  return platform;
}

/** Like locationKey, but does not throw if Other is still missing a name (for in-progress forms). */
export function locationKeyLoose(input: Pick<CustodyInput, "platform" | "customName">): string {
  if (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && input.platform === "other") return `other:${normalizeCustomName(input.customName).toLowerCase()}`;
  return input.platform;
}


export function displayLocationLabel(input: CustodyInput): string {
  if (process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && input.platform === "other") {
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
