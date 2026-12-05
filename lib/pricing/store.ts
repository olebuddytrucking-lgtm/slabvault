import "server-only";
// Storage for price_comps, want_list, alert_settings and want_alerts (migration 010).
//  - Supabase: shared comps are read with the SERVICE ROLE (other users' rows are not readable
//    through the API) and returned with an opaque contributor id that the actions strip before
//    anything reaches the browser. Want list / settings use the user's RLS-bound client.
//  - Memory: zero-setup demo mode, seeded with illustrative sales for the demo cards.
//  - If migration 010 hasn't run, every read returns "unavailable" instead of throwing,
//    so existing vault pages keep working.
import { randomUUID, createHash } from "node:crypto";
import { DEMO_USER_ID } from "@/lib/constants";
import { DEMO_CATALOG, demoCompOnDay } from "@/lib/data/demo-catalog";
import { isSupabaseConfigured } from "@/lib/env";
import { cardKeyFromSpec, poolId } from "@/lib/pricing/cardKey";
import type { CompSource, PriceComp } from "@/lib/pricing/fairValue";
import type { AlertSettings, WantAlertRow, WantRow } from "@/lib/pricing/types";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_REPORTS_PER_DAY, MIN_ACCOUNT_AGE_DAYS, REPORTS_TO_HIDE, UNREVIEWED_RESTORE_DAYS } from "@/config/pricing-pool";
import type { HideNotice } from "@/lib/pricing/hide-notices";
import { hiddenReason, isTrustedReporter, type FlagResult, type HiddenReason, type ReviewStatus } from "@/lib/pricing/report-rules";

export const MISSING_TABLE = /does not exist|schema cache|relation .* does not exist|could not find the function|PGRST205|PGRST202|42P01|42883/i;

export class PricingUnavailableError extends Error {
  constructor() {
    super("Smart pricing isn't switched on yet. Please try again later.");
    this.name = "PricingUnavailableError";
  }
}

export interface PoolRef {
  cardKey: string;
  grader: string;
  grade: number;
}

/** A comp plus server-only fields. `contributor` and `url` never leave the server unfiltered. */
export interface StoredComp extends PriceComp {
  url: string | null;
  addedBy: string | null;
  /** Why the sale is hidden from values (reports or an admin), if it is. Only the adder sees this. */
  hiddenReason?: HiddenReason;
}

export interface NewManualComp {
  cardKey: string;
  grader: string;
  grade: number;
  salePrice: number;
  saleDate: string;
  sourceUrl: string | null;
  addedBy: string;
}

export type WantInsert = Omit<WantRow, "id" | "created_at">;

export type CompFlagReason = "auto_out_of_range" | "user_report";

/** Admin-only review row: one flagged sale with everything that was said about it (never sent to regular users). */
export interface FlaggedSaleRow {
  compId: string;
  comp: { cardKey: string; grader: string; grade: number; price: number; date: string; addedByEmail: string | null } | null;
  /** Different TRUSTED users who reported it (the only reports that can hide a sale). */
  countedReports: number;
  /** Different users who reported it, trusted or not. */
  totalReports: number;
  reports: { by: string; counted: boolean; note: string | null; at: string }[];
  autoFlagged: boolean;
  review: ReviewStatus;
  /** Who made the decision: an admin, or the 14-day automatic restore. */
  reviewSource: "admin" | "auto" | null;
  hidden: HiddenReason;
  /** When the 3rd trusted report hid it (from the audit log). */
  hiddenAt: string | null;
  /** When it will be restored automatically if nobody reviews it. */
  autoRestoreAt: string | null;
  lastFlaggedAt: string;
}

/** One row of the audit log (price_comp_review_log). */
export interface ReviewLogRow {
  id: string;
  compId: string;
  action: "hidden" | "restored" | "removed" | "auto_restored";
  actor: "system" | "admin";
  reason: string;
  createdAt: string;
  notifiedAt: string | null;
  notifyError: string | null;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = { under_value_pct: 10, email_alerts: true };

export interface PricingStore {
  readonly mode: "supabase" | "memory";
  /** Manual + "other" comps for these pools since `sinceDate` (YYYY-MM-DD). eBay rows are excluded. */
  listPoolComps(pools: PoolRef[], sinceDate: string): Promise<{ available: boolean; byPool: Map<string, StoredComp[]> }>;
  insertManualComp(row: NewManualComp): Promise<{ id: string }>;
  deleteOwnComp(userId: string, compId: string): Promise<boolean>;
  countUserComps(userId: string, sinceIso: string, pool?: PoolRef): Promise<number>;
  /** Pool of one stored comp (for reports). null when it doesn't exist or isn't an entered sale. */
  getCompPool(compId: string): Promise<(PoolRef & { addedBy: string | null }) | null>;
  /** Report or auto-flag a sale for admin review. "unavailable" before migration 014. */
  flagComp(compId: string, reason: CompFlagReason, reportedBy: string | null, note: string | null): Promise<FlagResult>;
  countReportsBy(userId: string, sinceIso: string): Promise<number>;
  /** Different users who reported the sale (trusted-only and all), and the admin decision if any. */
  compReportState(compId: string): Promise<{ countedReports: number; totalReports: number; review: ReviewStatus }>;
  /** Hidden sales whose admin email hasn't gone out yet. */
  listUnnotifiedHides(limit: number): Promise<HideNotice[]>;
  markHideNotified(logId: string, error: string | null): Promise<void>;
  /** Restores hidden sales nobody reviewed for `days` days and logs each one. Atomic in the database. */
  autoRestoreStale(days?: number): Promise<{ available: boolean; restored: { compId: string; hiddenSince: string }[] }>;
  /** Safety net: sales with 3+ counted reports, no review and no 'hidden' log row get the row now (so the email and the 14-day restore apply). */
  backfillHidden(): Promise<{ available: boolean; backfilled: { compId: string; countedReports: number }[] }>;
  /** Audit log, newest first. */
  listReviewLog(limit: number): Promise<{ available: boolean; rows: ReviewLogRow[] }>;
  /** Flagged sales, newest flag first, one row per sale. */
  listFlaggedSales(limit: number): Promise<{ available: boolean; rows: FlaggedSaleRow[] }>;
  /** Admin decision: restore a hidden sale, or remove it for good (it stays in the table, hidden, for the record). */
  setCompReview(compId: string, status: "restored" | "removed", adminId: string): Promise<"ok" | "unavailable">;

