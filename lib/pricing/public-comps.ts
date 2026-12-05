// Pure (no server-only import, so tests can run it): what the browser may see of a pool.
import type { FairValueResult } from "@/lib/pricing/fairValue";
import type { StoredComp } from "@/lib/pricing/store";
import type { PublicComp } from "@/lib/pricing/types";

/** Mark the viewer's own sales so they can see "Based on your sales only" below the shared threshold. */
export const withViewer = (comps: StoredComp[], viewerId: string | null): StoredComp[] =>
  comps.map((c) => ({ ...c, mine: viewerId != null && c.addedBy != null && c.addedBy === viewerId }));

/** Browser-safe comps: no contributor, and links only for the viewer's own entries. */
export function toPublicComps(comps: StoredComp[], r: FairValueResult, viewerId: string): PublicComp[] {
  const usedIds = new Set(r.used.map((c) => c.id));
  const outlierIds = new Set(r.outliers.map((c) => c.id));
  // Below the shared threshold, other people's sales never reach the browser (only your own do).
  // Sales from accounts too new to count are hidden from others too.
  const shared = r.basis === "sales";
  return [...comps]
    // Hidden sales (reported or removed) never reach anyone but the person who added them.
    .filter((c) => (c.addedBy != null && c.addedBy === viewerId) || (shared && c.eligible !== false && !c.hidden))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((c) => {
      const mine = c.addedBy != null && c.addedBy === viewerId;
      return {
        id: c.id,
        price: c.price,
        date: c.date,
        source: c.source,
        mine,
        outlier: outlierIds.has(c.id),
        used: usedIds.has(c.id),
        url: mine ? c.url : null,
        reportable: !mine && c.source === "manual",
        hidden: mine ? c.hiddenReason ?? null : null,
      };
    });
}

