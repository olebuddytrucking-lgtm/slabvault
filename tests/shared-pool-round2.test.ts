// Shared sales pool, round 2: sale age limit, report rules (one per user, no self-report, daily limit, auto-hide), copy.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_REPORTS_PER_DAY, MAX_SALE_AGE_DAYS, MIN_ACCOUNT_AGE_DAYS, REPORTS_TO_HIDE } from "../config/pricing-pool";
import { computeFairValue, NOT_ENOUGH_SALES, valueSubline, type PriceComp } from "../lib/pricing/fairValue";
import { accountOldEnough } from "../lib/pricing/account-age";
import { toPublicComps } from "../lib/pricing/public-comps";
import { hiddenReason, submitReport, type ReportStore, type ReviewStatus } from "../lib/pricing/report-rules";
import type { StoredComp } from "../lib/pricing/store";
import { VALUE_FAQ_ANSWER } from "../components/home/Faq";
import { VALUE_SOURCE_SENTENCE_SHARED } from "../lib/value-source";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const TODAY = "2026-12-04";
const daysAgo = (d: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
let seq = 0;
const sale = (price: number, user: string, opts: { ago?: number; mine?: boolean; eligible?: boolean; hidden?: boolean } = {}): PriceComp => ({
  id: `r${++seq}`,
  price,
  date: daysAgo(opts.ago ?? 5),
  source: "manual",
  contributor: user,
  mine: opts.mine ?? false,
  eligible: opts.eligible ?? true,
  hidden: opts.hidden ?? false,
});
const pool3 = () => [sale(100, "a"), sale(102, "b"), sale(104, "c")];

describe("round 2 config: one number each", () => {
  it("numbers", () => {
    assert.equal(MAX_SALE_AGE_DAYS, 90);
    assert.equal(MIN_ACCOUNT_AGE_DAYS, 14);
    assert.equal(MAX_REPORTS_PER_DAY, 10);
    assert.equal(REPORTS_TO_HIDE, 3);
  });
  it("the 90-day limit is one constant: the math, the copy and the page all read it", () => {
    assert.ok(!/\b90\b/.test(read("lib/pricing/fairValue.ts").replace(/\/\/.*$/gm, "")), "fairValue.ts hard-codes 90");
    assert.ok(!/WIDE_WINDOW|180/.test(read("lib/pricing/fairValue.ts").replace(/\/\/.*$/gm, "")), "no widened window any more");
    assert.match(read("components/home/Faq.tsx"), /\$\{MAX_SALE_AGE_DAYS\}/);
    assert.match(read("components/pricing/SlabPricingPanel.tsx"), /\{MAX_SALE_AGE_DAYS\}/);
    assert.match(read("app/privacy/page.tsx"), /\{MAX_SALE_AGE_DAYS\}/);
  });
});

describe("REQUIRED: one user adds 50 sales and the value doesn't move", () => {
  const fifty = (price: number, user = "spammer", mine = false) => Array.from({ length: 50 }, (_, i) => sale(price, user, { ago: 1 + (i % 80), mine }));
  it("alone, 50 sales make no shared value for anyone else", () => {
    const r = computeFairValue({ comps: fifty(5000), today: TODAY, costBasis: 70 });
    assert.equal(r.basis, "cost_basis");
    assert.equal(r.value, 70);
    assert.equal(valueSubline(r), "Cost basis · Not enough sales yet");
  });
  it("on top of a 3-collector pool, 50 wild sales leave the value exactly where it was", () => {
    const base = computeFairValue({ comps: pool3(), today: TODAY });
    const r = computeFairValue({ comps: [...pool3(), ...fifty(10_000)], today: TODAY });
    assert.equal(base.value, 102);
    assert.equal(r.value, base.value);
    assert.equal(r.collectors, 3, "the spammer's vote is dropped as an outlier");
  });
  it("50 sales count as one vote, same as 1 sale", () => {
    const one = computeFairValue({ comps: [...pool3(), sale(110, "x")], today: TODAY });
    const many = computeFairValue({ comps: [...pool3(), ...fifty(110, "x")], today: TODAY });
    assert.equal(many.value, one.value);
    assert.equal(many.collectors, one.collectors);
    assert.equal(many.n, 6, "3 + at most 3 of the spammer's sales");
  });
  it("51 sales from only 2 people is still just 2 collectors: no shared value", () => {
    const r = computeFairValue({ comps: [sale(100, "a"), ...fifty(100, "spammer")], today: TODAY, costBasis: 70 });
    assert.equal(r.basis, "cost_basis");
    assert.equal(r.collectors, 0);
  });
});

describe("REQUIRED: 2 collectors shows Not enough sales yet", () => {
  it("any number of sales from 2 collectors", () => {
    const comps = [sale(100, "a"), sale(101, "a"), sale(102, "a"), sale(100, "b"), sale(103, "b")];
    const r = computeFairValue({ comps, today: TODAY, costBasis: 90 });
    assert.notEqual(r.basis, "sales");
    assert.equal(valueSubline(r), `Cost basis · ${NOT_ENOUGH_SALES}`);
    assert.equal(NOT_ENOUGH_SALES, "Not enough sales yet");
    const mine = computeFairValue({ comps: [sale(100, "a", { mine: true }), sale(100, "b")], today: TODAY });
    assert.equal(mine.basis, "own_sales", "the one who added a sale sees Based on your sales only");
  });
});

describe("REQUIRED: a 13-day-old account isn't counted", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  const createdDaysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
  it("13 days is too new, 14 is old enough", () => {
    assert.equal(accountOldEnough(createdDaysAgo(13), now), false);
    assert.equal(accountOldEnough(createdDaysAgo(14), now), true);
  });
  it("with 2 old accounts and 1 thirteen-day-old account there is no shared value", () => {
    const young = accountOldEnough(createdDaysAgo(13), now);
    const comps = [sale(100, "a"), sale(102, "b"), sale(104, "c", { eligible: young })];
    const r = computeFairValue({ comps, today: TODAY, costBasis: 60 });
    assert.equal(r.basis, "cost_basis");
    const fourteen = accountOldEnough(createdDaysAgo(14), now);
    assert.equal(computeFairValue({ comps: [sale(100, "a"), sale(102, "b"), sale(104, "c", { eligible: fourteen })], today: TODAY }).basis, "sales");
  });
  it("their sales stay hidden from other people too", () => {
    const comps = [{ ...sale(104, "c", { eligible: false }), url: null, addedBy: "c" } as StoredComp, { ...sale(100, "a"), url: null, addedBy: "a" } as StoredComp];
    const r = computeFairValue({ comps, today: TODAY });
    assert.equal(toPublicComps(comps, r, "viewer").length, 0);
  });
});

