"use client";
import { Label, Select } from "@/components/ui/input";
import { LocationPickerExtras } from "@/components/dashboard/LocationPickerExtras";
import { CUSTODY_LABELS, custodyPickerOrder, locationKeyLoose, type CustodyInput } from "@/lib/custody";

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
    const key = locationKeyLoose({ platform, customName: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && platform === "other" ? customName ?? value.customName : null });
    if (usedKeys.includes(key) || key === currentKey) return false;
    return new Set([...usedKeys, key]).size > maxVaults;
  };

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
              customName: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && platform === "other" ? value.customName ?? "" : null,
              underlyingVaultCode: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && (platform === "the_collectibles" || platform === "trove") ? value.underlyingVaultCode ?? null : null,
            });
          }}
        >
          {custodyPickerOrder().map((v) => {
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
      {process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" && <LocationPickerExtras id={id} value={value} onChange={onChange} />}
    </div>
  );
}
