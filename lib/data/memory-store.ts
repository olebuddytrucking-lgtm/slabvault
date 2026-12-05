import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DEFAULT_FEE_RULES } from "@/lib/constants";
import { buybackVaultsEnabled } from "@/lib/feature-flags";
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

interface MemoryState {
  profiles: Profile[];
  specs: CardSpec[];
  slabs: UserSlab[];
  quotes: MarketQuote[];
  watch: WatchlistAlert[];
  feeRules: VaultFeeRule[];
  tokens?: (ExtensionToken & { token_hash: string })[];
  locks?: Record<string, { until: number; owner: string }>;
  snapshots?: PortfolioSnapshot[];
  custody?: UserSlabCustody[];
  feeOverrides?: UserCustodyFeeOverride[];
}

const FILE = path.join(process.cwd(), ".data", "memory-store.json");
const g = globalThis as unknown as { __slabvaultMemory?: MemoryState; __slabvaultSaveTimer?: NodeJS.Timeout };

function load(): MemoryState {
  if (g.__slabvaultMemory) return g.__slabvaultMemory;
  let state: MemoryState = { profiles: [], specs: [], slabs: [], quotes: [], watch: [], feeRules: DEFAULT_FEE_RULES };
  try {
    if (fs.existsSync(FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FILE, "utf8")) as Partial<MemoryState>;
      state = { ...state, ...parsed, feeRules: parsed.feeRules?.length ? parsed.feeRules : DEFAULT_FEE_RULES };
    }
  } catch {
    // Corrupt or unreadable file → start fresh.
  }
  g.__slabvaultMemory = state;
  return state;
}

/** Best-effort persistence (works locally; silently skipped on read-only serverless FS). */
function persist() {
  if (g.__slabvaultSaveTimer) clearTimeout(g.__slabvaultSaveTimer);
  g.__slabvaultSaveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(g.__slabvaultMemory));
    } catch {
      /* read-only FS (e.g. Vercel) — memory only */
    }
  }, 150);
}

const specKey = (s: Pick<CardSpec, "category" | "sport_or_game" | "year" | "brand_set" | "card_number" | "variant" | "grader" | "grade">) =>
  [s.category, s.sport_or_game, s.year, s.brand_set, s.card_number, s.variant, s.grader, Number(s.grade)].join("|").toLowerCase();

const nowIso = () => new Date().toISOString();

export class MemoryStore implements DataStore {
  readonly mode = "memory" as const;
  private get s() {
    return load();
  }

  async getProfile(userId: string, email?: string | null): Promise<Profile> {
    let p = this.s.profiles.find((x) => x.id === userId);
    if (!p) {
      p = { id: userId, email: email ?? "demo@slabvault.local", tier: "flipper", stripe_customer_id: null, created_at: nowIso() };
      this.s.profiles.push(p);
      persist();
    }
    return { ...p };
  }

  async setTier(userId: string, tier: Tier, stripeCustomerId?: string | null) {
    const p = await this.getProfile(userId);
    const row = this.s.profiles.find((x) => x.id === p.id)!;
    row.tier = tier;
    if (stripeCustomerId !== undefined) row.stripe_customer_id = stripeCustomerId;
    persist();
  }

  async setTierByStripeCustomer(stripeCustomerId: string, tier: Tier) {
    const row = this.s.profiles.find((x) => x.stripe_customer_id === stripeCustomerId);
    if (row) {
      row.tier = tier;
      persist();
    }
  }

  async listFeeRules() {
    return this.s.feeRules.map((r) => ({ ...r }));
  }

  async upsertCardSpec(spec: CardSpecInsert): Promise<CardSpec> {
    const key = specKey(spec);
    const existing = this.s.specs.find((x) => specKey(x) === key);
    if (existing) {
      if (spec.pop_count != null) existing.pop_count = spec.pop_count;
      if (spec.pop_higher != null) existing.pop_higher = spec.pop_higher;
      persist();
      return { ...existing };
    }
    const row: CardSpec = {
      ...spec,
      id: spec.id ?? randomUUID(),
      grade: Number(spec.grade),
      last_synced_at: spec.last_synced_at ?? null,
      created_at: nowIso(),
    };
    this.s.specs.push(row);
    persist();
    return { ...row };
  }

