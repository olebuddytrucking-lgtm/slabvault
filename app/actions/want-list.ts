"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/data";
import { isWantAlertEmailsEnabled, isWantAlertsLive } from "@/lib/env";
import { buildCardKey, poolId } from "@/lib/pricing/cardKey";
import { alertThreshold } from "@/lib/pricing/matcher";
import { fairValuesForPools } from "@/lib/pricing/service";
import { getPricingStore, PricingUnavailableError, searchCardCatalog, DEFAULT_ALERT_SETTINGS, type CardSearchHit, type PoolRef } from "@/lib/pricing/store";
import type { WantListData, WantListItem } from "@/lib/pricing/types";
import { limitsFor, wantListCapMessage, type LimitAudience } from "@/lib/tiers";
import { isTwaFromCookies } from "@/lib/twa";
import { errorMessage, formatGrade } from "@/lib/utils";
import { GRADERS, type ActionResult } from "@/types/database";

const IdSchema = z.string().uuid();
const MAX_GRADES_PER_ITEM = 19;

function gradesInRange(min: number, max: number): number[] {
  const out: number[] = [];
  for (let g = max; g >= min - 1e-9 && out.length < MAX_GRADES_PER_ITEM; g -= 0.5) out.push(Math.round(g * 2) / 2);
  return out;
}

