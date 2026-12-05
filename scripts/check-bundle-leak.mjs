#!/usr/bin/env node
/**
 * Checks the browser bundle (.next/static) for buyback-and-vaults strings.
 *
 *   node scripts/check-bundle-leak.mjs off   build made with NEXT_PUBLIC_FEATURE_BUYBACK unset: none may be present (exit 1 if any)
 *   node scripts/check-bundle-leak.mjs on    build made with NEXT_PUBLIC_FEATURE_BUYBACK=true: they must be present (proves the feature still ships)
 *
 * Run through `npm run check:bundle-off` / `npm run check:bundle-on`, which build first.
 * The Courtyard buyback disclaimer in config/fees.ts is allowed and is not scanned for.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";

const mode = process.argv[2];
if (mode !== "off" && mode !== "on") {
  console.error("usage: check-bundle-leak.mjs off|on");
  process.exit(2);
}
const root = path.join(process.cwd(), ".next", "static");
if (!existsSync(root)) {
  console.error(`No ${root}. Build first.`);
  process.exit(2);
}

/** Strings that exist only because of the buyback-and-vaults work: location names and ids, form copy, plan copy, import errors, table names. */
export const FORBIDDEN = [
  "Power Packs", "Trove", "Stadium Vault", "The Collectibles",
  "power_packs", "stadium_vault", "the_collectibles", "stadiumvault", "gamestop",
  "Fees unknown, enter your own", "Other requires a custom name", "Custom name (required)", "e.g. LCS shop vault",
  "Held at PSA Vault or Fanatics Vault", "Held at PSA Vault? (optional)", "Held at Fanatics Vault", "Underlying vault",
  "Seller fee (%)", "Your seller fee percent", "Saved on this location for you only", "Fee math uses",
  "including Other", "All vault locations", "Location must be one of",
  "user_slab_custody", "user_custody_fee_overrides",
];

const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = path.join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|css|html|json|txt|map)$/.test(n)) files.push(p);
  }
})(root);
const text = files.map((f) => [f, readFileSync(f, "utf8")]);

let present = 0;
for (const s of FORBIDDEN) {
  const hits = text.filter(([, t]) => t.includes(s)).map(([f]) => path.relative(root, f));
  if (hits.length) present++;
  console.log(`${hits.length ? "FOUND  " : "absent "} ${s.padEnd(42)} ${hits.length} file(s)`);
}
console.log(`\n${files.length} client files scanned, ${present} of ${FORBIDDEN.length} strings present`);
if (mode === "off" && present > 0) {
  console.error("FAIL: buyback strings are in the client bundle while the flag is off.");
  process.exit(1);
}
if (mode === "on" && present < 10) {
  console.error("FAIL: with the flag on, the buyback strings should ship, but most are missing.");
  process.exit(1);
}
console.log(mode === "off" ? "PASS: none of the buyback strings are in the client bundle." : "PASS: the buyback feature ships when the flag is on.");
