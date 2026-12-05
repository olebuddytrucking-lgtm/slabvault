import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { COMMON_DEALER_RANGE, LEGACY_DISCLAIMER, LOWBALL_FLOOR_PCT } from "../config/legacy";
import { canEditBinder, canEditSlab, isTwaBlockedLegacyPath, legacyAccessMode } from "../lib/legacy/access";
import { buildHeirGuide, LOWBALL_TIPS, UNSURE_OFFER_TEXT, type GuideSlabInput } from "../lib/legacy/guide";
import { MASKED_TEXT } from "../lib/legacy/secret-scan";
import type { LegacyEntry, LegacyHeir } from "../lib/legacy/types";
import { findOptimalExitVault } from "../lib/services/fee-engine";
import { DEFAULT_FEE_RULES, TIER_LIMITS } from "../lib/constants";

const U = "00000000-0000-4000-8000-000000000001";
const slab = (id: string, over: Partial<GuideSlabInput> = {}): GuideSlabInput => ({
  id,
  title: `Card ${id}`,
  cert_number: `1000000${id}`,
  vault_location: "physical",
  spec: { grader: "PSA", grade: 10 },
  valuation: { grossValue: 1000, valueSource: "sales" },
  pricing: { basis: "sales", confidence: "high", n: 8 },
  ...over,
});
const entry = (slabId: string, over: Partial<LegacyEntry> = {}): LegacyEntry => ({
  id: `e-${slabId}`,
  user_id: U,
  user_slab_id: slabId,
  heir_id: null,
  decision: "undecided",
  personal_note: null,
  note_private: false,
  account_email: null,
  safe_location: null,
  safe_location_private: true,
  is_private: false,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  ...over,
});
const maria: LegacyHeir = { id: "h1", user_id: U, first_name: "Maria", relationship: "Daughter", email: "maria@example.com", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
const jake: LegacyHeir = { id: "h2", user_id: U, first_name: "Jake", relationship: "Son", email: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };

describe("Heir Guide: sell guidance", () => {
  it("uses findOptimalExitVault for the net and puts the fair-offer line next to it", () => {
    const s = slab("1");
    const g = buildHeirGuide({ slabs: [s], heirs: [], entries: [entry("1", { decision: "sell" })], settings: null, mode: "full" });
    const exit = findOptimalExitVault(1000, "physical");
    const sell = g.toSell[0]!.sell!;
    assert.equal(sell.bestVault, exit.best.vaultCode);
    assert.equal(sell.net, exit.best.netAfterTransfer);
    assert.equal(sell.label, "Rough guide, not an appraisal.");
    assert.equal(sell.offer.kind, "numbers");
    // Fixture: $1,000 in the home safe → Fanatics Collect 6% − ~$12 insured shipping = $928 (PSA Vault is now 10% at $1,000: $888).
    // Courtyard (0% fee, $988) is not accepting new cards, so it is never the "best place" for a slab elsewhere.
    assert.equal(sell.bestLabel, "Fanatics Collect");
    assert.equal(sell.offer.text, "Selling it yourself on Fanatics Collect nets about $928. A dealer offer of $750–$900 is fair for a fast sale; under $700 is likely a lowball.");
    if (sell.offer.kind === "numbers") {
      assert.equal(sell.offer.dealerLow, Math.round(1000 * COMMON_DEALER_RANGE[0]));
      assert.equal(sell.offer.dealerHigh, Math.round(1000 * COMMON_DEALER_RANGE[1]));
      assert.equal(sell.offer.lowballUnder, Math.round(1000 * LOWBALL_FLOOR_PCT));
    }
    assert.match(sell.moveWarning ?? "", /ship it insured to Fanatics Collect/);
  });

  it("matches the dashboard's exit math for several values and vaults", () => {
    for (const [v, vault] of [[250, "psa_vault"], [1800, "psa_vault"], [600, "ebay_vault"], [4200, "fanatics"], [90, "courtyard"]] as const) {
      const g = buildHeirGuide({ slabs: [slab("x", { vault_location: vault, valuation: { grossValue: v, valueSource: "sales" } })], heirs: [], entries: [entry("x", { decision: "sell" })], settings: null, mode: "full" });
      assert.equal(g.toSell[0]!.sell!.net, findOptimalExitVault(v, vault).best.netAfterTransfer);
    }
  });

  it("warns about the PSA withdrawal fee (table + early fee, with the after-90-days amount) when the best place is elsewhere", () => {
    // Make Fanatics free so a $1,000 slab at PSA is best moved there (rules passed in, config untouched).
    const rules = DEFAULT_FEE_RULES.map((r) => (r.vault_code === "fanatics" ? { ...r, seller_fee_pct: 0, high_value_threshold: null, high_value_fee_pct: null } : r));
    const g = buildHeirGuide({ slabs: [slab("p", { vault_location: "psa_vault", valuation: { grossValue: 1000, valueSource: "sales" } })], heirs: [], entries: [entry("p", { decision: "sell" })], settings: null, mode: "full", feeRules: rules });
    const s = g.toSell[0]!.sell!;
    assert.equal(s.bestVault, "fanatics");
    assert.match(s.moveWarning ?? "", /PSA Vault charges \$29\.98: \$24\.99 insured shipping, published by PSA, plus \$4\.99 if it was vaulted under 90 days ago; \$24\.99 after that/);
    assert.doesNotMatch(s.moveWarning ?? "", /charges \$5\b/);
  });

  it("no dollar figures when confidence is low or the value isn't from sales", () => {
    for (const p of [{ basis: "sales", confidence: "low", n: 1 }, { basis: "your_value", confidence: "none", n: 0 }, { basis: "cost_basis", confidence: "none", n: 0 }] as const) {
      const g = buildHeirGuide({ slabs: [slab("l", { pricing: p })], heirs: [], entries: [entry("l", { decision: "sell" })], settings: null, mode: "full" });
      const s = g.toSell[0]!.sell!;
      assert.equal(s.offer.kind, "unsure");
      assert.equal(s.offer.text, UNSURE_OFFER_TEXT);
      assert.equal(s.net, null);
      assert.doesNotMatch(s.offer.text, /\$/);
    }
    const moved = buildHeirGuide({ slabs: [slab("m", { vault_location: "ebay_vault", valuation: { grossValue: 581, valueSource: "sales" }, pricing: { basis: "sales", confidence: "low", n: 2 } })], heirs: [], entries: [entry("m", { decision: "sell" })], settings: null, mode: "full" });
    const mw = moved.toSell[0]!.sell!.moveWarning;
    if (mw) assert.doesNotMatch(mw, /already counted in the net/);
    const none = buildHeirGuide({ slabs: [slab("n", { pricing: null, valuation: { grossValue: 500, valueSource: "my_value" } })], heirs: [], entries: [entry("n", { decision: "sell" })], settings: null, mode: "full" });
    assert.equal(none.toSell[0]!.sell!.offer.kind, "unsure");
  });

  it("Keep slabs get no sell guidance", () => {
    const g = buildHeirGuide({ slabs: [slab("k")], heirs: [], entries: [entry("k", { decision: "keep" })], settings: null, mode: "full" });
    assert.equal(g.toSell.length, 0);
    assert.equal(g.slabs[0]!.sell, null);
  });
});

describe("Heir Guide: contents", () => {
  const slabs = [slab("1"), slab("2", { vault_location: "psa_vault", valuation: { grossValue: 400, valueSource: "sales" } }), slab("3"), slab("4")];
  const entries = [
    entry("1", { heir_id: "h1", decision: "keep", personal_note: "Dad pulled this with me in 1999", safe_location: "second shelf, blue folder" }),
    entry("2", { heir_id: "h2", decision: "sell", account_email: "dad@example.com", note_private: true, personal_note: "Only for me" }),
    entry("3", { is_private: true, decision: "keep" }),
  ];
  const settings = { user_id: U, display_name: null, family_instructions: "Start with the blue binder.", attorney_name: "Jane Smith", attorney_contact: "602-555-0199", updated_at: "" };

  it("owner guide: totals, by-heir, by-location, private items marked not hidden", () => {
    const g = buildHeirGuide({ slabs, heirs: [maria, jake], entries, settings, mode: "full" });
    assert.equal(g.totals.count, 4);
    assert.equal(g.totals.value, 3400);
    assert.equal(g.totals.keep, 2);
    assert.equal(g.totals.sell, 1);
    assert.equal(g.byHeir.find((h) => h.heirId === "h1")!.total, 1000);
    assert.equal(g.byHeir.find((h) => h.heirId === null)!.slabs.length, 2);
    const home = g.byLocation.find((l) => l.vault === "physical")!;
    assert.equal(home.label, "Home safe");
    assert.equal(g.slabs.find((s) => s.id === "1")!.safeLocation, "second shelf, blue folder");
    assert.equal(g.slabs.find((s) => s.id === "1")!.safeLocationPrivate, true);
    assert.equal(g.slabs.find((s) => s.id === "3")!.isPrivate, true);
    assert.equal(g.byLocation.find((l) => l.vault === "psa_vault")!.accountEmails[0], "dad@example.com");
    assert.equal(g.instructions, "Start with the blue binder.");
    assert.deepEqual(g.attorney, { name: "Jane Smith", contact: "602-555-0199" });
  });

  it("contact audience (Phase 2 preview) leaves out private slabs, private notes and the private safe location; never heir emails", () => {
    const g = buildHeirGuide({ slabs, heirs: [maria, jake], entries, settings, mode: "full", audience: "contact" });
    assert.equal(g.slabs.some((s) => s.id === "3"), false);
    assert.equal(g.slabs.find((s) => s.id === "2")!.note, null);
    assert.equal(g.slabs.find((s) => s.id === "1")!.safeLocation, null);
    assert.doesNotMatch(JSON.stringify(g), /maria@example\.com/);
  });

  it("free preview shows only the planned slabs (≤ 3)", () => {
    const g = buildHeirGuide({ slabs, heirs: [maria, jake], entries, settings, mode: "preview" });
    assert.equal(g.preview, true);
    assert.equal(g.slabs.length, 3);
    assert.equal(g.unplannedCount, 1);
  });

  it("lapsed plan: everything shown, read-only", () => {
    const many = [1, 2, 3, 4, 5].map((n) => entry(String(n)));
    const all = [1, 2, 3, 4, 5].map((n) => slab(String(n)));
    const g = buildHeirGuide({ slabs: all, heirs: [], entries: many, settings: null, mode: "lapsed" });
    assert.equal(g.readOnly, true);
    assert.equal(g.slabs.length, 5);
  });

  it("masks anything that looks like a secret at render time", () => {
    const g = buildHeirGuide({ slabs: [slab("m")], heirs: [], entries: [entry("m", { personal_note: "PIN 4821", safe_location: "safe 12-34-56", safe_location_private: false })], settings: { ...settings, family_instructions: "password: hunter2" }, mode: "full" });
    assert.equal(g.slabs[0]!.note, MASKED_TEXT);
    assert.equal(g.slabs[0]!.safeLocation, MASKED_TEXT);
    assert.equal(g.instructions, MASKED_TEXT);
  });

  it("has the disclaimer and the lowball tips", () => {
    assert.equal(LEGACY_DISCLAIMER, "Values are estimates, not an appraisal. This is not legal, tax or financial advice. Talk to an estate attorney.");
    for (const t of ["one lot", "2–3 offers", "cert number", "one at a time", "cash"]) assert.ok(LOWBALL_TIPS.some((x) => x.includes(t)), t);
    const view = readFileSync(new URL("../components/legacy/HeirGuideView.tsx", import.meta.url), "utf8");
    assert.ok((view.match(/<Disclaimer \/>/g) ?? []).length >= 2, "disclaimer at top and bottom");
  });

  it("never uses 'when you die' style wording in Legacy UI", () => {
    for (const f of ["components/legacy/HeirGuideView.tsx", "components/legacy/BinderView.tsx", "components/legacy/LegacyFrame.tsx", "components/legacy/ui.tsx", "lib/legacy/guide.ts", "config/legacy.ts"]) {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      assert.doesNotMatch(src, /when you die|\bdeath\b|deceased|\bdies\b|passed away/i, f);
    }
  });
});

describe("Legacy access and tiers", () => {
  it("tier keys: free = 3-slab preview, paid = full", () => {
    assert.equal(TIER_LIMITS.free.legacy, "preview");
    assert.equal(TIER_LIMITS.free.legacyPreviewSlabs, 3);
    assert.equal(TIER_LIMITS.pro.legacy, "full");
    assert.equal(TIER_LIMITS.flipper.legacy, "full");
  });
  it("mode by tier and planned count", () => {
    assert.equal(legacyAccessMode("pro", 40), "full");
    assert.equal(legacyAccessMode("flipper", 0), "full");
    assert.equal(legacyAccessMode("free", 0), "preview");
    assert.equal(legacyAccessMode("free", 3), "preview");
    assert.equal(legacyAccessMode("free", 4), "lapsed");
  });
  it("free can plan any 3 slabs, not a 4th; lapsed is read-only", () => {
    const two = new Set(["a", "b"]);
    const three = new Set(["a", "b", "c"]);
    assert.equal(canEditSlab("preview", two, "z"), true);
    assert.equal(canEditSlab("preview", three, "z"), false);
    assert.equal(canEditSlab("preview", three, "a"), true);
    assert.equal(canEditSlab("full", three, "z"), true);
    assert.equal(canEditSlab("lapsed", three, "a"), false);
    assert.equal(canEditBinder("lapsed"), false);
    assert.equal(canEditBinder("preview"), true);
  });
  it("Play: Legacy app pages blocked, future public contact pages exempt, other pages untouched", () => {
    for (const p of ["/legacy", "/legacy/", "/legacy/guide", "/legacy/split", "/legacy/contact"]) assert.equal(isTwaBlockedLegacyPath(p), true, p);
    for (const p of ["/legacy/view/abc", "/legacy/here", "/legacy/confirm", "/legacy/decline", "/legacy/request-link", "/", "/settings", "/privacy", "/legacyx"]) assert.equal(isTwaBlockedLegacyPath(p), false, p);
  });
});

describe("Legacy wiring", () => {
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  it("middleware redirects Play sessions away from Legacy pages", () => {
    assert.match(read("middleware.ts"), /isTwaBlockedLegacyPath\(request\.nextUrl\.pathname\)/);
  });
  it("dashboard hides the Legacy tab in Play and when the switch is off", () => {
    assert.match(read("components/dashboard/DashboardShell.tsx"), /legacyEnabled && !twaSession/);
    assert.match(read("app/page.tsx"), /legacyEnabled=\{isLegacyModeEnabled\(\) && !twa\}/);
  });
  it("every Legacy server action checks the switch and Play before writing", () => {
    const src = read("app/actions/legacy.ts");
    assert.match(src, /if \(!isLegacyModeEnabled\(\)\) throw/);
    assert.match(src, /if \(await isTwaFromCookies\(\)\) throw/);
    // All six actions run guard() first, then a server rule (lib/legacy/service.ts) that does the writing.
    assert.match(src, /const res = await rule\(await guard\(\)\)/);
    const svc = read("lib/legacy/service.ts");
    const writes = svc.match(/await ctx\.legacy\.(upsertEntry|insertHeir|updateHeir|deleteHeir|upsertSettings)\(/g) ?? [];
    assert.ok(writes.length >= 5);
    assert.doesNotMatch((src + svc).replace(/\/\/.*$/gm, ""), /save anyway/i);
  });
  it("pages 404 when the switch is off and send Play home", () => {
    const src = read("lib/legacy/load.ts");
    assert.match(src, /if \(!isLegacyModeEnabled\(\)\) notFound\(\)/);
    assert.match(src, /if \(await isTwaServer\(\)\) redirect\("\/"\)/);
  });
  it("account deletion covers the Legacy tables; nothing else deletes them", () => {
    assert.match(read("lib/services/account-deletion.ts"), /legacy_slab_entries", "legacy_heirs", "legacy_settings"/);
    assert.doesNotMatch(read("app/api/webhooks/stripe/route.ts"), /legacy_/);
  });
  it("migration 011 is add-only", () => {
    const sql = read("supabase/migrations/011_legacy_mode.sql").replace(/--.*$/gm, "");
    assert.doesNotMatch(sql, /\bdrop\b/i);
    assert.doesNotMatch(sql, /\btruncate\b/i);
    const alters = sql.match(/alter table[^;]+;/gi) ?? [];
    assert.ok(alters.every((a) => /legacy_\w+\s+enable row level security/i.test(a)), alters.join("\n"));
  });
});