  listWants(userId: string): Promise<{ available: boolean; rows: WantRow[] }>;
  insertWant(row: WantInsert): Promise<WantRow>;
  updateWant(userId: string, id: string, patch: Partial<Pick<WantRow, "max_price" | "notes" | "grade_min" | "grade_max">>): Promise<boolean>;
  deleteWant(userId: string, id: string): Promise<boolean>;

  getAlertSettings(userId: string): Promise<AlertSettings>;
  upsertAlertSettings(userId: string, s: AlertSettings): Promise<void>;
  listWantAlerts(userId: string, limit: number): Promise<WantAlertRow[]>;
}

const contributorId = (userId: string | null) => (userId ? createHash("sha256").update(`contrib:${userId}`).digest("hex").slice(0, 16) : null);
const num = (v: unknown) => Number(v);

// ─── Supabase ────────────────────────────────────────────────────────────────

class SupabasePricingStore implements PricingStore {
  readonly mode = "supabase" as const;
  constructor(private user: SupabaseClient, private admin: SupabaseClient) {}

  async listPoolComps(pools: PoolRef[], sinceDate: string) {
    const byPool = new Map<string, StoredComp[]>();
    const keys = [...new Set(pools.map((p) => p.cardKey))];
    if (keys.length === 0) return { available: true, byPool };
    const wanted = new Set(pools.map((p) => poolId(p.cardKey, p.grader, p.grade)));
    const { data, error } = await this.admin
      .from("price_comps")
      .select("id, card_key, grader, grade, sale_price, sale_date, source, source_url, added_by")
      .in("card_key", keys.slice(0, 500))
      .in("source", ["manual", "other"])
      .gte("sale_date", sinceDate)
      .order("sale_date", { ascending: false })
      .limit(5000);
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, byPool };
      throw new Error(`Couldn't load sales: ${error.message}`);
    }
    const eligible = await this.eligibleAccounts([...new Set((data ?? []).map((r) => r.added_by).filter((x): x is string => !!x))]);
    const hidden = await this.hiddenStates(keys.slice(0, 500));
    for (const r of data ?? []) {
      const id = poolId(r.card_key, r.grader, num(r.grade));
      if (!wanted.has(id)) continue;
      const list = byPool.get(id) ?? [];
      list.push({
        id: r.id,
        price: num(r.sale_price),
        date: String(r.sale_date).slice(0, 10),
        source: r.source as CompSource,
        contributor: contributorId(r.added_by),
        url: r.source_url ?? null,
        addedBy: r.added_by ?? null,
        eligible: r.added_by ? eligible.has(r.added_by) : true,
        hidden: hidden.has(r.id),
        hiddenReason: hidden.get(r.id) ?? null,
      });
      byPool.set(id, list);
    }
    return { available: true, byPool };
  }

  /** Sale id -> why it's hidden, for the sales of these cards. Only COUNTED (trusted) reports hide a sale. Empty before migration 014. */
  private async hiddenStates(cardKeys: string[]): Promise<Map<string, Exclude<HiddenReason, null>>> {
    const out = new Map<string, Exclude<HiddenReason, null>>();
    if (cardKeys.length === 0) return out;
    const reporters = new Map<string, Set<string>>();
    const review = new Map<string, ReviewStatus>();
    const flags = await this.admin.from("price_comp_flags").select("comp_id, reported_by, price_comps!inner(card_key)").eq("reason", "user_report").eq("counted", true).in("price_comps.card_key", cardKeys).limit(20000);
    if (flags.error) {
      if (!MISSING_TABLE.test(flags.error.message)) console.warn("[pricing] report check failed:", flags.error.message);
      return out;
    }
    for (const f of (flags.data ?? []) as unknown as { comp_id: string; reported_by: string | null }[]) {
      if (!f.reported_by) continue;
      const set = reporters.get(f.comp_id) ?? new Set<string>();
      set.add(f.reported_by);
      reporters.set(f.comp_id, set);
    }
    const rev = await this.admin.from("price_comp_review").select("comp_id, status, price_comps!inner(card_key)").in("price_comps.card_key", cardKeys).limit(20000);
    if (!rev.error) for (const r of (rev.data ?? []) as unknown as { comp_id: string; status: ReviewStatus }[]) review.set(r.comp_id, r.status);
    else if (!MISSING_TABLE.test(rev.error.message)) console.warn("[pricing] review check failed:", rev.error.message);
    for (const id of new Set([...reporters.keys(), ...review.keys()])) {
      const why = hiddenReason(reporters.get(id)?.size ?? 0, review.get(id) ?? null);
      if (why) out.set(id, why);
    }
    return out;
  }

  async compReportState(compId: string) {
    const { data } = await this.admin.from("price_comp_flags").select("reported_by, counted").eq("comp_id", compId).eq("reason", "user_report");
    const rows = (data ?? []) as { reported_by: string | null; counted: boolean }[];
    const users = (list: typeof rows) => new Set(list.map((r) => r.reported_by).filter((x): x is string => !!x)).size;
    const { data: rev } = await this.admin.from("price_comp_review").select("status").eq("comp_id", compId).maybeSingle();
    return { countedReports: users(rows.filter((r) => r.counted)), totalReports: users(rows), review: ((rev?.status as ReviewStatus | undefined) ?? null) };
  }

  /** Admin decision. The database function saves the decision and its audit-log row together. */
  async setCompReview(compId: string, status: "restored" | "removed", adminId: string) {
    const { error } = await this.admin.rpc("price_comp_admin_decide", { p_comp_id: compId, p_status: status, p_admin_id: adminId });
    if (!error) return "ok" as const;
    if (MISSING_TABLE.test(error.message)) return "unavailable" as const;
    throw new Error(`Couldn't save the decision: ${error.message}`);
  }

  async listUnnotifiedHides(limit: number): Promise<HideNotice[]> {
    const { data, error } = await this.admin
      .from("price_comp_review_log")
      .select("id, comp_id, created_at, details")
      .eq("action", "hidden")
      .is("notified_at", null)
      .order("created_at", { ascending: true })
      .limit(limit);
    if (error) {
      if (!MISSING_TABLE.test(error.message)) console.warn("[pricing] hide notices failed:", error.message);
      return [];
    }
    const rows = (data ?? []) as { id: string; comp_id: string; created_at: string; details: { counted_reports?: number } | null }[];
    const ids = rows.map((r) => r.comp_id);
    const comps = new Map<string, { card_key: string; grader: string; grade: number; sale_price: number; sale_date: string }>();
    if (ids.length) {
      const { data: cs } = await this.admin.from("price_comps").select("id, card_key, grader, grade, sale_price, sale_date").in("id", ids);
      for (const c of cs ?? []) comps.set(c.id as string, c as never);
    }
    return rows.map((r) => {
      const c = comps.get(r.comp_id);
      return {
        logId: r.id,
        compId: r.comp_id,
        hiddenAt: r.created_at,
        countedReports: Number(r.details?.counted_reports ?? 0),
        sale: c ? { cardKey: c.card_key, grader: c.grader, grade: num(c.grade), price: num(c.sale_price), date: String(c.sale_date).slice(0, 10) } : null,
      };
    });
  }

  async markHideNotified(logId: string, error: string | null) {
    const patch = error == null ? { notified_at: new Date().toISOString(), notify_error: null } : { notify_error: error };
    await this.admin.from("price_comp_review_log").update(patch).eq("id", logId).eq("action", "hidden");
  }

  async autoRestoreStale(days = UNREVIEWED_RESTORE_DAYS) {
    const { data, error } = await this.admin.rpc("price_comp_auto_restore", { p_days: days });
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, restored: [] };
      throw new Error(`Couldn't run the automatic restore: ${error.message}`);
    }
    return { available: true, restored: ((data ?? []) as { restored_comp_id: string; hidden_since: string }[]).map((r) => ({ compId: r.restored_comp_id, hiddenSince: r.hidden_since })) };
  }

  async backfillHidden() {
    const { data, error } = await this.admin.rpc("price_comp_backfill_hidden");
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, backfilled: [] };
      throw new Error(`Couldn't run the hidden-sales check: ${error.message}`);
    }
    return { available: true, backfilled: ((data ?? []) as { backfilled_comp_id: string; counted_reports: number }[]).map((r) => ({ compId: r.backfilled_comp_id, countedReports: r.counted_reports })) };
  }

  async listReviewLog(limit: number) {
    const { data, error } = await this.admin.from("price_comp_review_log").select("id, comp_id, action, actor, reason, created_at, notified_at, notify_error").order("created_at", { ascending: false }).limit(limit);
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, rows: [] };
      throw new Error(`Couldn't load the log: ${error.message}`);
    }
    return {
      available: true,
      rows: (data ?? []).map((r) => ({ id: r.id as string, compId: r.comp_id as string, action: r.action as ReviewLogRow["action"], actor: r.actor as ReviewLogRow["actor"], reason: r.reason as string, createdAt: r.created_at as string, notifiedAt: (r.notified_at as string | null) ?? null, notifyError: (r.notify_error as string | null) ?? null })),
    };
  }

  /**
   * Account ids old enough to count: auth.users.created_at at least MIN_ACCOUNT_AGE_DAYS ago (migration 014's
   * price_comp_old_enough_accounts, service role only). Fails closed: on error nobody's sales count toward shared values.
   */
  private async eligibleAccounts(ids: string[]): Promise<Set<string>> {
    const ok = new Set<string>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await this.admin.rpc("price_comp_old_enough_accounts", { p_ids: ids.slice(i, i + 200), p_days: MIN_ACCOUNT_AGE_DAYS });
      if (error) {
        console.warn("[pricing] account age check failed:", error.message);
        return new Set();
      }
      for (const r of (data ?? []) as { account_id: string }[]) ok.add(r.account_id);
    }
    return ok;
  }

  async getCompPool(compId: string) {
    const { data, error } = await this.admin.from("price_comps").select("card_key, grader, grade, source, added_by").eq("id", compId).maybeSingle();
    if (error || !data || data.source !== "manual") return null;
    return { cardKey: data.card_key as string, grader: data.grader as string, grade: num(data.grade), addedBy: (data.added_by as string | null) ?? null };
  }

  /** The database trigger (migration 014) blocks self-reports and the 11th report in 24 hours, and decides `counted`. */
  async flagComp(compId: string, reason: CompFlagReason, reportedBy: string | null, note: string | null): Promise<FlagResult> {
    const { data, error } = await this.admin.from("price_comp_flags").insert({ comp_id: compId, reason, reported_by: reportedBy, note }).select("counted").single();
    if (!error) return { status: "ok", counted: Boolean(data?.counted) };
    if (/self_report/i.test(error.message)) return { status: "own_sale" };
    if (/daily_report_limit/i.test(error.message)) return { status: "daily_limit" };
    if (/duplicate key|23505/i.test(error.message)) return { status: "duplicate" };
    if (MISSING_TABLE.test(error.message)) return { status: "unavailable" };
    throw new Error(`Couldn't save the report: ${error.message}`);
  }

  async countReportsBy(userId: string, sinceIso: string) {
    const { count, error } = await this.admin.from("price_comp_flags").select("id", { count: "exact", head: true }).eq("reported_by", userId).gte("created_at", sinceIso);
    if (error) return 0;
    return count ?? 0;
  }

  async listFlaggedSales(limit: number) {
    const { data, error } = await this.admin
      .from("price_comp_flags")
      .select("comp_id, reason, note, counted, created_at, reported_by, price_comps(card_key, grader, grade, sale_price, sale_date, added_by)")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, rows: [] };
      throw new Error(`Couldn't load flags: ${error.message}`);
    }
    type Raw = { comp_id: string; reason: CompFlagReason; note: string | null; counted: boolean; created_at: string; reported_by: string | null; price_comps: { card_key: string; grader: string; grade: number; sale_price: number; sale_date: string; added_by: string | null } | null };
    const raw = (data ?? []) as unknown as Raw[];
    const ids = [...new Set(raw.flatMap((r) => [r.reported_by, r.price_comps?.added_by]).filter((x): x is string => !!x))];
    const emails = new Map<string, string | null>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: profs } = await this.admin.from("profiles").select("id, email").in("id", ids.slice(i, i + 200));
      for (const p of profs ?? []) emails.set(p.id as string, (p.email as string | null) ?? null);
    }
    const compIds = [...new Set(raw.map((r) => r.comp_id))];
    const reviews = new Map<string, { status: ReviewStatus; source: "admin" | "auto" }>();
    const hiddenAtById = new Map<string, string>();
    for (let i = 0; i < compIds.length; i += 200) {
      const chunk = compIds.slice(i, i + 200);
      const { data: rev } = await this.admin.from("price_comp_review").select("comp_id, status, decision_source").in("comp_id", chunk);
      for (const r of rev ?? []) reviews.set(r.comp_id as string, { status: r.status as ReviewStatus, source: (r.decision_source as "admin" | "auto") ?? "admin" });
      const { data: logs } = await this.admin.from("price_comp_review_log").select("comp_id, created_at").eq("action", "hidden").in("comp_id", chunk);
      for (const l of logs ?? []) hiddenAtById.set(l.comp_id as string, l.created_at as string);
    }
    const bySale = new Map<string, Raw[]>();
    for (const r of raw) bySale.set(r.comp_id, [...(bySale.get(r.comp_id) ?? []), r]);
    const rows: FlaggedSaleRow[] = [...bySale.entries()].map(([compId, list]) => {
      const users = list.filter((r) => r.reason === "user_report" && r.reported_by);
      const countedReports = new Set(users.filter((r) => r.counted).map((r) => r.reported_by)).size;
      const totalReports = new Set(users.map((r) => r.reported_by)).size;
      const c = list[0]!.price_comps;
      const rev = reviews.get(compId);
      const hidden = hiddenReason(countedReports, rev?.status ?? null);
      const hiddenAt = hiddenAtById.get(compId) ?? null;
      return {
        compId,
        comp: c ? { cardKey: c.card_key, grader: c.grader, grade: num(c.grade), price: num(c.sale_price), date: String(c.sale_date).slice(0, 10), addedByEmail: c.added_by ? emails.get(c.added_by) ?? null : null } : null,
        countedReports,
        totalReports,
        reports: users.map((r) => ({ by: emails.get(r.reported_by!) ?? "unknown", counted: r.counted, note: r.note, at: r.created_at })),
        autoFlagged: list.some((r) => r.reason === "auto_out_of_range"),
        review: rev?.status ?? null,
        reviewSource: rev?.source ?? null,
        hidden,
        hiddenAt,
        autoRestoreAt: hidden === "review" && hiddenAt ? new Date(Date.parse(hiddenAt) + UNREVIEWED_RESTORE_DAYS * 86_400_000).toISOString() : null,
        lastFlaggedAt: list[0]!.created_at,
      };
    });
    return { available: true, rows: rows.sort((a, b) => b.lastFlaggedAt.localeCompare(a.lastFlaggedAt)).slice(0, limit) };
  }

  async insertManualComp(row: NewManualComp) {
    const { data, error } = await this.admin
      .from("price_comps")
      .insert({
        card_key: row.cardKey,
        grader: row.grader,
        grade: row.grade,
        sale_price: row.salePrice,
        sale_date: row.saleDate,
        source: "manual",
        source_url: row.sourceUrl,
        added_by: row.addedBy,
      })
      .select("id")
      .single();
    if (error) {
      if (MISSING_TABLE.test(error.message)) throw new PricingUnavailableError();
      if (/duplicate key|23505/i.test(error.message)) throw new Error("You've already added that exact sale.");
      throw new Error(`Couldn't save the sale: ${error.message}`);
    }
    return { id: data.id as string };
  }

  async deleteOwnComp(userId: string, compId: string) {
    // RLS-bound client: the policy only allows deleting your own manual rows.
    const { data, error } = await this.user.from("price_comps").delete().eq("id", compId).eq("added_by", userId).eq("source", "manual").select("id");
    if (error) {
      if (MISSING_TABLE.test(error.message)) throw new PricingUnavailableError();
      throw new Error(`Couldn't delete the sale: ${error.message}`);
    }
    return (data ?? []).length > 0;
  }

  async countUserComps(userId: string, sinceIso: string, pool?: PoolRef) {
    let q = this.admin.from("price_comps").select("id", { count: "exact", head: true }).eq("added_by", userId).eq("source", "manual").gte("created_at", sinceIso);
    if (pool) q = q.eq("card_key", pool.cardKey).eq("grader", pool.grader).eq("grade", pool.grade);
    const { count, error } = await q;
    if (error) {
      if (MISSING_TABLE.test(error.message)) throw new PricingUnavailableError();
      throw new Error(`Couldn't check limits: ${error.message}`);
    }
    return count ?? 0;
  }

  async listWants(userId: string) {
    const { data, error } = await this.user.from("want_list").select("*").eq("user_id", userId).order("created_at", { ascending: false });
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, rows: [] };
      throw new Error(`Couldn't load your want list: ${error.message}`);
    }
    return { available: true, rows: (data ?? []).map(wantFromDb) };
  }

  async insertWant(row: WantInsert) {
    const { data, error } = await this.user.from("want_list").insert(row).select("*").single();
    if (error) {
      if (MISSING_TABLE.test(error.message)) throw new PricingUnavailableError();
      if (/duplicate key|23505/i.test(error.message)) throw new Error("That card and grade range is already on your want list.");
      throw new Error(`Couldn't save: ${error.message}`);
    }
    return wantFromDb(data);
  }

  async updateWant(userId: string, id: string, patch: Partial<Pick<WantRow, "max_price" | "notes" | "grade_min" | "grade_max">>) {
    const { data, error } = await this.user.from("want_list").update(patch).eq("id", id).eq("user_id", userId).select("id");
    if (error) throw new Error(`Couldn't update: ${error.message}`);
    return (data ?? []).length > 0;
  }

  async deleteWant(userId: string, id: string) {
    const { data, error } = await this.user.from("want_list").delete().eq("id", id).eq("user_id", userId).select("id");
    if (error) throw new Error(`Couldn't remove: ${error.message}`);
    return (data ?? []).length > 0;
  }

  async getAlertSettings(userId: string) {
    const { data, error } = await this.user.from("alert_settings").select("under_value_pct, email_alerts").eq("user_id", userId).maybeSingle();
    if (error || !data) return { ...DEFAULT_ALERT_SETTINGS };
    return { under_value_pct: num(data.under_value_pct), email_alerts: Boolean(data.email_alerts) };
  }

  async upsertAlertSettings(userId: string, s: AlertSettings) {
    const { error } = await this.user
      .from("alert_settings")
      .upsert({ user_id: userId, under_value_pct: s.under_value_pct, email_alerts: s.email_alerts, unsubscribed_at: s.email_alerts ? null : new Date().toISOString(), updated_at: new Date().toISOString() });
    if (error) {
      if (MISSING_TABLE.test(error.message)) throw new PricingUnavailableError();
      throw new Error(`Couldn't save settings: ${error.message}`);
    }
  }

  async listWantAlerts(userId: string, limit: number) {
    const { data, error } = await this.user
      .from("want_alerts")
      .select("id, want_id, listing_title, listing_price, threshold, fair_value, confidence, why_matched, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return [];
    return (data ?? []).map((r) => ({
      ...r,
      listing_price: num(r.listing_price),
      threshold: num(r.threshold),
      fair_value: r.fair_value == null ? null : num(r.fair_value),
    })) as WantAlertRow[];
  }
}

