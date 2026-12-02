import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { TwaProvider } from "@/components/twa-provider";
import { ToastProvider } from "@/components/ui/toast";
import { siteUrl } from "@/lib/site";
import { isTwaServer } from "@/lib/twa";
import { Analytics } from "@vercel/analytics/next";

export const metadata: Metadata = {
  // Canonical, Open Graph and Twitter URLs resolve against NEXT_PUBLIC_SITE_URL (https://getslabvault.com).
  metadataBase: new URL(siteUrl()),
  title: "SlabVault: Every slab. Every vault. One number.",
  description: "Track graded sports cards and Pokémon slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your safe. Portfolio value, profit and net payout after fees.",
  openGraph: {
    type: "website",
    siteName: "SlabVault",
    title: "SlabVault: Every slab. Every vault. One number.",
    description: "One portfolio for graded slabs across every vault, with net payout after fees.",
  },
  twitter: { card: "summary_large_image", title: "SlabVault: Every slab. Every vault. One number.", description: "One portfolio for graded slabs across every vault, with net payout after fees." },
  authors: [{ name: "Trever Guilbeau" }],
  creator: "Trever Guilbeau",
  applicationName: "SlabVault",
  appleWebApp: {
    capable: true,
    title: "SlabVault",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = { themeColor: "#0A0D12", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const twa = await isTwaServer();
  return (
    <html lang="en" className="dark">
      <body className="bg-terminal min-h-screen font-sans antialiased">
        <TwaProvider serverTwa={twa}>
          <ToastProvider>{children}</ToastProvider>
        </TwaProvider>
        <ServiceWorkerRegister />
        <Analytics />
      </body>
    </html>
  );
}
