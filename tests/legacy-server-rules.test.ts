// Server-side enforcement of Legacy Mode rules (Trever's review, Dec 2 2026, items 3 and 4).
// These call the same rule functions the server actions use, with crafted input, as a
// direct API call from a modified client would. Nothing here goes through the UI.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { LEGACY_PREVIEW_SLABS, SECRET_BLOCKED_MESSAGE } from "../config/legacy";
import {
  addHeirRule,
  clearEntryRule,
  removeHeirRule,
  saveEntryRule,
  saveInstructionsRule,
  updateHeirRule,
  type LegacyWriteContext,
} from "../lib/legacy/service";
import { MemoryLegacyStore, resetMemoryLegacyStore, SupabaseLegacyStore, type LegacyStore } from "../lib/legacy/store-core";
import type { Tier } from "../types/database";

const U = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const slab = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SLABS = Array.from({ length: 8 }, (_, i) => slab(i + 1));
const S = (i: number) => SLABS[i]!;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function ctxFor(tier: Tier, legacy: LegacyStore = new MemoryLegacyStore(), userId = U, owned = SLABS): LegacyWriteContext {
  return { userId, tier, legacy, ownedSlabIds: async () => owned };
}
const entry = (slabId: string, extra: Record<string, unknown> = {}) => ({ slabId, decision: "keep" as const, ...extra });
const count = async (ctx: LegacyWriteContext) => (await ctx.legacy.load(ctx.userId)).entries.length;

/** A store that fails the test if the rules touch storage at all. */
const untouchable: LegacyStore = new Proxy({} as LegacyStore, {
  get: (_t, p) => (p === "mode" ? "memory" : () => { throw new Error(`store.${String(p)} must not be called`); }),
});

beforeEach(() => resetMemoryLegacyStore());