function wantFromDb(r: Record<string, unknown>): WantRow {
  return {
    id: String(r.id),
    user_id: String(r.user_id),
    card_key: String(r.card_key),
    card_spec_id: (r.card_spec_id as string | null) ?? null,
    subject_name: String(r.subject_name),
    year: r.year == null ? null : Number(r.year),
    brand_set: String(r.brand_set ?? ""),
    card_number: String(r.card_number),
    variant: String(r.variant ?? ""),
    grader: r.grader as WantRow["grader"],
    grade_min: Number(r.grade_min),
    grade_max: Number(r.grade_max),
    max_price: r.max_price == null ? null : Number(r.max_price),
    notes: (r.notes as string | null) ?? null,
    created_at: String(r.created_at),
  };
}

// ─── Memory (demo mode) ──────────────────────────────────────────────────────

interface MemoryPricingState {
  comps: (StoredComp & { cardKey: string; grader: string; grade: number; createdAt: string })[];
  wants: WantRow[];
  settings: Record<string, AlertSettings>;
  alerts: (WantAlertRow & { user_id: string })[];
  flags: { id: string; compId: string; reason: CompFlagReason; reportedBy: string | null; note: string | null; counted: boolean; createdAt: string }[];
  reviews: Record<string, { status: "restored" | "removed"; source: "admin" | "auto" }>;
  /** Audit log (price_comp_review_log in the database). */
  logs: (ReviewLogRow & { countedReports: number })[];
  /** Account created_at by user id, for the trusted-reporter rule. Unknown accounts count as old (demo mode). */
  accounts: Record<string, string>;
}

