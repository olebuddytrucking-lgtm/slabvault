// Legacy Mode write rules, enforced on the SERVER (Trever, Dec 2 2026, items 3 and 4).
// The server actions in app/actions/legacy.ts are thin wrappers around these functions,
// and migration 011 gives signed-in users no direct write access to the Legacy tables,
// so the browser (or anyone calling the API or the database directly) cannot skip:
//   1. input validation (zod),
//   2. the secret scan: passwords, PINs, safe combinations, 2FA/recovery codes,
//      seed phrases, card numbers, SSNs (hard block, no "save anyway"),
//   3. the plan rules: Free = up to 3 slabs with a Legacy plan; lapsed = read-only,
//   4. ownership: the slab and the heir must belong to the signed-in user.
// Only the rule id of a secret block is logged, never the text.
// No "server-only" import so the rules are unit-tested directly (tests/legacy-server-rules.test.ts).
import { z } from "zod";
import { LEGACY_LIMITS, LEGACY_PREVIEW_SLABS, MAX_HEIRS, SECRET_BLOCKED_MESSAGE } from "@/config/legacy";
import { canEditBinder, canEditSlab, legacyAccessMode } from "@/lib/legacy/access";
import { scanFields } from "@/lib/legacy/secret-scan";
import { LegacyUnavailableError, type AssignOutcome, type LegacyStore } from "@/lib/legacy/store-core";
import type { LegacyEntry, LegacyHeir } from "@/lib/legacy/types";
import { legacyLapsedMessage, legacyPaidFeatureMessage, legacyPreviewMessage } from "@/lib/tiers";
import type { ActionResult, Tier } from "@/types/database";

export type LegacyResult<T> = ActionResult<T> | { ok: false; error: string; field: string };

/** Everything the rules need, resolved by the caller from the signed-in session (never from the client). */
export interface LegacyWriteContext {
  userId: string;
  tier: Tier;
  legacy: LegacyStore;
  /** Ids of the slabs this user owns (from user_slabs). */
  ownedSlabIds: () => Promise<string[]>;
}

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

