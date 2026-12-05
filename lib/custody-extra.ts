/**
 * The buyback-and-vaults extra locations: Power Packs, Trove, Stadium Vault, The Collectibles and Other.
 * Everything here is reached only behind buybackVaultsEnabled() (see lib/custody.ts). The flag is a build-time
 * constant (next.config.ts), so with it off the bundler drops this module from the browser bundle.
 * Keep it pure: no side effects at import time, or it can't be dropped.
 */
import type { VaultCode } from "@/types/database";

type ExtraCode = "power_packs" | "trove" | "stadium_vault" | "the_collectibles" | "other";

export const EXTRA_PLATFORM_CODES: readonly ExtraCode[] = ["power_packs", "trove", "stadium_vault", "the_collectibles", "other"];
export const EXTRA_PICKER_ORDER: readonly ExtraCode[] = EXTRA_PLATFORM_CODES;

export const EXTRA_LABELS: Record<ExtraCode, string> = {
  power_packs: "Power Packs",
  trove: "Trove",
  stadium_vault: "Stadium Vault",
  the_collectibles: "The Collectibles",
  other: "Other",
};

export const EXTRA_COLORS: Record<ExtraCode, string> = {
  power_packs: "#fb7185",
  trove: "#22d3ee",
  stadium_vault: "#f97316",
  the_collectibles: "#c084fc",
  other: "#94a3b8",
};

export function normalizeName(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
}

/** Returns an error message if Other is missing a name, or if an underlying vault is not allowed for that platform. */
export function validateExtraCustody(
  platform: string,
  customNameRaw: string | null | undefined,
  raw: VaultCode | null,
): { error: string } | { customName: string | null; underlyingVaultCode: VaultCode | null } {
  const customName = platform === "other" ? normalizeName(customNameRaw) : null;
  if (platform === "other" && !customName) return { error: "Other requires a custom name." };

  let underlyingVaultCode: VaultCode | null = null;
  if (platform === "the_collectibles") {
    if (raw === "psa_vault" || raw === "fanatics") underlyingVaultCode = raw;
    else if (raw != null) return { error: "The Collectibles can only name PSA Vault or Fanatics Vault as the underlying vault." };
  } else if (platform === "trove") {
    if (raw === "psa_vault") underlyingVaultCode = raw;
    else if (raw != null) return { error: "Trove can only name PSA Vault as the underlying vault." };
  } else if (raw != null) {
    return { error: "Only Trove and The Collectibles can name an underlying vault." };
  }
  return { customName, underlyingVaultCode };
}

/** Compatibility value for the old user_slabs.vault_location column only. */
export function extraFallbackVault(platform: string, underlying: VaultCode | null): VaultCode {
  if (platform === "power_packs") return "psa_vault";
  if (platform === "trove") return "psa_vault";
  if (platform === "the_collectibles") return underlying === "fanatics" || underlying === "psa_vault" ? underlying : "physical";
  return "physical"; // stadium_vault, other: must not pretend we know a sell-through fee
}

/** Power Packs inherit PSA. Trove and The Collectibles inherit only when the user names the partner vault. */
export function extraPublishedFeeVault(platform: string, underlying: VaultCode | null): VaultCode | null {
  if (platform === "power_packs") return "psa_vault";
  if (platform === "trove") return underlying === "psa_vault" ? "psa_vault" : null;
  if (platform === "the_collectibles") return underlying === "psa_vault" || underlying === "fanatics" ? underlying : null;
  return null;
}

/** CSV import location aliases for the extra locations (flag on only). */
export const EXTRA_CSV_ALIASES: Record<string, ExtraCode> = {
  powerpacks: "power_packs",
  powerpack: "power_packs",
  gamestop: "power_packs",
  trove: "trove",
  stadiumvault: "stadium_vault",
  stadium: "stadium_vault",
  thecollectibles: "the_collectibles",
  collectibles: "the_collectibles",
  other: "other",
};
