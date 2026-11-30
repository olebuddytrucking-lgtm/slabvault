import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, buildSnapshotSeries, gainPct, seriesChange, slabValue, snapshotRow, summarizePortfolio } from "../lib/portfolio-math";
import type { VaultCode } from "../types/database";

const LABELS: Record<VaultCode, string> = { psa_vault: "PSA Vault", courtyard: "Courtyard", ebay_vault: "eBay Vault", fanatics: "Fanatics Collect", physical: "Physical Safe" };

test("slab value precedence: market → my_value → cost", () => {
  assert.deepEqual(slabValue({ marketValue: 120, myValue: 90, costBasis: 50 }), { value: 120, source: "market" });
  assert.deepEqual(slabValue({ marketValue: null, myValue: 90, costBasis: 50 }), { value: 90, source: "my_value" });
  assert.deepEqual(slabValue({ marketValue: 0, myValue: undefined, costBasis: 50 }), { value: 50, source: "cost_basis" });
  // migration 003 not run: my_value is undefined → graceful fallback
  assert.deepEqual(slabValue({ costBasis: 75.555 }), { value: 75.56, source: "cost_basis" });
  assert.deepEqual(slabValue({ myValue: 0, costBasis: 10 }), { value: 0, source: "my_value" });
  assert.deepEqual(slabValue({ costBasis: Number.NaN }), { value: 0, source: "cost_basis" });
});

test("totals, gain/loss and per-location breakdown", () => {
  const s = summarizePortfolio(
    [
      { vault: "psa_vault", value: 1000, cost: 600 },
      { vault: "psa_vault", value: 250.5, cost: 300 },
      { vault: "physical", value: 99.99, cost: 120 },
      { vault: "courtyard", value: 0, cost: 0 },
    ],
    LABELS,
  );
  assert.equal(s.totalValue, 1350.49);
  assert.equal(s.totalCost, 1020);
  assert.equal(s.gain, 330.49);
  assert.equal(s.gainPct, 32.4);
  assert.equal(s.count, 4);
  assert.deepEqual(s.byLocation.map((l) => l.key), ["psa_vault", "physical", "courtyard"]);
  const psa = s.byLocation[0]!;
  assert.equal(psa.count, 2);
  assert.equal(psa.value, 1250.5);
  assert.equal(psa.gain, 350.5);
  assert.equal(psa.gainPct, 38.94);
  assert.equal(psa.share, 92.6);
  const phys = s.byLocation[1]!;
  assert.equal(phys.gain, -20.01);
  assert.equal(s.byLocation[2]!.gainPct, 0); // no cost → 0%, not Infinity
  assert.deepEqual(s.byVault, { psa_vault: 1250.5, physical: 99.99, courtyard: 0 });
});

test("empty portfolio is all zeros", () => {
  const s = summarizePortfolio([], LABELS);
  assert.equal(s.totalValue, 0);
  assert.equal(s.gainPct, 0);
  assert.deepEqual(s.byLocation, []);
  assert.equal(gainPct(10, 0), 0);
});

test("snapshot series: sorted, deduped, live today, range-limited, future dropped", () => {
  const rows = [
    { snapshot_date: "2026-11-27", total_value: 110, total_cost: 100 },
    { snapshot_date: "2026-11-25", total_value: 100, total_cost: 100 },
    { snapshot_date: "2026-11-27", total_value: 115, total_cost: 100 }, // later row wins
    { snapshot_date: "2026-11-29", total_value: 999, total_cost: 100 }, // replaced by live
    { snapshot_date: "2026-12-05", total_value: 1, total_cost: 1 }, // future
    { snapshot_date: "garbage", total_value: 1, total_cost: 1 },
  ];
  const pts = buildSnapshotSeries(rows, { today: "2026-11-29", live: { value: 120, cost: 100 } });
  assert.deepEqual(pts.map((p) => [p.date, p.value]), [["2026-11-25", 100], ["2026-11-27", 115], ["2026-11-29", 120]]);
  assert.equal(pts[2]!.live, true);
  const last3 = buildSnapshotSeries(rows, { today: "2026-11-29", live: null, days: 3 });
  assert.deepEqual(last3.map((p) => p.date), ["2026-11-27", "2026-11-29"]);
  assert.deepEqual(seriesChange(pts), { abs: 20, pct: 20 });
  assert.deepEqual(seriesChange([pts[0]!]), { abs: 0, pct: 0 });
});

test("date math crosses month and year boundaries", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
});

test("snapshot row shape", () => {
  const s = summarizePortfolio([{ vault: "ebay_vault", value: 50, cost: 40 }], LABELS);
  assert.deepEqual(snapshotRow("u1", "2026-11-29", s), { user_id: "u1", snapshot_date: "2026-11-29", total_value: 50, total_cost: 40, slab_count: 1, by_vault: { ebay_vault: 50 } });
});
