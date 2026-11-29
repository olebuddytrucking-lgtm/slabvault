import "server-only";
import { z } from "zod";
import { env, isPsaConfigured, isSupabaseConfigured } from "@/lib/env";
import { consumeCalls, remainingCalls } from "@/lib/services/rate-limit";
import { DEMO_CATALOG, placeholderSlabImage } from "@/lib/data/demo-catalog";
import { canonicalTitle, formatGrade, hashString } from "@/lib/utils";
import type { CardSpecInsert, Category, CertLookupResult } from "@/types/database";

const PSA_BASE = "https://api.psacard.com/publicapi";
const PROVIDER = "psa";

// ─── Response schemas ────────────────────────────────────────────────────────
const strOrNum = z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v).trim()));

const PsaCertSchema = z
  .object({
    CertNumber: strOrNum,
    SpecID: strOrNum,
    Year: strOrNum,
    YearIssued: strOrNum,
    Brand: strOrNum,
    Category: strOrNum,
    CardNumber: strOrNum,
    Subject: strOrNum,
    Variety: strOrNum,
    CardGrade: strOrNum,
    GradeDescription: strOrNum,
    AutographGrade: strOrNum,
    TotalPopulation: z.number().nullish(),
    PopulationHigher: z.number().nullish(),
  })
  .passthrough();
export type PsaCert = z.infer<typeof PsaCertSchema>;

const PsaEnvelopeSchema = z
  .object({
    PSACert: PsaCertSchema.nullish(),
    IsValidRequest: z.boolean().nullish(),
    ServerMessage: z.string().nullish(),
  })
  .passthrough();

const PsaImagesSchema = z.array(
  z.object({ IsFrontImage: z.boolean(), ImageURL: z.string().url() }).passthrough(),
);

export class PsaApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = "PsaApiError";
  }
}

// ─── Normalization ───────────────────────────────────────────────────────────
const TCG_KEYWORDS: { re: RegExp; game: string }[] = [
  { re: /pok[eé]mon/i, game: "Pokemon" },
  { re: /magic|mtg/i, game: "Magic" },
  { re: /yu-?gi-?oh/i, game: "Yu-Gi-Oh" },
  { re: /one\s*piece/i, game: "One Piece" },
  { re: /lorcana/i, game: "Lorcana" },
  { re: /dragon\s*ball/i, game: "Dragon Ball" },
];

const SPORT_KEYWORDS: { re: RegExp; sport: string }[] = [
  { re: /basketball/i, sport: "Basketball" },
  { re: /football/i, sport: "Football" },
  { re: /baseball/i, sport: "Baseball" },
  { re: /hockey/i, sport: "Hockey" },
  { re: /soccer/i, sport: "Soccer" },
  { re: /golf/i, sport: "Golf" },
  { re: /box|mma|ufc|wrestl/i, sport: "Combat" },
  { re: /racing|nascar|f1/i, sport: "Racing" },
];

export function classifyCategory(cert: Pick<PsaCert, "Category" | "Subject" | "Brand">): {
  category: Category;
  sport_or_game: string;
} {
  const haystack = [cert.Category, cert.Subject, cert.Brand].filter(Boolean).join(" ");
  const tcg = TCG_KEYWORDS.find((k) => k.re.test(haystack));
  if (tcg) return { category: "tcg", sport_or_game: tcg.game };
  const sport = SPORT_KEYWORDS.find((k) => k.re.test(haystack));
  return { category: "sports", sport_or_game: sport?.sport ?? "Multi-Sport" };
}

function smartTitleCase(input: string | null | undefined) {
  if (!input) return "";
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((w) => {
      if (!w) return w;
      if (/\d/.test(w) || w.length <= 2) return w.toUpperCase();
      return w
        .split("-")
        .map((p) => (p ? p[0]!.toUpperCase() + p.slice(1) : p))
        .join("-");
    })
    .join(" ")
    .trim();
}

/** "GEM MT 10" → 10, "NM-MT 8.5" → 8.5, "AUTHENTIC" → 0 */
export function parseGrade(cardGrade: string | null | undefined): number {
  if (!cardGrade) return 0;
  const m = cardGrade.match(/(\d+(?:\.\d)?)\s*$/) ?? cardGrade.match(/(\d+(?:\.\d)?)/);
  const n = m ? Number.parseFloat(m[1]!) : 0;
  return Number.isFinite(n) && n >= 0 && n <= 10 ? n : 0;
}

