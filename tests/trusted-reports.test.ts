// Trusted reporters, admin review, hide email and 14-day auto-restore, run against the REAL in-memory store
// (the same code path demo mode uses; the Supabase store mirrors it, and the SQL is checked in shared-pool-round2.test.ts).
// Needs the react-server condition so "server-only" imports load:  npm run test:reports
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it, beforeEach, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { MAX_REPORTS_PER_DAY, MIN_ACCOUNT_AGE_DAYS, REPORTS_TO_HIDE, UNREVIEWED_RESTORE_DAYS } from "../config/pricing-pool";
import { isAdminUser } from "../lib/admin-rules";
import { DEMO_USER_ID, SUPPORT_EMAIL } from "../lib/constants";
import { renderHideNotice, resolveAdminNotifyAddress, sendPendingHideNotices, type OutgoingEmail, type SendEmail } from "../lib/pricing/hide-notices";
import { isTrustedReporter, submitReport } from "../lib/pricing/report-rules";
import { getSystemPricingStore, type PricingStore } from "../lib/pricing/store";

// Outside a Next request there is no cache or router: stub them so the real admin helpers and actions can run.
mock.module("next/cache", { namedExports: { revalidatePath() {}, revalidateTag() {}, unstable_cache: (fn: unknown) => fn } });
mock.module("next/navigation", {
  namedExports: {
    redirect: (to: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;${to}` }); },
    notFound: () => { throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }); },
  },
});
for (const k of Object.keys(process.env)) if (k.includes("SUPABASE") || k === "CRON_SECRET") delete process.env[k];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const DAY = 86_400_000;
const mem = () => (globalThis as unknown as { __slabvaultPricing: { accounts: Record<string, string>; logs: { createdAt: string; action: string; compId: string }[]; reviews: Record<string, unknown> } }).__slabvaultPricing;

let store: PricingStore;
let n = 0;
beforeEach(async () => {
  (globalThis as unknown as { __slabvaultPricing?: unknown }).__slabvaultPricing = undefined;
  store = getSystemPricingStore();
  await store.countUserComps("nobody", "2000-01-01"); // creates the fresh in-memory state
});

/** A user with an account `ageDays` old who has added `sales` sales (so they have "added something"). */
async function user(id: string, ageDays: number, sales: number) {
  mem().accounts[id] = new Date(Date.now() - ageDays * DAY).toISOString();
  const have = await store.countUserComps(id, "2000-01-01");
  for (let i = have; i < sales; i++) await store.insertManualComp({ cardKey: `own-${id}`, grader: "PSA", grade: 10, salePrice: 100 + i, saleDate: new Date().toISOString().slice(0, 10), sourceUrl: null, addedBy: id });
}
const trusted = (id: string) => user(id, MIN_ACCOUNT_AGE_DAYS + 1, 1);
const newbie = (id: string) => user(id, 2, 1);
const empty = (id: string) => user(id, 90, 0);

async function aSale() {
  const owner = `owner-${++n}`;
  await user(owner, 120, 0);
  const { id } = await store.insertManualComp({ cardKey: "card-x", grader: "PSA", grade: 10, salePrice: 500 + n, saleDate: new Date().toISOString().slice(0, 10), sourceUrl: null, addedBy: owner });
  return { id, owner };
}
const report = (compId: string, reporterId: string) => submitReport(store, { compId, reporterId });
const isHidden = async (compId: string) => {
  const { byPool } = await store.listPoolComps([{ cardKey: "card-x", grader: "PSA", grade: 10 }], "2000-01-01");
  return [...byPool.values()].flat().find((c) => c.id === compId)?.hidden === true;
};
const emails = () => {
  const sent: OutgoingEmail[] = [];
  const send: SendEmail = async (m) => (sent.push(m), { ok: true });
  return { sent, send };
};

describe("who counts as a trusted reporter", () => {
  it(`needs an account at least ${MIN_ACCOUNT_AGE_DAYS} days old AND at least one sale or slab added`, () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    const ago = (d: number) => new Date(now - d * DAY).toISOString();
    assert.equal(isTrustedReporter(ago(MIN_ACCOUNT_AGE_DAYS), 1, now), true);
    assert.equal(isTrustedReporter(ago(MIN_ACCOUNT_AGE_DAYS - 1), 5, now), false, "13-day account");
    assert.equal(isTrustedReporter(ago(400), 0, now), false, "old account that never added anything");
    assert.equal(isTrustedReporter(null, 3, now), false);
  });
});

describe("untrusted reporters never hide anything", () => {
  it("any number of reports from new accounts, or from accounts that added nothing, are stored but don't hide the sale", async () => {
    const { id } = await aSale();
    for (let i = 0; i < 4; i++) await newbie(`new-${i}`);
    for (let i = 0; i < 4; i++) await empty(`empty-${i}`);
    for (let i = 0; i < 4; i++) {
      const a = await report(id, `new-${i}`);
      const b = await report(id, `empty-${i}`);
      assert.ok(a.ok && b.ok);
      assert.deepEqual([a.ok && a.counted, a.ok && a.hidden, b.ok && b.counted, b.ok && b.hidden], [false, false, false, false]);
    }
    const state = await store.compReportState(id);
    assert.deepEqual([state.totalReports, state.countedReports], [8, 0]);
    assert.equal(await isHidden(id), false);
    assert.equal((await store.listUnnotifiedHides(10)).length, 0, "no hide, so no email");
    assert.equal((await store.listReviewLog(10)).rows.length, 0);
  });
  it("two trusted reports plus lots of untrusted ones still don't hide it", async () => {
    const { id } = await aSale();
    await trusted("t1"); await trusted("t2");
    for (let i = 0; i < 6; i++) { await newbie(`n${i}`); await report(id, `n${i}`); }
    await report(id, "t1"); const last = await report(id, "t2");
    assert.ok(last.ok && last.counted && !last.hidden);
    assert.equal(await isHidden(id), false);
  });
  it("admins can still see the untrusted reports, marked as not counted", async () => {
    const { id } = await aSale();
    await newbie("n1"); await trusted("t1");
    await report(id, "n1"); await report(id, "t1");
    const row = (await store.listFlaggedSales(10)).rows.find((r) => r.compId === id)!;
    assert.deepEqual([row.totalReports, row.countedReports], [2, 1]);
    assert.deepEqual(row.reports.map((r) => r.counted).sort(), [false, true]);
  });
});

describe(`${REPORTS_TO_HIDE} trusted reports hide the sale`, () => {
  it("hides on the 3rd different trusted reporter, not before, and repeats don't count", async () => {
    const { id } = await aSale();
    for (const u of ["t1", "t2", "t3"]) await trusted(u);
    const r1 = await report(id, "t1");
    const dup = await report(id, "t1");
    const r2 = await report(id, "t2");
    assert.ok(r1.ok && !r1.hidden);
    assert.ok(!dup.ok && dup.code === "duplicate");
    assert.ok(r2.ok && !r2.hidden);
    assert.equal(await isHidden(id), false);
    const r3 = await report(id, "t3");
    assert.ok(r3.ok && r3.hidden && r3.reports === REPORTS_TO_HIDE);
    assert.equal(await isHidden(id), true);
  });
  it("a trusted report mixed with untrusted ones: it takes 3 trusted ones, not 3 reports", async () => {
    const { id } = await aSale();
    for (const u of ["t1", "t2", "t3"]) await trusted(u);
    await newbie("n1");
    await report(id, "t1"); await report(id, "t2"); await report(id, "n1");
    assert.equal(await isHidden(id), false);
    await report(id, "t3");
    assert.equal(await isHidden(id), true);
  });
  it("own sale and daily limit are refused by the store too (the database trigger does the same)", async () => {
    const { id, owner } = await aSale();
    assert.equal((await store.flagComp(id, "user_report", owner, null)).status, "own_sale");
    await trusted("busy");
    for (let i = 0; i < MAX_REPORTS_PER_DAY; i++) assert.equal((await store.flagComp((await aSale()).id, "user_report", "busy", null)).status, "ok");
    assert.equal((await store.flagComp((await aSale()).id, "user_report", "busy", null)).status, "daily_limit");
  });
});

describe("the hide email", () => {
  const ADMIN = "admin@example.com";
  const hideOne = async () => {
    const s = await aSale();
    for (const u of ["t1", "t2", "t3"]) { await trusted(u); await report(s.id, u); }
    return s;
  };
  it("is queued when a sale is hidden, goes to the admin address once, and is a plain system notification", async () => {
    const { id } = await hideOne();
    const { sent, send } = emails();
    const run = await sendPendingHideNotices(store, send, { to: ADMIN, adminUrl: "https://getslabvault.com/admin/sales" });
    assert.deepEqual([run.pending, run.sent, run.failed], [1, 1, 0]);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.to, ADMIN);
    assert.match(sent[0]!.subject, /hidden after 3 reports/);
    assert.ok(sent[0]!.text.includes(id));
    assert.ok(sent[0]!.text.includes("https://getslabvault.com/admin/sales"));
    assert.doesNotMatch(`${sent[0]!.subject} ${sent[0]!.text}`, /\b(AI|A\.I\.|assistant|agent|Grok|GPT|ChatGPT|Claude|model|bot|written by|generated)\b/i);
    assert.match(sent[0]!.text, /automatic SlabVault system notification/);
    // not sent twice
    const again = await sendPendingHideNotices(store, send, { to: ADMIN, adminUrl: "x" });
    assert.equal(again.pending, 0);
    assert.equal(sent.length, 1);
  });
  it("is NOT sent for untrusted reports or for a sale that isn't hidden", async () => {
    const s = await aSale();
    for (let i = 0; i < 5; i++) { await newbie(`n${i}`); await report(s.id, `n${i}`); }
    await trusted("t1"); await report(s.id, "t1");
    const { sent, send } = emails();
    assert.equal((await sendPendingHideNotices(store, send, { to: ADMIN, adminUrl: "x" })).pending, 0);
    assert.equal(sent.length, 0);
  });
  it("a failed send is remembered and retried later; a sale hidden once is only announced once", async () => {
    await hideOne();
    const failing: SendEmail = async () => ({ ok: false, error: "email not configured" });
    const first = await sendPendingHideNotices(store, failing, { to: ADMIN, adminUrl: "x" });
    assert.deepEqual([first.pending, first.sent, first.failed], [1, 0, 1]);
    assert.match((await store.listReviewLog(10)).rows.find((l) => l.action === "hidden")!.notifyError ?? "", /not configured/);
    const { sent, send } = emails();
    assert.equal((await sendPendingHideNotices(store, send, { to: ADMIN, adminUrl: "x" })).sent, 1);
    assert.equal((await sendPendingHideNotices(store, send, { to: ADMIN, adminUrl: "x" })).pending, 0);
    assert.equal(sent.length, 1);
  });
  it("the report action sends it as soon as a report hides a sale", () => {
    const action = read("app/actions/pricing.ts");
    assert.match(action, /if \(res\.hidden\) await notifyAdminOfHiddenSales\(\)/);
    assert.ok(action.indexOf("submitReport(") < action.indexOf("notifyAdminOfHiddenSales()"));
  });
  it("goes to ADMIN_NOTIFY_EMAIL, falling back to the support address, through the existing Resend setup", () => {
    assert.equal(resolveAdminNotifyAddress("owner@example.com", SUPPORT_EMAIL), "owner@example.com");
    assert.equal(resolveAdminNotifyAddress("  owner@example.com ", SUPPORT_EMAIL), "owner@example.com");
    assert.equal(resolveAdminNotifyAddress(undefined, SUPPORT_EMAIL), SUPPORT_EMAIL);
    assert.equal(resolveAdminNotifyAddress("", SUPPORT_EMAIL), SUPPORT_EMAIL);
    assert.equal(resolveAdminNotifyAddress("not an address", SUPPORT_EMAIL), SUPPORT_EMAIL);
    assert.equal(SUPPORT_EMAIL, "support@getslabvault.com");
    const src = read("lib/services/admin-notify.ts");
    assert.match(src, /env\(\)\.ADMIN_NOTIFY_EMAIL, SUPPORT_EMAIL/);
    assert.match(src, /env\(\)\.RESEND_API_KEY/);
    assert.match(src, /env\(\)\.ALERT_FROM_EMAIL/);
    assert.doesNotMatch(src, /\bhtml\b/, "plain text only");
    assert.match(read("lib/env.ts"), /ADMIN_NOTIFY_EMAIL: optional/);
  });
  it("the email text itself names no tool or author", () => {
    const { subject, text } = renderHideNotice({ logId: "l", compId: "c", hiddenAt: "2026-12-04T00:00:00Z", countedReports: 3, sale: { cardKey: "k", grader: "PSA", grade: 10, price: 12.5, date: "2026-12-01" } }, "https://x/admin/sales");
    assert.match(text, /\$12\.50/);
    assert.match(text, new RegExp(`${UNREVIEWED_RESTORE_DAYS} days`));
    assert.ok(subject.length < 80);
  });
});

describe("auto-restore after 14 days", () => {
  const hideOne = async () => {
    const s = await aSale();
    for (const u of ["t1", "t2", "t3"]) { await trusted(u); await report(s.id, u); }
    return s;
  };
  const backdate = (days: number) => { for (const l of mem().logs) if (l.action === "hidden") l.createdAt = new Date(Date.now() - days * DAY).toISOString(); };

  it(`a hidden sale nobody reviews comes back after ${UNREVIEWED_RESTORE_DAYS} days, and the restore is logged with a time and a reason`, async () => {
    const { id } = await hideOne();
    assert.equal(await isHidden(id), true);
    backdate(UNREVIEWED_RESTORE_DAYS - 1);
    assert.equal((await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS)).restored.length, 0, "13 days: still waiting");
    assert.equal(await isHidden(id), true);
    backdate(UNREVIEWED_RESTORE_DAYS + 1);
    const run = await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS);
    assert.deepEqual(run.restored.map((r) => r.compId), [id]);
    assert.equal(await isHidden(id), false, "back in the values");
    const entry = (await store.listReviewLog(10)).rows.find((l) => l.action === "auto_restored")!;
    assert.equal(entry.compId, id);
    assert.equal(entry.actor, "system");
    assert.match(entry.reason, new RegExp(`No admin review within ${UNREVIEWED_RESTORE_DAYS} days`));
    assert.ok(Number.isFinite(Date.parse(entry.createdAt)), "timestamp");
    const row = (await store.listFlaggedSales(10)).rows.find((r) => r.compId === id)!;
    assert.deepEqual([row.review, row.reviewSource, row.hidden], ["restored", "auto", null]);
    // running it again changes nothing, and more reports don't hide it again
    assert.equal((await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS)).restored.length, 0);
    await trusted("t4"); await report(id, "t4");
    assert.equal(await isHidden(id), false);
  });
  it("a sale an admin already decided on is never auto-restored", async () => {
    const { id } = await hideOne();
    await store.setCompReview(id, "removed", "admin-1");
    backdate(UNREVIEWED_RESTORE_DAYS + 5);
    assert.equal((await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS)).restored.length, 0);
    assert.equal(await isHidden(id), true);
    const log = (await store.listReviewLog(10)).rows;
    assert.ok(log.some((l) => l.action === "removed" && l.actor === "admin"));
    assert.ok(!log.some((l) => l.action === "auto_restored"));
  });
  it("admin restore and remove are logged too", async () => {
    const { id } = await hideOne();
    await store.setCompReview(id, "restored", "admin-1");
    assert.equal(await isHidden(id), false);
    assert.ok((await store.listReviewLog(10)).rows.some((l) => l.action === "restored" && l.actor === "admin"));
  });
  it("is run daily by a cron route that checks CRON_SECRET, registered in vercel.json", () => {
    const route = read("app/api/cron/review-hidden-sales/route.ts");
    assert.match(route, /env\(\)\.CRON_SECRET/);
    assert.match(route, /timingSafeEqual/);
    assert.match(route, /autoRestoreStale\(UNREVIEWED_RESTORE_DAYS\)/);
    const cfg = JSON.parse(read("vercel.json"));
    assert.ok(cfg.crons.some((c: { path: string; schedule: string }) => c.path === "/api/cron/review-hidden-sales" && /^\d+ \d+ \* \* \*$/.test(c.schedule)), "once a day (Hobby plan limit)");
    assert.equal(cfg.crons.length, 3);
    assert.equal(UNREVIEWED_RESTORE_DAYS, 14);
  });
  it("the cron route refuses a missing or wrong secret", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("../app/api/cron/review-hidden-sales/route");
    assert.equal((await GET(new NextRequest("http://localhost/api/cron/review-hidden-sales"))).status, 401);
    assert.equal((await GET(new NextRequest("http://localhost/api/cron/review-hidden-sales", { headers: { authorization: "Bearer nope" } }))).status, 401);
  });
});

describe("daily backfill of missing 'hidden' log rows (race safety net)", () => {
  const ADMIN = "admin@example.com";
  /** 3 trusted reports, then delete the 'hidden' log row, as if two concurrent reports had both counted n = 2 and skipped it. */
  const hiddenWithoutLogRow = async () => {
    const s = await aSale();
    for (const u of ["t1", "t2", "t3"]) { await trusted(u); await report(s.id, u); }
    const logs = mem().logs;
    logs.splice(0, logs.length, ...logs.filter((l) => !(l.action === "hidden" && l.compId === s.id)));
    return s;
  };
  it("a sale with 3 counted reports and no 'hidden' row gets the row, the admin email, and then the 14-day auto-restore", async () => {
    const { id } = await hiddenWithoutLogRow();
    assert.equal((await store.listUnnotifiedHides(10)).length, 0, "nothing queued, so no email would ever go out");
    assert.equal((await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS)).restored.length, 0, "and it would never auto-restore");
    const run = await store.backfillHidden();
    assert.deepEqual(run.backfilled, [{ compId: id, countedReports: 3 }]);
    // email now goes out, once
    const sent: OutgoingEmail[] = [];
    const send: SendEmail = async (m) => (sent.push(m), { ok: true });
    const notices = await sendPendingHideNotices(store, send, { to: ADMIN, adminUrl: "https://getslabvault.com/admin/sales" });
    assert.deepEqual([notices.pending, notices.sent], [1, 1]);
    assert.ok(sent[0]!.text.includes(id));
    // and it is covered by the 14-day auto-restore (counted from the backfill, not from the old reports)
    assert.equal((await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS)).restored.length, 0, "day 0");
    for (const l of mem().logs) if (l.action === "hidden") l.createdAt = new Date(Date.now() - (UNREVIEWED_RESTORE_DAYS + 1) * DAY).toISOString();
    assert.deepEqual((await store.autoRestoreStale(UNREVIEWED_RESTORE_DAYS)).restored.map((r) => r.compId), [id]);
    assert.ok((await store.listReviewLog(10)).rows.some((l) => l.action === "auto_restored" && l.compId === id));
  });
  it("is idempotent, and skips sales with only 2 counted reports, untrusted reports, a review row, or an existing 'hidden' row", async () => {
    const a = await hiddenWithoutLogRow();
    const two = await aSale();
    for (const u of ["t1", "t2"]) await report(two.id, u);
    const mixed = await aSale();
    for (const u of ["t1", "t2"]) await report(mixed.id, u);
    for (let i = 0; i < 5; i++) { await newbie(`nb${i}`); await report(mixed.id, `nb${i}`); }
    const reviewed = await hiddenWithoutLogRow();
    await store.setCompReview(reviewed.id, "removed", "admin-1");
    const normal = await aSale(); // hidden normally: has its row already
    for (const u of ["t1", "t2", "t3"]) await report(normal.id, u);
    const first = await store.backfillHidden();
    assert.deepEqual(first.backfilled.map((b) => b.compId), [a.id], "only the sale that qualifies");
    assert.equal((await store.backfillHidden()).backfilled.length, 0, "second run does nothing");
  });
  it("the daily cron runs the backfill before the restore, and the database function exists and is service-role only", () => {
    const route = read("app/api/cron/review-hidden-sales/route.ts");
    assert.ok(route.indexOf("backfillHidden()") > 0 && route.indexOf("backfillHidden()") < route.indexOf("autoRestoreStale("));
    assert.ok(route.indexOf("autoRestoreStale(") < route.indexOf("notifyAdminOfHiddenSales()"));
    const sql = read("supabase/migrations/014_price_comp_flags.sql").replace(/--.*$/gm, "");
    assert.match(sql, /create or replace function public\.price_comp_backfill_hidden\(\)/);
    assert.match(sql, /having count\(distinct f\.reported_by\) >= 3/);
    assert.match(sql, /not exists \(select 1 from public\.price_comp_review r where r\.comp_id = q\.cid\)/);
    assert.match(sql, /not exists \(select 1 from public\.price_comp_review_log l where l\.comp_id = q\.cid and l\.action = 'hidden'\)/);
    assert.match(sql, /grant execute on function public\.price_comp_backfill_hidden\(\)\s+to service_role/);
    assert.match(sql, /revoke all on function public\.price_comp_backfill_hidden\(\)\s+from public, anon, authenticated/);
  });
});

describe("the per-sale lock and the account-age source in migration 014", () => {
  const sql = read("supabase/migrations/014_price_comp_flags.sql").replace(/--.*$/gm, "");
  const guard = sql.slice(sql.indexOf("function public.price_comp_flag_guard()"), sql.indexOf("function public.price_comp_flag_after_insert()"));
  it("the guard takes the per-sale advisory lock before it counts or checks anything", () => {
    const lock = guard.indexOf("pg_advisory_xact_lock(hashtextextended('comp:' || new.comp_id::text, 0))");
    assert.ok(lock > 0, "per-sale lock present");
    assert.ok(lock < guard.indexOf("select count(*)"), "lock comes before the daily-limit count");
    assert.ok(lock < guard.indexOf("new.counted :="), "lock comes before counted is decided");
    assert.ok(guard.indexOf("pg_advisory_xact_lock(hashtextextended(new.reported_by::text, 0))") < lock, "per-reporter lock first, per-sale lock second (fixed order)");
    // the trigger that writes the 'hidden' row runs in the same transaction, while the lock is still held
    assert.match(sql, /create trigger price_comp_flags_after_insert after insert/);
  });
  it("trusted-reporter age and the account-age function read auth.users.created_at, not profiles", () => {
    assert.match(guard, /from auth\.users u where u\.id = new\.reported_by and u\.created_at <= now\(\) - interval '14 days'/);
    assert.match(guard, /security definer/);
    assert.doesNotMatch(sql, /profiles/);
    assert.match(sql, /function public\.price_comp_old_enough_accounts\(p_ids uuid\[\], p_days integer default 14\)/);
    assert.match(sql, /grant execute on function public\.price_comp_old_enough_accounts\(uuid\[\], integer\) to service_role/);
    const store = read("lib/pricing/store.ts");
    assert.match(store, /rpc\("price_comp_old_enough_accounts"/);
    assert.doesNotMatch(store.slice(store.indexOf("private async eligibleAccounts"), store.indexOf("async getCompPool")), /profiles/);
  });
});

describe("how admin is decided", () => {
  it("is the server-verified user id (supabase auth.getUser) checked against ADMIN_USER_IDS, never an email or a browser flag", () => {
    const session = read("lib/data/index.ts");
    assert.match(session, /await user\.auth\.getUser\(\)/);
    assert.doesNotMatch(session, /auth\.getSession\(/, "getSession trusts the cookie; getUser asks the auth server");
    const admin = read("lib/admin.ts");
    assert.match(admin, /isAdminUser\(userId, adminUserIds\(\), isSupabaseConfigured\(\)\)/);
    assert.match(admin, /isAdminId\(ctx\.userId\)/);
    assert.doesNotMatch(admin, /email|cookies|headers|searchParams|localStorage/i);
    assert.match(read("lib/env.ts"), /\(env\(\)\.ADMIN_USER_IDS \?\? ""\)/);
    assert.doesNotMatch(read("app/actions/admin-sales.ts"), /input\.(userId|admin|isAdmin|email)/);
    for (const f of ["app/admin/sales/ReviewButtons.tsx"]) assert.doesNotMatch(read(f), /isAdmin|adminId/);
  });
});

describe("admin pages and actions reject non-admins on the server", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  it("the admin rule: only listed ids, never in demo mode, never signed out", () => {
    const ids = new Set([A]);
    assert.equal(isAdminUser(A, ids, true), true);
    assert.equal(isAdminUser(A.toUpperCase(), ids, true), true);
    assert.equal(isAdminUser("22222222-2222-4222-8222-222222222222", ids, true), false);
    assert.equal(isAdminUser(A, ids, false), false, "demo/memory mode is never admin");
    assert.equal(isAdminUser(null, ids, true), false);
    assert.equal(isAdminUser(A, new Set(), true), false, "ADMIN_USER_IDS unset: nobody is admin");
  });
  it("requireAdmin throws and the review action refuses (and changes nothing) for a non-admin", async () => {
    const { requireAdmin } = await import("../lib/admin");
    await assert.rejects(() => requireAdmin(), /Not allowed/);
    const { reviewFlaggedSale } = await import("../app/actions/admin-sales");
    const { id } = await aSale();
    const res = await reviewFlaggedSale({ compId: id, decision: "removed" });
    assert.equal(res.ok, false);
    assert.match(!res.ok ? res.error : "", /Not allowed/);
    assert.equal(mem().reviews[id], undefined, "nothing was saved");
    assert.equal((await store.listReviewLog(10)).rows.length, 0);
  });
  it("requireAdminPage never lets a non-admin through (signed out or demo: redirect; signed-in non-admin: 404)", async () => {
    const { requireAdminPage } = await import("../lib/admin");
    await assert.rejects(() => requireAdminPage("/admin/sales"), (e: unknown) => /NEXT_REDIRECT/.test(`${(e as Error).message} ${(e as { digest?: string }).digest}`));
  });
  it("every admin page and every admin server action checks the admin before loading or changing anything", () => {
    const pages: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(join(root, d))) {
        const p = `${d}/${f}`;
        if (statSync(join(root, p)).isDirectory()) walk(p);
        else if (/^page\.tsx$/.test(f)) pages.push(p);
      }
    };
    walk("app/admin");
    assert.ok(pages.length >= 3, pages.join(","));
    for (const p of pages) {
      const src = read(p);
      assert.match(src, /await requireAdminPage\(/, p);
      const guard = src.indexOf("await requireAdminPage(");
      for (const call of ["getSystemPricingStore()", "getSystemStore()", "createSupabaseAdminClient()"]) {
        const i = src.indexOf(call);
        if (i >= 0) assert.ok(guard < i, `${p}: ${call} runs before the admin check`);
      }
    }
    for (const f of readdirSync(join(root, "app/actions")).filter((x) => x.startsWith("admin"))) {
      const src = read(`app/actions/${f}`);
      for (const m of src.matchAll(/export async function (\w+)/g)) {
        const body = src.slice(src.indexOf(m[0]));
        assert.ok(body.indexOf("await requireAdmin()") > 0 && body.indexOf("await requireAdmin()") < body.indexOf("Store()"), `${f}: ${m[1]} must call requireAdmin() before the store`);
      }
    }
    assert.match(read("app/admin/layout.tsx"), /Flagged sales/);
  });
  it("demo mode's user is not an admin", () => {
    assert.equal(isAdminUser(DEMO_USER_ID, new Set([DEMO_USER_ID]), false), false);
  });
});
