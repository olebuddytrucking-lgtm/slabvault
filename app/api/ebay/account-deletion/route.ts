import { createHash, verify as cryptoVerify } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { env, isEbayConfigured } from "@/lib/env";
import { getEbayAppToken } from "@/lib/services/ebay-api";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * eBay Marketplace Account Deletion / Closure notifications.
 * Required before eBay will activate Production keys for the Browse API.
 *
 * Portal setup (developer.ebay.com → Alerts & Notifications):
 *   Endpoint URL       = EBAY_DELETION_ENDPOINT_URL (exactly, https)
 *   Verification token = EBAY_VERIFICATION_TOKEN (32–80 chars: A–Z a–z 0–9 _ -)
 *
 * SlabVault only uses an application token for public listing search and never stores
 * eBay member data, so a deletion notice requires no data removal — we verify, log, ack.
 */

const TOKEN_RE = /^[A-Za-z0-9_-]{32,80}$/;

function config(): { token: string; endpoint: string } | { error: string } {
  const { EBAY_VERIFICATION_TOKEN: token, EBAY_DELETION_ENDPOINT_URL: endpoint } = env();
  if (!token || !endpoint) return { error: "EBAY_VERIFICATION_TOKEN and EBAY_DELETION_ENDPOINT_URL must be set." };
  if (!TOKEN_RE.test(token)) return { error: "EBAY_VERIFICATION_TOKEN must be 32–80 characters of letters, digits, underscore or hyphen." };
  if (!/^https:\/\//.test(endpoint)) return { error: "EBAY_DELETION_ENDPOINT_URL must be an https:// URL." };
  return { token, endpoint };
}

// ─── GET: challenge handshake ────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const challengeCode = req.nextUrl.searchParams.get("challenge_code");
  if (!challengeCode) return NextResponse.json({ error: "Missing challenge_code" }, { status: 400 });

  const cfg = config();
  if ("error" in cfg) return NextResponse.json({ error: cfg.error }, { status: 500 });

  // Order matters: challengeCode + verificationToken + endpoint
  const challengeResponse = createHash("sha256").update(challengeCode).update(cfg.token).update(cfg.endpoint).digest("hex");

  return NextResponse.json({ challengeResponse }, { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

// ─── POST: deletion notification ─────────────────────────────────────────────
const NotificationSchema = z.object({
  metadata: z.object({
    topic: z.literal("MARKETPLACE_ACCOUNT_DELETION"),
    schemaVersion: z.string(),
    deprecated: z.boolean().optional(),
  }),
  notification: z.object({
    notificationId: z.string().min(1),
    eventDate: z.string(),
    publishDate: z.string(),
    publishAttemptCount: z.number().int().nonnegative(),
    data: z.object({
      username: z.string(),
      userId: z.string(),
      eiasToken: z.string(),
    }),
  }),
});

const SignatureHeaderSchema = z.object({ alg: z.string(), kid: z.string(), signature: z.string(), digest: z.string() });
const PublicKeySchema = z.object({ key: z.string(), algorithm: z.string(), digest: z.string() });

const g = globalThis as unknown as { __ebayKeys?: Map<string, { pem: string; digest: string; at: number }> };
const keyCache = (g.__ebayKeys ??= new Map());

/** eBay returns keys as one line; Node needs proper PEM line breaks. */
function toPem(raw: string) {
  const body = raw.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "").replace(/\s+/g, "");
  return `-----BEGIN PUBLIC KEY-----\n${body.match(/.{1,64}/g)!.join("\n")}\n-----END PUBLIC KEY-----\n`;
}

async function getPublicKey(kid: string) {
  const hit = keyCache.get(kid);
  if (hit && Date.now() - hit.at < 3_600_000) return hit;
  const token = await getEbayAppToken();
  const res = await fetch(`https://api.ebay.com/commerce/notification/v1/public_key/${encodeURIComponent(kid)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`eBay public key lookup failed (${res.status})`);
  const parsed = PublicKeySchema.parse(await res.json());
  const entry = { pem: toPem(parsed.key), digest: parsed.digest.toLowerCase(), at: Date.now() };
  keyCache.set(kid, entry);
  return entry;
}

/** Verifies the x-ebay-signature header (ECDSA over the JSON body). */
async function verifySignature(rawBody: string, parsedBody: unknown, header: string): Promise<boolean> {
  const decoded = SignatureHeaderSchema.parse(JSON.parse(Buffer.from(header, "base64").toString("utf8")));
  const key = await getPublicKey(decoded.kid);
  const sig = Buffer.from(decoded.signature, "base64");
  const algo = key.digest === "sha1" ? "sha1" : key.digest.replace("-", "");
  // eBay signs the compact JSON; check both the raw body and its re-serialized form.
  return [rawBody, JSON.stringify(parsedBody)].some((payload) => {
    try {
      return cryptoVerify(algo, Buffer.from(payload), key.pem, sig);
    } catch {
      return false;
    }
  });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }

  const parsed = NotificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid account deletion payload", issues: parsed.error.issues.slice(0, 3) }, { status: 400 });
  }

  const signature = req.headers.get("x-ebay-signature");
  if (signature && isEbayConfigured()) {
    try {
      if (!(await verifySignature(raw, body, signature))) {
        return NextResponse.json({ error: "Signature verification failed" }, { status: 412 });
      }
    } catch (err) {
      // Can't reach eBay to fetch the key right now: let eBay retry later rather than ack unverified.
      console.error("[ebay] signature check error:", errorMessage(err));
      return NextResponse.json({ error: "Signature could not be verified" }, { status: 412 });
    }
  } else if (!signature) {
    return NextResponse.json({ error: "Missing x-ebay-signature header" }, { status: 412 });
  } else {
    // Production eBay keys aren't active until this endpoint is validated, so the signing key can't be
    // fetched yet. SlabVault stores no eBay member data and takes no action on these notices, so
    // acknowledging an unverified notice is safe; eBay keeps retrying anything that isn't a 2xx.
    console.warn("[ebay] EBAY_CLIENT_ID/SECRET not set — acknowledging without signature verification");
  }

  const n = parsed.data.notification;
  // No eBay member data is persisted by SlabVault (app-token search only), so there is nothing to purge.
  console.info(`[ebay] account deletion ack: notification=${n.notificationId} attempt=${n.publishAttemptCount} event=${n.eventDate}`);

  return NextResponse.json({ received: true, notificationId: n.notificationId }, { status: 200 });
}