describe("REQUIRED: a sale older than the age limit isn't counted", () => {
  it("90 days old counts, 91 days old doesn't", () => {
    const inside = computeFairValue({ comps: [sale(100, "a", { ago: 90 }), sale(102, "b"), sale(104, "c")], today: TODAY });
    assert.equal(inside.basis, "sales");
    assert.equal(inside.n, 3);
    const outside = computeFairValue({ comps: [sale(100, "a", { ago: MAX_SALE_AGE_DAYS + 1 }), sale(102, "b"), sale(104, "c")], today: TODAY, costBasis: 60 });
    assert.equal(outside.basis, "cost_basis", "only 2 collectors are inside the window");
  });
  it("an old sale can't move the value, and the window never widens to rescue a small pool", () => {
    const r = computeFairValue({ comps: [...pool3(), sale(9999, "old", { ago: 200 }), sale(1, "older", { ago: 120 })], today: TODAY });
    assert.equal(r.value, 102);
    assert.equal(r.collectors, 3);
    assert.equal(r.windowDays, 90);
  });
  it("your own old sale doesn't make your own value either", () => {
    const r = computeFairValue({ comps: [sale(500, "me", { ago: 120, mine: true })], today: TODAY, costBasis: 70 });
    assert.equal(r.basis, "cost_basis");
  });
});

/** A fake store that behaves like the database: the unique constraint on (comp, reporter), distinct reporters. Every reporter is trusted here (trust has its own tests in trusted-reports.test.ts). */
function fakeStore(comps: Record<string, string | null>) {
  const flags: { compId: string; reportedBy: string; at: number }[] = [];
  const reviews: Record<string, ReviewStatus> = {};
  let clock = Date.parse("2026-12-04T12:00:00Z");
  const store: ReportStore = {
    async getCompPool(id) { return id in comps ? { addedBy: comps[id]! } : null; },
    async countReportsBy(userId, sinceIso) { return flags.filter((f) => f.reportedBy === userId && new Date(f.at).toISOString() >= sinceIso).length; },
    async flagComp(compId, _reason, by) {
      if (flags.some((f) => f.compId === compId && f.reportedBy === by)) return { status: "duplicate" };
      flags.push({ compId, reportedBy: by, at: clock });
      return { status: "ok", counted: true };
    },
    async compReportState(compId) { const n = new Set(flags.filter((f) => f.compId === compId).map((f) => f.reportedBy)).size; return { countedReports: n, totalReports: n, review: reviews[compId] ?? null }; },
  };
  return { store, flags, reviews, tick: (ms: number) => { clock += ms; }, now: () => clock };
}

