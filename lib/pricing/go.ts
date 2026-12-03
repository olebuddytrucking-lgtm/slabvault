import "server-only";
// /go/[id] support for want-list alert links (only once WANT_ALERTS_LIVE is on; the table is empty until then).
// Alert listings are NOT inserted into `deals`, so they never show on the public Deals radar.
// The click is stamped on the alert row (no IP, no user agent).
import { buildEpnLink, normalizeEbayItemUrl } from "@/lib/affiliate/ebay";
import { env, isSupabaseConfigured, isWantAlertsLive } from "@/lib/env";
import type { DealSection } from "@/lib/affiliate";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function wantAlertTarget(id: string, section: DealSection): Promise<string | null> {
  if (!isWantAlertsLive() || !isSupabaseConfigured() || !UUID.test(id)) return null;
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("want_alerts").select("id, listing_url").eq("id", id).maybeSingle();
    if (error || !data) return null;
    const url = String(data.listing_url);
    const ebayUrl = normalizeEbayItemUrl(url);
    const target = ebayUrl
      ? (buildEpnLink(url, { campaignId: env().EPN_CAMPAIGN_ID, customIdPrefix: env().EPN_CUSTOM_ID, section }) ?? ebayUrl)
      : url;
    if (!target || !/^https:\/\//.test(target)) return null;
    await admin.from("want_alerts").update({ clicked_at: new Date().toISOString() }).eq("id", id);
    return target;
  } catch {
    return null;
  }
}