const g = globalThis as unknown as { __slabvaultPricing?: MemoryPricingState };
const DAY = 86_400_000;
const isoDay = (msAgo: number) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);

/** Illustrative community sales for the demo cards: a mix of High / Medium / Low / None. */
function seedDemoComps(): MemoryPricingState["comps"] {
  const out: MemoryPricingState["comps"] = [];
  const counts = [11, 6, 2, 0];
  for (const card of DEMO_CATALOG) {
    const key = cardKeyFromSpec(card.spec);
    if (!key) continue;
    const n = counts[card.n % counts.length]!;
    for (let i = 0; i < n; i++) {
      const daysAgo = 3 + Math.round((i * 80) / Math.max(1, n));
      const jitter = 1 + 0.04 * Math.sin(card.n * 7 + i * 3.1);
      const price = Math.round(demoCompOnDay(card, daysAgo) * jitter * 100) / 100;
      // One sale per demo collector, so the demo shows High (11 collectors), Medium (6) and "Not enough sales yet" (2).
      const contributor = `demo-community-${i + 1}`;
      out.push({ id: randomUUID(), cardKey: key, grader: card.spec.grader, grade: Number(card.spec.grade), price, date: isoDay(daysAgo * DAY), source: "manual", contributor, url: null, addedBy: contributor, createdAt: new Date(Date.now() - daysAgo * DAY).toISOString() });
    }
    // One wild outlier on the High-confidence cards, to show trimming.
    if (n >= 10) out.push({ id: randomUUID(), cardKey: key, grader: card.spec.grader, grade: Number(card.spec.grade), price: Math.round(card.comp * 3), date: isoDay(20 * DAY), source: "manual", contributor: "demo-community-99", url: null, addedBy: "demo-community-99", createdAt: new Date().toISOString() });
    // Same card in a LOWER grade at a very different price: must never move the PSA 10 value.
    if (card.n === 1 || card.n === 2) {
      for (let i = 0; i < 4; i++) {
        out.push({ id: randomUUID(), cardKey: key, grader: card.spec.grader, grade: 9, price: Math.round(card.comp * 0.3), date: isoDay((5 + i * 9) * DAY), source: "manual", contributor: "demo-community-5", url: null, addedBy: "demo-community-5", createdAt: new Date().toISOString() });
      }
    }
  }
  return out;
}

