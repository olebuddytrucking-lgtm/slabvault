import type { Metadata } from "next";

// Signed-in, private pages: never indexed, never in the sitemap (robots.ts also disallows /legacy).
export const metadata: Metadata = { title: "Legacy — SlabVault", robots: { index: false, follow: false } };

export default function LegacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
