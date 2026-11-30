// Browser crash alerts. No-op unless NEXT_PUBLIC_SENTRY_DSN is set at build time;
// the Sentry SDK is only downloaded when a DSN exists, so it costs nothing otherwise.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  void Promise.all([import("@sentry/nextjs"), import("@/lib/sentry-options")]).then(([Sentry, opts]) => {
    Sentry.init(opts.baseOptions(dsn));
  });
}
