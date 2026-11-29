import type { NextRequest } from "next/server";
import { z } from "zod";
import { authenticateExtension, json, preflight } from "@/lib/extension-auth";
import { isValidPsaCert, normalizeCert } from "@/lib/services/psa-api";
import { resolveCert } from "@/lib/services/slab-import";
import { checkListing } from "@/lib/services/slab-valuation";
import { limitsFor } from "@/lib/tiers";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CheckSchema = z.object({
  certNumber: z.string().max(20).optional(),
  grader: z.enum(["PSA", "BGS", "SGC", "CGC"]).optional(),
  listingPrice: z.coerce.number().positive().max(10_000_000),
  shippingCost: z.coerce.number().min(0).max(10_000).optional(),
  title: z.string().max(300).optional(),
  url: z.string().url().max(2000).optional(),
});

export function OPTIONS(req: NextRequest) {
  return preflight(req);
}

/**
 * POST { certNumber, grader, listingPrice, shippingCost?, title?, url? }
 * Used by the eBay listing pill: fee-adjusted payouts + arbitrage for buying THIS listing.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateExtension(req);
  if (!auth.ok) return auth.response;

  const parsed = CheckSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
  const { grader = "PSA", listingPrice, shippingCost = 0 } = parsed.data;
  const cert = normalizeCert(parsed.data.certNumber ?? "");

  if (grader !== "PSA") {
    return json(req, { ok: false, unsupported: true, error: `${grader} certs can't be verified automatically yet — only PSA certs are supported.` }, 422);
  }
  if (!isValidPsaCert(cert)) {
    return json(req, { ok: false, unsupported: true, error: "No PSA cert number found on this listing (look for 'Certification Number' in item specifics)." }, 422);
  }

  try {
    const { store, userId, email } = auth;
    const profile = await store.getProfile(userId, email);
    const lookup = await resolveCert(store, cert);
    const spec = await store.upsertCardSpec(lookup.spec);
    const result = await checkListing(store, spec, listingPrice, shippingCost, limitsFor(profile.tier));
    return json(req, { ok: true, certNumber: cert, lookupSource: lookup.source, tier: profile.tier, ...result });
  } catch (err) {
    return json(req, { error: errorMessage(err) }, 500);
  }
}
