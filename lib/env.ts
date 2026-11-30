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
  NEXT_PUBLIC_SUPABASE_URL: optional.pipe(z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optional,
  SUPABASE_SERVICE_ROLE_KEY: optional,
  PSA_API_KEY: optional,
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
  /** Founding Member price (Stripe price id). Banner hidden while unset. */
  FOUNDING_PRICE_ID: optional,
  /** Grade Check vision model via Vercel AI Gateway (server-only; read in lib/vision.ts). */
  AI_GATEWAY_API_KEY: optional,
  GRADE_CHECK_MODEL: optional,
  AI_GATEWAY_BASE_URL: optional,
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
export const isFoundingConfigured = () => Boolean(env().STRIPE_SECRET_KEY && env().FOUNDING_PRICE_ID);
export const isPsaConfigured = () => Boolean(env().PSA_API_KEY);
export const isEbayConfigured = () => Boolean(env().EBAY_CLIENT_ID && env().EBAY_CLIENT_SECRET);
export const isStripeConfigured = () => Boolean(env().STRIPE_SECRET_KEY);
export const isBillingConfigured = () =>
  Boolean((env().STRIPE_SECRET_KEY && (env().STRIPE_PRICE_PRO || env().STRIPE_PRICE_FLIPPER)) || env().STRIPE_PAYMENT_LINK_PRO || env().STRIPE_PAYMENT_LINK_FLIPPER);