  async getCardSpecs(ids: string[]) {
    const set = new Set(ids);
    return this.s.specs.filter((x) => set.has(x.id)).map((x) => ({ ...x }));
  }

  async listRecentlySyncedSpecs(sinceIso: string, limit: number) {
    const since = Date.parse(sinceIso);
    return this.s.specs
      .filter((x) => x.last_synced_at && Date.parse(x.last_synced_at) >= since)
      .slice(0, limit)
      .map((x) => ({ ...x }));
  }

  async listStaleSpecs(olderThanIso: string, limit: number) {
    const cutoff = Date.parse(olderThanIso);
    return this.s.specs
      .filter((x) => !x.last_synced_at || Date.parse(x.last_synced_at) < cutoff)
      .sort((a, b) => (a.last_synced_at ? Date.parse(a.last_synced_at) : 0) - (b.last_synced_at ? Date.parse(b.last_synced_at) : 0))
      .slice(0, limit)
      .map((x) => ({ ...x }));
  }

  async markSpecSynced(specId: string, atIso = nowIso()) {
    const row = this.s.specs.find((x) => x.id === specId);
    if (row) {
      row.last_synced_at = atIso;
      row.sync_in_progress = null;
      persist();
    }
  }

  async claimStaleSpecs(staleBeforeIso: string, limit: number, lockTtlSeconds: number) {
    const cutoff = Date.parse(staleBeforeIso);
    const lockExpired = Date.now() - lockTtlSeconds * 1000;
    const now = nowIso();
    const claimed = this.s.specs
      .filter((x) => (!x.last_synced_at || Date.parse(x.last_synced_at) < cutoff) && (!x.sync_in_progress || Date.parse(x.sync_in_progress) < lockExpired))
      .sort((a, b) => (a.last_synced_at ? Date.parse(a.last_synced_at) : 0) - (b.last_synced_at ? Date.parse(b.last_synced_at) : 0))
      .slice(0, Math.max(0, limit));
    for (const c of claimed) c.sync_in_progress = now;
    persist();
    return claimed.map((x) => ({ ...x }));
  }

  async releaseSpecClaim(specId: string) {
    const row = this.s.specs.find((x) => x.id === specId);
    if (row) {
      row.sync_in_progress = null;
      persist();
    }
  }

  async acquireJobLock(name: string, owner: string, ttlSeconds: number) {
    const locks = (this.s.locks ??= {});
    const cur = locks[name];
    if (cur && cur.until > Date.now()) return false;
    locks[name] = { until: Date.now() + ttlSeconds * 1000, owner };
    return true;
  }

  async releaseJobLock(name: string, owner: string) {
    const cur = this.s.locks?.[name];
    if (cur && cur.owner === owner) cur.until = Date.now();
  }

  async createExtensionToken(userId: string, tokenHash: string, hint: string, label: string) {
    const row = { id: randomUUID(), user_id: userId, token_hash: tokenHash, token_hint: hint, label, created_at: nowIso(), last_used_at: null, revoked_at: null };
    (this.s.tokens ??= []).push(row);
    persist();
    const { token_hash: _h, ...pub } = row;
    return pub;
  }

  async listExtensionTokens(userId: string) {
    return (this.s.tokens ?? []).filter((t) => t.user_id === userId && !t.revoked_at).map(({ token_hash: _h, ...pub }) => ({ ...pub }));
  }

  async revokeExtensionToken(userId: string, tokenId: string) {
    const t = (this.s.tokens ?? []).find((x) => x.id === tokenId && x.user_id === userId && !x.revoked_at);
    if (!t) return false;
    t.revoked_at = nowIso();
    persist();
    return true;
  }

  async resolveExtensionToken(tokenHash: string) {
    const t = (this.s.tokens ?? []).find((x) => x.token_hash === tokenHash && !x.revoked_at);
    if (!t) return null;
    t.last_used_at = nowIso();
    persist();
    const p = this.s.profiles.find((x) => x.id === t.user_id);
    return { userId: t.user_id, email: p?.email ?? null };
  }

  async findCachedCert(grader: string, certNumber: string) {
    const slab = this.s.slabs.find((x) => x.grader === grader && x.cert_number === certNumber);
    if (!slab) return null;
    const spec = this.s.specs.find((x) => x.id === slab.card_spec_id);
    return spec ? { spec: { ...spec }, front: slab.front_image_url, back: slab.back_image_url } : null;
  }

