// NEXT_PUBLIC_ flags ship in the browser code. These guards keep the buyback-and-vaults code out of the client bundle
// while the flag is off. The real proof is `npm run check:bundle-off` (builds with the flag unset, then scans .next/static
// with scripts/check-bundle-leak.mjs) and `npm run check:bundle-on`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const walk = (d: string): string[] => readdirSync(path.join(root, d)).flatMap((n) => {
  const rel = `${d}/${n}`;
  return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
});
const FLAG = 'process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true"';
// Server-only callers may use the function; everything the browser can import must use the literal expression the bundler can fold.
const SERVER_ONLY = new Set(["lib/feature-flags.ts", "app/actions/slabs.ts", "lib/data/supabase-store.ts", "lib/data/memory-store.ts"]);

describe("buyback flag is a build-time constant in the browser bundle", () => {
  it("next.config.ts inlines it as exactly the string true or false", () => {
    const cfg = read("next.config.ts");
    assert.match(cfg, /NEXT_PUBLIC_FEATURE_BUYBACK: process\.env\.NEXT_PUBLIC_FEATURE_BUYBACK === "true" \? "true" : "false"/);
  });
  it("browser-reachable code uses the literal flag expression, never the function call the bundler can't fold", () => {
    const files = [...walk("components"), ...walk("lib"), ...walk("config"), "app/layout.tsx"].filter((f) => /\.tsx?$/.test(f) && !SERVER_ONLY.has(f));
    for (const f of files) assert.ok(!/buybackVaultsEnabled\(\)/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), `${f} calls buybackVaultsEnabled()`);
  });
  it("the extra-location modules are imported, and used, only behind the flag", () => {
    const importers = [...walk("app"), ...walk("components"), ...walk("lib")].filter((f) => /\.tsx?$/.test(f) && /from "@\/lib\/custody-extra"/.test(read(f)));
    assert.deepEqual(importers.sort(), ["lib/csv-import.ts", "lib/custody.ts"]);
    assert.ok(read("components/dashboard/LocationPicker.tsx").includes(`{${FLAG} && <LocationPickerExtras`));
    assert.ok(read("components/dashboard/SlabDetailDrawer.tsx").includes(`{${FLAG} && (v.feesKnown === false`));
    assert.ok(read("lib/custody.ts").includes(`export const FEES_UNKNOWN_LABEL = ${FLAG} ?`));
    assert.ok(read("lib/custody.ts").includes(`CUSTODY_LABELS = (${FLAG} ?`));
  });
  it("the bundle scanner covers the location names, form copy and table names", () => {
    const s = read("scripts/check-bundle-leak.mjs");
    for (const n of ["Power Packs", "Trove", "Stadium Vault", "The Collectibles", "power_packs", "Fees unknown, enter your own", "Seller fee (%)", "user_slab_custody"]) assert.ok(s.includes(`"${n}"`), n);
    assert.match(read("package.json"), /"check:bundle-off": "NEXT_PUBLIC_FEATURE_BUYBACK= next build && node scripts\/check-bundle-leak\.mjs off"/);
    assert.match(read("package.json"), /"check:bundle-on": "NEXT_PUBLIC_FEATURE_BUYBACK=true next build && node scripts\/check-bundle-leak\.mjs on"/);
  });
  it("the Courtyard buyback disclaimer stays", () => {
    assert.ok(read("config/fees.ts").includes("Courtyard's instant buyback is a separate offer and is not included here."));
  });
});
