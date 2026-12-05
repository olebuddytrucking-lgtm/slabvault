import "server-only";
import { buybackVaultsEnabled } from "@/lib/feature-flags";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_FEE_RULES } from "@/lib/constants";
import type { DataStore, SlabPatch } from "@/lib/data/store";
import { StoreError } from "@/lib/data/store";
import type {
  ExtensionToken,
  CardSpec,
  CardSpecInsert,
  MarketQuote,
  MarketQuoteInsert,
  PortfolioSnapshot,
  Profile,
  Tier,
  UserCustodyFeeOverride,
  UserCustodyFeeOverrideInsert,
  UserSlab,
  UserSlabCustody,
  UserSlabCustodyInsert,
  UserSlabInsert,
  VaultFeeRule,
  WatchlistAlert,
  WatchlistAlertInsert,
} from "@/types/database";

const CHUNK = 100;
const PAGE = 1000;

function fail(err: PostgrestError | null, context: string): never | void {
  if (!err) return;
  if (err.message?.includes("FREE_TIER_")) throw new StoreError(err.message.split(":").slice(1).join(":").trim() || err.message, "TIER_LIMIT");
  if (err.code === "23505") throw new StoreError("That cert is already in your portfolio.", err.code);
  throw new StoreError(`${context}: ${err.message}`, err.code);
}

const chunk = <T,>(arr: T[], size = CHUNK) => Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size));

const num = (v: unknown) => (v == null ? null : Number(v));
const toSpec = (r: Record<string, unknown>): CardSpec => ({ ...(r as unknown as CardSpec), grade: Number(r.grade), year: Number(r.year), pop_count: num(r.pop_count), pop_higher: num(r.pop_higher) });
const toSlab = (r: Record<string, unknown>): UserSlab => ({
  ...(r as unknown as UserSlab),
  cost_basis: Number(r.cost_basis),
  my_value: r.my_value == null ? null : Number(r.my_value),
});

/** True when the DB hasn't had migration 003 (user_slabs.my_value) applied yet. */
const missingMyValueColumn = (err: PostgrestError | null) =>
  Boolean(err && /my_value/.test(err.message ?? "") && (err.code === "PGRST204" || err.code === "42703" || /column/i.test(err.message ?? "")));
const withoutMyValue = <T extends { my_value?: unknown }>(r: T) => {
  const { my_value: _drop, ...rest } = r;
  void _drop;
  return rest;
};
/** True when migration 005 (portfolio_snapshots) hasn't been applied yet. */
export const missingSnapshotsTable = (err: Pick<PostgrestError, "code" | "message"> | null) =>
  Boolean(
    err &&
      (err.code === "42P01" ||
        err.code === "PGRST205" ||
        (/portfolio_snapshots/.test(err.message ?? "") && /does not exist|could not find|schema cache/i.test(err.message ?? ""))),
  );

const missingCustodyTable = (err: Pick<PostgrestError, "code" | "message"> | null) =>
  Boolean(
    err &&
      (err.code === "42P01" ||
        err.code === "PGRST205" ||
        (/(user_slab_custody|user_custody_fee_overrides)/.test(err.message ?? "") && /does not exist|could not find|schema cache/i.test(err.message ?? ""))),
  );
const toCustody = (r: Record<string, unknown>): UserSlabCustody => ({
  id: String(r.id),
  user_id: String(r.user_id),
  user_slab_id: String(r.user_slab_id),
  platform_code: r.platform_code as UserSlabCustody["platform_code"],
  custom_name: (r.custom_name as string | null) ?? null,
  underlying_vault_code: (r.underlying_vault_code as UserSlabCustody["underlying_vault_code"]) ?? null,
  fees_known: Boolean(r.fees_known),
  created_at: String(r.created_at),
  updated_at: String(r.updated_at),
});
const toOverride = (r: Record<string, unknown>): UserCustodyFeeOverride => ({
  id: String(r.id),
  user_id: String(r.user_id),
  platform_code: r.platform_code as UserCustodyFeeOverride["platform_code"],
  custom_name: (r.custom_name as string | null) ?? null,
  seller_fee_pct: r.seller_fee_pct == null ? null : Number(r.seller_fee_pct),
  flat_fee: r.flat_fee == null ? null : Number(r.flat_fee),
  shipping_deduction: r.shipping_deduction == null ? null : Number(r.shipping_deduction),
  withdrawal_fee: r.withdrawal_fee == null ? null : Number(r.withdrawal_fee),
  notes: (r.notes as string | null) ?? null,
  created_at: String(r.created_at),
  updated_at: String(r.updated_at),
});

