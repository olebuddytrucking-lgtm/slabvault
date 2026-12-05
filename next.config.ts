import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // camera=(self): Slab Scan reads the slab label barcode on this site only (no third-party frames).
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // Inlined at build into server AND client bundles so the contact address renders identically everywhere.
  env: {
    SUPPORT_EMAIL: process.env.SUPPORT_EMAIL ?? "",
    PRIVACY_EMAIL: process.env.PRIVACY_EMAIL ?? "",
    // The buyback flag as a build-time constant: exactly "true" or "false". With "false" the bundler removes every
    // buybackVaultsEnabled() branch, so the buyback and extra vault-location code and copy never reach the browser.
    NEXT_PUBLIC_FEATURE_BUYBACK: process.env.NEXT_PUBLIC_FEATURE_BUYBACK === "true" ? "true" : "false",
  },
  images: {
    // Slab images come from PSA's CDN, eBay, and placeholder SVGs; we render with <img> so no loader config is required.
    unoptimized: true,
  },
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/downloads/slabvault.apk",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: 'attachment; filename="slabvault.apk"' },
        ],
      },
    ];
  },
};

export default nextConfig;
