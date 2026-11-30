import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMoney, valueAtGrade } from "../lib/grading/money";
import type { GradeProbability } from "../types/database";

const dist: GradeProbability[] = [
  { grade: 9, pct: 35 },
  { grade: 8, pct: 55 },
  { grade: 7, pct: 10 },
];

test("expected value is probability-weighted; gain subtracts fee, shipping and raw", () => {
  const r = computeMoney({ distribution: dist, confidence: "medium", rawValue: 100, gradedValues: { "9": 300, "8": 180, "7": 120 }, fee: 25, shipping: 15 });
  // 0.35*300 + 0.55*180 + 0.10*120 = 105 + 99 + 12 = 216
  assert.equal(r.expectedValue, 216);
  assert.equal(r.gain, 76);
  assert.equal(r.verdict, "grade_it");
  assert.match(r.reason, /\$76 more graded/);
});

test("negative gain → SELL RAW", () => {
  const r = computeMoney({ distribution: dist, confidence: "high", rawValue: 50, gradedValues: { "9": 70, "8": 55, "7": 45 }, fee: 25, shipping: 15 });
  assert.ok(r.gain < 0);
  assert.equal(r.verdict, "sell_raw");
});

test("small positive gain → KEEP (borderline)", () => {
  const r = computeMoney({ distribution: [{ grade: 9, pct: 100 }], confidence: "high", rawValue: 50, gradedValues: { "9": 100 }, fee: 25, shipping: 15 });
  assert.equal(r.gain, 10);
  assert.equal(r.verdict, "keep");
  assert.match(r.reason, /check again with better photos/);
});

test("big gain but LOW confidence → KEEP, not GRADE IT", () => {
  const r = computeMoney({ distribution: dist, confidence: "low", rawValue: 100, gradedValues: { "9": 300, "8": 180, "7": 120 }, fee: 25, shipping: 15 });
  assert.equal(r.verdict, "keep");
});

test("gain exactly at the $15 threshold counts as GRADE IT", () => {
  const r = computeMoney({ distribution: [{ grade: 9, pct: 100 }], confidence: "medium", rawValue: 50, gradedValues: { "9": 105 }, fee: 25, shipping: 15 });
  assert.equal(r.gain, 15);
  assert.equal(r.verdict, "grade_it");
});

test("zero prices → KEEP with a prompt to add prices (no fake verdict)", () => {
  const r = computeMoney({ distribution: dist, confidence: "high", rawValue: 0, gradedValues: {}, fee: 25, shipping: 15 });
  assert.equal(r.needsPrices, true);
  assert.equal(r.verdict, "keep");
  assert.equal(r.expectedValue, 0);
});

test("missing grade price falls back to the nearest lower priced grade, then raw", () => {
  assert.equal(valueAtGrade(9, { "8": 180 }, 50), 180);
  assert.equal(valueAtGrade(7, { "8": 180 }, 50), 50);
  assert.equal(valueAtGrade(10, { "10": 0, "9": 300 }, 50), 300);
});

test("negative or NaN fee / shipping are treated as 0", () => {
  const r = computeMoney({ distribution: [{ grade: 9, pct: 100 }], confidence: "high", rawValue: 10, gradedValues: { "9": 50 }, fee: -5, shipping: Number.NaN });
  assert.equal(r.gain, 40);
});
