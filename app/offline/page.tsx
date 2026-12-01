import type { Metadata } from "next";
import Link from "next/link";
import { homeFontClass } from "@/app/fonts";
import { Footer } from "@/components/home/Footer";
import { VaultDial } from "@/components/home/Logo";
import { btnGold, btnOutline, container } from "@/components/home/ui";

export const metadata: Metadata = {
  title: "You're offline",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <div className={`vh ${homeFontClass} min-h-screen bg-[#0A0D12] text-[#E6EDF3]`}>
      <header className="border-b border-[#2A313C]/70">
        <div className={`${container} flex h-16 items-center`}>
          <Link href="/" className="flex min-h-12 items-center gap-2.5" aria-label="SlabVault home">
            <VaultDial />
            <span className="font-display text-lg font-semibold tracking-tight">SlabVault</span>
          </Link>
        </div>
      </header>
      <main className={`${container} max-w-lg py-16`}>
        <h1 className="font-display text-4xl font-semibold tracking-tight">You're offline.</h1>
        <p className="mt-4 text-[17px] leading-7 text-[#AEB8C4]">
          SlabVault needs a connection to load your portfolio, sign in, or check out. Check your connection and try
          again.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="/" className={btnGold}>
            Try again
          </a>
          <Link href="/get" className={btnOutline}>
            Get the app
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
