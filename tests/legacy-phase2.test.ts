// Legacy Mode Phase 2: Fair Split (plan S3 + 15) and the Snapshot PDF (plan S4 + 16).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { isTwaBlockedLegacyPath } from "../lib/legacy/access";
import { differenceText, SPLIT_LIMITS, suggestFairSplit, type SplitHeir, type SplitSlab } from "../lib/legacy/fair-split";
import { buildHeirGuide, type GuideSlabInput } from "../lib/legacy/guide";
import { MASKED_TEXT } from "../lib/legacy/secret-scan";
import { acceptSplitRule, addHeirRule, saveEntryRule, snapshotGate, undoSplitRule, type LegacyWriteContext } from "../lib/legacy/service";
import { buildSnapshot, resetSnapshotRateLimit, SNAPSHOT_FOOTER, SNAPSHOT_PRIVATE_LABEL, SNAPSHOT_RATE_LIMIT, snapshotRateLimited } from "../lib/legacy/snapshot";
import { renderLegacySnapshot } from "../lib/legacy/snapshot-pdf";
import { LegacyOwnershipError, MemoryLegacyStore, resetMemoryLegacyStore, SupabaseLegacyStore, type LegacyStore } from "../lib/legacy/store-core";
import type { LegacyEntry, LegacyHeir } from "../lib/legacy/types";
import type { Tier } from "../types/database";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

// ─── Fair split algorithm ────────────────────────────────────────────────────

