import "server-only";
import { notFound, redirect } from "next/navigation";
import { VAULT_LABELS } from "@/lib/constants";
import { getSessionContext } from "@/lib/data";
import { isLegacyModeEnabled } from "@/lib/env";
import { legacyAccessMode } from "@/lib/legacy/access";
import { buildHeirGuide, type HeirGuide } from "@/lib/legacy/guide";
import { getLegacyStore } from "@/lib/legacy/store";
import type { LegacyAccessMode, LegacyEntry, LegacyHeir, LegacySettings } from "@/lib/legacy/types";
import { buildDashboardData } from "@/lib/services/portfolio";
import { isTwaServer } from "@/lib/twa";
import type { Tier } from "@/types/database";

/** Slab facts the binder UI needs (no costs, no quotes, no ids beyond the slab id). */
export interface BinderSlab {
  id: string;
  title: string;
  cert: string;
  grader: string;
  grade: number;
  vault: string;
  vaultLabel: string;
  value: number;
  imageUrl: string | null;
}

export interface LegacyPageData {
  available: boolean;
  mode: LegacyAccessMode;
  tier: Tier;
  demo: boolean;
  slabs: BinderSlab[];
  heirs: LegacyHeir[];
  entries: LegacyEntry[];
  settings: LegacySettings | null;
  guide: HeirGuide;
}

/** Shared gate for every signed-in Legacy page: switch on, website only, signed in. */
export async function loadLegacyPage(): Promise<LegacyPageData> {
  if (!isLegacyModeEnabled()) notFound();
  if (await isTwaServer()) redirect("/");
  const ctx = await getSessionContext();
  if (!ctx.authenticated) redirect("/login");
  const [data, legacy] = await Promise.all([buildDashboardData(ctx.store, ctx.userId, ctx.email), getLegacyStore()]);
  const rows = await legacy.load(ctx.userId);
  const mode = legacyAccessMode(data.profile.tier, rows.entries.length);
  const guide = buildHeirGuide({ slabs: data.slabs, heirs: rows.heirs, entries: rows.entries, settings: rows.settings, mode, audience: "owner", feeRules: data.feeRules });
  return {
    available: rows.available,
    mode,
    tier: data.profile.tier,
    demo: data.mode === "memory",
    slabs: data.slabs.map((s) => ({
      id: s.id,
      title: s.title,
      cert: s.cert_number,
      grader: String(s.spec.grader),
      grade: Number(s.spec.grade),
      vault: s.vault_location,
      vaultLabel: VAULT_LABELS[s.vault_location],
      value: s.valuation.grossValue,
      imageUrl: s.front_image_url ?? null,
    })),
    heirs: rows.heirs,
    entries: rows.entries,
    settings: rows.settings,
    guide,
  };
}
