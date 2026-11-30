import { test } from "node:test";
import assert from "node:assert/strict";
import { basisFromSource, fitText, formatGradeLabel, formatMoney, formatReportDate, pdfSafe, reportTotals, sanitizeOwnerName } from "../lib/insurance-format";

test("totals", () => {
  assert.deepEqual(reportTotals([{ value: 100.1, cost: 50 }, { value: 0.2, cost: 75.05 }]), { count: 2, value: 100.3, cost: 125.05, gain: -24.75 });
  assert.deepEqual(reportTotals([]), { count: 0, value: 0, cost: 0, gain: 0 });
});

test("pdf-safe text keeps Latin accents, folds quotes, drops emoji", () => {
  assert.equal(pdfSafe("Pokémon “Charizard” — Holo 🔥"), 'Pokémon "Charizard" - Holo');
  assert.equal(pdfSafe("Line1\nLine2\u0007"), "Line1 Line2");
  assert.equal(pdfSafe(null), "");
});

test("owner name sanitizing", () => {
  assert.equal(sanitizeOwnerName("  Trever   Guilbeau ", "x@y.com"), "Trever Guilbeau");
  assert.equal(sanitizeOwnerName("", "x@y.com"), "x@y.com");
  assert.equal(sanitizeOwnerName("😀", ""), "Collection owner");
  assert.equal(sanitizeOwnerName("a".repeat(200), "").length, 80);
});

test("report date respects time zone, falls back to UTC", () => {
  const d = new Date("2026-11-30T03:30:00Z");
  assert.deepEqual(formatReportDate(d, "America/Phoenix"), { long: "November 29, 2026", iso: "2026-11-29" });
  assert.deepEqual(formatReportDate(d, "Not/AZone"), { long: "November 30, 2026", iso: "2026-11-30" });
});

test("fitText truncates with ellipsis", () => {
  const measure = (s: string) => s.length;
  assert.equal(fitText("short", 10, measure), "short");
  assert.equal(fitText("a long card title here", 10, measure), "a long...");
  assert.equal(fitText("abcdef", 2, measure), "");
});

test("money, grade, basis formatting", () => {
  assert.equal(formatMoney(1234.5), "$1,234.50");
  assert.equal(formatMoney(-20.01), "-$20.01");
  assert.equal(formatGradeLabel("PSA", 10), "PSA 10");
  assert.equal(formatGradeLabel("BGS", 9.5), "BGS 9.5");
  assert.equal(formatGradeLabel("PSA", 0), "PSA Auth");
  assert.equal(basisFromSource("ebay_median_comp"), "market");
  assert.equal(basisFromSource("my_value"), "my_value");
  assert.equal(basisFromSource("cost_basis"), "cost_basis");
});
