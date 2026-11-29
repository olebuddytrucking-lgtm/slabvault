import "server-only";
import { DEMO_USER_ID } from "@/lib/constants";
import { isSupabaseConfigured } from "@/lib/env";
import { MemoryStore } from "@/lib/data/memory-store";
import type { DataStore } from "@/lib/data/store";
import { SupabaseStore } from "@/lib/data/supabase-store";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export type SessionContext =
  | { authenticated: true; store: DataStore; userId: string; email: string | null }
  | { authenticated: false; store: null; userId: null; email: null };

/** Resolve the current user + a store scoped to them. Memory mode always has the demo user. */
export async function getSessionContext(): Promise<SessionContext> {
  if (!isSupabaseConfigured()) {
    return { authenticated: true, store: new MemoryStore(), userId: DEMO_USER_ID, email: "demo@slabvault.local" };
  }
  const user = await createSupabaseServerClient();
  const { data } = await user.auth.getUser();
  if (!data.user) return { authenticated: false, store: null, userId: null, email: null };
  return {
    authenticated: true,
    store: new SupabaseStore(user, createSupabaseAdminClient()),
    userId: data.user.id,
    email: data.user.email ?? null,
  };
}

export async function requireSession() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated) throw new Error("Please sign in first.");
  return ctx;
}

/** Store with full privileges for cron jobs and webhooks (no user session). */
export function getSystemStore(): DataStore {
  if (!isSupabaseConfigured()) return new MemoryStore();
  const admin = createSupabaseAdminClient();
  return new SupabaseStore(admin, admin);
}

/**
 * Store for a user authenticated by an extension token (no cookies). Uses the
 * service role, so every method call MUST pass that user's id — the DataStore
 * methods all filter by user_id, and tier limits are enforced in app code.
 */
export function getStoreForTokenUser(): DataStore {
  return getSystemStore();
}
