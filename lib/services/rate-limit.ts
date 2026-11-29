import "server-only";

/**
 * Daily call budget per provider (UTC day). Kept on globalThis so it survives
 * hot reloads in dev. On serverless each instance keeps its own counter — the
 * cron batch size is the real guardrail there; budgets are a second line of defense.
 */
type Bucket = { day: string; used: number };
const g = globalThis as unknown as { __slabvaultRate?: Map<string, Bucket> };
const buckets = (g.__slabvaultRate ??= new Map<string, Bucket>());

const today = () => new Date().toISOString().slice(0, 10);

export class RateLimitError extends Error {
  constructor(public provider: string, public budget: number) {
    super(`${provider} daily API budget of ${budget} calls is used up — try again after 00:00 UTC.`);
    this.name = "RateLimitError";
  }
}

function bucket(provider: string): Bucket {
  const d = today();
  const b = buckets.get(provider);
  if (!b || b.day !== d) {
    const fresh = { day: d, used: 0 };
    buckets.set(provider, fresh);
    return fresh;
  }
  return b;
}

export function remainingCalls(provider: string, budget: number) {
  return Math.max(0, budget - bucket(provider).used);
}

/** Reserve `n` calls or throw RateLimitError. */
export function consumeCalls(provider: string, budget: number, n = 1) {
  const b = bucket(provider);
  if (b.used + n > budget) throw new RateLimitError(provider, budget);
  b.used += n;
}

/** Small helper for polite pacing between sequential external calls. */
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
