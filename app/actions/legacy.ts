"use server";

// Legacy Mode server actions (Phase 1: Binder + Heir Guide). Website only.
// Every write checks, in order: master switch → not Play → signed in → secret scan
// (hard block, no "save anyway") → tier / preview cap / lapsed read-only → ownership.
// Server logs carry only the rule id of a secret block, never the text.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { LEGACY_LIMITS, MAX_HEIRS, SECRET_BLOCKED_MESSAGE } from "@/config/legacy";
import { requireSession } from "@/lib/data";
import { isLegacyModeEnabled } from "@/lib/env";
import { canEditBinder, canEditSlab, legacyAccessMode } from "@/lib/legacy/access";
import { scanFields } from "@/lib/legacy/secret-scan";
import { getLegacyStore, LegacyUnavailableError } from "@/lib/legacy/store";
import type { LegacyEntry, LegacyHeir } from "@/lib/legacy/types";
import { legacyLapsedMessage, legacyPreviewMessage } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import type { ActionResult } from "@/types/database";

export type LegacyResult<T> = ActionResult<T> | { ok: false; error: string; field: string };

const NOT_AVAILABLE = "Not available.";

const text = (max: number) =>
  z
    .string()
    .max(max, `Please keep this under ${max} characters.`)
    .transform((v) => v.trim())
    .transform((v) => (v ? v : null))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(LEGACY_LIMITS.email)
  .transform((v) => (v ? v : null))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v == null || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(v), "Please enter an email address (only the address, never a password).");

const EntrySchema = z.object({
  slabId: z.string().uuid(),
  heirId: z.string().uuid().nullable().optional().transform((v) => v ?? null),
  decision: z.enum(["undecided", "keep", "sell"]),
  personalNote: text(LEGACY_LIMITS.personalNote),
  notePrivate: z.boolean().default(false),
  accountEmail: email,
  safeLocation: text(LEGACY_LIMITS.safeLocation),
  safeLocationPrivate: z.boolean().default(true),
  isPrivate: z.boolean().default(false),
});

const HeirSchema = z.object({
  firstName: z.string().trim().min(1, "Add a first name.").max(LEGACY_LIMITS.heirFirstName),
  relationship: z.string().trim().min(1, "Add how they're related, e.g. daughter.").max(LEGACY_LIMITS.heirRelationship),
  email,
});

const SettingsSchema = z.object({
  familyInstructions: text(LEGACY_LIMITS.familyInstructions),
  attorneyName: text(LEGACY_LIMITS.attorneyName),
  attorneyContact: text(LEGACY_LIMITS.attorneyContact),
});

async function guard() {
  if (!isLegacyModeEnabled()) throw new GuardError(NOT_AVAILABLE);
  if (await isTwaFromCookies()) throw new GuardError(NOT_AVAILABLE);
  const ctx = await requireSession();
  const profile = await ctx.store.getProfile(ctx.userId, ctx.email);
  const legacy = await getLegacyStore();
  const rows = await legacy.load(ctx.userId);
  if (!rows.available) throw new LegacyUnavailableError();
  const mode = legacyAccessMode(profile.tier, rows.entries.length);
  return { ...ctx, profile, legacy, rows, mode };
}

class GuardError extends Error {}

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof GuardError || err instanceof LegacyUnavailableError) return { ok: false, error: err.message };
  if (err instanceof Error && /sign in/i.test(err.message)) return { ok: false, error: err.message };
  console.warn("[legacy] action failed:", err instanceof Error ? err.name : "unknown");
  return { ok: false, error: "Something went wrong. Please try again." };
}

function secretBlock(fields: Record<string, string | null>): { ok: false; error: string; field: string } | null {
  const hit = scanFields(fields);
  if (!hit) return null;
  console.info(`[legacy] binder.secret_blocked rule=${hit.rule}`);
  return { ok: false, error: SECRET_BLOCKED_MESSAGE, field: hit.field };
}

