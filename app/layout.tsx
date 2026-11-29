import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: "SlabVault — Cross-Vault Card Portfolio & Arbitrage Tracker",
  description: "Track graded sports cards and Pokémon/TCG slabs across PSA Vault, Courtyard, eBay Vault, Fanatics Collect and your safe. True net-liquidation value and live arbitrage spreads.",
  authors: [{ name: "Trever Guilbeau" }],
  creator: "Trever Guilbeau",
};

export const viewport: Viewport = { themeColor: "#020617", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-terminal min-h-screen font-sans antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