  async listUserSlabs(userId: string) {
    return this.s.slabs.filter((x) => x.user_id === userId).map((x) => ({ ...x }));
  }

  async insertUserSlabs(rows: UserSlabInsert[]) {
    const inserted: UserSlab[] = [];
    for (const r of rows) {
      if (this.s.slabs.some((x) => x.user_id === r.user_id && x.grader === r.grader && x.cert_number === r.cert_number)) {
        throw new StoreError(`Cert ${r.cert_number} is already in your portfolio.`, "23505");
      }
      if (!this.s.specs.some((x) => x.id === r.card_spec_id)) throw new StoreError("Unknown card spec.", "23503");
      const row: UserSlab = { ...r, id: r.id ?? randomUUID(), created_at: r.created_at ?? nowIso(), cost_basis: Number(r.cost_basis) };
      this.s.slabs.push(row);
      inserted.push({ ...row });
    }
    persist();
    return inserted;
  }

  async updateUserSlab(userId: string, slabId: string, patch: SlabPatch) {
    const row = this.s.slabs.find((x) => x.id === slabId && x.user_id === userId);
    if (!row) return null;
    Object.assign(row, patch);
    persist();
    return { ...row };
  }

  async deleteUserSlab(userId: string, slabId: string) {
    const before = this.s.slabs.length;
    this.s.slabs = this.s.slabs.filter((x) => !(x.id === slabId && x.user_id === userId));
    this.s.custody = (this.s.custody ?? []).filter((x) => !(x.user_slab_id === slabId && x.user_id === userId));
    persist();
    return this.s.slabs.length < before;
  }

  async deleteUserSlabsByCerts(userId: string, grader: string, certNumbers: string[]) {
    const set = new Set(certNumbers);
    const removed = new Set(this.s.slabs.filter((x) => x.user_id === userId && x.grader === grader && set.has(x.cert_number)).map((x) => x.id));
    this.s.slabs = this.s.slabs.filter((x) => !(x.user_id === userId && x.grader === grader && set.has(x.cert_number)));
    this.s.custody = (this.s.custody ?? []).filter((x) => !removed.has(x.user_slab_id));
    persist();
  }

  async listQuotes(specIds: string[], sinceIso: string) {
    const set = new Set(specIds);
    const since = Date.parse(sinceIso);
    return this.s.quotes.filter((q) => set.has(q.card_spec_id) && Date.parse(q.recorded_at) >= since).map((q) => ({ ...q }));
  }

  async insertQuotes(rows: MarketQuoteInsert[]) {
    for (const r of rows) {
      this.s.quotes.push({
        ...r,
        id: r.id ?? randomUUID(),
        price: Number(r.price),
        shipping_cost: Number(r.shipping_cost ?? 0),
        recorded_at: r.recorded_at ?? nowIso(),
      });
    }
    // Keep memory bounded: drop quotes older than 120 days.
    const cutoff = Date.now() - 120 * 86_400_000;
    this.s.quotes = this.s.quotes.filter((q) => Date.parse(q.recorded_at) >= cutoff);
    persist();
  }

  async listWatchlist(userId: string) {
    return this.s.watch.filter((w) => w.user_id === userId).map((w) => ({ ...w }));
  }

  async upsertWatch(row: WatchlistAlertInsert) {
    const existing = this.s.watch.find((w) => w.user_id === row.user_id && w.card_spec_id === row.card_spec_id);
    if (existing) {
      Object.assign(existing, row, { id: existing.id });
      persist();
      return { ...existing };
    }
    const created: WatchlistAlert = { ...row, id: row.id ?? randomUUID(), last_triggered_at: null, created_at: nowIso() };
    this.s.watch.push(created);
    persist();
    return { ...created };
  }

  async deleteWatch(userId: string, watchId: string) {
    const before = this.s.watch.length;
    this.s.watch = this.s.watch.filter((w) => !(w.id === watchId && w.user_id === userId));
    persist();
    return this.s.watch.length < before;
  }

  async listActiveWatchesForSpecs(specIds: string[]) {
    const set = new Set(specIds);
    return this.s.watch.filter((w) => w.is_active && set.has(w.card_spec_id)).map((w) => ({ ...w }));
  }