const toSnapshot = (r: Record<string, unknown>): PortfolioSnapshot => ({
  user_id: String(r.user_id),
  snapshot_date: String(r.snapshot_date).slice(0, 10),
  total_value: Number(r.total_value ?? 0),
  total_cost: Number(r.total_cost ?? 0),
  slab_count: Number(r.slab_count ?? 0),
  by_vault: (r.by_vault && typeof r.by_vault === "object" ? r.by_vault : {}) as PortfolioSnapshot["by_vault"],
  created_at: r.created_at == null ? undefined : String(r.created_at),
});
const toQuote = (r: Record<string, unknown>): MarketQuote => ({ ...(r as unknown as MarketQuote), price: Number(r.price), shipping_cost: Number(r.shipping_cost ?? 0) });
const toWatch = (r: Record<string, unknown>): WatchlistAlert => ({ ...(r as unknown as WatchlistAlert), target_max_buy_price: num(r.target_max_buy_price), min_arbitrage_spread: num(r.min_arbitrage_spread) });
const toRule = (r: Record<string, unknown>): VaultFeeRule => ({
  ...(r as unknown as VaultFeeRule),
  seller_fee_pct: Number(r.seller_fee_pct),
  high_value_threshold: num(r.high_value_threshold),
  high_value_fee_pct: num(r.high_value_fee_pct),
  flat_fee: Number(r.flat_fee),
  shipping_deduction: Number(r.shipping_deduction),
  withdrawal_fee: Number(r.withdrawal_fee),
});

const SPEC_CONFLICT = "category,sport_or_game,year,brand_set,card_number,variant,grader,grade";

/**
 * `user` — cookie-bound client (RLS) for the user's own rows.
 * `admin` — service role for shared tables (card_specs, market_quotes) and cross-user work.
 * For cron/webhooks pass the admin client as both.
 */
export class SupabaseStore implements DataStore {
  readonly mode = "supabase" as const;
  constructor(private user: SupabaseClient, private admin: SupabaseClient) {}

  async getProfile(userId: string, email?: string | null): Promise<Profile> {
    const { data, error } = await this.user.from("profiles").select("*").eq("id", userId).maybeSingle();
    fail(error, "Load profile");
    if (data) return data as Profile;
    // Trigger normally creates it; self-heal if the user predates the migration.
    // Insert-if-missing only: never overwrite an existing profile (RLS may simply hide it).
    const { error: insErr } = await this.admin
      .from("profiles")
      .upsert({ id: userId, email: email ?? null }, { onConflict: "id", ignoreDuplicates: true });
    fail(insErr, "Create profile");
    const { data: row, error: readErr } = await this.admin.from("profiles").select("*").eq("id", userId).single();
    fail(readErr, "Load profile");
    return row as Profile;
  }

  async setTier(userId: string, tier: Tier, stripeCustomerId?: string | null) {
    const patch: Record<string, unknown> = { tier };
    if (stripeCustomerId !== undefined) patch.stripe_customer_id = stripeCustomerId;
    const { error } = await this.admin.from("profiles").update(patch).eq("id", userId);
    fail(error, "Update tier");
  }

