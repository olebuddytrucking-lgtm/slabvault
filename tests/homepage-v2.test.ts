import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildEpnLink, normalizeEbayItemUrl } from "../lib/affiliate/ebay";
import { asSection, buildAffiliateUrl, isAffiliateUrl, playSafeHref, validPastedLink } from "../lib/affiliate";
import { FAQ_ITEMS, VALUE_FAQ_ANSWER, faqItemsFor } from "../components/home/Faq";
import { VALUE_SOURCE_SENTENCE, VALUE_SOURCE_SENTENCE_SHARED } from "../lib/value-source";
import { discountPct } from "../lib/deals/discount";
import { holdsFoundingSeat, seatsLeftFrom } from "../lib/founding-rules";
import { CONFIG_FEE_RULES, ESTIMATED_MOVE_IN_COST, MOVE_IN_ESTIMATE_LABEL, PLATFORM_FEES, tierRuleText } from "../config/fees";
import { FEATURE_CARDS, WANT_LIST_DEFINITION, WATCHLIST_DEFINITION, featureCardLine } from "../config/features";
import { COMING_SOON_FEATURES, PLAN_FEATURES, soonSuffix } from "../lib/plan-features";
import { DEFAULT_FLIPPER_PRICE_LABEL, DEFAULT_PRO_PRICE_LABEL, formatPlanPriceLabel, foundingPriceLockSentence } from "../lib/price-copy";
import { DEFAULT_FEE_RULES } from "../lib/constants";
import { calculateNetLiquidation, findOptimalExitVault, transferCost } from "../lib/services/fee-engine";

describe("EPN link builder", () => {
  it("normalizes ebay item URLs and rejects others", () => {
    assert.equal(normalizeEbayItemUrl("https://www.ebay.com/itm/Some-Card-Title/123456789012?hash=x"), "https://www.ebay.com/itm/123456789012");
    assert.equal(normalizeEbayItemUrl("https://ebay.com/itm/123456789012"), "https://www.ebay.com/itm/123456789012");
    assert.equal(normalizeEbayItemUrl("https://evil.com/itm/123456789012"), null);
    assert.equal(normalizeEbayItemUrl("https://www.ebay.com/sch/i.html?_nkw=psa"), null);
  });
  it("adds EPN params with section custom id", () => {
    const url = new URL(buildEpnLink("https://www.ebay.com/itm/123456789012", { campaignId: "5338000000", customIdPrefix: "slabvault", section: "home" })!);
    assert.equal(url.origin + url.pathname, "https://www.ebay.com/itm/123456789012");
    assert.equal(url.searchParams.get("mkevt"), "1");
    assert.equal(url.searchParams.get("mkcid"), "1");
    assert.equal(url.searchParams.get("mkrid"), "711-53200-19255-0");
    assert.equal(url.searchParams.get("campid"), "5338000000");
    assert.equal(url.searchParams.get("toolid"), "10001");
    assert.equal(url.searchParams.get("customid"), "slabvault-home");
  });
  it("returns null without a campaign id (eBay deals stay hidden)", () => {
    assert.equal(buildEpnLink("https://www.ebay.com/itm/123456789012", { campaignId: undefined }), null);
    assert.equal(buildAffiliateUrl("ebay", "https://www.ebay.com/itm/123456789012", null, { campaignId: "" }), null);
  });
  it("stores pasted Impact links as-is (https only)", () => {
    const impact = "https://fanatics.example.com/c/123/456/789?u=https%3A%2F%2Fexample.com";
    assert.equal(buildAffiliateUrl("fanatics_collect", "https://example.com/item", impact, { campaignId: undefined }), new URL(impact).toString());
    assert.equal(validPastedLink("http://insecure.example.com"), null);
    assert.equal(asSection("home"), "home");
    assert.equal(asSection("<script>"), "other");
  });
});

