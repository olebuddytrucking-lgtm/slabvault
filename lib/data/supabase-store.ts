import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_FEE_RULES } from "@/lib/constants";
import { demoImageUrl } from "@/lib/data/grade-demo";
import type { DataStore, SlabPatch } from "@/lib/data/store";
import { StoreError } from "@/lib/data/store";
import type {
  ExtensionToken,
  CardSpec,
  GradeCheck,
  GradeCheckInsert,
  GradeCheckPatch,
  PublicGradeCheck,
  UserGradeSettings,
  CardSpecInsert,
  MarketQuote,
  MarketQuoteInsert,
  Profile,
  Tier,
  UserSlab,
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

// ─── Grade Check helpers ─────────────────────────────────────────────────────
export const GRADE_PHOTO_BUCKET = "grade-check-photos";

/** True when migration 004 hasn't been run yet (table or function missing). */
const gradeSetupMissing = (err: PostgrestError | null) =>
  Boolean(err && (err.code === "PGRST205" || err.code === "42P01" || err.code === "PGRST202" || /grade_checks|user_grade_settings|public_grade_check/.test(err.message ?? "") && /not find|does not exist|schema cache/i.test(err.message ?? "")));

function gcFail(err: PostgrestError | null, context: string) {
  if (!err) return;
  if (gradeSetupMissing(err)) throw new StoreError("Grade Check is still being set up. Please try again soon.", "GC_SETUP");
  if (err.message?.includes("FREE_TIER_GRADE_CHECKS")) throw new StoreError("Free accounts get 3 Grade Checks a month. Upgrade to Pro for unlimited checks.", "QUOTA");
  fail(err, context);
}

const toGradeCheck = (r: Record<string, unknown>): GradeCheck => ({
  ...(r as unknown as GradeCheck),
  year: num(r.year),
  raw_value: Number(r.raw_value ?? 0),
  fee: Number(r.fee ?? 0),
  shipping: Number(r.shipping ?? 0),
  expected_value: Number(r.expected_value ?? 0),
  gain: Number(r.gain ?? 0),
  grade_distribution: Array.isArray(r.grade_distribution) ? (r.grade_distribution as GradeCheck["grade_distribution"]) : [],
  graded_values: (r.graded_values ?? {}) as GradeCheck["graded_values"],
});
const toGradeSettings = (r: Record<string, unknown>): UserGradeSettings => ({
  ...(r as unknown as UserGradeSettings),
  default_fee: Number(r.default_fee),
  default_shipping: Number(r.default_shipping),
  graded_value_defaults: (r.graded_value_defaults ?? {}) as UserGradeSettings["graded_value_defaults"],
});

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

  // ─── Grade Check (migration 004) ───────────────────────────────────────────
  async countGradeChecksSince(userId: string, sinceIso: string) {
    const { count, error } = await this.user
      .from("grade_checks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", sinceIso);
    gcFail(error, "Count grade checks");
    return count ?? 0;
  }

  async listGradeChecks(userId: string, limit: number) {
    const { data, error } = await this.user.from("grade_checks").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
    gcFail(error, "Load grade checks");
    return (data ?? []).map(toGradeCheck);
  }

  async getGradeCheck(userId: string, id: string) {
    const { data, error } = await this.user.from("grade_checks").select("*").eq("user_id", userId).eq("id", id).maybeSingle();
    gcFail(error, "Load grade check");
    return data ? toGradeCheck(data) : null;
  }

  async getPublicGradeCheck(id: string): Promise<PublicGradeCheck | null> {
    // Anonymous-safe: definer function returns only is_public rows and no user info.
    const { data, error } = await this.user.rpc("public_grade_check", { p_id: id });
    gcFail(error, "Load shared grade check");
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;
    const g = toGradeCheck({ ...row, graded_values: {} });
    const { user_id: _u, back_image_path: _b, fee: _f, shipping: _s, graded_values: _v, status: _st, is_public: _p, ...pub } = g;
    void [_u, _b, _f, _s, _v, _st, _p];
    return pub;
  }

  async insertGradeCheck(row: GradeCheckInsert) {
    const { data, error } = await this.user.from("grade_checks").insert(row).select("*").single();
    gcFail(error, "Save grade check");
    return toGradeCheck(data as Record<string, unknown>);
  }

  async updateGradeCheck(userId: string, id: string, patch: GradeCheckPatch) {
    const { data, error } = await this.user.from("grade_checks").update(patch).eq("user_id", userId).eq("id", id).select("*").maybeSingle();
    gcFail(error, "Update grade check");
    return data ? toGradeCheck(data) : null;
  }

  async deleteGradeCheck(userId: string, id: string) {
    const existing = await this.getGradeCheck(userId, id);
    if (!existing) return false;
    const paths = [existing.front_image_path, existing.back_image_path].filter((p): p is string => Boolean(p && p.startsWith(`${userId}/`)));
    if (paths.length) await this.user.storage.from(GRADE_PHOTO_BUCKET).remove(paths);
    const { error } = await this.user.from("grade_checks").delete().eq("user_id", userId).eq("id", id);
    gcFail(error, "Delete grade check");
    return true;
  }

  async getGradeSettings(userId: string) {
    const { data, error } = await this.user.from("user_grade_settings").select("*").eq("user_id", userId).maybeSingle();
    gcFail(error, "Load grade settings");
    return data ? toGradeSettings(data) : null;
  }

  async upsertGradeSettings(row: UserGradeSettings) {
    const { data, error } = await this.user
      .from("user_grade_settings")
      .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      .select("*")
      .single();
    gcFail(error, "Save grade settings");
    return toGradeSettings(data as Record<string, unknown>);
  }

  async uploadGradeImage(userId: string, path: string, bytes: Uint8Array, contentType: string) {
    if (!path.startsWith(`${userId}/`)) throw new StoreError("Photo path must be inside your own folder.");
    const { error } = await this.user.storage.from(GRADE_PHOTO_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (error) {
      if (/bucket not found/i.test(error.message)) throw new StoreError("Grade Check is still being set up. Please try again soon.", "GC_SETUP");
      throw new StoreError(`Upload photo: ${error.message}`);
    }
  }

  async gradeImageUrls(paths: string[]) {
    const out: Record<string, string> = {};
    const real: string[] = [];
    for (const p of paths) {
      const demo = demoImageUrl(p);
      if (demo) out[p] = demo;
      else real.push(p);
    }
    if (real.length) {
      // Service role signs; callers only pass paths from rows they were allowed to read.
      const { data } = await this.admin.storage.from(GRADE_PHOTO_BUCKET).createSignedUrls(real, 60 * 30);
      for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
    }
    return out;
  }

  async deleteAllGradeData(userId: string) {
    const bucket = this.admin.storage.from(GRADE_PHOTO_BUCKET);
    for (;;) {
      const { data, error } = await bucket.list(userId, { limit: 100 });
      if (error || !data?.length) break;
      const { error: rmErr } = await bucket.remove(data.map((f) => `${userId}/${f.name}`));
      if (rmErr) break;
    }
    const { error } = await this.admin.from("grade_checks").delete().eq("user_id", userId);
    if (error && !gradeSetupMissing(error)) gcFail(error, "Delete grade checks");
    const { error: sErr } = await this.admin.from("user_grade_settings").delete().eq("user_id", userId);
    if (sErr && !gradeSetupMissing(sErr)) gcFail(sErr, "Delete grade settings");
  }
}
