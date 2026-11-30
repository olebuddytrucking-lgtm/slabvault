import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/home/Footer";
import { Nav } from "@/components/home/Nav";
import { TWA_PURCHASE_UNAVAILABLE } from "@/lib/twa";

export const metadata: Metadata = {
  title: "Purchases aren't available in the app",
  robots: { index: false, follow: false },
};

export default function PurchaseUnavailablePage() {
  return (
    <div className="vh min-h-screen bg-[#0A0D12] text-[#E6EDF3]">
      <Nav showDeals={false} twa />
      <main className="mx-auto max-w-lg px-5 py-16">
        <h1 className="font-display text-3xl font-bold tracking-tight">Purchases aren&apos;t available here</h1>
        <p className="mt-4 text-[16px] leading-7 text-[#AEB8C4]">{TWA_PURCHASE_UNAVAILABLE}</p>
        <p className="mt-3 text-[16px] leading-7 text-[#AEB8C4]">You can still sign in and use whatever plan your account already has.</p>
        <Link href="/" className="mt-8 inline-flex min-h-12 items-center rounded-xl bg-[#F2B544] px-5 text-sm font-semibold text-[#0A0D12]">
          Back to SlabVault
        </Link>
      </main>
      <Footer twa />
    </div>
  );
}
