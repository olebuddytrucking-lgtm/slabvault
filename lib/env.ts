import "server-only";
import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((v) => {
    if (!v) return undefined;
    let s = v.trim();
    // Tolerate dashboard paste artifacts: wrapping quotes and a "bearer " prefix.
    if (
      (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
      (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
    ) {
      s = s.slice(1, -1).trim();
    }
    s = s.replace(/^(?:Bearer|bearer)\s+/, "").trim();
    return s.length > 0 ? s : undefined;
  });

const intWithDefault = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => {
      const n = Number.parseInt(v ?? "", 10);
      return Number.isFinite(n) && n > 0 ? n : def;
    });

const EnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: optional,
  /** Canonical site address, e.g. https://getslabvault.com (see lib/site.ts). */
  NEXT_PUBLIC_SITE_URL: optional,
  SUPPORT_EMAIL: optional,
  PRIVACY_EMAIL: optional,
  /** Comma-separated Supabase auth user ids allowed into /admin. */
  ADMIN_USER_IDS: optional,
  /** Where the "a shared sale was hidden" system email goes. Falls back to SUPPORT_EMAIL (support@getslabvault.com). */
  ADMIN_NOTIFY_EMAIL: optional,
  /** "true" switches the homepage Grade Check panel from "Get notified" to a live link. */
  GRADE_CHECK_LIVE: optional,
  /** Phase B: "true" lets lib/deals/ebaySource.ts auto-create deals (stub today). */
  DEALS_AUTO_EBAY: optional,
  DEALS_MIN_DISCOUNT_PCT: intWithDefault(15),
  /** "true" shows Fanatics Collect deals (only after Impact affiliate approval). */
  FANATICS_DEALS_ENABLED: optional,
  /** EPN custom-id prefix; the page section is appended per click (e.g. slabvault-home). */
  EPN_CUSTOM_ID: optional,
  /** ISO date: paid subscriptions created before this count as Founding Members even without the metadata flag. */
  FOUNDING_LEGACY_BEFORE: optional,
  /** Optional dedicated Founding Member price (Grade Check branch). */
  FOUNDING_PRICE_ID: optional,
  NEXT_PUBLIC_SUPABASE_URL: optional.pipe(z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  PSA_API_KEY: optional,
  /** Kill switch: "true" lets PSA's official API auto-fill card details. Off = PSA is skipped even if PSA_API_KEY is set. */
  PSA_CERT_LOOKUP: optional,
  /** "true" pulls eBay sold listings into price_comps (needs eBay Marketplace Insights approval + written consent). */
  COMPS_EBAY: optional,
  /** "true" saves want-list alerts from live listings. Off = the matcher runs as a dry run only. */
  WANT_ALERTS_LIVE: optional,
  /** "true" turns on Legacy Mode (website only). Off/unset → /legacy 404s and the tab is hidden. */
  LEGACY_MODE_ENABLED: optional,
  /** "true" emails the daily want-list digest. Also needs UNSUBSCRIBE_SECRET and ALERT_MAILING_ADDRESS. */
  WANT_ALERT_EMAILS: optional,
  /** HMAC key for signed unsubscribe links (secret, env only). */
  UNSUBSCRIBE_SECRET: optional,
  /** Postal address printed in alert email footers (CAN-SPAM). Emails stay off until it is set. */
  ALERT_MAILING_ADDRESS: optional,
  PSA_DAILY_CALL_BUDGET: intWithDefault(100),
  PSA_FETCH_IMAGES: z
    .string()
    .optional()
    .transform((v) => v !== "false"),
  EBAY_CLIENT_ID: optional,
  EBAY_CLIENT_SECRET: optional,
  EBAY_MARKETPLACE_ID: optional.transform((v) => v ?? "EBAY_US"),
  EBAY_DAILY_CALL_BUDGET: intWithDefault(4500),
  EBAY_VERIFICATION_TOKEN: optional,
  EBAY_DELETION_ENDPOINT_URL: optional,
  EPN_CAMPAIGN_ID: optional,
  EPN_REFERENCE_ID: optional,
  CRON_SECRET: optional,
  CRON_BATCH_SIZE: intWithDefault(25),
  CRON_STALE_HOURS: intWithDefault(12),
  RESEND_API_KEY: optional,
  /** Must be on a domain verified in Resend, e.g. "SlabVault <alerts@yourdomain.com>" */
  ALERT_FROM_EMAIL: optional,
  ALERT_REPLY_TO: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_PRICE_PRO: optional,
  STRIPE_PRICE_FLIPPER: optional,
  STRIPE_PAYMENT_LINK_PRO: optional.pipe(z.string().url().optional()),
  STRIPE_PAYMENT_LINK_FLIPPER: optional.pipe(z.string().url().optional()),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration — ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export const isSupabaseConfigured = () => {
  const e = env();
  return Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY && e.SUPABASE_SERVICE_ROLE_KEY);
};
const isTrueFlag = (v: string | undefined) => (v ?? "").toLowerCase() === "true" || v === "1";
/** PSA_CERT_LOOKUP must be "true" AND a key set; otherwise every PSA code path treats PSA as off. */
export const isPsaCertLookup = () => isTrueFlag(env().PSA_CERT_LOOKUP);
export const isPsaConfigured = () => Boolean(env().PSA_API_KEY) && isPsaCertLookup();
export const isCompsEbay = () => isTrueFlag(env().COMPS_EBAY) && Boolean(env().EBAY_CLIENT_ID && env().EBAY_CLIENT_SECRET);
export const isWantAlertsLive = () => isTrueFlag(env().WANT_ALERTS_LIVE);
/** Legacy Mode master switch (default off). */
export const isLegacyModeEnabled = () => isTrueFlag(env().LEGACY_MODE_ENABLED);
/** Alert emails need the flag, an unsubscribe secret and a mailing address (none set yet). */
export const isWantAlertEmailsEnabled = () =>
  isTrueFlag(env().WANT_ALERT_EMAILS) && Boolean(env().UNSUBSCRIBE_SECRET) && Boolean(env().ALERT_MAILING_ADDRESS);
export const isEbayConfigured = () => Boolean(env().EBAY_CLIENT_ID && env().EBAY_CLIENT_SECRET);
export const isStripeConfigured = () => Boolean(env().STRIPE_SECRET_KEY);
export const isBillingConfigured = () =>
  Boolean((env().STRIPE_SECRET_KEY && (env().STRIPE_PRICE_PRO || env().STRIPE_PRICE_FLIPPER)) || env().STRIPE_PAYMENT_LINK_PRO || env().STRIPE_PAYMENT_LINK_FLIPPER);

const isTrue = (v: string | undefined) => (v ?? "").toLowerCase() === "true" || v === "1";
export const isGradeCheckLive = () => isTrue(env().GRADE_CHECK_LIVE);
export const isDealsAutoEbay = () => isTrue(env().DEALS_AUTO_EBAY);
/** eBay deals stay hidden until an EPN campaign id is configured. */
export const isEbayDealsEnabled = () => Boolean(env().EPN_CAMPAIGN_ID);
/** Fanatics Collect deals stay off until Impact approval + FANATICS_DEALS_ENABLED=true. */
export const isFanaticsDealsEnabled = () => isTrue(env().FANATICS_DEALS_ENABLED);
export const adminUserIds = () =>
  new Set(
    (env().ADMIN_USER_IDS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[0-9a-f-]{36}$/.test(s)),
  );
