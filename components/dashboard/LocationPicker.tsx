"use client";
import { Input, Label, Select } from "@/components/ui/input";
import {
  CUSTODY_LABELS,
  CUSTODY_PICKER_ORDER,
  FEES_UNKNOWN_LABEL,
  displayLocationLabel,
  feesAreKnown,
  locationKeyLoose,
  publishedFeeVault,
  type CustodyInput,
} from "@/lib/custody";
import type { VaultCode } from "@/types/database";

export function LocationPicker({
  id = "vault",
  value,
  onChange,
  usedKeys,
  maxVaults,
  lockedSuffix = " (Pro)",
}: {
  id?: string;
  value: CustodyInput;
  onChange: (next: CustodyInput) => void;
  usedKeys: string[];
  maxVaults: number;
  lockedSuffix?: string;
}) {
  const currentKey = locationKeyLoose(value);
  const blocked = (platform: CustodyInput["platform"], customName?: string | null) => {
    const key = locationKeyLoose({ platform, customName: platform === "other" ? customName ?? value.customName : null });
    if (usedKeys.includes(key) || key === currentKey) return false;
    return new Set([...usedKeys, key]).size > maxVaults;
  };

  const showName = value.platform === "other";
  const showCollectiblesVault = value.platform === "the_collectibles";
  const showTroveVault = value.platform === "trove";
  const known = feesAreKnown(value);
  const inherited = publishedFeeVault(value);

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor={id}>Location</Label>
        <Select
          id={id}
          value={value.platform}
          onChange={(e) => {
            const platform = e.target.value as CustodyInput["platform"];
            onChange({
              platform,
              customName: platform === "other" ? value.customName ?? "" : null,
              underlyingVaultCode: platform === "the_collectibles" || platform === "trove" ? value.underlyingVaultCode ?? null : null,
            });
          }}
        >
          {CUSTODY_PICKER_ORDER.map((v) => {
            const isBlocked = blocked(v);
            return (
              <option key={v} value={v} disabled={isBlocked}>
                {CUSTODY_LABELS[v]}
                {isBlocked ? lockedSuffix : ""}
              </option>
            );
          })}
        </Select>
      </div>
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
    </div>
  );
}
