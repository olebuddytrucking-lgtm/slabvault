// Pure want-list alert matcher (no I/O). Runs only behind WANT_ALERTS_LIVE; until live listings
// are connected the cron calls it in dry-run mode and nothing is saved or emailed.
import { normalizeCardNumber, normalizeKeyText, normalizeVariant } from "@/lib/pricing/cardKey";
import type { Confidence } from "@/lib/pricing/fairValue";
import { TITLE_JUNK, subjectLastName } from "@/lib/services/ebay-match";

export const DEFAULT_UNDER_VALUE_PCT = 10;

export interface WantForMatch {
  id: string;
  subjectName: string;
  brandSet: string;
  cardNumber: string;
  variant: string;
  grader: string;
  gradeMin: number;
  gradeMax: number;
  maxPrice: number | null;
}

export interface ListingForMatch {
  url: string;
  title: string;
  price: number;
  shipping: number;
}

export interface FairForMatch {
  value: number | null;
  confidence: Confidence;
}

export interface Threshold {
  threshold: number | null;
  /** Leg (a): the user's own max price. */
  maxPrice: number | null;
  /** Leg (b): fair value − pct, only when confidence is Medium or High. */
  underValue: number | null;
  pct: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The lower of (a) max price and (b) fair value × (1 − pct/100). Leg (b) needs Medium/High confidence. */
export function alertThreshold(maxPrice: number | null, fair: FairForMatch | null, pct: number = DEFAULT_UNDER_VALUE_PCT): Threshold {
  const p = Number.isFinite(pct) ? Math.min(90, Math.max(0, pct)) : DEFAULT_UNDER_VALUE_PCT;
  const a = maxPrice != null && maxPrice > 0 ? maxPrice : null;
  const b =
    fair && fair.value != null && fair.value > 0 && (fair.confidence === "medium" || fair.confidence === "high")
      ? round2(fair.value * (1 - p / 100))
      : null;
  const legs = [a, b].filter((x): x is number => x != null);
  return { threshold: legs.length ? Math.min(...legs) : null, maxPrice: a, underValue: b, pct: p };
}

export interface WhyPart {
  field: "name" | "set" | "number" | "variant" | "grader" | "grade" | "price";
  ok: boolean;
  text: string;
}

export interface MatchResult {
  matched: boolean;
  why: WhyPart[];
  /** First failing check, for dry-run logs. */
  reason: string | null;
  allIn: number;
  threshold: Threshold;
}

/** Words that mean a parallel / insert / auto, so a "Base" want must not match. */
const NON_BASE = /\b(refractor|auto|autograph|autographed|parallel|patch|relic|ssp|sp|variation|var|gold|silver|mojo|wave|shimmer|cracked ice|holo prizm|numbered)\b|\/\s?\d{1,4}\b/i;

const hasTokens = (haystack: string, needle: string) => {
  const hay = ` ${normalizeKeyText(haystack)} `;
  return normalizeKeyText(needle)
    .split(" ")
    .filter((t) => t.length > 0)
    .every((t) => hay.includes(` ${t} `));
};

/** Grade printed after the grader, e.g. "PSA 10", "PSA GEM MT 10", "BGS 9.5". */
export function gradeInTitle(title: string, grader: string): number | null {
  const re = new RegExp(`\\b${grader}\\b[\\s-]*(?:gem\\s*(?:mint|mt)|mint|mt|nm-?mt|pristine|black\\s*label)?[\\s-]*(\\d{1,2}(?:\\.5)?)(?![.\\d])`, "i");
  const m = title.match(re);
  if (!m) return null;
  const g = Number(m[1]);
  return g >= 1 && g <= 10 ? g : null;
}

const fmt = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;

export function matchListing(want: WantForMatch, listing: ListingForMatch, fair: FairForMatch | null, pct: number = DEFAULT_UNDER_VALUE_PCT): MatchResult {
  const title = listing.title ?? "";
  const why: WhyPart[] = [];
  const allIn = round2(Number(listing.price) + Number(listing.shipping || 0));
  const threshold = alertThreshold(want.maxPrice, fair, pct);
  const fail = (reason: string): MatchResult => ({ matched: false, why, reason, allIn, threshold });

  if (TITLE_JUNK.test(title)) return fail("lot, reprint or raw listing");

  // Name: last name, plus the full name when it has 2+ tokens.
  const last = subjectLastName(want.subjectName);
  const fullOk = normalizeKeyText(want.subjectName).split(" ").length >= 2 ? hasTokens(title, want.subjectName) : true;
  const nameOk = hasTokens(title, last) && fullOk;
  why.push({ field: "name", ok: nameOk, text: `Name ${nameOk ? "✓" : "✗"} ${want.subjectName}` });
  if (!nameOk) return fail("name");

  const setOk = want.brandSet.trim() === "" ? true : hasTokens(title, want.brandSet);
  why.push({ field: "set", ok: setOk, text: `Set ${setOk ? "✓" : "✗"} ${want.brandSet || "any"}` });
  if (!setOk) return fail("set");

  const num = normalizeCardNumber(want.cardNumber);
  const numRe = new RegExp(`(?:^|[^a-z0-9])#?\\s*0*${num.replace(/[-]/g, "\\-")}(?![a-z0-9])`, "i");
  // Drop the "PSA 10" part first so a grade can't pass for card #10.
  const titleForNumber = title.replace(new RegExp(`\\b${want.grader}\\b[\\s-]*(?:[a-z]+\\s*){0,3}\\d{1,2}(?:\\.5)?`, "ig"), " ");
  const numberOk = num.length > 0 && numRe.test(titleForNumber.toLowerCase());
  why.push({ field: "number", ok: numberOk, text: `#${want.cardNumber} ${numberOk ? "✓" : "✗"}` });
  if (!numberOk) return fail("card number");

  const variant = normalizeVariant(want.variant);
  const variantOk = variant === "base" ? !NON_BASE.test(title) : hasTokens(title, variant);
  why.push({ field: "variant", ok: variantOk, text: `${variant === "base" ? "Base" : want.variant} ${variantOk ? "✓" : "✗"}` });
  if (!variantOk) return fail("variant / parallel");

  const graderOk = new RegExp(`\\b${want.grader}\\b`, "i").test(title);
  why.push({ field: "grader", ok: graderOk, text: `${want.grader} ${graderOk ? "✓" : "✗"}` });
  if (!graderOk) return fail("grader");

  const g = gradeInTitle(title, want.grader);
  const gradeOk = g != null && g >= want.gradeMin && g <= want.gradeMax;
  const range = want.gradeMin === want.gradeMax ? `want ${want.gradeMin}` : `want ${want.gradeMin}–${want.gradeMax}`;
  why.push({ field: "grade", ok: gradeOk, text: `Grade ${g ?? "?"} ${gradeOk ? "✓" : "✗"} (${range})` });
  if (!gradeOk) return fail("grade");

  const t = threshold.threshold;
  const priceOk = t != null && allIn <= t;
  const basis =
    t == null
      ? "no max price and not enough sales"
      : threshold.underValue != null && t === threshold.underValue && fair
        ? `fair value ${fmt(fair.value ?? 0)} − ${threshold.pct}%, ${fair.confidence === "high" ? "High" : "Medium"}`
        : "your max price";
  why.push({ field: "price", ok: priceOk, text: t == null ? `Price ${fmt(allIn)} (${basis})` : `${fmt(allIn)} ${priceOk ? "≤" : ">"} ${fmt(t)} (${basis})` });
  if (!priceOk) return fail("price");

  return { matched: true, why, reason: null, allIn, threshold };
}

export const whyText = (why: WhyPart[]) => why.map((w) => w.text).join(" · ");
