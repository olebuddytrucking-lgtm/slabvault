import type { NextRequest } from "next/server";
import { z } from "zod";
import { authenticateExtension, json, preflight } from "@/lib/extension-auth";
import { resolveCert, saveSlabs } from "@/lib/services/slab-import";
import { snapshotForSlab } from "@/lib/services/slab-valuation";
import { assertCanAddSlabs, limitsFor, TierLimitError, type LimitAudience } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import { errorMessage } from "@/lib/utils";
import { normalizeCert } from "@/lib/services/psa-api";
import { VAULT_CODES } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ImportSchema = z.object({
  certNumber: z.union([z.string(), z.number()]).transform((v) => String(v)).pipe(z.string().min(6).max(20)),
  vaultLocation: z.enum(VAULT_CODES),
  costBasis: z.coerce.number().min(0).max(10_000_000).optional(),
  sourceUrl: z.string().url().max(2000).optional(),
});

export function OPTIONS(req: NextRequest) {
  return preflight(req);
}

/** Connection test for the extension popup. */
export async function GET(req: NextRequest) {
  const auth = await authenticateExtension(req);
  if (!auth.ok) return auth.response;
  const profile = await auth.store.getProfile(auth.userId, auth.email);
  const slabs = await auth.store.listUserSlabs(auth.userId);
  const l = limitsFor(profile.tier);
  // JSON has no Infinity: unlimited caps are sent as null.
  const limits = { ...l, maxSlabs: Number.isFinite(l.maxSlabs) ? l.maxSlabs : null, maxWatchlist: Number.isFinite(l.maxWatchlist) ? l.maxWatchlist : null };
  return json(req, { ok: true, email: profile.email, tier: profile.tier, slabCount: slabs.length, limits });
}

/** POST { certNumber, vaultLocation, costBasis?, sourceUrl? } → imported slab + net liquidation + arbitrage status */
export async function POST(req: NextRequest) {
  const auth = await authenticateExtension(req);
  if (!auth.ok) return auth.response;

  const parsed = ImportSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
  const { vaultLocation, costBasis = 0, sourceUrl } = parsed.data;
  const certNumber = normalizeCert(parsed.data.certNumber);

  try {
    const { store, userId, email } = auth;
    const profile = await store.getProfile(userId, email);
    const limits = limitsFor(profile.tier);
    const existing = await store.listUserSlabs(userId);

    const owned = existing.find((s) => s.grader === "PSA" && s.cert_number === certNumber);
    if (owned) {
      const [spec] = await store.getCardSpecs([owned.card_spec_id]);
      if (!spec) return json(req, { error: "Card spec missing" }, 500);
      const snapshot = await snapshotForSlab(store, spec, owned.vault_location, owned.cost_basis, limits);
      return json(req, { ok: true, alreadyOwned: true, slabId: owned.id, certNumber, ...snapshot });
    }

    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    assertCanAddSlabs(profile.tier, existing, [vaultLocation], audience);
    const lookup = await resolveCert(store, certNumber);
    const host = sourceUrl ? new URL(sourceUrl).hostname.replace(/^www\./, "") : null;
    const { inserted, specs } = await saveSlabs(store, userId, [
      { lookup, vault: vaultLocation, cost: costBasis, notes: host ? `Imported via Chrome extension from ${host}` : "Imported via Chrome extension" },
    ]);
    const slab = inserted[0]!;
    const spec = specs.find((s) => s.id === slab.card_spec_id)!;
    const snapshot = await snapshotForSlab(store, spec, vaultLocation, costBasis, limits);

    return json(req, {
      ok: true,
      alreadyOwned: false,
      slabId: slab.id,
      certNumber,
      lookupSource: lookup.source,
      frontImageUrl: lookup.frontImageUrl?.startsWith("http") ? lookup.frontImageUrl : null,
      ...snapshot,
    }, 201);
  } catch (err) {
    const status = err instanceof TierLimitError ? 402 : /valid PSA cert|not found/i.test(errorMessage(err)) ? 422 : 500;
    return json(req, { error: errorMessage(err) }, status);
  }
}
