import "server-only";
import { z } from "zod";
import { env, isEbayConfigured, isSupabaseConfigured } from "@/lib/env";
import { consumeCalls, remainingCalls } from "@/lib/services/rate-limit";
import { findDemoCard } from "@/lib/data/demo-catalog";
import { titleMatchesSpec } from "@/lib/services/ebay-match";
import { formatGrade, hashString, median, round2, seededRandom } from "@/lib/utils";
import type { CardSpec } from "@/types/database";

const TOKEN_URL = "https://api.ebay.com/identity/v1/oauth2/token";
const SEARCH_URL = "https://api.ebay.com/buy/browse/v1/item_summary/search";
const SCOPE = "https://api.ebay.com/oauth/api_scope";
const PROVIDER = "ebay";

// eBay category IDs: Sports Trading Card Singles, CCG Individual Cards
const CATEGORY_IDS = { sports: "261328", tcg: "183454" } as const;

export class EbayApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = "EbayApiError";
  }
}

// ─── Schemas ─────────────────────────────────────────────────────────────────
const TokenSchema = z.object({ access_token: z.string(), expires_in: z.number(), token_type: z.string() });

const Money = z.object({ value: z.string(), currency: z.string().optional() });
const ItemSummarySchema = z
  .object({
    itemId: z.string(),
    title: z.string(),
    price: Money.optional(),
    shippingOptions: z.array(z.object({ shippingCost: Money.optional(), shippingCostType: z.string().optional() }).passthrough()).optional(),
    itemWebUrl: z.string().optional(),
    itemAffiliateWebUrl: z.string().optional(),
    buyingOptions: z.array(z.string()).optional(),
  })
  .passthrough();
const SearchResponseSchema = z
  .object({ total: z.number().optional(), itemSummaries: z.array(ItemSummarySchema).optional() })
  .passthrough();

export interface EbayListing {
  itemId: string;
  title: string;
  price: number;
  shipping: number;
  allIn: number;
  url: string | null;
}

export interface EbayMarketSnapshot {
  query: string;
  lowest: EbayListing | null;
  medianAsk: number | null;
  sampleSize: number;
  source: "ebay_api" | "mock";
}

// ─── OAuth2 client-credentials token cache ──────────────────────────────────
const g = globalThis as unknown as { __ebayToken?: { token: string; expiresAt: number } };

