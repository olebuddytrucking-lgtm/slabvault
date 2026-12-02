import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

// Public, indexable pages only. Update `lastModified` when a page's content really changes
// (dates are the last meaningful content change, not the build date).
// Sign-in, password, checkout, settings, admin and API routes are intentionally left out
// (see app/robots.ts).
const PAGES: { path: string; lastModified: string; changeFrequency: "weekly" | "monthly" | "yearly"; priority: number }[] = [
  { path: "/", lastModified: "2026-11-30", changeFrequency: "weekly", priority: 1 },
  { path: "/calculator", lastModified: "2026-11-30", changeFrequency: "weekly", priority: 1 },
  { path: "/get", lastModified: "2026-11-30", changeFrequency: "monthly", priority: 0.8 },
  { path: "/support", lastModified: "2026-11-30", changeFrequency: "yearly", priority: 0.3 },
  { path: "/terms", lastModified: "2026-11-30", changeFrequency: "yearly", priority: 0.3 },
  { path: "/privacy", lastModified: "2026-12-01", changeFrequency: "yearly", priority: 0.3 },
  { path: "/delete-account", lastModified: "2026-12-01", changeFrequency: "yearly", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return PAGES.map((p) => ({
    url: `${base}${p.path}`,
    lastModified: p.lastModified,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
}