describe("report rules", () => {
  it("a duplicate report (same user, same sale) is rejected", async () => {
    const f = fakeStore({ s1: "owner" });
    assert.equal((await submitReport(f.store, { compId: "s1", reporterId: "u1", now: f.now() })).ok, true);
    const again = await submitReport(f.store, { compId: "s1", reporterId: "u1", now: f.now() });
    assert.deepEqual([again.ok, !again.ok && again.code], [false, "duplicate"]);
    assert.equal(f.flags.length, 1);
  });
  it("a self-report is rejected", async () => {
    const f = fakeStore({ s1: "owner" });
    const r = await submitReport(f.store, { compId: "s1", reporterId: "owner", now: f.now() });
    assert.deepEqual([r.ok, !r.ok && r.code], [false, "own_sale"]);
    assert.equal(f.flags.length, 0);
  });
  it("a missing sale is rejected", async () => {
    const r = await submitReport(fakeStore({}).store, { compId: "nope", reporterId: "u1" });
    assert.deepEqual([r.ok, !r.ok && r.code], [false, "not_found"]);
  });
  it(`the daily limit is enforced: ${MAX_REPORTS_PER_DAY} reports in 24 hours, the next one is refused`, async () => {
    const comps = Object.fromEntries(Array.from({ length: MAX_REPORTS_PER_DAY + 3 }, (_, i) => [`s${i}`, `owner${i}`]));
    const f = fakeStore(comps);
    for (let i = 0; i < MAX_REPORTS_PER_DAY; i++) assert.equal((await submitReport(f.store, { compId: `s${i}`, reporterId: "busy", now: f.now() })).ok, true, `report ${i + 1}`);
    const over = await submitReport(f.store, { compId: `s${MAX_REPORTS_PER_DAY}`, reporterId: "busy", now: f.now() });
    assert.deepEqual([over.ok, !over.ok && over.code], [false, "daily_limit"]);
    // someone else is unaffected, and the limit lifts after 24 hours
    assert.equal((await submitReport(f.store, { compId: "s0", reporterId: "other", now: f.now() })).ok, true);
    f.tick(24 * 3_600_000 + 1000);
    assert.equal((await submitReport(f.store, { compId: `s${MAX_REPORTS_PER_DAY}`, reporterId: "busy", now: f.now() })).ok, true);
  });
  it(`auto-hide happens at ${REPORTS_TO_HIDE} DIFFERENT reporters, not before, and repeats by one user never add up`, async () => {
    const f = fakeStore({ s1: "owner" });
    const r1 = await submitReport(f.store, { compId: "s1", reporterId: "u1", now: f.now() });
    const r2 = await submitReport(f.store, { compId: "s1", reporterId: "u2", now: f.now() });
    await submitReport(f.store, { compId: "s1", reporterId: "u2", now: f.now() }); // duplicate: ignored
    assert.deepEqual([r1.ok && r1.hidden, r2.ok && r2.hidden], [false, false]);
    assert.equal(hiddenReason(2, null), null);
    const r3 = await submitReport(f.store, { compId: "s1", reporterId: "u3", now: f.now() });
    assert.equal(r3.ok && r3.hidden, true);
    assert.equal(hiddenReason(REPORTS_TO_HIDE, null), "review");
  });
  it("admin decisions: restore puts it back for good, remove keeps it hidden", () => {
    assert.equal(hiddenReason(REPORTS_TO_HIDE + 5, "restored"), null);
    assert.equal(hiddenReason(0, "removed"), "removed");
    assert.equal(hiddenReason(1, null), null);
  });
});

