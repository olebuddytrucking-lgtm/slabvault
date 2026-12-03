// Storage for legacy_settings, legacy_heirs and legacy_slab_entries (migration 011).
// No "server-only" import here so unit tests can exercise it; lib/legacy/store.ts wires it up.
//  - Supabase: READS use the user's RLS-bound client (owner-only select policies).
//    WRITES use the service-role client, because migration 011 gives signed-in users
//    no insert/update/delete rights: every write must come through SlabVault's server
//    (lib/legacy/service.ts), which runs the secret scan and the Free 3-slab limit first.
//    Every write filters by the owner's user_id.
//  - updated_at: there is no trigger, so every insert AND update sets updated_at here.
//  - Memory: zero-setup demo mode.
//  - If migration 011 hasn't been applied, reads return { available: false } instead of
//    throwing, and writes throw LegacyUnavailableError, so nothing else on the site breaks.
//  - Nothing here deletes data because of a plan or billing change. Deletes are only the
//    owner's own actions (remove an heir, clear a slab's plan) or account deletion.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LegacyEntry, LegacyEntryInput, LegacyHeir, LegacySettings, LegacySettingsInput } from "@/lib/legacy/types";

export const LEGACY_MISSING_TABLE = /does not exist|schema cache|relation .* does not exist|PGRST205|42P01/i;

export class LegacyUnavailableError extends Error {
  constructor() {
    super("Legacy storage isn't switched on yet, so changes can't be saved. Nothing you've entered elsewhere is affected.");
    this.name = "LegacyUnavailableError";
  }
}

/** Thrown if a write names a slab or heir that doesn't belong to the user. The server rules check first; this is the second wall. */
export class LegacyOwnershipError extends Error {
  constructor() {
    super("That item isn't in your account.");
    this.name = "LegacyOwnershipError";
  }
}

export interface LegacyBinderRows {
  available: boolean;
  settings: LegacySettings | null;
  heirs: LegacyHeir[];
  entries: LegacyEntry[];
}

export interface LegacyStore {
  readonly mode: "supabase" | "memory";
  load(userId: string): Promise<LegacyBinderRows>;
  upsertEntry(userId: string, userSlabId: string, input: LegacyEntryInput): Promise<LegacyEntry>;
  clearEntry(userId: string, userSlabId: string): Promise<boolean>;
  insertHeir(userId: string, heir: Pick<LegacyHeir, "first_name" | "relationship" | "email">): Promise<LegacyHeir>;
  updateHeir(userId: string, id: string, heir: Pick<LegacyHeir, "first_name" | "relationship" | "email">): Promise<boolean>;
  deleteHeir(userId: string, id: string): Promise<boolean>;
  upsertSettings(userId: string, s: LegacySettingsInput): Promise<void>;
}

const ENTRY_COLS = "id, user_id, user_slab_id, heir_id, decision, personal_note, note_private, account_email, safe_location, safe_location_private, is_private, created_at, updated_at";

function check(error: { message: string; code?: string } | null, what: string) {
  if (!error) return;
  if (LEGACY_MISSING_TABLE.test(`${error.code ?? ""} ${error.message}`)) throw new LegacyUnavailableError();
  // Never echo user text; the DB message only names constraints.
  throw new Error(`${what} failed. Please try again.`);
}

const nowIso = () => new Date().toISOString();
const HEIR_COLS = "id, user_id, first_name, relationship, email, created_at, updated_at";

export class SupabaseLegacyStore implements LegacyStore {
  readonly mode = "supabase" as const;
  /** reader: the signed-in user's RLS client. writer: the service-role client (server only). */
  constructor(private db: SupabaseClient, private writer: SupabaseClient) {}

  async load(userId: string): Promise<LegacyBinderRows> {
    const [s, h, e] = await Promise.all([
      this.db.from("legacy_settings").select("user_id, display_name, family_instructions, attorney_name, attorney_contact, updated_at").eq("user_id", userId).maybeSingle(),
      this.db.from("legacy_heirs").select(HEIR_COLS).eq("user_id", userId).order("created_at"),
      this.db.from("legacy_slab_entries").select(ENTRY_COLS).eq("user_id", userId),
    ]);
    const err = s.error ?? h.error ?? e.error;
    if (err) {
      if (LEGACY_MISSING_TABLE.test(`${err.code ?? ""} ${err.message}`)) return { available: false, settings: null, heirs: [], entries: [] };
      throw new Error("Couldn't load your Legacy binder. Please try again.");
    }
    return { available: true, settings: (s.data as LegacySettings | null) ?? null, heirs: (h.data ?? []) as LegacyHeir[], entries: (e.data ?? []) as LegacyEntry[] };
  }

  /** The service role skips RLS, so re-check ownership right before writing: user_id always comes from the session. */
  private async assertOwns(userId: string, userSlabId: string, heirId: string | null) {
    const slab = await this.writer.from("user_slabs").select("id").eq("id", userSlabId).eq("user_id", userId).maybeSingle();
    check(slab.error, "Saving this slab's plan");
    if (!slab.data) throw new LegacyOwnershipError();
    if (heirId) {
      const heir = await this.writer.from("legacy_heirs").select("id").eq("id", heirId).eq("user_id", userId).maybeSingle();
      check(heir.error, "Saving this slab's plan");
      if (!heir.data) throw new LegacyOwnershipError();
    }
  }

  async upsertEntry(userId: string, userSlabId: string, input: LegacyEntryInput) {
    await this.assertOwns(userId, userSlabId, input.heir_id);
    const { data, error } = await this.writer
      .from("legacy_slab_entries")
      .upsert({ user_id: userId, user_slab_id: userSlabId, ...input, updated_at: nowIso() }, { onConflict: "user_id,user_slab_id" })
      .select(ENTRY_COLS)
      .single();
    check(error, "Saving this slab's plan");
    return data as LegacyEntry;
  }