function mem(): MemoryPricingState {
  if (!g.__slabvaultPricing) g.__slabvaultPricing = { comps: seedDemoComps(), wants: [], settings: {}, alerts: [], flags: [], reviews: {}, logs: [], accounts: {} };
  g.__slabvaultPricing.flags ??= [];
  g.__slabvaultPricing.reviews ??= {};
  g.__slabvaultPricing.logs ??= [];
  g.__slabvaultPricing.accounts ??= {};
  return g.__slabvaultPricing;
}

const countedReporters = (compId: string) => new Set(mem().flags.filter((f) => f.compId === compId && f.reason === "user_report" && f.counted && f.reportedBy).map((f) => f.reportedBy)).size;

class MemoryPricingStore implements PricingStore {
  readonly mode = "memory" as const;

  async listPoolComps(pools: PoolRef[], sinceDate: string) {
    const wanted = new Set(pools.map((p) => poolId(p.cardKey, p.grader, p.grade)));
    const byPool = new Map<string, StoredComp[]>();
    for (const c of mem().comps) {
      const id = poolId(c.cardKey, c.grader, c.grade);
      if (!wanted.has(id) || c.date < sinceDate || c.source === "ebay_sold") continue;
      const list = byPool.get(id) ?? [];
      const why = hiddenReason(countedReporters(c.id), mem().reviews[c.id]?.status ?? null);
      list.push({ id: c.id, price: c.price, date: c.date, source: c.source, contributor: contributorId(c.addedBy), url: c.url, addedBy: c.addedBy, hidden: why != null, hiddenReason: why });
      byPool.set(id, list);
    }
    return { available: true, byPool };
  }

