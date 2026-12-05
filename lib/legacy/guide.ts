/**
 * Heir Guide builder (pure, no I/O). One renderer input for every audience:
 *  - "owner": the collector's own guide (private items shown, marked private),
 *  - "contact": what a trusted contact would get later (Phase 2). Private slabs,
 *    private notes and the private home-safe location are left out.
 *
 * All money comes from the existing fee math (findOptimalExitVault / transferCost
 * pieces in config/fees.ts). Legacy adds no fee numbers of its own.
 */
import { COMMON_DEALER_RANGE, FAIR_OFFER_MIN_CONFIDENCE, LOWBALL_FLOOR_PCT } from "@/config/legacy";
import { FEES_LAST_CHECKED, PLATFORM_FEES, moveInCostFor, withdrawalQuote } from "@/config/fees";
import { VAULT_LABELS } from "@/lib/constants";
import { maskSecrets } from "@/lib/legacy/secret-scan";
import type { LegacyAccessMode, LegacyDecision, LegacyEntry, LegacyHeir, LegacySettings } from "@/lib/legacy/types";
import { findOptimalExitVault } from "@/lib/services/fee-engine";
import type { Confidence, ValueBasis } from "@/lib/pricing/fairValue";
import type { Grader, VaultCode, VaultFeeRule } from "@/types/database";

/** The slab fields the guide needs (a subset of EnrichedSlab). */
export interface GuideSlabInput {
  id: string;
  title: string;
  cert_number: string;
  vault_location: VaultCode;
  front_image_url?: string | null;
  spec: { grader: Grader | string; grade: number };
  valuation: { grossValue: number; valueSource: string };
  pricing?: { basis: ValueBasis; confidence: Confidence; n: number; collectors?: number } | null;
}

export type GuideAudience = "owner" | "contact";

export interface FairOffer {
  kind: "numbers";
  dealerLow: number;
  dealerHigh: number;
  lowballUnder: number;
  /** "Selling it yourself on Courtyard nets about $938. A dealer offer of $750–$900 is fair for a fast sale; under $700 is likely a lowball." */
  text: string;
}

export interface SellGuidance {
  bestVault: VaultCode;
  bestLabel: string;
  /** After-fee net at the best place, including withdraw + ship costs. Null when confidence is low (no dollar figures). */
  net: number | null;
  currentNet: number | null;
  /** Withdraw-and-ship warning, when the best place isn't where the slab is now. */
  moveWarning: string | null;
  offer: FairOffer | { kind: "unsure"; text: string };
  label: "Rough guide, not an appraisal.";
}

export interface GuideSlab {
  id: string;
  title: string;
  cert: string;
  grader: string;
  grade: number;
  imageUrl: string | null;
  vault: VaultCode;
  vaultLabel: string;
  value: number;
  basisLabel: string;
  confident: boolean;
  heirId: string | null;
  heirName: string | null;
  decision: LegacyDecision;
  note: string | null;
  notePrivate: boolean;
  accountEmail: string | null;
  safeLocation: string | null;
  safeLocationPrivate: boolean;
  isPrivate: boolean;
  planned: boolean;
  sell: SellGuidance | null;
}

export interface HeirGuide {
  audience: GuideAudience;
  preview: boolean;
  readOnly: boolean;
  asOf: string;
  feesLastChecked: string;
  instructions: string | null;
  attorney: { name: string | null; contact: string | null } | null;
  totals: { value: number; count: number; keep: number; sell: number; undecided: number; lowConfidence: number };
  byHeir: { heirId: string | null; name: string; relationship: string | null; total: number; slabs: GuideSlab[] }[];
  byLocation: { vault: VaultCode; label: string; slabs: GuideSlab[]; accountEmails: string[] }[];
  toSell: GuideSlab[];
  slabs: GuideSlab[];
  unplannedCount: number;
}

const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const money = (n: number) => usd0.format(Math.round(n));
const money2 = (n: number) => `$${n.toFixed(2)}`;

function basisLabel(s: GuideSlabInput): { label: string; confident: boolean } {
  const p = s.pricing;
  if (p && p.basis === "sales") {
    const confident = (FAIR_OFFER_MIN_CONFIDENCE as readonly string[]).includes(p.confidence);
    return { label: `Based on ${p.n} recent sale${p.n === 1 ? "" : "s"}${p.collectors ? ` from ${p.collectors} collector${p.collectors === 1 ? "" : "s"}` : ""}${confident ? "" : " (low confidence)"}`, confident };
  }
  if (p && p.basis === "own_sales") return { label: "Based on your sales only", confident: false };
  if (p && p.basis === "your_value") return { label: "Your own estimate", confident: false };
  if (p && p.basis === "cost_basis") return { label: "What you paid", confident: false };
  if (s.valuation.valueSource === "my_value") return { label: "Your own estimate", confident: false };
  if (s.valuation.valueSource === "cost_basis") return { label: "What you paid", confident: false };
  return { label: "Market quote", confident: false };
}