  async setTierByStripeCustomer(stripeCustomerId: string, tier: Tier) {
    const { error } = await this.admin.from("profiles").update({ tier }).eq("stripe_customer_id", stripeCustomerId);
    fail(error, "Update tier by customer");
  }

  async listFeeRules() {
    const { data, error } = await this.admin.from("vault_fee_rules").select("*");
    fail(error, "Load fee rules");
    return data && data.length ? data.map(toRule) : DEFAULT_FEE_RULES;
  }

  async upsertCardSpec(spec: CardSpecInsert): Promise<CardSpec> {
    const { id: _ignored, ...row } = spec;
    // Don't clobber pop counts with nulls from PSA's free tier.
    const payload: Record<string, unknown> = { ...row };
    if (payload.pop_count == null) delete payload.pop_count;
    if (payload.pop_higher == null) delete payload.pop_higher;
    const { data, error } = await this.admin
      .from("card_specs")
      .upsert(payload, { onConflict: SPEC_CONFLICT, ignoreDuplicates: false })
      .select("*")
      .single();
    fail(error, "Save card spec");
    return toSpec(data as Record<string, unknown>);
  }

  async getCardSpecs(ids: string[]) {
    const out: CardSpec[] = [];
    for (const part of chunk([...new Set(ids)])) {
      if (!part.length) continue;
      const { data, error } = await this.admin.from("card_specs").select("*").in("id", part);
      fail(error, "Load card specs");
      out.push(...(data ?? []).map(toSpec));
    }
    return out;
  }

  async listRecentlySyncedSpecs(sinceIso: string, limit: number) {
    const { data, error } = await this.admin
      .from("card_specs")
      .select("*")
      .gte("last_synced_at", sinceIso)
      .order("last_synced_at", { ascending: false })
      .limit(limit);
    fail(error, "Load synced specs");
    return (data ?? []).map(toSpec);
  }

  async listStaleSpecs(olderThanIso: string, limit: number) {
    const { data, error } = await this.admin
      .from("card_specs")
      .select("*")
      .or(`last_synced_at.is.null,last_synced_at.lt.${olderThanIso}`)
      .order("last_synced_at", { ascending: true, nullsFirst: true })
      .limit(limit);
    fail(error, "Load stale specs");
    return (data ?? []).map(toSpec);
  }

  async markSpecSynced(specId: string, atIso = new Date().toISOString()) {
    const { error } = await this.admin.from("card_specs").update({ last_synced_at: atIso, sync_in_progress: null }).eq("id", specId);
    fail(error, "Mark spec synced");
  }

  async claimStaleSpecs(staleBeforeIso: string, limit: number, lockTtlSeconds: number) {
    const { data, error } = await this.admin.rpc("claim_stale_card_specs", {
      p_stale_before: staleBeforeIso,
      p_limit: limit,
      p_lock_ttl_seconds: lockTtlSeconds,
    });
    fail(error, "Claim stale specs (did you run migration 002?)");
    return ((data as Record<string, unknown>[] | null) ?? []).map(toSpec);
  }

  async releaseSpecClaim(specId: string) {
    const { error } = await this.admin.from("card_specs").update({ sync_in_progress: null }).eq("id", specId);
    fail(error, "Release spec claim");
  }

  async acquireJobLock(name: string, owner: string, ttlSeconds: number) {
    const { data, error } = await this.admin.rpc("acquire_job_lock", { p_name: name, p_owner: owner, p_ttl_seconds: ttlSeconds });
    fail(error, "Acquire job lock (did you run migration 002?)");
    return data === true;
  }

  async releaseJobLock(name: string, owner: string) {
    const { error } = await this.admin.rpc("release_job_lock", { p_name: name, p_owner: owner });
    fail(error, "Release job lock");
  }

  async createExtensionToken(userId: string, tokenHash: string, hint: string, label: string) {
    const { data, error } = await this.admin
      .from("extension_tokens")
      .insert({ user_id: userId, token_hash: tokenHash, token_hint: hint, label })
      .select("id, user_id, token_hint, label, created_at, last_used_at, revoked_at")
      .single();
    fail(error, "Create extension token");
    return data as ExtensionToken;
  }

