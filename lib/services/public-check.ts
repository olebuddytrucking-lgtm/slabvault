import "server-only";
import { cache } from "react";
import { getSystemStore } from "@/lib/data";
import { demoGradeChecks, demoImageUrl } from "@/lib/data/grade-demo";
import { StoreError } from "@/lib/data/store";
import type { PublicGradeCheck } from "@/types/database";

/** Share page data: only is_public rows, no user info. Demo ids resolve to the demo checks. */
export const loadPublicCheck = cache(async (id: string): Promise<{ check: PublicGradeCheck; imageUrl: string | null } | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const demo = demoGradeChecks("demo").find((c) => c.id === id && c.is_public);
  if (demo) return { check: demo, imageUrl: demo.front_image_path ? demoImageUrl(demo.front_image_path) : null };
  const store = getSystemStore();
  try {
    const check = await store.getPublicGradeCheck(id);
    if (!check) return null;
    const urls = check.front_image_path ? await store.gradeImageUrls([check.front_image_path]) : {};
    return { check, imageUrl: check.front_image_path ? (urls[check.front_image_path] ?? null) : null };
  } catch (err) {
    if (err instanceof StoreError && err.code === "GC_SETUP") return null;
    throw err;
  }
});
