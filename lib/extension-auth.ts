import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getStoreForTokenUser } from "@/lib/data";
import type { DataStore } from "@/lib/data/store";

const TOKEN_PREFIX = "sv_";

export function generateExtensionToken() {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashExtensionToken(token), hint: token.slice(-4) };
}

export const hashExtensionToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ─── CORS ────────────────────────────────────────────────────────────────────
// Auth is a bearer token (never cookies), so reflecting extension origins is safe.
function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  if (origin.startsWith("chrome-extension://")) return origin;
  const extra = (process.env.EXTENSION_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (extra.includes(origin)) return origin;
  if (process.env.NEXT_PUBLIC_APP_URL && origin === new URL(process.env.NEXT_PUBLIC_APP_URL).origin) return origin;
  if (process.env.NEXT_PUBLIC_SITE_URL && origin === new URL(process.env.NEXT_PUBLIC_SITE_URL).origin) return origin;
  return null;
}

export function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = allowedOrigin(req.headers.get("origin"));
  return {
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function preflight(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

export function json(req: NextRequest, body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { ...corsHeaders(req), "Cache-Control": "no-store" } });
}

// ─── Per-token rate limit (in-memory, per instance) ─────────────────────────
const g = globalThis as unknown as { __extRate?: Map<string, number[]> };
const hits = (g.__extRate ??= new Map());

function rateLimited(key: string, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t: number) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return recent.length > limit;
}

export type ExtensionAuth =
  | { ok: true; store: DataStore; userId: string; email: string | null }
  | { ok: false; response: NextResponse };

/** Validates `Authorization: Bearer sv_…` and returns a store + user. */
export async function authenticateExtension(req: NextRequest): Promise<ExtensionAuth> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token.startsWith(TOKEN_PREFIX) || token.length < 20) {
    return { ok: false, response: json(req, { error: "Missing or malformed extension token. Create one in SlabVault → Chrome extension." }, 401) };
  }
  const hash = hashExtensionToken(token);
  if (rateLimited(hash)) return { ok: false, response: json(req, { error: "Too many requests — slow down a little." }, 429) };

  const store = getStoreForTokenUser();
  const owner = await store.resolveExtensionToken(hash);
  if (!owner) return { ok: false, response: json(req, { error: "Invalid or revoked extension token." }, 401) };
  return { ok: true, store, userId: owner.userId, email: owner.email };
}
