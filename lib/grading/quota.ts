import { GRADE_CHECK } from "@/config/grade-check";
import type { Tier } from "@/types/database";

export interface QuotaState {
  /** null = unlimited */
  limit: number | null;
  used: number;
  remaining: number | null;
  allowed: boolean;
}

/** First instant of the current calendar month in UTC (matches the DB trigger). */
export function monthStartUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function quotaFor(tier: Tier, usedThisMonth: number): QuotaState {
  if (tier !== "free") return { limit: null, used: usedThisMonth, remaining: null, allowed: true };
  const limit = GRADE_CHECK.freeChecksPerMonth;
  const remaining = Math.max(0, limit - usedThisMonth);
  return { limit, used: usedThisMonth, remaining, allowed: remaining > 0 };
}

export const canBatch = (tier: Tier) => tier !== "free";
