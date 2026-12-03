import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Admin — SlabVault", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 text-slate-200 sm:px-6">
      <nav className="mb-6 flex flex-wrap items-center gap-4 text-sm" aria-label="Admin">
        <Link href="/" className="text-emerald-400 hover:underline">← SlabVault</Link>
        <Link href="/admin" className="text-slate-300 hover:text-white">Paid subscribers</Link>
        <Link href="/admin/deals" className="text-slate-300 hover:text-white">Deals</Link>
        <Link href="/admin/sales" className="text-slate-300 hover:text-white">Flagged sales</Link>
      </nav>
      {children}
    </main>
  );
}
