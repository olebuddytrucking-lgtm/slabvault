/**
 * In-memory sliding-window limiter for auth endpoints.
 * Each serverless instance keeps its own counters; this is a first line of
 * defense, not a global quota. Keys should already be normalized (lowercase
 * email, client IP, etc.).
 */

type Stamps = number[];
const g = globalThis as unknown as { __slabvaultAuthRate?: Map<string, Stamps> };
const windows = (g.__slabvaultAuthRate ??= new Map<string, Stamps>());

export const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_RATE_PER_EMAIL = 5;
export const AUTH_RATE_PER_IP = 10;

export type RateLimitDecision = { ok: true } | { ok: false; retryAfterSec: number };

function prune(stamps: Stamps, now: number, windowMs: number): Stamps {
  const cutoff = now - windowMs;
  return stamps.filter((t) => t > cutoff);
}

/** Check-and-record a hit. Returns whether the request is allowed. */
export function hitRateLimit(
  key: string,
  limit: number,
  now = Date.now(),
  windowMs = AUTH_RATE_WINDOW_MS,
): RateLimitDecision {
  const stamps = prune(windows.get(key) ?? [], now, windowMs);
  if (stamps.length >= limit) {
    windows.set(key, stamps);
    const oldest = stamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { ok: false, retryAfterSec };
  }
  stamps.push(now);
  windows.set(key, stamps);
  return { ok: true };
}

/** Test helper: drop all recorded hits. */
export function resetAuthRateLimitForTests() {
  windows.clear();
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 128);
  }
  const real = headers.get("x-real-ip")?.trim() || headers.get("cf-connecting-ip")?.trim();
  return (real || "unknown").slice(0, 128);
}
