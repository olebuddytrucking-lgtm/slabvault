// eBay Partner Network link builder. Kept in one file so it's easy to match EPN's
// current format: https://developer.ebay.com/api-docs/buy/static/ref-epn-link.html
//   {target}?mkevt=1&mkcid=1&mkrid={rotation}&campid={campaign}&toolid=10001&customid={sub id}

export const EPN_ROTATION_US = "711-53200-19255-0";
export const EPN_TOOL_ID = "10001";

const EBAY_HOSTS = new Set(["ebay.com", "www.ebay.com", "m.ebay.com"]);

/** Accepts an ebay.com item URL (…/itm/<id>…), returns a clean https://www.ebay.com/itm/<id> or null. */
export function normalizeEbayItemUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!EBAY_HOSTS.has(url.hostname.toLowerCase())) return null;
  const m = url.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,15})/);
  if (!m) return null;
  return `https://www.ebay.com/itm/${m[1]}`;
}

const cleanCustomId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 256);

/**
 * Build an EPN tracking link. Returns null when the URL isn't an eBay item or no
 * campaign id is configured (callers must then hide the deal).
 */
export function buildEpnLink(
  listingUrl: string,
  opts: { campaignId: string | undefined; customIdPrefix?: string; section?: string },
): string | null {
  const target = normalizeEbayItemUrl(listingUrl);
  const campid = (opts.campaignId ?? "").trim();
  if (!target || !/^\d{6,12}$/.test(campid)) return null;
  const u = new URL(target);
  u.searchParams.set("mkevt", "1");
  u.searchParams.set("mkcid", "1");
  u.searchParams.set("mkrid", EPN_ROTATION_US);
  u.searchParams.set("campid", campid);
  u.searchParams.set("toolid", EPN_TOOL_ID);
  const custom = cleanCustomId([opts.customIdPrefix || "slabvault", opts.section].filter(Boolean).join("-"));
  if (custom) u.searchParams.set("customid", custom);
  return u.toString();
}
