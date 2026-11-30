import { test } from "node:test";
import assert from "node:assert/strict";
import { monthStartUtc, quotaFor } from "../lib/grading/quota";
import { runGradeCheck, VisionUnavailableError, type CheckDeps, type CheckInput } from "../lib/grading/run-check";
import type { GradeCheck, GradeCheckInsert, Tier } from "../types/database";

const handles = { outer: { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }, inner: { left: 0.15, top: 0.15, right: 0.85, bottom: 0.85 } };
const input: CheckInput = {
  userId: "u1",
  front: { bytes: new Uint8Array([1, 2, 3]), handles },
  back: null,
  card: { name: "Test card", year: 2020, setName: null, cardNumber: null },
  rawValue: 20,
  gradedValues: { "9": 80, "8": 50 },
  fee: 25,
  shipping: 15,
};

/** In-memory fake of the server deps that records what was called. */
function fakeDeps(tier: Tier, existingThisMonth: number, opts: { visionDown?: boolean; persist?: boolean } = {}) {
  const calls = { vision: 0, savePhotos: 0, insert: 0, sinceIso: "" };
  const rows: GradeCheck[] = [];
  const deps: CheckDeps = {
    persist: opts.persist ?? true,
    now: () => new Date("2026-11-29T18:00:00Z"),
    getTier: async () => tier,
    countChecksSince: async (sinceIso) => {
      calls.sinceIso = sinceIso;
      return existingThisMonth + rows.length;
    },
    assessPhoto: async () => null,
    vision: async () => {
      calls.vision++;
      if (opts.visionDown) throw new VisionUnavailableError();
      return { corners: { score: 9, notes: "" }, edges: { score: 9, notes: "" }, surface: { score: 9, notes: "" }, glare_detected: false, image_quality: "good" };
    },
    savePhotos: async () => {
      calls.savePhotos++;
      return { front: "u1/a.jpg", back: null };
    },
    insert: async (row: GradeCheckInsert) => {
      calls.insert++;
      const r: GradeCheck = { ...row, id: `id${rows.length}`, status: "checked", is_public: false, created_at: new Date().toISOString() };
      rows.push(r);
      return r;
    },
  };
  return { deps, calls, rows };
}

test("free user: checks 1–3 succeed, the 4th is blocked ON THE SERVER before any AI call or upload", async () => {
  const { deps, calls } = fakeDeps("free", 0);
  for (let i = 1; i <= 3; i++) {
    const r = await runGradeCheck(input, deps);
    assert.equal(r.ok, true, `check ${i} should pass`);
  }
  assert.equal(calls.vision, 3);
  const fourth = await runGradeCheck(input, deps);
  assert.equal(fourth.ok, false);
  if (!fourth.ok) {
    assert.equal(fourth.code, "QUOTA");
    assert.match(fourth.message, /all 3 free Grade Checks/);
  }
  assert.equal(calls.vision, 3, "no vision call for the blocked 4th check");
  assert.equal(calls.savePhotos, 3, "no photo upload for the blocked 4th check");
  assert.equal(calls.insert, 3, "no row for the blocked 4th check");
});

test("free user with 3 checks already this month is blocked immediately", async () => {
  const { deps, calls } = fakeDeps("free", 3);
  const r = await runGradeCheck(input, deps);
  assert.equal(r.ok, false);
  assert.equal(calls.vision, 0);
  assert.equal(calls.sinceIso, "2026-11-01T00:00:00.000Z", "counts from the start of the calendar month (UTC)");
});

test("Pro and Flipper are unlimited", async () => {
  for (const tier of ["pro", "flipper"] as const) {
    const { deps } = fakeDeps(tier, 50);
    const r = await runGradeCheck(input, deps);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.quota.limit, null);
  }
});

test("retakes (glare) don't use up a free check", async () => {
  const { deps, calls } = fakeDeps("free", 2);
  deps.assessPhoto = async () => "glare";
  const r = await runGradeCheck(input, deps);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "RETAKE");
  assert.equal(calls.insert, 0);
  assert.equal(calls.vision, 0);
});

test("model-reported glare also asks for a retake (no guess)", async () => {
  const { deps, calls } = fakeDeps("free", 0);
  deps.vision = async () => ({ corners: { score: 9, notes: "" }, edges: { score: 9, notes: "" }, surface: { score: 9, notes: "" }, glare_detected: true, image_quality: "good" });
  const r = await runGradeCheck(input, deps);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "RETAKE");
  assert.equal(calls.insert, 0);
});

test("no AI key → 'warming up', nothing saved", async () => {
  const { deps, calls } = fakeDeps("free", 0, { visionDown: true });
  const r = await runGradeCheck(input, deps);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "WARMING_UP");
  assert.equal(calls.insert, 0);
});

test("quota helpers", () => {
  assert.deepEqual(quotaFor("free", 2), { limit: 3, used: 2, remaining: 1, allowed: true });
  assert.equal(quotaFor("free", 3).allowed, false);
  assert.equal(quotaFor("free", 7).remaining, 0);
  assert.equal(monthStartUtc(new Date("2026-12-31T23:59:00-07:00")).toISOString(), "2027-01-01T00:00:00.000Z");
});
