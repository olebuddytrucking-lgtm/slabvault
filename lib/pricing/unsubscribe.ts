// Signed unsubscribe tokens (HMAC-SHA256, secret from UNSUBSCRIBE_SECRET). Works signed out.
// Pure apart from node:crypto, so it is unit tested.
import { createHmac, timingSafeEqual } from "node:crypto";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url").toString("utf8");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mac(payload: string, secret: string) {
  return createHmac("sha256", secret).update(`unsub:v1:${payload}`).digest("base64url");
}

export function signUnsubscribeToken(userId: string, secret: string): string {
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not set");
  const p = b64(userId);
  return `${p}.${mac(p, secret)}`;
}

/** Returns the user id, or null for a bad/forged token. */
export function verifyUnsubscribeToken(token: string | null | undefined, secret: string | undefined): string | null {
  if (!token || !secret) return null;
  const [p, sig] = token.split(".");
  if (!p || !sig) return null;
  const expected = Buffer.from(mac(p, secret));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  const userId = unb64(p);
  return UUID.test(userId) ? userId : null;
}