describe("deal discount", () => {
  it("never invents a discount", () => {
    assert.equal(discountPct({ price: 800, recent_sales_median: 1000, median_source: null }), null);
    assert.equal(discountPct({ price: 800, recent_sales_median: null, median_source: "ebay sold 90d" }), null);
    assert.equal(discountPct({ price: 1200, recent_sales_median: 1000, median_source: "ebay sold 90d" }), null);
    assert.equal(discountPct({ price: 800, recent_sales_median: 1000, median_source: "ebay sold 90d" }), 20);
  });
});

describe("founding seats", () => {
  const base = { created: Date.parse("2026-12-05") / 1000, priceIds: ["price_pro"] };
  it("counts flagged live subscriptions only; a cancel reopens the spot", () => {
    assert.equal(holdsFoundingSeat({ ...base, status: "active", metadata: { founding_member: "true" } }), true);
    assert.equal(holdsFoundingSeat({ ...base, status: "past_due", metadata: { founding_member: "true" } }), true);
    assert.equal(holdsFoundingSeat({ ...base, status: "canceled", metadata: { founding_member: "true" } }), false);
    assert.equal(holdsFoundingSeat({ ...base, status: "active", metadata: {} }), false);
  });
  it("counts legacy subscribers and the founding price", () => {
    assert.equal(holdsFoundingSeat({ ...base, status: "active", metadata: {} }, { legacyBefore: new Date("2026-12-10") }), true);
    assert.equal(holdsFoundingSeat({ ...base, status: "active", metadata: {}, priceIds: ["price_f"] }, { foundingPriceId: "price_f" }), true);
  });
  it("never goes below zero", () => {
    assert.equal(seatsLeftFrom(0), 25);
    assert.equal(seatsLeftFrom(26), 0);
  });
});

describe("fees config", () => {
  it("matches the DB schedule and uses per-platform move-in costs", () => {
    assert.equal(CONFIG_FEE_RULES.length, 5);
    assert.equal(PLATFORM_FEES.fanatics.sellerFeePct, 0.06); // Buy Now, listed under 120% of market value (2026-12-03 refresh)
    assert.equal(PLATFORM_FEES.fanatics.highValueFeePct, null); // the higher band is not published, so it is not invented
    assert.equal(tierRuleText("fanatics"), "6%");
    assert.equal(PLATFORM_FEES.courtyard.sellerFeePct, 0);
    assert.equal(PLATFORM_FEES.courtyard.acceptingNewCards, false);
    assert.equal(PLATFORM_FEES.physical.moveInCost, 0);
    assert.equal(ESTIMATED_MOVE_IN_COST, 12);
    assert.match(MOVE_IN_ESTIMATE_LABEL, /our estimate, not a published rate/);
    assert.equal(transferCost("physical", "courtyard"), 12);
    assert.equal(transferCost("psa_vault", "physical"), 24.98); // PSA lowest band $19.99 + $4.99 early fee (no value passed)
    assert.equal(transferCost("psa_vault", "physical", DEFAULT_FEE_RULES, undefined, 1000), 29.98); // $500–$4,999 band: $24.99 + $4.99
  });
  it("homepage sell section = calculator math", () => {
    const rec = findOptimalExitVault(1000, "physical");
    assert.notEqual(rec.best.vaultCode, "courtyard"); // paused: never ranked as a move-and-sell option
    assert.equal(rec.best.netAfterTransfer, 928); // 1000 − 6% − $12 move (PSA Vault, tied with Fanatics Collect)
  });
});

describe("honesty rules", () => {
  it("only features that work today are marked available (smart pricing branch adds values, scan, want list)", () => {
    assert.deepEqual(FEATURE_CARDS.filter((f) => f.status === "available").map((f) => f.id), ["portfolio", "net-payout", "insurance", "values", "scan", "want-list"]);
    assert.equal(FEATURE_CARDS.find((f) => f.id === "alerts")!.status, "soon");
  });
  it("watchlist alerts are coming soon on every plan", () => {
    for (const plan of ["free", "pro", "flipper"] as const) {
      const w = PLAN_FEATURES[plan].find((f) => /watchlist alerts/i.test(f.text));
      assert.ok(w?.soon, `${plan} watchlist alerts should be soon`);
    }
  });
});

