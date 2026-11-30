// Pure cert-number parsing shared by the client form, server actions and tests.
import { GRADERS, type Grader } from "@/types/database";

export interface CertRule {
  /** Inclusive digit-count range for the grader's cert / serial numbers. */
  min: number;
  max: number;
  example: string;
}

/** Generous on purpose: graders have changed formats over the years. Digits only after normalizing. */
export const CERT_RULES: Record<Grader, CertRule> = {
  PSA: { min: 6, max: 10, example: "91827304" },
  BGS: { min: 6, max: 10, example: "0012345678" },
  SGC: { min: 6, max: 12, example: "1234567001" },
  CGC: { min: 6, max: 12, example: "4012345001" },
};

export type CertParseResult =
  | { ok: true; grader: Grader; certNumber: string; graderDetected: boolean }
  | { ok: false; error: string };

const GRADER_ALIASES: { re: RegExp; grader: Grader }[] = [
  { re: /^(?:psa|psa\/dna|psadna)\b/i, grader: "PSA" },
  { re: /^(?:bgs|bvg|bccg|beckett)\b/i, grader: "BGS" },
  { re: /^sgc\b/i, grader: "SGC" },
  { re: /^cgc\b/i, grader: "CGC" },
];

const URL_PATTERNS: { re: RegExp; grader: Grader }[] = [
  { re: /psacard\.com\/cert\/(\d[\d-]*)/i, grader: "PSA" },
  { re: /beckett\.com\/[^?#]*?(?:serial|cert)[^\d]*(\d[\d-]*)/i, grader: "BGS" },
  { re: /gosgc\.com\/[^?#]*?(?:cert|lookup)[^\d]*(\d[\d-]*)/i, grader: "SGC" },
  { re: /cgccards\.com\/[^?#]*?cert[^\d]*(\d[\d-]*)/i, grader: "CGC" },
];

export const isGrader = (v: string): v is Grader => (GRADERS as readonly string[]).includes(v);

/** Strip everything but digits ("9182-7304", "#91827304 " → "91827304"). Keeps leading zeros. */
export const certDigits = (raw: string) => raw.replace(/\D/g, "");

/**
 * Turn whatever the user typed or pasted into a grader + cert number.
 * Accepts: "91827304", "PSA 91827304", "BGS #0012345678", "SGC 1234567-001",
 * or a grader's cert-verification URL. A grader named in the text wins over `defaultGrader`.
 */
export function parseCertInput(raw: string, defaultGrader: Grader = "PSA"): CertParseResult {
  const input = (raw ?? "").trim();
  if (!input) return { ok: false, error: "Type the cert number from the slab label." };
  if (input.length > 200) return { ok: false, error: "That's too long to be a cert number." };

  let grader = defaultGrader;
  let graderDetected = false;
  let body = input;

  const url = URL_PATTERNS.find((p) => p.re.test(input));
  if (url) {
    grader = url.grader;
    graderDetected = true;
    body = input.match(url.re)?.[1] ?? "";
  } else {
    const alias = GRADER_ALIASES.find((a) => a.re.test(input));
    if (alias) {
      grader = alias.grader;
      graderDetected = true;
      body = input.replace(alias.re, "");
    }
  }

  if (/[a-z]/i.test(body.replace(/\b(?:cert|no|number|serial)\b/gi, ""))) {
    return { ok: false, error: "Cert numbers are digits only. Check the label and try again." };
  }
  const certNumber = certDigits(body);
  const rule = CERT_RULES[grader];
  if (certNumber.length < rule.min || certNumber.length > rule.max) {
    return {
      ok: false,
      error: `${grader} cert numbers are ${rule.min}–${rule.max} digits (e.g. ${rule.example}). You typed ${certNumber.length}.`,
    };
  }
  if (/^0+$/.test(certNumber)) return { ok: false, error: "That cert number is all zeros." };
  return { ok: true, grader, certNumber, graderDetected };
}

/** Same grader + same cert digits = the same physical slab. */
export function sameSlab(a: { grader: string; cert_number: string }, b: { grader: string; certNumber: string }) {
  return a.grader === b.grader && certDigits(a.cert_number) === certDigits(b.certNumber) && certDigits(b.certNumber).length > 0;
}
