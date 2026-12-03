import Link from "next/link";
import { PRIVACY_EMAIL, SUPPORT_EMAIL } from "@/lib/constants";

export function LegalShell({ title, updated, children }: { title: string; updated?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-slate-200">
      <Link href="/" className="text-sm text-emerald-400 hover:underline">← SlabVault</Link>
      <h1 className="mt-2 text-3xl font-semibold text-white">{title}</h1>
      {updated && <p className="mt-2 text-sm text-slate-400">Last updated {updated}.</p>}
      <div className="mt-8 space-y-4 text-[15px] leading-7 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-white [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        {children}
      </div>
      <p className="mt-12 text-sm text-slate-400">Operated by Trever Guilbeau Consulting LLC, an Arizona limited liability company.</p>
      <p className="mt-2 text-sm text-slate-400">Questions? Contact <a className="text-emerald-400 hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> · Privacy requests: <a className="text-emerald-400 hover:underline" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a></p>
      <nav className="mt-4 flex gap-5 border-t border-slate-800 pt-6 text-sm text-slate-400" aria-label="Legal">
        <Link href="/privacy" className="hover:text-slate-200">Privacy</Link>
        <Link href="/delete-account" className="hover:text-slate-200">Delete account</Link>
        <Link href="/terms" className="hover:text-slate-200">Terms</Link>
        <Link href="/support" className="hover:text-slate-200">Support</Link>
      </nav>
    </main>
  );
}
