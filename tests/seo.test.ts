import assert from "node:assert/strict";
import test from "node:test";
import robots from "../app/robots";
import sitemap from "../app/sitemap";

test("sitemap lists only public pages, each with lastmod", () => {
  const entries = sitemap();
  const paths = entries.map((e) => new URL(e.url).pathname);
  for (const p of ["/", "/get", "/calculator", "/terms", "/privacy", "/support"]) assert.ok(paths.includes(p), p);
  for (const bad of ["/login", "/settings", "/admin", "/checkout", "/api", "/auth"]) {
    assert.ok(!paths.some((p) => p === bad || p.startsWith(bad + "/")), bad);
  }
  for (const e of entries) assert.match(String(e.lastModified), /^\d{4}-\d{2}-\d{2}$/);
});

test("robots blocks private routes and points to the sitemap", () => {
  const r = robots();
  const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
  const dis = ([] as string[]).concat(rule?.disallow ?? []);
  for (const p of ["/admin", "/api/", "/auth/", "/checkout", "/settings", "/login", "/go/"]) assert.ok(dis.includes(p), p);
  assert.match(String(r.sitemap), /\/sitemap\.xml$/);
});