describe("a hidden sale", () => {
  const stored = (c: PriceComp, addedBy: string, hiddenReasonValue: "review" | "removed" | null = null): StoredComp => ({ ...c, url: null, addedBy, hiddenReason: hiddenReasonValue });
  it("is out of every value (shared and own), and the next sale takes its place", () => {
    const hiddenSale = sale(104, "c", { hidden: true });
    assert.equal(computeFairValue({ comps: [sale(100, "a"), sale(102, "b"), hiddenSale], today: TODAY, costBasis: 60 }).basis, "cost_basis");
    assert.equal(computeFairValue({ comps: [sale(100, "a"), sale(102, "b"), hiddenSale, sale(108, "d")], today: TODAY }).value, 102);
    assert.equal(computeFairValue({ comps: [sale(100, "me", { mine: true, hidden: true })], today: TODAY, costBasis: 60 }).basis, "cost_basis");
    // the hidden sale doesn't use up the seller's 3-sale cap either
    const r = computeFairValue({ comps: [sale(100, "a"), sale(102, "b"), sale(104, "c", { hidden: true, ago: 1 }), sale(104, "c", { ago: 2 }), sale(104, "c", { ago: 3 }), sale(104, "c", { ago: 4 }), sale(104, "c", { ago: 6 })], today: TODAY });
    assert.equal(r.n, 5);
  });
  it("is never sent to anyone but the person who added it, who sees why it's hidden", () => {
    const comps = [stored(sale(100, "a"), "a"), stored(sale(102, "b"), "b"), stored(sale(104, "c"), "c"), stored(sale(106, "d", { hidden: true }), "d", "review")];
    const r = computeFairValue({ comps, today: TODAY });
    const others = toPublicComps(comps, r, "viewer");
    assert.equal(others.length, 3);
    assert.ok(!others.some((c) => c.price === 106));
    const owner = toPublicComps(comps, r, "d");
    const mineRow = owner.find((c) => c.price === 106)!;
    assert.equal(mineRow.hidden, "review");
    assert.equal(mineRow.used, false);
    assert.ok(others.every((c) => c.hidden === null), "no one else learns a sale was reported");
  });
});

