import "server-only";
import { isPsaConfigured, isSupabaseConfigured } from "@/lib/env";
import type { DataStore } from "@/lib/data/store";
import { certDigits, sameSlab } from "@/lib/cert-parse";
import { mockPsaLookup, PsaApiError } from "@/lib/services/psa-api";
import { resolveCert } from "@/lib/services/slab-import";
import { canonicalTitle, errorMessage } from "@/lib/utils";
import type { CardSpec, CertLookupResult, Grader, UserSlab } from "@/types/database";

/**
 * Pluggable cert lookup. Providers are tried in order; the first that returns a card wins.
 * A provider returns null for "not mine / nothing found" and throws only for real outages,
 * which are turned into a friendly reason so the user can still finish by hand.
 */
export interface CertLookupProvider {
  readonly id: string;
  supports(grader: Grader): boolean;
  lookup(store: DataStore, grader: Grader, certNumber: string): Promise<CertLookupResult | null>;
}

/** Someone on SlabVault already added this exact slab: reuse its card details (0 API calls). */
const sharedCacheProvider: CertLookupProvider = {
  id: "shared_cache",
  supports: () => true,
  async lookup(store, grader, certNumber) {
    const hit = await store.findCachedCert(grader, certNumber);
    if (!hit) return null;
    return {
      certNumber,
      grader,
      spec: hit.spec,
      title: canonicalTitle(hit.spec),
      frontImageUrl: hit.front,
      backImageUrl: hit.back,
      autographGrade: null,
      source: "cache",
    };
  },
};

/** PSA Public API, only when PSA_API_KEY is set. */
const psaApiProvider: CertLookupProvider = {
  id: "psa_api",
  supports: (g) => g === "PSA" && isPsaConfigured(),
  lookup: (store, _g, certNumber) => resolveCert(store, certNumber),
};

/** Demo store only: deterministic sample cards so every flow can be tried without keys. */
const demoProvider: CertLookupProvider = {
  id: "demo",
  supports: (g) => g === "PSA" && !isSupabaseConfigured() && !isPsaConfigured(),
  lookup: async (_s, _g, certNumber) => mockPsaLookup(certNumber),
};

export const CERT_PROVIDERS: CertLookupProvider[] = [sharedCacheProvider, psaApiProvider, demoProvider];

export interface CertDuplicate {
  slabId: string;
  title: string;
}

export type CertEntryResult =
  | { status: "found"; lookup: CertLookupResult; duplicate: CertDuplicate | null; sameCardOwned: number }
  | { status: "partial"; grader: Grader; certNumber: string; reason: string; duplicate: CertDuplicate | null };

function friendlyReason(grader: Grader, certNumber: string, err: unknown): string {
  if (err instanceof PsaApiError) {
    if (err.status === 404) return `PSA has no record of cert ${certNumber}. Double-check the number, or add it by typing the details.`;
    if (err.status === 429) return "PSA's daily lookup limit is used up. Fill in the details from the label for now.";
    if (err.status === 401 || err.status === 403) return "PSA lookups aren't switched on yet. Fill in the details from the label.";
  }
  const msg = errorMessage(err);
  if (/budget|rate limit/i.test(msg)) return "Today's lookup limit is used up. Fill in the details from the label for now.";
  return grader === "PSA" ? "We couldn't reach PSA just now. Fill in the details from the label." : `Automatic ${grader} lookups aren't available yet. Fill in the details from the label.`;
}

async function findDuplicate(store: DataStore, owned: UserSlab[], grader: Grader, certNumber: string): Promise<CertDuplicate | null> {
  const dup = owned.find((s) => sameSlab(s, { grader, certNumber }));
  if (!dup) return null;
  const [spec] = await store.getCardSpecs([dup.card_spec_id]);
  return { slabId: dup.id, title: spec ? canonicalTitle(spec) : `${grader} ${dup.cert_number}` };
}

const specKey = (s: Pick<CardSpec, "category" | "sport_or_game" | "year" | "brand_set" | "card_number" | "variant" | "grader" | "grade">) =>
  [s.category, s.sport_or_game, s.year, s.brand_set, s.card_number, s.variant, s.grader, Number(s.grade)].join("|").toLowerCase();

export async function lookupCertEntry(
  store: DataStore,
  owned: UserSlab[],
  grader: Grader,
  rawCert: string,
  providers: CertLookupProvider[] = CERT_PROVIDERS,
): Promise<CertEntryResult> {
  const certNumber = certDigits(rawCert);
  const duplicate = await findDuplicate(store, owned, grader, certNumber);

  let lastError: unknown = null;
  for (const p of providers) {
    if (!p.supports(grader)) continue;
    try {
      const lookup = await p.lookup(store, grader, certNumber);
      if (!lookup) continue;
      // Same card (not the same slab) already owned — informational only.
      const ownedSpecs = await store.getCardSpecs([...new Set(owned.map((s) => s.card_spec_id))]);
      const key = specKey(lookup.spec);
      const sameCardOwned = ownedSpecs.filter((s) => specKey(s) === key).length;
      return { status: "found", lookup: { ...lookup, certNumber, grader }, duplicate, sameCardOwned };
    } catch (err) {
      lastError = err;
    }
  }
  const reason = lastError
    ? friendlyReason(grader, certNumber, lastError)
    : grader === "PSA" && !isPsaConfigured()
      ? "PSA lookups aren't switched on yet. Fill in the details from the label."
      : `Automatic ${grader} lookups aren't available yet. Fill in the details from the label.`;
  return { status: "partial", grader, certNumber, reason, duplicate };
}