const exitLabel = (code: VaultCode) => (code === "physical" ? PLATFORM_FEES.physical.exitLabel : VAULT_LABELS[code]);

export function fairOfferFor(value: number, bestLabel: string, net: number): FairOffer {
  const dealerLow = Math.round(value * COMMON_DEALER_RANGE[0]);
  const dealerHigh = Math.round(value * COMMON_DEALER_RANGE[1]);
  const lowballUnder = Math.round(value * LOWBALL_FLOOR_PCT);
  return {
    kind: "numbers",
    dealerLow,
    dealerHigh,
    lowballUnder,
    text: `Selling it yourself on ${bestLabel} nets about ${money(net)}. A dealer offer of ${money(dealerLow)}–${money(dealerHigh)} is fair for a fast sale; under ${money(lowballUnder)} is likely a lowball.`,
  };
}

export const UNSURE_OFFER_TEXT = "We can't price this one with confidence. Get 2–3 offers and a second opinion before you accept anything.";

export function sellGuidanceFor(s: GuideSlabInput, feeRules: VaultFeeRule[] | undefined, confident: boolean): SellGuidance {
  const value = s.valuation.grossValue;
  const exit = findOptimalExitVault(value, s.vault_location, feeRules);
  const best = exit.best;
  const bestLabel = exitLabel(best.vaultCode);
  let moveWarning: string | null = null;
  const counted = confident ? "That's already counted in the net." : "Count that cost when you compare offers.";
  if (best.vaultCode !== s.vault_location) {
    const from = s.vault_location;
    // PSA Vault uses its published insured-shipping table for this slab's value (+ the early-withdrawal fee);
    // other vaults keep their flat fee. Worded as a short parenthetical either way.
    const quote = withdrawalQuote(from, value);
    const withdrawal = quote?.total ?? PLATFORM_FEES[from]?.withdrawalFee ?? 0;
    const withdrawalText = quote
      ? quote.customQuote
        ? ` (${VAULT_LABELS[from]} quotes withdrawals over $300,000 individually)`
        : ` (${VAULT_LABELS[from]} charges ${money2(quote.total)}: ${money2(quote.shipping)} insured shipping, published by PSA, plus ${money2(quote.earlyFee)} if it was vaulted under ${quote.earlyWindowDays} days ago; ${money2(quote.afterWindowTotal)} after that)`
      : withdrawal > 0
        ? ` (${VAULT_LABELS[from]} charges ${money(withdrawal)})`
        : "";
    const moveIn = best.vaultCode === "physical" ? 0 : moveInCostFor(best.vaultCode);
    const estimated = PLATFORM_FEES[best.vaultCode]?.moveInEstimated ? ", an estimate" : "";
    if (from === "physical") {
      moveWarning = `It's at home now. To sell on ${bestLabel}, ship it insured to ${bestLabel} first (about ${money(moveIn)}${estimated}). ${counted}`;
    } else if (best.vaultCode === "physical") {
      moveWarning = `This slab is in ${VAULT_LABELS[from]}. To sell it yourself it must be withdrawn first${withdrawalText}. ${counted}`;
    } else {
      moveWarning = `This slab is in ${VAULT_LABELS[from]}. To sell on ${bestLabel} it must be withdrawn${withdrawalText} and shipped insured (about ${money(moveIn)}${estimated}). ${counted}`;
    }
  }
  return {
    bestVault: best.vaultCode,
    bestLabel,
    net: confident ? best.netAfterTransfer : null,
    currentNet: confident ? exit.current.netAfterTransfer : null,
    moveWarning,
    offer: confident && value > 0 ? fairOfferFor(value, bestLabel, best.netAfterTransfer) : { kind: "unsure", text: UNSURE_OFFER_TEXT },
    label: "Rough guide, not an appraisal.",
  };
}

export const LOWBALL_TIPS: readonly string[] = [
  "Don't sell the whole collection as one lot to the first buyer. Selling everything as one lot usually means a lower price per slab.",
  "Get 2–3 offers before you accept anything.",
  "Look up each cert number yourself on the grader's own site (PSA, CGC, BGS or SGC) so you know exactly what you have.",
  "Sell the most valuable slabs one at a time.",
  "Be careful with buyers who rush you, or who only want to pay cash on the spot.",
  "Ask for every offer in writing.",
  "Never ship a slab before the payment has fully cleared.",
  "Talk to the estate attorney before selling anything.",
];