/** Small deterministic PRNG so property tests are repeatable. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function randomCase(seed: number, opts: { heirs?: number; slabs?: number; lockedShare?: number } = {}) {
  const r = rng(seed);
  const nH = opts.heirs ?? 2 + Math.floor(r() * 5);
  const nS = opts.slabs ?? Math.floor(r() * 40);
  const heirs: SplitHeir[] = Array.from({ length: nH }, (_, i) => ({ id: `h${i}`, name: ["Maria", "Jake", "Ana", "Bo", "Cy", "Dee", "Eli"][i % 7]! + (i >= 7 ? i : "") }));
  const slabs: SplitSlab[] = Array.from({ length: nS }, (_, i) => {
    const roll = r();
    const value = roll < 0.08 ? null : roll < 0.15 ? Math.round(r() * 2_000_000) + 500_000 : Math.round(r() * 120_000) + 500;
    const locked = r() < (opts.lockedShare ?? 0.25);
    return { id: `s${i}`, cert: String(10_000_000 + Math.floor(r() * 9_000_000)), title: `Card ${i}`, valueCents: value, assignedHeirId: locked ? heirs[Math.floor(r() * nH)]!.id : null };
  });
  return { heirs, slabs };
}

const v = (s: SplitSlab) => s.valueCents ?? 0;

describe("Fair split: guarantees (property tests over 300 random collections)", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const { heirs, slabs } = randomCase(seed);
    const r = suggestFairSplit(heirs, slabs);
    it(`seed ${seed}: locks, conservation, coverage, bound, determinism`, () => {
      // Fixed slabs never move.
      for (const s of slabs.filter((x) => x.assignedHeirId)) assert.equal(r.assignment[s.id], s.assignedHeirId, `locked ${s.id}`);
      // Every slab assigned exactly once.
      const all = r.heirs.flatMap((h) => h.slabIds);
      assert.equal(all.length, slabs.length);
      assert.equal(new Set(all).size, slabs.length);
      // Sum of heir totals = total value.
      assert.equal(r.heirs.reduce((t, h) => t + h.totalCents, 0), slabs.reduce((t, s) => t + v(s), 0));
      assert.equal(r.totalCents, slabs.reduce((t, s) => t + v(s), 0));
      // Difference ≤ the larger of: the gap the owner's own choices create, the largest unassigned value.
      const lockedTotals = heirs.map((h) => slabs.filter((s) => s.assignedHeirId === h.id).reduce((t, s) => t + v(s), 0));
      const lockedGap = Math.max(...lockedTotals) - Math.min(...lockedTotals);
      const biggestFree = Math.max(0, ...slabs.filter((s) => !s.assignedHeirId).map(v));
      assert.ok(r.differenceCents <= Math.max(lockedGap, biggestFree), `${r.differenceCents} > max(${lockedGap}, ${biggestFree})`);
      // Deterministic, and independent of input order.
      assert.deepEqual(suggestFairSplit(heirs, slabs), r);
      assert.deepEqual(suggestFairSplit([...heirs].reverse(), [...slabs].reverse()).assignment, r.assignment);
    });
  }
});

describe("Fair split: 2 heirs use an exact split", () => {
  it("matches brute force (within whole-dollar rounding) on 200 small random cases", () => {
    let worst = 0;
    for (let seed = 1000; seed < 1200; seed++) {
      const { heirs, slabs } = randomCase(seed, { heirs: 2, slabs: 1 + (seed % 12), lockedShare: 0.2 });
      const r = suggestFairSplit(heirs, slabs);
      const free = slabs.filter((s) => !s.assignedHeirId && v(s) > 0);
      const base = heirs.map((h) => slabs.filter((s) => s.assignedHeirId === h.id).reduce((t, s) => t + v(s), 0));
      let best = Infinity;
      for (let mask = 0; mask < 1 << free.length; mask++) {
        let a = base[0]!;
        let b = base[1]!;
        free.forEach((s, i) => (mask & (1 << i) ? (a += v(s)) : (b += v(s))));
        best = Math.min(best, Math.abs(a - b));
      }
      // The exact step works in whole dollars; rounding can cost at most about $1 per slab (in practice cents).
      assert.ok(r.differenceCents <= best + free.length * 100 + 100, `seed ${seed}: ${r.differenceCents} vs best ${best}`);
      worst = Math.max(worst, r.differenceCents - best);
      if (free.length) assert.equal(r.method, "exact");
    }
    assert.ok(worst <= 1000, `worst gap over the true best: ${worst} cents`);
  });
  it("classic case: 8, 7, 6, 5, 4 splits 15 / 15 (greedy alone would give 17 / 13)", () => {
    const heirs = [{ id: "a", name: "Ana" }, { id: "b", name: "Bo" }];
    const slabs = [8, 7, 6, 5, 4].map((d, i) => ({ id: `s${i}`, cert: `c${i}`, title: `Card ${i}`, valueCents: d * 100_00, assignedHeirId: null }));
    const r = suggestFairSplit(heirs, slabs);
    assert.equal(r.differenceCents, 0);
    assert.equal(r.verdict, "very_even");
    assert.equal(r.words, "Very even");
  });
  it("falls back to greedy + local search above the exact-split limits", () => {
    const heirs = [{ id: "a", name: "Ana" }, { id: "b", name: "Bo" }];
    const slabs = Array.from({ length: SPLIT_LIMITS.exactMaxSlabs + 5 }, (_, i) => ({ id: `s${i}`, cert: `c${String(i).padStart(4, "0")}`, title: `Card ${i}`, valueCents: 1000 + i * 37, assignedHeirId: null }));
    const r = suggestFairSplit(heirs, slabs);
    assert.equal(r.method, "greedy");
    assert.ok(r.differenceCents <= 1000 + (slabs.length - 1) * 37);
  });
});

describe("Fair split: details", () => {
  const heirs = [{ id: "a", name: "Ana" }, { id: "b", name: "Bo" }, { id: "c", name: "Cy" }];
  it("slabs with no estimate go last and even out the slab counts", () => {
    const slabs: SplitSlab[] = [
      { id: "big", cert: "1", title: "Big", valueCents: 90_000, assignedHeirId: null },
      { id: "mid", cert: "2", title: "Mid", valueCents: 60_000, assignedHeirId: null },
      { id: "mid2", cert: "3", title: "Mid2", valueCents: 30_000, assignedHeirId: null },
      ...["n1", "n2", "n3"].map((id) => ({ id, cert: id, title: id, valueCents: null, assignedHeirId: null })),
    ];
    const r = suggestFairSplit(heirs, slabs);
    assert.deepEqual(r.noEstimate, ["n1", "n2", "n3"]);
    const counts = r.heirs.map((h) => h.slabIds.length).sort();
    assert.deepEqual(counts, [2, 2, 2]);
  });
  it("one huge slab: 'Uneven because … can't be split'", () => {
    const slabs: SplitSlab[] = [
      { id: "x", cert: "1", title: "1952 Topps Mantle PSA 8", valueCents: 50_000_000, assignedHeirId: null },
      { id: "y", cert: "2", title: "Small", valueCents: 10_000, assignedHeirId: null },
    ];
    const r = suggestFairSplit(heirs, slabs);
    assert.equal(r.verdict, "uneven");
    assert.equal(r.words, "Uneven because 1952 Topps Mantle PSA 8 can't be split");
  });
  it("difference wording", () => {
    assert.equal(differenceText(21_200, 3.1), "$212 apart, 3.1% of the total");
    assert.equal(differenceText(0, 0), "Exactly even");
  });
  it("500 slabs and 12 heirs finish quickly", () => {
    const { heirs: h12, slabs } = randomCase(77, { heirs: 12, slabs: 500, lockedShare: 0.1 });
    const t = Date.now();
    const r = suggestFairSplit(h12, slabs);
    assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
    assert.equal(r.heirs.flatMap((x) => x.slabIds).length, 500);
  });
  it("2 heirs, 300 slabs, $200,000: the exact split finishes quickly", () => {
    const slabs = Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, cert: `c${i}`, title: `t${i}`, valueCents: 66_000 + (i % 7) * 13, assignedHeirId: null }));
    const t = Date.now();
    const r = suggestFairSplit([{ id: "a", name: "A" }, { id: "b", name: "B" }], slabs);
    assert.equal(r.method, "exact");
    assert.ok(Date.now() - t < 5000);
  });
});

// ─── Fair split: server rules (Accept / Undo) ────────────────────────────────

const U = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const slab = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SLABS = Array.from({ length: 10 }, (_, i) => slab(i + 1));
const S = (i: number) => SLABS[i]!;

function ctxFor(tier: Tier, legacy: LegacyStore, userId = U, owned = SLABS.slice(0, 5)): LegacyWriteContext {
  return { userId, tier, legacy, ownedSlabIds: async () => owned };
}

async function setup(tier: Tier = "pro") {
  const shared = new MemoryLegacyStore();
  // Heirs are added as Pro so a Free/lapsed context can be tested against the same rows.
  const proMe = ctxFor("pro", shared);
  const a = await addHeirRule(proMe, { firstName: "Maria", relationship: "Daughter" });
  const b = await addHeirRule(proMe, { firstName: "Jake", relationship: "Son" });
  assert.ok(a.ok && b.ok);
  return { shared, me: ctxFor(tier, shared), A: a.ok ? a.data.id : "", B: b.ok ? b.data.id : "" };
}

beforeEach(() => {
  resetMemoryLegacyStore();
  resetSnapshotRateLimit();
});

describe("Fair split Accept: writes only heir_id, paid plans only", () => {
  it("Pro: Accept assigns unassigned slabs; existing plans keep every other field", async () => {
    const { shared, me, A, B } = await setup();
    await saveEntryRule(me, { slabId: S(0), decision: "sell", personalNote: "Dad pulled this with me in 1999." });
    const before = (await shared.load(U)).entries.find((e) => e.user_slab_id === S(0))!;
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(0), heirId: A }, { slabId: S(1), heirId: B }] });
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.deepEqual(r.ok && [...r.data.assigned].sort(), [S(0), S(1)].sort());
    assert.deepEqual(r.ok && r.data.created, [S(1)]);
    const rows = (await shared.load(U)).entries;
    const e0 = rows.find((e) => e.user_slab_id === S(0))!;
    assert.equal(e0.heir_id, A);
    for (const k of ["decision", "personal_note", "note_private", "account_email", "safe_location", "safe_location_private", "is_private", "created_at", "id"] as const) assert.equal(e0[k], before[k], k);
    const e1 = rows.find((e) => e.user_slab_id === S(1))!;
    assert.deepEqual([e1.heir_id, e1.decision, e1.personal_note, e1.is_private, e1.safe_location_private], [B, "undecided", null, false, true]);
  });
  it("a slab the owner already gave to someone is never moved", async () => {
    const { shared, me, A, B } = await setup();
    await saveEntryRule(me, { slabId: S(0), decision: "keep", heirId: A });
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(0), heirId: B }, { slabId: S(1), heirId: B }] });
    assert.ok(r.ok);
    assert.deepEqual(r.ok && r.data.skipped, [S(0)]);
    assert.equal((await shared.load(U)).entries.find((e) => e.user_slab_id === S(0))!.heir_id, A);
  });
  it("private slabs are left out of the split", async () => {
    const { shared, me, A } = await setup();
    await saveEntryRule(me, { slabId: S(2), decision: "keep", isPrivate: true });
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(2), heirId: A }] });
    assert.ok(r.ok);
    assert.equal((await shared.load(U)).entries.find((e) => e.user_slab_id === S(2))!.heir_id, null);
  });
  for (const tier of ["free"] as const) {
    it(`${tier}: Accept is refused with the upgrade message and nothing is written`, async () => {
      const { shared, me, A } = await setup(tier);
      const r = await acceptSplitRule(me, { assignments: [{ slabId: S(1), heirId: A }] });
      assert.equal(r.ok, false);
      assert.match(!r.ok ? r.error : "", /Collector Pro/);
      assert.equal((await shared.load(U)).entries.length, 0);
    });
  }
  it("lapsed (free with more than 3 plans): refused with the renew message, nothing changes", async () => {
    const { shared, A } = await setup();
    const pro = ctxFor("pro", shared);
    for (let i = 0; i < 4; i++) await saveEntryRule(pro, { slabId: S(i), decision: "keep" });
    const lapsed = ctxFor("free", shared);
    const r = await acceptSplitRule(lapsed, { assignments: [{ slabId: S(0), heirId: A }] });
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /read-only/);
    assert.ok((await shared.load(U)).entries.every((e) => e.heir_id === null));
  });
  it("needs at least two people", async () => {
    const shared = new MemoryLegacyStore();
    const me = ctxFor("pro", shared);
    const a = await addHeirRule(me, { firstName: "Maria", relationship: "Daughter" });
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(0), heirId: a.ok ? a.data.id : "" }] });
    assert.equal(r.ok, false);
    assert.equal((await shared.load(U)).entries.length, 0);
  });
  it("bad input: duplicate slabs, non-uuids, empty, or too many are refused", async () => {
    const { me, A, B } = await setup();
    for (const bad of [
      { assignments: [{ slabId: S(0), heirId: A }, { slabId: S(0), heirId: B }] },
      { assignments: [{ slabId: "x", heirId: A }] },
      { assignments: [] },
      { assignments: Array.from({ length: 2001 }, () => ({ slabId: S(0), heirId: A })) },
      null,
    ]) assert.equal((await acceptSplitRule(me, bad)).ok, false);
  });
});

describe("Fair split: another user's ids are rejected; user_id comes only from the session", () => {
  async function twoUsers() {
    const { shared, me, A, B } = await setup();
    const them = ctxFor("pro", shared, OTHER, SLABS.slice(5, 10));
    const t1 = await addHeirRule(them, { firstName: "Eve", relationship: "Friend" });
    const t2 = await addHeirRule(them, { firstName: "Mal", relationship: "Friend" });
    assert.ok(t1.ok && t2.ok);
    await saveEntryRule(them, { slabId: S(5), decision: "keep", personalNote: "theirs" });
    return { shared, me, them, A, B, T1: t1.ok ? t1.data.id : "", T2: t2.ok ? t2.data.id : "" };
  }
  it("my Accept naming THEIR slab is refused; nothing written for either of us", async () => {
    const { shared, me, A } = await twoUsers();
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(5), heirId: A }, { slabId: S(0), heirId: A }] });
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /isn't in your vault/);
    assert.equal((await shared.load(U)).entries.length, 0);
    assert.equal((await shared.load(OTHER)).entries[0]!.heir_id, null);
  });
  it("my Accept naming THEIR heir is refused", async () => {
    const { shared, me, T1 } = await twoUsers();
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(0), heirId: T1 }] });
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : "", /Pick someone from your list/);
    assert.equal((await shared.load(U)).entries.length, 0);
  });
  it("a user_id / userId in the body is ignored; rows are written for the session user", async () => {
    const { shared, me, A } = await twoUsers();
    const r = await acceptSplitRule(me, { assignments: [{ slabId: S(1), heirId: A, user_id: OTHER }], user_id: OTHER, userId: OTHER });
    assert.ok(r.ok);
    assert.equal((await shared.load(U)).entries[0]!.user_id, U);
    assert.equal((await shared.load(OTHER)).entries.length, 1, "their single row is untouched");
  });
  it("their Undo cannot touch my rows", async () => {
    const { shared, me, them, A } = await twoUsers();
    const acc = await acceptSplitRule(me, { assignments: [{ slabId: S(1), heirId: A }] });
    assert.ok(acc.ok);
    const r = await undoSplitRule(them, { assignments: [{ slabId: S(1), heirId: A }], created: [S(1)] });
    assert.equal(r.ok, false);
    assert.equal((await shared.load(U)).entries[0]!.heir_id, A);
  });
  it("memory store second wall: a foreign heir id throws even if the rule were skipped", async () => {
    const { shared, T1 } = await twoUsers();
    await assert.rejects(() => shared.assignHeirsIfUnassigned(U, [{ slabId: S(0), heirId: T1 }]), LegacyOwnershipError);
  });
});

describe("Fair split Undo", () => {
  it("puts back exactly what Accept changed: new rows removed, existing rows unassigned", async () => {
    const { shared, me, A, B } = await setup();
    await saveEntryRule(me, { slabId: S(0), decision: "sell" });
    const acc = await acceptSplitRule(me, { assignments: [{ slabId: S(0), heirId: A }, { slabId: S(1), heirId: B }] });
    assert.ok(acc.ok);
    const u = await undoSplitRule(me, { assignments: acc.ok ? acc.data.assignments : [], created: acc.ok ? acc.data.created : [] });
    assert.ok(u.ok);
    assert.equal(u.ok && u.data.restored, 2);
    const rows = (await shared.load(U)).entries;
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0]!.user_slab_id, rows[0]!.heir_id, rows[0]!.decision], [S(0), null, "sell"]);
  });
  it("does not undo a change the owner made after accepting", async () => {
    const { shared, me, A, B } = await setup();
    const acc = await acceptSplitRule(me, { assignments: [{ slabId: S(1), heirId: A }] });
    assert.ok(acc.ok);
    await saveEntryRule(me, { slabId: S(1), decision: "keep", heirId: B, personalNote: "changed my mind" });
    await undoSplitRule(me, { assignments: acc.ok ? acc.data.assignments : [], created: acc.ok ? acc.data.created : [] });
    const row = (await shared.load(U)).entries[0]!;
    assert.deepEqual([row.heir_id, row.personal_note], [B, "changed my mind"]);
  });
  it("Free cannot undo either (nothing to undo: Free can't accept)", async () => {
    const { me, A } = await setup("free");
    assert.equal((await undoSplitRule(me, { assignments: [{ slabId: S(1), heirId: A }] })).ok, false);
  });
});

describe("Fair split: Supabase store (service role) re-checks ownership and writes only heir_id", () => {
  type Call = { table: string; op: string; payload?: unknown; filters: [string, string, unknown][] };
  function fakeDb(owner: { slabs: string[]; heirs: string[] }, existing: { user_slab_id: string; heir_id: string | null }[] = []) {
    const calls: Call[] = [];
    const db = {
      from(table: string) {
        const call: Call = { table, op: "select", filters: [] };
        calls.push(call);
        const q: Record<string, unknown> = {};
        const result = () => {
          const f = (k: string) => call.filters.find((x) => x[1] === k);
          if (call.op === "select" && table === "user_slabs") {
            const ok = f("user_id")?.[2] === U;
            return { data: ok ? (f("id")?.[2] as string[]).filter((id) => owner.slabs.includes(id)).map((id) => ({ id })) : [], error: null };
          }
          if (call.op === "select" && table === "legacy_heirs") {
            const ok = f("user_id")?.[2] === U;
            return { data: ok ? (f("id")?.[2] as string[]).filter((id) => owner.heirs.includes(id)).map((id) => ({ id })) : [], error: null };
          }
          if (call.op === "update") {
            const ids = f("user_slab_id")?.[2] as string[];
            return { data: existing.filter((e) => ids.includes(e.user_slab_id) && e.heir_id === null).map((e) => ({ user_slab_id: e.user_slab_id })), error: null };
          }
          if (call.op === "upsert") return { data: (call.payload as { user_slab_id: string }[]).filter((p) => !existing.some((e) => e.user_slab_id === p.user_slab_id)).map((p) => ({ user_slab_id: p.user_slab_id })), error: null };
          return { data: [], error: null };
        };
        Object.assign(q, {
          select: () => q,
          eq: (k: string, val: unknown) => (call.filters.push(["eq", k, val]), q),
          is: (k: string, val: unknown) => (call.filters.push(["is", k, val]), q),
          in: (k: string, val: unknown) => (call.filters.push(["in", k, val]), q),
          update: (p: unknown) => ((call.op = "update"), (call.payload = p), q),
          upsert: (p: unknown, o: unknown) => ((call.op = "upsert"), (call.payload = p), call.filters.push(["opts", "upsert", o]), q),
          delete: () => ((call.op = "delete"), q),
          then: (res: (x: unknown) => void) => res(result()),
        });
        return q;
      },
    };
    return { db, calls };
  }
  it("a foreign slab or heir throws before any write", async () => {
    const { db, calls } = fakeDb({ slabs: [S(0)], heirs: ["h_mine"] });
    const store = new SupabaseLegacyStore(db as never, db as never);
    await assert.rejects(() => store.assignHeirsIfUnassigned(U, [{ slabId: S(5), heirId: "h_mine" }]), LegacyOwnershipError);
    await assert.rejects(() => store.assignHeirsIfUnassigned(U, [{ slabId: S(0), heirId: "h_theirs" }]), LegacyOwnershipError);
    await assert.rejects(() => store.undoAssignments(U, [{ slabId: S(5), heirId: "h_mine" }], []), LegacyOwnershipError);
    assert.equal(calls.filter((c) => c.op !== "select").length, 0);
  });
  it("updates only rows with no heir; inserts only {user_id, user_slab_id, heir_id, updated_at} and never overwrites", async () => {
    const { db, calls } = fakeDb({ slabs: [S(0), S(1), S(2)], heirs: ["h1", "h2"] }, [{ user_slab_id: S(0), heir_id: null }, { user_slab_id: S(2), heir_id: "h9" }]);
    const store = new SupabaseLegacyStore(db as never, db as never);
    const out = await store.assignHeirsIfUnassigned(U, [{ slabId: S(0), heirId: "h1" }, { slabId: S(1), heirId: "h2" }, { slabId: S(2), heirId: "h1" }]);
    assert.deepEqual(out, { assigned: [S(0), S(1)], created: [S(1)], skipped: [S(2)] });
    const writes = calls.filter((c) => c.op !== "select");
    for (const w of writes) {
      assert.equal(w.table, "legacy_slab_entries");
      if (w.op === "update") {
        assert.deepEqual(Object.keys(w.payload as object).sort(), ["heir_id", "updated_at"]);
        assert.ok(w.filters.some(([t, k, val]) => t === "eq" && k === "user_id" && val === U));
        assert.ok(w.filters.some(([t, k, val]) => t === "is" && k === "heir_id" && val === null), "only rows with no heir");
      } else {
        assert.equal(w.op, "upsert");
        for (const p of w.payload as Record<string, unknown>[]) {
          assert.deepEqual(Object.keys(p).sort(), ["heir_id", "updated_at", "user_id", "user_slab_id"]);
          assert.equal(p.user_id, U);
        }
        assert.ok(w.filters.some(([t, , o]) => t === "opts" && (o as { ignoreDuplicates?: boolean }).ignoreDuplicates === true), "never overwrites an existing row");
      }
    }
  });
});

// ─── Snapshot ────────────────────────────────────────────────────────────────

const gslab = (id: string, over: Partial<GuideSlabInput> = {}): GuideSlabInput => ({
  id,
  title: `Card ${id}`,
  cert_number: `1000${id}`,
  vault_location: "psa_vault",
  spec: { grader: "PSA", grade: 10 },
  valuation: { grossValue: 1000, valueSource: "sales" },
  pricing: { basis: "sales", confidence: "high", n: 8 },
  ...over,
});
const gentry = (slabId: string, over: Partial<LegacyEntry> = {}): LegacyEntry => ({
  id: `e-${slabId}`, user_id: U, user_slab_id: slabId, heir_id: null, decision: "keep", personal_note: null, note_private: false, account_email: null,
  safe_location: null, safe_location_private: true, is_private: false, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...over,
});
const maria: LegacyHeir = { id: "h1", user_id: U, first_name: "Maria", relationship: "Daughter", email: "maria@example.com", created_at: "", updated_at: "" };
const settings = { user_id: U, display_name: "Trever", family_instructions: "Call Maria first.\nThe binder is in the den.", attorney_name: "Jane Roe", attorney_contact: "555-0100", updated_at: "" };

function guideFor(n = 3, extra: Partial<LegacyEntry>[] = []) {
  const slabs = Array.from({ length: n }, (_, i) => gslab(String(i)));
  const entries = slabs.map((s, i) => gentry(s.id, { heir_id: i % 2 ? "h1" : null, ...(extra[i] ?? {}) }));
  return buildHeirGuide({ slabs, heirs: [maria], entries, settings, mode: "full" });
}

/** Inflate every content stream so tests can look for the hex-encoded text. */
function pdfText(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  const out: string[] = [];
  let i = 0;
  for (;;) {
    const start = buf.indexOf("stream", i, "latin1");
    if (start < 0) break;
    let s0 = start + 6;
    if (buf[s0] === 0x0d) s0++;
    if (buf[s0] === 0x0a) s0++;
    const end = buf.indexOf("endstream", s0, "latin1");
    if (end < 0) break;
    try {
      out.push(inflateSync(buf.subarray(s0, end)).toString("latin1"));
    } catch {
      out.push(buf.subarray(s0, end).toString("latin1"));
    }
    i = end + 9;
  }
  return out.join("\n");
}

