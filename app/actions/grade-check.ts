"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/data";
import { defaultSettings } from "@/lib/services/grade-check";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/types/database";

const Id = z.string().uuid();

/** "Add to my vault as 'To grade'" — lives on the Grade Check home (no change to vault tables). */
export async function setToGrade(id: string, toGrade: boolean): Promise<ActionResult<{ status: string }>> {
  try {
    const checkId = Id.parse(id);
    const s = await requireSession();
    const row = await s.store.updateGradeCheck(s.userId, checkId, { status: toGrade ? "to_grade" : "checked" });
    if (!row) return { ok: false, error: "Check not found." };
    revalidatePath("/grade-check");
    return { ok: true, data: { status: row.status } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function addAllToGrade(ids: string[]): Promise<ActionResult<{ count: number }>> {
  try {
    const list = z.array(Id).max(50).parse(ids);
    const s = await requireSession();
    let count = 0;
    for (const id of list) if (await s.store.updateGradeCheck(s.userId, id, { status: "to_grade" })) count++;
    revalidatePath("/grade-check");
    return { ok: true, data: { count } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** Makes a result viewable at /g/{id} (no personal info is shown there). */
export async function shareCheck(id: string): Promise<ActionResult<{ path: string }>> {
  try {
    const checkId = Id.parse(id);
    const s = await requireSession();
    const row = await s.store.updateGradeCheck(s.userId, checkId, { is_public: true });
    if (!row) return { ok: false, error: "Check not found." };
    return { ok: true, data: { path: `/g/${row.id}` } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function unshareCheck(id: string): Promise<ActionResult<null>> {
  try {
    const s = await requireSession();
    await s.store.updateGradeCheck(s.userId, Id.parse(id), { is_public: false });
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function deleteCheck(id: string): Promise<ActionResult<null>> {
  try {
    const s = await requireSession();
    await s.store.deleteGradeCheck(s.userId, Id.parse(id));
    revalidatePath("/grade-check");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

const Settings = z.object({ fee: z.coerce.number().min(0).max(100_000), shipping: z.coerce.number().min(0).max(100_000) });

export async function saveGradeSettings(fee: number, shipping: number): Promise<ActionResult<null>> {
  try {
    const v = Settings.parse({ fee, shipping });
    const s = await requireSession();
    const current = (await s.store.getGradeSettings(s.userId)) ?? defaultSettings(s.userId);
    await s.store.upsertGradeSettings({ ...current, default_fee: v.fee, default_shipping: v.shipping });
    revalidatePath("/settings");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