  async insertManualComp(row: NewManualComp) {
    const s = mem();
    if (s.comps.some((c) => c.addedBy === row.addedBy && c.cardKey === row.cardKey && c.grader === row.grader && c.grade === row.grade && c.price === row.salePrice && c.date === row.saleDate)) {
      throw new Error("You've already added that exact sale.");
    }
    const id = randomUUID();
    s.comps.push({ id, cardKey: row.cardKey, grader: row.grader, grade: row.grade, price: row.salePrice, date: row.saleDate, source: "manual", contributor: null, url: row.sourceUrl, addedBy: row.addedBy, createdAt: new Date().toISOString() });
    return { id };
  }

  async deleteOwnComp(userId: string, compId: string) {
    const s = mem();
    const i = s.comps.findIndex((c) => c.id === compId && c.addedBy === userId && c.source === "manual");
    if (i < 0) return false;
    s.comps.splice(i, 1);
    s.flags = s.flags.filter((f) => f.compId !== compId);
    delete s.reviews[compId]; // the audit log is kept (it has no link to the sale)
    return true;
  }

  async countUserComps(userId: string, sinceIso: string, pool?: PoolRef) {
    return mem().comps.filter(
      (c) => c.addedBy === userId && c.createdAt >= sinceIso && (!pool || (c.cardKey === pool.cardKey && c.grader === pool.grader && c.grade === pool.grade)),
    ).length;
  }

  async getCompPool(compId: string) {
    const c = mem().comps.find((x) => x.id === compId && x.source === "manual");
    return c ? { cardKey: c.cardKey, grader: c.grader, grade: c.grade, addedBy: c.addedBy } : null;
  }

