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

export type SlabPatch = Partial<Pick<UserSlab, "vault_location" | "cost_basis" | "notes" | "acquired_date" | "my_value">>;

/**
 * Storage abstraction. Two implementations:
 *  - SupabaseStore: Postgres + RLS (production)
 *  - MemoryStore:   zero-setup demo mode (globalThis + optional .data/ JSON file)
 */
export interface DataStore {
  readonly mode: "supabase" | "memory";

  getProfile(userId: string, email?: string | null): Promise<Profile>;
  setTier(userId: string, tier: Tier, stripeCustomerId?: string | null): Promise<void>;
  setTierByStripeCustomer(stripeCustomerId: string, tier: Tier): Promise<void>;

  listFeeRules(): Promise<VaultFeeRule[]>;

  upsertCardSpec(spec: CardSpecInsert): Promise<CardSpec>;
  getCardSpecs(ids: string[]): Promise<CardSpec[]>;
  /** Specs with quotes synced since `sinceIso` (for the global arbitrage feed). */
  listRecentlySyncedSpecs(sinceIso: string, limit: number): Promise<CardSpec[]>;
  listStaleSpecs(olderThanIso: string, limit: number): Promise<CardSpec[]>;
  /** Marks synced AND clears the cron claim lock. */
  markSpecSynced(specId: string, atIso?: string): Promise<void>;
  /** Atomically claim stale specs for one cron run (sets sync_in_progress). */
  claimStaleSpecs(staleBeforeIso: string, limit: number, lockTtlSeconds: number): Promise<CardSpec[]>;
  releaseSpecClaim(specId: string): Promise<void>;
  /** Whole-job lock; false when another run holds it. */
  acquireJobLock(name: string, owner: string, ttlSeconds: number): Promise<boolean>;
  releaseJobLock(name: string, owner: string): Promise<void>;

  /** Chrome extension tokens — plaintext is returned once, only the hash is stored. */
  createExtensionToken(userId: string, tokenHash: string, hint: string, label: string): Promise<ExtensionToken>;
  listExtensionTokens(userId: string): Promise<ExtensionToken[]>;
  revokeExtensionToken(userId: string, tokenId: string): Promise<boolean>;
  /** Returns the owner of an active token and stamps last_used_at. */
  resolveExtensionToken(tokenHash: string): Promise<{ userId: string; email: string | null } | null>;

  /** Cross-user cache: has anyone already imported this cert? Saves PSA quota. */
  findCachedCert(grader: string, certNumber: string): Promise<{ spec: CardSpec; front: string | null; back: string | null } | null>;

  listUserSlabs(userId: string): Promise<UserSlab[]>;
  /** `system: true` writes with the service role (demo seeding) and bypasses DB tier triggers. */
  insertUserSlabs(rows: UserSlabInsert[], opts?: { system?: boolean }): Promise<UserSlab[]>;
  updateUserSlab(userId: string, slabId: string, patch: SlabPatch): Promise<UserSlab | null>;
  deleteUserSlab(userId: string, slabId: string): Promise<boolean>;
  deleteUserSlabsByCerts(userId: string, grader: string, certNumbers: string[]): Promise<void>;

  listQuotes(specIds: string[], sinceIso: string): Promise<MarketQuote[]>;
  insertQuotes(rows: MarketQuoteInsert[]): Promise<void>;

  listWatchlist(userId: string): Promise<WatchlistAlert[]>;
  upsertWatch(row: WatchlistAlertInsert): Promise<WatchlistAlert>;
  deleteWatch(userId: string, watchId: string): Promise<boolean>;
  listActiveWatchesForSpecs(specIds: string[]): Promise<WatchlistAlert[]>;
  markWatchesTriggered(watchIds: string[], atIso?: string): Promise<void>;

  // ─── Grade Check (migration 004) ───────────────────────────────────────────
  /** Checks this user created at or after `sinceIso` (free-tier monthly quota). */
  countGradeChecksSince(userId: string, sinceIso: string): Promise<number>;
  listGradeChecks(userId: string, limit: number): Promise<GradeCheck[]>;
  getGradeCheck(userId: string, id: string): Promise<GradeCheck | null>;
  /** Anonymous share page: only rows with is_public = true, safe columns only. */
  getPublicGradeCheck(id: string): Promise<PublicGradeCheck | null>;
  insertGradeCheck(row: GradeCheckInsert): Promise<GradeCheck>;
  updateGradeCheck(userId: string, id: string, patch: GradeCheckPatch): Promise<GradeCheck | null>;
  deleteGradeCheck(userId: string, id: string): Promise<boolean>;
  getGradeSettings(userId: string): Promise<UserGradeSettings | null>;
  upsertGradeSettings(row: UserGradeSettings): Promise<UserGradeSettings>;
  /** Private photo storage. `path` always starts with `${userId}/`. */
  uploadGradeImage(userId: string, path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Short-lived viewable URLs for stored photos (signed URLs in Supabase). */
  gradeImageUrls(paths: string[]): Promise<Record<string, string>>;
  /** Removes every grade check row, setting and photo for this user (account deletion). */
  deleteAllGradeData(userId: string): Promise<void>;
}

export class StoreError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
    this.name = "StoreError";
  }
}
