import type { MetadataRoute } from "next";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${APP_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/calculator`, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/login`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${APP_URL}/forgot-password`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
