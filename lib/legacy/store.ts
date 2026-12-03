import "server-only";
// Wires the Legacy store to the request: Supabase (user client for reads, service role
// for writes; see store-core.ts) or the in-memory demo store when Supabase isn't set up.
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { MemoryLegacyStore, SupabaseLegacyStore, type LegacyStore } from "@/lib/legacy/store-core";

export { LEGACY_MISSING_TABLE, LegacyOwnershipError, LegacyUnavailableError, type LegacyBinderRows, type LegacyStore } from "@/lib/legacy/store-core";

export async function getLegacyStore(): Promise<LegacyStore> {
  if (!isSupabaseConfigured()) return new MemoryLegacyStore();
  return new SupabaseLegacyStore(await createSupabaseServerClient(), createSupabaseAdminClient());
}
