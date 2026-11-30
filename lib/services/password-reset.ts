import { authBaseUrl } from "@/lib/site";
import "server-only";
import { Resend } from "resend";
import { env, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  AUTH_RATE_PER_EMAIL,
  AUTH_RATE_PER_IP,
  clientIp,
  hitRateLimit,
} from "@/lib/services/auth-rate-limit";
import {
  GENERIC_RESET_MESSAGE,
  normalizeEmail,
  renderResetEmail,
  appUrlFrom,
} from "@/lib/services/password-reset-shared";

export { GENERIC_RESET_MESSAGE, RESET_TOKEN_TTL_MINUTES, normalizeEmail, renderResetEmail } from "@/lib/services/password-reset-shared";

export type RequestResetResult = {
  status: number;
  message: string;
  retryAfterSec?: number;
};

/**
 * Request a password reset. Always returns a non-enumerating message unless
 * the client is rate-limited or the request is malformed.
 */
export async function requestPasswordReset(rawEmail: string, headers: Headers): Promise<RequestResetResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { status: 400, message: "Enter a valid email address." };

  const ip = clientIp(headers);
  const emailHit = hitRateLimit(`email:${email}`, AUTH_RATE_PER_EMAIL);
  const ipHit = hitRateLimit(`ip:${ip}`, AUTH_RATE_PER_IP);
  if (!emailHit.ok || !ipHit.ok) {
    const retryAfterSec = Math.max(emailHit.ok ? 0 : emailHit.retryAfterSec, ipHit.ok ? 0 : ipHit.retryAfterSec);
    return { status: 429, message: "Please wait a few minutes and try again.", retryAfterSec };
  }

  if (!isSupabaseConfigured()) {
    return { status: 200, message: GENERIC_RESET_MESSAGE };
  }

  try {
    await sendResetForEmail(email);
  } catch (err) {
    console.error(JSON.stringify({ event: "auth.reset_request_failed", error: err instanceof Error ? err.message : String(err) }));
  }
  return { status: 200, message: GENERIC_RESET_MESSAGE };
}

function appUrl() {
  return appUrlFrom(authBaseUrl());
}

function resendConfigured() {
  return Boolean(env().RESEND_API_KEY && env().ALERT_FROM_EMAIL);
}

async function sendResetForEmail(email: string) {
  const admin = createSupabaseAdminClient();
  const redirectTo = `${appUrl()}/auth/callback?next=/reset-password`;

  // Prefer a custom Resend email with a hashed one-time token. If Resend isn't
  // configured, use Supabase's recovery email only — calling both trips their
  // shared "wait 60 seconds" limiter and the user gets nothing.
  if (!resendConfigured()) {
    const { error: fallbackErr } = await admin.auth.resetPasswordForEmail(email, { redirectTo });
    if (fallbackErr && !/not (found|registered)|unable to find|user not found/i.test(fallbackErr.message)) {
      console.error(JSON.stringify({ event: "auth.reset_fallback_failed", error: fallbackErr.message }));
    }
    return;
  }

  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (error || !data?.properties?.hashed_token) {
    // Missing users and other generateLink errors are swallowed so we don't leak whether the email is registered.
    if (error && !/not (found|registered)|unable to find|user not found/i.test(error.message)) {
      console.error(JSON.stringify({ event: "auth.reset_generate_link_failed", error: error.message }));
    }
    return;
  }

  const resetUrl = `${appUrl()}/auth/callback?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery&next=/reset-password`;
  await sendResetEmail(email, resetUrl);
}

async function sendResetEmail(to: string, resetUrl: string): Promise<boolean> {
  const key = env().RESEND_API_KEY;
  const from = env().ALERT_FROM_EMAIL;
  if (!key || !from) return false;
  const client = new Resend(key);
  const { subject, html, text } = renderResetEmail(resetUrl);
  const { error } = await client.emails.send({
    from,
    to,
    subject,
    html,
    text,
    replyTo: env().ALERT_REPLY_TO,
    tags: [{ name: "type", value: "password_reset" }],
  });
  if (error) {
    console.error(JSON.stringify({ event: "auth.reset_email_failed", error: error.message }));
    return false;
  }
  return true;
}
