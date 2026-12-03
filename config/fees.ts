// ─────────────────────────────────────────────────────────────────────────────
// SlabVault fee schedule: the ONE place fees live in code.
// Edit a number here, bump FEES_LAST_CHECKED, redeploy. The calculator, the
// homepage "Where to sell" section, the dashboard fallback rules and the tests
// all read from this file. (The vault_fee_rules DB rows hold the same values;
// if you change a fee here, update those rows too.)
// ─────────────────────────────────────────────────────────────────────────────
import type { VaultCode, VaultFeeRule } from "@/types/database";

/** Shown as "Fees last checked: …" on the calculator and homepage. */
export const FEES_LAST_CHECKED = "2026-12-03";

/** Default insured-shipping estimate to move a slab INTO a platform before selling. */
export const ESTIMATED_MOVE_IN_COST = 12;
export const MOVE_IN_ESTIMATE_LABEL = "~$12 estimated insured shipping (not published by platform)";

/** Where a number in this file was checked. Not shown to users as links; kept so the next refresh knows where to look. */
export interface FeeSource {
  label: string;
  url: string;
  /** What this source was used for (or what it did NOT publish). */
  note: string;
}

/** User-facing text for a platform that is not taking new cards. */
export const NOT_ACCEPTING_LABEL = "Not accepting new cards right now";
/** User-facing label for figures we have not been able to confirm against one agreed official source. */
export const ESTIMATE_VERIFY_LABEL = "Estimate, verify with PSA";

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
  /**
   * false = the platform has paused taking new cards. Slabs already there can still sell through it, but it is
   * never ranked as a move-and-sell option for slabs somewhere else.
   */
  acceptingNewCards: boolean;
  /** % of the slab's value charged to take it OUT (used in the move math). Conservative early-withdrawal rate. */
  withdrawalFeePct: number;
  /** Lower rate that applies after the early window, shown as a note only (the engine does not know how long a slab has been held). */
  withdrawalFeePctAfterEarlyWindow: number | null;
  /** Plain-language note about the seller fee, including bands the platform does not publish. */
  feeNote: string | null;
  /** If set, PSA-style "we could not confirm this against one agreed official source" label shown next to the figures. */
  estimateLabel: string | null;
  /** Where each figure was checked (see FEES_LAST_CHECKED). */
  sources: FeeSource[];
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
    acceptingNewCards: true,
    withdrawalFeePct: 0,
    withdrawalFeePctAfterEarlyWindow: null,
    // PSA numbers are intentionally UNCHANGED in the 2026-12-03 refresh. PSA's own pages disagree with each other
    // (and with what the owner saw), so these stay labeled as estimates until we agree on one source.
    feeNote: "These PSA figures are estimates. PSA changes its fees, so verify with PSA before you sell or withdraw.",
    estimateLabel: ESTIMATE_VERIFY_LABEL,
    sources: [
      { label: "PSA Vault page (FAQ: How do I retrieve items from my PSA Vault?)", url: "https://www.psacard.com/info/psa-vault", note: "Premium Insured Shipping by declared value, from $19.99 (starting Oct 29, 2026); $4.99 early-withdrawal fee within 90 days. NOT used in the numbers above." },
      { label: "PSA Vault page (FAQ: What fees do I pay when selling on eBay through PSA?)", url: "https://www.psacard.com/info/psa-vault", note: "One consignment fee by sale price; the page's worked example is a $200 sale at 13% ($26). Full rate grid not readable in the page text. NOT used in the numbers above." },
      { label: "PSA Consignment page", url: "https://www.psacard.com/info/consignment-rates", note: "Rate table did not render in the page text we could read. NOT used." },
    ],
  },
  courtyard: {
    label: "Courtyard",
    exitLabel: "Courtyard",
    // 0% marketplace fee on peer-to-peer sales (Courtyard marketplace guide, checked 2026-12-03).
    sellerFeePct: 0,
    highValueThreshold: null,
    highValueFeePct: null,
    flatFee: 0,
    shippingDeduction: 0,
    withdrawalFee: 0,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
    // Courtyard's help center says vaulting is temporarily paused (new shipments are returned to sender).
    acceptingNewCards: false,
    withdrawalFeePct: 0,
    withdrawalFeePctAfterEarlyWindow: null,
    feeNote:
      "0% marketplace fee on sales between collectors. Shipping a card out is charged at cost at checkout (no published flat amount). Courtyard's instant buyback is a separate offer and is not included here.",
    estimateLabel: null,
    sources: [
      { label: "Courtyard: A Guide to the Courtyard Marketplace", url: "https://help.courtyard.io/en/articles/11955240-a-guide-to-the-courtyard-marketplace", note: "0% marketplace fees on all peer-to-peer transactions (article dated Aug 6, 2025)." },
      { label: "Courtyard: Vault Your Cards", url: "https://help.courtyard.io/en/articles/11006165-vault-your-cards", note: "\"Courtyard's vaulting service is temporarily paused. Any new shipments sent to the vault will be returned to sender.\" Cards already in the vault stay redeemable." },
      { label: "Courtyard: How to Ship Your Physical Collectibles", url: "https://help.courtyard.io/en/articles/9513558-how-to-ship-your-physical-collectibles", note: "Shipping to you is at cost from FedEx pricing; no published flat amount." },
    ],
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
    acceptingNewCards: true,
    withdrawalFeePct: 0,
    withdrawalFeePctAfterEarlyWindow: null,
    feeNote: null,
    estimateLabel: null,
    sources: [],
  },
  fanatics: {
    label: "Fanatics Collect",
    exitLabel: "Fanatics Collect",
    // Buy Now: 6% when listed under 120% of market value. The fee at or above 120% is not published on the
    // current support pages, so there is no second band here.
    sellerFeePct: 0.06,
    highValueThreshold: null,
    highValueFeePct: null,
    flatFee: 0,
    shippingDeduction: 0,
    withdrawalFee: 0,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
    acceptingNewCards: true,
    // Retrieval: 3% of insured value within 90 days of archival, 1% after. The engine doesn't know how long a slab
    // has been held, so it uses the higher 3% (never overstates a move); the 1% is shown as a note.
    withdrawalFeePct: 0.03,
    withdrawalFeePctAfterEarlyWindow: 0.01,
    feeNote:
      "6% Buy Now fee when listed under 120% of market value; the fee above that is not published, so it is not estimated. Taking a slab out costs 3% of its insured value within 90 days of archival, 1% after.",
    estimateLabel: null,
    sources: [
      { label: "Fanatics Collect: Selling on Fanatics Collect", url: "https://support.fanaticscollect.com/en_us/selling-on-fanatics-collect-Byq2QAQpel", note: "Buy Now: cards listed under 120% of Card Ladder market value have a 6% seller fee. Fee at or above 120%: not published there." },
      { label: "Fanatics Collect: Retrieve items from The Vault", url: "https://support.fanaticscollect.com/en_us/retrieve-items-from-the-vault-H18TQRmTxe", note: "3% fulfillment fee on insured value within 90 days of curation; 1% after 90 days." },
      { label: "Fanatics Collect: The Vault", url: "https://support.fanaticscollect.com/en_us/the-vault-ryZxlahWZl", note: "Vault processing fees (free for slabs worth $50+; $3 under $50 unless sold within 30 days) and the same 1% / 3% fulfillment note." },
    ],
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
    acceptingNewCards: true,
    withdrawalFeePct: 0,
    withdrawalFeePctAfterEarlyWindow: null,
    feeNote: null,
    estimateLabel: null,
    sources: [],
  },
};

export const PLATFORM_ORDER: VaultCode[] = ["physical", "psa_vault", "ebay_vault", "courtyard", "fanatics"];

/** Same shape as the vault_fee_rules table, so the fee engine can use it directly. */
export const CONFIG_FEE_RULES: VaultFeeRule[] = PLATFORM_ORDER.map((code) => {
  const f = PLATFORM_FEES[code];
  return {
    vault_code: code,
    display_name: code === "physical" ? "Your safe" : f.label,
    seller_fee_pct: f.sellerFeePct,
    high_value_threshold: f.highValueThreshold,
    high_value_fee_pct: f.highValueFeePct,
    flat_fee: f.flatFee,
    shipping_deduction: f.shippingDeduction,
    withdrawal_fee: f.withdrawalFee,
    accepting_new_cards: f.acceptingNewCards,
    withdrawal_fee_pct: f.withdrawalFeePct,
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