function titleFor(w: { year: number | null; brand_set: string; subject_name: string; card_number: string; variant: string; grader: string; grade_min: number; grade_max: number }) {
  const grade = w.grade_min === w.grade_max ? formatGrade(w.grade_min) : `${formatGrade(w.grade_min)}–${formatGrade(w.grade_max)}`;
  return [w.year ? String(w.year) : "", w.brand_set, w.subject_name, `#${w.card_number}`, w.variant && w.variant.toLowerCase() !== "base" ? w.variant : "", `${w.grader} ${grade}`]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Want list + fair value at each wanted grade + alert history. */
export async function getWantList(): Promise<ActionResult<WantListData>> {
  try {
    const { store, userId, email } = await requireSession();
    const pricing = await getPricingStore();
    const [profile, wants, settings, alerts] = await Promise.all([
      store.getProfile(userId, email),
      pricing.listWants(userId),
      pricing.getAlertSettings(userId),
      pricing.listWantAlerts(userId, 50),
    ]);
    const limit = limitsFor(profile.tier).maxWantList;
    const base = { limit, alertsLive: isWantAlertsLive(), emailsEnabled: isWantAlertEmailsEnabled() };
    if (!wants.available) return { ok: true, data: { available: false, items: [], alerts: [], settings: DEFAULT_ALERT_SETTINGS, ...base } };

    const pools: PoolRef[] = wants.rows.flatMap((w) => gradesInRange(w.grade_min, w.grade_max).map((grade) => ({ cardKey: w.card_key, grader: w.grader, grade })));
    const fair = await fairValuesForPools(pricing, pools, userId);
    const items: WantListItem[] = wants.rows.map((w) => {
      const values = gradesInRange(w.grade_min, w.grade_max).map((grade) => {
        const r = fair.byPool.get(poolId(w.card_key, w.grader, grade));
        return { grade, value: r && r.basis === "sales" ? r.value : null, confidence: r && r.basis === "sales" ? r.confidence : "none", n: r && r.basis === "sales" ? r.n : 0, collectors: r && r.basis === "sales" ? r.collectors : 0, windowDays: r?.windowDays ?? 90 };
      });
      // Alerts use the LOWEST qualifying threshold across the wanted grades (each grade is checked on its own when matching).
      const best = values.filter((v) => v.confidence === "medium" || v.confidence === "high");
      const thresholds = (best.length ? best : [null]).map((v) => alertThreshold(w.max_price, v ? { value: v.value, confidence: v.confidence } : null, settings.under_value_pct).threshold);
      const valid = thresholds.filter((t): t is number => t != null);
      const t = valid.length ? Math.min(...valid) : null;
      const alertNote =
        t == null
          ? "Add a max price to get price alerts until there are enough sales."
          : w.max_price != null && t === w.max_price
            ? "Price alerts would use your max price."
            : `Price alerts would use fair value − ${settings.under_value_pct}%.`;
      return { ...w, title: titleFor(w), values, alertThreshold: t, alertNote };
    });
    return { ok: true, data: { available: true, items, alerts, settings, ...base } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function searchWantCards(query: string): Promise<ActionResult<CardSearchHit[]>> {
  const q = z.string().trim().min(2).max(60).safeParse(query);
  if (!q.success) return { ok: true, data: [] };
  try {
    await requireSession();
    return { ok: true, data: await searchCardCatalog(q.data) };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

const GradeSchema = z.coerce.number().min(1).max(10).multipleOf(0.5);

const AddWantSchema = z
  .object({
    cardSpecId: z.string().uuid().optional().nullable(),
    subjectName: z.string().trim().min(1, "Enter the player or character.").max(80),
    year: z.coerce.number().int().min(0).max(2100).optional().nullable(),
    brandSet: z.string().trim().max(80).optional().default(""),
    cardNumber: z.string().trim().min(1, "Enter the card number (it's how sales are matched).").max(20),
    variant: z.string().trim().max(60).optional().default(""),
    grader: z.enum(GRADERS),
    gradeMin: GradeSchema,
    gradeMax: GradeSchema,
    maxPrice: z.coerce.number().positive().max(10_000_000).multipleOf(0.01).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine((v) => v.gradeMin <= v.gradeMax, { message: "The lowest grade must be at or below the highest grade." });

export async function addWant(input: z.input<typeof AddWantSchema>): Promise<ActionResult<{ id: string }>> {
  const parsed = AddWantSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const d = parsed.data;
  const cardKey = buildCardKey({ year: d.year ?? null, brandSet: d.brandSet, cardNumber: d.cardNumber, variant: d.variant });
  if (!cardKey) return { ok: false, error: "Check the card number: use letters, digits and dashes only." };
  try {
    const { store, userId, email } = await requireSession();
    const audience: LimitAudience = (await isTwaFromCookies()) ? "play" : "web";
    const pricing = await getPricingStore();
    const [profile, current] = await Promise.all([store.getProfile(userId, email), pricing.listWants(userId)]);
    if (!current.available) throw new PricingUnavailableError();
    const limit = limitsFor(profile.tier).maxWantList;
    if (current.rows.length >= limit) return { ok: false, error: wantListCapMessage(limit, audience) };
    const row = await pricing.insertWant({
      user_id: userId,
      card_key: cardKey,
      card_spec_id: d.cardSpecId ?? null,
      subject_name: d.subjectName,
      year: d.year ?? null,
      brand_set: d.brandSet,
      card_number: d.cardNumber,
      variant: d.variant,
      grader: d.grader,
      grade_min: d.gradeMin,
      grade_max: d.gradeMax,
      max_price: d.maxPrice ?? null,
      notes: d.notes || null,
    });
    revalidatePath("/");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

const UpdateWantSchema = z.object({
  id: IdSchema,
  maxPrice: z.coerce.number().positive().max(10_000_000).multipleOf(0.01).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function updateWant(input: z.input<typeof UpdateWantSchema>): Promise<ActionResult<{ updated: boolean }>> {
  const parsed = UpdateWantSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const { userId } = await requireSession();
    const updated = await (await getPricingStore()).updateWant(userId, parsed.data.id, { max_price: parsed.data.maxPrice ?? null, notes: parsed.data.notes || null });
    if (!updated) return { ok: false, error: "Want list card not found" };
    revalidatePath("/");
    return { ok: true, data: { updated } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function removeWant(id: string): Promise<ActionResult<{ deleted: boolean }>> {
  if (!IdSchema.safeParse(id).success) return { ok: false, error: "Invalid id" };
  try {
    const { userId } = await requireSession();
    const deleted = await (await getPricingStore()).deleteWant(userId, id);
    if (!deleted) return { ok: false, error: "Want list card not found" };
    revalidatePath("/");
    return { ok: true, data: { deleted } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

const SettingsSchema = z.object({
  underValuePct: z.coerce.number().min(0).max(90).multipleOf(0.5),
  emailAlerts: z.boolean(),
});

export async function saveAlertSettings(input: z.input<typeof SettingsSchema>): Promise<ActionResult<{ saved: boolean }>> {
  const parsed = SettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Pick a percentage between 0 and 90." };
  try {
    const { userId } = await requireSession();
    await (await getPricingStore()).upsertAlertSettings(userId, { under_value_pct: parsed.data.underValuePct, email_alerts: parsed.data.emailAlerts });
    return { ok: true, data: { saved: true } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
