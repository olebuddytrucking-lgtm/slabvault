import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EBAY_SELL_FEES_CHECKED, EBAY_SELLING_FEES_URL, FANATICS_BUY_NOW_ASSUMPTION, PLATFORM_FEES } from "../config/fees";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("Fanatics Buy Now assumption", () => {
  it("uses the exact phrase and leaves the 6% alone", () => {
    assert.equal(FANATICS_BUY_NOW_ASSUMPTION, "assumes a Buy Now listing under 120% of market value");
    assert.equal(PLATFORM_FEES.fanatics.assumption, FANATICS_BUY_NOW_ASSUMPTION);
    assert.equal(PLATFORM_FEES.fanatics.sellerFeePct, 0.06);
    assert.ok(PLATFORM_FEES.fanatics.feeNote?.includes(FANATICS_BUY_NOW_ASSUMPTION));
  });
  it("is rendered on the homepage row + breakdown and in the calculator headline, cards and table", () => {
    assert.equal((read("components/home/SellSection.tsx").match(/\.assumption/g) ?? []).length >= 2, true);
    assert.equal((read("components/calculator/PublicFeeCalculator.tsx").match(/\.assumption/g) ?? []).length >= 3, true);
  });
});

describe("eBay self-ship source", () => {
  it("keeps 13.25% / $15 and records the official source and check date", () => {
    assert.equal(PLATFORM_FEES.physical.sellerFeePct, 0.1325);
    assert.equal(PLATFORM_FEES.physical.shippingDeduction, 15);
    assert.equal(EBAY_SELL_FEES_CHECKED, "2026-12-03");
    assert.ok(EBAY_SELLING_FEES_URL.startsWith("https://www.ebay.com/"));
    assert.ok(PLATFORM_FEES.physical.sources.some((s) => s.url === EBAY_SELLING_FEES_URL && s.note.includes("2026-12-03")));
  });
});

describe("policy copy", () => {
  const privacy = read("app/privacy/page.tsx");
  it("privacy: no price alerts in the emails we send", () => {
    assert.ok(privacy.includes("To send emails you asked for: sign-in links and password resets."));
    assert.ok(!/emails you asked for[^<]*price alert/i.test(privacy));
  });
  it("privacy: deal click IP sentence", () => {
    assert.ok(privacy.includes("SlabVault doesn&apos;t store your IP with deal clicks; our host&apos;s short-lived logs (1 hour) may include it."));
  });
  it("privacy + delete-account name want list, watchlist and sold-price entries in the shared pool", () => {
    for (const t of [privacy, read("app/delete-account/page.tsx")]) {
      assert.ok(/watchlist/.test(t) && /want list/.test(t) && /sold-price entries you added to the shared price pool/i.test(t));
    }
  });
  it("terms section 4 says price data comes from what users enter", () => {
    const terms = read("app/terms/page.tsx");
    assert.ok(terms.includes("Price data in SlabVault currently comes from what users enter"));
    assert.ok(terms.includes("PSA and eBay data will be added when available"));
  });
  it("terms, privacy and support (all LegalShell pages) carry the operator line, once", () => {
    assert.ok(read("app/legal-shell.tsx").includes("Operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company."));
    for (const f of ["app/terms/page.tsx", "app/privacy/page.tsx", "app/support/page.tsx"]) assert.ok(read(f).includes("<LegalShell"), f);
    assert.ok(!read("app/support/page.tsx").includes("Operated by Trever Guilbeau"), "support must not repeat the line LegalShell adds");
  });
});

describe("confidence labels list all four", () => {
  it("features, dashboard and FAQ copy name High, Medium, Low and None", () => {
    assert.ok(read("config/features.ts").includes("High, Medium, Low or None confidence label"));
    assert.ok(read("components/dashboard/DashboardShell.tsx").includes("(High, Medium, Low or None)"));
    const faq = read("components/home/Faq.tsx");
    assert.ok(faq.includes("High (${CONFIDENCE_BY_COLLECTORS.high} or more)") && faq.includes("Medium (") && faq.includes("or Low ("));
  });
});

describe("Courtyard 'Not accepting new cards' spacing", () => {
  it("keeps a space between the platform name and the reason in every row so copied/read text does not run together", () => {
    assert.ok(read("components/home/SellSection.tsx").includes('{" "}{o.unavailableReason ?? NOT_ACCEPTING_LABEL}'));
    assert.ok(read("components/calculator/PublicFeeCalculator.tsx").includes('{" "}{o.unavailableReason ?? NOT_ACCEPTING_LABEL}'));
    assert.ok(read("app/calculator/page.tsx").includes('<>{" "}<span className="text-sm text-slate-400">{fromSafe'));
  });
});

describe("Grade Check example", () => {
  it("Verdict label has the verdict text under it", () => {
    const g = read("components/home/GradeCheckPanel.tsx");
    assert.ok(g.includes(">Verdict</p>") && g.includes(">Grade it</p>"));
  });
});