describe("Free 3-slab Legacy limit is enforced on the server", () => {
  it("Free: slabs 1-3 save, a 4th posted directly is refused and nothing is written", async () => {
    const ctx = ctxFor("free");
    for (let i = 0; i < LEGACY_PREVIEW_SLABS; i++) assert.equal((await saveEntryRule(ctx, entry(S(i)))).ok, true, `slab ${i + 1}`);
    const r = await saveEntryRule(ctx, entry(S(3)));
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /3/);
    assert.equal(await count(ctx), 3);
  });
  it("Free: the 3 existing plans stay editable after the cap", async () => {
    const ctx = ctxFor("free");
    for (let i = 0; i < 3; i++) await saveEntryRule(ctx, entry(S(i)));
    const r = await saveEntryRule(ctx, entry(S(1), { decision: "sell" }));
    assert.equal(r.ok, true);
    assert.equal(r.ok && r.data.decision, "sell");
    assert.equal(await count(ctx), 3);
  });
  it("Free: clearing one frees a spot for another", async () => {
    const ctx = ctxFor("free");
    for (let i = 0; i < 3; i++) await saveEntryRule(ctx, entry(S(i)));
    assert.equal((await clearEntryRule(ctx, S(0))).ok, true);
    assert.equal((await saveEntryRule(ctx, entry(S(5)))).ok, true);
    assert.equal(await count(ctx), 3);
  });
  it("Free: 5 saves fired at the same moment still leave at most 3 plans", async () => {
    const ctx = ctxFor("free");
    const results = await Promise.all(SLABS.slice(0, 5).map((s) => saveEntryRule(ctx, entry(s))));
    const n = await count(ctx);
    assert.ok(n <= 3, `got ${n}`);
    assert.equal(results.filter((r) => r.ok).length, n);
  });
  it("Free with 1 plan: 4 more racing saves leave at most 3, oldest kept", async () => {
    const ctx = ctxFor("free");
    await saveEntryRule(ctx, entry(S(0)));
    await sleep(2);
    await Promise.all(SLABS.slice(1, 5).map((s) => saveEntryRule(ctx, entry(s))));
    assert.ok((await count(ctx)) <= 3);
    assert.ok((await ctx.legacy.load(U)).entries.some((e) => e.user_slab_id === S(0)), "the older plan is kept");
  });
  it("Pro and Flipper: no 3-slab cap", async () => {
    for (const tier of ["pro", "flipper"] as const) {
      resetMemoryLegacyStore();
      const ctx = ctxFor(tier);
      for (const s of SLABS) assert.equal((await saveEntryRule(ctx, entry(s))).ok, true);
      assert.equal(await count(ctx), SLABS.length);
    }
  });
  it("Lapsed (free with more than 3 plans): read-only, nothing removed", async () => {
    const pro = ctxFor("pro");
    for (const s of SLABS.slice(0, 5)) await saveEntryRule(pro, entry(s));
    const h = await addHeirRule(pro, { firstName: "Maria", relationship: "Daughter" });
    assert.ok(h.ok);
    const free = ctxFor("free");
    assert.equal((await saveEntryRule(free, entry(S(0), { decision: "sell" }))).ok, false);
    assert.equal((await saveEntryRule(free, entry(S(6)))).ok, false);
    assert.equal((await clearEntryRule(free, S(0))).ok, false);
    assert.equal((await addHeirRule(free, { firstName: "Jake", relationship: "Son" })).ok, false);
    assert.equal((await updateHeirRule(free, h.ok ? h.data.id : "", { firstName: "M", relationship: "D" })).ok, false);
    assert.equal((await removeHeirRule(free, h.ok ? h.data.id : "")).ok, false);
    assert.equal((await saveInstructionsRule(free, { familyInstructions: "Call Maria first." })).ok, false);
    const rows = await free.legacy.load(U);
    assert.equal(rows.entries.length, 5);
    assert.equal(rows.heirs.length, 1);
    assert.ok(rows.entries.every((e) => e.decision === "keep"));
  });
  it("a slab the user doesn't own, or someone else's heir, is refused", async () => {
    const ctx = ctxFor("pro", new MemoryLegacyStore(), U, SLABS.slice(0, 2));
    assert.equal((await saveEntryRule(ctx, entry(S(5)))).ok, false);
    const other = ctxFor("pro", new MemoryLegacyStore(), OTHER);
    const theirs = await addHeirRule(other, { firstName: "Eve", relationship: "Friend" });
    assert.ok(theirs.ok);
    assert.equal((await saveEntryRule(ctx, entry(S(0), { heirId: theirs.ok ? theirs.data.id : null }))).ok, false);
    assert.equal((await updateHeirRule(ctx, theirs.ok ? theirs.data.id : "", { firstName: "X", relationship: "Y" })).ok, false);
    assert.equal((await removeHeirRule(ctx, theirs.ok ? theirs.data.id : "")).ok, false);
    assert.equal((await other.legacy.load(OTHER)).heirs.length, 1);
  });
  it("junk input posted directly is rejected by validation", async () => {
    const ctx = ctxFor("pro");
    for (const bad of [null, {}, { slabId: "not-a-uuid", decision: "keep" }, { slabId: S(0), decision: "give-away" }, entry(S(0), { personalNote: "x".repeat(501) }), entry(S(0), { accountEmail: "dad@example.com hunter2" })]) {
      assert.equal((await saveEntryRule(ctx, bad)).ok, false, JSON.stringify(bad)?.slice(0, 60));
    }
    assert.equal(await count(ctx), 0);
  });
});

const SECRETS: [string, string][] = [
  ["password", "Courtyard password: Hunter22!"],
  ["PIN", "PIN 4821"],
  ["safe combination", "safe combo is 32-14-7"],
  ["dial combination", "L 32 R 14 L 7"],
  ["2FA recovery code", "recovery code: 7HXK-29QP-MM4R"],
  ["seed phrase", "abandon ability able about above absent absorb abstract absurd abuse access accident"],
  ["card number", "4111 1111 1111 1111"],
  ["SSN", "SSN 123-45-6789"],
];