describe("spreadsheet import limits (t336u)", async () => {
  const { analyzeCsv, CSV_MAX_ROWS } = await import("../lib/csv-import");
  const { assertCanAddSlabs, TierLimitError } = await import("../lib/tiers");
  const { IMPORT_LIMIT_TEXT } = await import("../lib/plan-features");
  const csvWith = (n: number) =>
    "card_name,grader,grade\n" + Array.from({ length: n }, (_, i) => `Card ${i},PSA,10`).join("\n");

  it("reads at most 500 rows per import", () => {
    assert.equal(CSV_MAX_ROWS, 500);
    const a = analyzeCsv(csvWith(501));
    assert.equal(a.rows.length, 500);
    assert.equal(a.tooMany, true);
    assert.equal(analyzeCsv(csvWith(500)).tooMany, false);
  });

  it("caps Free at 25 slabs total, Pro/Flipper unlimited", () => {
    const owned = (n: number) => Array.from({ length: n }, () => ({ vault_location: "physical" as const }));
    const add = (n: number) => Array.from({ length: n }, () => "physical" as const);
    assert.doesNotThrow(() => assertCanAddSlabs("free", owned(0), add(25)));
    assert.throws(() => assertCanAddSlabs("free", owned(0), add(26)), TierLimitError);
    assert.throws(() => assertCanAddSlabs("free", owned(20), add(6)), TierLimitError);
    assert.doesNotThrow(() => assertCanAddSlabs("pro", owned(1000), add(500)));
    assert.doesNotThrow(() => assertCanAddSlabs("flipper", owned(1000), add(500)));
  });

  it("pricing cards state the limits; Free alert says (coming soon)", () => {
    for (const p of ["free", "pro"] as const) assert.ok(PLAN_FEATURES[p].some((f) => f.text === IMPORT_LIMIT_TEXT[p]));
    // Flipper inherits Pro's 500-per-import limit ("Everything in Collector Pro"), so it must not repeat the line.
    assert.ok(!PLAN_FEATURES.flipper.some((f) => /import/i.test(f.text) && /500/.test(f.text)));
    assert.ok(PLAN_FEATURES.flipper.some((f) => f.text === "Unlimited want list cards"));
    assert.match(IMPORT_LIMIT_TEXT.free, /25 slabs total/);
    assert.match(IMPORT_LIMIT_TEXT.pro, /500 slabs per import/);
    const free = PLAN_FEATURES.free.find((f) => f.text === "3 watchlist alerts");
    assert.equal(free?.soonInline, "(coming soon)");
  });
});

