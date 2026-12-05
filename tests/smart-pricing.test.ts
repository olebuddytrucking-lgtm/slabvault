import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCardKey, CARD_KEY_RE, cardKeyFromSpec, normalizeCardNumber, poolId } from "../lib/pricing/cardKey";
import {
  capPerContributor,
  computeFairValue,
  confidenceFor,
  quartileInc,
  splitOutliers,
  valueLabel,
  valueSubline,
  type PriceComp,
} from "../lib/pricing/fairValue";

const TODAY = "2026-12-02";
const daysAgo = (d: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
let seq = 0;
const comp = (price: number, ago = 5, contributor: string | null = null): PriceComp => ({
  id: `c${++seq}`,
  price,
  date: daysAgo(ago),
  source: "manual",
  contributor,
});
const many = (n: number, price = 100) => Array.from({ length: n }, (_, i) => comp(price + (i % 3), 3 + i));

describe("card key", () => {
  it("normalizes year | set | number | variant", () => {
    assert.equal(buildCardKey({ year: 2023, brandSet: "Panini Prizm", cardNumber: "#136", variant: "" }), "2023|panini prizm|136|base");
    assert.equal(buildCardKey({ year: "2023", brandSet: "PANINI  prizm!", cardNumber: "0136", variant: "Base" }), "2023|panini prizm|136|base");
    assert.equal(normalizeCardNumber("FB05-119"), "fb05-119");
    assert.equal(normalizeCardNumber("#004"), "4");
  });
  it("is null without a card number, so different players never share a pool", () => {
    assert.equal(buildCardKey({ year: 2023, brandSet: "Prizm", cardNumber: "", variant: "" }), null);
    assert.equal(cardKeyFromSpec({ year: 2023, brand_set: "Prizm", card_number: null, variant: null }), null);
  });
  it("keeps parallels separate and matches the SQL CHECK", () => {
    const base = buildCardKey({ year: 2023, brandSet: "Prizm", cardNumber: "136", variant: "" })!;
    const silver = buildCardKey({ year: 2023, brandSet: "Prizm", cardNumber: "136", variant: "Silver Prizm" })!;
    assert.notEqual(base, silver);
    assert.match(base, CARD_KEY_RE);
    assert.match(silver, CARD_KEY_RE);
  });
  it("pools are per grader AND grade (PSA 9 never changes PSA 10, BGS never changes PSA)", () => {
    const key = "2023|prizm|136|base";
    assert.notEqual(poolId(key, "PSA", 10), poolId(key, "PSA", 9));
    assert.notEqual(poolId(key, "PSA", 10), poolId(key, "BGS", 10));
    assert.equal(poolId(key, "psa", 10), poolId(key, "PSA", 10.0));
    const pools = new Map<string, PriceComp[]>();
    const add = (id: string, c: PriceComp) => pools.set(id, [...(pools.get(id) ?? []), c]);
    for (const c of many(5)) add(poolId(key, "PSA", 10), c);
    const before = computeFairValue({ comps: pools.get(poolId(key, "PSA", 10))!, today: TODAY });
    add(poolId(key, "PSA", 9), comp(5));
    add(poolId(key, "BGS", 10), comp(9999));
    const after = computeFairValue({ comps: pools.get(poolId(key, "PSA", 10))!, today: TODAY });
    assert.deepEqual(after.value, before.value);
    assert.equal(after.n, before.n);
  });
});

describe("fair value", () => {
  it("confidence bands by COLLECTORS: under 3 None, 3–4 Low, 5–7 Medium, 8+ High", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 7, 8, 30].map((m) => confidenceFor(m)), ["none", "none", "none", "low", "low", "medium", "medium", "high", "high"]);
    for (const [n, want] of [[1, "none"], [2, "none"], [3, "low"], [5, "medium"], [7, "medium"], [8, "high"]] as const) {
      assert.equal(computeFairValue({ comps: many(n), today: TODAY }).confidence, want, `n=${n}`);
    }
  });
  it("uses the median of the last 90 days", () => {
    const r = computeFairValue({ comps: [comp(100), comp(120), comp(140), comp(50, 120)], today: TODAY });
    assert.equal(r.windowDays, 90);
    assert.equal(r.value, 120);
    assert.equal(r.n, 3);
    assert.equal(r.basis, "sales");
  });
  it("never widens the window: with fewer than 3 collectors in 90 days there is no shared value, and older sales are ignored", () => {
    const r = computeFairValue({ comps: [comp(100, 10), comp(110, 20), comp(120, 150), comp(130, 170), comp(999, 400)], today: TODAY, costBasis: 80 });
    assert.equal(r.windowDays, 90);
    assert.equal(r.basis, "cost_basis");
    assert.equal(r.n, 0);
  });
  it("drops outliers with Tukey fences (inclusive) and shows them separately", () => {
    const r = computeFairValue({ comps: [comp(98), comp(99), comp(100), comp(101), comp(102), comp(500)], today: TODAY });
    assert.equal(r.n, 5);
    assert.equal(r.value, 100);
    assert.deepEqual(r.outliers.map((c) => c.price), [500]);
  });
  it("QUARTILE.INC matches Excel", () => {
    assert.equal(quartileInc([1, 2, 3, 4], 0.25), 1.75);
    assert.equal(quartileInc([1, 2, 3, 4], 0.75), 3.25);
  });
  it("ties are kept (IQR 0) and a point exactly on the fence is kept", () => {
    assert.equal(splitOutliers([comp(50), comp(50), comp(50), comp(50)]).kept.length, 4);
    // [10,20,30,40]: Q1 17.5, Q3 32.5, IQR 15 → upper fence 55 exactly.
    const { kept, outliers } = splitOutliers([comp(10), comp(20), comp(30), comp(40), comp(55)]);
    assert.equal(outliers.length, 0, `kept ${kept.map((c) => c.price)}`);
  });
  it("order of input does not change the result", () => {
    const comps = [comp(90), comp(300), comp(100), comp(110), comp(95), comp(105), comp(1)];
    const a = computeFairValue({ comps, today: TODAY });
    const b = computeFairValue({ comps: [...comps].reverse(), today: TODAY });
    const c = computeFairValue({ comps: [comps[3]!, comps[0]!, comps[6]!, comps[1]!, comps[5]!, comps[2]!, comps[4]!], today: TODAY });
    assert.deepEqual(a, b);
    assert.deepEqual(a, c);
  });
  it("no sales: falls back to your value, then cost basis, and never says market", () => {
    const mine = computeFairValue({ comps: [], today: TODAY, myValue: 250, costBasis: 180 });
    assert.equal(mine.basis, "your_value");
    assert.equal(mine.value, 250);
    assert.equal(mine.confidence, "none");
    const cost = computeFairValue({ comps: [], today: TODAY, costBasis: 180 });
    assert.equal(cost.basis, "cost_basis");
    assert.equal(cost.value, 180);
    for (const r of [mine, cost]) {
      assert.doesNotMatch(valueLabel(r) + valueSubline(r), /market/i);
    }
    assert.equal(valueSubline(computeFairValue({ comps: many(5), today: TODAY })), "Based on 5 sales from 5 collectors");
  });
  it("one person's sales count at most 3 times per pool, as ONE vote", () => {
    const spam = Array.from({ length: 10 }, (_, i) => comp(1000, 1 + i, "user-a"));
    const honest = [comp(100, 2, "user-b"), comp(101, 3, "user-c"), comp(102, 4, null)];
    assert.equal(capPerContributor(spam).length, 3);
    const r = computeFairValue({ comps: [...spam, ...honest], today: TODAY });
    // Votes 100, 101, 102 and user-a's 1000: 1000 is over 2x the others' median, so it's ignored.
    assert.equal(r.value, 101);
    assert.equal(r.collectors, 3);
    assert.equal(r.n, 3);
    assert.equal(r.used.filter((c) => c.contributor === "user-a").length, 0);
    assert.equal(r.outliers.filter((c) => c.contributor === "user-a").length, 3);
  });
  it("ignores bad rows (zero, negative, bad date)", () => {
    const r = computeFairValue({ comps: [comp(0), comp(-5), { ...comp(100), date: "12/01/2026" }], today: TODAY, costBasis: 10 });
    assert.equal(r.basis, "cost_basis");
  });
});
