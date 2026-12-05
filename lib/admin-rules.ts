// Pure admin check (no server-only import, so tests can run it). lib/admin.ts feeds it the real environment.

/** Admin = a signed-in user whose id is listed in ADMIN_USER_IDS, and only when Supabase is configured (demo mode is never admin). */
export function isAdminUser(userId: string | null | undefined, adminIds: ReadonlySet<string>, supabaseConfigured: boolean): boolean {
  if (!userId || !supabaseConfigured) return false;
  return adminIds.has(userId.toLowerCase());
}