  async clearEntry(userId: string, userSlabId: string) {
    const { data, error } = await this.writer.from("legacy_slab_entries").delete().eq("user_id", userId).eq("user_slab_id", userSlabId).select("id");
    check(error, "Clearing this slab's plan");
    return (data?.length ?? 0) > 0;
  }

  async insertHeir(userId: string, heir: Pick<LegacyHeir, "first_name" | "relationship" | "email">) {
    const { data, error } = await this.writer.from("legacy_heirs").insert({ user_id: userId, ...heir, updated_at: nowIso() }).select(HEIR_COLS).single();
    check(error, "Adding this person");
    return data as LegacyHeir;
  }

  async updateHeir(userId: string, id: string, heir: Pick<LegacyHeir, "first_name" | "relationship" | "email">) {
    const { data, error } = await this.writer.from("legacy_heirs").update({ ...heir, updated_at: nowIso() }).eq("id", id).eq("user_id", userId).select("id");
    check(error, "Updating this person");
    return (data?.length ?? 0) > 0;
  }

  async deleteHeir(userId: string, id: string) {
    // Unassign their slabs first so those plans get a fresh updated_at (the FK's
    // "on delete set null" would change heir_id without touching updated_at).
    const un = await this.writer.from("legacy_slab_entries").update({ heir_id: null, updated_at: nowIso() }).eq("user_id", userId).eq("heir_id", id);
    check(un.error, "Removing this person");
    const { data, error } = await this.writer.from("legacy_heirs").delete().eq("id", id).eq("user_id", userId).select("id");
    check(error, "Removing this person");
    return (data?.length ?? 0) > 0;
  }

  async upsertSettings(userId: string, s: LegacySettingsInput) {
    const { error } = await this.writer.from("legacy_settings").upsert({ user_id: userId, ...s, updated_at: nowIso() }, { onConflict: "user_id" });
    check(error, "Saving your instructions");
  }
}

// ─── Memory (demo mode) ──────────────────────────────────────────────────────

interface MemoryLegacyState {
  settings: Record<string, LegacySettings>;
  heirs: LegacyHeir[];
  entries: LegacyEntry[];
}
const g = globalThis as unknown as { __slabvaultLegacy?: MemoryLegacyState };
function mem(): MemoryLegacyState {
  if (!g.__slabvaultLegacy) g.__slabvaultLegacy = { settings: {}, heirs: [], entries: [] };
  return g.__slabvaultLegacy;
}

export class MemoryLegacyStore implements LegacyStore {
  readonly mode = "memory" as const;

  async load(userId: string): Promise<LegacyBinderRows> {
    const s = mem();
    return {
      available: true,
      settings: s.settings[userId] ? { ...s.settings[userId] } : null,
      heirs: s.heirs.filter((h) => h.user_id === userId).map((h) => ({ ...h })),
      entries: s.entries.filter((e) => e.user_id === userId).map((e) => ({ ...e })),
    };
  }

  async upsertEntry(userId: string, userSlabId: string, input: LegacyEntryInput) {
    const s = mem();
    if (input.heir_id && !s.heirs.some((h) => h.id === input.heir_id && h.user_id === userId)) throw new LegacyOwnershipError();
    const now = new Date().toISOString();
    let row = s.entries.find((e) => e.user_id === userId && e.user_slab_id === userSlabId);
    if (row) Object.assign(row, input, { updated_at: now });
    else {
      row = { id: randomUUID(), user_id: userId, user_slab_id: userSlabId, ...input, created_at: now, updated_at: now };
      s.entries.push(row);
    }
    return { ...row };
  }

  async clearEntry(userId: string, userSlabId: string) {
    const s = mem();
    const i = s.entries.findIndex((e) => e.user_id === userId && e.user_slab_id === userSlabId);
    if (i < 0) return false;
    s.entries.splice(i, 1);
    return true;
  }

  async insertHeir(userId: string, heir: Pick<LegacyHeir, "first_name" | "relationship" | "email">) {
    const now = nowIso();
    const row: LegacyHeir = { id: randomUUID(), user_id: userId, ...heir, created_at: now, updated_at: now };
    mem().heirs.push(row);
    return { ...row };
  }

  async updateHeir(userId: string, id: string, heir: Pick<LegacyHeir, "first_name" | "relationship" | "email">) {
    const row = mem().heirs.find((h) => h.id === id && h.user_id === userId);
    if (!row) return false;
    Object.assign(row, heir, { updated_at: nowIso() });
    return true;
  }

  async deleteHeir(userId: string, id: string) {
    const s = mem();
    const i = s.heirs.findIndex((h) => h.id === id && h.user_id === userId);
    if (i < 0) return false;
    s.heirs.splice(i, 1);
    // Same as the DB's "on delete set null": the slab plans stay, just unassigned.
    for (const e of s.entries) if (e.user_id === userId && e.heir_id === id) Object.assign(e, { heir_id: null, updated_at: nowIso() });
    return true;
  }

  async upsertSettings(userId: string, st: LegacySettingsInput) {
    const s = mem();
    s.settings[userId] = { user_id: userId, display_name: s.settings[userId]?.display_name ?? null, ...st, updated_at: nowIso() };
  }
}

/** Test helper: reset the demo-mode store. */
export function resetMemoryLegacyStore() {
  g.__slabvaultLegacy = { settings: {}, heirs: [], entries: [] };
}
