import type { DataStore } from "@/lib/data/store";

/**
 * Clears the notes field on one slab belonging to `userId`.
 * Does not change any other column, and does not delete the slab.
 * Store implementations already scope the update to that user
 * (Supabase RLS + user_id filter; MemoryStore user_id filter).
 */
export async function clearUserSlabNote(
  store: Pick<DataStore, "updateUserSlab">,
  userId: string,
  slabId: string,
): Promise<{ cleared: boolean }> {
  const row = await store.updateUserSlab(userId, slabId, { notes: null });
  return { cleared: Boolean(row) };
}
