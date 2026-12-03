import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { certFromScan } from "../lib/certs/certFromScan";
import { verifyLink } from "../lib/certs/verify";
import { signUnsubscribeToken, verifyUnsubscribeToken } from "../lib/pricing/unsubscribe";
import { renderWantDigest } from "../lib/pricing/digest";
import { PAID_LINK_DISCLOSURE } from "../lib/pricing/disclosure";

describe("slab scan → cert number", () => {
  it("reads a Code 128 cert", () => {
    const r = certFromScan("12345678", "code_128");
    assert.ok(r.ok);
    assert.equal(r.certNumber, "12345678");
    assert.equal(r.confirm, null);
  });
  it("ITF zero padding asks the user to confirm", () => {
    const r = certFromScan("05510232", "itf");
    assert.ok(r.ok);
    assert.equal(r.certNumber, "5510232");
    assert.deepEqual(r.confirm, { read: "05510232", suggested: "5510232" });
  });
  it("PSA QR link gives the cert and a PSA hint", () => {
    const r = certFromScan("https://www.psacard.com/cert/87654321/", "qr_code");
    assert.ok(r.ok);
    assert.equal(r.certNumber, "87654321");
    assert.equal(r.graderHint, "PSA");
    assert.equal(r.checkPrinted, false);
  });
  it("rejects non-cert codes", () => {
    assert.equal(certFromScan("https://example.com/promo", "qr_code").ok, false);
    assert.equal(certFromScan("ABC-123", "code_39").ok, false);
    assert.equal(certFromScan("123", "code_128").ok, false);
    assert.equal(certFromScan("00000000", "itf").ok, false);
    assert.equal(certFromScan("", "code_128").ok, false);
  });
  it("verify links per grader", () => {
    assert.equal(verifyLink("PSA", "123456").url, "https://www.psacard.com/cert/123456");
    assert.equal(verifyLink("CGC", "123456").url, "https://www.cgccards.com/certlookup/123456/");
    assert.equal(verifyLink("SGC", "123456").deepLink, false);
    assert.equal(verifyLink("BGS", "123456").deepLink, false);
  });
});

describe("alert emails", () => {
  const id = "3f2b6a1e-9c7d-4e2a-8b1f-0a1b2c3d4e5f";
  it("unsubscribe tokens verify and reject forgeries", () => {
    const t = signUnsubscribeToken(id, "s3cret-test");
    assert.equal(verifyUnsubscribeToken(t, "s3cret-test"), id);
    assert.equal(verifyUnsubscribeToken(t, "other"), null);
    assert.equal(verifyUnsubscribeToken(t.slice(0, -2) + "xx", "s3cret-test"), null);
    assert.equal(verifyUnsubscribeToken(null, "s3cret-test"), null);
  });
  it("digest has the disclosure, unsubscribe, address and one-click headers", () => {
    const d = renderWantDigest({
      alerts: [{ id: "a1", title: "Wemby <PSA 10>", price: 399, why: "Name ✓" }],
      siteUrl: "https://getslabvault.com",
      unsubscribeUrl: "https://getslabvault.com/api/unsubscribe?t=x",
      mailingAddress: "123 Test St",
    });
    assert.ok(d.html.includes(PAID_LINK_DISCLOSURE));
    assert.ok(d.html.includes("&lt;PSA 10&gt;"));
    assert.ok(d.text.includes("123 Test St"));
    assert.equal(d.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    assert.ok(d.html.includes("https://getslabvault.com/go/a1?s=email"));
  });
});