describe("homepage polish (t339u)", async () => {
  const { countFoundingSeats, seatsLeftFrom } = await import("../lib/founding-rules");
  const { sellExample } = await import("../components/home/sell-math");
  const { EXAMPLE_SLABS, HERO_SLABS, gradeText, EXAMPLE_TOTAL_VALUE, EXAMPLE_TOTAL_GAIN } = await import("../components/home/example-portfolio");

  const page = async function* (subs: unknown[]) { for (const s of subs) yield s as never; };
  const sub = (id: string, status: string, founding: boolean, price = "price_pro") => ({
    id, status, created: 1_790_000_000, metadata: founding ? { founding_member: "true" } : {}, items: { data: [{ price: { id: price } }] },
  });

  it("founding counter: mocked Stripe lists → live founders only, de-duplicated, cancel reopens a seat", async () => {
    const pro = [sub("a", "active", true), sub("b", "trialing", true), sub("c", "canceled", true), sub("d", "active", false)];
    const flipper = [sub("a", "active", true, "price_flip"), sub("e", "past_due", true, "price_flip"), sub("f", "incomplete_expired", true, "price_flip")];
    const n = await countFoundingSeats([page(pro), page(flipper)]);
    assert.equal(n, 3); // a, b, e
    assert.equal(seatsLeftFrom(n), 22);
    // "b" cancels → one seat comes back
    const n2 = await countFoundingSeats([page([sub("a", "active", true), sub("b", "canceled", true)]), page([sub("e", "past_due", true)])]);
    assert.equal(seatsLeftFrom(n2), 23);
    assert.equal(seatsLeftFrom(await countFoundingSeats([page([])])), 25);
    assert.equal(seatsLeftFrom(30), 0);
  });

  it("where-to-sell headline is computed from the fee config: $75", () => {
    const r = sellExample();
    assert.equal(r.best, 928); // best RANKED platform (Courtyard is paused and not ranked)
    assert.equal(r.worst, 852.5); // your safe, ship it yourself
    assert.equal(r.spread, 75.5);
    assert.equal(r.headlineDollars, 75);
  });

  it("headline = floor(max − min net) over ranked options, so it follows config (nothing typed in)", () => {
    // Hand formula straight from the fee rules.
    const ranked = ["physical", "psa_vault", "ebay_vault", "fanatics"] as const;
    const nets = ranked.map((c) => calculateNetLiquidation(1000, c, DEFAULT_FEE_RULES).netPayout - transferCost("physical", c, DEFAULT_FEE_RULES));
    assert.equal(sellExample().headlineDollars, Math.floor(Math.max(...nets) - Math.min(...nets)));
    // Change a fee in config-shaped rules: the headline moves with it.
    const richer = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "fanatics" ? { ...r, seller_fee_pct: 0.01 } : r));
    assert.equal(sellExample(1000, "physical", richer).headlineDollars, 125); // 1000 − 1% − 12 = 978 vs 852.5
    // Un-pausing Courtyard puts it back in the ranking: 988 − 852.5 = 135.5
    const open = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "courtyard" ? { ...r, accepting_new_cards: true } : r));
    assert.equal(sellExample(1000, "physical", open).headlineDollars, 135);
  });

  it("hero slabs come from the dashboard example with the same grader + grade", () => {
    assert.deepEqual(HERO_SLABS.map((s) => `${s.label} ${gradeText(s)}`), ["Fire Dragon BGS 9.5", "Rookie Phenom PSA 10", "Two-Way Star SGC 9"]);
    for (const h of HERO_SLABS) assert.ok(EXAMPLE_SLABS.includes(h));
    assert.equal(EXAMPLE_TOTAL_VALUE, 5400);
    assert.equal(EXAMPLE_TOTAL_GAIN, 1415);
  });
});

describe("affiliate URL detection", () => {
  it("flags /go/ redirects and EPN-tagged eBay links, not plain listings", () => {
    assert.equal(isAffiliateUrl("/go/abc"), true);
    assert.equal(isAffiliateUrl("https://getslabvault.com/go/abc?s=home"), true);
    assert.equal(isAffiliateUrl("https://www.ebay.com/itm/123456789012?mkevt=1&mkcid=1&campid=5338000000&toolid=10001"), true);
    assert.equal(isAffiliateUrl("https://rover.ebay.com/rover/1/711-53200-19255-0/1?ff3=4&toolid=10001&campid=5338000000"), true);
    assert.equal(isAffiliateUrl("https://www.ebay.com/itm/123456789012"), false);
    assert.equal(isAffiliateUrl("https://courtyard.io"), false);
    assert.equal(isAffiliateUrl("https://www.psacard.com/cert/123"), false);
    assert.equal(isAffiliateUrl(null), false);
  });

  it("leaves website hrefs alone, and strips or drops affiliate hrefs in Play mode", () => {
    const tagged = "https://www.ebay.com/itm/123456789012?mkevt=1&mkcid=1&campid=5338000000&toolid=10001";
    assert.equal(playSafeHref(tagged, false), tagged);
    const cleaned = playSafeHref(tagged, true);
    assert.ok(cleaned);
    assert.equal(isAffiliateUrl(cleaned), false);
    assert.match(cleaned, /ebay\.com\/itm\/123456789012/);
    assert.equal(playSafeHref("/go/abc", true), null);
    assert.equal(playSafeHref("https://getslabvault.com/go/abc", true), null);
    assert.equal(playSafeHref("https://rover.ebay.com/rover/1/711-53200-19255-0/1?campid=5338000000", true), null);
    assert.equal(playSafeHref("https://courtyard.io", true), "https://courtyard.io");
  });
});

