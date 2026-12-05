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
import { accountOldEnough } from "@/lib/pricing/account-age";
import { hiddenReason, type HiddenReason, type ReviewStatus } from "@/lib/pricing/report-rules";

export const MISSING_TABLE = /does not exist|schema cache|relation .* does not exist|PGRST205|42P01/i;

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
  /** Different users who reported it. */
  userReports: number;
  reporterEmails: string[];
  notes: string[];
  autoFlagged: boolean;
  review: ReviewStatus;
  hidden: HiddenReason;
  lastFlaggedAt: string;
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
  flagComp(compId: string, reason: CompFlagReason, reportedBy: string | null, note: string | null): Promise<"ok" | "duplicate" | "unavailable">;
  countReportsBy(userId: string, sinceIso: string): Promise<number>;
  /** Distinct users who reported the sale, and the admin decision if any. */
  compReportState(compId: string): Promise<{ userReports: number; review: ReviewStatus }>;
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

  /** Sale id -> why it's hidden, for the sales of these cards. Empty before migration 014 (nothing can be reported yet). */
  private async hiddenStates(cardKeys: string[]): Promise<Map<string, Exclude<HiddenReason, null>>> {
    const out = new Map<string, Exclude<HiddenReason, null>>();
    if (cardKeys.length === 0) return out;
    const reporters = new Map<string, Set<string>>();
    const review = new Map<string, ReviewStatus>();
    const flags = await this.admin.from("price_comp_flags").select("comp_id, reported_by, price_comps!inner(card_key)").eq("reason", "user_report").in("price_comps.card_key", cardKeys).limit(20000);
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
    const { data } = await this.admin.from("price_comp_flags").select("reported_by").eq("comp_id", compId).eq("reason", "user_report");
    const userReports = new Set((data ?? []).map((r) => r.reported_by as string | null).filter((x): x is string => !!x)).size;
    const { data: rev } = await this.admin.from("price_comp_review").select("status").eq("comp_id", compId).maybeSingle();
    return { userReports, review: ((rev?.status as ReviewStatus | undefined) ?? null) };
  }

  async setCompReview(compId: string, status: "restored" | "removed", adminId: string) {
    const { error } = await this.admin.from("price_comp_review").upsert({ comp_id: compId, status, decided_by: adminId, decided_at: new Date().toISOString() }, { onConflict: "comp_id" });
    if (!error) return "ok" as const;
    if (MISSING_TABLE.test(error.message)) return "unavailable" as const;
    throw new Error(`Couldn't save the decision: ${error.message}`);
  }

  /** Account ids old enough to count (profiles.created_at). Fails closed: on error nobody's sales count toward shared values. */
  private async eligibleAccounts(ids: string[]): Promise<Set<string>> {
    const ok = new Set<string>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await this.admin.from("profiles").select("id, created_at").in("id", ids.slice(i, i + 200));
      if (error) {
        console.warn("[pricing] account age check failed:", error.message);
        return new Set();
      }
      for (const p of data ?? []) if (accountOldEnough(p.created_at as string)) ok.add(p.id as string);
    }
    return ok;
  }

  async getCompPool(compId: string) {
    const { data, error } = await this.admin.from("price_comps").select("card_key, grader, grade, source, added_by").eq("id", compId).maybeSingle();
    if (error || !data || data.source !== "manual") return null;
    return { cardKey: data.card_key as string, grader: data.grader as string, grade: num(data.grade), addedBy: (data.added_by as string | null) ?? null };
  }

  async flagComp(compId: string, reason: CompFlagReason, reportedBy: string | null, note: string | null) {
    const { error } = await this.admin.from("price_comp_flags").insert({ comp_id: compId, reason, reported_by: reportedBy, note });
    if (!error) return "ok" as const;
    if (MISSING_TABLE.test(error.message)) return "unavailable" as const;
    if (/duplicate key|23505/i.test(error.message)) return "duplicate" as const;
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
      .select("comp_id, reason, note, created_at, reported_by, price_comps(card_key, grader, grade, sale_price, sale_date, added_by)")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) {
      if (MISSING_TABLE.test(error.message)) return { available: false, rows: [] };
      throw new Error(`Couldn't load flags: ${error.message}`);
    }
    type Raw = { comp_id: string; reason: CompFlagReason; note: string | null; created_at: string; reported_by: string | null; price_comps: { card_key: string; grader: string; grade: number; sale_price: number; sale_date: string; added_by: string | null } | null };
    const raw = (data ?? []) as unknown as Raw[];
    const ids = [...new Set(raw.flatMap((r) => [r.reported_by, r.price_comps?.added_by]).filter((x): x is string => !!x))];
    const emails = new Map<string, string | null>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: profs } = await this.admin.from("profiles").select("id, email").in("id", ids.slice(i, i + 200));
      for (const p of profs ?? []) emails.set(p.id as string, (p.email as string | null) ?? null);
    }
    const compIds = [...new Set(raw.map((r) => r.comp_id))];
    const reviews = new Map<string, ReviewStatus>();
    for (let i = 0; i < compIds.length; i += 200) {
      const { data: rev } = await this.admin.from("price_comp_review").select("comp_id, status").in("comp_id", compIds.slice(i, i + 200));
      for (const r of rev ?? []) reviews.set(r.comp_id as string, r.status as ReviewStatus);
    }
    const bySale = new Map<string, Raw[]>();
    for (const r of raw) bySale.set(r.comp_id, [...(bySale.get(r.comp_id) ?? []), r]);
    const rows: FlaggedSaleRow[] = [...bySale.entries()].map(([compId, list]) => {
      const users = list.filter((r) => r.reason === "user_report" && r.reported_by);
      const userReports = new Set(users.map((r) => r.reported_by)).size;
      const c = list[0]!.price_comps;
      return {
        compId,
        comp: c ? { cardKey: c.card_key, grader: c.grader, grade: num(c.grade), price: num(c.sale_price), date: String(c.sale_date).slice(0, 10), addedByEmail: c.added_by ? emails.get(c.added_by) ?? null : null } : null,
        userReports,
        reporterEmails: [...new Set(users.map((r) => emails.get(r.reported_by!) ?? "unknown"))],
        notes: list.map((r) => r.note).filter((n): n is string => !!n),
        autoFlagged: list.some((r) => r.reason === "auto_out_of_range"),
        review: reviews.get(compId) ?? null,
        hidden: hiddenReason(userReports, reviews.get(compId) ?? null),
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
  flags: { id: string; compId: string; reason: CompFlagReason; reportedBy: string | null; note: string | null; createdAt: string }[];
  reviews: Record<string, "restored" | "removed">;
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
  if (!g.__slabvaultPricing) g.__slabvaultPricing = { comps: seedDemoComps(), wants: [], settings: {}, alerts: [], flags: [], reviews: {} };
  g.__slabvaultPricing.flags ??= [];
  g.__slabvaultPricing.reviews ??= {};
  return g.__slabvaultPricing;
}

class MemoryPricingStore implements PricingStore {
  readonly mode = "memory" as const;

  async listPoolComps(pools: PoolRef[], sinceDate: string) {
    const wanted = new Set(pools.map((p) => poolId(p.cardKey, p.grader, p.grade)));
    const byPool = new Map<string, StoredComp[]>();
    for (const c of mem().comps) {
      const id = poolId(c.cardKey, c.grader, c.grade);
      if (!wanted.has(id) || c.date < sinceDate || c.source === "ebay_sold") continue;
      const list = byPool.get(id) ?? [];
      const why = hiddenReason(new Set(mem().flags.filter((f) => f.compId === c.id && f.reason === "user_report" && f.reportedBy).map((f) => f.reportedBy)).size, mem().reviews[c.id] ?? null);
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
    delete s.reviews[compId];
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

  async flagComp(compId: string, reason: CompFlagReason, reportedBy: string | null, note: string | null) {
    const s = mem();
    if (reportedBy && s.flags.some((f) => f.compId === compId && f.reportedBy === reportedBy)) return "duplicate" as const;
    if (!reportedBy && s.flags.some((f) => f.compId === compId && f.reason === reason)) return "duplicate" as const;
    s.flags.push({ id: randomUUID(), compId, reason, reportedBy, note, createdAt: new Date().toISOString() });
    return "ok" as const;
  }

  async countReportsBy(userId: string, sinceIso: string) {
    return mem().flags.filter((f) => f.reportedBy === userId && f.createdAt >= sinceIso).length;
  }

  async compReportState(compId: string) {
    const s = mem();
    return { userReports: new Set(s.flags.filter((f) => f.compId === compId && f.reason === "user_report" && f.reportedBy).map((f) => f.reportedBy)).size, review: s.reviews[compId] ?? null };
  }

  async setCompReview(compId: string, status: "restored" | "removed") {
    mem().reviews[compId] = status;
    return "ok" as const;
  }

  async listFlaggedSales(limit: number) {
    const s = mem();
    const ids = [...new Set([...s.flags].reverse().map((f) => f.compId))];
    const rows: FlaggedSaleRow[] = ids.slice(0, limit).map((compId) => {
      const list = s.flags.filter((f) => f.compId === compId);
      const users = list.filter((f) => f.reason === "user_report" && f.reportedBy);
      const userReports = new Set(users.map((f) => f.reportedBy)).size;
      const c = s.comps.find((x) => x.id === compId);
      return {
        compId,
        comp: c ? { cardKey: c.cardKey, grader: c.grader, grade: c.grade, price: c.price, date: c.date, addedByEmail: c.addedBy } : null,
        userReports,
        reporterEmails: [...new Set(users.map((f) => f.reportedBy as string))],
        notes: list.map((f) => f.note).filter((n): n is string => !!n),
        autoFlagged: list.some((f) => f.reason === "auto_out_of_range"),
        review: s.reviews[compId] ?? null,
        hidden: hiddenReason(userReports, s.reviews[compId] ?? null),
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
