// Pure helpers for working with market_quotes rows.
import { VALUE_SOURCE_PRIORITY } from "@/lib/constants";
import type { MarketQuote, QuoteSource } from "@/types/database";

export type LatestQuoteMap = Partial<Record<QuoteSource, MarketQuote>>;

/** Latest quote per (spec, source), optionally ignoring quotes older than `maxAgeDays`. */
export function latestQuotesBySpec(quotes: MarketQuote[], maxAgeDays?: number): Record<string, LatestQuoteMap> {
  const cutoff = maxAgeDays != null ? Date.now() - maxAgeDays * 86_400_000 : -Infinity;
  const out: Record<string, LatestQuoteMap> = {};
  for (const q of quotes) {
    const t = Date.parse(q.recorded_at);
    if (t < cutoff) continue;
    const bucket = (out[q.card_spec_id] ??= {});
    const prev = bucket[q.source];
    if (!prev || Date.parse(prev.recorded_at) < t) bucket[q.source] = q;
  }
  return out;
}

/** Market value for a slab: first available source by priority. */
export function marketValueFromQuotes(latest: LatestQuoteMap | undefined): { value: number; source: QuoteSource } | null {
  if (!latest) return null;
  for (const src of VALUE_SOURCE_PRIORITY) {
    const q = latest[src];
    if (q && Number(q.price) > 0) return { value: Number(q.price), source: src };
  }
  return null;
}

export function groupQuotesBySpec(quotes: MarketQuote[]): Record<string, MarketQuote[]> {
  const out: Record<string, MarketQuote[]> = {};
  for (const q of quotes) (out[q.card_spec_id] ??= []).push(q);
  for (const k of Object.keys(out)) out[k]!.sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
  return out;
}