export async function saveLegacyEntry(input: z.input<typeof EntrySchema>): Promise<LegacyResult<LegacyEntry>> {
  const parsed = EntrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const v = parsed.data;
  const blocked = secretBlock({ personalNote: v.personalNote, safeLocation: v.safeLocation, accountEmail: v.accountEmail });
  if (blocked) return blocked;
  try {
    const { userId, store, legacy, rows, mode } = await guard();
    if (mode === "lapsed") return { ok: false, error: legacyLapsedMessage() };
    const planned = new Set(rows.entries.map((e) => e.user_slab_id));
    if (!canEditSlab(mode, planned, v.slabId)) return { ok: false, error: legacyPreviewMessage(3) };
    const slabs = await store.listUserSlabs(userId);
    if (!slabs.some((s) => s.id === v.slabId)) return { ok: false, error: "That slab isn't in your vault." };
    if (v.heirId && !rows.heirs.some((h) => h.id === v.heirId)) return { ok: false, error: "Pick someone from your list." };
    const row = await legacy.upsertEntry(userId, v.slabId, {
      heir_id: v.heirId,
      decision: v.decision,
      personal_note: v.personalNote,
      note_private: v.notePrivate,
      account_email: v.accountEmail,
      safe_location: v.safeLocation,
      safe_location_private: v.safeLocationPrivate,
      is_private: v.isPrivate,
    });
    revalidatePath("/legacy");
    revalidatePath("/legacy/guide");
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

export async function clearLegacyEntry(slabId: string): Promise<LegacyResult<{ cleared: boolean }>> {
  if (!z.string().uuid().safeParse(slabId).success) return { ok: false, error: "Invalid slab." };
  try {
    const { userId, legacy, mode } = await guard();
    if (mode === "lapsed") return { ok: false, error: legacyLapsedMessage() };
    const cleared = await legacy.clearEntry(userId, slabId);
    revalidatePath("/legacy");
    revalidatePath("/legacy/guide");
    return { ok: true, data: { cleared } };
  } catch (err) {
    return fail(err);
  }
}

export async function addLegacyHeir(input: z.input<typeof HeirSchema>): Promise<LegacyResult<LegacyHeir>> {
  const parsed = HeirSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const v = parsed.data;
  const blocked = secretBlock({ firstName: v.firstName, relationship: v.relationship, email: v.email });
  if (blocked) return blocked;
  try {
    const { userId, legacy, rows, mode } = await guard();
    if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
    if (rows.heirs.length >= MAX_HEIRS) return { ok: false, error: `You can add up to ${MAX_HEIRS} people.` };
    const heir = await legacy.insertHeir(userId, { first_name: v.firstName, relationship: v.relationship, email: v.email });
    revalidatePath("/legacy");
    return { ok: true, data: heir };
  } catch (err) {
    return fail(err);
  }
}

export async function updateLegacyHeir(id: string, input: z.input<typeof HeirSchema>): Promise<LegacyResult<{ id: string }>> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Invalid person." };
  const parsed = HeirSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const v = parsed.data;
  const blocked = secretBlock({ firstName: v.firstName, relationship: v.relationship, email: v.email });
  if (blocked) return blocked;
  try {
    const { userId, legacy, mode } = await guard();
    if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
    const done = await legacy.updateHeir(userId, id, { first_name: v.firstName, relationship: v.relationship, email: v.email });
    if (!done) return { ok: false, error: "That person isn't on your list." };
    revalidatePath("/legacy");
    revalidatePath("/legacy/guide");
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

/** Removing someone unassigns their slabs (the slab plans and notes stay). */
export async function removeLegacyHeir(id: string): Promise<LegacyResult<{ unassigned: number }>> {
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "Invalid person." };
  try {
    const { userId, legacy, rows, mode } = await guard();
    if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
    const unassigned = rows.entries.filter((e) => e.heir_id === id).length;
    const done = await legacy.deleteHeir(userId, id);
    if (!done) return { ok: false, error: "That person isn't on your list." };
    revalidatePath("/legacy");
    revalidatePath("/legacy/guide");
    return { ok: true, data: { unassigned } };
  } catch (err) {
    return fail(err);
  }
}

export async function saveLegacyInstructions(input: z.input<typeof SettingsSchema>): Promise<LegacyResult<{ saved: true }>> {
  const parsed = SettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const v = parsed.data;
  const blocked = secretBlock({ familyInstructions: v.familyInstructions, attorneyName: v.attorneyName, attorneyContact: v.attorneyContact });
  if (blocked) return blocked;
  try {
    const { userId, legacy, mode } = await guard();
    if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
    await legacy.upsertSettings(userId, { family_instructions: v.familyInstructions, attorney_name: v.attorneyName, attorney_contact: v.attorneyContact });
    revalidatePath("/legacy");
    revalidatePath("/legacy/guide");
    return { ok: true, data: { saved: true } };
  } catch (err) {
    return fail(err);
  }
}
