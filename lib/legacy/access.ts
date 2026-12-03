/**
 * Legacy access rules (pure, testable).
 *
 * Plan lapse (Trever, Dec 2 2026): a lapsed paid plan must never hide or delete
 * Legacy data. There is no "lapsed at" timestamp in the existing schema
 * (profiles.tier is flipped to "free" by the Stripe webhook; Stripe keeps the
 * subscription's ended_at). Phase 1 doesn't need one: a free account can only
 * ever plan 3 slabs, so a free account with MORE than 3 planned slabs had a paid
 * plan. Those accounts get "lapsed" mode: everything kept and shown read-only,
 * with no time limit (which covers "at least 12 months").
 */
import { LEGACY_PREVIEW_SLABS } from "@/config/legacy";
import type { LegacyAccessMode } from "@/lib/legacy/types";
import type { Tier } from "@/types/database";

export function legacyAccessMode(tier: Tier, plannedSlabCount: number): LegacyAccessMode {
  if (tier === "pro" || tier === "flipper") return "full";
  return plannedSlabCount > LEGACY_PREVIEW_SLABS ? "lapsed" : "preview";
}

/** Can the owner create or change the plan for this slab right now? */
export function canEditSlab(mode: LegacyAccessMode, plannedSlabIds: ReadonlySet<string>, slabId: string): boolean {
  if (mode === "full") return true;
  if (mode === "lapsed") return false;
  return plannedSlabIds.has(slabId) || plannedSlabIds.size < LEGACY_PREVIEW_SLABS;
}

/** Heirs and collection instructions: editable unless lapsed (read-only, nothing removed). */
export const canEditBinder = (mode: LegacyAccessMode) => mode !== "lapsed";

export const isLegacyFlagOn = (v: string | undefined) => (v ?? "").toLowerCase() === "true" || v === "1";

/**
 * Play/TWA: the signed-in Legacy app pages redirect to "/" in Play sessions.
 * Public pages a trusted contact may open later (Phase 2) are listed so they stay reachable.
 */
const LEGACY_PUBLIC_PREFIXES = ["/legacy/view/", "/legacy/here", "/legacy/confirm", "/legacy/decline", "/legacy/request-link"];

export function isTwaBlockedLegacyPath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path !== "/legacy" && !path.startsWith("/legacy/")) return false;
  return !LEGACY_PUBLIC_PREFIXES.some((p) => path === p.replace(/\/$/, "") || path.startsWith(p));
}
