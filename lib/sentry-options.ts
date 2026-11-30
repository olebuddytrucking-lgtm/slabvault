// Shared Sentry options. Everything is a no-op unless a DSN is set.
import type { ErrorEvent } from "@sentry/nextjs";

export function sentryDsn(kind: "server" | "client"): string | undefined {
  const dsn = kind === "server" ? process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN : process.env.NEXT_PUBLIC_SENTRY_DSN;
  const trimmed = dsn?.trim();
  return trimmed ? trimmed : undefined;
}

const SECRET_KEYS = /authorization|cookie|token|secret|password|api[-_]?key|set-cookie/i;

/** Strip cookies, auth headers and query strings before anything leaves the app. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.cookies;
    if (event.request.headers) {
      for (const k of Object.keys(event.request.headers)) if (SECRET_KEYS.test(k)) delete event.request.headers[k];
    }
    if (typeof event.request.url === "string") event.request.url = event.request.url.split("?")[0];
    delete event.request.query_string;
    delete event.request.data;
  }
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  return event;
}

export function baseOptions(dsn: string) {
  return {
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.VERCEL_ENV || process.env.NODE_ENV,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
  };
}