  /** Mirrors the database trigger: no self-reports, 10 reports per rolling 24 hours, `counted` = trusted reporter, "hidden" log row at the 3rd. */
  async flagComp(compId: string, reason: CompFlagReason, reportedBy: string | null, note: string | null): Promise<FlagResult> {
    const s = mem();
    if (reportedBy && s.flags.some((f) => f.compId === compId && f.reportedBy === reportedBy)) return { status: "duplicate" };
    if (!reportedBy && s.flags.some((f) => f.compId === compId && f.reason === reason)) return { status: "duplicate" };
    let counted = false;
    if (reason === "user_report" && reportedBy) {
      if (s.comps.some((c) => c.id === compId && c.addedBy === reportedBy)) return { status: "own_sale" };
      const since = new Date(Date.now() - DAY).toISOString();
      if (s.flags.filter((f) => f.reportedBy === reportedBy && f.reason === "user_report" && f.createdAt > since).length >= MAX_REPORTS_PER_DAY) return { status: "daily_limit" };
      counted = isTrustedReporter(s.accounts[reportedBy] ?? "2000-01-01T00:00:00Z", s.comps.filter((c) => c.addedBy === reportedBy && c.source === "manual").length);
    }
    s.flags.push({ id: randomUUID(), compId, reason, reportedBy, note, counted, createdAt: new Date().toISOString() });
    if (counted) {
      const n = countedReporters(compId);
      if (n >= REPORTS_TO_HIDE && !s.reviews[compId] && !s.logs.some((l) => l.compId === compId && l.action === "hidden")) {
        s.logs.push({ id: randomUUID(), compId, action: "hidden", actor: "system", reason: `${n} different trusted reporters reported this sale`, createdAt: new Date().toISOString(), notifiedAt: null, notifyError: null, countedReports: n });
      }
    }
    return { status: "ok", counted };
  }

  async countReportsBy(userId: string, sinceIso: string) {
    return mem().flags.filter((f) => f.reportedBy === userId && f.createdAt >= sinceIso).length;
  }

  async compReportState(compId: string) {
    const s = mem();
    const users = s.flags.filter((f) => f.compId === compId && f.reason === "user_report" && f.reportedBy);
    return { countedReports: countedReporters(compId), totalReports: new Set(users.map((f) => f.reportedBy)).size, review: s.reviews[compId]?.status ?? null };
  }

  async setCompReview(compId: string, status: "restored" | "removed", adminId: string) {
    const s = mem();
    s.reviews[compId] = { status, source: "admin" };
    s.logs.push({ id: randomUUID(), compId, action: status, actor: "admin", reason: status === "restored" ? "Admin restored the sale" : "Admin removed the sale", createdAt: new Date().toISOString(), notifiedAt: null, notifyError: null, countedReports: 0 });
    void adminId;
    return "ok" as const;
  }

  async listUnnotifiedHides(limit: number): Promise<HideNotice[]> {
    const s = mem();
    return s.logs
      .filter((l) => l.action === "hidden" && !l.notifiedAt)
      .slice(0, limit)
      .map((l) => {
        const c = s.comps.find((x) => x.id === l.compId);
        return { logId: l.id, compId: l.compId, hiddenAt: l.createdAt, countedReports: l.countedReports, sale: c ? { cardKey: c.cardKey, grader: c.grader, grade: c.grade, price: c.price, date: c.date } : null };
      });
  }

  async markHideNotified(logId: string, error: string | null) {
    const l = mem().logs.find((x) => x.id === logId && x.action === "hidden");
    if (!l) return;
    if (error == null) {
      l.notifiedAt = new Date().toISOString();
      l.notifyError = null;
    } else l.notifyError = error;
  }

  async autoRestoreStale(days = UNREVIEWED_RESTORE_DAYS) {
    const s = mem();
    const cutoff = new Date(Date.now() - days * DAY).toISOString();
    const restored: { compId: string; hiddenSince: string }[] = [];
    for (const l of [...s.logs]) {
      if (l.action !== "hidden" || l.createdAt > cutoff || s.reviews[l.compId] || !s.comps.some((c) => c.id === l.compId)) continue;
      s.reviews[l.compId] = { status: "restored", source: "auto" };
      s.logs.push({ id: randomUUID(), compId: l.compId, action: "auto_restored", actor: "system", reason: `No admin review within ${days} days; restored automatically`, createdAt: new Date().toISOString(), notifiedAt: null, notifyError: null, countedReports: 0 });
      restored.push({ compId: l.compId, hiddenSince: l.createdAt });
    }
    return { available: true, restored };
  }

  async backfillHidden() {
    const s = mem();
    const backfilled: { compId: string; countedReports: number }[] = [];
    for (const compId of new Set(s.flags.filter((f) => f.counted && f.reason === "user_report").map((f) => f.compId))) {
      const n = countedReporters(compId);
      if (n < REPORTS_TO_HIDE || s.reviews[compId] || !s.comps.some((c) => c.id === compId) || s.logs.some((l) => l.compId === compId && l.action === "hidden")) continue;
      s.logs.push({ id: randomUUID(), compId, action: "hidden", actor: "system", reason: `${n} different trusted reporters reported this sale (found by the daily check)`, createdAt: new Date().toISOString(), notifiedAt: null, notifyError: null, countedReports: n });
      backfilled.push({ compId, countedReports: n });
    }
    return { available: true, backfilled };
  }

  async listReviewLog(limit: number) {
    return { available: true, rows: [...mem().logs].reverse().slice(0, limit) };
  }

