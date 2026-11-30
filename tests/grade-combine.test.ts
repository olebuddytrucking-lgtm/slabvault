import { test } from "node:test";
import assert from "node:assert/strict";
import { combineGrade, toWholePercents } from "../lib/grading/combine";

const sum = (xs: { pct: number }[]) => xs.reduce((a, b) => a + b.pct, 0);

test("distribution has ≤3 grades, sums to 100, highest grade first", () => {
  const r = combineGrade({ centeringCap: 10, corners: 8.5, edges: 9, surface: 8.5, imageQuality: "good", hasBack: true });
  assert.ok(r.distribution.length <= 3 && r.distribution.length >= 1);
  assert.equal(sum(r.distribution), 100);
  for (let i = 1; i < r.distribution.length; i++) assert.ok(r.distribution[i - 1]!.grade > r.distribution[i]!.grade);
  assert.match(r.rangeLabel, /^PSA \d+(–\d+)?$/);
});

test("capped by the weakest factor: a 6-corner card never shows above 6", () => {
  const r = combineGrade({ centeringCap: 10, corners: 6, edges: 10, surface: 10, imageQuality: "good", hasBack: true });
  assert.ok(r.distribution.every((d) => d.grade <= 6), JSON.stringify(r.distribution));
  assert.equal(r.ceiling, 6);
});

test("capped by centering: perfect condition but a 60/40 front → max 9", () => {
  const r = combineGrade({ centeringCap: 9, corners: 10, edges: 10, surface: 10, imageQuality: "good", hasBack: true });
  assert.ok(r.distribution.every((d) => d.grade <= 9));
  assert.equal(r.high, 9);
});

test("never a single promised grade without confidence; poor quality → low confidence", () => {
  const r = combineGrade({ centeringCap: 10, corners: 9, edges: 9, surface: 9, imageQuality: "poor", hasBack: true });
  assert.equal(r.confidence, "low");
});

test("missing back photo lowers confidence and widens the spread", () => {
  const withBack = combineGrade({ centeringCap: 10, corners: 9, edges: 9, surface: 9, imageQuality: "good", hasBack: true });
  const noBack = combineGrade({ centeringCap: 10, corners: 9, edges: 9, surface: 9, imageQuality: "good", hasBack: false });
  assert.notEqual(noBack.confidence, "high");
  const top = (d: { pct: number }[]) => Math.max(...d.map((x) => x.pct));
  assert.ok(top(noBack.distribution) <= top(withBack.distribution));
});

test("fair photos are less confident than good photos", () => {
  const order = { low: 0, medium: 1, high: 2 } as const;
  const good = combineGrade({ centeringCap: 10, corners: 8, edges: 8, surface: 8, imageQuality: "good", hasBack: true });
  const fair = combineGrade({ centeringCap: 10, corners: 8, edges: 8, surface: 8, imageQuality: "fair", hasBack: true });
  assert.ok(order[fair.confidence] <= order[good.confidence]);
});

test("extreme / bad inputs are clamped (scores 0 or NaN, cap 0)", () => {
  const r = combineGrade({ centeringCap: 0, corners: 0, edges: Number.NaN, surface: 12, imageQuality: "good", hasBack: false });
  assert.equal(sum(r.distribution), 100);
  assert.ok(r.distribution.every((d) => d.grade >= 1 && d.grade <= 10));
});

test("whole percents always sum to 100", () => {
  assert.deepEqual(toWholePercents([1, 1, 1]).reduce((a, b) => a + b, 0), 100);
  assert.deepEqual(toWholePercents([0, 0, 0]), [100, 0, 0]);
  assert.deepEqual(toWholePercents([0.35, 0.55, 0.1]), [35, 55, 10]);
});
