import "server-only";
import { VAULT_LABELS } from "@/lib/constants";
import type { DataStore } from "@/lib/data/store";
import { slabValue, snapshotRow, summarizePortfolio } from "@/lib/portfolio-math";
import { latestQuotesBySpec, marketValueFromQuotes } from "@/lib/services/quotes";
import type { PortfolioSnapshot, UserSlab } from "@/types/database";

const DAY = 86_400_000;

/**
 * One snapshot row per user who owns slabs, valued the same way the dashboard values them:
 * latest market quote (last 31 days) → my_value (migration 003, if present) → cost basis.
 */
export async function computeAllSnapshots(store: DataStore, date: string): Promise<PortfolioSnapshot[]> {
  const slabs = await store.listAllUserSlabs();
  if (slabs.length === 0) return [];
  const specIds = [...new Set(slabs.map((s) => s.card_spec_id))];
  const quotes = await store.listQuotes(specIds, new Date(Date.now() - 31 * DAY).toISOString());
  const latest = latestQuotesBySpec(quotes);

  const byUser = new Map<string, UserSlab[]>();
  for (const s of slabs) {
    const list = byUser.get(s.user_id) ?? [];
    list.push(s);
    byUser.set(s.user_id, list);
  }

  const rows: PortfolioSnapshot[] = [];
  for (const [userId, list] of byUser) {
    const summary = summarizePortfolio(
      list.map((s) => ({
        vault: s.vault_location,
        value: slabValue({ marketValue: marketValueFromQuotes(latest[s.card_spec_id])?.value ?? null, myValue: s.my_value, costBasis: s.cost_basis }).value,
        cost: Number(s.cost_basis),
      })),
      VAULT_LABELS,
    );
    rows.push(snapshotRow(userId, date, summary));
  }
  return rows;
}