  async listExtensionTokens(userId: string) {
    const { data, error } = await this.admin
      .from("extension_tokens")
      .select("id, user_id, token_hint, label, created_at, last_used_at, revoked_at")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false });
    fail(error, "List extension tokens");
    return (data ?? []) as ExtensionToken[];
  }

  async revokeExtensionToken(userId: string, tokenId: string) {
    const { data, error } = await this.admin
      .from("extension_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", tokenId)
      .eq("user_id", userId)
      .is("revoked_at", null)
      .select("id");
    fail(error, "Revoke extension token");
    return (data?.length ?? 0) > 0;
  }

  async resolveExtensionToken(tokenHash: string) {
    const { data, error } = await this.admin
      .from("extension_tokens")
      .select("id, user_id")
      .eq("token_hash", tokenHash)
      .is("revoked_at", null)
      .maybeSingle();
    fail(error, "Resolve extension token");
    if (!data) return null;
    await this.admin.from("extension_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
    const { data: profile } = await this.admin.from("profiles").select("email").eq("id", data.user_id).maybeSingle();
    return { userId: data.user_id as string, email: (profile?.email as string | null) ?? null };
  }

  async findCachedCert(grader: string, certNumber: string) {
    const { data, error } = await this.admin
      .from("user_slabs")
      .select("front_image_url, back_image_url, card_specs(*)")
      .eq("grader", grader)
      .eq("cert_number", certNumber)
      .limit(1)
      .maybeSingle();
    fail(error, "Cert cache lookup");
    const specRow = data?.card_specs as unknown as Record<string, unknown> | null | undefined;
    if (!data || !specRow) return null;
    return { spec: toSpec(specRow), front: data.front_image_url as string | null, back: data.back_image_url as string | null };
  }

  async listUserSlabs(userId: string) {
    const out: UserSlab[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.user
        .from("user_slabs")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .range(from, from + PAGE - 1);
      fail(error, "Load slabs");
      out.push(...(data ?? []).map(toSlab));
      if (!data || data.length < PAGE) break;
    }
    return out;
  }

  async insertUserSlabs(rows: UserSlabInsert[], opts?: { system?: boolean }) {
    if (!rows.length) return [];
    const client = opts?.system ? this.admin : this.user;
    let { data, error } = await client.from("user_slabs").insert(rows).select("*");
    if (missingMyValueColumn(error)) {
      console.warn("[slabs] user_slabs.my_value missing (run migration 003); saving without it");
      ({ data, error } = await client.from("user_slabs").insert(rows.map(withoutMyValue)).select("*"));
    }
    fail(error, "Save slabs");
    return (data ?? []).map(toSlab);
  }

  async updateUserSlab(userId: string, slabId: string, patch: SlabPatch) {
    let { data, error } = await this.user.from("user_slabs").update(patch).eq("id", slabId).eq("user_id", userId).select("*").maybeSingle();
    if (missingMyValueColumn(error)) {
      console.warn("[slabs] user_slabs.my_value missing (run migration 003); updating without it");
      ({ data, error } = await this.user.from("user_slabs").update(withoutMyValue(patch)).eq("id", slabId).eq("user_id", userId).select("*").maybeSingle());
    }
    fail(error, "Update slab");
    return data ? toSlab(data) : null;
  }

  async deleteUserSlab(userId: string, slabId: string) {
    const { data, error } = await this.user.from("user_slabs").delete().eq("id", slabId).eq("user_id", userId).select("id");
    fail(error, "Delete slab");
    return (data?.length ?? 0) > 0;
  }

  async deleteUserSlabsByCerts(userId: string, grader: string, certNumbers: string[]) {
    if (!certNumbers.length) return;
    const { error } = await this.admin.from("user_slabs").delete().eq("user_id", userId).eq("grader", grader).in("cert_number", certNumbers);
    fail(error, "Delete slabs");
  }

  async listQuotes(specIds: string[], sinceIso: string) {
    const out: MarketQuote[] = [];
    for (const part of chunk([...new Set(specIds)])) {
      if (!part.length) continue;
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await this.admin
          .from("market_quotes")
          .select("*")
          .in("card_spec_id", part)
          .gte("recorded_at", sinceIso)
          .order("recorded_at", { ascending: false })
          .range(from, from + PAGE - 1);
        fail(error, "Load quotes");
        out.push(...(data ?? []).map(toQuote));
        if (!data || data.length < PAGE) break;
      }
    }
    return out;
  }

  async insertQuotes(rows: MarketQuoteInsert[]) {
    for (const part of chunk(rows, 500)) {
      if (!part.length) continue;
      const { error } = await this.admin.from("market_quotes").insert(part);
      fail(error, "Save quotes");
    }
  }

  async listWatchlist(userId: string) {
    const { data, error } = await this.user.from("watchlist_alerts").select("*").eq("user_id", userId).order("created_at", { ascending: false });
    fail(error, "Load watchlist");
    return (data ?? []).map(toWatch);
  }

  async upsertWatch(row: WatchlistAlertInsert) {
    const { data, error } = await this.user.from("watchlist_alerts").upsert(row, { onConflict: "user_id,card_spec_id" }).select("*").single();
    fail(error, "Save watchlist alert");
    return toWatch(data as Record<string, unknown>);
  }

  async deleteWatch(userId: string, watchId: string) {
    const { data, error } = await this.user.from("watchlist_alerts").delete().eq("id", watchId).eq("user_id", userId).select("id");
    fail(error, "Delete watchlist alert");
    return (data?.length ?? 0) > 0;
  }

  async listActiveWatchesForSpecs(specIds: string[]) {
    const out: WatchlistAlert[] = [];
    for (const part of chunk([...new Set(specIds)])) {
      if (!part.length) continue;
      const { data, error } = await this.admin.from("watchlist_alerts").select("*").eq("is_active", true).in("card_spec_id", part);
      fail(error, "Load watches");
      out.push(...(data ?? []).map(toWatch));
    }
    return out;
  }

  async markWatchesTriggered(watchIds: string[], atIso = new Date().toISOString()) {
    if (!watchIds.length) return;
    const { error } = await this.admin.from("watchlist_alerts").update({ last_triggered_at: atIso }).in("id", watchIds);
    fail(error, "Mark watches triggered");
  }

  async listAllUserSlabs() {
    const out: UserSlab[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.admin.from("user_slabs").select("*").order("id").range(from, from + PAGE - 1);
      fail(error, "Load all slabs");
      out.push(...(data ?? []).map(toSlab));
      if (!data || data.length < PAGE) break;
    }
    return out;
  }

  async listPortfolioSnapshots(userId: string, sinceDate: string) {
    const { data, error } = await this.user
      .from("portfolio_snapshots")
      .select("*")
      .eq("user_id", userId)
      .gte("snapshot_date", sinceDate)
      .order("snapshot_date", { ascending: true })
      .limit(1000);
    if (missingSnapshotsTable(error)) return { available: false, rows: [] };
    fail(error, "Load portfolio snapshots");
    return { available: true, rows: (data ?? []).map(toSnapshot) };
  }

  async upsertPortfolioSnapshots(rows: PortfolioSnapshot[]) {
    let written = 0;
    for (const part of chunk(rows)) {
      const { error } = await this.admin
        .from("portfolio_snapshots")
        .upsert(part.map(({ created_at: _c, ...r }) => { void _c; return r; }), { onConflict: "user_id,snapshot_date" });
      if (missingSnapshotsTable(error)) return { available: false, written };
      fail(error, "Save portfolio snapshots");
      written += part.length;
    }
    if (rows.length === 0) {
      // Probe so the caller still learns whether migration 005 has run.
      const { error } = await this.admin.from("portfolio_snapshots").select("user_id", { head: true, count: "exact" }).limit(1);
      if (missingSnapshotsTable(error)) return { available: false, written: 0 };
      fail(error, "Probe portfolio snapshots");
    }
    return { available: true, written };
  }

  async listSlabCustody(userId: string) {
    if (!buybackVaultsEnabled()) return { available: false, rows: [] }; // flag off: never touch the migration-013 tables
    const { data, error } = await this.user.from("user_slab_custody").select("*").eq("user_id", userId);
    if (missingCustodyTable(error)) return { available: false, rows: [] };
    fail(error, "Load custody");
    return { available: true, rows: (data ?? []).map((r) => toCustody(r as Record<string, unknown>)) };
  }

  async upsertSlabCustody(row: UserSlabCustodyInsert) {
    if (!buybackVaultsEnabled()) return { available: false, row: null }; // flag off: never touch the migration-013 tables
    const payload = {
      user_id: row.user_id,
      user_slab_id: row.user_slab_id,
      platform_code: row.platform_code,
      custom_name: row.custom_name ?? null,
      underlying_vault_code: row.underlying_vault_code ?? null,
      fees_known: row.fees_known,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await this.user
      .from("user_slab_custody")
      .upsert(payload, { onConflict: "user_slab_id" })
      .select("*")
      .maybeSingle();
    if (missingCustodyTable(error)) return { available: false, row: null };
    fail(error, "Save custody");
    return { available: true, row: data ? toCustody(data as Record<string, unknown>) : null };
  }

  async listFeeOverrides(userId: string) {
    if (!buybackVaultsEnabled()) return { available: false, rows: [] }; // flag off: never touch the migration-013 tables
    const { data, error } = await this.user.from("user_custody_fee_overrides").select("*").eq("user_id", userId);
    if (missingCustodyTable(error)) return { available: false, rows: [] };
    fail(error, "Load fee overrides");
    return { available: true, rows: (data ?? []).map((r) => toOverride(r as Record<string, unknown>)) };
  }

  async upsertFeeOverride(row: UserCustodyFeeOverrideInsert) {
    if (!buybackVaultsEnabled()) return { available: false, row: null }; // flag off: never touch the migration-013 tables
    const payload = {
      user_id: row.user_id,
      platform_code: row.platform_code,
      custom_name: row.custom_name ?? null,
      seller_fee_pct: row.seller_fee_pct ?? null,
      flat_fee: row.flat_fee ?? null,
      shipping_deduction: row.shipping_deduction ?? null,
      withdrawal_fee: row.withdrawal_fee ?? null,
      notes: row.notes ?? null,
      updated_at: new Date().toISOString(),
    };
    // Unique is on (user_id, platform_code, coalesce(custom_name,'')) — PostgREST upsert may need a delete+insert if conflict target isn't a named constraint. Try upsert, fall back to update-or-insert.
    const existing = await this.user
      .from("user_custody_fee_overrides")
      .select("*")
      .eq("user_id", row.user_id)
      .eq("platform_code", row.platform_code);
    if (missingCustodyTable(existing.error)) return { available: false, row: null };
    const match = (existing.data ?? []).find((r) => (r.custom_name ?? null) === (payload.custom_name ?? null));
    if (match) {
      const { data, error } = await this.user
        .from("user_custody_fee_overrides")
        .update(payload)
        .eq("id", match.id)
        .eq("user_id", row.user_id)
        .select("*")
        .maybeSingle();
      fail(error, "Update fee override");
      return { available: true, row: data ? toOverride(data as Record<string, unknown>) : null };
    }
    const { data, error } = await this.user.from("user_custody_fee_overrides").insert(payload).select("*").maybeSingle();
    if (missingCustodyTable(error)) return { available: false, row: null };
    fail(error, "Save fee override");
    return { available: true, row: data ? toOverride(data as Record<string, unknown>) : null };
  }
}
