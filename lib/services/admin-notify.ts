import "server-only";
import { Resend } from "resend";
import { SUPPORT_EMAIL } from "@/lib/constants";
import { env } from "@/lib/env";
import { resolveAdminNotifyAddress, sendPendingHideNotices, type NoticeRun, type SendEmail } from "@/lib/pricing/hide-notices";
import { getSystemPricingStore } from "@/lib/pricing/store";
import { siteUrl } from "@/lib/site";

// Admin system emails, sent with the same Resend setup as the watchlist alerts (RESEND_API_KEY + ALERT_FROM_EMAIL).
// Plain text only.

let client: Resend | null = null;

/** ADMIN_NOTIFY_EMAIL, falling back to the support address (support@getslabvault.com unless SUPPORT_EMAIL overrides it). */
export const adminNotifyAddress = () => resolveAdminNotifyAddress(env().ADMIN_NOTIFY_EMAIL, SUPPORT_EMAIL);

export const sendAdminEmail: SendEmail = async (msg) => {
  const key = env().RESEND_API_KEY;
  const from = env().ALERT_FROM_EMAIL;
  if (!key || !from) return { ok: false, error: "email not configured (RESEND_API_KEY or ALERT_FROM_EMAIL missing)" };
  client ??= new Resend(key);
  const { error } = await client.emails.send(
    { from, to: msg.to, subject: msg.subject, text: msg.text, replyTo: env().ALERT_REPLY_TO, tags: [{ name: "type", value: "admin_notice" }] },
    { idempotencyKey: msg.idempotencyKey.slice(0, 256) },
  );
  return error ? { ok: false, error: error.message } : { ok: true };
};

/** Emails the admin about every hidden sale that hasn't been announced yet. Safe to call often. Never throws. */
export async function notifyAdminOfHiddenSales(): Promise<NoticeRun> {
  return sendPendingHideNotices(getSystemPricingStore(), sendAdminEmail, { to: adminNotifyAddress(), adminUrl: `${siteUrl()}/admin/sales` });
}