describe("password / PIN / combination check is enforced on the server", () => {
  for (const [what, text] of SECRETS) {
    it(`blocks a ${what} posted directly, in every free-text field, for every plan`, async () => {
      for (const tier of ["free", "pro"] as const) {
        resetMemoryLegacyStore();
        const ctx = ctxFor(tier);
        for (const field of ["personalNote", "safeLocation"]) {
          const r = await saveEntryRule(ctx, entry(S(0), { [field]: text }));
          assert.equal(r.ok, false, `${tier} ${field}`);
          assert.equal(!r.ok && r.error, SECRET_BLOCKED_MESSAGE);
          assert.equal(!r.ok && "field" in r && r.field, field);
        }
        for (const field of ["familyInstructions", "attorneyName", "attorneyContact"]) {
          assert.equal((await saveInstructionsRule(ctx, { [field]: text })).ok, false, `${tier} ${field}`);
        }
        for (const field of ["firstName", "relationship"]) {
          const heir = { firstName: "Maria", relationship: "Daughter", [field]: text };
          assert.equal((await addHeirRule(ctx, heir)).ok, false, `${tier} heir ${field}`);
        }
        const rows = await ctx.legacy.load(U);
        assert.equal(rows.entries.length + rows.heirs.length, 0);
        assert.equal(rows.settings, null);
      }
    });
  }
  it("the check runs before storage is touched (no save-anyway path)", async () => {
    const ctx = ctxFor("pro", untouchable);
    assert.equal((await saveEntryRule(ctx, { ...entry(S(0)), safeLocation: "PIN 4821", saveAnyway: true, force: true })).ok, false);
    assert.equal((await saveInstructionsRule(ctx, { familyInstructions: "password: Hunter22!" })).ok, false);
    assert.equal((await addHeirRule(ctx, { firstName: "Maria", relationship: "PIN 4821" })).ok, false);
    assert.equal((await updateHeirRule(ctx, slab(9), { firstName: "Maria", relationship: "PIN 4821" })).ok, false);
  });
  it("hiding a secret inside an edit of an existing plan is also blocked, and the old text stays", async () => {
    const ctx = ctxFor("pro");
    await saveEntryRule(ctx, entry(S(0), { safeLocation: "second shelf, blue folder" }));
    assert.equal((await saveEntryRule(ctx, entry(S(0), { safeLocation: "second shelf, combo 32-14-7" }))).ok, false);
    assert.equal((await ctx.legacy.load(U)).entries[0]!.safe_location, "second shelf, blue folder");
  });
  it("ordinary family text still saves", async () => {
    const ctx = ctxFor("pro");
    const r = await saveEntryRule(ctx, entry(S(0), { personalNote: "Grandpa's first Jordan, keep it in the family.", safeLocation: "second shelf, blue folder", accountEmail: "dad@example.com" }));
    assert.equal(r.ok, true);
  });
});

