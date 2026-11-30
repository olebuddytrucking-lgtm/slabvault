import "server-only";
import { unstable_cache } from "next/cache";
import { isEbayDealsEnabled, isFanaticsDealsEnabled, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { DealPlatform } from "@/lib/affiliate";

export interface Deal {
  id: string;
  title: string;
  grade: string;
  grader: string;
  platform: DealPlatform;
  listing_url: string;
  affiliate_url: string;
  price: number;
  recent_sales_median: number | null;
  median_source: string | null;
  median_checked_at: string | null;
  image_url: string | null;
  is_active: boolean;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export const DEALS_CACHE_TAG = "deals";

const toDeal = (r: Record<string, unknown>): Deal => ({
  ...(r as unknown as Deal),
  price: Number(r.price),
  recent_sales_median: r.recent_sales_median == null ? null : Number(r.recent_sales_median),
});

/** Platforms the public site may show right now (eBay needs EPN_CAMPAIGN_ID; Fanatics needs Impact approval). */
export function enabledPlatforms(): DealPlatform[] {
  const out: DealPlatform[] = ["other"];
  if (isEbayDealsEnabled()) out.push("ebay");
  if (isFanaticsDealsEnabled()) out.push("fanatics_collect");
  return out;
}

export function isPlatformEnabled(p: DealPlatform) {
  return enabledPlatforms().includes(p);
}

export { discountPct } from "@/lib/deals/discount";

async function readLiveDeals(): Promise<Deal[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("deals")
      .select("*")
      .eq("is_active", true)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(24);
    if (error) throw new Error(error.message);
    return (data ?? []).map(toDeal);
  } catch (err) {
    // Table missing / DB down → hide the section rather than break the homepage.
    console.error("[deals] read failed:", err instanceof Error ? err.message : err);
    return [];
  }
}

const cachedLiveDeals = unstable_cache(readLiveDeals, ["live-deals-v1"], { revalidate: 60, tags: [DEALS_CACHE_TAG] });

/** Active, unexpired deals on enabled platforms (cached 60s). */
export async function listPublicDeals(limit = 6): Promise<Deal[]> {
  const allowed = enabledPlatforms();
  const now = Date.now();
  return (await cachedLiveDeals()).filter((d) => allowed.includes(d.platform) && new Date(d.expires_at).getTime() > now).slice(0, limit);
}

/** Single live deal for /go (uncached). */
export async function getLiveDeal(id: string): Promise<Deal | null> {
  if (!isSupabaseConfigured() || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await createSupabaseAdminClient().from("deals").select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  const d = toDeal(data);
  if (!d.is_active || new Date(d.expires_at).getTime() <= Date.now()) return null;
  return d;
}

/** Admin: every deal, newest first. */
export async function listAllDeals(): Promise<Deal[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await createSupabaseAdminClient().from("deals").select("*").order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map(toDeal);
}

export async function clickCounts(): Promise<Record<string, number>> {
  if (!isSupabaseConfigured()) return {};
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data, error } = await createSupabaseAdminClient().from("deal_clicks").select("deal_id").gte("created_at", since).limit(10000);
  if (error) return {};
  const out: Record<string, number> = {};
  for (const r of data ?? []) out[r.deal_id as string] = (out[r.deal_id as string] ?? 0) + 1;
  return out;
}
