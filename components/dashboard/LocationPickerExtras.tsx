"use client";
/**
 * The extra-location fields of the location picker (custom name, "held at" selects, fee notes).
 * Only rendered behind buybackVaultsEnabled(), so it stays out of the browser bundle while the flag is off.
 */
import { Input, Label, Select } from "@/components/ui/input";
import { FEES_UNKNOWN_LABEL, displayLocationLabel, feesAreKnown, publishedFeeVault, type CustodyInput } from "@/lib/custody";
import type { VaultCode } from "@/types/database";

export function LocationPickerExtras({ id, value, onChange }: { id: string; value: CustodyInput; onChange: (next: CustodyInput) => void }) {
  const showName = value.platform === "other";
  const showCollectiblesVault = value.platform === "the_collectibles";
  const showTroveVault = value.platform === "trove";
  const known = feesAreKnown(value);
  const inherited = publishedFeeVault(value);
  return (
    <>
      {showName && (
        <div>
          <Label htmlFor={`${id}-name`}>Custom name (required)</Label>
          <Input
            id={`${id}-name`}
            value={value.customName ?? ""}
            maxLength={80}
            placeholder="e.g. LCS shop vault"
            onChange={(e) => onChange({ ...value, customName: e.target.value })}
          />
        </div>
      )}
      {showCollectiblesVault && (
        <div>
          <Label htmlFor={`${id}-underlying`}>Held at PSA Vault or Fanatics Vault? (optional)</Label>
          <Select
            id={`${id}-underlying`}
            value={value.underlyingVaultCode ?? ""}
            onChange={(e) =>
              onChange({ ...value, underlyingVaultCode: (e.target.value || null) as VaultCode | null })
            }
          >
            <option value="">I don't know</option>
            <option value="psa_vault">PSA Vault</option>
            <option value="fanatics">Fanatics Vault</option>
          </Select>
        </div>
      )}
      {showTroveVault && (
        <div>
          <Label htmlFor={`${id}-trove`}>Held at PSA Vault? (optional)</Label>
          <Select
            id={`${id}-trove`}
            value={value.underlyingVaultCode ?? ""}
            onChange={(e) =>
              onChange({ ...value, underlyingVaultCode: e.target.value === "psa_vault" ? "psa_vault" : null })
            }
          >
            <option value="">I don't know</option>
            <option value="psa_vault">Yes, PSA Vault</option>
          </Select>
        </div>
      )}
      {!known && (
        <p className="text-xs text-slate-400">{FEES_UNKNOWN_LABEL}</p>
      )}
      {known && inherited && value.platform !== inherited && (
        <p className="text-xs text-slate-500">
          Fee math uses {displayLocationLabel({ platform: inherited })}'s published fees as an estimate.
        </p>
      )}
    </>
  );
}
