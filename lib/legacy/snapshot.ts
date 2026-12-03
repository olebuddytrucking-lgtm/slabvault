/**
 * Legacy snapshot (plan S4 + section 16): the printable copy of the owner's plan.
 * Pure: builds the rows and totals from the Heir Guide (owner audience), so the PDF
 * shows exactly what the guide shows. Notes, emails, names and instructions already
 * went through the secret mask in buildHeirGuide. Never contains tokens, billing data
 * or passwords (none are stored).
 */
import type { HeirGuide } from "@/lib/legacy/guide";

export const SNAPSHOT_FOOTER = "Estimate, not an appraisal. Not legal advice.";
export const SNAPSHOT_PRIVATE_LABEL = "Private (not shared with my trusted contact)";
export const SNAPSHOT_RATE_LIMIT = { max: 10, windowMs: 60 * 60 * 1000 } as const;

export interface SnapshotRow {
  cert: string;
  grade: string;
  title: string;
  location: string;
  value: number;
  basis: string;
  heir: string;
  decision: "Keep" | "Sell" | "Not decided";
  note: string;
  isPrivate: boolean;
}

export interface SnapshotData {
  title: "SlabVault Legacy snapshot";
  ownerName: string;
  dateLabel: string;
  totalValue: number;
  count: number;
  instructions: string | null;
  attorney: { name: string | null; contact: string | null } | null;
  heirs: { name: string; relationship: string | null; total: number; count: number }[];
  rows: SnapshotRow[];
  includePrivate: boolean;
}

export function buildSnapshot(input: {
  guide: HeirGuide;
  ownerName: string;
  dateLabel: string;
  includePrivate: boolean;
  /** Slab id → value basis code (M / O / C, as in the insurance report). */
  basisCode?: Record<string, string>;
}): SnapshotData {
  const { guide } = input;
  const slabs = guide.slabs.filter((s) => input.includePrivate || !s.isPrivate);
  const rows: SnapshotRow[] = slabs.map((s) => {
    const where = [s.vaultLabel, s.safeLocation ? `safe: ${s.safeLocation}` : null, s.accountEmail ? `account: ${s.accountEmail}` : null].filter(Boolean).join(" · ");
    return {
      cert: s.cert.startsWith("MANUAL-") ? "(none)" : s.cert,
      grade: `${s.grader} ${s.grade}`,
      // The grade has its own column, so drop a trailing "PSA 10" from the card title (as the insurance report does).
      title: s.title.replace(new RegExp(`\\s+${s.grader.replace(/[^A-Za-z0-9]/g, "")}\\s+\\S+$`), "") || s.title,
      location: where,
      value: s.value,
      basis: input.basisCode?.[s.id] ?? "",
      heir: s.heirName ?? "Not decided",
      decision: s.decision === "keep" ? "Keep" : s.decision === "sell" ? "Sell" : "Not decided",
      note: s.note ?? "",
      isPrivate: s.isPrivate,
    };
  });
  const heirTotals = new Map<string, { name: string; relationship: string | null; total: number; count: number }>();
  for (const h of guide.byHeir) heirTotals.set(h.heirId ?? "none", { name: h.name, relationship: h.relationship, total: 0, count: 0 });
  for (const s of slabs) {
    const key = s.heirId ?? "none";
    const b = heirTotals.get(key) ?? { name: "Not decided yet", relationship: null, total: 0, count: 0 };
    b.total = Math.round((b.total + s.value) * 100) / 100;
    b.count += 1;
    heirTotals.set(key, b);
  }
  return {
    title: "SlabVault Legacy snapshot",
    ownerName: input.ownerName,
    dateLabel: input.dateLabel,
    totalValue: Math.round(slabs.reduce((t, s) => t + s.value, 0) * 100) / 100,
    count: slabs.length,
    instructions: guide.instructions,
    attorney: guide.attorney,
    heirs: [...heirTotals.values()].filter((h) => h.count > 0 || h.name !== "Not decided yet"),
    rows,
    includePrivate: input.includePrivate,
  };
}

/** In-memory per-user limit (per server instance), like the extension token limit. */
const hits = new Map<string, number[]>();
export function snapshotRateLimited(userId: string, now = Date.now()): boolean {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < SNAPSHOT_RATE_LIMIT.windowMs);
  if (recent.length >= SNAPSHOT_RATE_LIMIT.max) {
    hits.set(userId, recent);
    return true;
  }
  recent.push(now);
  hits.set(userId, recent);
  return false;
}
export function resetSnapshotRateLimit() {
  hits.clear();
}
