import "server-only";
// PSA auto-fill (stub until PSA approves API access). Uses ONLY PSA's official Public API through
// lib/services/psa-api.ts — never scrapes psacard.com. Off unless PSA_CERT_LOOKUP=true AND PSA_API_KEY is set.
import { isPsaConfigured } from "@/lib/env";
import { lookupPsaCert } from "@/lib/services/psa-api";
import type { CertLookupResult } from "@/types/database";

export type PsaAutoFill = { available: false; reason: "coming_soon" } | { available: true; result: CertLookupResult };

export const isPsaAutoFillAvailable = () => isPsaConfigured();

export async function psaAutoFill(certNumber: string): Promise<PsaAutoFill> {
  if (!isPsaConfigured()) return { available: false, reason: "coming_soon" };
  return { available: true, result: await lookupPsaCert(certNumber) };
}
