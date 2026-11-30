import "server-only";
import { DEMO_CATALOG, demoCompOnDay, placeholderSlabImage } from "@/lib/data/demo-catalog";
import type { DataStore } from "@/lib/data/store";
import { canonicalTitle, formatGrade } from "@/lib/utils";
import type { CardSpec, MarketQuoteInsert, UserSlabInsert } from "@/types/database";

export interface DemoSeedResult {
  slabs: number;
  specs: number;
  quotes: number;
  watchlist: number;
}

/**
 * Seeds 12 owned slabs (sports + Pokémon/One Piece) across PSA Vault, Courtyard,
 * eBay Vault, Fanatics Collect and Your safe, plus 30 days of quotes and 3 watchlist
 * alerts. Idempotent: re-running replaces the user's demo slabs only.
 */
export async function seedDemoPortfolio(store: DataStore, userId: string): Promise<DemoSeedResult> {
  const specs: { card: (typeof DEMO_CATALOG)[number]; spec: CardSpec }[] = [];
  for (const card of DEMO_CATALOG) {
    const spec = await store.upsertCardSpec({ ...card.spec, id: card.id });
    specs.push({ card, spec });
  }

  // Market quotes — only add history when a spec has nothing recent (avoid duplicates).
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const recent = await store.listQuotes(specs.map((s) => s.spec.id), since);
  const hasRecent = new Set(recent.map((q) => q.card_spec_id));
  const quotes: MarketQuoteInsert[] = [];
  const now = Date.now();

  for (const { card, spec } of specs) {
    if (hasRecent.has(spec.id)) continue;
    for (let d = 29; d >= 0; d--) {
      quotes.push({
        card_spec_id: spec.id,
        source: "ebay_median_comp",
        quote_type: "comp",
        price: demoCompOnDay(card, d),
        shipping_cost: 0,
        listing_url: null,
        external_item_id: null,
        recorded_at: new Date(now - d * 86_400_000 - 60_000).toISOString(),
      });
    }
    const today = new Date(now).toISOString();
    const q = canonicalTitle(spec);
    quotes.push({
      card_spec_id: spec.id,
      source: "ebay_lowest_bin",
      quote_type: "buy_listing",
      price: card.bin,
      shipping_cost: card.binShip,
      listing_url: `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(q)}&LH_BIN=1&_sop=15`,
      external_item_id: `demo-${card.n}`,
      recorded_at: today,
    });
    const base = { card_spec_id: spec.id, shipping_cost: 0, external_item_id: null, recorded_at: today };
    if (card.courtyardBuyback) quotes.push({ ...base, source: "courtyard_buyback", quote_type: "instant_buyback", price: card.courtyardBuyback, listing_url: "https://courtyard.io" });
    if (card.psaOffer) quotes.push({ ...base, source: "psa_offer", quote_type: "instant_buyback", price: card.psaOffer, listing_url: "https://www.psacard.com/vault" });
    if (card.fanaticsComp) quotes.push({ ...base, source: "fanatics_comp", quote_type: "comp", price: card.fanaticsComp, listing_url: "https://www.fanaticscollect.com" });
  }
  if (quotes.length) await store.insertQuotes(quotes);
  for (const { spec } of specs) await store.markSpecSynced(spec.id);

  // Replace this user's demo slabs.
  const owned = specs.filter((s) => s.card.owned);
  await store.deleteUserSlabsByCerts(userId, "PSA", owned.map((s) => s.card.owned!.cert));
  const rows: UserSlabInsert[] = owned.map(({ card, spec }) => {
    const title = canonicalTitle(spec);
    const hue = (card.n * 47) % 360;
    return {
      user_id: userId,
      card_spec_id: spec.id,
      cert_number: card.owned!.cert,
      grader: "PSA",
      vault_location: card.owned!.vault,
      cost_basis: card.owned!.cost,
      acquired_date: card.owned!.acquired,
      front_image_url: placeholderSlabImage(title, `PSA ${formatGrade(spec.grade)}`, "front", hue),
      back_image_url: placeholderSlabImage(title, "", "back", hue),
      notes: "Demo slab",
    };
  });
  await store.insertUserSlabs(rows, { system: true });

  // Watchlist: two cards not owned + one owned
  const byN = (n: number) => specs.find((s) => s.card.n === n)!.spec.id;
  const watches = [
    { card_spec_id: byN(13), target_max_buy_price: 1900, min_arbitrage_spread: 150 },
    { card_spec_id: byN(14), target_max_buy_price: 1150, min_arbitrage_spread: null },
    { card_spec_id: byN(4), target_max_buy_price: null, min_arbitrage_spread: 25 },
  ];
  for (const w of watches) await store.upsertWatch({ ...w, user_id: userId, is_active: true });

  return { slabs: rows.length, specs: specs.length, quotes: quotes.length, watchlist: watches.length };
}