export function mapPsaCertToSpec(cert: PsaCert): CardSpecInsert {
  const { category, sport_or_game } = classifyCategory(cert);
  const yearRaw = cert.Year ?? cert.YearIssued ?? "";
  const year = Number.parseInt(yearRaw.slice(0, 4), 10);
  const grade = parseGrade(cert.CardGrade ?? cert.GradeDescription);
  const variety = smartTitleCase(cert.Variety);
  return {
    category,
    sport_or_game,
    year: Number.isFinite(year) ? year : 0,
    brand_set: smartTitleCase(cert.Brand),
    card_number: (cert.CardNumber ?? "").replace(/^#/, "").trim(),
    subject_name: smartTitleCase(cert.Subject) || "Unknown Subject",
    variant: grade === 0 && !variety ? "Authentic" : variety || "Base",
    grader: "PSA",
    grade,
    // PSA Public API returns these as null on the free tier; keep whatever we get.
    pop_count: cert.TotalPopulation ?? null,
    pop_higher: cert.PopulationHigher ?? null,
  };
}

// ─── HTTP ────────────────────────────────────────────────────────────────────
async function psaFetch(path: string): Promise<unknown> {
  const { PSA_API_KEY, PSA_DAILY_CALL_BUDGET } = env();
  consumeCalls(PROVIDER, PSA_DAILY_CALL_BUDGET);
  const res = await fetch(`${PSA_BASE}${path}`, {
    headers: { Authorization: `bearer ${PSA_API_KEY}`, "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 401 || res.status === 403) throw new PsaApiError("PSA cert lookup is unavailable right now. Use the Manual entry tab to add this slab.", res.status);
  if (res.status === 429) throw new PsaApiError("PSA rate limit reached (free tier: 100 calls/day).", 429);
  if (res.status === 404) throw new PsaApiError("Cert not found at PSA.", 404);
  if (!res.ok) throw new PsaApiError(`PSA API error ${res.status}`, res.status);
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new PsaApiError("PSA returned a non-JSON response.");
  }
}

export async function fetchPsaCert(certNumber: string): Promise<PsaCert> {
  const raw = await psaFetch(`/cert/GetByCertNumber/${encodeURIComponent(certNumber)}`);
  const parsed = PsaEnvelopeSchema.safeParse(raw);
  if (!parsed.success) throw new PsaApiError("Unexpected PSA response shape.");
  const { PSACert, IsValidRequest, ServerMessage } = parsed.data;
  if (IsValidRequest === false || (ServerMessage && ServerMessage !== "Request successful")) {
    throw new PsaApiError(ServerMessage || "PSA marked the request as invalid.");
  }
  if (!PSACert || !PSACert.CertNumber) throw new PsaApiError(`Cert ${certNumber} not found at PSA.`, 404);
  return PSACert;
}

export async function fetchPsaImages(certNumber: string): Promise<{ front: string | null; back: string | null }> {
  try {
    const raw = await psaFetch(`/cert/GetImagesByCertNumber/${encodeURIComponent(certNumber)}`);
    const parsed = PsaImagesSchema.safeParse(raw ?? []);
    if (!parsed.success) return { front: null, back: null };
    return {
      front: parsed.data.find((i) => i.IsFrontImage)?.ImageURL ?? null,
      back: parsed.data.find((i) => !i.IsFrontImage)?.ImageURL ?? null,
    };
  } catch {
    // Images are best-effort; older certs often have none.
    return { front: null, back: null };
  }
}

// ─── Mock ────────────────────────────────────────────────────────────────────
/** Deterministic: the same cert always resolves to the same card. */
export function mockPsaLookup(certNumber: string): CertLookupResult {
  const demo =
    DEMO_CATALOG.find((c) => c.owned?.cert === certNumber) ??
    DEMO_CATALOG[hashString(certNumber) % DEMO_CATALOG.length]!;
  const spec = { ...demo.spec };
  const title = canonicalTitle(spec);
  const hue = (demo.n * 47) % 360;
  return {
    certNumber,
    grader: "PSA",
    spec,
    title,
    frontImageUrl: placeholderSlabImage(title, `${spec.grader} ${formatGrade(spec.grade)}`, "front", hue),
    backImageUrl: placeholderSlabImage(title, "", "back", hue),
    autographGrade: null,
    source: "mock",
  };
}

// ─── Public API ──────────────────────────────────────────────────────────────
export const normalizeCert = (raw: string) => raw.replace(/[^0-9]/g, "");
export const isValidPsaCert = (cert: string) => /^\d{6,10}$/.test(cert);

export async function lookupPsaCert(certInput: string): Promise<CertLookupResult> {
  const certNumber = normalizeCert(certInput);
  if (!isValidPsaCert(certNumber)) throw new PsaApiError(`"${certInput}" is not a valid PSA cert number (6–10 digits).`);
  if (!isPsaConfigured()) {
    if (isSupabaseConfigured()) {
      throw new PsaApiError("PSA cert lookup isn't switched on yet. Use the Manual entry tab to add this slab now.");
    }
    return mockPsaLookup(certNumber);
  }

  const cert = await fetchPsaCert(certNumber);
  const spec = mapPsaCertToSpec(cert);
  const images = env().PSA_FETCH_IMAGES ? await fetchPsaImages(certNumber) : { front: null, back: null };
  return {
    certNumber,
    grader: "PSA",
    spec,
    title: canonicalTitle(spec),
    frontImageUrl: images.front,
    backImageUrl: images.back,
    autographGrade: cert.AutographGrade ?? null,
    source: "psa_api",
  };
}

export function psaCallsRemaining() {
  return isPsaConfigured() ? remainingCalls(PROVIDER, env().PSA_DAILY_CALL_BUDGET) : Infinity;
}

/** Calls each lookup costs (cert + optional images). */
export function psaCallsPerLookup() {
  return isPsaConfigured() ? (env().PSA_FETCH_IMAGES ? 2 : 1) : 0;
}