describe("Play-mode FAQ copy", () => {
  it("keeps billing, plan-tier and affiliate-commission copy on the website", () => {
    const web = faqItemsFor(false);
    assert.deepEqual(web, FAQ_ITEMS);
    assert.ok(web.some((f) => /Manage billing/.test(f.a)));
    assert.ok(web.some((f) => /Collector Pro and Flipper/.test(f.a)));
    assert.ok(web.some((f) => f.q === "Does SlabVault earn money from links?"));
    assert.ok(web.some((f) => f.q === "What does Founding Member mean?"));
    const founding = web.find((f) => f.q === "What does Founding Member mean?")!.a;
    assert.match(founding, /Collector Pro at \$14\.99\/mo/);
    assert.match(founding, /Flipper at \$49\/mo/);
  });

  it("drops Manage billing, plan tiers, founding offers and paid-link copy in Play mode", () => {
    const play = faqItemsFor(true);
    const blob = play.map((f) => `${f.q}\n${f.a}`).join("\n");
    assert.doesNotMatch(blob, /Manage billing/);
    assert.doesNotMatch(blob, /Collector Pro|Flipper|Founding Member|paid members/);
    assert.doesNotMatch(blob, /earn money from links|paid links|commission/i);
    assert.ok(!play.some((f) => f.q === "Can I cancel?" || f.q === "Does SlabVault earn money from links?" || f.q === "What does Founding Member mean?"));
    assert.ok(play.some((f) => f.q === "Do I need PSA or eBay accounts?"));
    assert.ok(play.some((f) => f.q === "Can I delete my account?"));
    assert.match(play.find((f) => f.q === "Can I delete my account?")!.a, /Delete my account/);
  });
});

describe("Play-mode feature blurbs", () => {
  it("keeps Collector Pro and Flipper on the website insurance card", () => {
    const insurance = FEATURE_CARDS.find((f) => f.id === "insurance")!;
    assert.match(featureCardLine(insurance, false), /Collector Pro and Flipper/);
  });

  it("strips plan-tier names from every feature blurb in Play mode", () => {
    const banned = /Collector Pro|Flipper|Founding|\bPro\b|Free plan|\$\d+\/(mo|yr)/;
    for (const card of FEATURE_CARDS) {
      const line = featureCardLine(card, true);
      assert.doesNotMatch(line, banned, card.id);
    }
    assert.match(featureCardLine(FEATURE_CARDS.find((f) => f.id === "insurance")!, true), /printable PDF inventory/);
  });
});

