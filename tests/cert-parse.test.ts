import { test } from "node:test";
import assert from "node:assert/strict";
import { certDigits, parseCertInput, sameSlab } from "../lib/cert-parse";

test("plain PSA cert", () => {
  assert.deepEqual(parseCertInput("91827304"), { ok: true, grader: "PSA", certNumber: "91827304", graderDetected: false });
});

test("strips spaces, dashes and # but keeps leading zeros", () => {
  const r = parseCertInput(" #0012-345 678 ", "BGS");
  assert.ok(r.ok);
  assert.equal(r.ok && r.certNumber, "0012345678");
  assert.equal(certDigits("12-34 56"), "123456");
});

test("grader prefix in the text wins over the dropdown", () => {
  const r = parseCertInput("BGS #0012345678", "PSA");
  assert.ok(r.ok && r.grader === "BGS" && r.graderDetected && r.certNumber === "0012345678");
  const s = parseCertInput("sgc 1234567-001", "PSA");
  assert.ok(s.ok && s.grader === "SGC" && s.certNumber === "1234567001");
  const b = parseCertInput("Beckett 0012345678");
  assert.ok(b.ok && b.grader === "BGS");
  const p = parseCertInput("PSA cert no 91827304", "CGC");
  assert.ok(p.ok && p.grader === "PSA" && p.certNumber === "91827304");
});

test("grader verification URLs", () => {
  const r = parseCertInput("https://www.psacard.com/cert/91827304/psa", "SGC");
  assert.ok(r.ok && r.grader === "PSA" && r.certNumber === "91827304" && r.graderDetected);
  const c = parseCertInput("https://www.cgccards.com/certlookup/4012345001/", "PSA");
  assert.ok(c.ok && c.grader === "CGC" && c.certNumber === "4012345001");
});

test("length rules per grader", () => {
  const short = parseCertInput("12345", "PSA");
  assert.ok(!short.ok && /6–10 digits/.test(short.error));
  const long = parseCertInput("12345678901", "PSA");
  assert.ok(!long.ok);
  assert.ok(parseCertInput("123456789012", "CGC").ok);
  assert.ok(!parseCertInput("1234567890123", "SGC").ok);
});

test("rejects empty, letters, and all zeros", () => {
  assert.ok(!parseCertInput("").ok);
  assert.ok(!parseCertInput("   ").ok);
  assert.ok(!parseCertInput("ABC123456").ok);
  assert.ok(!parseCertInput("PSA 12A45678").ok);
  assert.ok(!parseCertInput("00000000").ok);
  assert.ok(!parseCertInput("9".repeat(201)).ok);
});

test("duplicate detection compares grader + digits", () => {
  const owned = { grader: "PSA", cert_number: "91827304" };
  assert.ok(sameSlab(owned, { grader: "PSA", certNumber: "9182-7304" }));
  assert.ok(!sameSlab(owned, { grader: "BGS", certNumber: "91827304" }));
  assert.ok(!sameSlab(owned, { grader: "PSA", certNumber: "91827305" }));
  assert.ok(!sameSlab({ grader: "PSA", cert_number: "MANUAL-X" }, { grader: "PSA", certNumber: "" }));
});
