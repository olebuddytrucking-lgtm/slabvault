"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { requireSession } from "@/lib/data";
import { limitsFor, spreadAlertMessage, watchlistCapMessage, type LimitAudience } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import { errorMessage } from "@/lib/utils";
import { TIERS, type ActionResult } from "@/types/database";

const AddWatchSchema = z
  .object({
    cardSpecId: z.string().uuid(),
    targetMaxBuyPrice: z.coerce.number().positive().max(10_000_000).optional(),
    minArbitrageSpread: z.coerce.number().positive().max(10_000_000).optional(),
  })
  .refine((v) => v.targetMaxBuyPrice != null || v.minArbitrageSpread != null, { message: "Set a target buy price or a minimum spread." });

export async function addWatch(input: z.input<typeof AddWatchSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = AddWatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const profile = await store.getProfile(userId, email);
    const limits = limitsFor(profile.tier);
    const current = await store.listWatchlist(userId);
    const isUpdate = current.some((w) => w.card_spec_id === parsed.data.cardSpecId);
    if (!isUpdate && current.length >= limits.maxWatchlist) {
      return { ok: false, error: watchlistCapMessage(limits.maxWatchlist, audience) };
    }
    if (parsed.data.minArbitrageSpread != null && !limits.spreadAlerts) {
      return { ok: false, error: spreadAlertMessage(audience) };
    }
    const row = await store.upsertWatch({
      user_id: userId,
      card_spec_id: parsed.data.cardSpecId,
      target_max_buy_price: parsed.data.targetMaxBuyPrice ?? null,
      min_arbitrage_spread: parsed.data.minArbitrageSpread ?? null,
      is_active: true,
    });
    revalidatePath("/");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function removeWatch(watchId: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!z.string().uuid().safeParse(watchId).success) return { ok: false, error: "Invalid id" };
  try {
    const { store, userId } = await requireSession();
    const deleted = await store.deleteWatch(userId, watchId);
    revalidatePath("/");
    return deleted ? { ok: true, data: { deleted } } : { ok: false, error: "Alert not found" };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Demo mode only: switch plan instantly to test tier gating. */
export async function setDemoTier(tier: string): Promise<ActionResult<{ tier: string }>> {
  const parsed = z.enum(TIERS).safeParse(tier);
  if (!parsed.success) return { ok: false, error: "Unknown tier" };
  if (isSupabaseConfigured()) return { ok: false, error: "Plan switching is only available in demo mode. Use Stripe checkout." };
  try {
    const { store, userId } = await requireSession();
    await store.setTier(userId, parsed.data);
    revalidatePath("/");
    return { ok: true, data: { tier: parsed.data } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