export function buildHeirGuide(input: {
  slabs: GuideSlabInput[];
  heirs: LegacyHeir[];
  entries: LegacyEntry[];
  settings: LegacySettings | null;
  mode: LegacyAccessMode;
  audience?: GuideAudience;
  feeRules?: VaultFeeRule[];
  now?: Date;
}): HeirGuide {
  const audience = input.audience ?? "owner";
  const preview = input.mode === "preview";
  const entryBySlab = new Map(input.entries.map((e) => [e.user_slab_id, e]));
  const heirById = new Map(input.heirs.map((h) => [h.id, h]));

  // Preview (free): only the slabs that have a plan (at most 3). Full / lapsed: every slab.
  let source = preview ? input.slabs.filter((s) => entryBySlab.has(s.id)) : input.slabs;
  if (audience === "contact") source = source.filter((s) => !entryBySlab.get(s.id)?.is_private);

  const slabs: GuideSlab[] = source.map((s) => {
    const e = entryBySlab.get(s.id);
    const { label, confident } = basisLabel(s);
    const heir = e?.heir_id ? heirById.get(e.heir_id) ?? null : null;
    const decision = e?.decision ?? "undecided";
    const showNote = e?.personal_note && !(audience === "contact" && e.note_private);
    const showSafe = e?.safe_location && !(audience === "contact" && e.safe_location_private);
    return {
      id: s.id,
      title: s.title,
      cert: s.cert_number,
      grader: String(s.spec.grader),
      grade: Number(s.spec.grade),
      imageUrl: s.front_image_url ?? null,
      vault: s.vault_location,
      vaultLabel: VAULT_LABELS[s.vault_location],
      value: s.valuation.grossValue,
      basisLabel: label,
      confident,
      heirId: heir?.id ?? null,
      heirName: heir ? maskSecrets(heir.first_name) : null,
      decision,
      note: showNote ? maskSecrets(e!.personal_note) : null,
      notePrivate: Boolean(e?.note_private),
      accountEmail: e?.account_email ? maskSecrets(e.account_email) : null,
      safeLocation: showSafe ? maskSecrets(e!.safe_location) : null,
      safeLocationPrivate: e ? e.safe_location_private : true,
      isPrivate: Boolean(e?.is_private),
      planned: Boolean(e),
      sell: decision === "sell" ? sellGuidanceFor(s, input.feeRules, confident) : null,
    };
  });

  const totals = {
    value: Math.round(slabs.reduce((t, s) => t + s.value, 0) * 100) / 100,
    count: slabs.length,
    keep: slabs.filter((s) => s.decision === "keep").length,
    sell: slabs.filter((s) => s.decision === "sell").length,
    undecided: slabs.filter((s) => s.decision === "undecided").length,
    lowConfidence: slabs.filter((s) => !s.confident).length,
  };

  const byHeirMap = new Map<string, HeirGuide["byHeir"][number]>();
  for (const h of input.heirs) byHeirMap.set(h.id, { heirId: h.id, name: maskSecrets(h.first_name) ?? "", relationship: maskSecrets(h.relationship), total: 0, slabs: [] });
  const notDecided: HeirGuide["byHeir"][number] = { heirId: null, name: "Not decided yet", relationship: null, total: 0, slabs: [] };
  for (const s of slabs) {
    const bucket = (s.heirId && byHeirMap.get(s.heirId)) || notDecided;
    bucket.slabs.push(s);
    bucket.total = Math.round((bucket.total + s.value) * 100) / 100;
  }
  const byHeir = [...byHeirMap.values()].filter((h) => h.slabs.length > 0 || audience === "owner");
  if (notDecided.slabs.length) byHeir.push(notDecided);

  const order: VaultCode[] = ["psa_vault", "courtyard", "ebay_vault", "fanatics", "physical"];
  const byLocation = order
    .map((vault) => {
      const here = slabs.filter((s) => s.vault === vault);
      const accountEmails = [...new Set(here.map((s) => s.accountEmail).filter((x): x is string => Boolean(x)))];
      return { vault, label: vault === "physical" ? "Home safe" : VAULT_LABELS[vault], slabs: here, accountEmails };
    })
    .filter((g) => g.slabs.length > 0);

  const now = input.now ?? new Date();
  return {
    audience,
    preview,
    readOnly: input.mode === "lapsed",
    asOf: now.toISOString(),
    feesLastChecked: FEES_LAST_CHECKED,
    instructions: maskSecrets(input.settings?.family_instructions ?? null),
    attorney:
      input.settings?.attorney_name || input.settings?.attorney_contact
        ? { name: maskSecrets(input.settings.attorney_name), contact: maskSecrets(input.settings.attorney_contact) }
        : null,
    totals,
    byHeir,
    byLocation,
    toSell: slabs.filter((s) => s.sell).sort((a, b) => b.value - a.value),
    slabs,
    unplannedCount: input.slabs.filter((s) => !entryBySlab.has(s.id)).length,
  };
}
