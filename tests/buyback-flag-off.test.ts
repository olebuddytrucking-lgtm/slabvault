// With NEXT_PUBLIC_FEATURE_BUYBACK unset (the default) the buyback-and-vaults work must be invisible.
// tests/custody.test.ts covers the flag-ON behaviour and is run with the flag set (npm run test:buyback-on).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

delete process.env.NEXT_PUBLIC_FEATURE_BUYBACK;
(globalThis as { React?: unknown }).React = React; // components rely on the automatic JSX runtime under Next; tsx uses the classic one

const root = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const names = ["Power Packs", "Stadium Vault", "Trove", "The Collectibles"];

describe("buyback flag: default is OFF", () => {
  it("is off when unset, empty, or anything except the exact string true", async () => {
    const { buybackVaultsEnabled, BUYBACK_FLAG_NAME } = await import("../lib/feature-flags");
    assert.equal(BUYBACK_FLAG_NAME, "NEXT_PUBLIC_FEATURE_BUYBACK");
    assert.equal(buybackVaultsEnabled(), false);
    for (const v of ["", "false", "0", "1", "yes", "TRUE", "TRUE ", " True", "on"]) {
      process.env.NEXT_PUBLIC_FEATURE_BUYBACK = v;
      assert.equal(buybackVaultsEnabled(), false, `value ${JSON.stringify(v)}`);
    }
    process.env.NEXT_PUBLIC_FEATURE_BUYBACK = "true";
    assert.equal(buybackVaultsEnabled(), true);
    delete process.env.NEXT_PUBLIC_FEATURE_BUYBACK;
    assert.equal(buybackVaultsEnabled(), false);
  });
});

describe("buyback flag off: locations", () => {
  it("pickers offer only the original five vault locations", async () => {
    const { custodyPickerOrder } = await import("../lib/custody");
    assert.deepEqual([...custodyPickerOrder()].sort(), ["courtyard", "ebay_vault", "fanatics", "physical", "psa_vault"]);
  });
  it("rejects every extra location on the server path", async () => {
    const { isCustodyPlatform, validateCustodyInput, CustodyValidationError } = await import("../lib/custody");
    for (const platform of ["power_packs", "trove", "stadium_vault", "the_collectibles", "other"] as const) {
      assert.equal(isCustodyPlatform(platform), false, platform);
      assert.throws(() => validateCustodyInput({ platform, customName: "Shop" }), CustodyValidationError);
    }
    assert.equal(validateCustodyInput({ platform: "psa_vault" }).platform, "psa_vault");
  });
  it("CSV import only recognises the five vaults and says so the old way", async () => {
    const { validateRow } = await import("../lib/csv-import");
    const base = { cert: "12345678", grader: "PSA", grade: "10", title: "Card" } as Record<string, string>;
    for (const v of ["Power Packs", "trove", "Stadium Vault", "the_collectibles", "other"]) {
      const r = validateRow({ ...base, vault: v } as never, 2);
      assert.equal(r.ok, false, v);
      if (!r.ok) {
        const text = r.errors.join(" ");
        assert.match(text, /Vault must be one of psa_vault, courtyard, ebay_vault, fanatics, physical/);
        assert.doesNotMatch(text, /power_packs|trove|stadium|collectibles|Other/i);
      }
    }
  });
});

describe("buyback flag off: plan copy and caps", () => {
  it("keeps the 5-vault caps and wording", async () => {
    const { TIER_LIMITS, TIER_PRICING } = await import("../lib/constants");
    const { PLAN_FEATURES } = await import("../lib/plan-features");
    assert.equal(TIER_LIMITS.free.maxVaults, 2);
    assert.equal(TIER_LIMITS.pro.maxVaults, 5);
    assert.equal(TIER_LIMITS.flipper.maxVaults, 5);
    assert.ok(PLAN_FEATURES.pro.some((f) => f.text === "All 5 vault locations"));
    assert.ok(!PLAN_FEATURES.pro.some((f) => /Other/.test(f.text)));
    assert.doesNotMatch(TIER_PRICING.pro.blurb, /Other|vault locations/);
    assert.equal(TIER_PRICING.pro.price, "$14.99/mo");
    assert.equal(TIER_PRICING.flipper.price, "$49/mo");
  });
});