describe("Deals radar visibility", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const home = readFileSync(join(root, "components/home/Home.tsx"), "utf8");
  const radar = readFileSync(join(root, "components/home/DealsRadar.tsx"), "utf8");
  const nav = readFileSync(join(root, "components/home/Nav.tsx"), "utf8");

  it("hides the section, nav link and any deals CTA when there are no active deals", () => {
    assert.match(radar, /if \(!deals\.length\) return null;/);
    assert.match(home, /showDeals=\{!twa && deals\.length > 0\}/);
    assert.match(home, /\{!twa && deals\.length > 0 && <DealsRadar deals=\{deals\} \/>\}/);
    assert.match(nav, /showDeals && !hidePurchase \? \[\{ href: "\/#deals", label: "Deals" \}\]/);
    // No leftover always-on #deals CTA in the homepage shell.
    assert.doesNotMatch(home, /href=\{"\/#deals"\}/);
    assert.doesNotMatch(home, /\{!twa && <DealsRadar deals=\{deals\} \/>\}/);
  });

  it("still shows the section and Deals nav link when deals exist", () => {
    assert.match(radar, /id="deals"/);
    assert.match(radar, /Deals radar/);
    assert.match(radar, /href=\{\`\/go\/\$\{deal\.id\}/);
    assert.match(home, /deals\.length > 0 && <DealsRadar deals=\{deals\} \/>/);
    assert.match(nav, /href: "\/#deals", label: "Deals"/);
  });
});

describe("recheck Dec 3 copy", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (p: string) => readFileSync(join(root, p), "utf8");
  it("plan limits name want list cards and watchlist alerts separately", () => {
    assert.equal(PLAN_FEATURES.free.find((f) => /want list/.test(f.text))?.text, "3 want list cards");
    assert.equal(PLAN_FEATURES.pro.find((f) => /want list/.test(f.text))?.text, "25 want list cards");
    assert.equal(PLAN_FEATURES.flipper.find((f) => /want list/.test(f.text))?.text, "Unlimited want list cards");
    assert.equal(PLAN_FEATURES.free.find((f) => /watchlist/.test(f.text))?.text, "3 watchlist alerts");
    assert.equal(PLAN_FEATURES.pro.find((f) => /watchlist/.test(f.text))?.text, "25 watchlist alerts");
    assert.equal(PLAN_FEATURES.flipper.find((f) => /watchlist/.test(f.text))?.text, "Unlimited watchlist alerts");
    const coming = COMING_SOON_FEATURES.map((f) => f.text);
    assert.ok(coming.includes("Price alerts for watchlist cards"));
    assert.ok(coming.includes("Price alerts for want list cards"));
    const all = [...Object.values(PLAN_FEATURES).flat(), ...COMING_SOON_FEATURES].map((f) => `${f.text} ${f.note ?? ""}`).join("\n");
    assert.doesNotMatch(all, /want-list|watch list/i);
  });
  it("uses want list (no hyphen) and Slab Scan in plan and feature copy", () => {
    const rows = [...Object.values(PLAN_FEATURES).flat(), ...COMING_SOON_FEATURES];
    const all = rows.map((f) => `${f.text} ${f.note ?? ""}`).join("\n") + "\n" + FEATURE_CARDS.map((c) => `${c.title} ${c.line}`).join("\n");
    assert.doesNotMatch(all, /want-list|SlabScan|slab-scan|watch list/i);
    assert.doesNotMatch(all, /slab scan/);
    assert.match(all, /Slab Scan/);
    assert.ok(rows.some((f) => f.text === "Slab Scan"));
    assert.ok(!rows.some((f) => f.text === "Scan slab labels"));
    const flip = PLAN_FEATURES.flipper.find((f) => f.text === "Unlimited want list cards");
    assert.equal(flip?.note, "Collector Pro has 25.");
    assert.doesNotMatch(flip?.text ?? "", /Collector Pro has 25/);
    const list = read("components/ui/plan-features.tsx");
    assert.match(list, /f\.note && /);
    assert.match(list, /block /);
  });
  it("uses one value-source sentence: once on the homepage body, once in the FAQ, and none of the older variants", () => {
    const SENTENCE = "Right now, values come from what you paid, a value you set, or sales you add. Live eBay prices are coming soon.";
    assert.equal(VALUE_SOURCE_SENTENCE, SENTENCE);
    // Homepage body: only the dashboard-preview caption. Pricing, plan lists and feature cards must not repeat it.
    assert.match(read("components/home/DashboardPreview.tsx"), /VALUE_SOURCE_SENTENCE/);
    for (const f of ["components/home/Pricing.tsx", "lib/plan-features.ts", "config/features.ts"]) {
      assert.doesNotMatch(read(f), /VALUE_SOURCE_SENTENCE/, f);
    }
    const homeText = [...PLAN_FEATURES.free, ...PLAN_FEATURES.pro, ...PLAN_FEATURES.flipper, ...COMING_SOON_FEATURES].map((f) => `${f.text} ${f.note ?? ""}`).join(" ") + FEATURE_CARDS.map((c) => c.line).join(" ");
    assert.equal(homeText.split("Live eBay prices are coming soon.").length - 1, 0);
    // FAQ: exactly once, in the Terms wording ("sales you and other collectors add"), the same sentence the Terms and the chart line use.
    const SHARED = "Right now, values come from what you paid, a value you set, or sales you and other collectors add. Live eBay prices are coming soon.";
    assert.equal(VALUE_SOURCE_SENTENCE_SHARED, SHARED);
    assert.equal(VALUE_FAQ_ANSWER.split(SHARED).length - 1, 1);
    assert.ok(VALUE_FAQ_ANSWER.startsWith(SHARED));
    // Signed-in and terms pages keep it.
    for (const f of ["app/terms/page.tsx", "components/dashboard/DashboardShell.tsx", "components/pricing/SlabPricingPanel.tsx", "components/dashboard/AddSlabModal.tsx"]) {
      assert.match(read(f), /VALUE_SOURCE_SENTENCE/, f);
    }
    for (const f of ["components/home/DashboardPreview.tsx", "components/home/Faq.tsx", "app/terms/page.tsx", "components/dashboard/DashboardShell.tsx"]) {
      assert.doesNotMatch(read(f), /Values currently come from sales you add|Until live market data|until live eBay comps arrive|comes only from (recent )?sales/i, f);
    }
  });
  it("insurance PDF says values you entered, not market data", async () => {
    const { BASIS_LEGEND } = await import("../lib/insurance-format");
    const report = read("lib/services/insurance-report.ts"); // server-only module, so read the source
    const disclaimer = report.slice(report.indexOf("export const DISCLAIMER"), report.indexOf("const PAGE_W"));
    assert.doesNotMatch(disclaimer + BASIS_LEGEND, /market/i);
    assert.match(disclaimer, /from values you entered, sales that collectors entered, or purchase prices/);
    assert.match(BASIS_LEGEND, /values you entered/);
    assert.ok(BASIS_LEGEND.length <= 135, "legend is not wrapped in the PDF, keep it on one line");
  });
  it("keeps the shared-sales disclosure because the shared pool is built", () => {
    assert.match(read("lib/pricing/store.ts"), /price_comps/);
    assert.match(read("components/pricing/SlabPricingPanel.tsx"), /shared anonymously/);
  });
  it("labels the Grade Check phone mock as an example", () => {
    assert.match(read("components/home/GradeCheckPanel.tsx"), />Example<\/p>/);
  });
  it("has a real space between the seat count and the live-count note", () => {
    assert.match(read("components/home/Pricing.tsx"), /spots left\.\{" "\}\s*<span/);
  });
});

describe("website review copy (pricing punctuation and founding price)", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");

  it("adds a period and a space after (coming soon) or (…ships) when a note follows, so the next sentence cannot run together", () => {
    const free = PLAN_FEATURES.free.find((f) => f.text === "3 watchlist alerts")!;
    assert.equal(soonSuffix(free), "(coming soon). ");
    const pro = PLAN_FEATURES.pro.find((f) => f.text === "25 watchlist alerts")!;
    assert.equal(soonSuffix(pro), "(coming soon, included when it ships). ");
    const noNote = PLAN_FEATURES.flipper.find((f) => f.text === "Instant price alerts on arbitrage spreads")!;
    assert.equal(soonSuffix(noNote), "(coming soon, included when it ships)");
    assert.equal(soonSuffix({ text: "Up to 25 slabs" }), null);
    for (const list of [...Object.values(PLAN_FEATURES), COMING_SOON_FEATURES]) {
      for (const f of list) {
        const suffix = soonSuffix(f);
        if (!suffix || !f.note) continue;
        const joined = `${f.text} ${suffix}${f.note}`;
        assert.doesNotMatch(joined, /\)\.[A-Za-z]/, joined);
        assert.match(suffix, /\. $/);
      }
    }
  });

  it("names the plan prices founding members lock in, from code/Stripe labels, not a made-up founding SKU", () => {
    assert.equal(DEFAULT_PRO_PRICE_LABEL, "$14.99/mo");
    assert.equal(DEFAULT_FLIPPER_PRICE_LABEL, "$49/mo");
    assert.equal(formatPlanPriceLabel("$14.99", "month"), "$14.99/mo");
    assert.equal(formatPlanPriceLabel("$49", "month"), "$49/mo");
    const sentence = foundingPriceLockSentence("$14.99/mo", "$49/mo");
    assert.match(sentence, /Collector Pro at \$14\.99\/mo/);
    assert.match(sentence, /Flipper at \$49\/mo/);
    assert.doesNotMatch(sentence, /today's price(?! of the plan)/);
  });

  it("puts a period and a line break between the founding seat count and the live-count note", () => {
    const pricing = readFileSync(join(root, "components/home/Pricing.tsx"), "utf8");
    assert.match(pricing, /spots left\./);
    assert.match(pricing, /mt-1 block[^>]*>Live count\. A spot reopens if a Founding Member cancels\./);
    assert.doesNotMatch(pricing, /spots left\s*\n\s*<span className="ml-2/);
    assert.match(pricing, /foundingPriceLockSentence\(proPrice, flipperPrice\)/);
  });
});

describe("want list / Watchlist / Slab Scan copy", () => {
  it("FAQ says barcode or QR on the web and in Play mode", () => {
    const web = FAQ_ITEMS.find((f) => f.q === "Do I need PSA or eBay accounts?");
    assert.match(web?.a ?? "", /barcode or QR/);
    const play = faqItemsFor(true).find((f) => f.q === "Do I need PSA or eBay accounts?");
    assert.match(play?.a ?? "", /barcode or QR/);
    assert.doesNotMatch((play?.a ?? "") + (web?.a ?? ""), /want-list/i);
  });
  it("defines want list and Watchlist once on the feature cards and once in the FAQ", () => {
    assert.equal(WANT_LIST_DEFINITION, "Want list: cards you're hunting for.");
    assert.equal(WATCHLIST_DEFINITION, "Watchlist: get price alerts on cards you're tracking.");
    const want = FEATURE_CARDS.find((c) => c.id === "want-list")!;
    const watch = FEATURE_CARDS.find((c) => c.id === "alerts")!;
    assert.ok(want.line.startsWith(WANT_LIST_DEFINITION));
    assert.ok(watch.line.startsWith(WATCHLIST_DEFINITION));
    assert.equal(watch.title, "Watchlist");
    const faq = FAQ_ITEMS.find((f) => f.q === "What's a want list and a Watchlist?");
    assert.equal(faq?.a, `${WANT_LIST_DEFINITION} ${WATCHLIST_DEFINITION}`);
    const play = faqItemsFor(true).find((f) => f.q === "What's a want list and a Watchlist?");
    assert.equal(play?.a, faq?.a);
    // Each definition appears once on the feature cards (not repeated on another card).
    const cardLines = FEATURE_CARDS.map((c) => c.line).join("\n");
    assert.equal(cardLines.split(WANT_LIST_DEFINITION).length - 1, 1);
    assert.equal(cardLines.split(WATCHLIST_DEFINITION).length - 1, 1);
  });
});