describe("migration 014 (not applied) is add-only and enforces one report per user per sale", () => {
  const sql = read("supabase/migrations/014_price_comp_flags.sql").replace(/--.*$/gm, "");
  const NEW_TABLES = ["public.price_comp_flags", "public.price_comp_review", "public.price_comp_review_log"];
  it("unique constraint, review and log tables, no destructive statements, only its own new tables are altered", () => {
    assert.match(sql, /constraint price_comp_flags_one_report_per_user unique \(comp_id, reported_by\)/);
    assert.match(sql, /create table if not exists public\.price_comp_review\b/);
    assert.match(sql, /create table if not exists public\.price_comp_review_log/);
    assert.match(sql, /status\s+text not null check \(status in \('restored', 'removed'\)\)/);
    assert.doesNotMatch(sql, /\bdrop\b/i);
    assert.doesNotMatch(sql, /\btruncate\b/i);
    assert.doesNotMatch(sql, /\bdelete\s+from\b/i);
    assert.doesNotMatch(sql, /\bupdate\s+public\./i);
    for (const m of sql.matchAll(/alter table\s+([\w.]+)/gi)) assert.ok(NEW_TABLES.includes(m[1]!), m[1]);
    for (const m of sql.matchAll(/alter table\s+[\w.]+\s+(\w+ \w+ \w+ \w+)/gi)) assert.equal(m[1]!.toLowerCase(), "enable row level security");
  });
  it("RLS is on for every new table, nothing for anon or signed-in users, and no policies grant access", () => {
    for (const t of NEW_TABLES) {
      assert.match(sql, new RegExp(`alter table ${t.replace(".", "\\.")}\\s+enable row level security`), t);
      assert.match(sql, new RegExp(`revoke all on [^;]*${t.replace(".", "\\.")}[^;]* from anon`), `${t} anon`);
      assert.match(sql, new RegExp(`revoke all on [^;]*${t.replace(".", "\\.")}[^;]* from authenticated`), `${t} authenticated`);
    }
    assert.doesNotMatch(sql, /create policy/i, "reports and admin tables are service-role only: no policy for any client");
    assert.doesNotMatch(sql, /grant\s+(select|insert|update|delete|all)[^;]*\bto\s+(anon|authenticated|public)\b/i);
  });
  it("self-reports and the daily limit are enforced in SQL with the same numbers as config", () => {
    assert.match(sql, /message = 'self_report'/);
    assert.match(sql, /message = 'daily_report_limit'/);
    assert.match(sql, new RegExp(`interval '24 hours'\\) >= ${MAX_REPORTS_PER_DAY}\\b`));
    assert.match(sql, new RegExp(`created_at <= now\\(\\) - interval '${MIN_ACCOUNT_AGE_DAYS} days'`));
    assert.match(sql, new RegExp(`if n >= ${REPORTS_TO_HIDE} and`));
    assert.match(sql, /unique index if not exists price_comp_review_log_hidden_uq/);
  });
  it("the functions are service-role only", () => {
    for (const f of ["price_comp_admin_decide\\(uuid, text, uuid\\)", "price_comp_auto_restore\\(integer\\)"]) {
      assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\s+from public, anon, authenticated`));
      assert.match(sql, new RegExp(`grant execute on function public\\.${f}\\s+to service_role`));
    }
    assert.match(sql, /p_days integer default 14/);
  });
  it("doesn't reuse another migration's number", () => {
    const nums = readdirSync(join(root, "supabase/migrations")).map((f) => f.slice(0, 3));
    assert.equal(new Set(nums).size, nums.length);
  });
});

describe("copy", () => {
  it("FAQ starts with the Terms wording and states the age limit, report limit and auto-hide", () => {
    assert.ok(VALUE_FAQ_ANSWER.startsWith(VALUE_SOURCE_SENTENCE_SHARED));
    assert.match(VALUE_SOURCE_SENTENCE_SHARED, /sales you and other collectors add/);
    assert.match(VALUE_FAQ_ANSWER, /Only sales from the last 90 days count/);
    assert.match(VALUE_FAQ_ANSWER, /up to 10 reports a day/);
    assert.match(VALUE_FAQ_ANSWER, /If 3 different established accounts \(at least 14 days old, with a sale or slab added\) report the same sale, it is hidden from every value until we review it/);
  });
  it("the chart line, the FAQ and Terms say the same thing about where values come from", () => {
    assert.match(read("components/pricing/SlabPricingPanel.tsx"), /VALUE_SOURCE_SENTENCE_SHARED\} Only sales from the last \{MAX_SALE_AGE_DAYS\} days count\./);
    assert.match(read("app/terms/page.tsx"), /VALUE_SOURCE_SENTENCE_SHARED/);
    assert.match(read("app/terms/page.tsx"), /\(sales you and other collectors add\)/);
    assert.doesNotMatch(read("app/terms/page.tsx"), /sold prices you and others add/);
  });
  it("sales list has a Show all control, and the admin page can restore or remove", () => {
    const panel = read("components/pricing/SlabPricingPanel.tsx");
    assert.match(panel, /Show all \$\{rows\.length\} sales/);
    assert.match(panel, /Show fewer/);
    assert.match(read("app/admin/sales/page.tsx"), /ReviewButtons/);
    assert.match(read("app/actions/admin-sales.ts"), /requireAdmin\(\)/);
  });
  it("the Privacy policy says entered sales are shared anonymously, as price and date only, and is re-dated", () => {
    const p = read("app/privacy/page.tsx");
    assert.match(p, /Sales you enter are shared anonymously/);
    assert.match(p, /as a price and a date only\. They never see who added it/);
    assert.match(p, /updated="December 4, 2026"/);
  });
  it("the footer no longer carries the operator line, but Terms, Privacy and Support keep the LLC name", () => {
    for (const f of ["components/home/Footer.tsx", "app/calculator/page.tsx", "components/dashboard/DashboardShell.tsx"]) assert.doesNotMatch(read(f), /Operated by|operated by Trever Guilbeau|Consulting LLC/, f);
    // Terms and Privacy name the LLC in their own text; Support (and every legal page) gets it from LegalShell.
    for (const f of ["app/terms/page.tsx", "app/privacy/page.tsx"]) assert.match(read(f), /Trever Guilbeau Consulting LLC/, f);
    assert.match(read("app/legal-shell.tsx"), /Operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company\./);
    for (const f of ["app/terms/page.tsx", "app/privacy/page.tsx", "app/support/page.tsx"]) assert.match(read(f), /<LegalShell/, f);
  });
  it("the short footer line is exact on the site, calculator and signed-in dashboard footers, with emails and the not-affiliated and paid-links lines", () => {
    const line = "© 2026 SlabVault · Adults 18+ · Not financial advice";
    for (const f of ["components/home/Footer.tsx", "app/calculator/page.tsx", "components/dashboard/DashboardShell.tsx"]) assert.ok(read(f).includes(line), f);
    const footer = read("components/home/Footer.tsx");
    assert.match(footer, /SUPPORT_EMAIL/);
    assert.match(footer, /PRIVACY_EMAIL/);
    assert.match(footer, /isn&apos;t affiliated with PSA, eBay, Courtyard or Fanatics/);
    assert.match(footer, /Some links are paid links/);
  });
  it("the Courtyard disclaimer stays", () => {
    assert.ok(read("config/fees.ts").includes("Courtyard's instant buyback is a separate offer and is not included here."));
  });
});