describe("buyback flag off: public calculator", () => {
  it("renders with no extra location, underlying-vault picker or fee-entry form", async () => {
    const { PublicFeeCalculator } = await import("../components/calculator/PublicFeeCalculator");
    const { DEFAULT_FEE_RULES } = await import("../lib/constants");
    const html = renderToStaticMarkup(createElement(PublicFeeCalculator, { feeRules: DEFAULT_FEE_RULES }));
    for (const n of names) assert.ok(!html.includes(n), `calculator shows ${n}`);
    assert.doesNotMatch(html, /Underlying vault|Fees unknown|Instant buyback|Other</);
    assert.ok(html.includes("PSA Vault") && html.includes("Fanatics Collect") && html.includes("Your safe"));
    assert.equal((html.match(/<option/g) ?? []).length, 5);
  });
});

describe("buyback flag off: nothing else mentions it", () => {
  const walk = (dir: string): string[] =>
    readdirSync(path.join(root, dir)).flatMap((f) => {
      const rel = `${dir}/${f}`;
      return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
    });
  const allowed = new Set(["lib/custody.ts", "lib/custody-extra.ts", "lib/services/custody-exit.ts", "components/dashboard/LocationPicker.tsx", "components/dashboard/LocationPickerExtras.tsx", "components/dashboard/FeeOverrideFields.tsx", "lib/feature-flags.ts"]);
  it("the extra location names live only in the gated custody modules", () => {
    const files = [...walk("app"), ...walk("components"), ...walk("lib"), ...walk("config")].filter((f) => /\.(tsx?|json|md)$/.test(f) && !allowed.has(f));
    for (const f of files) {
      const src = read(f);
      for (const n of names) assert.ok(!src.includes(n), `${f} mentions ${n}`);
    }
  });
  it("no page, route or nav item for it exists", () => {
    const files = walk("app").map((f) => f.toLowerCase());
    assert.ok(!files.some((f) => /buyback|custody|vault-?location/.test(f)), "found an app route for buyback or custody");
    const nav = read("components/dashboard/DashboardShell.tsx") + read("components/home/Home.tsx") + read("components/home/Pricing.tsx");
    assert.doesNotMatch(nav, /buyback/i);
    assert.doesNotMatch(read("lib/calculator-faq.ts") + read("app/terms/page.tsx") + read("components/home/Faq.tsx"), /Power Packs|Stadium Vault|Trove|The Collectibles|custody location/i);
  });
});

describe("buyback flag off: no database access to the migration 013 tables", () => {
  for (const file of ["lib/data/supabase-store.ts", "lib/data/memory-store.ts"]) {
    it(`${file} returns unavailable before touching custody storage`, () => {
      const src = read(file);
      for (const fn of ["listSlabCustody", "upsertSlabCustody", "listFeeOverrides", "upsertFeeOverride"]) {
        const m = new RegExp(`async ${fn}\\([^)]*\\) \\{\\n\\s*if \\(!buybackVaultsEnabled\\(\\)\\) return \\{ available: false`).exec(src);
        assert.ok(m, `${file} ${fn} is not guarded`);
      }
    });
  }
  it("fee-override saves are ignored by updateSlab", () => {
    assert.ok(read("app/actions/slabs.ts").includes("parsed.data.feeOverride && custody && buybackVaultsEnabled()"));
  });
  it("migration 013 is not run by the build", () => {
    const pkg = JSON.parse(read("package.json"));
    assert.ok(!/013|migrat|supabase db/i.test(pkg.scripts.build));
    assert.ok(!/013|migrat/i.test(read("vercel.json")));
  });
});
