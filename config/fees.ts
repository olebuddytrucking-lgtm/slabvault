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

/** One band of a platform's withdrawal (ship-out) schedule, by the declared value of the shipment. */
export interface WithdrawalBand {
  /** Inclusive lower bound of declared value. */
  minValue: number;
  /** Exclusive upper bound, or null for the top band. */
  maxValue: number | null;
  /** Fee for a shipment in this band, or null when the platform quotes it individually (no number is invented). */
  fee: number | null;
  label: string;
}

/**
 * How a platform charges to take a slab OUT. When set, it replaces the flat `withdrawalFee` (and any stale
 * `vault_fee_rules.withdrawal_fee` database value) in the move math, so no data update is needed to use it.
 */
export interface WithdrawalSchedule {
  /** U.S. shipping by declared value of the shipment. SlabVault treats one slab as one shipment. */
  bands: WithdrawalBand[];
  /** Extra per-item fee for taking a slab out within `earlyWindowDays` of first vaulting. Included in ranked math (conservative). */
  earlyFeePerItem: number;
  earlyWindowDays: number;
  /** Shown as a note only; not used in single-slab math. */
  notes: string[];
}

/** Result of looking up what it costs to take one slab out of a platform. */
export interface WithdrawalQuote {
  /** Insured shipping for this slab's band. For a custom-quote band this is the highest published band (a floor, not a price). */
  shipping: number;
  /** Early-withdrawal fee (within the early window). */
  earlyFee: number;
  /** Ranked-math amount: shipping + early fee (conservative, assumes it may be inside the early window). */
  total: number;
  /** What it costs once the early window has passed: shipping only. */
  afterWindowTotal: number;
  earlyWindowDays: number;
  bandLabel: string;
  /** true when the platform quotes this band individually; `shipping`/`total` are then only a floor. */
  customQuote: boolean;
}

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
  /** Declared-value shipping table + early fee for taking a slab out (PSA). Replaces `withdrawalFee` when set. */
  withdrawalSchedule?: WithdrawalSchedule | null;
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

/**
 * PSA Vault U.S. Premium Insured Shipping (starting Oct 29, 2026) + early-withdrawal fee.
 * Source: PSA Vault page FAQ "How do I retrieve items from my PSA Vault?" (https://www.psacard.com/info/psa-vault),
 * also under "PSA Vault & eBay" on https://www.psacard.com/support/faq. Last checked December 3, 2026.
 */
export const PSA_WITHDRAWAL_SCHEDULE: WithdrawalSchedule = {
  bands: [
    { minValue: 0, maxValue: 500, fee: 19.99, label: "under $500" },
    { minValue: 500, maxValue: 5000, fee: 24.99, label: "$500 to $4,999" },
    { minValue: 5000, maxValue: 25000, fee: 42.99, label: "$5,000 to $24,999" },
    { minValue: 25000, maxValue: 75000, fee: 57.99, label: "$25,000 to $74,999" },
    { minValue: 75000, maxValue: 300000, fee: 139.99, label: "$75,000 to $299,999" },
    { minValue: 300000, maxValue: null, fee: null, label: "$300,000+ (custom quote from PSA)" },
  ],
  earlyFeePerItem: 4.99,
  earlyWindowDays: 90,
  notes: [
    "Shipping is by the total declared value of the shipment; SlabVault prices one slab as its own U.S. shipment.",
    "$0.99 per item after the first 10 in a shipment (not used here).",
    "International orders: the U.S. rate plus $24.99 (Canada) or $31.99 (other countries) handling (not used here).",
  ],
};
export const PSA_WITHDRAWAL_CHECKED = "2026-12-03";

