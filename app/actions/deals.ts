"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { buildAffiliateUrl, DEAL_PLATFORMS, validPastedLink } from "@/lib/affiliate";
import { normalizeEbayItemUrl } from "@/lib/affiliate/ebay";
import { DEALS_CACHE_TAG } from "@/lib/deals/store";
import { env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";
import type { ActionResult } from "@/types/database";

const money = z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().positive().max(10_000_000).optional());

const DealInput = z.object({
  title: z.string().trim().min(3).max(140),
  grade: z.string().trim().min(1).max(8),
  grader: z.enum(["PSA", "BGS", "SGC", "CGC", "TAG", "other"]),
  platform: z.enum(DEAL_PLATFORMS),
  listingUrl: z.string().trim().url().max(2000),
  pastedAffiliateUrl: z.string().trim().max(2000).optional().default(""),
  price: z.preprocess((v) => Number(v), z.number().positive().max(10_000_000)),
  recentSalesMedian: money,
  medianSource: z.string().trim().max(120).optional().default(""),
  expiresInDays: z.preprocess((v) => Number(v || 14), z.number().int().min(1).max(90)),
});

function refresh() {
  revalidateTag(DEALS_CACHE_TAG);
  revalidatePath("/admin/deals");
  revalidatePath("/");
}

function resolveUrls(input: z.infer<typeof DealInput>) {
  if (input.platform === "ebay") {
    if (!normalizeEbayItemUrl(input.listingUrl)) throw new Error("Paste an ebay.com item link (…/itm/123456789012).");
  } else if (!validPastedLink(input.listingUrl)) {
    throw new Error("Listing URL must start with https://");
  }
  if (input.platform === "fanatics_collect" && !validPastedLink(input.pastedAffiliateUrl)) {
    throw new Error("Paste the Impact tracking link for Fanatics Collect deals.");
  }
  const listing = input.platform === "ebay" ? normalizeEbayItemUrl(input.listingUrl)! : input.listingUrl;
  const affiliate =
    buildAffiliateUrl(input.platform, listing, input.pastedAffiliateUrl, { campaignId: env().EPN_CAMPAIGN_ID, customIdPrefix: env().EPN_CUSTOM_ID }) ??
    // eBay without EPN: store the plain item link; eBay deals stay hidden publicly until EPN_CAMPAIGN_ID is set.
    (input.platform === "ebay" ? listing : null);
  if (!affiliate) throw new Error("Couldn't build a valid https link for this deal.");
  return { listing, affiliate };
}

export async function createDeal(raw: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireAdmin();
    const input = DealInput.parse(raw);
    const { listing, affiliate } = resolveUrls(input);
    const hasMedian = input.recentSalesMedian != null && input.medianSource.length >= 3;
    const { data, error } = await createSupabaseAdminClient()
      .from("deals")
      .insert({
        title: input.title,
        grade: input.grade,
        grader: input.grader,
        platform: input.platform,
        listing_url: listing,
        affiliate_url: affiliate,
        price: input.price,
        recent_sales_median: hasMedian ? input.recentSalesMedian : null,
        median_source: hasMedian ? input.medianSource : null,
        median_checked_at: hasMedian ? new Date().toISOString() : null,
        image_url: null, // Phase A: generated art only (listing photos aren't ours to reuse)
        expires_at: new Date(Date.now() + input.expiresInDays * 86400_000).toISOString(),
        created_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    refresh();
    return { ok: true, data: { id: data.id as string } };
  } catch (err) {
    return { ok: false, error: err instanceof z.ZodError ? (err.issues[0]?.message ?? "Check the form.") : errorMessage(err) };
  }
}

const UpdateInput = z.object({
  id: z.string().uuid(),
  price: z.preprocess((v) => Number(v), z.number().positive().max(10_000_000)),
  recentSalesMedian: money,
  medianSource: z.string().trim().max(120).optional().default(""),
  expiresInDays: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().int().min(1).max(90).optional()),
  title: z.string().trim().min(3).max(140),
});

export async function updateDeal(raw: Record<string, unknown>): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin();
    const input = UpdateInput.parse(raw);
    const hasMedian = input.recentSalesMedian != null && input.medianSource.length >= 3;
    const patch: Record<string, unknown> = {
      title: input.title,
      price: input.price,
      recent_sales_median: hasMedian ? input.recentSalesMedian : null,
      median_source: hasMedian ? input.medianSource : null,
      median_checked_at: hasMedian ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (input.expiresInDays) patch.expires_at = new Date(Date.now() + input.expiresInDays * 86400_000).toISOString();
    const { error } = await createSupabaseAdminClient().from("deals").update(patch).eq("id", input.id);
    if (error) throw new Error(error.message);
    refresh();
    return { ok: true, data: { id: input.id } };
  } catch (err) {
    return { ok: false, error: err instanceof z.ZodError ? (err.issues[0]?.message ?? "Check the form.") : errorMessage(err) };
  }
}

export async function setDealActive(id: string, active: boolean): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin();
    const parsed = z.string().uuid().parse(id);
    const patch: Record<string, unknown> = { is_active: active, updated_at: new Date().toISOString() };
    if (active) patch.expires_at = new Date(Date.now() + 14 * 86400_000).toISOString();
    const { error } = await createSupabaseAdminClient().from("deals").update(patch).eq("id", parsed);
    if (error) throw new Error(error.message);
    refresh();
    return { ok: true, data: { id: parsed } };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
