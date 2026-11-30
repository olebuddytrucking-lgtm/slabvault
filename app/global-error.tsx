"use client";
import { useEffect } from "react";

/** Last-resort error screen; reports the crash to Sentry when a DSN is configured. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SENTRY_DSN) void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error));
  }, [error]);
  return (
    <html lang="en">
      <body style={{ background: "#020617", color: "#e2e8f0", fontFamily: "system-ui, sans-serif", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", margin: 0 }}>
        <div style={{ textAlign: "center", padding: 24, maxWidth: 420 }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ color: "#94a3b8", fontSize: 14, marginBottom: 20 }}>SlabVault hit an unexpected error. Your vault data is safe. Please try again.</p>
          <button onClick={reset} style={{ minHeight: 48, padding: "0 20px", borderRadius: 8, border: 0, background: "#10b981", color: "#020617", fontWeight: 600, fontSize: 15, cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
