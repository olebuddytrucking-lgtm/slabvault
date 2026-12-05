"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { getSystemPricingStore } from "@/lib/pricing/store";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/types/database";

const Input = z.object({ compId: z.string().uuid(), decision: z.enum(["restored", "removed"]) });

/** Admin only: put a hidden sale back into the values ("restored"), or take it out for good ("removed"). */
export async function reviewFlaggedSale(input: z.input<typeof Input>): Promise<ActionResult<{ compId: string }>> {
  try {
    const ctx = await requireAdmin();
    const parsed = Input.parse(input);
    const res = await getSystemPricingStore().setCompReview(parsed.compId, parsed.decision, ctx.userId!);
    if (res === "unavailable") return { ok: false, error: "Not switched on: migration 014 hasn't been applied." };
    revalidatePath("/admin/sales");
    revalidatePath("/");
    return { ok: true, data: { compId: parsed.compId } };
  } catch (err) {
    return { ok: false, error: err instanceof z.ZodError ? "Invalid request." : errorMessage(err) };
  }
}
