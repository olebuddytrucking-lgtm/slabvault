/**
 * Handler-level test of the real spreadsheet-import server action (app/actions/slabs.ts importCsvSlabs)
 * in demo mode (no Supabase env → in-memory store, demo user). Proves the server enforces:
 *   Free: 25 slabs total.   Collector Pro / Flipper: 500 rows per import.
 * Run with: npm run test:handler
 */
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

// Outside a Next request there is no cache store; stub next/cache so the action can finish.
mock.module("next/cache", { namedExports: { revalidatePath() {}, revalidateTag() {}, unstable_cache: (fn: unknown) => fn } });

for (const k of Object.keys(process.env)) if (k.includes("SUPABASE")) delete process.env[k];

const csvWith = (n: number, tag: string) =>
  "card_name,grader,grade,cert_number\n" + Array.from({ length: n }, (_, i) => `Card ${tag} ${i},PSA,10,${tag}${String(i).padStart(6, "0")}`).join("\n");

describe("importCsvSlabs server action enforces plan limits", async () => {
  const { importCsvSlabs } = await import("../app/actions/slabs");
  const { getSessionContext } = await import("../lib/data");
  const ctx = await getSessionContext();
  assert.ok(ctx.authenticated && ctx.store && ctx.userId, "demo session");
  const store = ctx.store!;
  const uid = ctx.userId!;
  const clear = async () => {
    for (const s of await store.listUserSlabs(uid)) await store.deleteUserSlab(uid, s.id);
  };

  it("Free: 26 rows into an empty portfolio is rejected; 25 is accepted; then 1 more is rejected", async () => {
    await store.setTier(uid, "free");
    await clear();
    const over = await importCsvSlabs({ csv: csvWith(26, "11"), defaultVault: "physical" });
    assert.equal(over.ok, false);
    assert.match(over.ok ? "" : over.error, /up to 25 slabs/);
    assert.equal((await store.listUserSlabs(uid)).length, 0);
    const ok = await importCsvSlabs({ csv: csvWith(25, "12"), defaultVault: "physical" });
    assert.equal(ok.ok, true, ok.ok ? "" : ok.error);
    assert.equal(ok.ok && ok.data.imported, 25);
    const one = await importCsvSlabs({ csv: csvWith(1, "13"), defaultVault: "physical" });
    assert.equal(one.ok, false);
    assert.equal((await store.listUserSlabs(uid)).length, 25);
  });

  for (const tier of ["pro", "flipper"] as const) {
    it(`${tier}: 501 rows → exactly 500 imported, the rest reported as skipped`, async () => {
      await store.setTier(uid, tier);
      await clear();
      const r = await importCsvSlabs({ csv: csvWith(501, tier === "pro" ? "21" : "31"), defaultVault: "physical" });
      assert.equal(r.ok, true, r.ok ? "" : r.error);
      assert.equal(r.ok && r.data.imported, 500);
      assert.ok(r.ok && r.data.skipped.some((s) => /first 500 rows/.test(s.reason)));
      assert.equal((await store.listUserSlabs(uid)).length, 500);
    });
  }
});
