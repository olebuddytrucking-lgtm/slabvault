import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeCsv, CSV_TEMPLATE, parseCsv } from "../lib/csv-import";

test("template parses cleanly", () => {
  const r = analyzeCsv(CSV_TEMPLATE);
  assert.deepEqual(r.headerMissing, []);
  assert.equal(r.rows.length, 3);
  assert.ok(r.rows.every((x) => x.ok), JSON.stringify(r.rows));
  const first = r.rows[0]!;
  assert.ok(first.ok && first.slab.myValue === 1450 && first.slab.vault === "psa_vault" && first.slab.purchaseDate === "2024-01-15");
});

test("quoted fields, aliases and errors", () => {
  const csv = 'Grading Company,Grade,Cert #,Card Name,Cost,Purchase Date,Current Value\nPSA,"GEM MT 10",111,"Smith, John",$1,200.50,1/5/2024,\nXYZ,11,222,,abc,2024-13-01,\nPSA,9,111,Dup,5,,\n';
  const rows = parseCsv(csv);
  assert.equal(rows[1]![3], "Smith, John");
  const r = analyzeCsv('Grading Company,Grade,Cert #,Card Name,Cost,Purchase Date,Current Value\nPSA,"GEM MT 10",111,"Smith, John","$1,200.50",1/5/2024,\nXYZ,11,222,,abc,2024-13-01,\nPSA,9,111,Dup,5,,\n');
  const [a, b, c] = r.rows;
  assert.ok(a!.ok && a!.slab.grade === 10 && a!.slab.cost === 1200.5 && a!.slab.purchaseDate === "2024-01-05");
  assert.ok(!b!.ok && b!.errors.length >= 4);
  assert.ok(!c!.ok && c!.errors[0]!.includes("Duplicate"));
});

test("missing required headers", () => {
  assert.deepEqual(analyzeCsv("year,set\n2020,Prizm\n").headerMissing, ["card_name", "grader", "grade"]);
});
