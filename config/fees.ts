// ─────────────────────────────────────────────────────────────────────────────
// SlabVault fee schedule: the ONE place fees live in code.
// Edit a number here, bump FEES_LAST_CHECKED, redeploy. The calculator, the
// homepage "Where to sell" section, the dashboard fallback rules and the tests
// all read from this file. (The vault_fee_rules DB rows hold the same values;
// if you change a fee here, update those rows too.)
// ─────────────────────────────────────────────────────────────────────────────
import type { VaultCode, VaultFeeRule } from "@/types/database";

/** Shown as "Fees last checked: …" on the calculator and homepage. */
export const FEES_LAST_CHECKED = "2026-11-29";

/** Default insured-shipping estimate to move a slab INTO a platform before selling. */
export const ESTIMATED_MOVE_IN_COST = 12;
export const MOVE_IN_ESTIMATE_LABEL = "~$12 estimated insured shipping (not published by platform)";

export interface PlatformFee {
  /** Where the slab sits (custody label). */
  label: string;
  /** Where you sell it (exit label). */
  exitLabel: string;
  sellerFeePct: number;
  highValueThreshold: number | null;
  highValueFeePct: number | null;
  flatFee: number;
  /** Outbound shipping you pay to the buyer (self-ship only). */
  shippingDeduction: number;
  /** Cost to take a slab OUT of this location (e.g. PSA Vault retrieval). */
  withdrawalFee: number;
  /** Cost to get a slab INTO this location before selling there. */
  moveInCost: number;
  /** true when moveInCost is our estimate, not a number the platform publishes. */
  moveInEstimated: boolean;
}

export const PLATFORM_FEES: Record<VaultCode, PlatformFee> = {
  psa_vault: {
    label: "PSA Vault",
    exitLabel: "PSA Vault",
    sellerFeePct: 0.08,
    highValueThreshold: 1000,
    highValueFeePct: 0.06,
    flatFee: 0,
    shippingDeduction: 0,
    withdrawalFee: 5,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
  },
  courtyard: {
    label: "Courtyard",
    exitLabel: "Courtyard",
    sellerFeePct: 0.05,
    highValueThreshold: null,
    highValueFeePct: null,
    flatFee: 0,
    shippingDeduction: 0,
    withdrawalFee: 0,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
  },
  ebay_vault: {
    label: "eBay Vault",
    exitLabel: "eBay Vault",
    sellerFeePct: 0.1235,
    highValueThreshold: 750,
    highValueFeePct: 0.08,
    flatFee: 0,
    shippingDeduction: 0,
    withdrawalFee: 0,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
  },
  fanatics: {
    label: "Fanatics Collect",
    exitLabel: "Fanatics Collect",
    sellerFeePct: 0.1,
    highValueThreshold: 1000,
    highValueFeePct: 0.08,
    flatFee: 0,
    shippingDeduction: 0,
    withdrawalFee: 0,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
  },
  physical: {
    label: "Your safe",
    exitLabel: "eBay (ship it yourself)",
    sellerFeePct: 0.1325,
    highValueThreshold: null,
    highValueFeePct: null,
    flatFee: 0,
    shippingDeduction: 15,
    withdrawalFee: 0,
    moveInCost: 0,
    moveInEstimated: false,
  },
};

export const PLATFORM_ORDER: VaultCode[] = ["physical", "psa_vault", "ebay_vault", "courtyard", "fanatics"];

/** Same shape as the vault_fee_rules table, so the fee engine can use it directly. */
export const CONFIG_FEE_RULES: VaultFeeRule[] = PLATFORM_ORDER.map((code) => {
  const f = PLATFORM_FEES[code];
  return {
    vault_code: code,
    display_name: code === "physical" ? "Physical Safe" : f.label,
    seller_fee_pct: f.sellerFeePct,
    high_value_threshold: f.highValueThreshold,
    high_value_fee_pct: f.highValueFeePct,
    flat_fee: f.flatFee,
    shipping_deduction: f.shippingDeduction,
    withdrawal_fee: f.withdrawalFee,
  };
});

export const moveInCostFor = (code: VaultCode): number => PLATFORM_FEES[code]?.moveInCost ?? ESTIMATED_MOVE_IN_COST;

const pct = (n: number) => `${(n * 100).toFixed(2).replace(/\.?0+$/, "")}%`;
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** "10% under $1,000 · 8% at $1,000+" or "5%". */
export function tierRuleText(code: VaultCode): string {
  const f = PLATFORM_FEES[code];
  if (f.highValueThreshold != null && f.highValueFeePct != null) {
    return `${pct(f.sellerFeePct)} under ${usd(f.highValueThreshold)} · ${pct(f.highValueFeePct)} at ${usd(f.highValueThreshold)}+`;
  }
  return pct(f.sellerFeePct);
}
