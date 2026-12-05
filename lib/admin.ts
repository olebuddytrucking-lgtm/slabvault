import "server-only";
import { notFound, redirect } from "next/navigation";
import { getSessionContext } from "@/lib/data";
import { isAdminUser } from "@/lib/admin-rules";
import { adminUserIds, isSupabaseConfigured } from "@/lib/env";

/** Admin = a signed-in Supabase user whose id is listed in ADMIN_USER_IDS. Demo/memory mode is never admin. */
export function isAdminId(userId: string | null | undefined): boolean {
  return isAdminUser(userId, adminUserIds(), isSupabaseConfigured());
}

/** For admin pages: signed-out → /login; signed-in non-admin → 404 (page existence isn't revealed). */
export async function requireAdminPage(_next = "/admin") {
  const ctx = await getSessionContext();
  if (!ctx.authenticated || !isSupabaseConfigured()) redirect("/login");
  if (!isAdminId(ctx.userId)) notFound();
  return ctx;
}

/** For server actions: throws unless the caller is an admin. */
export async function requireAdmin() {
  const ctx = await getSessionContext();
  if (!ctx.authenticated || !isAdminId(ctx.userId)) throw new Error("Not allowed.");
  return ctx;
}
