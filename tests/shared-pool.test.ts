// Shared sales pool: one collector = one vote, 3-collector threshold, outliers, account age, privacy.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIDENCE_BY_COLLECTORS,
  MAX_SALES_PER_COLLECTOR,
  MIN_ACCOUNT_AGE_DAYS,
  MIN_COLLECTORS_FOR_SHARED_VALUE,
  OUTLIER_HIGH_X,
  OUTLIER_LOW_X,
  SMALL_POOL_COLLECTORS,
} from "../config/pricing-pool";
import {
  computeFairValue,
  NOT_ENOUGH_SALES,
  othersReference,
  outsideNormalRange,
  splitOutlierVotes,
  valueLabel,
  valueSubline,
  votesOf,
  YOUR_SALES_ONLY,
  type PriceComp,
} from "../lib/pricing/fairValue";
import { accountOldEnough } from "../lib/pricing/account-age";
import { toPublicComps } from "../lib/pricing/public-comps";
import type { StoredComp } from "../lib/pricing/store";
import { VALUE_FAQ_ANSWER } from "../components/home/Faq";
import { COMMON_DEALER_RANGE, LOWBALL_FLOOR_PCT } from "../config/legacy";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const TODAY = "2026-12-03";
const daysAgo = (d: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
let seq = 0;
/** A sale entered by `user`. `mine` = the viewer entered it. */
const sale = (price: number, user: string, opts: { ago?: number; mine?: boolean; eligible?: boolean } = {}): PriceComp => ({
  id: `s${++seq}`,
  price,
  date: daysAgo(opts.ago ?? 5),
  source: "manual",
  contributor: user,
  mine: opts.mine ?? false,
  eligible: opts.eligible ?? true,
});

describe("shared pool config", () => {
  it("rules live in config/pricing-pool.ts", () => {
    assert.equal(MIN_COLLECTORS_FOR_SHARED_VALUE, 3);
    assert.equal(SMALL_POOL_COLLECTORS, 5);
    assert.equal(OUTLIER_HIGH_X, 2);
    assert.equal(OUTLIER_LOW_X, 0.5);
    assert.equal(MIN_ACCOUNT_AGE_DAYS, 14);
    assert.equal(MAX_SALES_PER_COLLECTOR, 3);
  });
  it("fair-offer range and lowball floor are unchanged", () => {
    assert.deepEqual([...COMMON_DEALER_RANGE], [0.75, 0.9]);
    assert.equal(LOWBALL_FLOOR_PCT, 0.7);
  });
});

describe("REQUIRED: one user adding 3 sales can't create a shared value", () => {
  const three = (mine: boolean) => [sale(500, "u-a", { mine }), sale(520, "u-a", { ago: 9, mine }), sale(540, "u-a", { ago: 20, mine })];
  it("everyone else sees Not enough sales yet (their own value or cost basis, never u-a's price)", () => {
    const other = computeFairValue({ comps: three(false), today: TODAY, myValue: null, costBasis: 80 });
    assert.equal(other.basis, "cost_basis");
    assert.equal(other.value, 80);
    assert.equal(other.confidence, "none");
    assert.equal(other.collectors, 0);
    assert.equal(valueSubline(other), `Cost basis · ${NOT_ENOUGH_SALES}`);
    const withOwn = computeFairValue({ comps: three(false), today: TODAY, myValue: 90, costBasis: 80 });
    assert.equal(withOwn.basis, "your_value");
    assert.equal(valueSubline(withOwn), `Your value · ${NOT_ENOUGH_SALES}`);
  });
  it("the person who added them sees only their own value, labeled Based on your sales only", () => {
    const owner = computeFairValue({ comps: three(true), today: TODAY, costBasis: 80 });
    assert.equal(owner.basis, "own_sales");
    assert.equal(owner.value, 520);
    assert.equal(owner.collectors, 1);
    assert.equal(valueSubline(owner), YOUR_SALES_ONLY);
    assert.equal(valueLabel(owner), "Your sales only");
  });
  it("even 10 sales from one person plus 1 other collector is still not shared", () => {
    const comps = [...Array.from({ length: 10 }, (_, i) => sale(300, "u-a", { ago: 1 + i })), sale(310, "u-b")];
    assert.notEqual(computeFairValue({ comps, today: TODAY }).basis, "sales");
  });
});

describe("REQUIRED: 10, 10, 1000 from different users", () => {
  const comps = () => [sale(10, "u-a"), sale(10, "u-b"), sale(1000, "u-c")];
  it("drops the 1000 vote (not the two 10s), never averages", () => {
    const { kept, outliers } = splitOutlierVotes(votesOf(comps()));
    assert.deepEqual(kept.map((v) => v.median), [10, 10]);
    assert.deepEqual(outliers.map((v) => v.median), [1000]);
  });
  it("with only 2 collectors left, others see Not enough sales yet", () => {
    const r = computeFairValue({ comps: comps(), today: TODAY, costBasis: 12 });
    assert.equal(r.basis, "cost_basis");
    assert.deepEqual(r.outliers.map((c) => c.price), [1000]);
  });
  it("with a 3rd agreeing collector the shared value is 10 (the mean would be 257.75)", () => {
    const r = computeFairValue({ comps: [...comps(), sale(11, "u-d")], today: TODAY });
    assert.equal(r.basis, "sales");
    assert.equal(r.value, 10);
    assert.equal(r.collectors, 3);
    assert.equal(r.n, 3);
    assert.deepEqual(r.outliers.map((c) => c.price), [1000]);
    assert.equal(valueSubline(r), "Based on 3 sales from 3 collectors");
  });
  it("the 1000 seller sees their own value, and the 10 sellers see theirs", () => {
    const own1000 = computeFairValue({ comps: [sale(10, "u-a"), sale(10, "u-b"), sale(1000, "u-c", { mine: true })], today: TODAY });
    assert.equal(own1000.basis, "own_sales");
    assert.equal(own1000.value, 1000);
  });
});

describe("REQUIRED: a user's own view still works with 1 sale", () => {
  it("shows that one sale as Based on your sales only", () => {
    const r = computeFairValue({ comps: [sale(250, "me", { mine: true })], today: TODAY, myValue: 200, costBasis: 150 });
    assert.equal(r.basis, "own_sales");
    assert.equal(r.value, 250);
    assert.equal(r.n, 1);
    assert.equal(valueSubline(r), YOUR_SALES_ONLY);
  });
  it("works for a brand-new account too (own view ignores account age)", () => {
    const r = computeFairValue({ comps: [sale(250, "me", { mine: true, eligible: false })], today: TODAY });
    assert.equal(r.basis, "own_sales");
    assert.equal(r.value, 250);
  });
});

describe("one collector = one vote", () => {
  it("takes each collector's median, then the median of those (not the median of raw sales)", () => {
    const comps = [sale(100, "u-a"), sale(100, "u-a", { ago: 6 }), sale(100, "u-a", { ago: 7 }), sale(120, "u-b"), sale(130, "u-c")];
    // Raw median of 100,100,100,120,130 would be 100. Votes are 100, 120, 130 → 120.
    const r = computeFairValue({ comps, today: TODAY });
    assert.equal(r.value, 120);
    assert.equal(r.collectors, 3);
    assert.equal(r.n, 5);
    assert.equal(valueSubline(r), "Based on 5 sales from 3 collectors");
  });
  it("only a collector's 3 most recent sales make up their vote", () => {
    const comps = [sale(100, "u-a", { ago: 1 }), sale(100, "u-a", { ago: 2 }), sale(100, "u-a", { ago: 3 }), sale(900, "u-a", { ago: 4 }), sale(900, "u-a", { ago: 5 }), sale(110, "u-b"), sale(105, "u-c")];
    const r = computeFairValue({ comps, today: TODAY });
    assert.equal(r.value, 105);
    assert.equal(r.n, 5);
  });
});

describe("confidence is based on collectors (M), not sales (N)", () => {
  it("3 collectors with 9 sales is Low; 5 collectors with 5 sales is Medium; 8 is High", () => {
    const nine = ["a", "b", "c"].flatMap((u, i) => [0, 1, 2].map((k) => sale(100 + i, u, { ago: 2 + k })));
    assert.equal(computeFairValue({ comps: nine, today: TODAY }).confidence, "low");
    const five = ["a", "b", "c", "d", "e"].map((u, i) => sale(100 + i, u));
    assert.equal(computeFairValue({ comps: five, today: TODAY }).confidence, "medium");
    const eight = Array.from({ length: CONFIDENCE_BY_COLLECTORS.high }, (_, i) => sale(100 + i, `u${i}`));
    assert.equal(computeFairValue({ comps: eight, today: TODAY }).confidence, "high");
  });
});

describe("outliers", () => {
  it("under 5 collectors: drops a vote under 0.5x the others' median", () => {
    const r = computeFairValue({ comps: [sale(100, "a"), sale(105, "b"), sale(110, "c"), sale(40, "d")], today: TODAY });
    assert.equal(r.value, 105);
    assert.deepEqual(r.outliers.map((c) => c.price), [40]);
  });
  it("keeps votes inside 0.5x–2x", () => {
    const r = computeFairValue({ comps: [sale(100, "a"), sale(150, "b"), sale(190, "c")], today: TODAY });
    assert.equal(r.collectors, 3);
    assert.equal(r.value, 150);
  });
  it("5+ collectors: Tukey fences on the votes", () => {
    const r = computeFairValue({ comps: [98, 99, 100, 101, 102, 500].map((p, i) => sale(p, `u${i}`)), today: TODAY });
    assert.equal(r.value, 100);
    assert.equal(r.collectors, 5);
    assert.deepEqual(r.outliers.map((c) => c.price), [500]);
  });
});

describe("abuse brakes", () => {
  it("sales from accounts under 14 days old don't count toward shared values", () => {
    const comps = [sale(100, "old-a"), sale(102, "old-b"), sale(500, "new-c", { eligible: false }), sale(510, "new-d", { eligible: false })];
    const r = computeFairValue({ comps, today: TODAY, costBasis: 50 });
    assert.equal(r.basis, "cost_basis");
    const r3 = computeFairValue({ comps: [...comps, sale(101, "old-e")], today: TODAY });
    assert.equal(r3.basis, "sales");
    assert.equal(r3.value, 101);
    assert.equal(r3.collectors, 3);
  });
  it("account age uses profiles.created_at with a 14-day cutoff", () => {
    const now = Date.parse("2026-12-03T12:00:00Z");
    assert.equal(accountOldEnough("2026-11-19T12:00:00Z", now), true);
    assert.equal(accountOldEnough("2026-11-20T12:00:00Z", now), false);
    assert.equal(accountOldEnough(null, now), false);
    assert.equal(accountOldEnough("not a date", now), false);
  });
  it("auto-flag: a new sale over 2x or under 0.5x the other collectors' median", () => {
    const others = [sale(100, "a"), sale(110, "b"), sale(90, "c")];
    const ref = othersReference(others, TODAY, null);
    assert.equal(ref, 100);
    assert.equal(outsideNormalRange(201, ref), true);
    assert.equal(outsideNormalRange(49, ref), true);
    assert.equal(outsideNormalRange(199, ref), false);
    assert.equal(outsideNormalRange(500, null), false, "no other collectors yet: nothing to compare");
  });
  it("report and auto-flag storage is an add-only new table (migration 014, not applied)", () => {
    const sql = read("supabase/migrations/014_price_comp_flags.sql").replace(/--.*$/gm, "");
    assert.match(sql, /create table if not exists public\.price_comp_flags/);
    assert.doesNotMatch(sql, /\bdrop\b/i);
    for (const m of sql.matchAll(/alter table\s+([\w.]+)/gi)) assert.ok(["public.price_comp_flags", "public.price_comp_review", "public.price_comp_review_log"].includes(m[1]!), m[1]);
  });
  it("Report this sale button and admin list exist; the 3-per-collector cap stays", () => {
    assert.match(read("components/pricing/SlabPricingPanel.tsx"), /aria-label="Report this sale"/);
    assert.match(read("app/actions/pricing.ts"), /export async function reportManualComp/);
    assert.match(read("app/admin/sales/page.tsx"), /requireAdminPage/);
  });
});

describe("privacy: contributor ids never reach the browser", () => {
  const stored = (price: number, user: string, eligible = true): StoredComp => ({ id: `p${++seq}`, price, date: daysAgo(4), source: "manual", contributor: `hash-${user}`, url: `https://example.com/${user}`, addedBy: user, eligible });
  it("public comps carry no contributor id, no one else's link, and are reportable", () => {
    const comps = [stored(100, "me"), stored(101, "u-b"), stored(102, "u-c")];
    const r = computeFairValue({ comps: comps.map((c) => ({ ...c, mine: c.addedBy === "me" })), today: TODAY });
    const pub = toPublicComps(comps, r, "me");
    for (const c of pub) {
      assert.equal("contributor" in c, false);
      assert.equal("addedBy" in c, false);
      if (!c.mine) {
        assert.equal(c.url, null);
        assert.equal(c.reportable, true);
      } else assert.equal(c.reportable, false);
    }
    assert.equal(JSON.stringify(pub).includes("hash-"), false);
  });
  it("below the threshold, other people's sales aren't sent at all (only your own)", () => {
    const comps = [stored(100, "me"), stored(101, "u-b")];
    const r = computeFairValue({ comps: comps.map((c) => ({ ...c, mine: c.addedBy === "me" })), today: TODAY });
    const pub = toPublicComps(comps, r, "me");
    assert.deepEqual(pub.map((c) => c.mine), [true]);
  });
  it("sales from too-new accounts aren't shown to others", () => {
    const comps = [stored(100, "a"), stored(101, "b"), stored(102, "c"), stored(103, "new", false)];
    const r = computeFairValue({ comps, today: TODAY });
    assert.equal(toPublicComps(comps, r, "viewer").length, 3);
  });
});

describe("FAQ explains it in plain words", () => {
  it("covers one vote, the 3-collector rule, the labels, outliers, new accounts and reporting", () => {
    for (const re of [/one vote/, /at least 3 different collectors/, /"Based on your sales only"/, /"Not enough sales yet"/, /"Based on N sales from M collectors"/, /more than double or less than half/, /less than 14 days old/, /report a sale/, /shared anonymously/]) {
      assert.match(VALUE_FAQ_ANSWER, re);
    }
  });
});