export const PLATFORM_FEES: Record<VaultCode, PlatformFee> = {
  psa_vault: {
    label: "PSA Vault",
    exitLabel: "PSA Vault",
    sellerFeePct: 0.08,
    highValueThreshold: 1000,
    highValueFeePct: 0.06,
    flatFee: 0,
    shippingDeduction: 0,
    // The old flat $5 estimate is replaced by PSA's published Premium Insured Shipping table below.
    withdrawalFee: 0,
    withdrawalSchedule: PSA_WITHDRAWAL_SCHEDULE,
    moveInCost: ESTIMATED_MOVE_IN_COST,
    moveInEstimated: true,
    acceptingNewCards: true,
    withdrawalFeePct: 0,
    withdrawalFeePctAfterEarlyWindow: null,
    // Seller fee (8% / 6%) is intentionally UNCHANGED: PSA's full consignment rate grid has not been captured from an
    // official page yet, so it stays labeled as an estimate. Withdrawal now uses PSA's published shipping table.
    feeNote:
      "PSA's seller fee here is an estimate until we confirm PSA's full rate grid. Taking a slab out of PSA Vault uses PSA's published insured-shipping table plus a $4.99 early-withdrawal fee within 90 days (shipping only after that). PSA changes its fees, so verify with PSA before you sell or withdraw.",
    estimateLabel: ESTIMATE_VERIFY_LABEL,
    sources: [
      { label: "PSA Vault page (FAQ: How do I retrieve items from my PSA Vault?)", url: "https://www.psacard.com/info/psa-vault", note: "USED for withdrawal (checked 2026-12-03): Premium Insured Shipping by declared value, $19.99 under $500 up to $139.99 at $75,000-$299,999, custom quote at $300,000+ (starting Oct 29, 2026); $4.99 early-withdrawal fee per item within 90 days of initial vaulting; $0.99 per item after the first 10." },
      { label: "PSA Vault page (FAQ: What fees do I pay when selling on eBay through PSA?)", url: "https://www.psacard.com/info/psa-vault", note: "One consignment fee by sale price; the page's worked example is a $200 sale at 13% ($26). Full rate grid not readable in the page text. NOT used: seller fee stays an estimate." },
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

const round2c = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * What it costs to take ONE slab (worth `value`) out of `code`, from the platform's declared-value schedule.
 * Returns null for platforms that don't have a schedule (they use the flat `withdrawalFee` / % fields instead).
 * Only ever applied when a slab LEAVES the platform; selling through it has no withdrawal.
 */
export function withdrawalQuote(code: VaultCode, value: number): WithdrawalQuote | null {
  const schedule = PLATFORM_FEES[code]?.withdrawalSchedule;
  if (!schedule) return null;
  const v = Math.max(0, Number(value) || 0);
  const top = schedule.bands[schedule.bands.length - 1]!;
  const band = schedule.bands.find((b) => v >= b.minValue && (b.maxValue == null || v < b.maxValue)) ?? top;
  const customQuote = band.fee == null;
  // Never invent a number for a custom-quote band: fall back to the highest published band as a floor.
  const published = schedule.bands.filter((b) => b.fee != null);
  const shipping = band.fee ?? published[published.length - 1]!.fee!;
  return {
    shipping,
    earlyFee: schedule.earlyFeePerItem,
    total: round2c(shipping + schedule.earlyFeePerItem),
    afterWindowTotal: round2c(shipping),
    earlyWindowDays: schedule.earlyWindowDays,
    bandLabel: band.label,
    customQuote,
  };
}

/** Plain-words note shown wherever the ranked move cost includes the early-withdrawal fee. */
export function withdrawalNote(code: VaultCode, value: number): string | null {
  const q = withdrawalQuote(code, value);
  if (!q) return null;
  const label = PLATFORM_FEES[code].label;
  const usd2 = (n: number) => `$${n.toFixed(2)}`;
  if (q.customQuote) {
    return `${label} quotes withdrawals over $300,000 individually, so SlabVault does not rank moving this slab out.`;
  }
  return `Includes ${label}'s ${usd2(q.shipping)} insured shipping (${q.bandLabel}) plus a ${usd2(q.earlyFee)} early-withdrawal fee if it has been there under ${q.earlyWindowDays} days. After ${q.earlyWindowDays} days: ${usd2(q.afterWindowTotal)} (shipping only).`;
}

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
