import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: ["/", "/calculator"], disallow: ["/api/", "/auth/", "/admin", "/go/", "/settings"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
