"use server";

// Legacy Mode server actions (Phase 1: Binder + Heir Guide). Website only.
// Each action: master switch → not Play → signed in (tier read from the server-side
// profile, never from the client) → the rules in lib/legacy/service.ts (validation,
// secret scan with no "save anyway", Free 3-slab limit, lapsed read-only, ownership).
// Migration 011 gives signed-in users no direct write access, so these are the only way in.
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/data";
import { isLegacyModeEnabled } from "@/lib/env";
import {
  acceptSplitRule,
  addHeirRule,
  clearEntryRule,
  removeHeirRule,
  saveEntryRule,
  saveInstructionsRule,
  undoSplitRule,
  updateHeirRule,
  type EntrySchema,
  type HeirSchema,
  type LegacyResult,
  type LegacyWriteContext,
  type SettingsSchema,
  type SplitAcceptResult,
  type SplitAcceptSchema,
  type SplitUndoSchema,
} from "@/lib/legacy/service";
import { getLegacyStore, LegacyOwnershipError, LegacyUnavailableError } from "@/lib/legacy/store";
import type { LegacyEntry, LegacyHeir } from "@/lib/legacy/types";
import { isTwaFromCookies } from "@/lib/twa";
import type { z } from "zod";

const NOT_AVAILABLE = "Not available.";
class GuardError extends Error {}

async function guard(): Promise<LegacyWriteContext> {
  if (!isLegacyModeEnabled()) throw new GuardError(NOT_AVAILABLE);
  if (await isTwaFromCookies()) throw new GuardError(NOT_AVAILABLE);
  const ctx = await requireSession();
  const profile = await ctx.store.getProfile(ctx.userId, ctx.email);
  const legacy = await getLegacyStore();
  return {
    userId: ctx.userId,
    tier: profile.tier,
    legacy,
    ownedSlabIds: async () => (await ctx.store.listUserSlabs(ctx.userId)).map((s) => s.id),
  };
}

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof GuardError || err instanceof LegacyUnavailableError || err instanceof LegacyOwnershipError) return { ok: false, error: err.message };
  if (err instanceof Error && /sign in/i.test(err.message)) return { ok: false, error: err.message };
  console.warn("[legacy] action failed:", err instanceof Error ? err.name : "unknown");
  return { ok: false, error: "Something went wrong. Please try again." };
}

async function run<T>(rule: (ctx: LegacyWriteContext) => Promise<LegacyResult<T>>, guidePath = true): Promise<LegacyResult<T>> {
  try {
    const res = await rule(await guard());
    if (res.ok) {
      revalidatePath("/legacy");
      if (guidePath) {
        revalidatePath("/legacy/guide");
        revalidatePath("/legacy/split");
      }
    }
    return res;
  } catch (err) {
    return fail(err);
  }
}

export async function saveLegacyEntry(input: z.input<typeof EntrySchema>): Promise<LegacyResult<LegacyEntry>> {
  return run((ctx) => saveEntryRule(ctx, input));
}

export async function clearLegacyEntry(slabId: string): Promise<LegacyResult<{ cleared: boolean }>> {
  return run((ctx) => clearEntryRule(ctx, slabId));
}

export async function addLegacyHeir(input: z.input<typeof HeirSchema>): Promise<LegacyResult<LegacyHeir>> {
  return run((ctx) => addHeirRule(ctx, input), false);
}

export async function updateLegacyHeir(id: string, input: z.input<typeof HeirSchema>): Promise<LegacyResult<{ id: string }>> {
  return run((ctx) => updateHeirRule(ctx, id, input));
}

/** Removing someone unassigns their slabs (the slab plans and notes stay). */
export async function removeLegacyHeir(id: string): Promise<LegacyResult<{ unassigned: number }>> {
  return run((ctx) => removeHeirRule(ctx, id));
}

export async function saveLegacyInstructions(input: z.input<typeof SettingsSchema>): Promise<LegacyResult<{ saved: true }>> {
  return run((ctx) => saveInstructionsRule(ctx, input));
}

/** Fair Split "Accept": writes only heir_id, only on slabs with no heir yet. Paid plans only. */
export async function acceptLegacySplit(input: z.input<typeof SplitAcceptSchema>): Promise<LegacyResult<SplitAcceptResult>> {
  return run((ctx) => acceptSplitRule(ctx, input));
}

/** Fair Split "Undo last accept": puts back exactly what the accept changed. */
export async function undoLegacySplit(input: z.input<typeof SplitUndoSchema>): Promise<LegacyResult<{ restored: number }>> {
  return run((ctx) => undoSplitRule(ctx, input));
}
