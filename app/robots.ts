import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

// Public marketing/legal pages are crawlable. Everything that needs a sign-in, handles
// payments or auth, or is app/internal state is blocked.
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/get", "/calculator", "/terms", "/privacy", "/support", "/delete-account"],
        disallow: [
          "/admin",
          "/api/",
          "/auth/",
          "/checkout",
          "/go/",
          "/settings",
          "/login",
          "/forgot-password",
          "/reset-password",
          "/purchase-unavailable",
          "/offline",
          "/legacy",
        ],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
