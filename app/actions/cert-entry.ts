"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/data";
import { parseCertInput } from "@/lib/cert-parse";
import { lookupCertEntry, type CertEntryResult } from "@/lib/services/cert-lookup";
import { buildManualLookup } from "@/lib/services/manual-slab";
import { certCache, saveSlabs } from "@/lib/services/slab-import";
import { assertCanAddSlabs, type LimitAudience } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import { errorMessage } from "@/lib/utils";
import { GRADERS, VAULT_CODES, type ActionResult, type CertLookupResult } from "@/types/database";

const GraderSchema = z.enum(GRADERS);
const MoneySchema = z.coerce.number().min(0).max(10_000_000).multipleOf(0.01).optional();
const DateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal("").transform(() => undefined));

const LookupSchema = z.object({ input: z.string().min(1).max(200), grader: GraderSchema });

const DetailsSchema = z.object({
  category: z.enum(["sports", "tcg"]),
  sportOrGame: z.string().trim().min(1).max(40),
  subjectName: z.string().trim().min(1).max(80),
  year: z.coerce.number().int().min(0).max(2100).optional(),
  brandSet: z.string().trim().max(80).optional(),
  cardNumber: z.string().trim().max(20).optional(),
  variant: z.string().trim().max(60).optional(),
  grade: z.coerce.number().min(0).max(10).multipleOf(0.5),
});

const AddSchema = z.object({
  grader: GraderSchema,
  certNumber: z.string().min(1).max(40),
  /** Present when the user typed or corrected the card details; absent = use the verified lookup. */
  details: DetailsSchema.optional(),
  vaultLocation: z.enum(VAULT_CODES),
  costBasis: MoneySchema,
  myValue: MoneySchema,
  acquiredDate: DateSchema,
  notes: z.string().max(500).optional(),
});

export type CertEntryDetails = z.input<typeof DetailsSchema>;

const firstIssue = (e: z.ZodError) => (e.issues[0] ? `${e.issues[0].path.join(".") || "input"}: ${e.issues[0].message}` : "Invalid input");

/** Step 1: parse what was typed, check for duplicates, and fetch whatever details we can. No writes. */
export async function lookupCertEntryAction(input: z.input<typeof LookupSchema>): Promise<ActionResult<CertEntryResult>> {
  const parsed = LookupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const cert = parseCertInput(parsed.data.input, parsed.data.grader);
  if (!cert.ok) return { ok: false, error: cert.error };
  try {
    const { store, userId } = await requireSession();
    const owned = await store.listUserSlabs(userId);
    return { ok: true, data: await lookupCertEntry(store, owned, cert.grader, cert.certNumber) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Step 2: the user confirmed (or filled in) the details — add the slab to their vault. */
export async function addCertEntrySlab(input: z.input<typeof AddSchema>): Promise<ActionResult<{ slabId: string; title: string }>> {
  const parsed = AddSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const d = parsed.data;
  const cert = parseCertInput(d.certNumber, d.grader);
  if (!cert.ok) return { ok: false, error: cert.error };
  try {
    const { store, userId, email } = await requireSession();
    const profile = await store.getProfile(userId, email);
    const owned = await store.listUserSlabs(userId);
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    assertCanAddSlabs(profile.tier, owned, [d.vaultLocation], audience);

    let lookup: CertLookupResult;
    if (d.details) {
      const det = d.details;
      lookup = buildManualLookup({
        certNumber: cert.certNumber,
        grader: cert.grader,
        category: det.category,
        sportOrGame: det.sportOrGame,
        year: det.year ?? 0,
        brandSet: det.brandSet ?? "",
        cardNumber: det.cardNumber ?? "",
        subjectName: det.subjectName,
        variant: det.variant || "Base",
        grade: det.grade,
      });
      // Keep real slab photos if we already fetched them for this cert (no extra API call).
      const prior = cert.grader === "PSA" ? certCache.get(cert.certNumber) : undefined;
      const shared = prior ? null : await store.findCachedCert(cert.grader, cert.certNumber);
      const front = prior?.frontImageUrl ?? shared?.front ?? null;
      const back = prior?.backImageUrl ?? shared?.back ?? null;
      if (front) lookup = { ...lookup, frontImageUrl: front, backImageUrl: back };
      if (owned.some((s) => s.grader === cert.grader && s.cert_number === cert.certNumber)) {
        return { ok: false, error: `${cert.grader} cert ${cert.certNumber} is already in your vault.` };
      }
    } else {
      const res = await lookupCertEntry(store, owned, cert.grader, cert.certNumber);
      if (res.duplicate) return { ok: false, error: `${cert.grader} cert ${cert.certNumber} is already in your vault (${res.duplicate.title}).` };
      if (res.status !== "found") return { ok: false, error: "Fill in the card details to add this slab." };
      lookup = res.lookup;
    }

    const { inserted } = await saveSlabs(store, userId, [
      { lookup, vault: d.vaultLocation, cost: d.costBasis ?? 0, acquired: d.acquiredDate, notes: d.notes, myValue: d.myValue },
    ]);
    revalidatePath("/");
    return { ok: true, data: { slabId: inserted[0]!.id, title: lookup.title } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