export const EntrySchema = z.object({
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

export const HeirSchema = z.object({
  firstName: z.string().trim().min(1, "Add a first name.").max(LEGACY_LIMITS.heirFirstName),
  relationship: z.string().trim().min(1, "Add how they're related, e.g. daughter.").max(LEGACY_LIMITS.heirRelationship),
  email,
});

export const SettingsSchema = z.object({
  familyInstructions: text(LEGACY_LIMITS.familyInstructions),
  attorneyName: text(LEGACY_LIMITS.attorneyName),
  attorneyContact: text(LEGACY_LIMITS.attorneyContact),
});

const Id = z.string().uuid();
const badInput = (e: z.ZodError) => ({ ok: false as const, error: e.issues[0]?.message ?? "Please check the form." });

function secretBlock(fields: Record<string, string | null>): { ok: false; error: string; field: string } | null {
  const hit = scanFields(fields);
  if (!hit) return null;
  console.info(`[legacy] binder.secret_blocked rule=${hit.rule}`);
  return { ok: false, error: SECRET_BLOCKED_MESSAGE, field: hit.field };
}

async function loadRows(ctx: LegacyWriteContext) {
  const rows = await ctx.legacy.load(ctx.userId);
  if (!rows.available) throw new LegacyUnavailableError();
  return { rows, mode: legacyAccessMode(ctx.tier, rows.entries.length) };
}

export async function saveEntryRule(ctx: LegacyWriteContext, input: unknown): Promise<LegacyResult<LegacyEntry>> {
  const parsed = EntrySchema.safeParse(input);
  if (!parsed.success) return badInput(parsed.error);
  const v = parsed.data;
  const blocked = secretBlock({ personalNote: v.personalNote, safeLocation: v.safeLocation, accountEmail: v.accountEmail });
  if (blocked) return blocked;
  const { rows, mode } = await loadRows(ctx);
  if (mode === "lapsed") return { ok: false, error: legacyLapsedMessage() };
  const planned = new Set(rows.entries.map((e) => e.user_slab_id));
  const isNew = !planned.has(v.slabId);
  if (!canEditSlab(mode, planned, v.slabId)) return { ok: false, error: legacyPreviewMessage(LEGACY_PREVIEW_SLABS) };
  if (!(await ctx.ownedSlabIds()).includes(v.slabId)) return { ok: false, error: "That slab isn't in your vault." };
  if (v.heirId && !rows.heirs.some((h) => h.id === v.heirId)) return { ok: false, error: "Pick someone from your list." };
  const row = await ctx.legacy.upsertEntry(ctx.userId, v.slabId, {
    heir_id: v.heirId,
    decision: v.decision,
    personal_note: v.personalNote,
    note_private: v.notePrivate,
    account_email: v.accountEmail,
    safe_location: v.safeLocation,
    safe_location_private: v.safeLocationPrivate,
    is_private: v.isPrivate,
  });
  // Two saves sent at the same moment could both pass the check above. Re-count after
  // writing and undo this NEW plan if a Free account went over the limit.
  if (mode === "preview" && isNew) {
    const after = await ctx.legacy.load(ctx.userId);
    // Keep the first 3 plans (oldest first, ties by id) so racing saves agree on who stays.
    const kept = [...after.entries]
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .slice(0, LEGACY_PREVIEW_SLABS)
      .map((e) => e.user_slab_id);
    if (after.entries.length > LEGACY_PREVIEW_SLABS && !kept.includes(v.slabId)) {
      await ctx.legacy.clearEntry(ctx.userId, v.slabId);
      return { ok: false, error: legacyPreviewMessage(LEGACY_PREVIEW_SLABS) };
    }
  }
  return { ok: true, data: row };
}

export async function clearEntryRule(ctx: LegacyWriteContext, slabId: unknown): Promise<LegacyResult<{ cleared: boolean }>> {
  const id = Id.safeParse(slabId);
  if (!id.success) return { ok: false, error: "Invalid slab." };
  const { mode } = await loadRows(ctx);
  if (mode === "lapsed") return { ok: false, error: legacyLapsedMessage() };
  return { ok: true, data: { cleared: await ctx.legacy.clearEntry(ctx.userId, id.data) } };
}

export async function addHeirRule(ctx: LegacyWriteContext, input: unknown): Promise<LegacyResult<LegacyHeir>> {
  const parsed = HeirSchema.safeParse(input);
  if (!parsed.success) return badInput(parsed.error);
  const v = parsed.data;
  const blocked = secretBlock({ firstName: v.firstName, relationship: v.relationship, email: v.email });
  if (blocked) return blocked;
  const { rows, mode } = await loadRows(ctx);
  if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
  if (rows.heirs.length >= MAX_HEIRS) return { ok: false, error: `You can add up to ${MAX_HEIRS} people.` };
  return { ok: true, data: await ctx.legacy.insertHeir(ctx.userId, { first_name: v.firstName, relationship: v.relationship, email: v.email }) };
}

export async function updateHeirRule(ctx: LegacyWriteContext, heirId: unknown, input: unknown): Promise<LegacyResult<{ id: string }>> {
  const id = Id.safeParse(heirId);
  if (!id.success) return { ok: false, error: "Invalid person." };
  const parsed = HeirSchema.safeParse(input);
  if (!parsed.success) return badInput(parsed.error);
  const v = parsed.data;
  const blocked = secretBlock({ firstName: v.firstName, relationship: v.relationship, email: v.email });
  if (blocked) return blocked;
  const { mode } = await loadRows(ctx);
  if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
  const done = await ctx.legacy.updateHeir(ctx.userId, id.data, { first_name: v.firstName, relationship: v.relationship, email: v.email });
  if (!done) return { ok: false, error: "That person isn't on your list." };
  return { ok: true, data: { id: id.data } };
}

/** Removing someone unassigns their slabs (the slab plans and notes stay). */
export async function removeHeirRule(ctx: LegacyWriteContext, heirId: unknown): Promise<LegacyResult<{ unassigned: number }>> {
  const id = Id.safeParse(heirId);
  if (!id.success) return { ok: false, error: "Invalid person." };
  const { rows, mode } = await loadRows(ctx);
  if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
  const unassigned = rows.entries.filter((e) => e.heir_id === id.data).length;
  const done = await ctx.legacy.deleteHeir(ctx.userId, id.data);
  if (!done) return { ok: false, error: "That person isn't on your list." };
  return { ok: true, data: { unassigned } };
}

export async function saveInstructionsRule(ctx: LegacyWriteContext, input: unknown): Promise<LegacyResult<{ saved: true }>> {
  const parsed = SettingsSchema.safeParse(input);
  if (!parsed.success) return badInput(parsed.error);
  const v = parsed.data;
  const blocked = secretBlock({ familyInstructions: v.familyInstructions, attorneyName: v.attorneyName, attorneyContact: v.attorneyContact });
  if (blocked) return blocked;
  const { mode } = await loadRows(ctx);
  if (!canEditBinder(mode)) return { ok: false, error: legacyLapsedMessage() };
  await ctx.legacy.upsertSettings(ctx.userId, { family_instructions: v.familyInstructions, attorney_name: v.attorneyName, attorney_contact: v.attorneyContact });
  return { ok: true, data: { saved: true } };
}

// ─── Phase 2: Fair Split (plan S3 + section 15) ──────────────────────────────
// The suggestion is computed in the browser and nothing is saved until Accept. Accept
// writes ONLY legacy_slab_entries.heir_id, only on slabs that have no heir yet (the
// owner's own choices are never moved), and only for paid plans. Private slabs are
// left out of the split. Undo puts back exactly what Accept changed.

const MAX_SPLIT_ITEMS = 2000;
const Assignment = z.object({ slabId: z.string().uuid(), heirId: z.string().uuid() });
export const SplitAcceptSchema = z.object({ assignments: z.array(Assignment).min(1, "Nothing to accept.").max(MAX_SPLIT_ITEMS) });
export const SplitUndoSchema = z.object({
  assignments: z.array(Assignment).min(1).max(MAX_SPLIT_ITEMS),
  created: z.array(z.string().uuid()).max(MAX_SPLIT_ITEMS).default([]),
});

export type SplitAcceptResult = AssignOutcome & { assignments: { slabId: string; heirId: string }[] };

function paidOnly(mode: ReturnType<typeof legacyAccessMode>, feature: "split" | "snapshot"): { ok: false; error: string } | null {
  if (mode === "full") return null;
  return { ok: false, error: mode === "lapsed" ? legacyLapsedMessage() : legacyPaidFeatureMessage(feature) };
}

export async function acceptSplitRule(ctx: LegacyWriteContext, input: unknown): Promise<LegacyResult<SplitAcceptResult>> {
  const parsed = SplitAcceptSchema.safeParse(input);
  if (!parsed.success) return badInput(parsed.error);
  const items = parsed.data.assignments;
  if (new Set(items.map((i) => i.slabId)).size !== items.length) return { ok: false, error: "Each slab can only go to one person." };
  const { rows, mode } = await loadRows(ctx);
  const gate = paidOnly(mode, "split");
  if (gate) return gate;
  if (rows.heirs.length < 2) return { ok: false, error: "Add at least two people to use Fair Split." };
  const owned = new Set(await ctx.ownedSlabIds());
  if (items.some((i) => !owned.has(i.slabId))) return { ok: false, error: "That slab isn't in your vault." };
  const heirIds = new Set(rows.heirs.map((h) => h.id));
  if (items.some((i) => !heirIds.has(i.heirId))) return { ok: false, error: "Pick someone from your list." };
  const entryBySlab = new Map(rows.entries.map((e) => [e.user_slab_id, e]));
  // Never move a slab the owner already gave to someone; private slabs stay out of the split.
  const skippedUp = items.filter((i) => entryBySlab.get(i.slabId)?.heir_id || entryBySlab.get(i.slabId)?.is_private).map((i) => i.slabId);
  const toAssign = items.filter((i) => !skippedUp.includes(i.slabId));
  const out = toAssign.length ? await ctx.legacy.assignHeirsIfUnassigned(ctx.userId, toAssign) : { assigned: [], created: [], skipped: [] };
  console.info(`[legacy] split.accepted n=${out.assigned.length}`);
  const done = new Set(out.assigned);
  return {
    ok: true,
    data: {
      assigned: out.assigned,
      created: out.created,
      skipped: [...skippedUp, ...out.skipped],
      assignments: toAssign.filter((i) => done.has(i.slabId)),
    },
  };
}

export async function undoSplitRule(ctx: LegacyWriteContext, input: unknown): Promise<LegacyResult<{ restored: number }>> {
  const parsed = SplitUndoSchema.safeParse(input);
  if (!parsed.success) return badInput(parsed.error);
  const { rows, mode } = await loadRows(ctx);
  const gate = paidOnly(mode, "split");
  if (gate) return gate;
  const owned = new Set(await ctx.ownedSlabIds());
  if (parsed.data.assignments.some((i) => !owned.has(i.slabId))) return { ok: false, error: "That slab isn't in your vault." };
  const heirIds = new Set(rows.heirs.map((h) => h.id));
  // Someone removed since the accept: their slabs are already unassigned, nothing to undo.
  const items = parsed.data.assignments.filter((i) => heirIds.has(i.heirId));
  if (!items.length) return { ok: true, data: { restored: 0 } };
  return { ok: true, data: await ctx.legacy.undoAssignments(ctx.userId, items, parsed.data.created) };
}

/** Snapshot PDF access: paid plans only (lapsed → renew message, Free → upgrade message). */
export function snapshotGate(tier: Tier, plannedSlabCount: number): { ok: true } | { ok: false; error: string; status: 403 } {
  const g = paidOnly(legacyAccessMode(tier, plannedSlabCount), "snapshot");
  return g ? { ...g, status: 403 } : { ok: true };
}
