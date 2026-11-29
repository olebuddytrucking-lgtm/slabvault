import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  AUTH_RATE_PER_EMAIL,
  AUTH_RATE_WINDOW_MS,
  clientIp,
  hitRateLimit,
  resetAuthRateLimitForTests,
} from "../lib/services/auth-rate-limit";
import { normalizeEmail, renderResetEmail, RESET_TOKEN_TTL_MINUTES, safeNext } from "../lib/services/password-reset-shared";

describe("normalizeEmail", () => {
  it("trims and lowercases a valid address", () => {
    assert.equal(normalizeEmail("  Ava@Example.COM "), "ava@example.com");
  });
  it("rejects missing or malformed addresses", () => {
    assert.equal(normalizeEmail(""), null);
    assert.equal(normalizeEmail("not-an-email"), null);
    assert.equal(normalizeEmail("a@b"), null);
  });
});

describe("safeNext", () => {
  it("allows only known in-app paths", () => {
    assert.equal(safeNext("/reset-password"), "/reset-password");
    assert.equal(safeNext("/"), "/");
    assert.equal(safeNext("/login"), "/");
    assert.equal(safeNext("//evil.com"), "/");
    assert.equal(safeNext("https://evil.com"), "/");
    assert.equal(safeNext(null), "/");
  });
});

describe("renderResetEmail", () => {
  it("includes the link, expiry, and no raw user data beyond the url", () => {
    const url = "https://slabvault-app.vercel.app/auth/callback?token_hash=abc&type=recovery&next=/reset-password";
    const mail = renderResetEmail(url);
    assert.match(mail.subject, /reset/i);
    assert.ok(mail.text.includes(url));
    assert.ok(mail.html.includes("Set a new password"));
    assert.ok(mail.html.includes(url.replaceAll("&", "&amp;")));
    assert.ok(mail.text.includes(String(RESET_TOKEN_TTL_MINUTES)));
    assert.ok(mail.html.includes("expires"));
    assert.ok(!mail.html.includes("<script"));
  });
  it("escapes a malicious url", () => {
    const mail = renderResetEmail('https://example.com/callback?q="><script>alert(1)</script>');
    assert.ok(!mail.html.includes("<script>alert(1)</script>"));
    assert.ok(mail.html.includes("&quot;") || mail.html.includes("&#39;") || mail.html.includes("&lt;"));
  });
});

describe("hitRateLimit", () => {
  afterEach(() => resetAuthRateLimitForTests());

  it("allows up to the limit and then blocks", () => {
    const now = 1_000_000;
    for (let i = 0; i < AUTH_RATE_PER_EMAIL; i++) {
      const r = hitRateLimit("email:a@b.co", AUTH_RATE_PER_EMAIL, now + i);
      assert.equal(r.ok, true);
    }
    const blocked = hitRateLimit("email:a@b.co", AUTH_RATE_PER_EMAIL, now + AUTH_RATE_PER_EMAIL);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.ok(blocked.retryAfterSec > 0);
  });

  it("resets after the window", () => {
    const now = 2_000_000;
    for (let i = 0; i < AUTH_RATE_PER_EMAIL; i++) {
      hitRateLimit("email:c@d.co", AUTH_RATE_PER_EMAIL, now);
    }
    const later = hitRateLimit("email:c@d.co", AUTH_RATE_PER_EMAIL, now + AUTH_RATE_WINDOW_MS + 1);
    assert.equal(later.ok, true);
  });
});

describe("clientIp", () => {
  it("uses the first x-forwarded-for hop", () => {
    assert.equal(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" })), "1.2.3.4");
  });
});

it("safeNext allows only plan checkout queries", async () => {
  const { safeNext } = await import("../lib/services/password-reset-shared");
  assert.equal(safeNext("/checkout?plan=pro"), "/checkout?plan=pro");
  assert.equal(safeNext("/checkout?plan=flipper"), "/checkout?plan=flipper");
  assert.equal(safeNext("/checkout?plan=evil"), "/");
  assert.equal(safeNext("//evil.com/checkout?plan=pro"), "/");
});