describe("updated_at is set by the app on every edit (no trigger)", () => {
  it("memory store: entry, heir and settings edits move updated_at forward", async () => {
    const ctx = ctxFor("pro");
    const a = await saveEntryRule(ctx, entry(S(0)));
    const h = await addHeirRule(ctx, { firstName: "Maria", relationship: "Daughter" });
    await saveInstructionsRule(ctx, { familyInstructions: "Call Maria first." });
    assert.ok(a.ok && h.ok);
    const before = await ctx.legacy.load(U);
    assert.ok(before.heirs[0]!.updated_at);
    await sleep(5);
    await saveEntryRule(ctx, entry(S(0), { decision: "sell", heirId: h.ok ? h.data.id : null }));
    await updateHeirRule(ctx, h.ok ? h.data.id : "", { firstName: "Maria", relationship: "Granddaughter" });
    await saveInstructionsRule(ctx, { familyInstructions: "Call Maria first, then Jake." });
    const mid = await ctx.legacy.load(U);
    assert.ok(mid.entries[0]!.updated_at > before.entries[0]!.updated_at, "entry");
    assert.ok(mid.heirs[0]!.updated_at > before.heirs[0]!.updated_at, "heir");
    assert.ok(mid.settings!.updated_at > before.settings!.updated_at, "settings");
    await sleep(5);
    await removeHeirRule(ctx, h.ok ? h.data.id : "");
    const after = await ctx.legacy.load(U);
    assert.equal(after.entries[0]!.heir_id, null);
    assert.ok(after.entries[0]!.updated_at > mid.entries[0]!.updated_at, "unassigned entry");
  });

  it("Supabase store: every insert/update/upsert sends updated_at; all writes use the server client and filter by user", async () => {
    type Call = { client: "reader" | "writer"; table: string; op: string; payload?: Record<string, unknown>; filters: [string, unknown][] };
    const calls: Call[] = [];
    const fake = (client: Call["client"]) => ({
      from(table: string) {
        const call: Call = { client, table, op: "select", filters: [] };
        calls.push(call);
        const q: Record<string, unknown> = {};
        const chain = () => q;
        Object.assign(q, {
          select: chain,
          order: chain,
          eq: (k: string, v: unknown) => (call.filters.push([k, v]), q),
          insert: (p: Record<string, unknown>) => ((call.op = "insert"), (call.payload = p), q),
          update: (p: Record<string, unknown>) => ((call.op = "update"), (call.payload = p), q),
          upsert: (p: Record<string, unknown>) => ((call.op = "upsert"), (call.payload = p), q),
          delete: () => ((call.op = "delete"), q),
          single: async () => ({ data: { id: "x", user_id: U }, error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
          then: (res: (v: unknown) => void) => res({ data: [{ id: "x" }], error: null }),
        });
        return q;
      },
    });
    const store = new SupabaseLegacyStore(fake("reader") as never, fake("writer") as never);
    const input = { heir_id: null, decision: "keep" as const, personal_note: null, note_private: false, account_email: null, safe_location: null, safe_location_private: true, is_private: false };
    await store.load(U);
    await store.upsertEntry(U, S(0), input);
    await store.clearEntry(U, S(0));
    await store.insertHeir(U, { first_name: "Maria", relationship: "Daughter", email: null });
    await store.updateHeir(U, "h1", { first_name: "Maria", relationship: "Daughter", email: null });
    await store.deleteHeir(U, "h1");
    await store.upsertSettings(U, { family_instructions: "x", attorney_name: null, attorney_contact: null });

    const writes = calls.filter((c) => c.op !== "select");
    assert.equal(calls.filter((c) => c.client === "reader" && c.op !== "select").length, 0, "the browser-equivalent client never writes");
    assert.equal(writes.length, 7);
    for (const w of writes) {
      assert.equal(w.client, "writer");
      if (w.op !== "delete") assert.equal(typeof w.payload?.updated_at, "string", `${w.op} ${w.table} sets updated_at`);
      const byUser = w.filters.some(([k, v]) => k === "user_id" && v === U) || w.payload?.user_id === U;
      assert.ok(byUser, `${w.op} ${w.table} is scoped to the user`);
    }
    const tables = new Set(writes.filter((w) => w.op !== "delete").map((w) => w.table));
    assert.deepEqual([...tables].sort(), ["legacy_heirs", "legacy_settings", "legacy_slab_entries"]);
    const del = writes.findIndex((w) => w.table === "legacy_heirs" && w.op === "delete");
    assert.equal(writes[del - 1]!.table, "legacy_slab_entries", "heir removal first unassigns slab plans with a fresh updated_at");
    assert.equal(writes[del - 1]!.op, "update");
  });
});

describe("wiring: nothing reaches storage without the server rules", () => {
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  it("every server action goes through guard() and a rule; tier comes from the server-side profile", () => {
    const src = read("app/actions/legacy.ts");
    assert.doesNotMatch(src, /legacy\.(upsertEntry|clearEntry|insertHeir|updateHeir|deleteHeir|upsertSettings)\(/);
    const exported = src.match(/export async function \w+/g) ?? [];
    const viaRun = src.match(/return run\(\(ctx\) => \w+Rule\(ctx/g) ?? [];
    assert.equal(exported.length, 6);
    assert.equal(viaRun.length, exported.length);
    assert.match(src, /tier: profile\.tier/);
    assert.match(src, /rule\(await guard\(\)\)/);
  });
  it("only the rules module and account deletion write Legacy tables", () => {
    for (const f of ["components/legacy/BinderView.tsx", "components/legacy/ui.tsx", "lib/legacy/load.ts", "app/legacy/page.tsx"]) {
      assert.doesNotMatch(read(f), /legacy_(settings|heirs|slab_entries)/, f);
    }
  });
  it("migration 011: signed-in users can only read; slab index; heirs have updated_at; no functions or triggers", () => {
    const sql = read("supabase/migrations/011_legacy_mode.sql").replace(/--.*$/gm, "");
    assert.match(sql, /revoke all on public\.legacy_settings, public\.legacy_heirs, public\.legacy_slab_entries from authenticated;/);
    assert.match(sql, /grant select on public\.legacy_settings, public\.legacy_heirs, public\.legacy_slab_entries to authenticated;/);
    assert.doesNotMatch(sql, /for (insert|update|delete|all) to authenticated/i);
    assert.doesNotMatch(sql, /grant (insert|update|delete|all)/i);
    assert.match(sql, /create index if not exists legacy_slab_entries_slab_idx on public\.legacy_slab_entries \(user_slab_id\);/);
    assert.match(sql, /create table if not exists public\.legacy_heirs \([\s\S]*?updated_at\s+timestamptz not null default now\(\)[\s\S]*?\);/);
    assert.doesNotMatch(sql, /create (or replace )?(function|trigger)/i);
  });
  it("deletion pages list Legacy Mode data, only when the Legacy switch is on", () => {
    const del = read("app/delete-account/page.tsx");
    assert.match(del, /const legacy = isLegacyModeEnabled\(\);/);
    assert.match(del, /\{legacy && <li>Legacy Mode data \(heirs, notes, instructions\)<\/li>\}/);
    assert.match(read("app/privacy/page.tsx"), /\{legacy \? " Legacy Mode data \(heirs, notes, instructions\)," : ""\}/);
  });
});
