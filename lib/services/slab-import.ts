import "server-only";
import type { DataStore } from "@/lib/data/store";
import { isEbayConfigured, isSupabaseConfigured } from "@/lib/env";
import { isValidPsaCert, lookupPsaCert, normalizeCert } from "@/lib/services/psa-api";
import { syncSpecQuotes } from "@/lib/services/quote-sync";
import { canonicalTitle } from "@/lib/utils";
import type { CardSpec, CertLookupResult, UserSlab } from "@/types/database";

// ─── Cert resolution (cache → shared DB → PSA API) ───────────────────────────
const g = globalThis as unknown as { __certCache?: Map<string, CertLookupResult> };
export const certCache = (g.__certCache ??= new Map());

export async function resolveCert(store: DataStore, rawCert: string): Promise<CertLookupResult> {
  const cert = normalizeCert(rawCert);
  if (!isValidPsaCert(cert)) throw new Error(`"${rawCert}" isn't a valid PSA cert (6–10 digits).`);
  const hit = certCache.get(cert);
  if (hit) return { ...hit, source: hit.source === "mock" ? "mock" : "cache" };

  const shared = await store.findCachedCert("PSA", cert);
  if (shared) {
    const res: CertLookupResult = {
      certNumber: cert,
      grader: "PSA",
      spec: shared.spec,
      title: canonicalTitle(shared.spec),
      frontImageUrl: shared.front,
      backImageUrl: shared.back,
      autographGrade: null,
      source: "cache",
    };
    certCache.set(cert, res);
    return res;
  }

  const res = await lookupPsaCert(cert);
  certCache.set(cert, res);
  if (certCache.size > 2000) certCache.delete(certCache.keys().next().value!);
  return res;
}

export async function saveSlabs(
  store: DataStore,
  userId: string,
  items: { lookup: CertLookupResult; vault: UserSlab["vault_location"]; cost: number; acquired?: string; notes?: string; myValue?: number }[],
) {
  const specs = new Map<string, CardSpec>();
  const rows = [];
  for (const it of items) {
    const spec = await store.upsertCardSpec(it.lookup.spec);
    specs.set(spec.id, spec);
    rows.push({
      user_id: userId,
      card_spec_id: spec.id,
      cert_number: it.lookup.certNumber,
      grader: it.lookup.grader,
      vault_location: it.vault,
      cost_basis: it.cost,
      acquired_date: it.acquired ?? null,
      front_image_url: it.lookup.frontImageUrl,
      back_image_url: it.lookup.backImageUrl,
      notes: it.notes ?? null,
      ...(it.myValue != null ? { my_value: it.myValue } : {}),
    });
  }
  const inserted = await store.insertUserSlabs(rows);

  // Price brand-new specs right away (others are already cached / handled by cron).
  // Skip when a live database has no eBay keys yet (every call would just fail).
  const canPrice = isEbayConfigured() || !isSupabaseConfigured();
  const fresh = canPrice ? [...specs.values()].filter((s) => !s.last_synced_at).slice(0, 25) : [];
  for (const spec of fresh) await syncSpecQuotes(store, spec);
  return { inserted, specs: [...specs.values()] };
}