  async markWatchesTriggered(watchIds: string[], atIso = nowIso()) {
    const set = new Set(watchIds);
    for (const w of this.s.watch) if (set.has(w.id)) w.last_triggered_at = atIso;
    persist();
  }

  async listAllUserSlabs() {
    return this.s.slabs.map((x) => ({ ...x }));
  }

  async listPortfolioSnapshots(userId: string, sinceDate: string) {
    const rows = (this.s.snapshots ?? []).filter((r) => r.user_id === userId && r.snapshot_date >= sinceDate).map((r) => ({ ...r, by_vault: { ...r.by_vault } }));
    return { available: true, rows };
  }

  async upsertPortfolioSnapshots(rows: PortfolioSnapshot[]) {
    const list = (this.s.snapshots ??= []);
    for (const r of rows) {
      const i = list.findIndex((x) => x.user_id === r.user_id && x.snapshot_date === r.snapshot_date);
      const row = { ...r, by_vault: { ...r.by_vault }, created_at: nowIso() };
      if (i >= 0) list[i] = row;
      else list.push(row);
    }
    // Keep memory bounded: ~2 years per user.
    const cutoff = new Date(Date.now() - 730 * 86_400_000).toISOString().slice(0, 10);
    this.s.snapshots = list.filter((x) => x.snapshot_date >= cutoff);
    persist();
    return { available: true, written: rows.length };
  }

  async listSlabCustody(userId: string) {
    if (!buybackVaultsEnabled()) return { available: false, rows: [] }; // flag off: no custody storage
    const rows = (this.s.custody ??= []).filter((x) => x.user_id === userId).map((x) => ({ ...x }));
    return { available: true, rows };
  }

  async upsertSlabCustody(row: UserSlabCustodyInsert) {
    if (!buybackVaultsEnabled()) return { available: false, row: null }; // flag off: no custody storage
    const list = (this.s.custody ??= []);
    const now = nowIso();
    const i = list.findIndex((x) => x.user_slab_id === row.user_slab_id && x.user_id === row.user_id);
    const saved: UserSlabCustody = {
      id: i >= 0 ? list[i]!.id : row.id ?? randomUUID(),
      user_id: row.user_id,
      user_slab_id: row.user_slab_id,
      platform_code: row.platform_code,
      custom_name: row.custom_name ?? null,
      underlying_vault_code: row.underlying_vault_code ?? null,
      fees_known: row.fees_known,
      created_at: i >= 0 ? list[i]!.created_at : row.created_at ?? now,
      updated_at: now,
    };
    if (i >= 0) list[i] = saved;
    else list.push(saved);
    persist();
    return { available: true, row: { ...saved } };
  }

  async listFeeOverrides(userId: string) {
    if (!buybackVaultsEnabled()) return { available: false, rows: [] }; // flag off: no custody storage
    const rows = (this.s.feeOverrides ??= []).filter((x) => x.user_id === userId).map((x) => ({ ...x }));
    return { available: true, rows };
  }

  async upsertFeeOverride(row: UserCustodyFeeOverrideInsert) {
    if (!buybackVaultsEnabled()) return { available: false, row: null }; // flag off: no custody storage
    const list = (this.s.feeOverrides ??= []);
    const now = nowIso();
    const name = row.custom_name ?? null;
    const i = list.findIndex((x) => x.user_id === row.user_id && x.platform_code === row.platform_code && (x.custom_name ?? null) === name);
    const saved: UserCustodyFeeOverride = {
      id: i >= 0 ? list[i]!.id : row.id ?? randomUUID(),
      user_id: row.user_id,
      platform_code: row.platform_code,
      custom_name: name,
      seller_fee_pct: row.seller_fee_pct ?? null,
      flat_fee: row.flat_fee ?? null,
      shipping_deduction: row.shipping_deduction ?? null,
      withdrawal_fee: row.withdrawal_fee ?? null,
      notes: row.notes ?? null,
      created_at: i >= 0 ? list[i]!.created_at : row.created_at ?? now,
      updated_at: now,
    };
    if (i >= 0) list[i] = saved;
    else list.push(saved);
    persist();
    return { available: true, row: { ...saved } };
  }
}