export async function getEbayAppToken(): Promise<string> {
  const cached = g.__ebayToken;
  if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.token;

  const { EBAY_CLIENT_ID, EBAY_CLIENT_SECRET } = env();
  const basic = Buffer.from(`${EBAY_CLIENT_ID}:${EBAY_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: SCOPE }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new EbayApiError(`eBay OAuth failed (${res.status}). Check EBAY_CLIENT_ID / EBAY_CLIENT_SECRET.`, res.status);
  const parsed = TokenSchema.safeParse(await res.json());
  if (!parsed.success) throw new EbayApiError("Unexpected eBay OAuth response.");
  g.__ebayToken = { token: parsed.data.access_token, expiresAt: Date.now() + parsed.data.expires_in * 1000 };
  return parsed.data.access_token;
}

// ─── Query construction & title matching ────────────────────────────────────
export function buildEbayQuery(spec: Pick<CardSpec, "year" | "brand_set" | "subject_name" | "card_number" | "variant" | "grader" | "grade">) {
  const variant = spec.variant && spec.variant !== "Base" ? spec.variant : "";
  return [spec.year || "", spec.brand_set, spec.subject_name, spec.card_number ? `#${spec.card_number}` : "", variant, spec.grader, formatGrade(spec.grade)]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export { titleMatchesSpec, subjectLastName } from "@/lib/services/ebay-match";

// ─── Live search ─────────────────────────────────────────────────────────────
export async function searchLowestGradedListings(spec: CardSpec): Promise<EbayMarketSnapshot> {
  const query = buildEbayQuery(spec);
  if (!isEbayConfigured()) {
    if (isSupabaseConfigured()) {
      throw new EbayApiError("eBay API credentials are not configured. Set EBAY_CLIENT_ID and EBAY_CLIENT_SECRET to fetch live quotes against a live database.");
    }
    return mockEbaySnapshot(spec, query);
  }

  const e = env();
  consumeCalls(PROVIDER, e.EBAY_DAILY_CALL_BUDGET);
  const token = await getEbayAppToken();

  const params = new URLSearchParams({
    q: query,
    filter: "buyingOptions:{FIXED_PRICE},priceCurrency:USD",
    sort: "price",
    limit: "50",
    category_ids: CATEGORY_IDS[spec.category],
  });

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "X-EBAY-C-MARKETPLACE-ID": e.EBAY_MARKETPLACE_ID,
    "Content-Type": "application/json",
  };
  if (e.EPN_CAMPAIGN_ID) {
    headers["X-EBAY-C-ENDUSERCTX"] = [
      `affiliateCampaignId=${e.EPN_CAMPAIGN_ID}`,
      e.EPN_REFERENCE_ID ? `affiliateReferenceId=${e.EPN_REFERENCE_ID}` : null,
    ]
      .filter(Boolean)
      .join(",");
  }

  const res = await fetch(`${SEARCH_URL}?${params}`, { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (res.status === 401) {
    g.__ebayToken = undefined;
    throw new EbayApiError("eBay token expired or invalid.", 401);
  }
  if (res.status === 429) throw new EbayApiError("eBay Browse API rate limit reached.", 429);
  if (!res.ok) throw new EbayApiError(`eBay Browse API error ${res.status}`, res.status);

  const parsed = SearchResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new EbayApiError("Unexpected eBay Browse response.");

  const listings: EbayListing[] = (parsed.data.itemSummaries ?? [])
    .filter((it) => Boolean(it.price) && (it.price?.currency ?? "USD") === "USD")
    .filter((it) => titleMatchesSpec(it.title, spec))
    .map((it) => {
      const price = Number.parseFloat(it.price!.value);
      const shipping = Number.parseFloat(it.shippingOptions?.[0]?.shippingCost?.value ?? "0") || 0;
      return {
        itemId: it.itemId,
        title: it.title,
        price: round2(price),
        shipping: round2(shipping),
        allIn: round2(price + shipping),
        url: it.itemAffiliateWebUrl ?? it.itemWebUrl ?? null,
      };
    })
    .filter((l) => Number.isFinite(l.price) && l.price > 0)
    .sort((a, b) => a.allIn - b.allIn);

  return {
    query,
    lowest: listings[0] ?? null,
    medianAsk: listings.length >= 3 ? round2(median(listings.map((l) => l.price))!) : null,
    sampleSize: listings.length,
    source: "ebay_api",
  };
}

// ─── Mock ────────────────────────────────────────────────────────────────────
export function mockEbaySnapshot(spec: CardSpec, query = buildEbayQuery(spec)): EbayMarketSnapshot {
  const day = new Date().toISOString().slice(0, 10);
  const rand = seededRandom(hashString(`${spec.id}:${day}`));
  const demo = findDemoCard(spec);
  const base = demo?.comp ?? 40 + (hashString(query) % 1200);
  const drift = 1 + (rand() - 0.5) * 0.03; // ±1.5% daily wobble
  const medianAsk = round2(base * drift * (demo ? 1 : 1.05));
  const binPrice = round2((demo ? demo.bin : base * (0.92 + rand() * 0.2)) * (1 + (rand() - 0.5) * 0.02));
  const shipping = demo ? demo.binShip : rand() > 0.5 ? 0 : 4.99;
  const searchUrl = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(query)}&LH_BIN=1&_sop=15`;
  return {
    query,
    lowest: {
      itemId: `mock-${hashString(query + day).toString(36)}`,
      title: `${query} (mock listing)`,
      price: binPrice,
      shipping,
      allIn: round2(binPrice + shipping),
      url: searchUrl,
    },
    medianAsk,
    sampleSize: 12,
    source: "mock",
  };
}

export function ebayCallsRemaining() {
  return isEbayConfigured() ? remainingCalls(PROVIDER, env().EBAY_DAILY_CALL_BUDGET) : Infinity;
}
