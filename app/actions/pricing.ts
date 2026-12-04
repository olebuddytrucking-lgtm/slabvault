"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/data";
import { errorMessage } from "@/lib/utils";
import { getPricingStore, PricingUnavailableError, type PoolRef } from "@/lib/pricing/store";
import { fairValuesForSlabs, poolForSpec, summarize, toPublicComps, utcToday, daysBefore } from "@/lib/pricing/service";
import { buildCardKey } from "@/lib/pricing/cardKey";
import type { SlabPricing } from "@/lib/pricing/types";
import { COMP_LIMITS, COMP_MAX_AGE_DAYS as MAX_AGE_DAYS } from "@/lib/pricing/limits";
import type { ActionResult } from "@/types/database";


const IdSchema = z.string().uuid();

/** Value, confidence and the (anonymous) sales behind it for one of your slabs. */
export async function getSlabPricing(slabId: string): Promise<ActionResult<SlabPricing>> {
  if (!IdSchema.safeParse(slabId).success) return { ok: false, error: "Invalid slab id" };
  try {
    const { store, userId } = await requireSession();
    const slab = (await store.listUserSlabs(userId)).find((s) => s.id === slabId);
    if (!slab) return { ok: false, error: "Slab not found" };
    const [spec] = await store.getCardSpecs([slab.card_spec_id]);
    if (!spec) return { ok: false, error: "Card details not found" };
    const pricing = await getPricingStore();
    const myValue = slab.my_value == null ? null : Number(slab.my_value);
    const row = { id: slab.id, spec, my_value: myValue, cost_basis: Number(slab.cost_basis) };
    const bundle = await fairValuesForSlabs(pricing, [row]);
    const fv = bundle.results.get(slab.id)!;
    return {
      ok: true,
      data: {
        ...summarize(fv.pool, spec.grader, Number(spec.grade), fv.result),
        comps: toPublicComps(fv.comps, fv.result, userId),
        myValue,
        costBasis: Number(slab.cost_basis),
        available: bundle.available,
      },
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}


const AddCompSchema = z.object({
  slabId: z.string().uuid().optional(),
  wantId: z.string().uuid().optional(),
  /** Required with wantId: the single grade this sale was for. */
  grade: z.coerce.number().min(0).max(10).multipleOf(0.5).optional(),
  price: z.coerce.number().positive("Enter the sale price.").max(10_000_000).multipleOf(0.01, "Use dollars and cents."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the sale date."),
  url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v == null || /^https:\/\/[^\s]+$/i.test(v), "Links must start with https://"),
});

function checkDate(date: string): string | null {
  const today = utcToday();
  if (date > daysBefore(today, -1)) return "The sale date can't be in the future.";
  if (date < daysBefore(today, MAX_AGE_DAYS)) return "That sale is more than 2 years old. Only recent sales help the value.";
  return null;
}

/**
 * Add a sold price you saw. It joins the SHARED pool for that exact card + grader + grade.
 * Other users see the price and date only — never who added it or the link.
 */
export async function addManualComp(input: z.input<typeof AddCompSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = AddCompSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const dateErr = checkDate(parsed.data.date);
  if (dateErr) return { ok: false, error: dateErr };
  try {
    const { store, userId } = await requireSession();
    const pricing = await getPricingStore();

    let pool: PoolRef | null = null;
    if (parsed.data.slabId) {
      const slab = (await store.listUserSlabs(userId)).find((s) => s.id === parsed.data.slabId);
      if (!slab) return { ok: false, error: "Slab not found" };
      const [spec] = await store.getCardSpecs([slab.card_spec_id]);
      pool = spec ? poolForSpec(spec) : null;
    } else if (parsed.data.wantId) {
      const want = (await pricing.listWants(userId)).rows.find((w) => w.id === parsed.data.wantId);
      if (!want) return { ok: false, error: "Want list card not found" };
      const grade = parsed.data.grade;
      if (grade == null || grade < want.grade_min || grade > want.grade_max) return { ok: false, error: "Pick a grade inside this card's range." };
      const key = buildCardKey({ year: want.year, brandSet: want.brand_set, cardNumber: want.card_number, variant: want.variant });
      pool = key ? { cardKey: key, grader: want.grader, grade } : null;
    }
    if (!pool) return { ok: false, error: "Add the card number to this slab first. Sales are matched by year, set, card number and variant." };

    const now = Date.now();
    const [hour, day, card] = await Promise.all([
      pricing.countUserComps(userId, new Date(now - 3_600_000).toISOString()),
      pricing.countUserComps(userId, new Date(now - 86_400_000).toISOString()),
      pricing.countUserComps(userId, new Date(now - 180 * 86_400_000).toISOString(), pool),
    ]);
    if (hour >= COMP_LIMITS.perHour) return { ok: false, error: "You've added a lot of sales in the last hour. Please try again later." };
    if (day >= COMP_LIMITS.perDay) return { ok: false, error: "You've reached today's limit for adding sales. Please try again tomorrow." };
    if (card >= COMP_LIMITS.perCardPer180Days) return { ok: false, error: `You've added ${COMP_LIMITS.perCardPer180Days} sales for this card and grade recently. Delete an old one to add another.` };

    const row = await pricing.insertManualComp({
      cardKey: pool.cardKey,
      grader: pool.grader,
      grade: pool.grade,
      salePrice: parsed.data.price,
      saleDate: parsed.data.date,
      sourceUrl: parsed.data.url ?? null,
      addedBy: userId,
    });
    revalidatePath("/");
    return { ok: true, data: row };
  } catch (err) {
    if (err instanceof PricingUnavailableError) return { ok: false, error: err.message };
    return { ok: false, error: errorMessage(err) };
  }
}

/** Delete a sale you added (you can't delete anyone else's). */
export async function deleteManualComp(compId: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!IdSchema.safeParse(compId).success) return { ok: false, error: "Invalid id" };
  try {
    const { userId } = await requireSession();
    const deleted = await (await getPricingStore()).deleteOwnComp(userId, compId);
    if (!deleted) return { ok: false, error: "Sale not found, or it wasn't added by you." };
    revalidatePath("/");
    return { ok: true, data: { deleted } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