describe("Snapshot: access", () => {
  it("Pro and Flipper only; Free gets the upgrade message; lapsed gets the renew message", () => {
    assert.deepEqual(snapshotGate("pro", 0), { ok: true });
    assert.deepEqual(snapshotGate("flipper", 50), { ok: true });
    const free = snapshotGate("free", 2);
    assert.ok(!free.ok && free.status === 403 && /Collector Pro/.test(free.error));
    const lapsed = snapshotGate("free", 9);
    assert.ok(!lapsed.ok && /read-only/.test(lapsed.error));
  });
  it(`rate limit: ${SNAPSHOT_RATE_LIMIT.max} per hour per user`, () => {
    const t = 1_000_000;
    for (let i = 0; i < SNAPSHOT_RATE_LIMIT.max; i++) assert.equal(snapshotRateLimited(U, t + i), false);
    assert.equal(snapshotRateLimited(U, t + 100), true);
    assert.equal(snapshotRateLimited(OTHER, t + 100), false, "per user");
    assert.equal(snapshotRateLimited(U, t + SNAPSHOT_RATE_LIMIT.windowMs + 1), false, "window rolls");
  });
  it("route wiring: switch, Play refusal, sign-in, paid gate, rate limit, no writes", () => {
    const src = read("app/api/legacy/snapshot/route.ts");
    assert.match(src, /if \(!isLegacyModeEnabled\(\)\) return new NextResponse\("Not found", \{ status: 404 \}\)/);
    assert.match(src, /isTwaStoreParam\(params\.get\("store"\)\) \|\| \(await isTwaFromCookies\(\)\)/);
    assert.match(src, /status: 401/);
    assert.match(src, /snapshotGate\(data\.profile\.tier, rows\.entries\.length\)/);
    assert.match(src, /snapshotRateLimited\(userId\)/);
    assert.doesNotMatch(src, /upsert|insert|update|delete\(/);
    assert.equal(JSON.parse(read("vercel.json")).functions["app/api/legacy/snapshot/route.ts"].maxDuration, 30);
  });
});

describe("Snapshot: contents", () => {
  it("private slabs: included and labelled by default, left out when unticked", () => {
    const g = guideFor(3, [{ is_private: true }]);
    const withP = buildSnapshot({ guide: g, ownerName: "Trever", dateLabel: "December 3, 2026", includePrivate: true });
    assert.equal(withP.rows.length, 3);
    assert.equal(withP.rows.filter((r) => r.isPrivate).length, 1);
    const without = buildSnapshot({ guide: g, ownerName: "Trever", dateLabel: "December 3, 2026", includePrivate: false });
    assert.equal(without.rows.length, 2);
    assert.equal(without.totalValue, 2000);
    assert.equal(without.heirs.reduce((t, h) => t + h.count, 0), 2);
  });
  it("notes go through the secret mask; location includes vault, safe note and account email", () => {
    const g = guideFor(1, [{ personal_note: "password: hunter2", safe_location: "blue folder", account_email: "me@example.com" }]);
    const s = buildSnapshot({ guide: g, ownerName: "T", dateLabel: "d", includePrivate: true });
    assert.equal(s.rows[0]!.note, MASKED_TEXT);
    assert.match(s.rows[0]!.location, /PSA Vault/);
    assert.match(s.rows[0]!.location, /blue folder/);
    assert.match(s.rows[0]!.location, /me@example\.com/);
  });
  it("PDF: footer stamp and page numbers on every page; 500 slabs paginate in well under 30 s", async () => {
    const g = guideFor(500, Array.from({ length: 500 }, (_, i) => (i % 7 === 0 ? { is_private: true, personal_note: "A long note about where this card came from and why it matters to the family, kept short." } : {})));
    const s = buildSnapshot({ guide: g, ownerName: "Trever", dateLabel: "December 3, 2026", includePrivate: true });
    const t = Date.now();
    const bytes = await renderLegacySnapshot(s);
    assert.ok(Date.now() - t < 30_000);
    const doc = await PDFDocument.load(bytes);
    const pages = doc.getPageCount();
    assert.ok(pages > 10, `${pages} pages`);
    assert.deepEqual(doc.getPage(0).getSize(), { width: 792, height: 612 });
    assert.equal(doc.getTitle(), "SlabVault Legacy snapshot");
    // pdf-lib writes Helvetica text as hex strings in compressed streams; count the footer and page labels.
    const raw = pdfText(bytes);
    const hex = (str: string) => `<${Buffer.from(str, "latin1").toString("hex").toUpperCase()}>`;
    assert.equal(raw.split(hex(SNAPSHOT_FOOTER)).length - 1, pages);
    assert.ok(raw.includes(hex(`Page ${pages} of ${pages}`)));
    assert.ok(/<50726976617465[0-9A-F]*>/.test(raw), "private label on private rows (wrapped in the Note column)");
  });
  it("PDF never mentions passwords, tokens or billing", async () => {
    const g = guideFor(2, [{ personal_note: "PIN 4821" }]);
    const bytes = await renderLegacySnapshot(buildSnapshot({ guide: g, ownerName: "T", dateLabel: "d", includePrivate: true }));
    const raw = pdfText(bytes);
    assert.ok(raw.includes(Buffer.from("SlabVault", "latin1").toString("hex").toUpperCase()), "decoder works");
    assert.ok(!raw.includes(Buffer.from("4821", "latin1").toString("hex").toUpperCase()));
  });
});

describe("Phase 2 wiring: Play, Free and branding", () => {
  it("new pages redirect in Play sessions (middleware + page loader) and use the shared gate", () => {
    assert.equal(isTwaBlockedLegacyPath("/legacy/split"), true);
    assert.equal(isTwaBlockedLegacyPath("/legacy/snapshot"), true);
    for (const f of ["app/legacy/split/page.tsx", "app/legacy/snapshot/page.tsx"]) assert.match(read(f), /await loadLegacyPage\(\)/);
    assert.match(read("lib/legacy/load.ts"), /if \(await isTwaServer\(\)\) redirect\("\/"\)/);
  });
  it("UI code never writes Legacy tables directly; the split writes go through the two actions", () => {
    for (const f of ["components/legacy/FairSplitView.tsx", "components/legacy/SnapshotView.tsx", "app/legacy/split/page.tsx", "app/legacy/snapshot/page.tsx"]) {
      assert.doesNotMatch(read(f), /legacy_(settings|heirs|slab_entries)/, f);
    }
    const actions = read("app/actions/legacy.ts");
    assert.match(actions, /return run\(\(ctx\) => acceptSplitRule\(ctx, input\)\)/);
    assert.match(actions, /return run\(\(ctx\) => undoSplitRule\(ctx, input\)\)/);
  });
  it("the upgrade card links to plans only on the website (not in demo); Legacy never renders in Play", () => {
    assert.match(read("components/legacy/UpgradeCard.tsx"), /\{!demo && \(/);
    assert.match(read("components/legacy/LegacyFrame.tsx"), /if \(twa\) return null;/);
  });
  it("no third-party builder branding in the new files", () => {
    for (const f of ["components/legacy/FairSplitView.tsx", "components/legacy/SnapshotView.tsx", "components/legacy/UpgradeCard.tsx", "lib/legacy/fair-split.ts", "lib/legacy/snapshot.ts", "lib/legacy/snapshot-pdf.ts", "app/api/legacy/snapshot/route.ts"]) {
      assert.doesNotMatch(read(f), new RegExp(["base", "44"].join(""), "i"), f);
    }
  });
  it("Heir Guide fair-offer numbers are unchanged (lower end still undecided)", () => {
    assert.match(read("config/legacy.ts"), /COMMON_DEALER_RANGE: readonly \[number, number\] = \[0\.75, 0\.9\]/);
    assert.match(read("config/legacy.ts"), /LOWBALL_FLOOR_PCT = 0\.7;/);
  });
});