  async listFlaggedSales(limit: number) {
    const s = mem();
    const ids = [...new Set([...s.flags].reverse().map((f) => f.compId))];
    const rows: FlaggedSaleRow[] = ids.slice(0, limit).map((compId) => {
      const list = s.flags.filter((f) => f.compId === compId);
      const users = list.filter((f) => f.reason === "user_report" && f.reportedBy);
      const countedReports = countedReporters(compId);
      const c = s.comps.find((x) => x.id === compId);
      const hidden = hiddenReason(countedReports, s.reviews[compId]?.status ?? null);
      const hiddenAt = s.logs.find((l) => l.compId === compId && l.action === "hidden")?.createdAt ?? null;
      return {
        compId,
        comp: c ? { cardKey: c.cardKey, grader: c.grader, grade: c.grade, price: c.price, date: c.date, addedByEmail: c.addedBy } : null,
        countedReports,
        totalReports: new Set(users.map((f) => f.reportedBy)).size,
        reports: users.map((f) => ({ by: f.reportedBy as string, counted: f.counted, note: f.note, at: f.createdAt })),
        autoFlagged: list.some((f) => f.reason === "auto_out_of_range"),
        review: s.reviews[compId]?.status ?? null,
        reviewSource: s.reviews[compId]?.source ?? null,
        hidden,
        hiddenAt,
        autoRestoreAt: hidden === "review" && hiddenAt ? new Date(Date.parse(hiddenAt) + UNREVIEWED_RESTORE_DAYS * DAY).toISOString() : null,
        lastFlaggedAt: list[list.length - 1]!.createdAt,
      };
    });
    return { available: true, rows };
  }

  async listWants(userId: string) {
    return { available: true, rows: mem().wants.filter((w) => w.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)) };
  }

  async insertWant(row: WantInsert) {
    const s = mem();
    if (s.wants.some((w) => w.user_id === row.user_id && w.card_key === row.card_key && w.grader === row.grader && w.grade_min === row.grade_min && w.grade_max === row.grade_max)) {
      throw new Error("That card and grade range is already on your want list.");
    }
    const w: WantRow = { ...row, id: randomUUID(), created_at: new Date().toISOString() };
    s.wants.push(w);
    return w;
  }

  async updateWant(userId: string, id: string, patch: Partial<Pick<WantRow, "max_price" | "notes" | "grade_min" | "grade_max">>) {
    const w = mem().wants.find((x) => x.id === id && x.user_id === userId);
    if (!w) return false;
    Object.assign(w, patch);
    return true;
  }

  async deleteWant(userId: string, id: string) {
    const s = mem();
    const i = s.wants.findIndex((x) => x.id === id && x.user_id === userId);
    if (i < 0) return false;
    s.wants.splice(i, 1);
    return true;
  }

  async getAlertSettings(userId: string) {
    return { ...(mem().settings[userId] ?? DEFAULT_ALERT_SETTINGS) };
  }

  async upsertAlertSettings(userId: string, st: AlertSettings) {
    mem().settings[userId] = { ...st };
  }

  async listWantAlerts(userId: string, limit: number) {
    return mem().alerts.filter((a) => a.user_id === userId).slice(0, limit);
  }
}

// ─── Factories ───────────────────────────────────────────────────────────────

/** Store for the signed-in user (cookie session). */
export async function getPricingStore(): Promise<PricingStore> {
  if (!isSupabaseConfigured()) return new MemoryPricingStore();
  return new SupabasePricingStore(await createSupabaseServerClient(), createSupabaseAdminClient());
}

/** Cron / route handlers with no user session. */
export function getSystemPricingStore(): PricingStore {
  if (!isSupabaseConfigured()) return new MemoryPricingStore();
  const admin = createSupabaseAdminClient();
  return new SupabasePricingStore(admin, admin);
}

export const DEMO_PRICING_USER = DEMO_USER_ID;

// ─── Card search for "Add from search" (shared catalog: card_specs) ─────────

export interface CardSearchHit {
  specId: string | null;
  subjectName: string;
  year: number | null;
  brandSet: string;
  cardNumber: string;
  variant: string;
  category: string;
}

const escapeLike = (q: string) => q.replace(/[\\%_,()]/g, " ").trim();

export async function searchCardCatalog(rawQuery: string, limit = 12): Promise<CardSearchHit[]> {
  const q = escapeLike(rawQuery).slice(0, 60);
  if (q.length < 2) return [];
  const seen = new Set<string>();
  const out: CardSearchHit[] = [];
  const push = (h: CardSearchHit) => {
    const k = [h.subjectName, h.year, h.brandSet, h.cardNumber, h.variant].join("|").toLowerCase();
    if (seen.has(k) || !h.cardNumber) return;
    seen.add(k);
    out.push(h);
  };
  if (isSupabaseConfigured()) {
    const { data, error } = await createSupabaseAdminClient()
      .from("card_specs")
      .select("id, subject_name, year, brand_set, card_number, variant, category")
      .ilike("subject_name", `%${q}%`)
      .limit(60);
    if (error) throw new Error(`Search failed: ${error.message}`);
    for (const r of data ?? []) push({ specId: r.id, subjectName: r.subject_name, year: r.year ?? null, brandSet: r.brand_set ?? "", cardNumber: r.card_number ?? "", variant: r.variant ?? "", category: r.category });
  } else {
    const needle = q.toLowerCase();
    const memSpecs = ((globalThis as unknown as { __slabvaultMemory?: { specs?: { id: string; subject_name: string; year: number; brand_set: string; card_number: string; variant: string; category: string }[] } }).__slabvaultMemory?.specs ?? []);
    for (const s of [...memSpecs, ...DEMO_CATALOG.map((c) => ({ id: c.id, ...c.spec }))]) {
      if (!s.subject_name.toLowerCase().includes(needle)) continue;
      push({ specId: s.id ?? null, subjectName: s.subject_name, year: s.year ?? null, brandSet: s.brand_set, cardNumber: s.card_number, variant: s.variant, category: s.category });
    }
  }
  return out.slice(0, limit);
}
